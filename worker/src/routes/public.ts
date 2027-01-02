import { getPrisma } from '../db';
import { error, json } from '../security';
import type { Env } from '../types';

export async function handlePublicSettings(env: Env): Promise<Response> {
  const prisma = getPrisma(env);
  const [row, emailSetting] = await Promise.all([
    prisma.websiteSetting.findFirst({
      select: { maintenanceMode: true, maintenanceMessage: true, blogFeedUrl: true },
    }),
    env.DB.prepare(`SELECT emailOtpEnabled FROM EmailSetting LIMIT 1`)
      .first<{ emailOtpEnabled: number }>()
      .catch(() => null),
  ]);
  return json({
    maintenanceMode: Boolean(row?.maintenanceMode),
    maintenanceMessage: row?.maintenanceMessage ?? '',
    blogFeedUrl: row?.blogFeedUrl ?? '',
    emailOtpRequired: Boolean(emailSetting?.emailOtpEnabled ?? 1),
  });
}

export async function handlePublicNavigation(env: Env): Promise<Response> {
  const rows = await env.DB.prepare(
    `SELECT id, label, href, sortOrder FROM NavigationItem WHERE visible = 1 ORDER BY sortOrder ASC`,
  ).all();
  return json({ items: rows.results ?? [] });
}

