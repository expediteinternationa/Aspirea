'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { cms, getCachedPermissions, getCachedSessionPolicy } from '@/lib/cms-client';
import type { CmsUser, EffectivePermissions, NotificationRow, Workspace } from '@/lib/cms-client';
import { NotificationBell } from '@/components/cms/NotificationBell';

const CmsWorkspace = dynamic(() => import('@/components/cms/CmsWorkspace').then((m) => m.CmsWorkspace));
const UsersPanel = dynamic(() => import('@/components/cms/UsersPanel').then((m) => m.UsersPanel));
const AssignmentsPanel = dynamic(() => import('@/components/cms/AssignmentsPanel').then((m) => m.AssignmentsPanel));
const BlogManager = dynamic(() => import('@/components/cms/BlogManager').then((m) => m.BlogManager));
const ApprovalsPanel = dynamic(() => import('@/components/cms/ApprovalsPanel').then((m) => m.ApprovalsPanel));
const RegistrationApprovalsPanel = dynamic(() => import('@/components/cms/RegistrationApprovalsPanel').then((m) => m.RegistrationApprovalsPanel));
const MyDraftsPanel = dynamic(() => import('@/components/cms/MyDraftsPanel').then((m) => m.MyDraftsPanel));
const MyActivityPanel = dynamic(() => import('@/components/cms/MyActivityPanel').then((m) => m.MyActivityPanel));
const EnquiriesPanel = dynamic(() => import('@/components/cms/EnquiriesPanel').then((m) => m.EnquiriesPanel));
const EmailSettingsPanel = dynamic(() => import('@/components/cms/EmailSettingsPanel').then((m) => m.EmailSettingsPanel));
const WebsiteSettingsPanel = dynamic(() => import('@/components/cms/SystemPanels').then((m) => m.WebsiteSettingsPanel));
const ActivityLogsPanel = dynamic(() => import('@/components/cms/SystemPanels').then((m) => m.ActivityLogsPanel));
const ProfilePanel = dynamic(() => import('@/components/cms/SystemPanels').then((m) => m.ProfilePanel));

const PANEL_PREFETCHERS = [
  () => import('@/components/cms/CmsWorkspace'),
  () => import('@/components/cms/UsersPanel'),
  () => import('@/components/cms/AssignmentsPanel'),
  () => import('@/components/cms/BlogManager'),
  () => import('@/components/cms/ApprovalsPanel'),
  () => import('@/components/cms/RegistrationApprovalsPanel'),
  () => import('@/components/cms/MyDraftsPanel'),
  () => import('@/components/cms/MyActivityPanel'),
  () => import('@/components/cms/EnquiriesPanel'),
  () => import('@/components/cms/EmailSettingsPanel'),
  () => import('@/components/cms/SystemPanels'),
] as const;

type NavKey =
  | 'dashboard'
  | 'website-management'
  | 'pages'
  | 'editor'
  | 'blogs'
  | 'drafts'
  | 'media'
  | 'approvals'
  | 'registrations'
  | 'enquiries'
  | 'email-settings'
  | 'employees'
  | 'subadmins'
  | 'permissions'
  | 'website-status'
  | 'versions'
  | 'audit'
  | 'my-activity'
  | 'settings'
  | 'profile';

