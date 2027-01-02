import {
  getSubAdminVisiblePageIds,
  hasBlogPermission,
  hasModuleAccess,
  hasPermission,
  isGenericAdmin,
  isMainAdmin,
  isSubAdmin,
  notifySubAdminsForContent,
} from '../permissions';
import { audit, error, isSafePublicUrl, json, mediaBaseUrl, notify, notifyMainAdmins, readJson, sanitizeAuditPayload } from '../security';
import type { Env, SessionUser } from '../types';

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const ALLOWED_EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'application/pdf': '.pdf',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
};
const ALLOWED_MEDIA = new Set(Object.keys(ALLOWED_EXT_BY_MIME));

function hasValidMediaSignature(mime: string, buf: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buf);
  if (bytes.length < 8) return false;
  switch (mime) {
    case 'image/jpeg':
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'image/png':
      return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    case 'image/webp':
      return (
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
      );
    case 'image/avif':
    case 'video/mp4':
      return bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
    case 'application/pdf':
      return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
    case 'video/webm':
      return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
    default:
      return false;
  }
}

type ContentDiffField = {
  field: string;
  kind: 'text' | 'image' | 'other';
  previousValue: unknown;
  newValue: unknown;
};

function isLikelyImageField(key: string, val: unknown): boolean {
  if (/image|logoUrl|videoPoster|avatar|photo/i.test(key)) return true;
  if (typeof val === 'string') {
    return /^(\/images\/|\/logos\/|\/api\/public\/media\/|https?:\/\/.+\.(png|jpg|jpeg|webp|avif)(\?|$))/i.test(val.trim());
  }
  return false;
}

function summarizeVal(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'string') return val;
  return JSON.stringify(val);
}

export function computeContentDiff(
  prevObj: Record<string, unknown> | null,
  nextObj: Record<string, unknown> | null,
): {
  changedFields: ContentDiffField[];
  contentType: 'Text' | 'Image' | 'Heading' | 'Description' | 'Multiple Fields';
  modificationType: string;
} {
  const prev = prevObj ?? {};
  const next = nextObj ?? {};
  const keys = [...new Set([...Object.keys(prev), ...Object.keys(next)])];
  const changedFields: ContentDiffField[] = [];

  for (const key of keys) {
    const pv = prev[key];
    const nv = next[key];
    if (JSON.stringify(pv ?? null) === JSON.stringify(nv ?? null)) continue;
    if (Array.isArray(pv) || Array.isArray(nv)) {
      const pArr = Array.isArray(pv) ? pv : [];
      const nArr = Array.isArray(nv) ? nv : [];
      const maxLen = Math.max(pArr.length, nArr.length);
      let recordedNested = false;
      for (let i = 0; i < Math.min(maxLen, 12); i += 1) {
        const pi = pArr[i];
        const ni = nArr[i];
        if (JSON.stringify(pi ?? null) === JSON.stringify(ni ?? null)) continue;
        if (pi && typeof pi === 'object' && ni && typeof ni === 'object') {
          const itemKeys = [...new Set([...Object.keys(pi as Record<string, unknown>), ...Object.keys(ni as Record<string, unknown>)])];
          for (const ik of itemKeys) {
            const piv = (pi as Record<string, unknown>)[ik];
            const niv = (ni as Record<string, unknown>)[ik];
            if (JSON.stringify(piv ?? null) === JSON.stringify(niv ?? null)) continue;
            const kind = isLikelyImageField(ik, niv ?? piv) ? 'image' : typeof (niv ?? piv) === 'string' ? 'text' : 'other';
            changedFields.push({ field: `${key}[${i}].${ik}`, kind, previousValue: piv ?? null, newValue: niv ?? null });
            recordedNested = true;
          }
        }
      }
      if (!recordedNested) {
        changedFields.push({ field: key, kind: 'other', previousValue: pv ?? [], newValue: nv ?? [] });
      }
    } else {
      const kind = isLikelyImageField(key, nv ?? pv) ? 'image' : typeof (nv ?? pv) === 'string' ? 'text' : 'other';
      changedFields.push({ field: key, kind, previousValue: pv ?? null, newValue: nv ?? null });
    }
  }

  const hasImage = changedFields.some((f) => f.kind === 'image');
  const hasText = changedFields.some((f) => f.kind === 'text');
  let contentType: 'Text' | 'Image' | 'Heading' | 'Description' | 'Multiple Fields' = 'Text';
  if (changedFields.length > 1 || (hasImage && hasText)) {
    contentType = 'Multiple Fields';
  } else if (changedFields.length === 1) {
    const f = changedFields[0];
    if (f.kind === 'image') contentType = 'Image';
    else if (/title|heading|eyebrow/i.test(f.field)) contentType = 'Heading';
    else if (/body|description|excerpt|subheading|content/i.test(f.field)) contentType = 'Description';
    else contentType = 'Text';
  }

  let modificationType = 'Section Updated';
  if (hasImage && hasText) modificationType = 'Text and Image Updated';
  else if (hasImage) modificationType = 'Image Updated';
  else if (hasText) modificationType = 'Text Updated';
  else if (changedFields.length > 1) modificationType = 'Multiple Fields Updated';

  return { changedFields, contentType, modificationType };
}

async function recordSectionActivity(
  env: Env,
  params: {
    userId: string;
    pageId: string | null;
    sectionId: string | null;
    actionType: string;
    contentType?: string;
    fieldName?: string | null;
    oldValue?: string | null;
    newValue?: string | null;
    status: string;
    details?: unknown;
  },
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO ActivityLog (
       id, userId, pageId, sectionId, actionType, contentType, fieldName, oldValue, newValue, status, details, createdAt
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      crypto.randomUUID(),
      params.userId,
      params.pageId,
      params.sectionId,
      params.actionType,
      params.contentType ?? 'Text',
      params.fieldName ?? null,
      params.oldValue ?? null,
      params.newValue ?? null,
      params.status,
      JSON.stringify(sanitizeAuditPayload(params.details ?? {})),
      new Date().toISOString(),
    )
    .run()
    .catch((err) => {
      console.warn('ActivityLog insert failed:', err instanceof Error ? err.message : String(err));
    });
}

function safeJsonParse(raw: string | null | undefined, fallback: unknown) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

const PAIRED_CLIENT_SECTIONS: Record<string, string> = {
  'sec-home-clients': 'sec-awards-clients',
  'sec-awards-clients': 'sec-home-clients',
};

function publishStatements(env: Env, versionId: string) {
  const now = new Date().toISOString();
  return env.DB.prepare(
    `INSERT INTO LiveSection (sectionId, versionId, updatedAt)
     SELECT sectionId, id, ? FROM ContentVersion WHERE id = ?
     ON CONFLICT(sectionId) DO UPDATE SET versionId = excluded.versionId, updatedAt = excluded.updatedAt`,
  ).bind(now, versionId);
}

