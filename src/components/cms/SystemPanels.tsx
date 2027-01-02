'use client';

import { useCallback, useEffect, useState } from 'react';
import { cms, CmsError, setCachedSessionPolicy } from '@/lib/cms-client';
import type { AuditRow, CmsUser, NavigationRow, SystemSettings } from '@/lib/cms-client';
import { EmailSettingsPanel } from '@/components/cms/EmailSettingsPanel';

export function WebsiteSettingsPanel({
  mode = 'SETTINGS',
  initialSettingsTab = 'GENERAL',
  onPolicyUpdated,
}: {
  mode?: 'SETTINGS' | 'STATUS' | 'NAVIGATION';
  initialSettingsTab?: 'GENERAL' | 'EMAIL';
  onPolicyUpdated?: (policy: { sessionIdleTimeoutMinutes: number; passwordExpiryDays: number }) => void;
}) {
  const [settingsTab, setSettingsTab] = useState<'GENERAL' | 'EMAIL'>(initialSettingsTab);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const [approvalRequired, setApprovalRequired] = useState(true);
  const [blogFeedUrl, setBlogFeedUrl] = useState('');
  const [defaultDisableDays, setDefaultDisableDays] = useState(5);
  const [sessionIdleTimeoutMinutes, setSessionIdleTimeoutMinutes] = useState(10);
  const [passwordExpiryDays, setPasswordExpiryDays] = useState(90);
  const [navItems, setNavItems] = useState<NavigationRow[]>([]);
  const [cleanupResult, setCleanupResult] = useState<Record<string, number> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [sRes, nRes] = await Promise.all([cms.settings(), cms.navigation()]);
      const s = sRes.settings;
      setSettings(s);
      setMaintenanceMode(Boolean(s.maintenanceMode));
      setMaintenanceMessage(s.maintenanceMessage);
      setApprovalRequired(Boolean(s.approvalRequired));
      setBlogFeedUrl(s.blogFeedUrl ?? '');
      setDefaultDisableDays(s.defaultDisableDays ?? 5);
      setSessionIdleTimeoutMinutes(s.sessionIdleTimeoutMinutes ?? 10);
      setPasswordExpiryDays(s.passwordExpiryDays ?? 90);
      setNavItems(nRes.items);
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to load settings.');
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([cms.settings(), cms.navigation()])
      .then(([sRes, nRes]) => {
        if (!active) return;
        const s = sRes.settings;
        setSettings(s);
        setMaintenanceMode(Boolean(s.maintenanceMode));
        setMaintenanceMessage(s.maintenanceMessage);
        setApprovalRequired(Boolean(s.approvalRequired));
        setBlogFeedUrl(s.blogFeedUrl ?? '');
        setDefaultDisableDays(s.defaultDisableDays ?? 5);
        setSessionIdleTimeoutMinutes(s.sessionIdleTimeoutMinutes ?? 10);
        setPasswordExpiryDays(s.passwordExpiryDays ?? 90);
        setNavItems(nRes.items);
      })
      .catch((err) => {
        if (active) setError(err instanceof CmsError ? err.message : 'Unable to load settings.');
      });
    return () => {
      active = false;
    };
  }, []);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await cms.updateSettings({
        maintenanceMode,
        maintenanceMessage,
        approvalRequired,
        blogFeedUrl,
        defaultDisableDays,
        sessionIdleTimeoutMinutes,
        passwordExpiryDays,
      });
      setCachedSessionPolicy({ sessionIdleTimeoutMinutes, passwordExpiryDays });
      onPolicyUpdated?.({ sessionIdleTimeoutMinutes, passwordExpiryDays });
      setNotice('System settings saved to Cloudflare D1.');
      await load();
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Failed to save settings.');
    } finally {
      setBusy(false);
    }
  }

  async function runCleanupNow() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await cms.runCleanup();
      setCleanupResult(res.summary);
      setNotice('Idempotent authentication cleanup and scheduled blog publisher ran cleanly.');
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Cleanup failed.');
    } finally {
      setBusy(false);
    }
  }

  async function saveNav() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await cms.saveNavigation(navItems);
      setNotice('Navigation menu saved.');
      await load();
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Failed to save navigation.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {error && <div className="cms-error">{error}</div>}
      {notice && <div className="cms-notice">{notice}</div>}

      {mode === 'SETTINGS' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className={settingsTab === 'GENERAL' ? 'cms-button' : 'cms-button cms-button-outline'}
            style={{ minHeight: 36, padding: '0 14px', fontSize: 12 }}
            onClick={() => setSettingsTab('GENERAL')}
          >
            System &amp; Maintenance
          </button>
          <button
            type="button"
            className={settingsTab === 'EMAIL' ? 'cms-button' : 'cms-button cms-button-outline'}
            style={{ minHeight: 36, padding: '0 14px', fontSize: 12 }}
            onClick={() => setSettingsTab('EMAIL')}
          >
            Email Configuration
          </button>
        </div>
      )}

      {mode === 'SETTINGS' && settingsTab === 'EMAIL' && <EmailSettingsPanel initialSubTab="CONFIG" />}

      {(mode === 'STATUS' || (mode === 'SETTINGS' && settingsTab === 'GENERAL')) && (
        <form onSubmit={saveSettings} className="cms-card">
          <h2>{mode === 'STATUS' ? 'Website Live Status & Maintenance Control' : 'Enterprise System Settings'}</h2>
          <p style={{ margin: '4px 0 16px', color: '#414b60', fontSize: 13 }}>
            Control public maintenance mode, default approval workflow enforcement, and the 5-day disabled-account session cleanup window.
          </p>

          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700, color: 'var(--navy)', marginBottom: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={maintenanceMode} disabled={busy || !settings} onChange={(e) => setMaintenanceMode(e.target.checked)} />
            Enable Public Maintenance Mode (Non-CMS visitors see maintenance screen; Main Admin remains active)
          </label>

          <label className="cms-field">
            Maintenance Banner Message
            <input value={maintenanceMessage} disabled={busy || !settings} onChange={(e) => setMaintenanceMessage(e.target.value)} />
          </label>

          {mode === 'SETTINGS' && (
            <>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700, color: 'var(--navy)', marginBottom: 14, cursor: 'pointer' }}>
                <input type="checkbox" checked={approvalRequired} disabled={busy || !settings} onChange={(e) => setApprovalRequired(e.target.checked)} />
                Require Admin Approval Before Publishing Employee Changes (Default: Enabled)
              </label>

              <div className="cms-settings-row" style={{ display: 'grid', gridTemplateColumns: '1fr 220px', gap: 12 }}>
                <label className="cms-field">
                  External Blog RSS Feed URL (Optional)
                  <input value={blogFeedUrl} disabled={busy || !settings} onChange={(e) => setBlogFeedUrl(e.target.value)} placeholder="https://..." />
                </label>
                <label className="cms-field">
                  Default Disable Days (Cleanup Window)
                  <input
                    type="number"
                    min={1}
                    max={365}
                    disabled={busy || !settings}
                    value={defaultDisableDays}
                    onChange={(e) => setDefaultDisableDays(Math.max(1, Number(e.target.value) || 5))}
                  />
                </label>
              </div>

              <div className="cms-settings-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <label className="cms-field">
                  Session Idle Auto Sign-Out (Minutes)
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    disabled={busy || !settings}
                    value={sessionIdleTimeoutMinutes}
                    onChange={(e) => setSessionIdleTimeoutMinutes(Math.max(1, Math.min(1440, Number(e.target.value) || 10)))}
                  />
                </label>
                <label className="cms-field">
                  Password Auto-Expiry (Days — 90 days = 3 months)
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    disabled={busy || !settings}
                    value={passwordExpiryDays}
                    onChange={(e) => setPasswordExpiryDays(Math.max(1, Math.min(3650, Number(e.target.value) || 90)))}
                  />
                </label>
              </div>
            </>
          )}

          <div className="cms-actions">
            <button type="submit" className="cms-button" disabled={busy || !settings}>
              {busy ? 'Saving...' : 'Save Settings'}
            </button>
            {mode === 'SETTINGS' && (
              <button type="button" className="cms-button cms-button-outline" disabled={busy} onClick={runCleanupNow}>
                Run 5-Day Auth Cleanup &amp; Scheduled Blogs
              </button>
            )}
          </div>

          {cleanupResult && (
            <div style={{ marginTop: 12, padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #dbe4ef', fontSize: 12 }}>
              <strong>Last Cleanup Summary:</strong> {JSON.stringify(cleanupResult)}
            </div>
          )}
        </form>
      )}

      {(mode === 'NAVIGATION' || (mode === 'SETTINGS' && settingsTab === 'GENERAL')) && (
        <div className="cms-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div>
              <h2>Navigation Menu Management</h2>
              <p style={{ margin: '4px 0 0', color: '#414b60', fontSize: 13 }}>
                Manage custom top-level navigation links synced to the public header.
              </p>
            </div>
            <button
              type="button"
              className="cms-button cms-button-outline"
              onClick={() =>
                setNavItems((prev) => [
                  ...prev,
                  { label: 'New Link', href: '/projects', sortOrder: prev.length, visible: true },
                ])
              }
            >
              + Add Link
            </button>
          </div>

          <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
            {navItems.map((item, idx) => (
              <div key={item.id ?? idx} className="cms-nav-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 80px auto auto', gap: 8, alignItems: 'center' }}>
                <input
                  value={item.label}
                  aria-label="Navigation link label"
                  onChange={(e) => setNavItems((prev) => prev.map((r, i) => (i === idx ? { ...r, label: e.target.value } : r)))}
                  placeholder="Label"
                  style={{ minHeight: 36, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6 }}
                />
                <input
                  value={item.href}
                  aria-label="Navigation link path"
                  onChange={(e) => setNavItems((prev) => prev.map((r, i) => (i === idx ? { ...r, href: e.target.value } : r)))}
                  placeholder="/path"
                  style={{ minHeight: 36, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6 }}
                />
                <input
                  type="number"
                  aria-label="Navigation sort order"
                  value={item.sortOrder}
                  onChange={(e) => setNavItems((prev) => prev.map((r, i) => (i === idx ? { ...r, sortOrder: Number(e.target.value) || 0 } : r)))}
                  style={{ minHeight: 36, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 6 }}
                />
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(item.visible)}
                    onChange={(e) => setNavItems((prev) => prev.map((r, i) => (i === idx ? { ...r, visible: e.target.checked } : r)))}
                  />
                  Visible
                </label>
                <button
                  type="button"
                  className="cms-button cms-button-outline"
                  style={{ minHeight: 32, padding: '0 10px', fontSize: 10, color: '#991b1b', borderColor: '#fca5a5' }}
                  onClick={() => setNavItems((prev) => prev.filter((_, i) => i !== idx))}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          <button type="button" className="cms-button" disabled={busy} onClick={saveNav}>
            Save Navigation
          </button>
        </div>
      )}
    </div>
  );
}

