import { hasBlogPermission, hasModuleAccess, isMainAdmin, isSubAdmin, notifySubAdminsForBlog } from '../permissions';
import { audit, error, isSafePublicUrl, json, notify, notifyMainAdmins, readJson } from '../security';
import type { Env, SessionUser } from '../types';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

async function syncBlogTags(env: Env, blogPostId: string, tagNames: string[]): Promise<string[]> {
  const cleanNames = [...new Set(tagNames.map((t) => t.trim()).filter(Boolean))];
  const stmts: D1PreparedStatement[] = [env.DB.prepare(`DELETE FROM BlogPostTag WHERE blogPostId = ?`).bind(blogPostId)];

  for (const name of cleanNames) {
    const tSlug = slugify(name);
    if (!tSlug) continue;
    let existing = await env.DB.prepare(`SELECT id FROM BlogTag WHERE slug = ?`).bind(tSlug).first<{ id: string }>();
    if (!existing) {
      const id = crypto.randomUUID();
      await env.DB.prepare(`INSERT OR IGNORE INTO BlogTag (id, name, slug, createdAt) VALUES (?, ?, ?, ?)`)
        .bind(id, name, tSlug, new Date().toISOString())
        .run();
      existing = await env.DB.prepare(`SELECT id FROM BlogTag WHERE slug = ?`).bind(tSlug).first<{ id: string }>();
    }
    if (existing) {
      stmts.push(
        env.DB.prepare(`INSERT OR IGNORE INTO BlogPostTag (blogPostId, tagId) VALUES (?, ?)`).bind(blogPostId, existing.id),
      );
    }
  }
  await env.DB.batch(stmts);
  return cleanNames;
}

export async function handleListBlogMeta(env: Env): Promise<Response> {
  const categories = await env.DB.prepare(`SELECT id, name, slug, description FROM BlogCategory ORDER BY name ASC`).all();
  const tags = await env.DB.prepare(`SELECT id, name, slug FROM BlogTag ORDER BY name ASC`).all();
  return json({ categories: categories.results ?? [], tags: tags.results ?? [] });
}

export async function handleCreateBlogCategory(request: Request, env: Env, user: SessionUser): Promise<Response> {
  if (!(await hasBlogPermission(env, user, 'categories'))) {
    return error(403, 'Blog category management permission required.');
  }
  const body = await readJson<{ name?: string; description?: string }>(request);
  const name = (body?.name ?? '').trim();
  if (!name) return error(400, 'Category name is required.');
  const slug = slugify(name);
  if (!slug) return error(400, 'Category name must contain letters or numbers.');
  const existing = await env.DB.prepare(`SELECT id FROM BlogCategory WHERE slug = ?`).bind(slug).first();
  if (existing) return error(409, 'Category already exists.');
  const id = crypto.randomUUID();
  await env.DB.prepare(`INSERT INTO BlogCategory (id, name, slug, description) VALUES (?, ?, ?, ?)`)
    .bind(id, name, slug, body?.description?.trim() ?? null)
    .run();
  await audit(env, user.id, 'blog_category.create', 'BlogCategory', id, { name, slug });
  return json({ id, name, slug }, { status: 201 });
}