async function syncPairedClientSection(
  env: Env,
  sourceSectionId: string,
  versionId: string,
  actorId: string,
  now: string,
): Promise<void> {
  const targetSectionId = PAIRED_CLIENT_SECTIONS[sourceSectionId];
  if (!targetSectionId) return;

  const targetSection = await env.DB.prepare(`SELECT id FROM Section WHERE id = ?`)
    .bind(targetSectionId)
    .first<{ id: string }>();
  if (!targetSection) return;

  const srcVer = await env.DB.prepare(`SELECT content FROM ContentVersion WHERE id = ?`)
    .bind(versionId)
    .first<{ content: string }>();
  if (!srcVer) return;

  const next = await env.DB.prepare(`SELECT COALESCE(MAX(number), 0) + 1 AS n FROM ContentVersion WHERE sectionId = ?`)
    .bind(targetSectionId)
    .first<{ n: number }>();

  const syncedId = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO ContentVersion (id, sectionId, number, content, state, authorId, createdAt)
       VALUES (?, ?, ?, ?, 'PUBLISHED', ?, ?)`,
    ).bind(syncedId, targetSectionId, next?.n ?? 1, srcVer.content, actorId, now),
    env.DB.prepare(
      `INSERT INTO LiveSection (sectionId, versionId, updatedAt) VALUES (?, ?, ?)
       ON CONFLICT(sectionId) DO UPDATE SET versionId = excluded.versionId, updatedAt = excluded.updatedAt`,
    ).bind(targetSectionId, syncedId, now),
    env.DB.prepare(
      `INSERT INTO Publication (id, versionId, publisherId, reason, publishedAt) VALUES (?, ?, ?, ?, ?)`,
    ).bind(crypto.randomUUID(), syncedId, actorId, 'Synchronized client showcase', now),
  ]);
}

function isValidMediaUrl(value: string): boolean {
  const v = value.trim();
  if (!v || v.length > 1000) return false;
  if (v.startsWith('/api/public/media/') || v.startsWith('/images/') || v.startsWith('/logos/') || v.startsWith('/reports/') || v.startsWith('/videos/')) {
    return !v.includes('..');
  }
  try {
    const parsed = new URL(v);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

type MediaUsageContext = {
  liveStrings: string[];
  pendingStrings: string[];
  draftSections: { id: string; content: string }[];
  liveBlogs: string[];
  draftBlogs: { id: string; featuredImageUrl: string | null; content: string }[];
  draftBlogVersions: { id: string; featuredImageUrl: string | null; content: string }[];
};

async function loadMediaUsageContext(env: Env): Promise<MediaUsageContext> {
  const [liveSecRes, draftSecRes, pendingSecRes, blogRes, blogVerRes] = await Promise.all([
    env.DB.prepare(`SELECT v.content FROM LiveSection l JOIN ContentVersion v ON v.id = l.versionId`).all<{ content: string }>(),
    env.DB.prepare(`SELECT id, content FROM ContentVersion WHERE state = 'DRAFT'`).all<{ id: string; content: string }>(),
    env.DB.prepare(`SELECT id, content FROM ContentVersion WHERE state = 'PENDING'`).all<{ id: string; content: string }>(),
    env.DB.prepare(`SELECT id, status, featuredImageUrl, content FROM BlogPost`).all<{
      id: string;
      status: string;
      featuredImageUrl: string | null;
      content: string;
    }>(),
    env.DB.prepare(`SELECT id, status, featuredImageUrl, content FROM BlogVersion WHERE status = 'DRAFT'`).all<{
      id: string;
      status: string;
      featuredImageUrl: string | null;
      content: string;
    }>(),
  ]);

  const blogs = blogRes.results ?? [];
  return {
    liveStrings: (liveSecRes.results ?? []).map((r) => r.content),
    pendingStrings: [
      ...(pendingSecRes.results ?? []).map((r) => r.content),
      ...blogs
        .filter((b) => b.status === 'PENDING_APPROVAL')
        .flatMap((b) => [b.featuredImageUrl ?? '', b.content ?? '']),
    ],
    draftSections: draftSecRes.results ?? [],
    liveBlogs: blogs
      .filter((b) => b.status === 'PUBLISHED' || b.status === 'APPROVED')
      .flatMap((b) => [b.featuredImageUrl ?? '', b.content ?? '']),
    draftBlogs: blogs
      .filter((b) => b.status === 'DRAFT' || b.status === 'REJECTED')
      .map((b) => ({ id: b.id, featuredImageUrl: b.featuredImageUrl, content: b.content })),
    draftBlogVersions: blogVerRes.results ?? [],
  };
}

function getMediaReferenceCounts(ctx: MediaUsageContext, storageKey: string, publicUrl: string | null) {
  const needles = [storageKey, publicUrl ?? ''].filter((s) => s.length >= 6);
  const containsMedia = (haystack: string | null | undefined) =>
    Boolean(haystack && needles.some((needle) => haystack.includes(needle)));

  const liveCount =
    ctx.liveStrings.filter((c) => containsMedia(c)).length +
    ctx.liveBlogs.filter((b) => containsMedia(b)).length;
  const pendingCount = ctx.pendingStrings.filter((c) => containsMedia(c)).length;
  const draftCount =
    ctx.draftSections.filter((s) => containsMedia(s.content)).length +
    ctx.draftBlogs.filter((b) => containsMedia(b.featuredImageUrl) || containsMedia(b.content)).length;

  return { liveCount, pendingCount, draftCount, isPublished: liveCount > 0, isPending: pendingCount > 0 };
}

async function rewriteDraftMediaReferences(
  env: Env,
  ctx: MediaUsageContext,
  oldKey: string,
  oldUrl: string | null,
  nextUrl: string,
): Promise<void> {
  const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactTargets = [...new Set([oldUrl ?? '', `/api/public/media/${oldKey}`].filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );
  const fullMediaPattern = oldKey ? `https?:\\/\\/[^"'\\s\\\\]+\\/api\\/public\\/media\\/${escapeRegExp(oldKey)}` : '';
  const alternations = [
    ...(fullMediaPattern ? [fullMediaPattern] : []),
    ...exactTargets.map(escapeRegExp),
  ];
  if (alternations.length === 0) return;
  const matcher = new RegExp(alternations.join('|'), 'g');
  const replaceAll = (text: string) => text.replace(matcher, () => nextUrl);

  const stmts: D1PreparedStatement[] = [];
  for (const s of ctx.draftSections) {
    const next = replaceAll(s.content);
    if (next !== s.content) {
      stmts.push(env.DB.prepare(`UPDATE ContentVersion SET content = ? WHERE id = ?`).bind(next, s.id));
    }
  }
  for (const b of ctx.draftBlogs) {
    const nextFeatured = b.featuredImageUrl ? replaceAll(b.featuredImageUrl) || null : null;
    const nextContent = replaceAll(b.content);
    if (nextFeatured !== b.featuredImageUrl || nextContent !== b.content) {
      stmts.push(
        env.DB.prepare(`UPDATE BlogPost SET featuredImageUrl = ?, content = ? WHERE id = ?`).bind(
          nextFeatured,
          nextContent,
          b.id,
        ),
      );
    }
  }
  for (const bv of ctx.draftBlogVersions) {
    const nextFeatured = bv.featuredImageUrl ? replaceAll(bv.featuredImageUrl) || null : null;
    const nextContent = replaceAll(bv.content);
    if (nextFeatured !== bv.featuredImageUrl || nextContent !== bv.content) {
      stmts.push(
        env.DB.prepare(`UPDATE BlogVersion SET featuredImageUrl = ?, content = ? WHERE id = ?`).bind(
          nextFeatured,
          nextContent,
          bv.id,
        ),
      );
    }
  }
  if (stmts.length > 0) await env.DB.batch(stmts);
}

export async function handleWorkspace(env: Env, user: SessionUser): Promise<Response> {
  const pages = await env.DB.prepare(`SELECT id, slug, title, visible FROM Page ORDER BY title ASC`).all<{
    id: string;
    slug: string;
    title: string;
    visible: number;
  }>();

  const sections = await env.DB.prepare(
    `SELECT s.id, s.pageId, s.sectionKey, s.sectionType, s.sortOrder, s.visible,
            (SELECT MAX(number) FROM ContentVersion v WHERE v.sectionId = s.id) AS latestNumber,
            l.versionId AS liveVersionId,
            lv.content AS liveContent,
            (SELECT v2.content FROM ContentVersion v2 WHERE v2.sectionId = s.id ORDER BY v2.number DESC LIMIT 1) AS latestContent
     FROM Section s
     LEFT JOIN LiveSection l ON l.sectionId = s.id
     LEFT JOIN ContentVersion lv ON lv.id = l.versionId
     WHERE s.visible = 1
     ORDER BY s.sortOrder ASC`,
  ).all<{
    id: string;
    pageId: string;
    sectionKey: string;
    sectionType: string;
    sortOrder: number;
    visible: number;
    latestNumber: number | null;
    liveVersionId: string | null;
    liveContent: string | null;
    latestContent: string | null;
  }>();

  const parseJson = (raw: string | null) => {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return null;
    }
  };

  const allowed = await Promise.all(
    (sections.results ?? []).map(async (s) => ({
      id: s.id,
      pageId: s.pageId,
      sectionKey: s.sectionKey,
      sectionType: s.sectionType,
      sortOrder: s.sortOrder,
      visible: s.visible,
      latestNumber: s.latestNumber,
      liveVersionId: s.liveVersionId,
      liveContent: parseJson(s.liveContent),
      latestContent: parseJson(s.latestContent),
      canView: await hasPermission(env, user, 'content.view', { pageId: s.pageId, sectionId: s.id }),
      canEdit: await hasPermission(env, user, 'content.edit', { pageId: s.pageId, sectionId: s.id }),
      canCreate: await hasPermission(env, user, 'content.create', { pageId: s.pageId, sectionId: s.id }),
      canDelete: await hasPermission(env, user, 'content.delete', { pageId: s.pageId, sectionId: s.id }),
      canSubmit: isMainAdmin(user) ? false : await hasPermission(env, user, 'content.submit', { pageId: s.pageId, sectionId: s.id }),
      canApprove: await hasPermission(env, user, 'content.approve', { pageId: s.pageId, sectionId: s.id }),
      canPublish: await hasPermission(env, user, 'content.publish', { pageId: s.pageId, sectionId: s.id }),
    })),
  );

  const visible = isMainAdmin(user)
    ? allowed
    : allowed.filter((s) => s.canView || s.canEdit || s.canCreate || s.canSubmit || s.canApprove || s.canPublish);
  const visiblePageIds = new Set(visible.map((s) => s.pageId));
  const accessiblePages = await Promise.all(
    (pages.results ?? []).map(async (p) =>
      isMainAdmin(user) ||
      visiblePageIds.has(p.id) ||
      (await hasPermission(env, user, 'content.view', { pageId: p.id }))
        ? p
        : null,
    ),
  );

  return json({
    pages: accessiblePages.filter((p): p is NonNullable<typeof p> => Boolean(p)),
    sections: visible,
    canManageUsers: isMainAdmin(user) || isSubAdmin(user),
    canApprove: isMainAdmin(user) || isSubAdmin(user),
  });
}

export async function handleListPages(env: Env, user: SessionUser): Promise<Response> {
  const pages = await env.DB.prepare(`SELECT id, slug, title, visible FROM Page ORDER BY title ASC`).all<{
    id: string;
    slug: string;
    title: string;
    visible: number;
  }>();
  if (isMainAdmin(user)) return json({ pages: pages.results ?? [] });

  const visible = await getSubAdminVisiblePageIds(env, user.id);
  if (visible === 'ALL') return json({ pages: pages.results ?? [] });
  return json({ pages: (pages.results ?? []).filter((p) => visible.has(p.id)) });
}

export async function handleCreatePage(request: Request, env: Env, user: SessionUser): Promise<Response> {
  if (!isMainAdmin(user)) return error(403, 'Main Admin only.');
  const body = await readJson<{ slug?: string; title?: string }>(request);
  if (!body?.slug || !body.title) return error(400, 'slug and title are required.');
  if (!/^[a-z0-9]+(?:[/-][a-z0-9]+)*$/.test(body.slug)) {
    return error(400, 'slug must be lowercase letters, numbers, hyphens and slashes.');
  }
  const website = await env.DB.prepare(`SELECT id FROM Website LIMIT 1`).first<{ id: string }>();
  if (!website) return error(500, 'No website row. Run the seed.');
  const id = crypto.randomUUID();
  await env.DB.prepare(`INSERT INTO Page (id, websiteId, slug, title, visible) VALUES (?, ?, ?, ?, 1)`)
    .bind(id, website.id, body.slug, body.title.trim())
    .run();
  await audit(env, user.id, 'page.create', 'Page', id, { slug: body.slug });
  return json({ id, slug: body.slug }, { status: 201 });
}