function LogPaginationBar({
  noun,
  total,
  page,
  pageSize,
  totalPages,
  selectLabel,
  disabled = false,
  onPageChange,
  onPageSizeChange,
}: {
  noun: string;
  total: number;
  page: number;
  pageSize: 10 | 25 | 50 | 100;
  totalPages: number;
  selectLabel: string;
  disabled?: boolean;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: 10 | 25 | 50 | 100) => void;
}) {
  const startIdx = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIdx = Math.min(total, page * pageSize);

  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 14, paddingTop: 12, borderTop: '1px solid #eef2f6', fontSize: 12 }}>
      <div style={{ color: '#475569' }}>
        Showing <strong>{startIdx}-{endIdx}</strong> of <strong>{total}</strong> {noun} · Page <strong>{page}</strong> of <strong>{totalPages}</strong>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#475569' }}>
          Rows per page:
          <select
            aria-label={selectLabel}
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value) as 10 | 25 | 50 | 100)}
            style={{ minHeight: 30, padding: '2px 8px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12 }}
          >
            <option value={10}>10</option>
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
        </label>
        <button
          type="button"
          className="cms-button cms-button-outline"
          style={{ minHeight: 30, padding: '0 10px', fontSize: 11 }}
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
        >
          Previous
        </button>
        <button
          type="button"
          className="cms-button cms-button-outline"
          style={{ minHeight: 30, padding: '0 10px', fontSize: 11 }}
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
        >
          Next
        </button>
      </div>
    </div>
  );
}