export async function handleListBlogs(env: Env, user: SessionUser): Promise<Response> {
  const canView =
    (await hasBlogPermission(env, user, 'view')) ||
    (await hasBlogPermission(env, user, 'create')) ||
    (await hasBlogPermission(env, user, 'edit')) ||
    (await hasBlogPermission(env, user, 'approve')) ||
    (await hasBlogPermission(env, user, 'publish'));
  if (!canView) return error(403, 'Blog Management access is disabled for your account.');

  const rows = await env.DB.prepare(
    `SELECT bp.*, u.name AS authorName, u.role AS authorRole, bc.name AS categoryName, rev.name AS reviewerName
     FROM BlogPost bp
     JOIN User u ON u.id = bp.authorId
     LEFT JOIN BlogCategory bc ON bc.id = bp.categoryId
     LEFT JOIN User rev ON rev.id = bp.reviewerId
     ORDER BY bp.updatedAt DESC`,
  ).all<Record<string, unknown>>();

  const all = rows.results ?? [];
  const filtered = isMainAdmin(user)
    ? all
    : isSubAdmin(user)
      ? all.filter((b) => b.authorId === user.id || b.authorRole === 'EMPLOYEE' || b.status === 'PUBLISHED')
      : all.filter((b) => b.authorId === user.id || b.status === 'PUBLISHED');

  const tagRes = await env.DB.prepare(
    `SELECT bpt.blogPostId, bt.name FROM BlogPostTag bpt JOIN BlogTag bt ON bt.id = bpt.tagId`,
  ).all<{ blogPostId: string; name: string }>();
  const tagMap = new Map<string, string[]>();
  for (const t of tagRes.results ?? []) {
    const arr = tagMap.get(t.blogPostId) ?? [];
    arr.push(t.name);
    tagMap.set(t.blogPostId, arr);
  }

  const [
    canCreate,
    canEdit,
    canSaveDraft,
    canSubmit,
    canDirectPublish,
    canApproveBlogs,
    canDelete,
    canManageCategories,
    canManageMedia,
  ] = await Promise.all([
    hasBlogPermission(env, user, 'create'),
    hasBlogPermission(env, user, 'edit'),
    hasBlogPermission(env, user, 'draft'),
    hasBlogPermission(env, user, 'submit'),
    hasBlogPermission(env, user, 'publish'),
    hasBlogPermission(env, user, 'approve'),
    hasBlogPermission(env, user, 'delete'),
    hasBlogPermission(env, user, 'categories'),
    hasBlogPermission(env, user, 'media'),
  ]);

  return json({
    posts: filtered.map((p) => ({ ...p, tags: tagMap.get(String(p.id)) ?? [] })),
    canCreate,
    canEdit,
    canSaveDraft,
    canSubmit,
    canDirectPublish,
    canApproveBlogs,
    canDelete,
    canManageCategories,
    canManageMedia,
  });
}

export async function handleBlogVersions(env: Env, user: SessionUser, blogPostId: string): Promise<Response> {
  const post = await env.DB.prepare(
    `SELECT bp.id, bp.authorId, u.role AS authorRole
     FROM BlogPost bp JOIN User u ON u.id = bp.authorId
     WHERE bp.id = ?`,
  )
    .bind(blogPostId)
    .first<{ id: string; authorId: string; authorRole: string }>();
  if (!post) return error(404, 'Blog post not found.');
  if (!isMainAdmin(user) && post.authorId !== user.id && !(isSubAdmin(user) && post.authorRole === 'EMPLOYEE')) {
    return error(403, 'Forbidden.');
  }

  const versions = await env.DB.prepare(
    `SELECT bv.*, u.name AS authorName
     FROM BlogVersion bv JOIN User u ON u.id = bv.authorId
     WHERE bv.blogPostId = ? ORDER BY bv.number DESC`,
  )
    .bind(blogPostId)
    .all();

  return json({ versions: versions.results ?? [] });
}

type BlogPayload = {
  title?: string;
  slug?: string;
  excerpt?: string;
  content?: string;
  featuredImageUrl?: string | null;
  categoryId?: string | null;
  tags?: string[];
  seoTitle?: string | null;
  seoDescription?: string | null;
  scheduledAt?: string | null;
};

