'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { cms, CmsError } from '@/lib/cms-client';
import type { CmsUser, SectionDraftRow, WorkspacePage, WorkspaceSection } from '@/lib/cms-client';
import { ChangedFieldsDiff, SectionVisualPreview } from '@/components/cms/SectionVisualPreview';

type Props = {
  currentUser: CmsUser;
  pages: WorkspacePage[];
  sections: WorkspaceSection[];
  onContinueEditing: (pageId: string, sectionId: string) => void;
  onChanged?: () => Promise<void> | void;
};

const DRAFT_STATUS_STYLE: Record<string, { bg: string; color: string }> = {
  DRAFT: { bg: '#eaf3fd', color: '#0c52a3' },
  PENDING: { bg: '#fef3c7', color: '#92400e' },
  REJECTED: { bg: '#fee2e2', color: '#991b1b' },
};

export function MyDraftsPanel({ currentUser, pages, sections, onContinueEditing, onChanged }: Props) {
  const [drafts, setDrafts] = useState<SectionDraftRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Filters
  const [pageFilter, setPageFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DRAFT' | 'PENDING' | 'REJECTED'>('ALL');
  const [dateFilter, setDateFilter] = useState('');
  const [search, setSearch] = useState('');

  // Active inspection modal ('detail' | 'preview')
  const [activeDraft, setActiveDraft] = useState<SectionDraftRow | null>(null);
  const [modalMode, setModalMode] = useState<'detail' | 'preview'>('detail');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await cms.drafts({
        pageId: pageFilter || undefined,
        sectionId: sectionFilter || undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        date: dateFilter || undefined,
        q: search.trim() || undefined,
      });
      setDrafts(res.drafts);
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to load website page-section drafts.');
    } finally {
      setLoading(false);
    }
  }, [pageFilter, sectionFilter, statusFilter, dateFilter, search]);

  useEffect(() => {
    let active = true;
    cms
      .drafts({
        pageId: pageFilter || undefined,
        sectionId: sectionFilter || undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        date: dateFilter || undefined,
        q: search.trim() || undefined,
      })
      .then((res) => {
        if (!active) return;
        setDrafts(res.drafts);
        setError('');
      })
      .catch((err) => {
        if (active) setError(err instanceof CmsError ? err.message : 'Unable to load website page-section drafts.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pageFilter, sectionFilter, statusFilter, dateFilter, search]);

  const sectionsForPage = useMemo(
    () => sections.filter((s) => !pageFilter || s.pageId === pageFilter),
    [sections, pageFilter],
  );

  async function submitDraft(draft: SectionDraftRow) {
    setBusyId(draft.id);
    setError('');
    setNotice('');
    try {
      await cms.submit(draft.id);
      setNotice(`Submitted ${draft.pageTitle} · ${draft.sectionKey} (v${draft.number}) for admin approval.`);
      setActiveDraft(null);
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Failed to submit draft.');
    } finally {
      setBusyId(null);
    }
  }

  async function deleteDraft(draft: SectionDraftRow) {
    setBusyId(draft.id);
    setError('');
    setNotice('');
    try {
      await cms.deleteDraft(draft.id);
      setNotice(`Deleted draft v${draft.number} of ${draft.sectionKey}.`);
      setActiveDraft(null);
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to delete draft.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="cms-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
        <div>
          <h2>My Drafts (Website Page Sections)</h2>
          <p style={{ margin: '4px 0 0', color: '#414b60', fontSize: 13 }}>
            Website page-section drafts only. Blog post drafts are managed separately inside Blog Management.
          </p>
        </div>
        <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 32, padding: '0 12px', fontSize: 11 }} onClick={() => void load()}>
          Refresh Drafts
        </button>
      </div>

      {error && <div className="cms-error" role="alert">{error}</div>}
      {notice && <div className="cms-notice" role="status">{notice}</div>}

      {/* Filters */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, marginBottom: 16 }}>
        <label className="cms-field" style={{ margin: 0 }}>
          Page Filter
          <select
            value={pageFilter}
            onChange={(e) => {
              setPageFilter(e.target.value);
              setSectionFilter('');
            }}
          >
            <option value="">All Pages</option>
            {pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>

        <label className="cms-field" style={{ margin: 0 }}>
          Section Filter
          <select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)}>
            <option value="">All Sections</option>
            {sectionsForPage.map((s) => (
              <option key={s.id} value={s.id}>
                {s.sectionKey}
              </option>
            ))}
          </select>
        </label>

        <label className="cms-field" style={{ margin: 0 }}>
          Status Filter
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'DRAFT' | 'PENDING' | 'REJECTED')}>
            <option value="ALL">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="PENDING">Pending Approval</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </label>

        <label className="cms-field" style={{ margin: 0 }}>
          Date Filter
          <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} />
        </label>

        <label className="cms-field" style={{ margin: 0 }}>
          Search
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search page, section, summary..." />
        </label>
      </div>

      {loading ? (
        <p className="cms-empty">Loading website drafts...</p>
      ) : drafts.length === 0 ? (
        <p className="cms-empty">No website page-section drafts match these filters.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid #dbe4ef', color: '#475569', fontSize: 11, textTransform: 'uppercase' }}>
                <th style={{ padding: '10px 8px' }}>Draft ID</th>
                <th style={{ padding: '10px 8px' }}>Page Name</th>
                <th style={{ padding: '10px 8px' }}>Section Name</th>
                <th style={{ padding: '10px 8px' }}>Content Type</th>
                <th style={{ padding: '10px 8px' }}>Draft Title / Summary</th>
                <th style={{ padding: '10px 8px' }}>Last Modified</th>
                <th style={{ padding: '10px 8px' }}>Status</th>
                <th style={{ padding: '10px 8px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {drafts.map((d) => {
                const st = DRAFT_STATUS_STYLE[d.status] ?? { bg: '#f1f5f9', color: '#334155' };
                return (
                  <tr key={d.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '10px 8px', fontSize: 11, fontFamily: 'monospace', color: '#64748b' }}>
                      {d.id.slice(0, 8)} (v{d.number})
                    </td>
                    <td style={{ padding: '10px 8px', fontWeight: 700, color: 'var(--navy)' }}>{d.pageTitle}</td>
                    <td style={{ padding: '10px 8px' }}>{d.sectionKey}</td>
                    <td style={{ padding: '10px 8px' }}>
                      <span className="cms-tag">{d.contentType}</span>
                    </td>
                    <td style={{ padding: '10px 8px', maxWidth: 240, color: '#334155' }}>{d.summary}</td>
                    <td style={{ padding: '10px 8px', fontSize: 12, color: '#64748b', whiteSpace: 'nowrap' }}>
                      {new Date(d.createdAt).toLocaleString()}
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <span style={{ display: 'inline-block', padding: '3px 8px', borderRadius: 12, fontSize: 10.5, fontWeight: 700, background: st.bg, color: st.color }}>
                        {d.status}
                      </span>
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        <button
                          type="button"
                          className="cms-button cms-button-outline"
                          style={{ minHeight: 28, padding: '0 8px', fontSize: 10 }}
                          onClick={() => {
                            setActiveDraft(d);
                            setModalMode('detail');
                          }}
                        >
                          View Draft
                        </button>
                        <button
                          type="button"
                          className="cms-button cms-button-outline"
                          style={{ minHeight: 28, padding: '0 8px', fontSize: 10 }}
                          onClick={() => onContinueEditing(d.pageId, d.sectionId)}
                        >
                          Continue Editing
                        </button>
                        <button
                          type="button"
                          className="cms-button cms-button-outline"
                          style={{ minHeight: 28, padding: '0 8px', fontSize: 10 }}
                          onClick={() => {
                            setActiveDraft(d);
                            setModalMode('preview');
                          }}
                        >
                          Preview
                        </button>
                        {currentUser.role !== 'ADMIN' && d.canSubmit && d.status === 'DRAFT' && (
                          <button
                            type="button"
                            className="cms-button"
                            style={{ minHeight: 28, padding: '0 8px', fontSize: 10 }}
                            disabled={busyId === d.id}
                            onClick={() => void submitDraft(d)}
                          >
                            Submit for Approval
                          </button>
                        )}
                        {d.canDelete && d.status !== 'PENDING' && (
                          <button
                            type="button"
                            className="cms-button cms-button-outline"
                            style={{ minHeight: 28, padding: '0 8px', fontSize: 10, color: '#991b1b', borderColor: '#fca5a5' }}
                            disabled={busyId === d.id}
                            onClick={() => void deleteDraft(d)}
                          >
                            Delete Draft
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {activeDraft && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="draft-modal-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setActiveDraft(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 80,
            padding: 16,
          }}
          onClick={() => setActiveDraft(null)}
        >
          <div className="cms-card" style={{ maxWidth: 820, width: '100%', maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
              <div>
                <h3 id="draft-modal-title" style={{ margin: 0, color: 'var(--navy)' }}>
                  {activeDraft.pageTitle} · {activeDraft.sectionKey} (v{activeDraft.number})
                </h3>
                <div style={{ fontSize: 12, color: '#64748b' }}>
                  {activeDraft.modificationType} · Status: <strong>{activeDraft.status}</strong> · Last Modified: {new Date(activeDraft.createdAt).toLocaleString()}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className={modalMode === 'detail' ? 'cms-button' : 'cms-button cms-button-outline'}
                  style={{ minHeight: 30, padding: '0 10px', fontSize: 11 }}
                  onClick={() => setModalMode('detail')}
                >
                  Changed Fields
                </button>
                <button
                  type="button"
                  className={modalMode === 'preview' ? 'cms-button' : 'cms-button cms-button-outline'}
                  style={{ minHeight: 30, padding: '0 10px', fontSize: 11 }}
                  onClick={() => setModalMode('preview')}
                >
                  Visual Preview
                </button>
                <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 30, padding: '0 10px', fontSize: 11 }} onClick={() => setActiveDraft(null)}>
                  Close
                </button>
              </div>
            </div>

            {modalMode === 'detail' ? (
              <ChangedFieldsDiff changedFields={activeDraft.changedFields} />
            ) : (
              <SectionVisualPreview
                sectionType={activeDraft.sectionType}
                proposedContent={activeDraft.draftContent}
                existingContent={activeDraft.existingContent}
                allowViewportToggle
                allowBaselineToggle
              />
            )}

            <div className="cms-actions" style={{ marginTop: 16 }}>
              <button
                type="button"
                className="cms-button cms-button-outline"
                onClick={() => {
                  onContinueEditing(activeDraft.pageId, activeDraft.sectionId);
                  setActiveDraft(null);
                }}
              >
                Continue Editing
              </button>
              {currentUser.role !== 'ADMIN' && activeDraft.canSubmit && activeDraft.status === 'DRAFT' && (
                <button
                  type="button"
                  className="cms-button"
                  disabled={busyId === activeDraft.id}
                  onClick={() => void submitDraft(activeDraft)}
                >
                  Submit for Approval
                </button>
              )}
              {activeDraft.canDelete && activeDraft.status !== 'PENDING' && (
                <button
                  type="button"
                  className="cms-button cms-button-outline"
                  style={{ color: '#991b1b', borderColor: '#fca5a5' }}
                  disabled={busyId === activeDraft.id}
                  onClick={() => void deleteDraft(activeDraft)}
                >
                  Delete Draft
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