export function ActivityLogsPanel({ currentUser }: { currentUser: CmsUser }) {
  const isPersonal = currentUser.role === 'EMPLOYEE';
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNum, setPageNum] = useState(1);
  const [pageSize, setPageSize] = useState<10 | 25 | 50 | 100>(10);
  const [totalPages, setTotalPages] = useState(1);
  const [entitySummary, setEntitySummary] = useState<Array<{ entityType: string; count: number }>>([]);
  const [entityFilter, setEntityFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (isPersonal) {
          const res = await cms.myActivity({
            q: search.trim() || undefined,
            page: pageNum,
            pageSize,
          });
          if (!active) return;
          setLogs(
            res.items.map((it) => ({
              id: it.id,
              actorId: it.userId,
              actorName: it.actorName,
              actorRole: currentUser.role,
              action: it.actionType,
              entityType: `${it.pageTitle}${it.sectionKey ? ` · ${it.sectionKey}` : ''}`,
              entityId: it.sectionId ?? it.pageId,
              details: JSON.stringify({
                field: it.fieldName,
                previousValue: it.oldValue,
                newValue: it.newValue,
                status: it.status,
              }),
              createdAt: it.createdAt,
            })),
          );
          setTotal(res.total);
          setTotalPages(res.totalPages);
          setEntitySummary([]);
        } else {
          const res = await cms.audit({
            entityType: entityFilter !== 'ALL' ? entityFilter : undefined,
            q: search.trim() || undefined,
            page: pageNum,
            pageSize,
          });
          if (!active) return;
          setLogs(res.logs);
          setTotal(res.total);
          setTotalPages(res.totalPages);
          setEntitySummary(res.entitySummary ?? []);
        }
        if (active) setError('');
      } catch (err) {
        if (active) setError(err instanceof CmsError ? err.message : 'Unable to load activity logs.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [isPersonal, currentUser.role, entityFilter, search, pageNum, pageSize]);

  const totalAllEntities = entitySummary.reduce((acc, row) => acc + Number(row.count || 0), 0);

  return (
    <div className="cms-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <h2>{isPersonal ? 'My Activity History' : currentUser.role === 'SUB_ADMIN' ? 'Delegated Team Activity Logs' : 'Enterprise Audit Logs'}</h2>
          <p style={{ margin: '4px 0 0', color: '#414b60', fontSize: 13 }}>
            Immutable server-paginated audit trail of content edits, approvals, blog publishing, permission updates, and login events.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="cms-tag">Total: {totalAllEntities || total} logs</span>
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPageNum(1);
            }}
            placeholder="Filter by action, user, entity..."
            style={{ minHeight: 34, padding: '6px 12px', border: '1px solid #cbd5e1', borderRadius: 6, minWidth: 220, fontSize: 12 }}
          />
        </div>
      </div>

      {!isPersonal && entitySummary.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
          <button
            type="button"
            className={entityFilter === 'ALL' ? 'cms-button' : 'cms-button cms-button-outline'}
            style={{ minHeight: 28, padding: '0 10px', fontSize: 11 }}
            onClick={() => {
              setEntityFilter('ALL');
              setPageNum(1);
            }}
          >
            All ({totalAllEntities})
          </button>
          {entitySummary.map((es) => (
            <button
              key={es.entityType}
              type="button"
              className={entityFilter === es.entityType ? 'cms-button' : 'cms-button cms-button-outline'}
              style={{ minHeight: 28, padding: '0 10px', fontSize: 11 }}
              onClick={() => {
                setEntityFilter(es.entityType);
                setPageNum(1);
              }}
            >
              {es.entityType} ({es.count})
            </button>
          ))}
        </div>
      )}

      {error && <div className="cms-error">{error}</div>}
      {loading ? (
        <p className="cms-empty">Loading logs...</p>
      ) : (
        <>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid #dbe4ef', color: '#475569', fontSize: 11, textTransform: 'uppercase' }}>
                  <th style={{ padding: '8px' }}>Time</th>
                  <th style={{ padding: '8px' }}>Actor</th>
                  <th style={{ padding: '8px' }}>Action</th>
                  <th style={{ padding: '8px' }}>Target</th>
                  <th style={{ padding: '8px' }}>Details</th>
                </tr>
              </thead>
              <tbody>
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 14, color: '#64748b' }}>No audit entries recorded.</td>
                  </tr>
                ) : (
                  logs.map((l) => (
                    <tr key={l.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '8px', whiteSpace: 'nowrap', color: '#64748b' }}>{new Date(l.createdAt).toLocaleString()}</td>
                      <td style={{ padding: '8px', fontWeight: 600, color: 'var(--navy)' }}>
                        {l.actorName ?? l.actorId ?? 'System'}
                        {l.actorRole ? ` (${l.actorRole})` : ''}
                      </td>
                      <td style={{ padding: '8px' }}><span className="cms-tag">{l.action}</span></td>
                      <td style={{ padding: '8px' }}>{l.entityType}{l.entityId ? ` · ${l.entityId.slice(0, 12)}` : ''}</td>
                      <td style={{ padding: '8px', color: '#475569', maxWidth: 320, wordBreak: 'break-word' }}>{l.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <LogPaginationBar
            noun="logs"
            total={total}
            page={pageNum}
            pageSize={pageSize}
            totalPages={totalPages}
            selectLabel="Audit logs per page"
            disabled={loading}
            onPageChange={setPageNum}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setPageNum(1);
            }}
          />
        </>
      )}
    </div>
  );
}