export async function handleCreateBlog(request: Request, env: Env, user: SessionUser): Promise<Response> {
  const canCreate = (await hasBlogPermission(env, user, 'create')) || (await hasBlogPermission(env, user, 'draft'));
  if (!canCreate) return error(403, 'Create blog or save blog draft permission required.');
  const body = await readJson<BlogPayload>(request);
  const title = (body?.title ?? '').trim();
  const slug = slugify(body?.slug || title);
  const content = (body?.content ?? '').trim();
  if (!title) return error(400, 'Blog title is required.');
  if (!slug) return error(400, 'A valid URL slug is required.');
  if (!content) return error(400, 'Blog content is required.');
  const featuredImageUrl = body?.featuredImageUrl?.trim() || null;
  if (featuredImageUrl) {
    if (!isSafePublicUrl(featuredImageUrl)) {
      return error(400, 'Invalid featured image URL.');
    }
    const canMedia = (await hasBlogPermission(env, user, 'media')) || (await hasModuleAccess(env, user, 'module.media'));
    if (!canMedia) return error(403, 'Blog media permission required to attach images.');
  }
  const scheduledRaw = body?.scheduledAt?.trim() || null;
  if (scheduledRaw && !Number.isFinite(Date.parse(scheduledRaw))) {
    return error(400, 'scheduledAt must be a valid ISO timestamp.');
  }

  const website = await env.DB.prepare(`SELECT id FROM Website LIMIT 1`).first<{ id: string }>();
  if (!website) return error(500, 'No website row seeded.');

  const dup = await env.DB.prepare(`SELECT id FROM BlogPost WHERE websiteId = ? AND slug = ?`)
    .bind(website.id, slug)
    .first();
  if (dup) return error(409, `Slug "${slug}" is already used by another blog post.`);

  const id = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const now = new Date().toISOString();
  const tags = Array.isArray(body?.tags) ? body.tags : [];

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO BlogPost (id, websiteId, slug, title, excerpt, content, featuredImageUrl, categoryId, seoTitle, seoDescription, status, authorId, scheduledAt, currentVersionId, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?)`,
    ).bind(
      id,
      website.id,
      slug,
      title,
      (body?.excerpt ?? '').trim(),
      content,
      body?.featuredImageUrl?.trim() || null,
      body?.categoryId || null,
      body?.seoTitle?.trim() || null,
      body?.seoDescription?.trim() || null,
      user.id,
      body?.scheduledAt?.trim() || null,
      versionId,
      now,
      now,
    ),
    env.DB.prepare(
      `INSERT INTO BlogVersion (id, blogPostId, number, title, slug, excerpt, content, featuredImageUrl, categoryId, tagsJson, seoTitle, seoDescription, status, authorId, scheduledAt, createdAt)
       VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?)`,
    ).bind(
      versionId,
      id,
      title,
      slug,
      (body?.excerpt ?? '').trim(),
      content,
      body?.featuredImageUrl?.trim() || null,
      body?.categoryId || null,
      JSON.stringify(tags),
      body?.seoTitle?.trim() || null,
      body?.seoDescription?.trim() || null,
      user.id,
      body?.scheduledAt?.trim() || null,
      now,
    ),
  ]);

  await syncBlogTags(env, id, tags);
  await audit(env, user.id, 'blog.create', 'BlogPost', id, { title, slug });
  return json({ id, slug, status: 'DRAFT', versionId }, { status: 201 });
}

export async function handleUpdateBlog(request: Request, env: Env, user: SessionUser, blogPostId: string): Promise<Response> {
  const canEdit = (await hasBlogPermission(env, user, 'edit')) || (await hasBlogPermission(env, user, 'draft'));
  if (!canEdit) return error(403, 'Edit blog permission required.');
  const post = await env.DB.prepare(`SELECT id, websiteId, authorId, status, featuredImageUrl FROM BlogPost WHERE id = ?`)
    .bind(blogPostId)
    .first<{ id: string; websiteId: string; authorId: string; status: string; featuredImageUrl: string | null }>();
  if (!post) return error(404, 'Blog post not found.');
  if (!isMainAdmin(user) && post.authorId !== user.id) return error(403, 'You can only edit your own blog drafts.');
  if (post.status === 'PENDING_APPROVAL') {
    return error(409, 'This blog post is currently pending approval and cannot be edited until reviewed.');
  }
  if (post.status === 'PUBLISHED' && !isMainAdmin(user)) {
    return error(409, 'Published blog posts cannot be reverted to draft by non-admin authors.');
  }

  const body = await readJson<BlogPayload>(request);
  const title = (body?.title ?? '').trim();
  const slug = slugify(body?.slug || title);
  const content = (body?.content ?? '').trim();
  if (!title || !slug || !content) return error(400, 'title, slug, and content are required.');
  const featuredImageUrl = body?.featuredImageUrl?.trim() || null;
  if (featuredImageUrl && !isSafePublicUrl(featuredImageUrl)) {
    return error(400, 'Invalid featured image URL.');
  }
  if (featuredImageUrl !== post.featuredImageUrl) {
    const canMedia = (await hasBlogPermission(env, user, 'media')) || (await hasModuleAccess(env, user, 'module.media'));
    if (!canMedia) return error(403, 'Blog media permission required to modify blog images.');
  }
  const scheduledRaw = body?.scheduledAt?.trim() || null;
  if (scheduledRaw && !Number.isFinite(Date.parse(scheduledRaw))) {
    return error(400, 'scheduledAt must be a valid ISO timestamp.');
  }

  const dup = await env.DB.prepare(`SELECT id FROM BlogPost WHERE websiteId = ? AND slug = ? AND id != ?`)
    .bind(post.websiteId, slug, blogPostId)
    .first();
  if (dup) return error(409, `Slug "${slug}" is already used.`);

  const next = await env.DB.prepare(`SELECT COALESCE(MAX(number), 0) + 1 AS n FROM BlogVersion WHERE blogPostId = ?`)
    .bind(blogPostId)
    .first<{ n: number }>();

  const versionId = crypto.randomUUID();
  const now = new Date().toISOString();
  const tags = Array.isArray(body?.tags) ? body.tags : [];

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE BlogPost
       SET slug = ?, title = ?, excerpt = ?, content = ?, featuredImageUrl = ?, categoryId = ?,
           seoTitle = ?, seoDescription = ?, scheduledAt = ?, status = 'DRAFT', currentVersionId = ?, updatedAt = ?
       WHERE id = ?`,
    ).bind(
      slug,
      title,
      (body?.excerpt ?? '').trim(),
      content,
      body?.featuredImageUrl?.trim() || null,
      body?.categoryId || null,
      body?.seoTitle?.trim() || null,
      body?.seoDescription?.trim() || null,
      body?.scheduledAt?.trim() || null,
      versionId,
      now,
      blogPostId,
    ),
    env.DB.prepare(
      `INSERT INTO BlogVersion (id, blogPostId, number, title, slug, excerpt, content, featuredImageUrl, categoryId, tagsJson, seoTitle, seoDescription, status, authorId, scheduledAt, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?)`,
    ).bind(
      versionId,
      blogPostId,
      next?.n ?? 1,
      title,
      slug,
      (body?.excerpt ?? '').trim(),
      content,
      body?.featuredImageUrl?.trim() || null,
      body?.categoryId || null,
      JSON.stringify(tags),
      body?.seoTitle?.trim() || null,
      body?.seoDescription?.trim() || null,
      user.id,
      body?.scheduledAt?.trim() || null,
      now,
    ),
  ]);

  await syncBlogTags(env, blogPostId, tags);
  await audit(env, user.id, 'blog.update', 'BlogPost', blogPostId, { version: next?.n ?? 1 });
  return json({ id: blogPostId, versionId, number: next?.n ?? 1, status: 'DRAFT' });
}