export async function handleCreateSection(
  request: Request,
  env: Env,
  user: SessionUser,
  pageId: string,
): Promise<Response> {
  if (!isMainAdmin(user)) return error(403, 'Main Admin only.');
  const page = await env.DB.prepare(`SELECT id FROM Page WHERE id = ?`).bind(pageId).first();
  if (!page) return error(404, 'Page not found.');
  const body = await readJson<{ sectionKey?: string; sectionType?: string }>(request);
  if (!body?.sectionKey || !body.sectionType) return error(400, 'sectionKey and sectionType are required.');
  if (!/^[a-z0-9-]+$/.test(body.sectionKey)) return error(400, 'sectionKey must be lowercase letters, numbers and hyphens.');
  const next = await env.DB.prepare(`SELECT COALESCE(MAX(sortOrder), 0) + 1 AS n FROM Section WHERE pageId = ?`)
    .bind(pageId)
    .first<{ n: number }>();
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO Section (id, pageId, sectionKey, sectionType, sortOrder, visible) VALUES (?, ?, ?, ?, ?, 1)`,
  )
    .bind(id, pageId, body.sectionKey, body.sectionType, next?.n ?? 1)
    .run();
  await audit(env, user.id, 'section.create', 'Section', id, { pageId, sectionKey: body.sectionKey });
  return json({ id }, { status: 201 });
}

export async function handleListVersions(env: Env, user: SessionUser, sectionId: string): Promise<Response> {
  const section = await env.DB.prepare(`SELECT id, pageId FROM Section WHERE id = ?`)
    .bind(sectionId)
    .first<{ id: string; pageId: string }>();
  if (!section) return error(404, 'Section not found.');
  const allowed =
    (await hasPermission(env, user, 'content.view', { pageId: section.pageId, sectionId })) ||
    (await hasPermission(env, user, 'content.edit', { pageId: section.pageId, sectionId })) ||
    (await hasPermission(env, user, 'content.approve', { pageId: section.pageId, sectionId }));
  if (!allowed) return error(403, 'Forbidden.');

  const rows = await env.DB.prepare(
    `SELECT v.id, v.number, v.state, v.content, v.createdAt, u.name AS authorName
     FROM ContentVersion v JOIN User u ON u.id = v.authorId
     WHERE v.sectionId = ? ORDER BY v.number DESC`,
  )
    .bind(sectionId)
    .all<{ id: string; number: number; state: string; content: string; createdAt: string; authorName: string }>();

  return json({ versions: (rows.results ?? []).map((v) => ({ ...v, content: safeJsonParse(v.content, {}) })) });
}

export async function handleCreateVersion(
  request: Request,
  env: Env,
  user: SessionUser,
  sectionId: string,
): Promise<Response> {
  const section = await env.DB.prepare(`SELECT id, pageId FROM Section WHERE id = ?`)
    .bind(sectionId)
    .first<{ id: string; pageId: string }>();
  if (!section) return error(404, 'Section not found.');

  const canCreateOrEdit =
    (await hasPermission(env, user, 'content.create', { pageId: section.pageId, sectionId })) ||
    (await hasPermission(env, user, 'content.edit', { pageId: section.pageId, sectionId }));
  if (!canCreateOrEdit) return error(403, 'Forbidden.');

  const body = await readJson<{ content?: unknown }>(request);
  if (!body || body.content === undefined) return error(400, 'content is required.');

  const prevVer = await env.DB.prepare(
    `SELECT COALESCE(lv.content, cv.content) AS prevContent, COALESCE(MAX(cv.number), 0) AS maxNum
     FROM Section s
     LEFT JOIN LiveSection l ON l.sectionId = s.id
     LEFT JOIN ContentVersion lv ON lv.id = l.versionId
     LEFT JOIN ContentVersion cv ON cv.sectionId = s.id
     WHERE s.id = ?
     GROUP BY s.id`,
  )
    .bind(sectionId)
    .first<{ prevContent: string | null; maxNum: number }>();

  const nextNum = (prevVer?.maxNum ?? 0) + 1;
  const id = crypto.randomUUID();
  const prevParsed = prevVer?.prevContent ? (safeJsonParse(prevVer.prevContent, {}) as Record<string, unknown>) : null;
  const nextParsed =
    typeof body.content === 'string'
      ? (safeJsonParse(body.content, {}) as Record<string, unknown>)
      : ((body.content ?? {}) as Record<string, unknown>);
  const diff = computeContentDiff(prevParsed, nextParsed);

  await env.DB.prepare(
    `INSERT INTO ContentVersion (id, sectionId, number, content, state, authorId, createdAt)
     VALUES (?, ?, ?, ?, 'DRAFT', ?, ?)`,
  )
    .bind(id, sectionId, nextNum, JSON.stringify(body.content), user.id, new Date().toISOString())
    .run();

  // Log Draft Created / Updated + granular field-level text/image changes in ActivityLog
  const isFirstDraft = nextNum === 1;
  await recordSectionActivity(env, {
    userId: user.id,
    pageId: section.pageId,
    sectionId,
    actionType: isFirstDraft ? 'Draft Created' : 'Draft Updated',
    contentType: diff.contentType,
    fieldName: diff.changedFields[0]?.field ?? null,
    oldValue: diff.changedFields[0] ? summarizeVal(diff.changedFields[0].previousValue) : null,
    newValue: diff.changedFields[0] ? summarizeVal(diff.changedFields[0].newValue) : `Version v${nextNum}`,
    status: 'DRAFT',
    details: { versionId: id, number: nextNum, changedFields: diff.changedFields },
  });

  for (const ch of diff.changedFields.slice(0, 5)) {
    const actType =
      ch.kind === 'image'
        ? !ch.previousValue && ch.newValue
          ? 'Image Uploaded'
          : ch.previousValue && !ch.newValue
            ? 'Image Removed'
            : 'Image Replaced'
        : 'Text Updated';
    await recordSectionActivity(env, {
      userId: user.id,
      pageId: section.pageId,
      sectionId,
      actionType: actType,
      contentType: ch.kind === 'image' ? 'Image' : diff.contentType,
      fieldName: ch.field,
      oldValue: summarizeVal(ch.previousValue),
      newValue: summarizeVal(ch.newValue),
      status: 'DRAFT',
      details: { versionId: id, number: nextNum },
    });
  }

  await audit(
    env,
    user.id,
    'version.create',
    'ContentVersion',
    id,
    { sectionId, number: nextNum, modificationType: diff.modificationType },
    { previousValue: prevParsed, newValue: nextParsed },
  );
  return json({ id, number: nextNum, state: 'DRAFT' }, { status: 201 });
}

export async function handleSubmitVersion(env: Env, user: SessionUser, versionId: string): Promise<Response> {
  const version = await env.DB.prepare(
    `SELECT v.id, v.sectionId, v.number, v.state, s.pageId, s.sectionKey, p.title AS pageTitle
     FROM ContentVersion v
     JOIN Section s ON s.id = v.sectionId
     JOIN Page p ON p.id = s.pageId
     WHERE v.id = ?`,
  )
    .bind(versionId)
    .first<{
      id: string;
      sectionId: string;
      number: number;
      state: string;
      pageId: string;
      sectionKey: string;
      pageTitle: string;
    }>();

  if (!version) return error(404, 'Version not found.');
  if (isMainAdmin(user)) return error(400, 'Main Admin publishes directly without submitting for approval.');
  if (version.state !== 'DRAFT') return error(409, 'Only DRAFT versions can be submitted.');

  const canSubmit =
    (await hasPermission(env, user, 'content.submit', { pageId: version.pageId, sectionId: version.sectionId })) ||
    (await hasPermission(env, user, 'content.edit', { pageId: version.pageId, sectionId: version.sectionId }));
  if (!canSubmit) return error(403, 'Forbidden.');

  const requestId = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`UPDATE ContentVersion SET state = 'PENDING' WHERE id = ? AND state = 'DRAFT'`).bind(versionId),
    env.DB.prepare(
      `INSERT INTO ApprovalRequest (id, versionId, submitterId, status, createdAt) VALUES (?, ?, ?, 'PENDING', ?)`,
    ).bind(requestId, versionId, user.id, now),
  ]);

  // Notify responsible Sub-Admins and Main Admins
  await notifySubAdminsForContent(
    env,
    version.pageId,
    version.sectionId,
    'CONTENT_SUBMITTED',
    'Content awaiting review',
    `${user.name} submitted ${version.pageTitle} · ${version.sectionKey} (v${version.number}).`,
    requestId,
    'ApprovalRequest',
    user.id,
  );
  await notifyMainAdmins(
    env,
    'CONTENT_SUBMITTED',
    'Content awaiting review',
    `${user.name} submitted ${version.pageTitle} · ${version.sectionKey} (v${version.number}).`,
    requestId,
    'ApprovalRequest',
    user.id,
  );
  await recordSectionActivity(env, {
    userId: user.id,
    pageId: version.pageId,
    sectionId: version.sectionId,
    actionType: 'Draft Submitted',
    contentType: 'Section',
    fieldName: version.sectionKey,
    oldValue: 'DRAFT',
    newValue: `v${version.number} submitted`,
    status: 'PENDING',
    details: { versionId, requestId, number: version.number },
  });
  await audit(env, user.id, 'version.submit', 'ContentVersion', versionId, { requestId });
  return json({ requestId, status: 'PENDING' });
}

export async function handleListApprovals(env: Env, user: SessionUser): Promise<Response> {
  const rows = await env.DB.prepare(
    `SELECT r.id, r.status, r.comment, r.createdAt, r.reviewedAt, r.overrideById, r.overrideAction, r.overrideAt,
            v.id AS versionId, v.number, v.sectionId, s.sectionKey, s.sectionType, s.pageId, p.title AS pageTitle,
            u.id AS submitterId, u.name AS submitterName, u.role AS submitterRole,
            rev.name AS reviewerName
     FROM ApprovalRequest r
     JOIN ContentVersion v ON v.id = r.versionId
     JOIN Section s ON s.id = v.sectionId
     JOIN Page p ON p.id = s.pageId
     JOIN User u ON u.id = r.submitterId
     LEFT JOIN User rev ON rev.id = r.reviewerId
     ${isMainAdmin(user) || isSubAdmin(user) ? '' : 'WHERE r.submitterId = ?'}
     ORDER BY r.createdAt DESC LIMIT 100`,
  );

  const bound =
    isMainAdmin(user) || isSubAdmin(user) ? rows : rows.bind(user.id);

  const result = await bound.all<{
    id: string;
    status: string;
    comment: string | null;
    createdAt: string;
    reviewedAt: string | null;
    overrideById: string | null;
    overrideAction: string | null;
    overrideAt: string | null;
    versionId: string;
    number: number;
    sectionId: string;
    sectionKey: string;
    sectionType: string;
    pageId: string;
    pageTitle: string;
    submitterId: string;
    submitterName: string;
    submitterRole: string;
    reviewerName: string | null;
  }>();

  if (isGenericAdmin(user)) return json({ approvals: result.results ?? [] });
  if (!isSubAdmin(user) && !isMainAdmin(user)) return json({ approvals: result.results ?? [] });

  const scoped: typeof result.results = [];
  for (const r of result.results ?? []) {
    if (isSubAdmin(user) && r.submitterRole !== 'EMPLOYEE') continue;
    if (await hasPermission(env, user, 'content.approve', { pageId: r.pageId, sectionId: r.sectionId })) {
      scoped.push(r);
    } else if (r.submitterId === user.id) {
      scoped.push(r);
    }
  }
  return json({ approvals: scoped });
}

export async function handleApprovalPreview(env: Env, user: SessionUser, requestId: string): Promise<Response> {
  const row = await env.DB.prepare(
    `SELECT r.id, r.status, r.comment, r.createdAt, r.reviewedAt, r.submitterId, r.versionId,
            v.number, v.content AS proposedContent, v.state AS versionState,
            s.id AS sectionId, s.sectionKey, s.sectionType, s.pageId,
            p.title AS pageTitle, p.slug AS pageSlug,
            u.name AS submitterName, u.role AS submitterRole,
            rev.name AS reviewerName,
            lv.content AS liveContent, lv.number AS liveNumber
     FROM ApprovalRequest r
     JOIN ContentVersion v ON v.id = r.versionId
     JOIN Section s ON s.id = v.sectionId
     JOIN Page p ON p.id = s.pageId
     JOIN User u ON u.id = r.submitterId
     LEFT JOIN User rev ON rev.id = r.reviewerId
     LEFT JOIN LiveSection ls ON ls.sectionId = s.id
     LEFT JOIN ContentVersion lv ON lv.id = ls.versionId
     WHERE r.id = ?`,
  )
    .bind(requestId)
    .first<{
      id: string;
      status: string;
      comment: string | null;
      createdAt: string;
      reviewedAt: string | null;
      submitterId: string;
      versionId: string;
      number: number;
      proposedContent: string;
      versionState: string;
      sectionId: string;
      sectionKey: string;
      sectionType: string;
      pageId: string;
      pageTitle: string;
      pageSlug: string;
      submitterName: string;
      submitterRole: string;
      reviewerName: string | null;
      liveContent: string | null;
      liveNumber: number | null;
    }>();

  if (!row) return error(404, 'Approval request not found.');

  // Strict RBAC check for approval previews (B.6, M.19)
  let authorized = false;
  if (isGenericAdmin(user) || row.submitterId === user.id) {
    authorized = true;
  } else if (isMainAdmin(user)) {
    authorized = await hasPermission(env, user, 'content.approve', { pageId: row.pageId, sectionId: row.sectionId });
  } else if (isSubAdmin(user)) {
    if (row.submitterRole === 'EMPLOYEE') {
      authorized = await hasPermission(env, user, 'content.approve', { pageId: row.pageId, sectionId: row.sectionId });
    }
  }
  if (!authorized) {
    return error(403, 'You are not authorized to preview this approval request.');
  }

  const existingContent = (safeJsonParse(row.liveContent, {}) ?? {}) as Record<string, unknown>;
  const proposedContent = (safeJsonParse(row.proposedContent, {}) ?? {}) as Record<string, unknown>;
  const diff = computeContentDiff(row.liveContent ? existingContent : null, proposedContent);

  return json({
    approval: {
      id: row.id,
      status: row.status,
      comment: row.comment,
      createdAt: row.createdAt,
      reviewedAt: row.reviewedAt,
      versionId: row.versionId,
      versionNumber: row.number,
      versionState: row.versionState,
      liveNumber: row.liveNumber,
      sectionId: row.sectionId,
      sectionKey: row.sectionKey,
      sectionType: row.sectionType,
      pageId: row.pageId,
      pageTitle: row.pageTitle,
      pageSlug: row.pageSlug,
      submitterName: row.submitterName,
      submitterRole: row.submitterRole,
      reviewerName: row.reviewerName,
    },
    modificationType: diff.modificationType,
    contentType: diff.contentType,
    existingContent,
    proposedContent,
    changedFields: diff.changedFields,
  });
}

export async function handleReview(
  env: Env,
  user: SessionUser,
  requestId: string,
  decision: 'APPROVED' | 'REJECTED',
  comment?: string,
): Promise<Response> {
  if (!isMainAdmin(user) && !isSubAdmin(user)) return error(403, 'Forbidden.');

  const req = await env.DB.prepare(
    `SELECT r.id, r.versionId, r.status, r.submitterId, v.sectionId, v.number, v.state AS versionState, s.pageId, s.sectionKey, p.title AS pageTitle, u.role AS submitterRole
     FROM ApprovalRequest r
     JOIN ContentVersion v ON v.id = r.versionId
     JOIN Section s ON s.id = v.sectionId
     JOIN Page p ON p.id = s.pageId
     JOIN User u ON u.id = r.submitterId
     WHERE r.id = ?`,
  )
    .bind(requestId)
    .first<{
      id: string;
      versionId: string;
      status: string;
      submitterId: string;
      sectionId: string;
      number: number;
      versionState: string;
      pageId: string;
      sectionKey: string;
      pageTitle: string;
      submitterRole: string;
    }>();

  if (!req) return error(404, 'Approval request not found.');
  if (decision === 'REJECTED' && req.versionState === 'PUBLISHED') {
    return error(409, 'This version is already published live and cannot be rejected.');
  }

  if (isSubAdmin(user)) {
    if (req.submitterId === user.id) return error(403, 'You cannot approve your own submission.');
    if (req.submitterRole !== 'EMPLOYEE') return error(403, 'Sub-Admins can review Employee submissions only.');
    if (!(await hasPermission(env, user, 'content.approve', { pageId: req.pageId, sectionId: req.sectionId }))) {
      return error(403, 'You do not have approval permission for this section.');
    }
  } else if (!isGenericAdmin(user)) {
    if (req.submitterId === user.id) return error(403, 'You cannot approve your own submission.');
    if (!(await hasPermission(env, user, 'content.approve', { pageId: req.pageId, sectionId: req.sectionId }))) {
      return error(403, 'You do not have approval permission for this section.');
    }
  }

  // Atomic conditional guard prevents duplicate approvals / concurrent publishing.
  const now = new Date().toISOString();
  const guard = await env.DB.prepare(
    `UPDATE ApprovalRequest
     SET status = ?, reviewerId = ?, comment = ?, reviewedAt = ?
     WHERE id = ? AND status = 'PENDING'`,
  )
    .bind(decision, user.id, comment ?? null, now, requestId)
    .run();

  if ((guard.meta?.changes ?? 0) === 0) {
    return error(409, 'Request has already been reviewed.');
  }

  await env.DB.batch([
    env.DB.prepare(`UPDATE ContentVersion SET state = ? WHERE id = ?`).bind(
      decision === 'APPROVED' ? 'PUBLISHED' : 'REJECTED',
      req.versionId,
    ),
    ...(decision === 'APPROVED'
      ? [
          publishStatements(env, req.versionId),
          env.DB.prepare(
            `INSERT INTO Publication (id, versionId, publisherId, reason, publishedAt) VALUES (?, ?, ?, ?, ?)`,
          ).bind(crypto.randomUUID(), req.versionId, user.id, 'Approved', now),
        ]
      : []),
  ]);
  if (decision === 'APPROVED') {
    await syncPairedClientSection(env, req.sectionId, req.versionId, user.id, now);
  }

  await notify(
    env,
    req.submitterId,
    decision === 'APPROVED' ? 'CONTENT_APPROVED' : 'CONTENT_REJECTED',
    decision === 'APPROVED' ? 'Content approved & published' : 'Content rejected',
    `${req.pageTitle} · ${req.sectionKey} (v${req.number}) was ${decision.toLowerCase()} by ${user.name}.${comment ? ` Note: ${comment}` : ''}`,
    requestId,
    'ApprovalRequest',
  );
  await notifyMainAdmins(
    env,
    'CONTENT_DECISION',
    `Content ${decision.toLowerCase()}`,
    `${user.name} ${decision.toLowerCase()} ${req.pageTitle} · ${req.sectionKey} (v${req.number}).`,
    requestId,
    'ApprovalRequest',
    user.id,
  );
  await recordSectionActivity(env, {
    userId: req.submitterId,
    pageId: req.pageId,
    sectionId: req.sectionId,
    actionType: decision === 'APPROVED' ? 'Change Approved' : 'Change Rejected',
    contentType: 'Section',
    fieldName: req.sectionKey,
    oldValue: `v${req.number} PENDING`,
    newValue: decision,
    status: decision,
    details: { requestId, versionId: req.versionId, reviewer: user.name, comment },
  });
  if (decision === 'APPROVED') {
    await recordSectionActivity(env, {
      userId: user.id,
      pageId: req.pageId,
      sectionId: req.sectionId,
      actionType: 'Content Published',
      contentType: 'Section',
      fieldName: req.sectionKey,
      oldValue: `v${req.number} PENDING`,
      newValue: `v${req.number} PUBLISHED`,
      status: 'PUBLISHED',
      details: { requestId, versionId: req.versionId },
    });
  }
  await audit(env, user.id, `approval.${decision.toLowerCase()}`, 'ApprovalRequest', requestId, {
    versionId: req.versionId,
    comment,
  });

  return json({ ok: true, status: decision });
}

export async function handleOverrideReview(
  env: Env,
  user: SessionUser,
  requestId: string,
  decision: 'APPROVED' | 'REJECTED',
  comment?: string,
): Promise<Response> {
  if (!isMainAdmin(user)) return error(403, 'Only Main Admin can override review decisions.');

  const req = await env.DB.prepare(
    `SELECT r.id, r.versionId, r.status, r.submitterId, r.reviewerId, v.sectionId, v.number, s.pageId, s.sectionKey, p.title AS pageTitle
     FROM ApprovalRequest r
     JOIN ContentVersion v ON v.id = r.versionId
     JOIN Section s ON s.id = v.sectionId
     JOIN Page p ON p.id = s.pageId
     WHERE r.id = ?`,
  )
    .bind(requestId)
    .first<{
      id: string;
      versionId: string;
      status: string;
      submitterId: string;
      reviewerId: string | null;
      sectionId: string;
      number: number;
      pageId: string;
      sectionKey: string;
      pageTitle: string;
    }>();

  if (!req) return error(404, 'Approval request not found.');
  const now = new Date().toISOString();

  const statements: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE ApprovalRequest
       SET status = ?, overrideById = ?, overrideAction = ?, overrideAt = ?, comment = COALESCE(?, comment)
       WHERE id = ?`,
    ).bind(decision, user.id, decision, now, comment ?? null, requestId),
    env.DB.prepare(`UPDATE ContentVersion SET state = ? WHERE id = ?`).bind(
      decision === 'APPROVED' ? 'PUBLISHED' : 'REJECTED',
      req.versionId,
    ),
  ];

  let revertedPrevId: string | null = null;
  if (decision === 'APPROVED') {
    statements.push(
      publishStatements(env, req.versionId),
      env.DB.prepare(
        `INSERT INTO Publication (id, versionId, publisherId, reason, publishedAt) VALUES (?, ?, ?, 'Main Admin override', ?)`,
      ).bind(crypto.randomUUID(), req.versionId, user.id, now),
    );
  } else {
    // If overriding an approved version to REJECTED, revert LiveSection to the previous published/approved version.
    const currentLive = await env.DB.prepare(`SELECT versionId FROM LiveSection WHERE sectionId = ?`)
      .bind(req.sectionId)
      .first<{ versionId: string }>();
    if (currentLive?.versionId === req.versionId) {
      const prev = await env.DB.prepare(
        `SELECT id FROM ContentVersion WHERE sectionId = ? AND id != ? AND state IN ('PUBLISHED', 'APPROVED') ORDER BY number DESC LIMIT 1`,
      )
        .bind(req.sectionId, req.versionId)
        .first<{ id: string }>();
      if (prev) {
        revertedPrevId = prev.id;
        statements.push(
          env.DB.prepare(`UPDATE ContentVersion SET state = 'PUBLISHED' WHERE id = ?`).bind(prev.id),
          publishStatements(env, prev.id),
        );
      } else {
        statements.push(env.DB.prepare(`DELETE FROM LiveSection WHERE sectionId = ?`).bind(req.sectionId));
      }
    }
  }

  await env.DB.batch(statements);
  if (decision === 'APPROVED') {
    await syncPairedClientSection(env, req.sectionId, req.versionId, user.id, now);
  } else if (revertedPrevId) {
    await syncPairedClientSection(env, req.sectionId, revertedPrevId, user.id, now);
  }
  await notify(
    env,
    req.submitterId,
    'CONTENT_OVERRIDDEN',
    'Main Admin decision override',
    `Main Admin overrode ${req.pageTitle} · ${req.sectionKey} (v${req.number}) to ${decision}.`,
    requestId,
    'ApprovalRequest',
  );
  await audit(env, user.id, `approval.override_${decision.toLowerCase()}`, 'ApprovalRequest', requestId, {
    previousStatus: req.status,
    comment,
  });

  return json({ ok: true, status: decision, overridden: true });
}