const NAV_CONFIG: Record<CmsUser['role'], { key: NavKey; label: string }[]> = {
  ADMIN: [
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'website-management', label: 'Website Management' },
    { key: 'pages', label: 'Pages & Sections' },
    { key: 'blogs', label: 'Blog Management' },
    { key: 'drafts', label: 'My Drafts' },
    { key: 'media', label: 'Media Library' },
    { key: 'approvals', label: 'Content Approvals' },
    { key: 'registrations', label: 'Registration Approvals' },
    { key: 'enquiries', label: 'All Enquiries' },
    { key: 'employees', label: 'Employee Management' },
    { key: 'subadmins', label: 'Sub-Admin Management' },
    { key: 'permissions', label: 'Permission Management' },
    { key: 'website-status', label: 'Website Status' },
    { key: 'versions', label: 'Version History' },
    { key: 'audit', label: 'Audit Logs' },
    { key: 'my-activity', label: 'My Activity' },
    { key: 'settings', label: 'System Settings' },
  ],
  SUB_ADMIN: [
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'pages', label: 'Assigned Pages' },
    { key: 'registrations', label: 'Registration Approvals' },
    { key: 'employees', label: 'Employee Management' },
    { key: 'blogs', label: 'Blog Management' },
    { key: 'drafts', label: 'My Drafts' },
    { key: 'approvals', label: 'Content Approvals' },
    { key: 'enquiries', label: 'All Enquiries' },
    { key: 'email-settings', label: 'Email Configuration' },
    { key: 'media', label: 'Media Library' },
    { key: 'audit', label: 'Activity Logs' },
    { key: 'my-activity', label: 'My Activity' },
    { key: 'profile', label: 'Profile Settings' },
  ],
  EMPLOYEE: [
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'pages', label: 'My Assigned Pages' },
    { key: 'blogs', label: 'Blog Management' },
    { key: 'drafts', label: 'My Drafts' },
    { key: 'approvals', label: 'Approval Status' },
    { key: 'enquiries', label: 'Assigned Enquiries' },
    { key: 'media', label: 'Media Library' },
    { key: 'audit', label: 'My Activity' },
    { key: 'profile', label: 'Profile Settings' },
  ],
};

const ROLE_TITLES: Record<CmsUser['role'], string> = {
  ADMIN: 'Main Admin Console',
  SUB_ADMIN: 'Welcome to ASPIREA',
  EMPLOYEE: 'Welcome to ASPIREA',
};