export function ProfilePanel({ currentUser, onUpdated }: { currentUser: CmsUser; onUpdated: () => Promise<void> | void }) {
  const [name, setName] = useState(currentUser.name);
  const [phone, setPhone] = useState(currentUser.phone ?? '');
  const [department, setDepartment] = useState(currentUser.department ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await cms.updateProfile({
        name: name.trim(),
        phone: phone.trim(),
        department: department.trim(),
        currentPassword: currentPassword || undefined,
        newPassword: newPassword || undefined,
      });
      setCurrentPassword('');
      setNewPassword('');
      setNotice('Profile updated successfully.');
      await onUpdated();
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to update profile.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="cms-card" style={{ maxWidth: 560 }}>
      <h2>Profile Settings</h2>
      <p style={{ margin: '4px 0 16px', color: '#414b60', fontSize: 13 }}>
        Signed in as <strong>{currentUser.email}</strong> ({currentUser.role}).
      </p>

      {error && <div className="cms-error">{error}</div>}
      {notice && <div className="cms-notice">{notice}</div>}

      <label className="cms-field">
        Full Name
        <input value={name} onChange={(e) => setName(e.target.value)} required />
      </label>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label className="cms-field">
          Phone Number
          <input value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label className="cms-field">
          Department
          <input value={department} onChange={(e) => setDepartment(e.target.value)} />
        </label>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label className="cms-field">
          Current Password (to change)
          <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
        </label>
        <label className="cms-field">
          New Password
          <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="8+ mixed chars" />
        </label>
      </div>
      <div className="cms-actions">
        <button type="submit" className="cms-button" disabled={busy}>
          {busy ? 'Saving...' : 'Update Profile'}
        </button>
      </div>
    </form>
  );
}