export async function handlePublish(
  env: Env,
  user: SessionUser,
  versionId: string,
  reason?: string,
): Promise<Response> {
  const version = await env.DB.prepare(
    `SELECT v.id, v.sectionId, v.state, s.pageId FROM ContentVersion v JOIN Section s ON s.id = v.sectionId WHERE v.id = ?`,
  )
    .bind(versionId)
    .first<{ id: string; sectionId: string; state: string; pageId: string }>();
  if (!version) return error(404, 'Version not found.');
  if (version.state !== 'APPROVED' && version.state !== 'PENDING' && version.state !== 'DRAFT') {
    return error(409, 'Version cannot be published.');
  }

  const canDirectPublish =
    isMainAdmin(user) ||
    (await hasPermission(env, user, 'content.publish', { pageId: version.pageId, sectionId: version.sectionId }));
  if (!canDirectPublish) {
    return error(403, 'Direct publish requires an explicit PUBLISH permission on this section.');
  }

  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`UPDATE ContentVersion SET state = 'PUBLISHED' WHERE id = ?`).bind(versionId),
    env.DB.prepare(
      `UPDATE ApprovalRequest SET status = 'APPROVED', reviewerId = ?, reviewedAt = ? WHERE versionId = ? AND status = 'PENDING'`,
    ).bind(user.id, now, versionId),
    publishStatements(env, versionId),
    env.DB.prepare(
      `INSERT INTO Publication (id, versionId, publisherId, reason, publishedAt) VALUES (?, ?, ?, ?, ?)`,
    ).bind(crypto.randomUUID(), versionId, user.id, reason ?? 'Direct publish', now),
  ]);
  await syncPairedClientSection(env, version.sectionId, versionId, user.id, now);
  await recordSectionActivity(env, {
    userId: user.id,
    pageId: version.pageId,
    sectionId: version.sectionId,
    actionType: 'Content Published',
    contentType: 'Section',
    fieldName: version.sectionId,
    oldValue: version.state,
    newValue: 'PUBLISHED',
    status: 'PUBLISHED',
    details: { versionId, reason: reason ?? 'Direct publish' },
  });
  await audit(env, user.id, 'version.publish', 'ContentVersion', versionId, { reason });
  return json({ ok: true, status: 'PUBLISHED' });
}

