'use client';

import { useCallback, useEffect, useState } from 'react';
import { cms, CmsError } from '@/lib/cms-client';
import type { CmsUser, EmailDeliveryLogRow, EnquiryAccess, EnquiryRow, Role } from '@/lib/cms-client';
import { downloadCsv, systemTimestampForFilename } from '@/lib/csv';

const STATUS_BADGE: Record<string, { bg: string; fg: string }> = {
  NEW: { bg: '#dbeafe', fg: '#1e40af' },
  IN_PROGRESS: { bg: '#fef3c7', fg: '#92400e' },
  CONTACTED: { bg: '#ede9fe', fg: '#5b21b6' },
  RESOLVED: { bg: '#dcfce7', fg: '#166534' },
  CLOSED: { bg: '#e2e8f0', fg: '#334155' },
};

const EMAIL_BADGE: Record<string, { bg: string; fg: string }> = {
  SENT: { bg: '#dcfce7', fg: '#166534' },
  FAILED: { bg: '#fee2e2', fg: '#991b1b' },
  PENDING: { bg: '#fef3c7', fg: '#92400e' },
  SKIPPED: { bg: '#f1f5f9', fg: '#475569' },
  PARTIAL: { bg: '#ffedd5', fg: '#9a3412' },
};

export function EnquiriesPanel({ currentUser }: { currentUser: CmsUser }) {
  const [enquiries, setEnquiries] = useState<EnquiryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [summary, setSummary] = useState({ total: 0, newCount: 0, inProgressCount: 0, failedNotifications: 0, sentAutoReplies: 0 });
  const [access, setAccess] = useState<EnquiryAccess>({
    canView: true,
    assignedOnly: currentUser.role === 'EMPLOYEE',
    canManage: currentUser.role === 'ADMIN',
    canAssign: currentUser.role === 'ADMIN',
    canRetryEmail: currentUser.role === 'ADMIN',
    canExport: currentUser.role === 'ADMIN',
  });
  const [staff, setStaff] = useState<Array<{ id: string; name: string; email: string; role: Role }>>([]);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [notifFilter, setNotifFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [assigneeFilter, setAssigneeFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function copyMobile(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch {
      setNotice(`Mobile number: ${value}`);
    }
  }

  // Detail modal
  const [selected, setSelected] = useState<{ enquiry: EnquiryRow; deliveryLogs: EmailDeliveryLogRow[] } | null>(null);
  const [modalStatus, setModalStatus] = useState<EnquiryRow['status']>('NEW');
  const [modalNotes, setModalNotes] = useState('');
  const [modalAssignee, setModalAssignee] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await cms.enquiries({
        status: statusFilter,
        notificationStatus: notifFilter,
        source: sourceFilter,
        assignedToId: assigneeFilter,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        q: search.trim() || undefined,
        page,
        pageSize,
      });
      setEnquiries(res.enquiries);
      setTotal(res.total);
      setPage(res.page);
      setTotalPages(res.totalPages);
      setSummary(res.summary);
      setAccess(res.access);
      setStaff(res.assignableStaff ?? []);
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to load enquiries.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, notifFilter, sourceFilter, assigneeFilter, dateFrom, dateTo, search, page, pageSize]);

  useEffect(() => {
    let active = true;
    cms
      .enquiries({
        status: statusFilter,
        notificationStatus: notifFilter,
        source: sourceFilter,
        assignedToId: assigneeFilter,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        q: search.trim() || undefined,
        page,
        pageSize,
      })
      .then((res) => {
        if (!active) return;
        setEnquiries(res.enquiries);
        setTotal(res.total);
        setPage(res.page);
        setTotalPages(res.totalPages);
        setSummary(res.summary);
        setAccess(res.access);
        setStaff(res.assignableStaff ?? []);
      })
      .catch((err) => {
        if (active) setError(err instanceof CmsError ? err.message : 'Unable to load enquiries.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [statusFilter, notifFilter, sourceFilter, assigneeFilter, dateFrom, dateTo, search, page, pageSize]);

  useEffect(() => {
    if (!selected) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [selected]);

  async function openDetail(row: EnquiryRow) {
    setError('');
    setNotice('');
    try {
      const detail = await cms.enquiryDetail(row.id);
      setSelected(detail);
      setModalStatus(detail.enquiry.status);
      setModalNotes(detail.enquiry.notes ?? '');
      setModalAssignee(detail.enquiry.assignedToId ?? '');
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to load enquiry details.');
    }
  }

  async function saveModalChanges() {
    if (!selected) return;
    setBusyId(selected.enquiry.id);
    setError('');
    setNotice('');
    try {
      await cms.updateEnquiry(selected.enquiry.id, {
        status: modalStatus,
        notes: modalNotes,
        ...(access.canAssign ? { assignedToId: modalAssignee || null } : {}),
      });
      setNotice(`Enquiry ${selected.enquiry.referenceCode} updated cleanly.`);
      const refreshed = await cms.enquiryDetail(selected.enquiry.id);
      setSelected(refreshed);
      await load();
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Could not update enquiry.');
    } finally {
      setBusyId(null);
    }
  }

  async function retryNotification(enquiryId: string, target: 'ADMIN' | 'CUSTOMER' | 'BOTH' = 'ADMIN') {
    setBusyId(enquiryId);
    setError('');
    setNotice('');
    try {
      const res = await cms.retryEnquiryEmail(enquiryId, target);
      if (res.ok) {
        setNotice(res.message);
      } else {
        setError(res.message);
      }
      await load();
      if (selected && selected.enquiry.id === enquiryId) {
        const refreshed = await cms.enquiryDetail(enquiryId);
        setSelected(refreshed);
      }
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Retry failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleExportCsv() {
    setError('');
    try {
      const res = await cms.exportEnquiries({
        status: statusFilter,
        notificationStatus: notifFilter,
        source: sourceFilter,
        assignedToId: assigneeFilter,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        q: search.trim() || undefined,
      });
      const header = [
        'Reference',
        'Source',
        'Visitor Name',
        'Email',
        'Email Verified',
        'Country Code',
        'Mobile Number',
        'Formatted Phone',
        'Company',
        'Service',
        'Message',
        'Status',
        'Admin Email Status',
        'Auto-Reply Status',
        'Assigned To',
        'Notes',
        'Created At',
      ];
      const rows = (res.enquiries ?? []).map((r) => [
        String(r.referenceCode ?? ''),
        String(r.source ?? ''),
        String(r.fullName ?? ''),
        String(r.email ?? ''),
        r.emailVerified ? 'Verified' : 'Not Verified',
        String(r.countryCode ?? ''),
        String(r.mobileNumber ?? ''),
        String(r.phone ?? ''),
        String(r.company ?? ''),
        String(r.service ?? ''),
        String(r.message ?? ''),
        String(r.status ?? ''),
        String(r.notificationStatus ?? ''),
        String(r.customerAutoReplyStatus ?? ''),
        String(r.assignedToName ?? 'Unassigned'),
        String(r.notes ?? ''),
        String(r.createdAt ?? ''),
      ]);
      downloadCsv(`aspirea-enquiries-${systemTimestampForFilename()}.csv`, [header, ...rows]);
      setNotice(`Exported ${rows.length} enquiry record(s) to CSV.`);
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Export failed.');
    }
  }

  const startItem = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(total, page * pageSize);

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {error && <div className="cms-error" role="alert">{error}</div>}
      {notice && <div className="cms-notice" role="status">{notice}</div>}

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
        <div className="cms-card" style={{ padding: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
            {access.assignedOnly ? 'My Assigned Enquiries' : 'Total Enquiries'}
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--navy)' }}>{summary.total}</div>
        </div>
        <div className="cms-card" style={{ padding: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>New</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#1d4ed8' }}>{summary.newCount}</div>
        </div>
        <div className="cms-card" style={{ padding: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>In Progress</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#b45309' }}>{summary.inProgressCount}</div>
        </div>
        {!access.assignedOnly && (
          <>
            <div className="cms-card" style={{ padding: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Failed Notifications</div>
              <div style={{ fontSize: 26, fontWeight: 800, color: summary.failedNotifications > 0 ? '#b91c1c' : '#166534' }}>
                {summary.failedNotifications}
              </div>
            </div>
            <div className="cms-card" style={{ padding: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Customer Auto-Replies</div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#166534' }}>{summary.sentAutoReplies}</div>
            </div>
          </>
        )}
      </div>

      <div className="cms-card" style={{ display: 'grid', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', letterSpacing: '.04em', textTransform: 'uppercase', marginBottom: 4 }}>
              CMS Dashboard &rsaquo; Enquiry Management &rsaquo; {access.assignedOnly ? 'Assigned Enquiries' : 'All Enquiries'}
            </div>
            <h2 style={{ margin: 0 }}>{access.assignedOnly ? 'My Assigned Enquiries' : 'Website Enquiries Management'}</h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: '#414b60' }}>
              {access.assignedOnly
                ? 'View visitor contact details, verified email status, and update enquiries specifically assigned to your account.'
                : 'Track enquiries, verified emails, and visitor mobile numbers from Contact Us, Let’s Talk, Interior Cost Calculator, and Careers.'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="cms-button cms-button-outline" onClick={() => void load()}>
              Refresh
            </button>
            {access.canExport && (
              <button type="button" className="cms-button" onClick={() => void handleExportCsv()}>
                Export Enquiries CSV
              </button>
            )}
          </div>
        </div>

        {/* Filter Bar */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <input
            type="search"
            aria-label="Search enquiries"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search reference, visitor, email, phone, service..."
            style={{ minHeight: 36, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12, flex: '1 1 200px', minWidth: 0 }}
          />
          <select
            aria-label="Filter enquiry status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            style={{ minHeight: 36, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
          >
            <option value="ALL">All Statuses</option>
            <option value="NEW">NEW</option>
            <option value="IN_PROGRESS">IN_PROGRESS</option>
            <option value="CONTACTED">CONTACTED</option>
            <option value="RESOLVED">RESOLVED</option>
            <option value="CLOSED">CLOSED</option>
          </select>
          {!access.assignedOnly && (
            <select
              aria-label="Filter email notification status"
              value={notifFilter}
              onChange={(e) => {
                setNotifFilter(e.target.value);
                setPage(1);
              }}
              style={{ minHeight: 36, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
            >
              <option value="ALL">All Email Statuses</option>
              <option value="SENT">Email Sent</option>
              <option value="FAILED">Email Failed</option>
              <option value="SKIPPED">Email Skipped</option>
              <option value="PENDING">Email Pending</option>
            </select>
          )}
          <select
            aria-label="Filter enquiry source"
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value);
              setPage(1);
            }}
            style={{ minHeight: 36, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
          >
            <option value="ALL">All Sources</option>
            <option value="CONTACT_US">Contact Us</option>
            <option value="CONSULTATION_MODAL">Let&apos;s Talk Modal</option>
            <option value="COST_CALCULATOR">Interior Calculator</option>
            <option value="CAREERS">Careers</option>
          </select>
          {access.canAssign && (
            <select
              aria-label="Filter assigned employee"
              value={assigneeFilter}
              onChange={(e) => {
                setAssigneeFilter(e.target.value);
                setPage(1);
              }}
              style={{ minHeight: 36, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
            >
              <option value="ALL">All Assignees</option>
              <option value="UNASSIGNED">Unassigned</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.role})</option>
              ))}
            </select>
          )}
          <input
            type="date"
            aria-label="Filter from date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            style={{ minHeight: 36, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
          />
          <input
            type="date"
            aria-label="Filter to date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            style={{ minHeight: 36, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
          />
          {(dateFrom || dateTo) && (
            <button
              type="button"
              className="cms-button cms-button-outline"
              style={{ minHeight: 36, padding: '0 10px', fontSize: 11 }}
              onClick={() => {
                setDateFrom('');
                setDateTo('');
                setPage(1);
              }}
            >
              Clear Dates
            </button>
          )}
        </div>

        {loading ? (
          <p className="cms-empty">Loading enquiries...</p>
        ) : enquiries.length === 0 ? (
          <p className="cms-empty">
            {access.assignedOnly
              ? 'No enquiries are currently assigned to you.'
              : 'No enquiries found matching the selected filters.'}
          </p>
        ) : (
          <div className="enquiry-card-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12, minWidth: 0 }}>
            {enquiries.map((row) => {
                  const sStyle = STATUS_BADGE[row.status] ?? { bg: '#f1f5f9', fg: '#334155' };
                  const nStyle = EMAIL_BADGE[row.notificationStatus] ?? { bg: '#f1f5f9', fg: '#334155' };
                  const aStyle = EMAIL_BADGE[row.customerAutoReplyStatus] ?? { bg: '#f1f5f9', fg: '#334155' };
                  const rawCountry = row.countryCode || '+91';
                  const rawMobile = row.mobileNumber || row.phone || '';
                  const fullTelDisplay = row.phone || (rawCountry && rawCountry !== 'INTL' && !rawMobile.startsWith('+') ? `${rawCountry} ${rawMobile}` : rawMobile);
                  const telHref = `tel:${fullTelDisplay.replace(/\s+/g, '')}`;
                  return (
                    <article key={row.id} style={{ padding: 14, borderRadius: 10, border: '1px solid #dbe4ef', background: '#fff', minWidth: 0, boxShadow: '0 4px 14px rgba(11,63,122,.04)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 11, color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Enquiry ID</div>
                          <strong style={{ color: 'var(--navy)', overflowWrap: 'anywhere' }}>{row.referenceCode}</strong>
                        </div>
                        <span style={{ padding: '3px 9px', borderRadius: 99, fontSize: 10, fontWeight: 800, background: sStyle.bg, color: sStyle.fg }}>
                          {row.status}
                        </span>
                      </div>
                      <div className="enquiry-card-details" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, minWidth: 0 }}>
                        <div>
                          <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Visitor Name</div>
                          <strong style={{ color: 'var(--navy)', overflowWrap: 'anywhere' }}>{row.fullName}</strong>
                          {row.company && <div style={{ fontSize: 11, color: '#64748b', overflowWrap: 'anywhere' }}>Company: {row.company}</div>}
                          <div style={{ fontSize: 11, color: '#64748b', overflowWrap: 'anywhere' }}>Source: {row.source}</div>
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Email &amp; Verification</div>
                          <div style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{row.email || '—'}</div>
                          <span style={{ display: 'inline-block', marginTop: 3, padding: '2px 7px', borderRadius: 99, fontSize: 10, fontWeight: 700, background: row.emailVerified ? '#dcfce7' : '#f1f5f9', color: row.emailVerified ? '#166534' : '#475569' }}>
                            {row.emailVerified ? 'Email Verified' : 'Not Verified'}
                          </span>
                        </div>
                        <div>
                          <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Country</div>
                          <strong>{rawCountry}</strong>
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Mobile Number</div>
                          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                            <a href={telHref} style={{ fontWeight: 700, color: 'var(--blue)', textDecoration: 'underline', overflowWrap: 'anywhere' }}>{rawMobile || '—'}</a>
                            {rawMobile && (
                              <button type="button" className="cms-button cms-button-outline" aria-label={`Copy mobile number for ${row.fullName}`} style={{ minHeight: 24, padding: '0 7px', fontSize: 10 }} onClick={() => void copyMobile(`row-${row.id}`, fullTelDisplay)}>
                                {copiedKey === `row-${row.id}` ? 'Copied!' : 'Copy'}
                              </button>
                            )}
                          </div>
                        </div>
                        <div style={{ gridColumn: '1 / -1', minWidth: 0 }}>
                          <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Enquiry Message</div>
                          <strong style={{ color: 'var(--navy)' }}>{row.service}</strong>
                          <p style={{ margin: '3px 0 0', color: '#475569', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{row.message || '—'}</p>
                        </div>
                        {!access.assignedOnly && (
                          <div style={{ gridColumn: '1 / -1' }}>
                            <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Email Delivery</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                              <span style={{ padding: '2px 8px', borderRadius: 99, fontSize: 10, fontWeight: 800, background: nStyle.bg, color: nStyle.fg }}>Admin: {row.notificationStatus}</span>
                              <span style={{ padding: '2px 8px', borderRadius: 99, fontSize: 10, fontWeight: 700, background: aStyle.bg, color: aStyle.fg }}>Reply: {row.customerAutoReplyStatus}</span>
                            </div>
                          </div>
                        )}
                        <div>
                          <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Assigned Employee</div>
                          <strong style={{ color: row.assignedToName ? 'var(--navy)' : '#64748b', overflowWrap: 'anywhere' }}>{row.assignedToName ?? 'Unassigned'}</strong>
                        </div>
                        <div>
                          <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Submitted</div>
                          <strong>{row.createdAt.slice(0, 16).replace('T', ' ')}</strong>
                        </div>
                        <div style={{ gridColumn: '1 / -1', minWidth: 0 }}>
                          <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Page URL</div>
                          <div style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{row.pageUrl || '—'}</div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12, paddingTop: 10, borderTop: '1px solid #e2e8f0' }}>
                          <button
                            type="button"
                            className="cms-button cms-button-outline"
                            style={{ minHeight: 28, padding: '0 10px', fontSize: 11 }}
                            onClick={() => void openDetail(row)}
                          >
                            View Details
                          </button>
                          {access.canRetryEmail && row.notificationStatus === 'FAILED' && (
                            <button
                              type="button"
                              className="cms-button"
                              style={{ minHeight: 28, padding: '0 10px', fontSize: 11 }}
                              disabled={busyId === row.id}
                              onClick={() => void retryNotification(row.id, 'ADMIN')}
                            >
                              {busyId === row.id ? 'Retrying...' : 'Retry Email'}
                            </button>
                          )}
                      </div>
                    </article>
                  );
            })}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingTop: 10, borderTop: '1px solid #e2e8f0', fontSize: 12 }}>
          <div style={{ color: '#475569' }}>
            Showing <strong>{startItem}–{endItem}</strong> of <strong>{total}</strong> enquiries · Page <strong>{page}</strong> of <strong>{totalPages}</strong>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span>Rows:</span>
              <select
                aria-label="Enquiries per page"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value) || 10);
                  setPage(1);
                }}
                style={{ minHeight: 32, padding: '4px 8px', border: '1px solid #cbd5e1', borderRadius: 6 }}
              >
                {[10, 25, 50, 100].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
            <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 32, padding: '0 10px' }} disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              Previous
            </button>
            <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 32, padding: '0 10px' }} disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Enquiry Details & Assignment Modal */}
      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="enquiry-detail-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setSelected(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 85,
            padding: 16,
          }}
          onClick={() => setSelected(null)}
        >
          <div
            className="cms-card"
            style={{
              maxWidth: 1180,
              width: 'calc(100vw - 32px)',
              maxHeight: '92vh',
              overflowY: 'auto',
              overflowX: 'hidden',
              display: 'grid',
              gap: 12,
              padding: 18,
              minWidth: 0,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <h3 id="enquiry-detail-title" style={{ margin: 0, color: 'var(--navy)' }}>
                  Enquiry {selected.enquiry.referenceCode} — {selected.enquiry.fullName}
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748b' }}>
                  Source: {selected.enquiry.source} · Service: {selected.enquiry.service} · Submitted {selected.enquiry.createdAt.slice(0, 19).replace('T', ' ')}Z
                </p>
              </div>
              <button
                type="button"
                className="cms-button cms-button-outline"
                style={{ minHeight: 30, padding: '0 12px', fontSize: 11 }}
                onClick={() => setSelected(null)}
              >
                Close
              </button>
            </div>

            <div
              className="enquiry-detail-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 8,
                padding: 10,
                borderRadius: 8,
                background: '#f8fafc',
                border: '1px solid #dbe4ef',
                fontSize: 12,
                minWidth: 0,
              }}
            >
              <div><strong>Enquiry ID:</strong> {selected.enquiry.referenceCode}</div>
              <div><strong>Record UUID:</strong> <span style={{ fontSize: 11, color: '#64748b' }}>{selected.enquiry.id}</span></div>
              <div><strong>Visitor Name:</strong> {selected.enquiry.fullName}</div>
              <div>
                <strong>Email:</strong> {selected.enquiry.email || 'Not provided'}{' '}
                <span
                  style={{
                    marginLeft: 6,
                    padding: '1px 7px',
                    borderRadius: 99,
                    fontSize: 10,
                    fontWeight: 700,
                    background: selected.enquiry.emailVerified ? '#dcfce7' : '#f1f5f9',
                    color: selected.enquiry.emailVerified ? '#166534' : '#475569',
                  }}
                >
                  {selected.enquiry.emailVerified ? '✓ Email Verified' : 'Not Verified'}
                </span>
              </div>
              <div><strong>Country Code:</strong> {selected.enquiry.countryCode || '+91'}</div>
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <strong>Mobile Number:</strong>
                {(() => {
                  const rawCountry = selected.enquiry.countryCode || '+91';
                  const rawMobile = selected.enquiry.mobileNumber || selected.enquiry.phone || '';
                  const fullDisplay =
                    selected.enquiry.phone ||
                    (rawCountry && rawCountry !== 'INTL' && !rawMobile.startsWith('+') ? `${rawCountry} ${rawMobile}` : rawMobile);
                  const telHref = `tel:${fullDisplay.replace(/\s+/g, '')}`;
                  return (
                    <>
                      <a href={telHref} style={{ fontWeight: 700, color: 'var(--blue)', textDecoration: 'underline' }}>
                        {rawMobile}
                      </a>
                      {rawMobile && (
                        <button
                          type="button"
                          className="cms-button cms-button-outline"
                          style={{ minHeight: 24, padding: '0 8px', fontSize: 10 }}
                          onClick={() => void copyMobile('modal-mobile', fullDisplay)}
                        >
                          {copiedKey === 'modal-mobile' ? 'Copied!' : 'Copy Number'}
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>
              <div><strong>Company:</strong> {selected.enquiry.company || '—'}</div>
              <div><strong>Assigned Employee:</strong> {selected.enquiry.assignedToName || 'Unassigned'}</div>
              <div><strong>Submission Date:</strong> {selected.enquiry.createdAt.slice(0, 19).replace('T', ' ')}Z</div>
              <div><strong>Page URL:</strong> {selected.enquiry.pageUrl || '—'}</div>
            </div>

            <div style={{ padding: 12, borderRadius: 8, border: '1px solid #e2e8f0', background: '#fff', fontSize: 13 }}>
              <strong style={{ display: 'block', marginBottom: 6, fontSize: 12, color: 'var(--navy)' }}>Visitor Message</strong>
              <p style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word', minWidth: 0 }}>{selected.enquiry.message}</p>
            </div>

            {(() => {
              let meta: Record<string, unknown> = {};
              try {
                meta = JSON.parse(selected.enquiry.metadataJson || '{}') as Record<string, unknown>;
              } catch {
                meta = {};
              }
              const storageKey = typeof meta.resumeStorageKey === 'string' ? meta.resumeStorageKey : '';
              const filename = typeof meta.resumeFilename === 'string' ? meta.resumeFilename : 'resume.pdf';
              const sizeBytes = typeof meta.resumeSizeBytes === 'number' ? meta.resumeSizeBytes : 0;
              if (!storageKey) return null;
              return (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: 12,
                    borderRadius: 8,
                    border: '1px solid #c7daf0',
                    background: '#f2f7fc',
                    fontSize: 12,
                  }}
                >
                  <div>
                    <strong style={{ color: 'var(--navy)' }}>Attached Résumé:</strong>{' '}
                    <span>{filename}</span>
                    {sizeBytes > 0 && (
                      <span style={{ color: '#64748b', marginLeft: 6 }}>
                        ({Math.max(1, Math.round(sizeBytes / 1024))} KB)
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="cms-button cms-button-outline"
                    style={{ minHeight: 30, padding: '0 12px', fontSize: 11 }}
                    disabled={busyId === 'download'}
                    onClick={async () => {
                      setBusyId('download');
                      setError('');
                      try {
                        await cms.downloadEnquiryAttachment(selected.enquiry.id, filename);
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Unable to download attachment.');
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  >
                    {busyId === 'download' ? 'Downloading...' : 'Download Résumé'}
                  </button>
                </div>
              );
            })()}

            <div
              className="enquiry-detail-grid"
              style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10, minWidth: 0 }}
            >
              <label className="cms-field" style={{ margin: 0 }}>
                Enquiry Status
                <select value={modalStatus} onChange={(e) => setModalStatus(e.target.value as EnquiryRow['status'])}>
                  <option value="NEW">NEW</option>
                  <option value="IN_PROGRESS">IN_PROGRESS</option>
                  <option value="CONTACTED">CONTACTED</option>
                  <option value="RESOLVED">RESOLVED</option>
                  <option value="CLOSED">CLOSED</option>
                </select>
              </label>

              {access.canAssign && (
                <label className="cms-field" style={{ margin: 0 }}>
                  Assign Enquiry to Employee
                  <select value={modalAssignee} onChange={(e) => setModalAssignee(e.target.value)}>
                    <option value="">Unassigned</option>
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.role})</option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <label className="cms-field" style={{ margin: 0 }}>
              Internal Notes
              <textarea
                rows={3}
                value={modalNotes}
                onChange={(e) => setModalNotes(e.target.value)}
                placeholder="Follow-up notes, call summary, quote status..."
              />
            </label>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {(access.canManage || access.canAssign || access.assignedOnly) && (
                <button
                  type="button"
                  className="cms-button"
                  disabled={busyId === selected.enquiry.id}
                  onClick={() => void saveModalChanges()}
                >
                  Save Enquiry Update
                </button>
              )}
              {access.canRetryEmail && (
                <>
                  <button
                    type="button"
                    className="cms-button cms-button-outline"
                    disabled={busyId === selected.enquiry.id}
                    onClick={() => void retryNotification(selected.enquiry.id, 'ADMIN')}
                  >
                    Retry Admin Notification
                  </button>
                  {selected.enquiry.email && (
                    <button
                      type="button"
                      className="cms-button cms-button-outline"
                      disabled={busyId === selected.enquiry.id}
                      onClick={() => void retryNotification(selected.enquiry.id, 'CUSTOMER')}
                    >
                      Send / Retry Customer Reply
                    </button>
                  )}
                </>
              )}
            </div>

            {!access.assignedOnly && (
              <div style={{ paddingTop: 10, borderTop: '1px solid #e2e8f0' }}>
                <strong style={{ display: 'block', marginBottom: 8, fontSize: 12, color: 'var(--navy)' }}>
                  Email Delivery History ({selected.deliveryLogs.length})
                </strong>
                {selected.deliveryLogs.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>No delivery attempts recorded yet.</p>
                ) : (
                  <div style={{ display: 'grid', gap: 6, fontSize: 12 }}>
                    {selected.deliveryLogs.map((log) => (
                      <div key={log.id} style={{ padding: 8, borderRadius: 6, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                          <strong>{log.kind} · {log.status}</strong>
                          <span style={{ color: '#64748b' }}>{log.createdAt.slice(0, 19).replace('T', ' ')}Z</span>
                        </div>
                        <div style={{ color: '#475569', marginTop: 2 }}>
                          To: {log.recipientEmails} · Reply-To: {log.replyToEmail || '—'}
                        </div>
                        {(log.errorMessage || log.smtpResponse) && (
                          <div style={{ color: log.status === 'FAILED' ? '#991b1b' : '#166534', marginTop: 2 }}>
                            {log.errorMessage || log.smtpResponse}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
