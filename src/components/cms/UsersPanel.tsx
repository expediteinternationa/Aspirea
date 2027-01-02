'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { cms, CmsError } from '@/lib/cms-client';
import type { CmsUser, DisableHistoryRow, ManagedUser, Role } from '@/lib/cms-client';

type UserFilter =
  | 'ALL'
  | 'PENDING_APPROVAL'
  | 'ACTIVE'
  | 'DISABLED'
  | 'SUSPENDED'
  | 'DEACTIVATED'
  | 'ADMIN'
  | 'SUB_ADMIN'
  | 'EMPLOYEE'
  | 'HISTORY';

type Props = {
  currentUser: CmsUser;
  initialFilter?: UserFilter;
  onChanged?: () => Promise<void> | void;
};

const STATUS_STYLE: Record<string, { bg: string; color: string }> = {
  ACTIVE: { bg: '#e8f7ee', color: '#146c3b' },
  PENDING_APPROVAL: { bg: '#fef3c7', color: '#92400e' },
  DISABLED: { bg: '#fdeeee', color: '#991b1b' },
  SUSPENDED: { bg: '#fff7ed', color: '#9a3412' },
  DEACTIVATED: { bg: '#f1f5f9', color: '#475569' },
  REJECTED: { bg: '#f1f5f9', color: '#475569' },
};

const ROLE_DISPLAY: Record<Role, string> = {
  ADMIN: 'Admin',
  SUB_ADMIN: 'Sub-Admin',
  EMPLOYEE: 'Employee',
};

