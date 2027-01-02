'use client';

import Image from 'next/image';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { cms, CmsError } from '@/lib/cms-client';
import type { ActivityLogRow, ActivityPageSummary, CmsUser, WorkspacePage, WorkspaceSection } from '@/lib/cms-client';
import { resolveCmsAsset } from '@/lib/cms-content';

type Props = {
  currentUser: CmsUser;
  pages: WorkspacePage[];
  sections: WorkspaceSection[];
};

const ACTION_TYPES = [
  'Text Updated',
  'Image Uploaded',
  'Image Replaced',
  'Image Removed',
  'Section Updated',
  'Draft Created',
  'Draft Updated',
  'Draft Submitted',
  'Draft Deleted',
  'Change Approved',
  'Change Rejected',
  'Content Published',
];

function isImgString(val: string | null | undefined): boolean {
  if (!val) return false;
  return /^(\/images\/|\/logos\/|\/api\/public\/media\/|https?:\/\/.+\.(png|jpg|jpeg|webp|avif)(\?|$))/i.test(val.trim());
}

export function MyActivityPanel({ currentUser, pages, sections }: Props) {
  const [pageSummary, setPageSummary] = useState<ActivityPageSummary[]>([]);
  const [items, setItems] = useState<ActivityLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNum, setPageNum] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(1);

  const [selectedPageId, setSelectedPageId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [actionType, setActionType] = useState('');
  const [status, setStatus] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const [detailRow, setDetailRow] = useState<ActivityLogRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await cms.myActivity({
        pageId: selectedPageId || undefined,
        sectionId: sectionId || undefined,
        actionType: actionType || undefined,
        status: status || undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
        q: search.trim() || undefined,
        page: pageNum,
        pageSize,
      });
      setPageSummary(res.pageSummary);
      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to load personal activity history.');
    } finally {
      setLoading(false);
    }
  }, [selectedPageId, sectionId, actionType, status, fromDate, toDate, search, pageNum, pageSize]);

  useEffect(() => {
    let active = true;
    cms
      .myActivity({
        pageId: selectedPageId || undefined,
        sectionId: sectionId || undefined,
        actionType: actionType || undefined,
        status: status || undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
        q: search.trim() || undefined,
        page: pageNum,
        pageSize,
      })
      .then((res) => {
        if (!active) return;
        setPageSummary(res.pageSummary);
        setItems(res.items);
        setTotal(res.total);
        setTotalPages(res.totalPages);
        setError('');
      })
      .catch((err) => {
        if (active) setError(err instanceof CmsError ? err.message : 'Unable to load personal activity history.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPageId, sectionId, actionType, status, fromDate, toDate, search, pageNum, pageSize]);

  const sectionsForPage = useMemo(
    () => sections.filter((s) => !selectedPageId || s.pageId === selectedPageId),
    [sections, selectedPageId],
  );

  const totalAcrossPages = useMemo(
    () => pageSummary.reduce((acc, row) => acc + Number(row.totalActivities || 0), 0),
    [pageSummary],
  );

  const startIdx = total === 0 ? 0 : (pageNum - 1) * pageSize + 1;
  const endIdx = Math.min(total, pageNum * pageSize);

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {/* Page-Wise Activity Summary */}
      <div className="cms-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div>
            <h2>My Activity History ({currentUser.name})</h2>
            <p style={{ margin: '4px 0 0', color: '#414b60', fontSize: 13 }}>
              Page-wise summary of your website content edits, image updates, drafts, and publishing activity.
            </p>
          </div>
          <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 30, padding: '0 10px', fontSize: 11 }} onClick={() => void load()}>
            Refresh
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: 10 }}>
          <button
            type="button"
            onClick={() => {
              setSelectedPageId('');
              setSectionId('');
              setPageNum(1);
            }}
            style={{
              textAlign: 'left',
              padding: '12px 14px',
              borderRadius: 8,
              border: selectedPageId === '' ? '2px solid var(--blue)' : '1px solid #dbe4ef',
              background: selectedPageId === '' ? '#eef5fd' : '#fff',
              cursor: 'pointer',
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--navy)' }}>All Pages</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--blue)', marginTop: 4 }}>{totalAcrossPages}</div>
            <div style={{ fontSize: 11, color: '#64748b' }}>Total Activities</div>
          </button>

          {pageSummary.map((ps) => (
            <button
              key={ps.pageId}
              type="button"
              onClick={() => {
                setSelectedPageId(ps.pageId);
                setSectionId('');
                setPageNum(1);
              }}
              style={{
                textAlign: 'left',
                padding: '12px 14px',
                borderRadius: 8,
                border: selectedPageId === ps.pageId ? '2px solid var(--blue)' : '1px solid #dbe4ef',
                background: selectedPageId === ps.pageId ? '#eef5fd' : '#fff',
                cursor: 'pointer',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--navy)' }}>{ps.pageTitle}</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--navy)', marginTop: 4 }}>{ps.totalActivities}</div>
              <div style={{ fontSize: 11, color: '#64748b' }}>Total Activities</div>
            </button>
          ))}
        </div>
      </div>

      {/* Filters & Page-Wise Activity Table */}
      <div className="cms-card">
        {error && <div className="cms-error" role="alert">{error}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 14 }}>
          <label className="cms-field" style={{ margin: 0 }}>
            Page
            <select
              value={selectedPageId}
              onChange={(e) => {
                setSelectedPageId(e.target.value);
                setSectionId('');
                setPageNum(1);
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
            Section
            <select
              value={sectionId}
              onChange={(e) => {
                setSectionId(e.target.value);
                setPageNum(1);
              }}
            >
              <option value="">All Sections</option>
              {sectionsForPage.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.sectionKey}
                </option>
              ))}
            </select>
          </label>

          <label className="cms-field" style={{ margin: 0 }}>
            Action Type
            <select
              value={actionType}
              onChange={(e) => {
                setActionType(e.target.value);
                setPageNum(1);
              }}
            >
              <option value="">All Actions</option>
              {ACTION_TYPES.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>

          <label className="cms-field" style={{ margin: 0 }}>
            Status
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPageNum(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="DRAFT">DRAFT</option>
              <option value="PENDING">PENDING</option>
              <option value="APPROVED">APPROVED</option>
              <option value="REJECTED">REJECTED</option>
              <option value="PUBLISHED">PUBLISHED</option>
            </select>
          </label>

          <label className="cms-field" style={{ margin: 0 }}>
            From Date
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPageNum(1);
              }}
            />
          </label>

          <label className="cms-field" style={{ margin: 0 }}>
            To Date
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPageNum(1);
              }}
            />
          </label>

          <label className="cms-field" style={{ margin: 0 }}>
            Search
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPageNum(1);
              }}
              placeholder="Field, text, section..."
            />
          </label>
        </div>

        {loading ? (
          <p className="cms-empty">Loading activity records...</p>
        ) : items.length === 0 ? (
          <p className="cms-empty">No activity records match the selected filters.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid #dbe4ef', color: '#475569', fontSize: 11, textTransform: 'uppercase' }}>
                  <th style={{ padding: '8px' }}>Activity ID</th>
                  <th style={{ padding: '8px' }}>Date &amp; Time</th>
                  <th style={{ padding: '8px' }}>Page / Section Name</th>
                  <th style={{ padding: '8px' }}>Action Type</th>
                  <th style={{ padding: '8px' }}>Content Type</th>
                  <th style={{ padding: '8px' }}>Status</th>
                  <th style={{ padding: '8px' }}>Details</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr key={row.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '8px', fontFamily: 'monospace', fontSize: 11, color: '#64748b' }}>
                      {row.id.slice(0, 8)}
                    </td>
                    <td style={{ padding: '8px', whiteSpace: 'nowrap', color: '#475569' }}>
                      {new Date(row.createdAt).toLocaleString()}
                    </td>
                    <td style={{ padding: '8px' }}>
                      <strong style={{ color: 'var(--navy)' }}>{row.pageTitle}</strong>
                      {row.sectionKey && <span style={{ color: '#64748b' }}> · {row.sectionKey}</span>}
                    </td>
                    <td style={{ padding: '8px' }}>
                      <span className="cms-tag">{row.actionType}</span>
                    </td>
                    <td style={{ padding: '8px', color: '#334155' }}>{row.contentType}</td>
                    <td style={{ padding: '8px', fontWeight: 600 }}>{row.status}</td>
                    <td style={{ padding: '8px' }}>
                      <button
                        type="button"
                        className="cms-button cms-button-outline"
                        style={{ minHeight: 28, padding: '0 10px', fontSize: 10 }}
                        onClick={() => setDetailRow(row)}
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Server-Side Pagination */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 14, paddingTop: 12, borderTop: '1px solid #e2e8f0', fontSize: 12.5 }}>
          <div style={{ color: '#475569' }}>
            Showing {startIdx}–{endIdx} of {total} activities · Page {pageNum} of {totalPages}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#475569' }}>
              Rows per page
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPageNum(1);
                }}
                style={{ minHeight: 30, padding: '2px 8px', border: '1px solid #cbd5e1', borderRadius: 6 }}
              >
                {[10, 25, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="cms-button cms-button-outline"
              style={{ minHeight: 30, padding: '0 10px', fontSize: 11 }}
              disabled={pageNum <= 1 || loading}
              onClick={() => setPageNum((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <button
              type="button"
              className="cms-button cms-button-outline"
              style={{ minHeight: 30, padding: '0 10px', fontSize: 11 }}
              disabled={pageNum >= totalPages || loading}
              onClick={() => setPageNum((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {detailRow && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="activity-detail-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDetailRow(null);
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
          onClick={() => setDetailRow(null)}
        >
          <div className="cms-card" style={{ maxWidth: 640, width: '100%' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 id="activity-detail-title" style={{ margin: 0, color: 'var(--navy)' }}>
                Change History Details
              </h3>
              <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 30, padding: '0 10px', fontSize: 11 }} onClick={() => setDetailRow(null)}>
                Close
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #dbe4ef', fontSize: 12.5, marginBottom: 14 }}>
              <div><strong style={{ color: '#475569' }}>Page Name:</strong><div>{detailRow.pageTitle}</div></div>
              <div><strong style={{ color: '#475569' }}>Section Name:</strong><div>{detailRow.sectionKey ?? '—'}</div></div>
              <div><strong style={{ color: '#475569' }}>Field Name:</strong><div>{detailRow.fieldName ?? '—'}</div></div>
              <div><strong style={{ color: '#475569' }}>Action Performed:</strong><div>{detailRow.actionType}</div></div>
              <div><strong style={{ color: '#475569' }}>Content Type:</strong><div>{detailRow.contentType}</div></div>
              <div><strong style={{ color: '#475569' }}>Approval Status:</strong><div>{detailRow.status}</div></div>
              <div><strong style={{ color: '#475569' }}>Modified By:</strong><div>{detailRow.actorName}</div></div>
              <div><strong style={{ color: '#475569' }}>Modified Date:</strong><div>{new Date(detailRow.createdAt).toLocaleString()}</div></div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              <div style={{ padding: 10, borderRadius: 6, background: '#fef2f2', border: '1px solid #fecaca' }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: '#991b1b', textTransform: 'uppercase', marginBottom: 6 }}>
                  {isImgString(detailRow.oldValue) ? 'Previous Image' : 'Previous Value'}
                </div>
                {isImgString(detailRow.oldValue) && detailRow.oldValue ? (
                  <div>
                    <Image src={resolveCmsAsset(detailRow.oldValue)} alt="Previous asset" width={240} height={120} unoptimized style={{ width: '100%', height: 120, objectFit: 'cover', borderRadius: 4, marginBottom: 4 }} />
                    <div style={{ fontSize: 10, color: '#7f1d1d', wordBreak: 'break-all' }}>{detailRow.oldValue}</div>
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: '#7f1d1d', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {detailRow.oldValue || '—'}
                  </div>
                )}
              </div>

              <div style={{ padding: 10, borderRadius: 6, background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: '#065f46', textTransform: 'uppercase', marginBottom: 6 }}>
                  {isImgString(detailRow.newValue) ? 'New Image' : 'New Value'}
                </div>
                {isImgString(detailRow.newValue) && detailRow.newValue ? (
                  <div>
                    <Image src={resolveCmsAsset(detailRow.newValue)} alt="New asset" width={240} height={120} unoptimized style={{ width: '100%', height: 120, objectFit: 'cover', borderRadius: 4, marginBottom: 4 }} />
                    <div style={{ fontSize: 10, color: '#064e3b', wordBreak: 'break-all' }}>{detailRow.newValue}</div>
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: '#064e3b', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {detailRow.newValue || '—'}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