export async function handleSubmitBlog(env: Env, user: SessionUser, blogPostId: string): Promise<Response> {
  if (isMainAdmin(user)) return error(400, 'Main Admin publishes directly without submitting for approval.');
  if (!(await hasBlogPermission(env, user, 'submit'))) return error(403, 'Submit blog permission required.');
  const post = await env.DB.prepare(`SELECT id, title, authorId, status, currentVersionId FROM BlogPost WHERE id = ?`)
    .bind(blogPostId)
    .first<{ id: string; title: string; authorId: string; status: string; currentVersionId: string | null }>();
  if (!post) return error(404, 'Blog post not found.');
  if (!isMainAdmin(user) && post.authorId !== user.id) return error(403, 'Forbidden.');
  if (post.status !== 'DRAFT' && post.status !== 'REJECTED') {
    return error(409, 'Only DRAFT or REJECTED blog posts can be submitted.');
  }

  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`UPDATE BlogPost SET status = 'PENDING_APPROVAL', updatedAt = ? WHERE id = ?`).bind(now, blogPostId),
    ...(post.currentVersionId
      ? [env.DB.prepare(`UPDATE BlogVersion SET status = 'PENDING_APPROVAL' WHERE id = ?`).bind(post.currentVersionId)]
      : []),
  ]);

  if (user.role === 'EMPLOYEE') {
    await notifySubAdminsForBlog(
      env,
      'BLOG_SUBMITTED',
      'Employee blog awaiting approval',
      `${user.name} submitted blog post "${post.title}" for approval.`,
      blogPostId,
      'BlogPost',
      user.id,
    );
  }
  await notifyMainAdmins(
    env,
    'BLOG_SUBMITTED',
    'Blog awaiting approval',
    `${user.name} (${user.role}) submitted blog post "${post.title}" for approval.`,
    blogPostId,
    'BlogPost',
    user.id,
  );
  await audit(env, user.id, 'blog.submit', 'BlogPost', blogPostId, { title: post.title });
  return json({ ok: true, status: 'PENDING_APPROVAL' });
}