export async function handleRollback(
  env: Env,
  user: SessionUser,
  sectionId: string,
  versionId?: string,
): Promise<Response> {
  if (!isMainAdmin(user)) return error(403, 'Main Admin only.');
  let target = versionId;
  if (!target) {
    const prev = await env.DB.prepare(
      `SELECT id FROM ContentVersion WHERE sectionId = ? ORDER BY number DESC LIMIT 1 OFFSET 1`,
    )
      .bind(sectionId)
      .first<{ id: string }>();
    target = prev?.id;
  }
  if (!target) return error(404, 'No earlier version to roll back to.');

  const exists = await env.DB.prepare(`SELECT id FROM ContentVersion WHERE id = ? AND sectionId = ?`)
    .bind(target, sectionId)
    .first();
  if (!exists) return error(404, 'Version not found for this section.');

  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`UPDATE ContentVersion SET state = 'PUBLISHED' WHERE id = ?`).bind(target),
    publishStatements(env, target),
    env.DB.prepare(
      `INSERT INTO Publication (id, versionId, publisherId, reason, publishedAt) VALUES (?, ?, ?, 'Rollback', ?)`,
    ).bind(crypto.randomUUID(), target, user.id, now),
  ]);
  await syncPairedClientSection(env, sectionId, target, user.id, now);
  await audit(env, user.id, 'section.rollback', 'Section', sectionId, { versionId: target });
  return json({ ok: true, versionId: target });
}

