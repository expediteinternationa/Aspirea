'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { cms, CmsError } from '@/lib/cms-client';
import type { ApprovalPreviewResponse, ApprovalRow, CmsUser, VersionRow, WorkspacePage, WorkspaceSection } from '@/lib/cms-client';
import { ChangedFieldsDiff, SectionVisualPreview } from '@/components/cms/SectionVisualPreview';

type Props = {
  currentUser: CmsUser;
  pages: WorkspacePage[];
  sections: WorkspaceSection[];
  initialTab?: 'APPROVALS' | 'VERSIONS';
  onChanged?: () => Promise<void> | void;
};

export function ApprovalsPanel({ currentUser, pages, sections, initialTab = 'APPROVALS', onChanged }: Props) {
  const isAdmin = currentUser.role === 'ADMIN';
  const canReview = currentUser.role === 'ADMIN' || currentUser.role === 'SUB_ADMIN';
  const [tab, setTab] = useState<'APPROVALS' | 'VERSIONS'>(initialTab);
  const [approvals, setApprovals] = useState<ApprovalRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');
  const [comments, setComments] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<ApprovalPreviewResponse | null>(null);
  const [previewMode, setPreviewMode] = useState<'details' | 'visual'>('visual');
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [previewComment, setPreviewComment] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Version history / rollback explorer
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const effectiveSectionId = selectedSectionId || sections[0]?.id || '';

  const loadApprovals = useCallback(async () => {
    setError('');
    try {
      const res = await cms.approvals();
      setApprovals(res.approvals);
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to load approvals.');
    }
  }, []);

  const loadVersions = useCallback(async (secId: string) => {
    if (!secId) return;
    try {
      const res = await cms.versions(secId);
      setVersions(res.versions);
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to load section versions.');
    }
  }, []);

  useEffect(() => {
    let active = true;
    cms
      .approvals()
      .then((res) => {
        if (active) setApprovals(res.approvals);
      })
      .catch((err) => {
        if (active) setError(err instanceof CmsError ? err.message : 'Unable to load approvals.');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (tab !== 'VERSIONS' || !effectiveSectionId) return;
    let active = true;
    cms
      .versions(effectiveSectionId)
      .then((res) => {
        if (active) setVersions(res.versions);
      })
      .catch((err) => {
        if (active) setError(err instanceof CmsError ? err.message : 'Unable to load section versions.');
      });
    return () => {
      active = false;
    };
  }, [tab, effectiveSectionId]);

  const pageMap = useMemo(() => new Map(pages.map((p) => [p.id, p.title])), [pages]);

  const filteredApprovals = useMemo(
    () => approvals.filter((a) => statusFilter === 'ALL' || a.status === statusFilter),
    [approvals, statusFilter],
  );

  async function decide(id: string, fn: () => Promise<unknown>, okMsg: string) {
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      await fn();
      setNotice(okMsg);
      setPreviewData(null);
      await loadApprovals();
      if (effectiveSectionId) await loadVersions(effectiveSectionId);
      if (onChanged) await onChanged();
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Action failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function openApprovalPreview(approvalId: string, mode: 'details' | 'visual') {
    setPreviewLoadingId(approvalId);
    setError('');
    try {
      const res = await cms.approvalPreview(approvalId);
      setPreviewData(res);
      setPreviewMode(mode);
      setPreviewComment(comments[approvalId] ?? '');
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to load approval preview.');
    } finally {
      setPreviewLoadingId(null);
    }
  }

  return (
    <div className="cms-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <h2>{tab === 'APPROVALS' ? 'Content Approval Queue' : 'Section Version History & Rollback'}</h2>
          <p style={{ margin: '4px 0 0', color: '#414b60', fontSize: 13 }}>
            {tab === 'APPROVALS'
              ? 'Review pending submissions from Employees. Valid approval publishes the exact submitted version atomically; Main Admin can override prior decisions.'
              : 'Inspect content versions across website sections and restore a previous approved version to live.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className={tab === 'APPROVALS' ? 'cms-button' : 'cms-button cms-button-outline'}
            style={{ minHeight: 32, padding: '0 12px', fontSize: 11 }}
            onClick={() => setTab('APPROVALS')}
          >
            Approvals ({approvals.filter((a) => a.status === 'PENDING').length})
          </button>
          <button
            type="button"
            className={tab === 'VERSIONS' ? 'cms-button' : 'cms-button cms-button-outline'}
            style={{ minHeight: 32, padding: '0 12px', fontSize: 11 }}
            onClick={() => setTab('VERSIONS')}
          >
            Version History
          </button>
        </div>
      </div>

      {error && <div className="cms-error">{error}</div>}
      {notice && <div className="cms-notice">{notice}</div>}

      {tab === 'APPROVALS' ? (
        <>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
            {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((s) => (
              <button
                key={s}
                type="button"
                className={statusFilter === s ? 'cms-button' : 'cms-button cms-button-outline'}
                style={{ minHeight: 28, padding: '0 10px', fontSize: 10 }}
                onClick={() => setStatusFilter(s)}
              >
                {s}
              </button>
            ))}
          </div>

          {filteredApprovals.length === 0 ? (
            <p className="cms-empty">No approval requests in {statusFilter} status.</p>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {filteredApprovals.map((a) => (
                <div key={a.id} style={{ padding: 14, borderRadius: 8, border: '1px solid #dbe4ef', background: '#fafcff' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <div>
                      <strong style={{ color: 'var(--navy)', fontSize: 14 }}>
                        {a.pageTitle} · {a.sectionKey} · v{a.number}
                      </strong>
                      <div style={{ fontSize: 12, color: '#64748b' }}>
                        Submitted by {a.submitterName} ({a.submitterRole}) · {new Date(a.createdAt).toLocaleString()}
                        {a.reviewerName && ` · Reviewed by ${a.reviewerName}`}
                        {a.overrideAction && ` · Main Admin Override: ${a.overrideAction}`}
                      </div>
                    </div>
                    <span className="cms-tag">{a.status}</span>
                  </div>

                  {a.comment && <p style={{ margin: '8px 0 0', fontSize: 12, color: '#334155' }}>Comment: {a.comment}</p>}

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 10 }}>
                    <button
                      type="button"
                      className="cms-button cms-button-outline"
                      style={{ minHeight: 32, padding: '0 12px', fontSize: 10 }}
                      disabled={previewLoadingId === a.id}
                      onClick={() => void openApprovalPreview(a.id, 'details')}
                    >
                      View Details
                    </button>
                    <button
                      type="button"
                      className="cms-button"
                      style={{ minHeight: 32, padding: '0 12px', fontSize: 10, background: 'var(--blue)' }}
                      disabled={previewLoadingId === a.id}
                      onClick={() => void openApprovalPreview(a.id, 'visual')}
                    >
                      {previewLoadingId === a.id ? 'Loading Preview...' : 'Preview Changes'}
                    </button>
                  </div>

                  {canReview && (a.status === 'PENDING' || isAdmin) && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 10 }}>
                      <input
                        value={comments[a.id] ?? ''}
                        onChange={(e) => setComments((prev) => ({ ...prev, [a.id]: e.target.value }))}
                        aria-label={`Review comment for ${a.sectionKey}`}
                        placeholder="Review comment..."
                        style={{ flex: 1, minWidth: 200, minHeight: 34, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
                      />
                      {a.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            className="cms-button"
                            style={{ minHeight: 32, padding: '0 12px', fontSize: 10 }}
                            disabled={busyId === a.id}
                            onClick={() => decide(a.id, () => cms.approve(a.id, comments[a.id] || undefined), `Approved & published ${a.sectionKey} v${a.number}.`)}
                          >
                            Approve &amp; Publish
                          </button>
                          <button
                            type="button"
                            className="cms-button cms-button-outline"
                            style={{ minHeight: 32, padding: '0 12px', fontSize: 10, color: '#991b1b', borderColor: '#fca5a5' }}
                            disabled={busyId === a.id}
                            onClick={() => decide(a.id, () => cms.reject(a.id, comments[a.id] || undefined), `Rejected ${a.sectionKey} v${a.number}.`)}
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {isAdmin && a.status !== 'PENDING' && (
                        <>
                          {a.status !== 'APPROVED' && (
                            <button
                              type="button"
                              className="cms-button"
                              style={{ minHeight: 32, padding: '0 12px', fontSize: 10 }}
                              disabled={busyId === a.id}
                              onClick={() => decide(a.id, () => cms.overrideApproval(a.id, 'APPROVED', comments[a.id] || undefined), `Main Admin overrode decision -> APPROVED.`)}
                            >
                              Override: Approve
                            </button>
                          )}
                          {a.status !== 'REJECTED' && (
                            <button
                              type="button"
                              className="cms-button cms-button-outline"
                              style={{ minHeight: 32, padding: '0 12px', fontSize: 10, color: '#991b1b', borderColor: '#fca5a5' }}
                              disabled={busyId === a.id}
                              onClick={() => decide(a.id, () => cms.overrideApproval(a.id, 'REJECTED', comments[a.id] || undefined), `Main Admin overrode decision -> REJECTED.`)}
                            >
                              Override: Reject
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div>
          <label className="cms-field" style={{ maxWidth: 420 }}>
            Inspect Section Versions
            <select value={effectiveSectionId} onChange={(e) => setSelectedSectionId(e.target.value)}>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {pageMap.get(s.pageId) ?? s.pageId} · {s.sectionKey} ({s.sectionType})
                </option>
              ))}
            </select>
          </label>
          {versions.length === 0 ? (
            <p className="cms-empty">No versions saved for this section.</p>
          ) : (
            <ul className="cms-list">
              {versions.map((v) => (
                <li key={v.id} style={{ alignItems: 'center' }}>
                  <div>
                    <strong>v{v.number}</strong> · by {v.authorName} · {new Date(v.createdAt).toLocaleString()}
                    <div style={{ fontSize: 11, color: '#64748b' }}>
                      {String(v.content?.heading ?? v.content?.title ?? '').slice(0, 90) || 'Structured JSON snapshot'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="cms-tag">{v.state}</span>
                    {isAdmin && (
                      <button
                        type="button"
                        className="cms-button cms-button-outline"
                        style={{ minHeight: 28, padding: '0 10px', fontSize: 10 }}
                        disabled={busyId === v.id}
                        onClick={() => decide(v.id, () => cms.rollback(effectiveSectionId, v.id), `Rolled back live section to v${v.number}.`)}
                      >
                        Restore Live
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {previewData && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="approval-preview-modal-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setPreviewData(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(11, 20, 59, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 85,
            padding: 16,
          }}
          onClick={() => setPreviewData(null)}
        >
          <div
            className="cms-card"
            style={{ maxWidth: 960, width: '100%', maxHeight: '90vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
              <div>
                <p className="eyebrow" style={{ margin: '0 0 4px' }}>Read-Only Approver Content Preview</p>
                <h3 id="approval-preview-modal-title" style={{ margin: 0, fontSize: 18, color: 'var(--navy)' }}>
                  {previewData.approval.pageTitle} · {previewData.approval.sectionKey} (Submitted v{previewData.approval.versionNumber})
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: 12, color: '#475569' }}>
                  Submitted by <strong>{previewData.approval.submitterName}</strong> ({previewData.approval.submitterRole}) ·{' '}
                  {new Date(previewData.approval.createdAt).toLocaleString()} · Modification:{' '}
                  <strong>{previewData.modificationType}</strong> · Status: <strong>{previewData.approval.status}</strong>
                </p>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className={previewMode === 'visual' ? 'cms-button' : 'cms-button cms-button-outline'}
                  style={{ minHeight: 30, padding: '0 10px', fontSize: 10 }}
                  onClick={() => setPreviewMode('visual')}
                >
                  Visual Website Preview
                </button>
                <button
                  type="button"
                  className={previewMode === 'details' ? 'cms-button' : 'cms-button cms-button-outline'}
                  style={{ minHeight: 30, padding: '0 10px', fontSize: 10 }}
                  onClick={() => setPreviewMode('details')}
                >
                  Changed Fields ({previewData.changedFields.length})
                </button>
                <button
                  type="button"
                  className="cms-button cms-button-outline"
                  style={{ minHeight: 30, padding: '0 10px', fontSize: 10 }}
                  onClick={() => setPreviewData(null)}
                >
                  Close Preview
                </button>
              </div>
            </div>

            {previewMode === 'visual' ? (
              <div style={{ display: 'grid', gap: 16 }}>
                <SectionVisualPreview
                  sectionType={previewData.approval.sectionType}
                  proposedContent={previewData.proposedContent}
                  existingContent={previewData.existingContent}
                  allowViewportToggle
                  allowBaselineToggle
                />
                <div>
                  <h4 style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--navy)' }}>Changed Fields Summary</h4>
                  <ChangedFieldsDiff changedFields={previewData.changedFields} />
                </div>
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 16 }}>
                <ChangedFieldsDiff changedFields={previewData.changedFields} />
                <div>
                  <h4 style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--navy)' }}>Full Visual Preview (Desktop / Mobile)</h4>
                  <SectionVisualPreview
                    sectionType={previewData.approval.sectionType}
                    proposedContent={previewData.proposedContent}
                    existingContent={previewData.existingContent}
                    allowViewportToggle
                    allowBaselineToggle
                  />
                </div>
              </div>
            )}

            {canReview && previewData.approval.status === 'PENDING' && (
              <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid #dbe4ef', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <input
                  value={previewComment}
                  onChange={(e) => setPreviewComment(e.target.value)}
                  aria-label="Approval decision comment in preview"
                  placeholder="Optional approval or rejection comment..."
                  style={{ flex: 1, minWidth: 220, minHeight: 36, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
                />
                <button
                  type="button"
                  className="cms-button"
                  disabled={busyId === previewData.approval.id}
                  onClick={() =>
                    void decide(
                      previewData.approval.id,
                      () => cms.approve(previewData.approval.id, previewComment || undefined),
                      `Approved & published ${previewData.approval.sectionKey} v${previewData.approval.versionNumber}.`,
                    )
                  }
                >
                  Approve &amp; Publish
                </button>
                <button
                  type="button"
                  className="cms-button cms-button-outline"
                  style={{ color: '#991b1b', borderColor: '#fca5a5' }}
                  disabled={busyId === previewData.approval.id}
                  onClick={() =>
                    void decide(
                      previewData.approval.id,
                      () => cms.reject(previewData.approval.id, previewComment || undefined),
                      `Rejected ${previewData.approval.sectionKey} v${previewData.approval.versionNumber}.`,
                    )
                  }
                >
                  Reject
                </button>
                <button type="button" className="cms-button cms-button-outline" onClick={() => setPreviewData(null)}>
                  Close Preview
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