export async function handleReviewBlog(
  request: Request,
  env: Env,
  user: SessionUser,
  blogPostId: string,
  decision: 'APPROVED' | 'REJECTED',
  override = false,
): Promise<Response> {
  if (override && !isMainAdmin(user)) return error(403, 'Only Main Admin can override blog decisions.');
  if (!isMainAdmin(user) && !(await hasBlogPermission(env, user, 'approve'))) {
    return error(403, 'Blog approval permission required.');
  }

  const post = await env.DB.prepare(
    `SELECT bp.id, bp.title, bp.authorId, bp.status, bp.scheduledAt, bp.currentVersionId, u.role AS authorRole
     FROM BlogPost bp JOIN User u ON u.id = bp.authorId
     WHERE bp.id = ?`,
  )
    .bind(blogPostId)
    .first<{
      id: string;
      title: string;
      authorId: string;
      status: string;
      scheduledAt: string | null;
      currentVersionId: string | null;
      authorRole: string;
    }>();

  if (!post) return error(404, 'Blog post not found.');
  if (isSubAdmin(user)) {
    if (post.authorId === user.id) return error(403, 'Sub-Admins cannot approve their own blog posts.');
    if (post.authorRole !== 'EMPLOYEE') return error(403, 'Sub-Admins can only approve Employee blog posts.');
  }

  const body = await readJson<{ comment?: string }>(request);
  const comment = body?.comment?.trim() || null;
  const now = new Date().toISOString();
  const isFutureSchedule = Boolean(post.scheduledAt && Date.parse(post.scheduledAt) > Date.now());
  const nextStatus = decision === 'REJECTED' ? 'REJECTED' : isFutureSchedule ? 'APPROVED' : 'PUBLISHED';

  const guardSql = override
    ? `UPDATE BlogPost SET status = ?, reviewerId = ?, reviewedAt = ?, reviewComment = ?, publishedAt = ?, liveVersionId = ?, updatedAt = ? WHERE id = ?`
    : `UPDATE BlogPost SET status = ?, reviewerId = ?, reviewedAt = ?, reviewComment = ?, publishedAt = ?, liveVersionId = ?, updatedAt = ? WHERE id = ? AND status = 'PENDING_APPROVAL'`;

  const guard = await env.DB.prepare(guardSql)
    .bind(
      nextStatus,
      user.id,
      now,
      comment,
      nextStatus === 'PUBLISHED' ? now : null,
      nextStatus === 'PUBLISHED' ? post.currentVersionId : null,
      now,
      blogPostId,
    )
    .run();

  if ((guard.meta?.changes ?? 0) === 0) {
    return error(409, 'Blog post has already been reviewed.');
  }

  if (post.currentVersionId) {
    await env.DB.prepare(`UPDATE BlogVersion SET status = ?, reviewerId = ?, reviewedAt = ?, reviewComment = ? WHERE id = ?`)
      .bind(nextStatus, user.id, now, comment, post.currentVersionId)
      .run();
  }

  await notify(
    env,
    post.authorId,
    nextStatus === 'PUBLISHED' ? 'BLOG_PUBLISHED' : nextStatus === 'APPROVED' ? 'BLOG_APPROVED' : 'BLOG_REJECTED',
    nextStatus === 'PUBLISHED' ? 'Blog published' : nextStatus === 'APPROVED' ? 'Blog approved (scheduled)' : 'Blog rejected',
    `Your blog post "${post.title}" was ${nextStatus.toLowerCase()} by ${user.name}.${comment ? ` Note: ${comment}` : ''}`,
    blogPostId,
    'BlogPost',
  );
  await audit(env, user.id, override ? `blog.override_${nextStatus.toLowerCase()}` : `blog.${nextStatus.toLowerCase()}`, 'BlogPost', blogPostId, {
    comment,
  });

  return json({ ok: true, status: nextStatus });
}