function safeParseJson(text: string | null | undefined, fallback: unknown) {
  if (!text) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export async function handlePublicPage(env: Env, slug: string): Promise<Response> {
  const page = await env.DB.prepare(
    `SELECT p.id, p.slug, p.title, p.seo FROM Page p WHERE p.slug = ? AND p.visible = 1 LIMIT 1`,
  )
    .bind(slug)
    .first<{ id: string; slug: string; title: string; seo: string }>();
  if (!page) return error(404, 'Page not found.');

  const sections = await env.DB.prepare(
    `SELECT s.id, s.sectionKey, s.sectionType, s.sortOrder, v.content
     FROM Section s
     JOIN LiveSection l ON l.sectionId = s.id
     JOIN ContentVersion v ON v.id = l.versionId
     WHERE s.pageId = ? AND s.visible = 1
     ORDER BY s.sortOrder ASC`,
  )
    .bind(page.id)
    .all<{ id: string; sectionKey: string; sectionType: string; sortOrder: number; content: string }>();

  return json({
    slug: page.slug,
    title: page.title,
    seo: safeParseJson(page.seo, {}),
    sections: (sections.results ?? []).map((s) => ({ ...s, content: safeParseJson(s.content, {}) })),
  });
}

export async function handleServeMedia(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const key = decodeURIComponent(url.pathname.slice('/api/public/media/'.length));
  if (!key || key.includes('..') || key.startsWith('/') || key.startsWith('logs/')) {
    return new Response('Not found', { status: 404 });
  }
  try {
    const obj = await env.MEDIA_BUCKET.get(key);
    if (!obj) return new Response('Not found', { status: 404 });
    const contentType = obj.httpMetadata?.contentType ?? 'application/octet-stream';
    const headers = new Headers();
    headers.set('Content-Type', contentType);
    headers.set('X-Content-Type-Options', 'nosniff');
    if (contentType === 'image/svg+xml' || contentType === 'text/html') {
      headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
      headers.set('Content-Disposition', 'attachment');
    } else if (contentType.startsWith('image/')) {
      headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
    } else if (contentType === 'application/octet-stream') {
      headers.set('Content-Disposition', 'attachment');
    }
    headers.set('Cache-Control', 'public, max-age=86400');
    headers.set('Content-Length', String(obj.size));
    return new Response(obj.body, { status: 200, headers });
  } catch (err) {
    console.error(err);
    return new Response('Media error', { status: 500 });
  }
}

async function publishDueScheduledBlogs(env: Env): Promise<void> {
  const now = new Date().toISOString();
  const due = await env.DB.prepare(
    `SELECT id, currentVersionId FROM BlogPost
     WHERE status = 'APPROVED' AND scheduledAt IS NOT NULL AND scheduledAt <= ?`,
  )
    .bind(now)
    .all<{ id: string; currentVersionId: string | null }>();
  const rows = due.results ?? [];
  if (rows.length === 0) return;

  const stmts: D1PreparedStatement[] = [];
  for (const row of rows) {
    stmts.push(
      env.DB.prepare(
        `UPDATE BlogPost
         SET status = 'PUBLISHED', publishedAt = COALESCE(publishedAt, ?), liveVersionId = COALESCE(currentVersionId, liveVersionId), updatedAt = ?
         WHERE id = ? AND status = 'APPROVED'`,
      ).bind(now, now, row.id),
    );
    if (row.currentVersionId) {
      stmts.push(
        env.DB.prepare(`UPDATE BlogVersion SET status = 'PUBLISHED' WHERE id = ? AND status = 'APPROVED'`).bind(
          row.currentVersionId,
        ),
      );
    }
  }
  await env.DB.batch(stmts);
}

export async function handlePublicBlogs(env: Env): Promise<Response> {
  await publishDueScheduledBlogs(env);
  const rows = await env.DB.prepare(
    `SELECT bp.id, bp.slug, bp.title, bp.excerpt, bp.content, bp.featuredImageUrl,
            bp.seoTitle, bp.seoDescription, bp.publishedAt, bp.createdAt,
            u.name AS authorName, bc.name AS categoryName, bc.slug AS categorySlug
     FROM BlogPost bp
     JOIN User u ON u.id = bp.authorId
     LEFT JOIN BlogCategory bc ON bc.id = bp.categoryId
     WHERE bp.status = 'PUBLISHED'
     ORDER BY COALESCE(bp.publishedAt, bp.createdAt) DESC`,
  ).all<{
    id: string;
    slug: string;
    title: string;
    excerpt: string;
    content: string;
    featuredImageUrl: string | null;
    seoTitle: string | null;
    seoDescription: string | null;
    publishedAt: string | null;
    createdAt: string;
    authorName: string;
    categoryName: string | null;
    categorySlug: string | null;
  }>();

  const posts = rows.results ?? [];
  const tagsRes = await env.DB.prepare(
    `SELECT bpt.blogPostId, bt.name, bt.slug
     FROM BlogPostTag bpt
     JOIN BlogTag bt ON bt.id = bpt.tagId`,
  ).all<{ blogPostId: string; name: string; slug: string }>();

  const tagMap = new Map<string, { name: string; slug: string }[]>();
  for (const t of tagsRes.results ?? []) {
    const arr = tagMap.get(t.blogPostId) ?? [];
    arr.push({ name: t.name, slug: t.slug });
    tagMap.set(t.blogPostId, arr);
  }

  return json({
    posts: posts.map((p) => ({
      ...p,
      tags: tagMap.get(p.id) ?? [],
    })),
  });
}

export async function handlePublicBlogDetail(env: Env, slug: string): Promise<Response> {
  await publishDueScheduledBlogs(env);
  const post = await env.DB.prepare(
    `SELECT bp.id, bp.slug, bp.title, bp.excerpt, bp.content, bp.featuredImageUrl,
            bp.seoTitle, bp.seoDescription, bp.publishedAt, bp.createdAt,
            u.name AS authorName, bc.name AS categoryName, bc.slug AS categorySlug
     FROM BlogPost bp
     JOIN User u ON u.id = bp.authorId
     LEFT JOIN BlogCategory bc ON bc.id = bp.categoryId
     WHERE bp.slug = ? AND bp.status = 'PUBLISHED' LIMIT 1`,
  )
    .bind(slug)
    .first<Record<string, unknown>>();
  if (!post) return error(404, 'Blog post not found.');

  const tags = await env.DB.prepare(
    `SELECT bt.name, bt.slug FROM BlogPostTag bpt JOIN BlogTag bt ON bt.id = bpt.tagId WHERE bpt.blogPostId = ?`,
  )
    .bind(String(post.id))
    .all();

  return json({ post: { ...post, tags: tags.results ?? [] } });
}
