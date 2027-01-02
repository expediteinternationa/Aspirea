'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { cms, CmsError } from '@/lib/cms-client';
import type { CmsUser, RegistrationRow, Role } from '@/lib/cms-client';

type Props = {
  currentUser: CmsUser;
  onChanged?: () => Promise<void> | void;
};

const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Admin (Registered)',
  SUB_ADMIN: 'Sub-Admin',
  EMPLOYEE: 'Employee',
};

const STATUS_BADGE: Record<string, { bg: string; color: string }> = {
  PENDING: { bg: '#fef3c7', color: '#92400e' },
  APPROVED: { bg: '#dcfce7', color: '#166534' },
  REJECTED: { bg: '#fee2e2', color: '#991b1b' },
};

export function RegistrationApprovalsPanel({ currentUser, onChanged }: Props) {
  const isAdmin = currentUser.role === 'ADMIN';
  const isSubAdmin = currentUser.role === 'SUB_ADMIN';
  const [rows, setRows] = useState<RegistrationRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'ADMIN' | 'SUB_ADMIN' | 'EMPLOYEE'>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Modal details + decision inputs
  const [detailRow, setDetailRow] = useState<RegistrationRow | null>(null);
  const [decisionRemarks, setDecisionRemarks] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await cms.registrations();
      setRows(res.registrations);
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to load registration requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    cms
      .registrations()
      .then((res) => {
        if (!active) return;
        setRows(res.registrations);
        setError('');
      })
      .catch((err) => {
        if (active) setError(err instanceof CmsError ? err.message : 'Unable to load registration requests.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (roleFilter !== 'ALL' && r.requestedRole !== roleFilter) return false;
      if (!q) return true;
      return (
        r.userName.toLowerCase().includes(q) ||
        r.userEmail.toLowerCase().includes(q) ||
        (r.username ?? '').toLowerCase().includes(q) ||
        (r.department ?? '').toLowerCase().includes(q)
      );
    });
  }, [rows, statusFilter, roleFilter, search]);

  function canProcess(row: RegistrationRow): boolean {
    if (row.status !== 'PENDING') return false;
    if (row.userId === currentUser.id) return false;
    if (isAdmin) return true; // Generic Admin and active Registered Admins approve Admin, Sub-Admin & Employee registrations
    if (isSubAdmin) return row.requestedRole === 'EMPLOYEE'; // Sub-Admin approves Employee registrations only
    return false;
  }

  async function processDecision(row: RegistrationRow, action: 'approve' | 'reject', remarks?: string, reason?: string) {
    setBusyId(row.id);
    setError('');
    setNotice('');
    try {
      if (action === 'approve') {
        await cms.approveRegistration(row.id, remarks?.trim() || undefined);
        setNotice(`Approved ${row.userName} as ${ROLE_LABELS[row.requestedRole]}.`);
      } else {
        await cms.rejectRegistration(row.id, reason?.trim() || undefined, remarks?.trim() || undefined);
        setNotice(`Rejected ${row.userName}'s ${ROLE_LABELS[row.requestedRole]} registration.`);
      }
      setDetailRow(null);
      setDecisionRemarks('');
      setRejectionReason('');
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to process decision.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="cms-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
        <div>
          <h2>Registration Approvals</h2>
          <p style={{ margin: '4px 0 0', color: '#414b60', fontSize: 13 }}>
            {isAdmin
              ? 'Approve or reject pending Admin, Sub-Admin, and Employee registrations. Requested roles cannot be altered during approval.'
              : 'Review and approve or reject incoming Employee registrations.'}
          </p>
        </div>
        <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 32, padding: '0 12px', fontSize: 11 }} onClick={() => void load()}>
          Refresh Queue
        </button>
      </div>

      {error && <div className="cms-error" role="alert">{error}</div>}
      {notice && <div className="cms-notice" role="status">{notice}</div>}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={statusFilter === s ? 'cms-button' : 'cms-button cms-button-outline'}
              style={{ minHeight: 30, padding: '0 10px', fontSize: 11 }}
              onClick={() => setStatusFilter(s)}
            >
              {s === 'PENDING' ? `Pending (${rows.filter((r) => r.status === 'PENDING').length})` : s === 'ALL' ? `All (${rows.length})` : s}
            </button>
          ))}
          {isAdmin && (
            <>
              <span style={{ borderLeft: '1px solid #cbd5e1', margin: '0 4px' }} />
              {(['ALL', 'ADMIN', 'SUB_ADMIN', 'EMPLOYEE'] as const).map((rf) => (
                <button
                  key={rf}
                  type="button"
                  className={roleFilter === rf ? 'cms-button' : 'cms-button cms-button-outline'}
                  style={{ minHeight: 30, padding: '0 10px', fontSize: 11 }}
                  onClick={() => setRoleFilter(rf)}
                >
                  {rf === 'ALL' ? 'All Roles' : rf === 'SUB_ADMIN' ? 'Sub-Admin' : rf === 'ADMIN' ? 'Admin' : 'Employee'}
                </button>
              ))}
            </>
          )}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, username, email..."
          aria-label="Search registration requests"
          style={{ minHeight: 34, padding: '6px 12px', border: '1px solid #cbd5e1', borderRadius: 6, minWidth: 220, fontSize: 12 }}
        />
      </div>

      {loading ? (
        <p className="cms-empty">Loading registration queue...</p>
      ) : filtered.length === 0 ? (
        <p className="cms-empty">No registration requests match the current filters.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid #dbe4ef', color: '#475569', fontSize: 11, textTransform: 'uppercase' }}>
                <th style={{ padding: '10px 8px' }}>User Name</th>
                <th style={{ padding: '10px 8px' }}>Email</th>
                <th style={{ padding: '10px 8px' }}>Requested Role</th>
                <th style={{ padding: '10px 8px' }}>Registration Date</th>
                <th style={{ padding: '10px 8px' }}>Status</th>
                <th style={{ padding: '10px 8px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const st = STATUS_BADGE[r.status] ?? { bg: '#f1f5f9', color: '#334155' };
                const actionable = canProcess(r);
                return (
                  <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '10px 8px' }}>
                      <div style={{ fontWeight: 700, color: 'var(--navy)' }}>{r.userName}</div>
                      {r.username && <div style={{ fontSize: 11, color: '#64748b' }}>@{r.username}</div>}
                    </td>
                    <td style={{ padding: '10px 8px', color: '#475569' }}>{r.userEmail}</td>
                    <td style={{ padding: '10px 8px' }}>
                      <span className="cms-tag">{r.requestedRole}</span>
                    </td>
                    <td style={{ padding: '10px 8px', fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>
                      {new Date(r.createdAt).toLocaleString()}
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <span style={{ display: 'inline-block', padding: '3px 9px', borderRadius: 12, fontSize: 11, fontWeight: 700, background: st.bg, color: st.color }}>
                        {r.status}
                      </span>
                      {r.reviewerName && (
                        <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                          by {r.reviewerName} ({r.reviewerRole})
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="cms-button cms-button-outline"
                          style={{ minHeight: 30, padding: '0 10px', fontSize: 10 }}
                          onClick={() => {
                            setDetailRow(r);
                            setDecisionRemarks('');
                            setRejectionReason('');
                          }}
                        >
                          View Details
                        </button>
                        {actionable && (
                          <>
                            <button
                              type="button"
                              className="cms-button"
                              style={{ minHeight: 30, padding: '0 10px', fontSize: 10 }}
                              disabled={busyId === r.id}
                              onClick={() => void processDecision(r, 'approve')}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="cms-button cms-button-outline"
                              style={{ minHeight: 30, padding: '0 10px', fontSize: 10, color: '#991b1b', borderColor: '#fca5a5' }}
                              disabled={busyId === r.id}
                              onClick={() => {
                                setDetailRow(r);
                                setDecisionRemarks('');
                                setRejectionReason('');
                              }}
                            >
                              Reject
                            </button>
                          </>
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

      {detailRow && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reg-detail-title"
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
          <div className="cms-card" style={{ maxWidth: 540, width: '100%' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 id="reg-detail-title" style={{ margin: 0, color: 'var(--navy)' }}>
                Registration Details · {detailRow.userName}
              </h3>
              <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 30, padding: '0 10px', fontSize: 11 }} onClick={() => setDetailRow(null)}>
                Close
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 12.5, padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #dbe4ef', marginBottom: 14 }}>
              <div><strong style={{ color: '#475569' }}>Registration ID:</strong><div style={{ wordBreak: 'break-all' }}>{detailRow.id}</div></div>
              <div><strong style={{ color: '#475569' }}>User ID:</strong><div style={{ wordBreak: 'break-all' }}>{detailRow.userId}</div></div>
              <div><strong style={{ color: '#475569' }}>Requested Role:</strong><div><span className="cms-tag">{detailRow.requestedRole}</span></div></div>
              <div><strong style={{ color: '#475569' }}>Approval Status:</strong><div>{detailRow.status}</div></div>
              <div><strong style={{ color: '#475569' }}>Username:</strong><div>{detailRow.username ?? '—'}</div></div>
              <div><strong style={{ color: '#475569' }}>Email:</strong><div>{detailRow.userEmail}</div></div>
              <div><strong style={{ color: '#475569' }}>Phone / Dept:</strong><div>{detailRow.phone ?? '—'} / {detailRow.department ?? '—'}</div></div>
              <div><strong style={{ color: '#475569' }}>Registered At:</strong><div>{new Date(detailRow.createdAt).toLocaleString()}</div></div>
              {detailRow.reviewerName && (
                <>
                  <div><strong style={{ color: '#475569' }}>Reviewed By:</strong><div>{detailRow.reviewerName} ({detailRow.reviewerRole})</div></div>
                  <div><strong style={{ color: '#475569' }}>Decision Date:</strong><div>{detailRow.reviewedAt ? new Date(detailRow.reviewedAt).toLocaleString() : '—'}</div></div>
                </>
              )}
              {detailRow.rejectionReason && (
                <div style={{ gridColumn: '1 / -1' }}><strong style={{ color: '#991b1b' }}>Rejection Reason:</strong><div>{detailRow.rejectionReason}</div></div>
              )}
              {detailRow.remarks && (
                <div style={{ gridColumn: '1 / -1' }}><strong style={{ color: '#475569' }}>Remarks:</strong><div>{detailRow.remarks}</div></div>
              )}
            </div>

            {canProcess(detailRow) && (
              <div style={{ display: 'grid', gap: 10 }}>
                <label className="cms-field" style={{ margin: 0 }}>
                  Remarks (optional)
                  <input value={decisionRemarks} onChange={(e) => setDecisionRemarks(e.target.value)} placeholder="Optional approval or review note..." />
                </label>
                <label className="cms-field" style={{ margin: 0 }}>
                  Rejection Reason (required if rejecting)
                  <input value={rejectionReason} onChange={(e) => setRejectionReason(e.target.value)} placeholder="Reason for rejecting registration..." />
                </label>
                <div className="cms-actions">
                  <button
                    type="button"
                    className="cms-button"
                    disabled={busyId === detailRow.id}
                    onClick={() => void processDecision(detailRow, 'approve', decisionRemarks)}
                  >
                    Approve as {ROLE_LABELS[detailRow.requestedRole]}
                  </button>
                  <button
                    type="button"
                    className="cms-button cms-button-outline"
                    style={{ color: '#991b1b', borderColor: '#fca5a5' }}
                    disabled={busyId === detailRow.id}
                    onClick={() => void processDecision(detailRow, 'reject', decisionRemarks, rejectionReason)}
                  >
                    Reject Registration
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