export async function handlePublishBlog(env: Env, user: SessionUser, blogPostId: string): Promise<Response> {
  if (!(await hasBlogPermission(env, user, 'publish'))) {
    return error(403, 'Publish blog permission required. Edit permission does not include publish.');
  }
  const post = await env.DB.prepare(`SELECT id, title, authorId, currentVersionId, scheduledAt FROM BlogPost WHERE id = ?`)
    .bind(blogPostId)
    .first<{ id: string; title: string; authorId: string; currentVersionId: string | null; scheduledAt: string | null }>();
  if (!post) return error(404, 'Blog post not found.');

  const now = new Date().toISOString();
  const isFutureSchedule = Boolean(post.scheduledAt && Date.parse(post.scheduledAt) > Date.now());
  const nextStatus = isFutureSchedule ? 'APPROVED' : 'PUBLISHED';

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE BlogPost SET status = ?, publishedAt = ?, liveVersionId = ?, updatedAt = ? WHERE id = ?`,
    ).bind(nextStatus, nextStatus === 'PUBLISHED' ? now : null, nextStatus === 'PUBLISHED' ? post.currentVersionId : null, now, blogPostId),
    ...(post.currentVersionId
      ? [env.DB.prepare(`UPDATE BlogVersion SET status = ? WHERE id = ?`).bind(nextStatus, post.currentVersionId)]
      : []),
  ]);

  await notify(
    env,
    post.authorId,
    'BLOG_PUBLISHED',
    'Blog published',
    `Blog post "${post.title}" is now ${nextStatus.toLowerCase()}.`,
    blogPostId,
    'BlogPost',
  );
  await audit(env, user.id, 'blog.publish', 'BlogPost', blogPostId, { status: nextStatus });
  return json({ ok: true, status: nextStatus });
}

export async function handleArchiveBlog(env: Env, user: SessionUser, blogPostId: string): Promise<Response> {
  if (!(await hasBlogPermission(env, user, 'delete'))) {
    return error(403, 'Delete/archive blog permission required.');
  }
  const post = await env.DB.prepare(`SELECT id, authorId FROM BlogPost WHERE id = ?`)
    .bind(blogPostId)
    .first<{ id: string; authorId: string }>();
  if (!post) return error(404, 'Blog post not found.');
  if (!isMainAdmin(user) && post.authorId !== user.id) {
    return error(403, 'You can only archive your own blog posts.');
  }
  const now = new Date().toISOString();
  await env.DB.prepare(`UPDATE BlogPost SET status = 'ARCHIVED', updatedAt = ? WHERE id = ?`).bind(now, blogPostId).run();
  await audit(env, user.id, 'blog.archive', 'BlogPost', blogPostId);
  return json({ ok: true, status: 'ARCHIVED' });
}
