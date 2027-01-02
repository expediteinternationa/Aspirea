'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cms, CmsError } from '@/lib/cms-client';
import type { BlogCategory, BlogPostRow, BlogStatus, BlogVersionRow, CmsUser, MediaRow } from '@/lib/cms-client';

type Props = {
  currentUser: CmsUser;
  filterMode?: 'ALL' | 'MY_DRAFTS';
  onChanged?: () => Promise<void> | void;
};

const cmsApiBase = (process.env.NEXT_PUBLIC_CMS_API ?? '').replace(/\/$/, '');
const resolveImg = (u: string) => (u.startsWith('/api/') && cmsApiBase ? `${cmsApiBase}${u}` : u);

const BLOG_STATUS_COLORS: Record<BlogStatus, { bg: string; color: string }> = {
  DRAFT: { bg: '#f1f5f9', color: '#334155' },
  PENDING_APPROVAL: { bg: '#fef3c7', color: '#92400e' },
  APPROVED: { bg: '#dbeafe', color: '#1e40af' },
  PUBLISHED: { bg: '#e8f7ee', color: '#146c3b' },
  REJECTED: { bg: '#fdeeee', color: '#991b1b' },
  ARCHIVED: { bg: '#e2e8f0', color: '#475569' },
};

function toSlug(v: string) {
  return v
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

export function BlogManager({ currentUser, filterMode = 'ALL', onChanged }: Props) {
  const isAdmin = currentUser.role === 'ADMIN';
  const [posts, setPosts] = useState<BlogPostRow[]>([]);
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [canCreate, setCanCreate] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [canSaveDraft, setCanSaveDraft] = useState(false);
  const [canSubmit, setCanSubmit] = useState(false);
  const [canDirectPublish, setCanDirectPublish] = useState(false);
  const [canApproveBlogs, setCanApproveBlogs] = useState(false);
  const [canDelete, setCanDelete] = useState(false);
  const [canManageCategories, setCanManageCategories] = useState(false);
  const [canManageMedia, setCanManageMedia] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // List filters
  const [statusFilter, setStatusFilter] = useState<string>(filterMode === 'MY_DRAFTS' ? 'DRAFT' : 'ALL');
  const [search, setSearch] = useState('');

  // Editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugManual, setSlugManual] = useState(false);
  const [excerpt, setExcerpt] = useState('');
  const [content, setContent] = useState('');
  const [featuredImageUrl, setFeaturedImageUrl] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [versions, setVersions] = useState<BlogVersionRow[]>([]);
  const [showVersions, setShowVersions] = useState(false);
  const [reviewComment, setReviewComment] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaItems, setMediaItems] = useState<MediaRow[]>([]);

  const contentRef = useRef<HTMLTextAreaElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [bRes, mRes] = await Promise.all([cms.blogs(), cms.blogMeta()]);
      setPosts(bRes.posts);
      setCanCreate(bRes.canCreate);
      setCanEdit(bRes.canEdit);
      setCanSaveDraft(bRes.canSaveDraft);
      setCanSubmit(bRes.canSubmit);
      setCanDirectPublish(bRes.canDirectPublish);
      setCanApproveBlogs(bRes.canApproveBlogs);
      setCanDelete(bRes.canDelete);
      setCanManageCategories(bRes.canManageCategories);
      setCanManageMedia(bRes.canManageMedia);
      setCategories(mRes.categories);
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to load blog workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([cms.blogs(), cms.blogMeta()])
      .then(([bRes, mRes]) => {
        if (!active) return;
        setPosts(bRes.posts);
        setCanCreate(bRes.canCreate);
        setCanEdit(bRes.canEdit);
        setCanSaveDraft(bRes.canSaveDraft);
        setCanSubmit(bRes.canSubmit);
        setCanDirectPublish(bRes.canDirectPublish);
        setCanApproveBlogs(bRes.canApproveBlogs);
        setCanDelete(bRes.canDelete);
        setCanManageCategories(bRes.canManageCategories);
        setCanManageMedia(bRes.canManageMedia);
        setCategories(mRes.categories);
      })
      .catch((err) => {
        if (active) setError(err instanceof CmsError ? err.message : 'Unable to load blog workspace.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function toLocalDatetimeValue(iso: string | null | undefined): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function resetForm() {
    setEditingId(null);
    setTitle('');
    setSlug('');
    setSlugManual(false);
    setExcerpt('');
    setContent('');
    setFeaturedImageUrl('');
    setCategoryId('');
    setTagsText('');
    setSeoTitle('');
    setSeoDescription('');
    setScheduledAt('');
    setPreviewMode(false);
    setVersions([]);
    setShowVersions(false);
    setReviewComment('');
    setError('');
    setNotice('');
  }

  function selectPost(p: BlogPostRow) {
    setEditingId(p.id);
    setTitle(p.title);
    setSlug(p.slug);
    setSlugManual(true);
    setExcerpt(p.excerpt);
    setContent(p.content);
    setFeaturedImageUrl(p.featuredImageUrl ?? '');
    setCategoryId(p.categoryId ?? '');
    setTagsText((p.tags ?? []).join(', '));
    setSeoTitle(p.seoTitle ?? '');
    setSeoDescription(p.seoDescription ?? '');
    setScheduledAt(toLocalDatetimeValue(p.scheduledAt));
    setPreviewMode(false);
    setShowVersions(false);
    setReviewComment(p.reviewComment ?? '');
    setError('');
    setNotice('');
  }

  const activePost = useMemo(() => posts.find((p) => p.id === editingId) ?? null, [posts, editingId]);

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((p) => {
      if (filterMode === 'MY_DRAFTS' && p.authorId !== currentUser.id) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.authorName.toLowerCase().includes(q)
      );
    });
  }, [posts, filterMode, currentUser.id, statusFilter, search]);

  function insertSnippet(before: string, after = '') {
    const el = contentRef.current;
    if (!el) {
      setContent((prev) => `${prev}${before}${after}`);
      return;
    }
    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const selected = content.slice(start, end) || 'text';
    const next = `${content.slice(0, start)}${before}${selected}${after}${content.slice(end)}`;
    setContent(next);
  }

  async function uploadFeaturedImage(file?: File) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const up = await cms.uploadMedia(file, title || file.name);
      if (up.publicUrl) setFeaturedImageUrl(up.publicUrl);
      setNotice('Featured image uploaded to Cloudflare R2.');
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Featured image upload failed.');
    } finally {
      setBusy(false);
    }
  }

  async function openMediaPicker() {
    setMediaOpen(true);
    try {
      const res = await cms.media();
      setMediaItems(res.medias.filter((m) => m.mimeType.startsWith('image/') && Boolean(m.publicUrl)));
    } catch {
      setMediaItems([]);
    }
  }

  async function addCategory() {
    if (!newCategoryName.trim()) return;
    setBusy(true);
    setError('');
    try {
      await cms.createBlogCategory(newCategoryName.trim());
      setNewCategoryName('');
      const meta = await cms.blogMeta();
      setCategories(meta.categories);
      setNotice('Blog category added.');
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to add category.');
    } finally {
      setBusy(false);
    }
  }

  function buildPayload() {
    return {
      title: title.trim(),
      slug: (slugManual ? slug : toSlug(title)).trim(),
      excerpt: excerpt.trim(),
      content: content.trim(),
      featuredImageUrl: featuredImageUrl.trim() || null,
      categoryId: categoryId || null,
      tags: tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      seoTitle: seoTitle.trim() || null,
      seoDescription: seoDescription.trim() || null,
      scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
    };
  }

  async function saveDraft(thenSubmit = false) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = buildPayload();
      let targetId = editingId;
      if (targetId) {
        await cms.updateBlog(targetId, payload);
      } else {
        const created = await cms.createBlog(payload);
        targetId = created.id;
        setEditingId(created.id);
      }
      if (thenSubmit && targetId) {
        await cms.submitBlog(targetId);
        setNotice('Blog post saved and submitted for approval.');
      } else {
        setNotice('Blog draft saved.');
      }
      await load();
      if (onChanged) await onChanged();
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to save blog post.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAction(action: () => Promise<unknown>, okMsg: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(okMsg);
      await load();
      if (onChanged) await onChanged();
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleVersions() {
    if (!editingId) return;
    if (showVersions) {
      setShowVersions(false);
      return;
    }
    try {
      const res = await cms.blogVersions(editingId);
      setVersions(res.versions);
      setShowVersions(true);
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to load blog versions.');
    }
  }

  return (
    <div className="cms-blog-layout" style={{ display: 'grid', gridTemplateColumns: 'minmax(270px, 340px) 1fr', gap: 20, alignItems: 'start' }}>
      <div className="cms-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>Blog Posts</h2>
          {(isAdmin || canCreate) && (
            <button type="button" className="cms-button" style={{ minHeight: 32, padding: '0 10px', fontSize: 10 }} onClick={resetForm}>
              + New Blog
            </button>
          )}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search title, slug, author..."
          style={{ width: '100%', minHeight: 34, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, marginBottom: 10, fontSize: 12 }}
        />

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 12 }}>
          {(['ALL', 'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PUBLISHED', 'REJECTED', 'ARCHIVED'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={statusFilter === s ? 'cms-button' : 'cms-button cms-button-outline'}
              style={{ minHeight: 26, padding: '0 8px', fontSize: 9 }}
            >
              {s === 'PENDING_APPROVAL' ? 'PENDING' : s}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="cms-empty">Loading posts...</p>
        ) : filteredPosts.length === 0 ? (
          <p className="cms-empty">No blog posts match this filter.</p>
        ) : (
          <div style={{ display: 'grid', gap: 8, maxHeight: 540, overflowY: 'auto' }}>
            {filteredPosts.map((p) => {
              const st = BLOG_STATUS_COLORS[p.status];
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => selectPost(p)}
                  style={{
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: editingId === p.id ? '2px solid var(--blue)' : '1px solid #dfe8f1',
                    background: editingId === p.id ? '#f2f7fc' : '#fff',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                    <strong style={{ fontSize: 13, color: 'var(--navy)' }}>{p.title}</strong>
                    <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 10, background: st.bg, color: st.color }}>
                      {p.status}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: '#64748b' }}>
                    /{p.slug} · {p.authorName}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="cms-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0 }}>{activePost ? `Edit Blog: ${activePost.title}` : 'Create New Blog Post'}</h2>
            {activePost && (
              <p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748b' }}>
                Status: <strong>{activePost.status}</strong> · Author: {activePost.authorName} ({activePost.authorRole})
                {activePost.scheduledAt && ` · Scheduled: ${new Date(activePost.scheduledAt).toLocaleString()}`}
              </p>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 32, padding: '0 12px', fontSize: 11 }} onClick={() => setPreviewMode((p) => !p)}>
              {previewMode ? 'Back to Editor' : 'Preview'}
            </button>
            {editingId && (
              <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 32, padding: '0 12px', fontSize: 11 }} onClick={toggleVersions}>
                {showVersions ? 'Hide Versions' : 'Version History'}
              </button>
            )}
          </div>
        </div>

        {error && <div className="cms-error">{error}</div>}
        {notice && <div className="cms-notice">{notice}</div>}

        {previewMode ? (
          <article style={{ padding: 20, borderRadius: 8, border: '1px solid #dbe4ef', background: '#fafcff' }}>
            {featuredImageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={resolveImg(featuredImageUrl)} alt={title || 'Featured preview'} style={{ width: '100%', maxHeight: 280, objectFit: 'cover', borderRadius: 8, marginBottom: 14 }} />
            )}
            <p className="eyebrow" style={{ margin: '0 0 6px' }}>
              {categories.find((c) => c.id === categoryId)?.name ?? 'Company News'}
            </p>
            <h2 style={{ margin: '0 0 8px', color: 'var(--navy)', fontSize: 24 }}>{title || 'Untitled Blog Post'}</h2>
            {excerpt && <p style={{ margin: '0 0 14px', color: '#475569', fontSize: 15, fontWeight: 500 }}>{excerpt}</p>}
            <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7, color: '#1e293b', fontSize: 14 }}>{content}</div>
          </article>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>
            <div className="cms-blog-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label className="cms-field" style={{ margin: 0 }}>
                Blog Title
                <input
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (!slugManual) setSlug(toSlug(e.target.value));
                  }}
                  placeholder="Commissioning Sustainable Infrastructure in 2026"
                />
              </label>
              <label className="cms-field" style={{ margin: 0 }}>
                URL Slug
                <input
                  value={slug}
                  onChange={(e) => {
                    setSlugManual(true);
                    setSlug(
                      e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9-]/g, '')
                        .replace(/--+/g, '-')
                        .slice(0, 90),
                    );
                  }}
                  placeholder="commissioning-sustainable-infrastructure-2026"
                />
              </label>
            </div>

            <div className="cms-blog-grid-3" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
              <label className="cms-field" style={{ margin: 0 }}>
                Category
                <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">Uncategorized</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="cms-field" style={{ margin: 0 }}>
                Tags (comma separated)
                <input value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="epc, safety, sustainability" />
              </label>
              <label className="cms-field" style={{ margin: 0 }}>
                Scheduled Publish (Optional)
                <input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
              </label>
            </div>

            {(isAdmin || canManageCategories) && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="New category name..."
                  style={{ minHeight: 34, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
                />
                <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 34, padding: '0 12px', fontSize: 10 }} disabled={busy} onClick={addCategory}>
                  Add Category
                </button>
              </div>
            )}

            <div className="cms-blog-media-row" style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 10, alignItems: 'end' }}>
              <label className="cms-field" style={{ margin: 0 }}>
                Featured Image URL
                <input
                  value={featuredImageUrl}
                  onChange={(e) => setFeaturedImageUrl(e.target.value)}
                  disabled={!isAdmin && !canManageMedia && !canEdit && !canCreate}
                  placeholder="/api/public/media/... or https://..."
                />
              </label>
              {(isAdmin || canManageMedia) && (
                <>
                  <label className="cms-button cms-button-outline" style={{ display: 'inline-flex', alignItems: 'center', marginBottom: 0 }}>
                    Upload Image
                    <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => void uploadFeaturedImage(e.target.files?.[0])} />
                  </label>
                  <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 40, padding: '0 12px' }} onClick={() => void openMediaPicker()}>
                    Choose from Library
                  </button>
                </>
              )}
            </div>
            {featuredImageUrl && (
              <div style={{ border: '1px solid #dbe4ef', borderRadius: 8, overflow: 'hidden', maxWidth: 280, background: '#fff' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={resolveImg(featuredImageUrl)} alt="Featured image preview" style={{ width: '100%', height: 140, objectFit: 'cover', display: 'block' }} />
              </div>
            )}
            {mediaOpen && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Choose featured blog image"
                style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(11,20,59,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
                onClick={() => setMediaOpen(false)}
              >
                <div style={{ width: '100%', maxWidth: 700, maxHeight: '80vh', background: '#fff', borderRadius: 12, padding: 18, overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <strong style={{ color: 'var(--navy)' }}>Choose Featured Image from Media Library</strong>
                    <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 30, padding: '0 10px', fontSize: 11 }} onClick={() => setMediaOpen(false)}>Close</button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>
                    {mediaItems.length === 0 && <p style={{ fontSize: 12, color: '#64748b' }}>No uploaded images found yet.</p>}
                    {mediaItems.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setFeaturedImageUrl(m.publicUrl ?? '');
                          setMediaOpen(false);
                        }}
                        style={{ padding: 6, border: '1px solid #dbe5f0', borderRadius: 8, background: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={resolveImg(m.publicUrl ?? '')} alt={m.altText || m.storageKey} style={{ width: '100%', height: 86, objectFit: 'cover', borderRadius: 5, display: 'block', marginBottom: 5 }} />
                        <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--navy)', wordBreak: 'break-word' }}>{m.altText || m.storageKey.replace('uploads/', '')}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <label className="cms-field" style={{ margin: 0 }}>
              Excerpt
              <textarea rows={2} value={excerpt} onChange={(e) => setExcerpt(e.target.value)} placeholder="Brief summary displayed on News Room cards..." />
            </label>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--navy)' }}>Rich Content Editor</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 26, padding: '0 8px', fontSize: 10 }} onClick={() => insertSnippet('**', '**')}>Bold</button>
                  <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 26, padding: '0 8px', fontSize: 10 }} onClick={() => insertSnippet('_', '_')}>Italic</button>
                  <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 26, padding: '0 8px', fontSize: 10 }} onClick={() => insertSnippet('\n## ', '')}>H2</button>
                  <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 26, padding: '0 8px', fontSize: 10 }} onClick={() => insertSnippet('\n- ', '')}>List</button>
                  <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 26, padding: '0 8px', fontSize: 10 }} onClick={() => insertSnippet('\n> ', '')}>Quote</button>
                  <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 26, padding: '0 8px', fontSize: 10 }} onClick={() => insertSnippet('[', '](https://aspirea.in)')}>Link</button>
                </div>
              </div>
              <textarea
                ref={contentRef}
                rows={8}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write full article copy..."
                style={{ width: '100%', padding: '10px 12px', border: '1px solid #b9c7da', borderRadius: 6, font: 'inherit', fontSize: 14 }}
              />
            </div>

            <div className="cms-blog-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label className="cms-field" style={{ margin: 0 }}>
                SEO Title
                <input value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} placeholder="Search engine title (optional)" />
              </label>
              <label className="cms-field" style={{ margin: 0 }}>
                SEO Description
                <input value={seoDescription} onChange={(e) => setSeoDescription(e.target.value)} placeholder="Meta description (optional)" />
              </label>
            </div>

            <div className="cms-actions">
              {(!activePost
                ? isAdmin || canCreate
                : (activePost.authorId === currentUser.id || isAdmin) &&
                  activePost.status !== 'PENDING_APPROVAL' &&
                  (isAdmin || (activePost.status !== 'PUBLISHED' && (canEdit || canSaveDraft)))) && (
                <>
                  {(isAdmin || canSaveDraft || !editingId || canEdit) && (
                    <button type="button" className="cms-button cms-button-outline" disabled={busy} onClick={() => saveDraft(false)}>
                      Save Draft
                    </button>
                  )}
                  {!isAdmin && canSubmit && (
                    <button type="button" className="cms-button" disabled={busy} onClick={() => saveDraft(true)}>
                      Submit for Approval
                    </button>
                  )}
                </>
              )}
              {editingId && (canDirectPublish || isAdmin) && (
                <button
                  type="button"
                  className="cms-button"
                  style={{ background: '#146c3b' }}
                  disabled={busy}
                  onClick={() => handleAction(() => cms.publishBlog(editingId), 'Blog published to public News Room.')}
                >
                  Direct Publish
                </button>
              )}
              {editingId && (isAdmin || canDelete) && (
                <button
                  type="button"
                  className="cms-button cms-button-outline"
                  disabled={busy}
                  onClick={() => handleAction(() => cms.archiveBlog(editingId), 'Blog archived.')}
                >
                  Archive
                </button>
              )}
            </div>

            {activePost && (isAdmin || (canApproveBlogs && activePost.authorRole === 'EMPLOYEE' && activePost.status === 'PENDING_APPROVAL')) && (
              <div style={{ marginTop: 10, padding: 14, borderRadius: 8, background: '#f8fafc', border: '1px solid #dbe4ef' }}>
                <strong style={{ display: 'block', fontSize: 12, color: 'var(--navy)', marginBottom: 8 }}>Editorial Approval Decision</strong>
                <input
                  value={reviewComment}
                  aria-label="Approval or rejection comment"
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Optional approval or rejection comment..."
                  style={{ width: '100%', minHeight: 36, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, marginBottom: 10, fontSize: 13 }}
                />
                <div className="cms-actions">
                  {activePost.status === 'PENDING_APPROVAL' && (
                    <>
                      <button
                        type="button"
                        className="cms-button"
                        disabled={busy}
                        onClick={() => handleAction(() => cms.approveBlog(activePost.id, reviewComment || undefined), 'Blog approved.')}
                      >
                        Approve &amp; Publish
                      </button>
                      <button
                        type="button"
                        className="cms-button cms-button-outline"
                        style={{ color: '#991b1b', borderColor: '#fca5a5' }}
                        disabled={busy}
                        onClick={() => handleAction(() => cms.rejectBlog(activePost.id, reviewComment || undefined), 'Blog rejected.')}
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {isAdmin && activePost.status !== 'PENDING_APPROVAL' && (
                    <>
                      {activePost.status !== 'PUBLISHED' && activePost.status !== 'APPROVED' && (
                        <button
                          type="button"
                          className="cms-button"
                          disabled={busy}
                          onClick={() => handleAction(() => cms.overrideBlog(activePost.id, 'APPROVED', reviewComment || undefined), 'Main Admin override: Blog approved.')}
                        >
                          Override: Approve
                        </button>
                      )}
                      {activePost.status !== 'REJECTED' && (
                        <button
                          type="button"
                          className="cms-button cms-button-outline"
                          style={{ color: '#991b1b', borderColor: '#fca5a5' }}
                          disabled={busy}
                          onClick={() => handleAction(() => cms.overrideBlog(activePost.id, 'REJECTED', reviewComment || undefined), 'Main Admin override: Blog rejected.')}
                        >
                          Override: Reject
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            {showVersions && (
              <div style={{ marginTop: 12, padding: 14, borderRadius: 8, background: '#f8fafc', border: '1px solid #dbe4ef' }}>
                <h3 style={{ margin: '0 0 10px', fontSize: 14, color: 'var(--navy)' }}>Blog Version History</h3>
                {versions.length === 0 ? (
                  <p className="cms-empty">No versions saved yet.</p>
                ) : (
                  <ul className="cms-list">
                    {versions.map((v) => (
                      <li key={v.id}>
                        <div>
                          <strong>v{v.number} · {v.title}</strong>
                          <div style={{ fontSize: 11, color: '#64748b' }}>
                            by {v.authorName} · {new Date(v.createdAt).toLocaleString()}
                            {v.reviewComment ? ` · "${v.reviewComment}"` : ''}
                          </div>
                        </div>
                        <span className="cms-tag">{v.status}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