export async function handleMediaUpload(request: Request, env: Env, user: SessionUser): Promise<Response> {
  const allowed =
    isMainAdmin(user) ||
    (await hasModuleAccess(env, user, 'module.media')) ||
    (await hasModuleAccess(env, user, 'module.section_editor')) ||
    (await hasBlogPermission(env, user, 'media'));
  if (!allowed) return error(403, 'Media upload permission required.');

  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return error(400, 'file is required.');
  if (!ALLOWED_MEDIA.has(file.type)) return error(415, 'Unsupported media type.');
  if (file.size > MAX_UPLOAD_BYTES) return error(413, 'File too large.');

  const buf = await file.arrayBuffer();
  if (!hasValidMediaSignature(file.type, buf)) {
    return error(415, 'File binary signature does not match declared media type.');
  }

  const ext = ALLOWED_EXT_BY_MIME[file.type] ?? '';
  const key = `uploads/${crypto.randomUUID()}${ext}`;
  await env.MEDIA_BUCKET.put(key, buf, { httpMetadata: { contentType: file.type } });
  const publicUrl = `${mediaBaseUrl(request, env)}/${key}`;
  const id = crypto.randomUUID();
  const website = await env.DB.prepare(`SELECT id FROM Website LIMIT 1`).first<{ id: string }>();
  if (!website) return error(500, 'No website row. Run the seed.');

  await env.DB.prepare(
    `INSERT INTO Media (id, websiteId, storageKey, publicUrl, mimeType, sizeBytes, altText, uploadedById, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, website.id, key, publicUrl, file.type, file.size, String(form?.get('altText') ?? ''), user.id, new Date().toISOString())
    .run();
  await audit(env, user.id, 'media.upload', 'Media', id, { key });
  return json({ id, key, publicUrl }, { status: 201 });
}

export async function handleListMedia(request: Request, env: Env, user: SessionUser): Promise<Response> {
  const website = await env.DB.prepare(`SELECT id FROM Website LIMIT 1`).first<{ id: string }>();
  if (!website) return error(500, 'No website row. Run the seed.');
  const base = mediaBaseUrl(request, env);
  const canSeeAll = isMainAdmin(user) || isSubAdmin(user) || user.role === 'EMPLOYEE';
  if (!canSeeAll) return error(403, 'Forbidden.');

  const rows = await env.DB.prepare(
    `SELECT m.id, m.storageKey, m.publicUrl, m.mimeType, m.sizeBytes, m.altText, m.uploadedById, m.createdAt, u.name AS uploaderName
     FROM Media m LEFT JOIN User u ON u.id = m.uploadedById WHERE m.websiteId = ? ORDER BY m.createdAt DESC`,
  )
    .bind(website.id)
    .all<{
      id: string;
      storageKey: string;
      publicUrl: string | null;
      mimeType: string;
      sizeBytes: number;
      altText: string | null;
      uploadedById: string;
      createdAt: string;
      uploaderName: string | null;
    }>();

  const ctx = await loadMediaUsageContext(env);
  return json({
    medias: (rows.results ?? []).map((row) => {
      const resolvedUrl = row.publicUrl ?? `${base}/${String(row.storageKey)}`;
      const usage = getMediaReferenceCounts(ctx, row.storageKey, resolvedUrl);
      return {
        ...row,
        publicUrl: resolvedUrl,
        ...usage,
      };
    }),
  });
}

export async function handleUpdateMedia(
  request: Request,
  env: Env,
  user: SessionUser,
  mediaId: string,
): Promise<Response> {
  const row = await env.DB.prepare(
    `SELECT id, storageKey, publicUrl, mimeType, sizeBytes, altText, uploadedById, createdAt
     FROM Media WHERE id = ?`,
  )
    .bind(mediaId)
    .first<{
      id: string;
      storageKey: string;
      publicUrl: string | null;
      mimeType: string;
      sizeBytes: number;
      altText: string | null;
      uploadedById: string;
      createdAt: string;
    }>();

  if (!row) return error(404, 'Media item not found.');
  if (!isMainAdmin(user) && row.uploadedById !== user.id) {
    return error(403, 'You can modify only your own uploads.');
  }

  const body = await readJson<{ altText?: string; publicUrl?: string; regenerateUrl?: boolean }>(request);
  if (!body) return error(400, 'Invalid JSON body.');

  const ctx = await loadMediaUsageContext(env);
  const usage = getMediaReferenceCounts(ctx, row.storageKey, row.publicUrl);

  const nextAlt = body.altText !== undefined ? String(body.altText).trim() : (row.altText ?? '');
  let nextUrl = row.publicUrl ?? `${mediaBaseUrl(request, env)}/${row.storageKey}`;

  if (body.regenerateUrl || body.publicUrl !== undefined) {
    if (usage.isPublished) {
      return error(409, 'This file is already published on the live website. Upload a new file for a new draft instead.');
    }
    const candidate = body.regenerateUrl
      ? `${mediaBaseUrl(request, env)}/${row.storageKey}`
      : String(body.publicUrl ?? '').trim();
    if (!isValidMediaUrl(candidate)) {
      return error(400, 'Enter a valid http(s) URL or /api/public/media/... path.');
    }
    nextUrl = candidate;
    if (nextUrl !== row.publicUrl) {
      await rewriteDraftMediaReferences(env, ctx, row.storageKey, row.publicUrl, nextUrl);
    }
  }

  await env.DB.prepare(`UPDATE Media SET altText = ?, publicUrl = ? WHERE id = ?`)
    .bind(nextAlt, nextUrl, mediaId)
    .run();
  await audit(env, user.id, 'media.update', 'Media', mediaId, {
    altText: nextAlt,
    publicUrl: nextUrl,
    regenerated: Boolean(body.regenerateUrl),
  });

  return json({
    ok: true,
    media: {
      ...row,
      altText: nextAlt,
      publicUrl: nextUrl,
      ...usage,
    },
  });
}

export async function handleReplaceMedia(
  request: Request,
  env: Env,
  user: SessionUser,
  mediaId: string,
): Promise<Response> {
  const row = await env.DB.prepare(
    `SELECT id, storageKey, publicUrl, mimeType, sizeBytes, altText, uploadedById
     FROM Media WHERE id = ?`,
  )
    .bind(mediaId)
    .first<{
      id: string;
      storageKey: string;
      publicUrl: string | null;
      mimeType: string;
      sizeBytes: number;
      altText: string | null;
      uploadedById: string;
    }>();

  if (!row) return error(404, 'Media item not found.');
  if (!isMainAdmin(user) && row.uploadedById !== user.id) {
    return error(403, 'You can replace only your own uploads.');
  }

  const ctx = await loadMediaUsageContext(env);
  const usage = getMediaReferenceCounts(ctx, row.storageKey, row.publicUrl);
  if (usage.isPublished || usage.isPending) {
    return error(409, 'This file is referenced by live or pending review content and cannot be overwritten. Upload a new file instead.');
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return error(400, 'Replacement file is required.');
  if (!ALLOWED_MEDIA.has(file.type)) return error(415, 'Unsupported media type.');
  if (file.size > MAX_UPLOAD_BYTES) return error(413, 'File too large.');

  const buf = await file.arrayBuffer();
  if (!hasValidMediaSignature(file.type, buf)) {
    return error(415, 'File binary signature does not match declared media type.');
  }

  const ext = ALLOWED_EXT_BY_MIME[file.type] ?? '';
  const newKey = `uploads/${crypto.randomUUID()}${ext}`;
  await env.MEDIA_BUCKET.put(newKey, buf, { httpMetadata: { contentType: file.type } });
  const newUrl = `${mediaBaseUrl(request, env)}/${newKey}`;
  const altTextRaw = form?.get('altText');
  const nextAlt = altTextRaw !== null && altTextRaw !== undefined ? String(altTextRaw).trim() : (row.altText ?? '');

  await env.DB.prepare(
    `UPDATE Media SET storageKey = ?, publicUrl = ?, mimeType = ?, sizeBytes = ?, altText = ? WHERE id = ?`,
  )
    .bind(newKey, newUrl, file.type, file.size, nextAlt, mediaId)
    .run();

  await rewriteDraftMediaReferences(env, ctx, row.storageKey, row.publicUrl, newUrl);
  if (row.storageKey !== newKey) {
    await env.MEDIA_BUCKET.delete(row.storageKey).catch(() => undefined);
  }
  await audit(env, user.id, 'media.replace', 'Media', mediaId, {
    previousKey: row.storageKey,
    newKey,
  });

  return json({
    ok: true,
    id: mediaId,
    key: newKey,
    publicUrl: newUrl,
    mimeType: file.type,
    sizeBytes: file.size,
    altText: nextAlt,
  });
}

export async function handleDeleteMedia(env: Env, user: SessionUser, mediaId: string): Promise<Response> {
  const row = await env.DB.prepare(
    `SELECT id, storageKey, publicUrl, uploadedById FROM Media WHERE id = ?`,
  )
    .bind(mediaId)
    .first<{
      id: string;
      storageKey: string;
      publicUrl: string | null;
      uploadedById: string;
    }>();

  if (!row) return error(404, 'Media item not found.');
  if (!isMainAdmin(user) && row.uploadedById !== user.id) {
    return error(403, 'You can delete only your own uploads.');
  }

  const ctx = await loadMediaUsageContext(env);
  const usage = getMediaReferenceCounts(ctx, row.storageKey, row.publicUrl);
  if (usage.isPublished || usage.isPending) {
    return error(409, 'This file is currently used by live or pending review content. Wait for review or publish an update first.');
  }

  await rewriteDraftMediaReferences(env, ctx, row.storageKey, row.publicUrl, '');
  await env.MEDIA_BUCKET.delete(row.storageKey).catch(() => undefined);
  await env.DB.prepare(`DELETE FROM Media WHERE id = ?`).bind(mediaId).run();
  await audit(env, user.id, 'media.delete', 'Media', mediaId, { key: row.storageKey });

  return json({ ok: true });
}

export async function handleListNavigation(env: Env, user: SessionUser): Promise<Response> {
  if (!isMainAdmin(user)) return error(403, 'Main Admin only.');
  const rows = await env.DB.prepare(`SELECT id, label, href, sortOrder, visible FROM NavigationItem ORDER BY sortOrder ASC`).all();
  return json({ items: rows.results ?? [] });
}

export async function handleSaveNavigation(request: Request, env: Env, user: SessionUser): Promise<Response> {
  if (!isMainAdmin(user)) return error(403, 'Main Admin only.');
  const body = await readJson<{ items?: { id?: string; label: string; href: string; sortOrder: number; visible: boolean }[] }>(request);
  if (!Array.isArray(body?.items)) return error(400, 'items array is required.');
  const website = await env.DB.prepare(`SELECT id FROM Website LIMIT 1`).first<{ id: string }>();
  if (!website) return error(500, 'No website row seeded.');

  const stmts = [env.DB.prepare(`DELETE FROM NavigationItem WHERE websiteId = ?`).bind(website.id)];
  for (const [idx, item] of body.items.entries()) {
    const label = String(item.label ?? '').trim();
    const href = String(item.href ?? '').trim();
    if (!label || !href) continue;
    if (!isSafePublicUrl(href)) {
      return error(400, `Invalid navigation URL "${href}".`);
    }
    stmts.push(
      env.DB.prepare(
        `INSERT INTO NavigationItem (id, websiteId, label, href, sortOrder, visible) VALUES (?, ?, ?, ?, ?, ?)`,
      ).bind(item.id || crypto.randomUUID(), website.id, label, href, item.sortOrder ?? idx + 1, item.visible ? 1 : 0),
    );
  }
  await env.DB.batch(stmts);
  await audit(env, user.id, 'navigation.update', 'NavigationItem', website.id, { count: body.items.length });
  return json({ ok: true });
}

export async function handleGetSettings(env: Env, user: SessionUser): Promise<Response> {
  if (!isMainAdmin(user)) return error(403, 'Main Admin only.');
  const ws = await env.DB.prepare(
    `SELECT ws.websiteId, ws.maintenanceMode, ws.maintenanceMessage, ws.approvalRequired, ws.blogFeedUrl,
            ws.sessionIdleTimeoutMinutes, ws.passwordExpiryDays, ws.updatedAt,
            ads.defaultDisableDays
     FROM WebsiteSetting ws
     LEFT JOIN AccountDisableSetting ads ON ads.websiteId = ws.websiteId
     LIMIT 1`,
  ).first();
  return json({ settings: ws });
}

export async function handleUpdateSettings(request: Request, env: Env, user: SessionUser): Promise<Response> {
  if (!isMainAdmin(user)) return error(403, 'Main Admin only.');
  const body = await readJson<{
    maintenanceMode?: boolean;
    maintenanceMessage?: string;
    approvalRequired?: boolean;
    blogFeedUrl?: string;
    defaultDisableDays?: number;
    sessionIdleTimeoutMinutes?: number;
    passwordExpiryDays?: number;
  }>(request);
  if (!body) return error(400, 'Invalid settings payload.');
  if (body.blogFeedUrl !== undefined && body.blogFeedUrl.trim() !== '') {
    let validFeed = false;
    try {
      const parsed = new URL(body.blogFeedUrl.trim());
      validFeed = parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      validFeed = false;
    }
    if (!validFeed) return error(400, 'External Blog RSS Feed URL must start with http:// or https://.');
  }
  if (
    body.sessionIdleTimeoutMinutes !== undefined &&
    (!Number.isFinite(body.sessionIdleTimeoutMinutes) ||
      body.sessionIdleTimeoutMinutes < 1 ||
      body.sessionIdleTimeoutMinutes > 1440)
  ) {
    return error(400, 'Session idle timeout must be between 1 and 1440 minutes.');
  }
  if (
    body.passwordExpiryDays !== undefined &&
    (!Number.isFinite(body.passwordExpiryDays) || body.passwordExpiryDays < 1 || body.passwordExpiryDays > 3650)
  ) {
    return error(400, 'Password auto-expiry must be between 1 and 3650 days.');
  }

  const website = await env.DB.prepare(`SELECT id FROM Website LIMIT 1`).first<{ id: string }>();
  if (!website) return error(500, 'No website row seeded.');
  const now = new Date().toISOString();

  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE WebsiteSetting
       SET maintenanceMode = COALESCE(?, maintenanceMode),
           maintenanceMessage = COALESCE(?, maintenanceMessage),
           approvalRequired = COALESCE(?, approvalRequired),
           blogFeedUrl = COALESCE(?, blogFeedUrl),
           sessionIdleTimeoutMinutes = COALESCE(?, sessionIdleTimeoutMinutes),
           passwordExpiryDays = COALESCE(?, passwordExpiryDays),
           updatedById = ?,
           updatedAt = ?
       WHERE websiteId = ?`,
    ).bind(
      typeof body.maintenanceMode === 'boolean' ? (body.maintenanceMode ? 1 : 0) : null,
      body.maintenanceMessage ?? null,
      typeof body.approvalRequired === 'boolean' ? (body.approvalRequired ? 1 : 0) : null,
      body.blogFeedUrl ?? null,
      typeof body.sessionIdleTimeoutMinutes === 'number' ? Math.round(body.sessionIdleTimeoutMinutes) : null,
      typeof body.passwordExpiryDays === 'number' ? Math.round(body.passwordExpiryDays) : null,
      user.id,
      now,
      website.id,
    ),
  ];

  if (typeof body.defaultDisableDays === 'number' && Number.isInteger(body.defaultDisableDays) && body.defaultDisableDays >= 1) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO AccountDisableSetting (websiteId, defaultDisableDays, updatedById, updatedAt)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(websiteId) DO UPDATE SET defaultDisableDays = excluded.defaultDisableDays, updatedById = excluded.updatedById, updatedAt = excluded.updatedAt`,
      ).bind(website.id, body.defaultDisableDays, user.id, now),
    );
  }

  await env.DB.batch(stmts);
  await audit(env, user.id, 'settings.update', 'WebsiteSetting', website.id, body);
  return json({ ok: true });
}

export async function handleMaintenance(
  request: Request,
  env: Env,
  user: SessionUser,
  websiteId: string,
): Promise<Response> {
  if (!isMainAdmin(user)) return error(403, 'Main Admin only.');
  const body = await readJson<{ maintenanceMode?: boolean; maintenanceMessage?: string }>(request);
  if (typeof body?.maintenanceMode !== 'boolean') return error(400, 'maintenanceMode boolean is required.');
  await env.DB.prepare(
    `UPDATE WebsiteSetting SET maintenanceMode = ?, maintenanceMessage = COALESCE(?, maintenanceMessage), updatedById = ?, updatedAt = ? WHERE websiteId = ?`,
  )
    .bind(body.maintenanceMode ? 1 : 0, body.maintenanceMessage ?? null, user.id, new Date().toISOString(), websiteId)
    .run();
  await audit(env, user.id, 'website.maintenance', 'WebsiteSetting', websiteId, body);
  return json({ ok: true });
}

export async function handleAudit(request: Request, env: Env, user: SessionUser): Promise<Response> {
  if (!isMainAdmin(user) && !isSubAdmin(user)) return error(403, 'Forbidden.');

  const url = new URL(request.url);
  const q = url.searchParams.get('q')?.trim().toLowerCase() || '';
  const entityType = url.searchParams.get('entityType')?.trim() || '';
  const pageNum = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1);
  const rawSize = Number.parseInt(url.searchParams.get('pageSize') ?? '10', 10) || 10;
  const pageSize = [10, 25, 50, 100].includes(rawSize) ? rawSize : 10;
  const offset = (pageNum - 1) * pageSize;

  const baseConditions: string[] = [];
  const baseBinds: unknown[] = [];

  if (isSubAdmin(user)) {
    baseConditions.push(`(a.actorId = ? OR u.role = 'EMPLOYEE')`);
    baseBinds.push(user.id);
  }

  const filterConditions: string[] = [...baseConditions];
  const filterBinds: unknown[] = [...baseBinds];

  if (entityType && entityType !== 'ALL') {
    filterConditions.push(`a.entityType = ?`);
    filterBinds.push(entityType);
  }
  if (q) {
    filterConditions.push(
      `(lower(a.action) LIKE ? OR lower(a.entityType) LIKE ? OR lower(COALESCE(a.entityId,'')) LIKE ? OR lower(COALESCE(u.name,'')) LIKE ? OR lower(COALESCE(u.role,'')) LIKE ? OR lower(COALESCE(a.details,'')) LIKE ?)`,
    );
    const pat = `%${q}%`;
    filterBinds.push(pat, pat, pat, pat, pat, pat);
  }

  const baseWhere = baseConditions.length ? `WHERE ${baseConditions.join(' AND ')}` : '';
  const filterWhere = filterConditions.length ? `WHERE ${filterConditions.join(' AND ')}` : '';

  const [countRow, entitySummaryRes, rowsRes] = await Promise.all([
    env.DB.prepare(
      `SELECT COUNT(*) AS total
       FROM AuditLog a LEFT JOIN User u ON u.id = a.actorId
       ${filterWhere}`,
    )
      .bind(...filterBinds)
      .first<{ total: number }>(),
    env.DB.prepare(
      `SELECT a.entityType, COUNT(*) AS count
       FROM AuditLog a LEFT JOIN User u ON u.id = a.actorId
       ${baseWhere}
       GROUP BY a.entityType
       ORDER BY count DESC, a.entityType ASC`,
    )
      .bind(...baseBinds)
      .all<{ entityType: string; count: number }>(),
    env.DB.prepare(
      `SELECT a.id, a.actorId, u.name AS actorName, u.role AS actorRole, a.action, a.entityType, a.entityId, a.details, a.createdAt
       FROM AuditLog a LEFT JOIN User u ON u.id = a.actorId
       ${filterWhere}
       ORDER BY a.createdAt DESC
       LIMIT ? OFFSET ?`,
    )
      .bind(...filterBinds, pageSize, offset)
      .all(),
  ]);

  const total = countRow?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return json({
    logs: rowsRes.results ?? [],
    total,
    page: Math.min(pageNum, totalPages),
    pageSize,
    totalPages,
    entitySummary: entitySummaryRes.results ?? [],
  });
}

export async function handleMyActivity(request: Request, env: Env, user: SessionUser): Promise<Response> {
  const url = new URL(request.url);
  const pageId = url.searchParams.get('pageId')?.trim() || '';
  const sectionId = url.searchParams.get('sectionId')?.trim() || '';
  const actionType = url.searchParams.get('actionType')?.trim() || '';
  const status = url.searchParams.get('status')?.trim() || '';
  const from = url.searchParams.get('from')?.trim() || '';
  const to = url.searchParams.get('to')?.trim() || '';
  const q = url.searchParams.get('q')?.trim().toLowerCase() || '';

  const pageNum = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1);
  const rawSize = Number.parseInt(url.searchParams.get('pageSize') ?? '10', 10) || 10;
  const pageSize = [10, 25, 50, 100].includes(rawSize) ? rawSize : 10;
  const offset = (pageNum - 1) * pageSize;

  // Always compute page-wise counts from actual ActivityLog records for the logged-in user only (E.1, E.6).
  const summaryRes = await env.DB.prepare(
    `SELECT COALESCE(al.pageId, 'general') AS pageId,
            COALESCE(p.title, 'General Activity') AS pageTitle,
            COALESCE(p.slug, '') AS pageSlug,
            COUNT(*) AS totalActivities
     FROM ActivityLog al
     LEFT JOIN Page p ON p.id = al.pageId
     WHERE al.userId = ?
     GROUP BY COALESCE(al.pageId, 'general')
     ORDER BY totalActivities DESC, pageTitle ASC`,
  )
    .bind(user.id)
    .all<{ pageId: string; pageTitle: string; pageSlug: string; totalActivities: number }>();

  const conditions: string[] = ['al.userId = ?'];
  const binds: unknown[] = [user.id];

  if (pageId) {
    if (pageId === 'general') {
      conditions.push('al.pageId IS NULL');
    } else {
      conditions.push('al.pageId = ?');
      binds.push(pageId);
    }
  }
  if (sectionId) {
    conditions.push('al.sectionId = ?');
    binds.push(sectionId);
  }
  if (actionType) {
    conditions.push('al.actionType = ?');
    binds.push(actionType);
  }
  if (status) {
    conditions.push('al.status = ?');
    binds.push(status);
  }
  if (from && Number.isFinite(Date.parse(from))) {
    conditions.push('al.createdAt >= ?');
    binds.push(new Date(from).toISOString());
  }
  if (to && Number.isFinite(Date.parse(to))) {
    const endIso = to.length === 10 ? `${to}T23:59:59.999Z` : new Date(to).toISOString();
    conditions.push('al.createdAt <= ?');
    binds.push(endIso);
  }
  if (q) {
    conditions.push(
      `(lower(COALESCE(p.title,'')) LIKE ? OR lower(COALESCE(s.sectionKey,'')) LIKE ? OR lower(al.actionType) LIKE ? OR lower(COALESCE(al.fieldName,'')) LIKE ? OR lower(COALESCE(al.oldValue,'')) LIKE ? OR lower(COALESCE(al.newValue,'')) LIKE ?)`,
    );
    const pat = `%${q}%`;
    binds.push(pat, pat, pat, pat, pat, pat);
  }

  const whereSql = conditions.join(' AND ');
  const countRow = await env.DB.prepare(
    `SELECT COUNT(*) AS total
     FROM ActivityLog al
     LEFT JOIN Page p ON p.id = al.pageId
     LEFT JOIN Section s ON s.id = al.sectionId
     WHERE ${whereSql}`,
  )
    .bind(...binds)
    .first<{ total: number }>();

  const total = countRow?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const itemsRes = await env.DB.prepare(
    `SELECT al.id, al.userId, al.pageId, al.sectionId, al.actionType, al.contentType,
            al.fieldName, al.oldValue, al.newValue, al.status, al.details, al.createdAt,
            COALESCE(p.title, 'General') AS pageTitle, p.slug AS pageSlug,
            s.sectionKey, s.sectionType, u.name AS actorName
     FROM ActivityLog al
     LEFT JOIN Page p ON p.id = al.pageId
     LEFT JOIN Section s ON s.id = al.sectionId
     JOIN User u ON u.id = al.userId
     WHERE ${whereSql}
     ORDER BY al.createdAt DESC
     LIMIT ? OFFSET ?`,
  )
    .bind(...binds, pageSize, offset)
    .all();

  return json({
    pageSummary: summaryRes.results ?? [],
    items: itemsRes.results ?? [],
    total,
    page: pageNum,
    pageSize,
    totalPages,
  });
}

export async function handleListDrafts(request: Request, env: Env, user: SessionUser): Promise<Response> {
  if (!isGenericAdmin(user)) {
    const canDraftMod = (await hasModuleAccess(env, user, 'module.drafts')) || (await hasModuleAccess(env, user, 'module.pages'));
    if (!canDraftMod) return error(403, 'Draft Management module access required.');
  }

  const url = new URL(request.url);
  const pageId = url.searchParams.get('pageId')?.trim() || '';
  const sectionId = url.searchParams.get('sectionId')?.trim() || '';
  const statusFilter = (url.searchParams.get('status') ?? 'ALL').toUpperCase();
  const dateFilter = url.searchParams.get('date')?.trim() || '';
  const q = url.searchParams.get('q')?.trim().toLowerCase() || '';

  const rows = await env.DB.prepare(
    `SELECT v.id, v.sectionId, v.number, v.content, v.state, v.authorId, v.createdAt,
            s.pageId, s.sectionKey, s.sectionType,
            p.title AS pageTitle, p.slug AS pageSlug,
            u.name AS authorName,
            lv.content AS liveContent, lv.number AS liveNumber
     FROM ContentVersion v
     JOIN Section s ON s.id = v.sectionId
     JOIN Page p ON p.id = s.pageId
     JOIN User u ON u.id = v.authorId
     LEFT JOIN LiveSection ls ON ls.sectionId = s.id
     LEFT JOIN ContentVersion lv ON lv.id = ls.versionId
     WHERE v.state IN ('DRAFT', 'PENDING', 'REJECTED')
     ORDER BY v.createdAt DESC
     LIMIT 250`,
  ).all<{
    id: string;
    sectionId: string;
    number: number;
    content: string;
    state: string;
    authorId: string;
    createdAt: string;
    pageId: string;
    sectionKey: string;
    sectionType: string;
    pageTitle: string;
    pageSlug: string;
    authorName: string;
    liveContent: string | null;
    liveNumber: number | null;
  }>();

  const out = [];
  for (const r of rows.results ?? []) {
    if (pageId && r.pageId !== pageId) continue;
    if (sectionId && r.sectionId !== sectionId) continue;
    if (statusFilter !== 'ALL' && r.state !== statusFilter) continue;
    if (dateFilter && !r.createdAt.startsWith(dateFilter)) continue;

    // Authorization scope: only return drafts belonging to user or authorized sections
    if (!isGenericAdmin(user)) {
      const allowed =
        r.authorId === user.id ||
        (await hasPermission(env, user, 'content.view', { pageId: r.pageId, sectionId: r.sectionId })) ||
        (await hasPermission(env, user, 'content.edit', { pageId: r.pageId, sectionId: r.sectionId }));
      if (!allowed) continue;
    }

    const draftObj = (safeJsonParse(r.content, {}) ?? {}) as Record<string, unknown>;
    const liveObj = (safeJsonParse(r.liveContent, {}) ?? {}) as Record<string, unknown>;
    const diff = computeContentDiff(r.liveContent ? liveObj : null, draftObj);
    const summaryText =
      String(draftObj.title ?? draftObj.heading ?? draftObj.eyebrow ?? draftObj.content ?? '')
        .replace(/<[^>]+>/g, '')
        .trim()
        .slice(0, 120) || `${r.sectionKey} v${r.number}`;

    if (
      q &&
      !r.pageTitle.toLowerCase().includes(q) &&
      !r.sectionKey.toLowerCase().includes(q) &&
      !summaryText.toLowerCase().includes(q) &&
      !diff.contentType.toLowerCase().includes(q)
    ) {
      continue;
    }

    const canSubmit = !isMainAdmin(user) && r.state === 'DRAFT' && (await hasPermission(env, user, 'content.submit', { pageId: r.pageId, sectionId: r.sectionId }));
    const canDelete = r.state !== 'PENDING' && (isMainAdmin(user) || r.authorId === user.id);

    out.push({
      id: r.id,
      pageId: r.pageId,
      pageTitle: r.pageTitle,
      pageSlug: r.pageSlug,
      sectionId: r.sectionId,
      sectionKey: r.sectionKey,
      sectionType: r.sectionType,
      number: r.number,
      liveNumber: r.liveNumber,
      contentType: diff.contentType,
      modificationType: diff.modificationType,
      summary: summaryText,
      status: r.state,
      authorId: r.authorId,
      authorName: r.authorName,
      createdAt: r.createdAt,
      existingContent: liveObj,
      draftContent: draftObj,
      changedFields: diff.changedFields,
      canSubmit,
      canDelete,
    });
  }

  return json({ drafts: out });
}

export async function handleDeleteDraft(env: Env, user: SessionUser, versionId: string): Promise<Response> {
  const ver = await env.DB.prepare(
    `SELECT v.id, v.sectionId, v.number, v.state, v.authorId, s.pageId, s.sectionKey,
            EXISTS(SELECT 1 FROM LiveSection ls WHERE ls.versionId = v.id) AS isLive
     FROM ContentVersion v
     JOIN Section s ON s.id = v.sectionId
     WHERE v.id = ?`,
  )
    .bind(versionId)
    .first<{
      id: string;
      sectionId: string;
      number: number;
      state: string;
      authorId: string;
      pageId: string;
      sectionKey: string;
      isLive: number;
    }>();

  if (!ver) return error(404, 'Draft not found.');
  if (ver.isLive || ver.state === 'PUBLISHED') return error(409, 'Live published versions cannot be deleted.');
  if (ver.state === 'PENDING') return error(409, 'Drafts currently pending approval cannot be deleted.');
  if (!isMainAdmin(user) && ver.authorId !== user.id) return error(403, 'You can only delete your own drafts.');

  await env.DB.prepare(`DELETE FROM ApprovalRequest WHERE versionId = ? AND status != 'PENDING'`).bind(versionId).run();
  await env.DB.prepare(`DELETE FROM Publication WHERE versionId = ?`).bind(versionId).run();
  await env.DB.prepare(`DELETE FROM ContentVersion WHERE id = ?`).bind(versionId).run();

  await recordSectionActivity(env, {
    userId: user.id,
    pageId: ver.pageId,
    sectionId: ver.sectionId,
    actionType: 'Draft Deleted',
    contentType: 'Section',
    fieldName: ver.sectionKey,
    oldValue: `v${ver.number} (${ver.state})`,
    newValue: 'DELETED',
    status: 'DELETED',
    details: { versionId },
  });
  await audit(env, user.id, 'draft.delete', 'ContentVersion', versionId, { sectionKey: ver.sectionKey, number: ver.number });
  return json({ ok: true });
}

export async function handleListNotifications(env: Env, user: SessionUser): Promise<Response> {
  const rows = await env.DB.prepare(
    `SELECT id, type, title, message, referenceId, referenceType, isRead, createdAt
     FROM Notification WHERE recipientId = ? ORDER BY createdAt DESC LIMIT 80`,
  )
    .bind(user.id)
    .all();
  return json({ notifications: rows.results ?? [] });
}

export async function handleMarkNotificationRead(env: Env, user: SessionUser, id: string): Promise<Response> {
  await env.DB.prepare(`UPDATE Notification SET isRead = 1 WHERE id = ? AND recipientId = ?`).bind(id, user.id).run();
  return json({ ok: true });
}

export async function handleMarkAllNotificationsRead(env: Env, user: SessionUser): Promise<Response> {
  await env.DB.prepare(`UPDATE Notification SET isRead = 1 WHERE recipientId = ?`).bind(user.id).run();
  return json({ ok: true });
}