export function EnterpriseShell({
  user,
  onLogout,
  onRefreshUser,
}: {
  user: CmsUser;
  onLogout: (reason?: string) => Promise<void> | void;
  onRefreshUser: () => Promise<void> | void;
}) {
  const [activeNav, setActiveNav] = useState<NavKey>('dashboard');
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [sessionPolicy, setSessionPolicy] = useState(() => getCachedSessionPolicy());

  useEffect(() => {
    if (user.disableIdleTimeout) return;
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    let lastHeartbeat = 0;
    const timeoutMinutes = Math.max(1, sessionPolicy.sessionIdleTimeoutMinutes || 10);
    const timeoutMs = timeoutMinutes * 60_000;

    const signOutForIdle = async () => {
      await onLogout(`Signed out automatically after ${timeoutMinutes} minute(s) of inactivity.`);
    };

    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => void signOutForIdle(), timeoutMs);
      const now = Date.now();
      if (now - lastHeartbeat >= 30_000) {
        lastHeartbeat = now;
        void cms
          .heartbeat()
          .then((res) => {
            if (
              res.sessionIdleTimeoutMinutes !== sessionPolicy.sessionIdleTimeoutMinutes ||
              res.passwordExpiryDays !== sessionPolicy.passwordExpiryDays
            ) {
              setSessionPolicy({
                sessionIdleTimeoutMinutes: res.sessionIdleTimeoutMinutes,
                passwordExpiryDays: res.passwordExpiryDays,
              });
            }
          })
          .catch(() => undefined);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        resetIdleTimer();
      }
    };

    const activityEvents = ['mousemove', 'mousedown', 'touchstart', 'keydown', 'scroll'] as const;
    activityEvents.forEach((event) => window.addEventListener(event, resetIdleTimer, { passive: true }));
    document.addEventListener('visibilitychange', onVisibility);
    resetIdleTimer();
    return () => {
      if (idleTimer) clearTimeout(idleTimer);
      activityEvents.forEach((event) => window.removeEventListener(event, resetIdleTimer));
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [onLogout, sessionPolicy.sessionIdleTimeoutMinutes, sessionPolicy.passwordExpiryDays, user.disableIdleTimeout]);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [pendingRegistrations, setPendingRegistrations] = useState(0);
  const [perms, setPerms] = useState<EffectivePermissions | null>(() => getCachedPermissions());
  const [editorTarget, setEditorTarget] = useState<{ pageId: string; sectionId: string } | null>(null);
  const [initialSettingsTab, setInitialSettingsTab] = useState<'GENERAL' | 'EMAIL'>('GENERAL');

  useEffect(() => {
    let cancelled = false;
    const prefetch = () => {
      if (cancelled) return;
      PANEL_PREFETCHERS.forEach((load) => void load().catch(() => undefined));
    };
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const idleId = idleWindow.requestIdleCallback
      ? idleWindow.requestIdleCallback(prefetch, { timeout: 1200 })
      : window.setTimeout(prefetch, 250);
    return () => {
      cancelled = true;
      if (idleWindow.cancelIdleCallback && typeof idleId === 'number') idleWindow.cancelIdleCallback(idleId);
      else window.clearTimeout(idleId);
    };
  }, []);

  const loadHeaderData = useCallback(async () => {
    const canSeeRegs = user.role === 'ADMIN' || user.role === 'SUB_ADMIN';
    const needMe = !getCachedPermissions();
    const [wsRes, notifRes, appRes, meRes, regRes] = await Promise.all([
      cms.workspace().catch(() => null),
      cms.notifications().catch(() => ({ notifications: [] })),
      cms.approvals().catch(() => ({ approvals: [] })),
      needMe ? cms.me().catch(() => null) : Promise.resolve(null),
      canSeeRegs ? cms.registrations({ status: 'PENDING' }).catch(() => ({ registrations: [] })) : Promise.resolve({ registrations: [] }),
    ]);
    if (wsRes) setWorkspace(wsRes);
    setNotifications(notifRes.notifications);
    setPendingApprovals(appRes.approvals.filter((a) => a.status === 'PENDING').length);
    setPendingRegistrations(regRes.registrations.filter((r) => r.status === 'PENDING').length);
    const livePerms = meRes?.permissions ?? getCachedPermissions();
    if (livePerms) setPerms(livePerms);
  }, [user.role]);

  useEffect(() => {
    let active = true;
    const canSeeRegs = user.role === 'ADMIN' || user.role === 'SUB_ADMIN';
    const needMe = !getCachedPermissions();
    Promise.all([
      cms.workspace().catch(() => null),
      cms.notifications().catch(() => ({ notifications: [] })),
      cms.approvals().catch(() => ({ approvals: [] })),
      needMe ? cms.me().catch(() => null) : Promise.resolve(null),
      canSeeRegs ? cms.registrations({ status: 'PENDING' }).catch(() => ({ registrations: [] })) : Promise.resolve({ registrations: [] }),
    ]).then(([wsRes, notifRes, appRes, meRes, regRes]) => {
      if (!active) return;
      if (wsRes) setWorkspace(wsRes);
      setNotifications(notifRes.notifications);
      setPendingApprovals(appRes.approvals.filter((a) => a.status === 'PENDING').length);
      setPendingRegistrations(regRes.registrations.filter((r) => r.status === 'PENDING').length);
      const livePerms = meRes?.permissions ?? getCachedPermissions();
      if (livePerms) setPerms(livePerms);
    });
    return () => {
      active = false;
    };
  }, [user.role]);

  const navItems = useMemo(() => {
    const all = NAV_CONFIG[user.role];
    if (user.isGenericAdmin) return all;
    const mods = new Set(perms?.modules ?? []);
    const hasBlogPerms = (perms?.blogPermissions?.length ?? 0) > 0;
    const hasEnquiryPerms = (perms?.emailEnquiryPermissions ?? []).some((c) => c.startsWith('enquiries.'));
    if (user.role === 'ADMIN') {
      return all;
    }
    return all.filter((item) => {
      if (item.key === 'dashboard' || item.key === 'profile') return true;
      if (item.key === 'registrations' || item.key === 'employees') return user.role === 'SUB_ADMIN';
      if (item.key === 'blogs') return mods.has('module.blogs') || hasBlogPerms;
      if (item.key === 'pages') return mods.has('module.pages');
      if (item.key === 'drafts') return mods.has('module.drafts') || mods.has('module.pages');
      if (item.key === 'media') return mods.has('module.media') || mods.has('module.section_editor');
      if (item.key === 'approvals') return user.role === 'EMPLOYEE' || mods.has('module.approvals') || mods.has('module.pages');
      if (item.key === 'enquiries') return user.role === 'EMPLOYEE' || mods.has('module.enquiries') || hasEnquiryPerms;
      if (item.key === 'email-settings') return user.role === 'SUB_ADMIN' && Boolean(perms?.canAccessEmailSettings);
      if (item.key === 'audit' || item.key === 'my-activity') return mods.has('module.activity');
      return true;
    });
  }, [user.role, user.isGenericAdmin, perms]);
  const unreadNotifs = useMemo(() => notifications.filter((n) => !n.isRead).length, [notifications]);

  const liveCount = useMemo(
    () => (workspace?.sections ?? []).filter((s) => Boolean(s.liveVersionId)).length,
    [workspace],
  );

  return (
    <div style={{ maxWidth: 1360, margin: '0 auto', padding: '24px 20px 64px' }}>
      {/* Enterprise Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
          padding: '16px 22px',
          borderRadius: 12,
          background: 'linear-gradient(135deg, #ffffff 0%, #f3f8fe 100%)',
          border: '1px solid #d7e3f1',
          boxShadow: '0 8px 24px rgba(11, 63, 122, 0.05)',
          marginBottom: 20,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {user.role === 'ADMIN' && (
              <span
                style={{
                  display: 'inline-block',
                  padding: '3px 10px',
                  borderRadius: 99,
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: '.06em',
                  textTransform: 'uppercase',
                  background: 'var(--navy)',
                  color: '#fff',
                }}
              >
                {user.isGenericAdmin ? 'ADMIN' : 'REGISTERED ADMIN'}
              </span>
            )}
            <span style={{ fontSize: 12, color: '#64748b' }}>ASPIREA CMS</span>
            <span
              style={{
                display: 'inline-block',
                padding: '2px 8px',
                borderRadius: 99,
                fontSize: 10.5,
                fontWeight: 700,
                background: '#eef5fd',
                color: '#1455a3',
                border: '1px solid #c7daf0',
              }}
            >
              Auto sign-out: {user.disableIdleTimeout ? 'Off' : `${sessionPolicy.sessionIdleTimeoutMinutes}m`} · Password expiry:{' '}
              {user.disablePasswordExpiry ? 'Off' : `${sessionPolicy.passwordExpiryDays}d`}
            </span>
          </div>
          <h1 style={{ margin: '6px 0 0', fontSize: 22, color: 'var(--navy)', letterSpacing: '-.025em' }}>
            {ROLE_TITLES[user.role]}
          </h1>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ textAlign: 'right', marginRight: 4 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--navy)' }}>{user.name}</div>
            <div style={{ fontSize: 11, color: '#64748b' }}>{user.email}</div>
          </div>
          <NotificationBell notifications={notifications} onReload={loadHeaderData} />
          <Link href="/" className="cms-button cms-button-outline" style={{ minHeight: 36, padding: '0 12px', display: 'inline-flex', alignItems: 'center' }}>
            Live Site ↗
          </Link>
          <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 36, padding: '0 14px' }} onClick={() => void onLogout()}>
            Sign out
          </button>
        </div>
      </div>

      {/* Main Split Layout: Sidebar + Content */}
      <div style={{ display: 'grid', gridTemplateColumns: '240px minmax(0, 1fr)', gap: 20, alignItems: 'start' }} className="cms-enterprise-layout">
        <aside
          aria-label="CMS Navigation"
          className="cms-sidebar-panel"
          style={{
            minWidth: 0,
            maxWidth: '100%',
            background: '#fff',
            border: '1px solid #dfe8f1',
            borderRadius: 10,
            padding: 10,
            boxShadow: '0 6px 20px rgba(11, 63, 122, 0.04)',
          }}
        >
          <nav className="cms-sidebar-nav" style={{ display: 'grid', gap: 4 }}>
            {navItems.map((item) => {
              const active = activeNav === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    if (item.key === 'settings') setInitialSettingsTab('GENERAL');
                    setActiveNav(item.key);
                  }}
                  className="cms-sidebar-nav-btn"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    width: '100%',
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderRadius: 7,
                    border: active ? '1px solid #bfdbfe' : '1px solid transparent',
                    background: active ? '#eaf3fd' : 'transparent',
                    color: active ? 'var(--navy)' : '#334155',
                    fontSize: 13,
                    fontWeight: active ? 700 : 500,
                    cursor: 'pointer',
                  }}
                >
                  <span>{item.label}</span>
                  {item.key === 'approvals' && pendingApprovals > 0 && (
                    <span style={{ background: '#fef3c7', color: '#92400e', fontSize: 10, fontWeight: 800, padding: '1px 7px', borderRadius: 99 }}>
                      {pendingApprovals}
                    </span>
                  )}
                  {item.key === 'registrations' && pendingRegistrations > 0 && (
                    <span style={{ background: '#dbeafe', color: '#1e40af', fontSize: 10, fontWeight: 800, padding: '1px 7px', borderRadius: 99 }}>
                      {pendingRegistrations}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <div style={{ minWidth: 0 }}>
          {activeNav === 'dashboard' && (
            <div style={{ display: 'grid', gap: 18 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14 }}>
                <div className="cms-card" style={{ padding: 18 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Accessible Pages</div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--navy)', marginTop: 4 }}>{workspace?.pages.length ?? 0}</div>
                </div>
                <div className="cms-card" style={{ padding: 18 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Editable Sections</div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--navy)', marginTop: 4 }}>{workspace?.sections.length ?? 0}</div>
                  <div style={{ fontSize: 11, color: '#64748b' }}>{liveCount} currently live</div>
                </div>
                <div className="cms-card" style={{ padding: 18 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Pending Approvals</div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: pendingApprovals > 0 ? '#b45309' : 'var(--navy)', marginTop: 4 }}>{pendingApprovals}</div>
                </div>
                <div className="cms-card" style={{ padding: 18 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Unread Notifications</div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: unreadNotifs > 0 ? 'var(--blue)' : 'var(--navy)', marginTop: 4 }}>{unreadNotifs}</div>
                </div>
              </div>

              <div className="cms-card">
                <h2>Quick Actions</h2>
                <p style={{ margin: '4px 0 14px', color: '#414b60', fontSize: 13 }}>
                  Jump straight into your authorized workflows. Every operation is verified against Cloudflare D1 role &amp; scope policies.
                </p>
                <div className="cms-actions">
                  {(user.role === 'ADMIN' || navItems.some((n) => n.key === 'pages')) && (
                    <button type="button" className="cms-button" onClick={() => setActiveNav('pages')}>
                      Open Pages &amp; Sections
                    </button>
                  )}
                  {(user.role === 'ADMIN' || navItems.some((n) => n.key === 'blogs')) && (
                    <button type="button" className="cms-button cms-button-outline" onClick={() => setActiveNav('blogs')}>
                      Manage Blog Posts
                    </button>
                  )}
                  {(user.role === 'ADMIN' || navItems.some((n) => n.key === 'drafts')) && (
                    <button type="button" className="cms-button cms-button-outline" onClick={() => setActiveNav('drafts')}>
                      My Drafts
                    </button>
                  )}
                  {(user.role === 'ADMIN' || navItems.some((n) => n.key === 'approvals')) && (
                    <button type="button" className="cms-button cms-button-outline" onClick={() => setActiveNav('approvals')}>
                      View Approvals ({pendingApprovals})
                    </button>
                  )}
                  {(user.role === 'ADMIN' || user.role === 'SUB_ADMIN') && (
                    <>
                      <button type="button" className="cms-button cms-button-outline" onClick={() => setActiveNav('registrations')}>
                        Registrations ({pendingRegistrations})
                      </button>
                      <button type="button" className="cms-button cms-button-outline" onClick={() => setActiveNav('employees')}>
                        Manage Users
                      </button>
                    </>
                  )}
                  {user.role === 'ADMIN' && (
                    <>
                      <button type="button" className="cms-button cms-button-outline" onClick={() => setActiveNav('enquiries')}>
                        Manage Enquiries
                      </button>
                      <button
                        type="button"
                        className="cms-button cms-button-outline"
                        onClick={() => {
                          setInitialSettingsTab('EMAIL');
                          setActiveNav('settings');
                        }}
                      >
                        Email Configuration
                      </button>
                      <button type="button" className="cms-button cms-button-outline" onClick={() => setActiveNav('permissions')}>
                        Permission Management
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeNav === 'website-management' && (
            <div style={{ display: 'grid', gap: 18 }}>
              <WebsiteSettingsPanel mode="NAVIGATION" />
            </div>
          )}

          {activeNav === 'pages' && (
            <CmsWorkspace
              user={user}
              onLogout={onLogout}
              embedded
              focusSection="PAGES"
              initialSelection={editorTarget}
              onInitialSelectionConsumed={() => setEditorTarget(null)}
              onWorkspaceChange={setWorkspace}
              onChanged={loadHeaderData}
            />
          )}

          {activeNav === 'media' && (
            <CmsWorkspace
              user={user}
              onLogout={onLogout}
              embedded
              focusSection="MEDIA"
              onWorkspaceChange={setWorkspace}
              onChanged={loadHeaderData}
            />
          )}

          {activeNav === 'blogs' && <BlogManager key="blogs" currentUser={user} filterMode="ALL" onChanged={loadHeaderData} />}
          {activeNav === 'drafts' && (
            <MyDraftsPanel
              key="drafts"
              currentUser={user}
              pages={workspace?.pages ?? []}
              sections={workspace?.sections ?? []}
              onContinueEditing={(pageId, sectionId) => {
                setEditorTarget({ pageId, sectionId });
                setActiveNav('pages');
              }}
              onChanged={loadHeaderData}
            />
          )}

          {activeNav === 'approvals' && (
            <ApprovalsPanel
              key="approvals"
              currentUser={user}
              pages={workspace?.pages ?? []}
              sections={workspace?.sections ?? []}
              initialTab="APPROVALS"
              onChanged={loadHeaderData}
            />
          )}

          {activeNav === 'registrations' && (
            <RegistrationApprovalsPanel
              key="registrations"
              currentUser={user}
              onChanged={loadHeaderData}
            />
          )}

          {activeNav === 'versions' && (
            <ApprovalsPanel
              key="versions"
              currentUser={user}
              pages={workspace?.pages ?? []}
              sections={workspace?.sections ?? []}
              initialTab="VERSIONS"
              onChanged={loadHeaderData}
            />
          )}

          {activeNav === 'employees' && <UsersPanel key="employees" currentUser={user} initialFilter="ALL" onChanged={loadHeaderData} />}
          {activeNav === 'subadmins' && <UsersPanel key="subadmins" currentUser={user} initialFilter="SUB_ADMIN" onChanged={loadHeaderData} />}

          {activeNav === 'permissions' && user.role === 'ADMIN' && (
            <AssignmentsPanel
              currentUser={user}
              pages={workspace?.pages ?? []}
              sections={workspace?.sections ?? []}
              onChanged={loadHeaderData}
            />
          )}

          {activeNav === 'enquiries' && <EnquiriesPanel key="enquiries" currentUser={user} />}
          {activeNav === 'email-settings' && user.role !== 'EMPLOYEE' && <EmailSettingsPanel key="email-settings" initialSubTab="CONFIG" />}

          {activeNav === 'website-status' && <WebsiteSettingsPanel mode="STATUS" />}
          {activeNav === 'settings' && (
            <WebsiteSettingsPanel
              key={`settings-${initialSettingsTab}`}
              mode="SETTINGS"
              initialSettingsTab={initialSettingsTab}
              onPolicyUpdated={(policy) => setSessionPolicy(policy)}
            />
          )}
          {activeNav === 'audit' &&
            (user.role === 'EMPLOYEE' ? (
              <MyActivityPanel
                key="employee-activity"
                currentUser={user}
                pages={workspace?.pages ?? []}
                sections={workspace?.sections ?? []}
              />
            ) : (
              <ActivityLogsPanel currentUser={user} />
            ))}
          {activeNav === 'my-activity' && (
            <MyActivityPanel
              key="my-activity"
              currentUser={user}
              pages={workspace?.pages ?? []}
              sections={workspace?.sections ?? []}
            />
          )}
          {activeNav === 'profile' && <ProfilePanel currentUser={user} onUpdated={onRefreshUser} />}
        </div>
      </div>
    </div>
  );
}