export function UsersPanel({ currentUser, initialFilter = 'ALL', onChanged }: Props) {
  const isAdmin = currentUser.role === 'ADMIN';
  const isGenericActor = Boolean(currentUser.isGenericAdmin);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [history, setHistory] = useState<DisableHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<UserFilter>(initialFilter);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create user state (Main Admin only)
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'EMPLOYEE' | 'SUB_ADMIN'>('EMPLOYEE');
  const [newPhone, setNewPhone] = useState('');
  const [newDept, setNewDept] = useState('');

  // Lifecycle / Disable modal state
  const [disableTarget, setDisableTarget] = useState<ManagedUser | null>(null);
  const [disableStatus, setDisableStatus] = useState<'DISABLED' | 'SUSPENDED' | 'DEACTIVATED'>('DISABLED');
  const [disableReason, setDisableReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await cms.users();
      setUsers(res.users);
      setHistory(res.disableHistory);
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    cms
      .users()
      .then((res) => {
        if (!active) return;
        setUsers(res.users);
        setHistory(res.disableHistory);
      })
      .catch((err) => {
        if (active) setError(err instanceof CmsError ? err.message : 'Unable to load users.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const userNameById = useMemo(() => new Map(users.map((u) => [u.id, u.name])), [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (filter === 'PENDING_APPROVAL' && u.accountStatus !== 'PENDING_APPROVAL') return false;
      if (filter === 'ACTIVE' && u.accountStatus !== 'ACTIVE') return false;
      if (filter === 'DISABLED' && u.accountStatus !== 'DISABLED') return false;
      if (filter === 'SUSPENDED' && u.accountStatus !== 'SUSPENDED') return false;
      if (filter === 'DEACTIVATED' && u.accountStatus !== 'DEACTIVATED') return false;
      if (filter === 'ADMIN' && u.role !== 'ADMIN') return false;
      if (filter === 'SUB_ADMIN' && u.role !== 'SUB_ADMIN') return false;
      if (filter === 'EMPLOYEE' && u.role !== 'EMPLOYEE') return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        (u.username ?? '').toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.department ?? '').toLowerCase().includes(q)
      );
    });
  }, [users, filter, search]);

  async function runAction(id: string, fn: () => Promise<unknown>, successMsg: string) {
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      await fn();
      setNotice(successMsg);
      await load();
      if (onChanged) await onChanged();
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Operation failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function submitCreateUser(e: React.FormEvent) {
    e.preventDefault();
    await runAction(
      'create',
      async () => {
        await cms.createUser({
          name: newName,
          username: newUsername.trim() || undefined,
          email: newEmail,
          password: newPassword,
          role: newRole,
          phone: newPhone || undefined,
          department: newDept || undefined,
        });
        setNewName('');
        setNewUsername('');
        setNewEmail('');
        setNewPassword('');
        setNewPhone('');
        setNewDept('');
        setShowCreate(false);
      },
      'User account created and activated.',
    );
  }

  async function confirmDisable() {
    if (!disableTarget) return;
    const target = disableTarget;
    await runAction(
      target.id,
      () =>
      disableStatus === 'DISABLED'
        ? cms.disableUser(target.id, disableReason.trim() || undefined)
        : cms.setUserStatus(target.id, disableStatus, disableReason.trim() || undefined),
      disableStatus === 'DISABLED'
        ? `${target.name}'s login has been disabled and active sessions revoked.`
        : `${target.name}'s account status updated to ${disableStatus} and active sessions revoked.`,
    );
    setDisableTarget(null);
    setDisableStatus('DISABLED');
    setDisableReason('');
  }

  const tabs: { key: UserFilter; label: string }[] = isAdmin
    ? [
        { key: 'ALL', label: `All (${users.length})` },
        { key: 'PENDING_APPROVAL', label: `Pending (${users.filter((u) => u.accountStatus === 'PENDING_APPROVAL').length})` },
        { key: 'ACTIVE', label: 'Active' },
        { key: 'DISABLED', label: `Disabled (${users.filter((u) => u.accountStatus === 'DISABLED').length})` },
        { key: 'SUSPENDED', label: 'Suspended' },
        { key: 'DEACTIVATED', label: 'Deactivated' },
        { key: 'ADMIN', label: 'Admins' },
        { key: 'SUB_ADMIN', label: 'Sub-Admins' },
        { key: 'EMPLOYEE', label: 'Employees' },
        { key: 'HISTORY', label: 'Disable History' },
      ]
    : [
        { key: 'ALL', label: `Employees (${users.length})` },
        { key: 'PENDING_APPROVAL', label: `Pending (${users.filter((u) => u.accountStatus === 'PENDING_APPROVAL').length})` },
        { key: 'ACTIVE', label: 'Active' },
        { key: 'DISABLED', label: `Disabled (${users.filter((u) => u.accountStatus === 'DISABLED').length})` },
        { key: 'HISTORY', label: 'Disable History' },
      ];

  return (
    <div className="cms-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div>
          <h2>{isAdmin ? 'User, Sub-Admin & Employee Management' : 'Employee Account Management'}</h2>
          <p style={{ margin: '4px 0 0', color: '#414b60', fontSize: 13 }}>
            {isAdmin
              ? 'Approve self-registered users, assign Sub-Admin or Employee roles, and control login access.'
              : 'Monitor assigned Employee accounts and temporarily disable or restore Employee logins.'}
          </p>
        </div>
        {isAdmin && (
          <button type="button" className="cms-button" onClick={() => setShowCreate((v) => !v)}>
            {showCreate ? 'Close Create Form' : '+ Create Account'}
          </button>
        )}
      </div>

      {error && <div className="cms-error">{error}</div>}
      {notice && <div className="cms-notice">{notice}</div>}

      {isAdmin && showCreate && (
        <form onSubmit={submitCreateUser} style={{ padding: 16, borderRadius: 8, background: '#f8fafc', border: '1px solid #dbe4ef', marginBottom: 18 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 15, color: 'var(--navy)' }}>Create Active Account</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
            <label className="cms-field" style={{ margin: 0 }}>
              Full Name
              <input value={newName} onChange={(e) => setNewName(e.target.value)} required placeholder="Priya Sharma" />
            </label>
            <label className="cms-field" style={{ margin: 0 }}>
              Username (Optional)
              <input value={newUsername} onChange={(e) => setNewUsername(e.target.value.toLowerCase())} placeholder="priya_sharma" />
            </label>
            <label className="cms-field" style={{ margin: 0 }}>
              Email Address
              <input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required placeholder="priya@aspirea.in" />
            </label>
            <label className="cms-field" style={{ margin: 0 }}>
              Password
              <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} placeholder="Min 8 mixed chars" />
            </label>
            <label className="cms-field" style={{ margin: 0 }}>
              Role
              <select value={newRole} onChange={(e) => setNewRole(e.target.value as 'EMPLOYEE' | 'SUB_ADMIN')}>
                <option value="EMPLOYEE">Employee</option>
                <option value="SUB_ADMIN">Sub-Admin</option>
              </select>
            </label>
            <label className="cms-field" style={{ margin: 0 }}>
              Phone (Optional)
              <input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="10-digit mobile number" />
            </label>
            <label className="cms-field" style={{ margin: 0 }}>
              Department (Optional)
              <input value={newDept} onChange={(e) => setNewDept(e.target.value)} placeholder="Editorial / EHS" />
            </label>
          </div>
          <div className="cms-actions" style={{ marginTop: 12 }}>
            <button type="submit" className="cms-button" disabled={busyId === 'create'}>
              {busyId === 'create' ? 'Creating...' : 'Create User'}
            </button>
          </div>
        </form>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setFilter(t.key)}
              className={filter === t.key ? 'cms-button' : 'cms-button cms-button-outline'}
              style={{ minHeight: 32, padding: '0 12px', fontSize: 11 }}
            >
              {t.label}
            </button>
          ))}
        </div>
        {filter !== 'HISTORY' && (
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, department..."
            style={{ minHeight: 34, padding: '6px 12px', border: '1px solid #cbd5e1', borderRadius: 6, minWidth: 230, fontSize: 13 }}
          />
        )}
      </div>

      {loading ? (
        <p className="cms-empty">Loading accounts...</p>
      ) : filter === 'HISTORY' ? (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid #dbe4ef', color: '#475569', fontSize: 11, textTransform: 'uppercase' }}>
                <th style={{ padding: '10px 8px' }}>Account</th>
                <th style={{ padding: '10px 8px' }}>Disabled By</th>
                <th style={{ padding: '10px 8px' }}>Disabled At</th>
                <th style={{ padding: '10px 8px' }}>Auth Cleanup After</th>
                <th style={{ padding: '10px 8px' }}>Reason</th>
                <th style={{ padding: '10px 8px' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: 16, color: '#64748b' }}>No account disable history recorded.</td>
                </tr>
              ) : (
                history.map((h) => (
                  <tr key={h.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '10px 8px', fontWeight: 600, color: 'var(--navy)' }}>{userNameById.get(h.userId) ?? h.userId}</td>
                    <td style={{ padding: '10px 8px' }}>{h.disabledByName}</td>
                    <td style={{ padding: '10px 8px' }}>{new Date(h.disabledAt).toLocaleString()}</td>
                    <td style={{ padding: '10px 8px' }}>{new Date(h.disabledUntil).toLocaleString()}</td>
                    <td style={{ padding: '10px 8px' }}>{h.reason ?? '—'}</td>
                    <td style={{ padding: '10px 8px' }}>
                      <span className="cms-tag">{h.status}</span>
                      {h.reactivatedAt && (
                        <div style={{ fontSize: 11, color: '#64748b' }}>Restored {new Date(h.reactivatedAt).toLocaleDateString()}</div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid #dbe4ef', color: '#475569', fontSize: 11, textTransform: 'uppercase' }}>
                <th style={{ padding: '10px 8px' }}>User</th>
                <th style={{ padding: '10px 8px' }}>Role</th>
                <th style={{ padding: '10px 8px' }}>Status</th>
                <th style={{ padding: '10px 8px' }}>Department / Phone</th>
                <th style={{ padding: '10px 8px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: 16, color: '#64748b' }}>No matching accounts found.</td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const st = STATUS_STYLE[u.accountStatus] ?? { bg: '#f1f5f9', color: '#334155' };
                  const isSelf = u.id === currentUser.id;
                  const isGenericTarget = Boolean(u.isGenericAdmin);
                  const targetReqRole = (u.requestedRole ?? u.role) as Role;
                  const canApprovePending =
                    u.accountStatus === 'PENDING_APPROVAL' &&
                    !isSelf &&
                    (isAdmin || (currentUser.role === 'SUB_ADMIN' && targetReqRole === 'EMPLOYEE'));
                  const canModifyLifecycle =
                    !isSelf &&
                    !isGenericTarget &&
                    (isGenericActor || (isAdmin && u.role !== 'ADMIN') || (currentUser.role === 'SUB_ADMIN' && u.role === 'EMPLOYEE'));
                  const canChangeRole =
                    isAdmin && !isGenericTarget && !isSelf && u.accountStatus === 'ACTIVE' && (isGenericActor || u.role !== 'ADMIN');

                  return (
                    <tr key={u.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '10px 8px' }}>
                        <div style={{ fontWeight: 700, color: 'var(--navy)' }}>{u.name}</div>
                        <div style={{ fontSize: 12, color: '#64748b' }}>{u.email}</div>
                        {u.username && <div style={{ fontSize: 11, color: '#475569' }}>@{u.username}</div>}
                      </td>
                      <td style={{ padding: '10px 8px' }}>
                        <span className="cms-tag">
                          {u.role === 'ADMIN' ? (isGenericTarget ? 'ADMIN' : 'REGISTERED ADMIN') : u.role}
                        </span>
                        {u.accountStatus === 'PENDING_APPROVAL' && (
                          <div style={{ fontSize: 11, color: '#92400e', marginTop: 2 }}>
                            Requested: {ROLE_DISPLAY[targetReqRole] ?? targetReqRole}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '10px 8px' }}>
                        <span style={{ display: 'inline-block', padding: '3px 9px', borderRadius: 12, fontSize: 11, fontWeight: 700, background: st.bg, color: st.color }}>
                          {u.accountStatus}
                        </span>
                        {u.accountStatus === 'DISABLED' && u.disabledUntil && (
                          <div style={{ fontSize: 11, color: '#991b1b', marginTop: 2 }}>
                            Session cleanup: {new Date(u.disabledUntil).toLocaleDateString()}
                          </div>
                        )}
                        {(Boolean(u.disableIdleTimeout) || Boolean(u.disablePasswordExpiry)) && (
                          <div style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
                            {u.disableIdleTimeout ? 'No auto sign-out' : ''}
                            {u.disableIdleTimeout && u.disablePasswordExpiry ? ' · ' : ''}
                            {u.disablePasswordExpiry ? 'No password expiry' : ''}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '10px 8px', fontSize: 12, color: '#475569' }}>
                        <div>{u.department || '—'}</div>
                        <div>{u.phone || '—'}</div>
                      </td>
                      <td style={{ padding: '10px 8px' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {canApprovePending && (
                            <>
                              <button
                                type="button"
                                className="cms-button"
                                style={{ minHeight: 30, padding: '0 10px', fontSize: 10 }}
                                disabled={busyId === u.id}
                                onClick={() =>
                                  runAction(
                                    u.id,
                                    () => cms.approveRegistration(u.id),
                                    `Approved ${u.name} as ${ROLE_DISPLAY[targetReqRole] ?? targetReqRole}.`,
                                  )
                                }
                              >
                                Approve {ROLE_DISPLAY[targetReqRole] ?? targetReqRole}
                              </button>
                              <button
                                type="button"
                                className="cms-button cms-button-outline"
                                style={{ minHeight: 30, padding: '0 10px', fontSize: 10, color: '#991b1b', borderColor: '#fca5a5' }}
                                disabled={busyId === u.id}
                                onClick={() =>
                                  runAction(
                                    u.id,
                                    () => cms.rejectRegistration(u.id, 'Rejected by approver.'),
                                    `Rejected ${u.name}.`,
                                  )
                                }
                              >
                                Reject
                              </button>
                            </>
                          )}

                          {canChangeRole && (
                            <button
                              type="button"
                              className="cms-button cms-button-outline"
                              style={{ minHeight: 30, padding: '0 10px', fontSize: 10 }}
                              disabled={busyId === u.id}
                              onClick={() =>
                                runAction(
                                  u.id,
                                  () => cms.changeUserRole(u.id, u.role === 'SUB_ADMIN' ? 'EMPLOYEE' : 'SUB_ADMIN'),
                                  `${u.name} updated to ${u.role === 'SUB_ADMIN' ? 'EMPLOYEE' : 'SUB_ADMIN'}.`,
                                )
                              }
                            >
                              {u.role === 'SUB_ADMIN' ? 'Demote to Employee' : 'Promote to Sub-Admin'}
                            </button>
                          )}

                          {canModifyLifecycle && u.accountStatus === 'ACTIVE' && (
                            <button
                              type="button"
                              className="cms-button cms-button-outline"
                              style={{ minHeight: 30, padding: '0 10px', fontSize: 10, color: '#991b1b', borderColor: '#fca5a5' }}
                              disabled={busyId === u.id}
                              onClick={() => {
                                setDisableTarget(u);
                                setDisableStatus('DISABLED');
                                setDisableReason('');
                              }}
                            >
                              Manage Status
                            </button>
                          )}

                          {canModifyLifecycle &&
                            (u.accountStatus === 'DISABLED' || u.accountStatus === 'SUSPENDED' || u.accountStatus === 'DEACTIVATED') && (
                              <button
                                type="button"
                                className="cms-button"
                                style={{ minHeight: 30, padding: '0 10px', fontSize: 10 }}
                                disabled={busyId === u.id}
                                onClick={() => runAction(u.id, () => cms.enableUser(u.id), `${u.name}'s login restored.`)}
                              >
                                Re-enable Login
                              </button>
                            )}

                          {isGenericTarget && <span style={{ fontSize: 11, color: '#146c3b', fontWeight: 700 }}>Protected Admin</span>}
                          {!isGenericTarget && u.role === 'ADMIN' && !isGenericActor && !isSelf && (
                            <span style={{ fontSize: 11, color: '#64748b' }}>Managed by Admin</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {disableTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="disable-user-modal-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDisableTarget(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 80,
            padding: 16,
          }}
        >
          <div className="cms-card" style={{ maxWidth: 460, width: '100%' }}>
            <h3 id="disable-user-modal-title" style={{ margin: '0 0 8px', color: 'var(--navy)' }}>Update Account Status: {disableTarget.name}</h3>
            <p style={{ margin: '0 0 12px', fontSize: 13, color: '#475569' }}>
              All active login sessions will be revoked immediately. Content authored by this user and audit logs remain preserved.
            </p>
            <label className="cms-field">
              Target Lifecycle Status
              <select
                value={disableStatus}
                onChange={(e) => setDisableStatus(e.target.value as 'DISABLED' | 'SUSPENDED' | 'DEACTIVATED')}
              >
                <option value="DISABLED">Disabled (Temporary with session cleanup)</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="DEACTIVATED">Deactivated</option>
              </select>
            </label>
            <label className="cms-field">
              Reason (Recorded in Audit Log)
              <input value={disableReason} onChange={(e) => setDisableReason(e.target.value)} placeholder="e.g., Temporary access suspension" />
            </label>
            <div className="cms-actions">
              <button type="button" className="cms-button" style={{ background: '#b91c1c' }} disabled={busyId === disableTarget.id} onClick={confirmDisable}>
                {busyId === disableTarget.id
                  ? 'Updating...'
                  : disableStatus === 'DISABLED'
                    ? 'Confirm Disable'
                    : `Confirm ${disableStatus}`}
              </button>
              <button type="button" className="cms-button cms-button-outline" onClick={() => setDisableTarget(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
