'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { cms, CmsError } from '@/lib/cms-client';
import type {
  CmsUser,
  ManagedUser,
  PageAssignmentRow,
  Scope,
  UserPermissionOverviewRow,
  WorkspacePage,
  WorkspaceSection,
} from '@/lib/cms-client';

type Props = {
  currentUser: CmsUser;
  pages: WorkspacePage[];
  sections: WorkspaceSection[];
  onChanged?: () => Promise<void> | void;
};

type PermFlag = 'canView' | 'canCreate' | 'canEdit' | 'canDelete' | 'canSubmit' | 'canApprove' | 'canPublish';

const PERM_FLAGS: { key: PermFlag; label: string }[] = [
  { key: 'canView', label: 'VIEW' },
  { key: 'canCreate', label: 'CREATE' },
  { key: 'canEdit', label: 'EDIT' },
  { key: 'canDelete', label: 'DELETE' },
  { key: 'canSubmit', label: 'SUBMIT' },
  { key: 'canApprove', label: 'APPROVE' },
  { key: 'canPublish', label: 'PUBLISH' },
];

const MODULE_OPTIONS: { code: string; label: string; adminOnlyTarget?: boolean; blockEmployee?: boolean }[] = [
  { code: 'module.dashboard', label: 'Dashboard Overview' },
  { code: 'module.pages', label: 'Page Management' },
  { code: 'module.section_editor', label: 'Page Section Editing' },
  { code: 'module.media', label: 'Media Management' },
  { code: 'module.blogs', label: 'Blog Management' },
  { code: 'module.drafts', label: 'My Drafts' },
  { code: 'module.activity', label: 'My Activity History' },
  { code: 'module.approvals', label: 'Content Approvals' },
  { code: 'module.enquiries', label: 'Enquiry Management', blockEmployee: true },
  { code: 'module.email_settings', label: 'Email Configuration (Sub-Admin only)', blockEmployee: true },
];

const EMAIL_ENQUIRY_PERMISSION_OPTIONS: { code: string; label: string; blockEmployee?: boolean }[] = [
  { code: 'enquiries.view', label: 'View All Enquiries', blockEmployee: true },
  { code: 'enquiries.manage', label: 'Update Enquiries / Retry Email', blockEmployee: true },
  { code: 'enquiries.assign', label: 'Assign Enquiries to Employee', blockEmployee: true },
  { code: 'email.settings.manage', label: 'Manage Gmail SMTP & Test Email', blockEmployee: true },
];

const BLOG_PERMISSION_OPTIONS: { code: string; label: string }[] = [
  { code: 'blog.view', label: 'View Blogs' },
  { code: 'blog.create', label: 'Create Blogs' },
  { code: 'blog.edit', label: 'Edit Blogs' },
  { code: 'blog.draft', label: 'Save Blog Drafts' },
  { code: 'blog.submit', label: 'Submit Blogs for Approval' },
  { code: 'blog.approve', label: 'Approve Blogs' },
  { code: 'blog.publish', label: 'Publish Blogs' },
  { code: 'blog.delete', label: 'Delete Blogs' },
  { code: 'blog.categories', label: 'Manage Blog Categories' },
  { code: 'blog.media', label: 'Manage Blog Media' },
];

export function AssignmentsPanel({ currentUser, pages, sections, onChanged }: Props) {
  const isAdmin = currentUser.role === 'ADMIN';
  const isGenericActor = Boolean(currentUser.isGenericAdmin);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [overviewRows, setOverviewRows] = useState<UserPermissionOverviewRow[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [modules, setModules] = useState<string[]>([]);
  const [blogPerms, setBlogPerms] = useState<string[]>([]);
  const [emailEnquiryPerms, setEmailEnquiryPerms] = useState<string[]>([]);
  const [assignments, setAssignments] = useState<PageAssignmentRow[]>([]);
  const [viewModalData, setViewModalData] = useState<{
    user: UserPermissionOverviewRow;
    modules: string[];
    blogPermissions: string[];
    emailEnquiryPermissions: string[];
    assignments: PageAssignmentRow[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Builder controls
  const [scope, setScope] = useState<Scope>('SECTION');
  const [pageId, setPageId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [flags, setFlags] = useState<Record<PermFlag, boolean>>({
    canView: true,
    canCreate: false,
    canEdit: true,
    canDelete: false,
    canSubmit: true,
    canApprove: false,
    canPublish: false,
  });

  const assignableUsers = useMemo(
    () =>
      users.filter(
        (u) =>
          u.id !== currentUser.id &&
          !u.isGenericAdmin &&
          (isGenericActor || u.role !== 'ADMIN') &&
          (isAdmin || u.role === 'EMPLOYEE'),
      ),
    [users, currentUser.id, isAdmin, isGenericActor],
  );

  const loadOverview = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const ov = await cms.usersPermissionsOverview();
      setOverviewRows(ov.users);
    } catch {
      // ignore overview failure if restricted
    }
  }, [isAdmin]);

  useEffect(() => {
    let active = true;
    Promise.all([cms.users(), isAdmin ? cms.usersPermissionsOverview() : Promise.resolve({ users: [] })])
      .then(([res, ov]) => {
        if (!active) return;
        setUsers(res.users);
        setOverviewRows(ov.users);
        const eligible = res.users.filter(
          (u) =>
            u.id !== currentUser.id &&
            !u.isGenericAdmin &&
            (isGenericActor || u.role !== 'ADMIN') &&
            (isAdmin || u.role === 'EMPLOYEE'),
        );
        if (eligible[0]) {
          setSelectedUserId((prev) => prev || eligible[0].id);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof CmsError ? err.message : 'Unable to load users.');
      });
    return () => {
      active = false;
    };
  }, [currentUser.id, isAdmin, isGenericActor]);

  const effectivePageId = pageId || pages[0]?.id || '';
  const sectionsForPage = useMemo(() => sections.filter((s) => !effectivePageId || s.pageId === effectivePageId), [sections, effectivePageId]);
  const effectiveSectionId = sectionsForPage.some((s) => s.id === sectionId) ? sectionId : (sectionsForPage[0]?.id ?? '');

  const loadAssignments = useCallback(
    async (uid: string) => {
      if (!uid) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError('');
      try {
        if (isAdmin) {
          const permRes = await cms.getUserPermissions(uid);
          setModules(permRes.modules);
          setBlogPerms(permRes.blogPermissions);
          setEmailEnquiryPerms(permRes.emailEnquiryPermissions ?? []);
          setAssignments(
            permRes.assignments.map((a) => ({
              ...a,
              canView: Boolean(a.canView),
              canCreate: Boolean(a.canCreate),
              canEdit: Boolean(a.canEdit),
              canDelete: Boolean(a.canDelete),
              canSubmit: Boolean(a.canSubmit),
              canApprove: Boolean(a.canApprove),
              canPublish: Boolean(a.canPublish),
            })),
          );
        } else {
          const res = await cms.assignments(uid);
          setModules([]);
          setBlogPerms([]);
          setEmailEnquiryPerms([]);
          setAssignments(
            res.assignments.map((a) => ({
              ...a,
              canView: Boolean(a.canView),
              canCreate: Boolean(a.canCreate),
              canEdit: Boolean(a.canEdit),
              canDelete: Boolean(a.canDelete),
              canSubmit: Boolean(a.canSubmit),
              canApprove: Boolean(a.canApprove),
              canPublish: Boolean(a.canPublish),
            })),
          );
        }
        setDirty(false);
      } catch (err) {
        setError(err instanceof CmsError ? err.message : 'Unable to load user permissions.');
      } finally {
        setLoading(false);
      }
    },
    [isAdmin],
  );

  useEffect(() => {
    if (!selectedUserId) return;
    let active = true;
    (async () => {
      try {
        if (isAdmin) {
          const permRes = await cms.getUserPermissions(selectedUserId);
          if (!active) return;
          setModules(permRes.modules);
          setBlogPerms(permRes.blogPermissions);
          setEmailEnquiryPerms(permRes.emailEnquiryPermissions ?? []);
          setAssignments(
            permRes.assignments.map((a) => ({
              ...a,
              canView: Boolean(a.canView),
              canCreate: Boolean(a.canCreate),
              canEdit: Boolean(a.canEdit),
              canDelete: Boolean(a.canDelete),
              canSubmit: Boolean(a.canSubmit),
              canApprove: Boolean(a.canApprove),
              canPublish: Boolean(a.canPublish),
            })),
          );
        } else {
          const res = await cms.assignments(selectedUserId);
          if (!active) return;
          setModules([]);
          setBlogPerms([]);
          setEmailEnquiryPerms([]);
          setAssignments(
            res.assignments.map((a) => ({
              ...a,
              canView: Boolean(a.canView),
              canCreate: Boolean(a.canCreate),
              canEdit: Boolean(a.canEdit),
              canDelete: Boolean(a.canDelete),
              canSubmit: Boolean(a.canSubmit),
              canApprove: Boolean(a.canApprove),
              canPublish: Boolean(a.canPublish),
            })),
          );
        }
        if (active) setDirty(false);
      } catch (err) {
        if (active) setError(err instanceof CmsError ? err.message : 'Unable to load user permissions.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedUserId, isAdmin]);

  const pageMap = useMemo(() => new Map(pages.map((p) => [p.id, p])), [pages]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);

  function describeTarget(row: PageAssignmentRow) {
    if (row.scope === 'GLOBAL') return 'All Pages & Blogs (Global Website)';
    if (row.scope === 'PAGE') {
      const p = row.pageId ? pageMap.get(row.pageId) : undefined;
      return `Page: ${row.pageTitle ?? p?.title ?? row.pageId}`;
    }
    const s = row.sectionId ? sectionMap.get(row.sectionId) : undefined;
    const p = s ? pageMap.get(s.pageId) : undefined;
    return `Section: ${p ? `${p.title} / ` : ''}${row.sectionKey ?? s?.sectionKey ?? row.sectionId}`;
  }

  function addOrMergeAssignment() {
    setError('');
    setNotice('');
    if (scope === 'PAGE' && !effectivePageId) {
      setError('Select a page to assign.');
      return;
    }
    if (scope === 'SECTION' && !effectiveSectionId) {
      setError('Select a section to assign.');
      return;
    }

    const nextRow: PageAssignmentRow = {
      scope,
      websiteId: scope === 'GLOBAL' ? 'site-aspirea' : null,
      pageId: scope === 'PAGE' ? effectivePageId : null,
      sectionId: scope === 'SECTION' ? effectiveSectionId : null,
      ...flags,
    };

    setAssignments((prev) => {
      const idx = prev.findIndex(
        (r) =>
          r.scope === nextRow.scope &&
          (nextRow.scope === 'GLOBAL' || (nextRow.scope === 'PAGE' && r.pageId === nextRow.pageId) || (nextRow.scope === 'SECTION' && r.sectionId === nextRow.sectionId)),
      );
      if (idx >= 0) {
        const clone = [...prev];
        clone[idx] = { ...clone[idx], ...nextRow };
        return clone;
      }
      return [...prev, nextRow];
    });
    // Ensure required website editing modules are active when staging page/section access (can be unchecked manually below)
    if (nextRow.canEdit || nextRow.canCreate || nextRow.canSubmit || nextRow.canView) {
      setModules((prev) => {
        const next = new Set(prev);
        next.add('module.dashboard');
        next.add('module.pages');
        if (nextRow.canEdit || nextRow.canCreate || nextRow.canSubmit) {
          next.add('module.section_editor');
          next.add('module.drafts');
          next.add('module.activity');
        }
        if (nextRow.canApprove) {
          next.add('module.approvals');
        }
        return [...next];
      });
    }
    setDirty(true);
    setNotice('Assignment staged in summary table. Click "Save Permissions" to persist.');
  }

  function toggleModule(code: string) {
    setModules((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
    setDirty(true);
  }

  function toggleBlogPerm(code: string) {
    setBlogPerms((prev) => {
      const next = prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code];
      if (next.length > 0 && !modules.includes('module.blogs')) {
        setModules((m) => [...new Set([...m, 'module.blogs'])]);
      } else if (next.length === 0) {
        setModules((m) => m.filter((c) => c !== 'module.blogs'));
      }
      return next;
    });
    setDirty(true);
  }

  function toggleEmailEnquiryPerm(code: string) {
    setEmailEnquiryPerms((prev) => {
      const next = prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code];
      if (next.some((c) => c.startsWith('enquiries.')) && !modules.includes('module.enquiries')) {
        setModules((m) => [...new Set([...m, 'module.enquiries'])]);
      }
      if (next.includes('email.settings.manage') && !modules.includes('module.email_settings')) {
        setModules((m) => [...new Set([...m, 'module.email_settings'])]);
      }
      return next;
    });
    setDirty(true);
  }

  async function inspectUserPermissions(userId: string) {
    try {
      const res = await cms.getUserPermissions(userId);
      setViewModalData({
        user: res.user,
        modules: res.modules,
        blogPermissions: res.blogPermissions,
        emailEnquiryPermissions: res.emailEnquiryPermissions ?? [],
        assignments: res.assignments,
      });
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to view user permissions.');
    }
  }

  async function revokeAllForUser(row: UserPermissionOverviewRow) {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await cms.revokeAllUserPermissions(row.id);
      await loadOverview();
      if (selectedUserId === row.id) await loadAssignments(row.id);
      if (onChanged) await onChanged();
      setNotice(`Revoked all module, blog, and page permissions for ${row.name}. Live website content and drafts remain preserved.`);
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to revoke permissions.');
    } finally {
      setSaving(false);
    }
  }

  function toggleRowFlag(index: number, key: PermFlag) {
    setAssignments((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [key]: !Boolean(row[key]) } : row)),
    );
    setDirty(true);
  }

  function revokeRow(index: number) {
    setAssignments((prev) => prev.filter((_, i) => i !== index));
    setDirty(true);
    setNotice('Assignment marked for removal. Click "Save Permissions" to confirm.');
  }

  async function savePermissions() {
    if (!selectedUserId) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (isAdmin) {
        await cms.setUserPermissions(selectedUserId, {
          modules,
          blogPermissions: blogPerms,
          emailEnquiryPermissions: selectedOverviewUser?.role === 'EMPLOYEE' ? [] : emailEnquiryPerms,
          assignments,
        });
        await loadOverview();
      } else {
        await cms.setAssignments(selectedUserId, assignments);
      }
      setDirty(false);
      await loadAssignments(selectedUserId);
      if (onChanged) await onChanged();
      setNotice('Permissions saved to Cloudflare D1.');
    } catch (err) {
      setError(err instanceof CmsError ? err.message : 'Unable to save permissions.');
    } finally {
      setSaving(false);
    }
  }

  const selectedOverviewUser = overviewRows.find((u) => u.id === selectedUserId);
  const filteredOverview = overviewRows.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.role.toLowerCase().includes(q);
  });

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {isAdmin && (
        <div className="cms-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
            <div>
              <h2>User Permissions Directory</h2>
              <p style={{ margin: '4px 0 0', color: '#414b60', fontSize: 13 }}>
                Manage module-level, Blog Management, page-level, and section-level access for Sub-Admins and Employees. Admin authority is protected.
              </p>
            </div>
            <input
              type="search"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search users..."
              style={{ minHeight: 34, padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 12, minWidth: 200 }}
            />
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid #dbe4ef', color: '#475569', fontSize: 11, textTransform: 'uppercase' }}>
                  <th style={{ padding: '8px' }}>User Name</th>
                  <th style={{ padding: '8px' }}>Email</th>
                  <th style={{ padding: '8px' }}>Role</th>
                  <th style={{ padding: '8px' }}>Account Status</th>
                  <th style={{ padding: '8px' }}>Assigned Permissions</th>
                  <th style={{ padding: '8px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredOverview.map((row) => {
                  const canEditRow =
                    !row.isGenericAdmin &&
                    row.id !== currentUser.id &&
                    (isGenericActor || row.role !== 'ADMIN');
                  return (
                    <tr key={row.id} style={{ borderBottom: '1px solid #f1f5f9', background: selectedUserId === row.id ? '#f8fbff' : undefined }}>
                      <td style={{ padding: '8px', fontWeight: 700, color: 'var(--navy)' }}>{row.name}</td>
                      <td style={{ padding: '8px', color: '#475569' }}>{row.email}</td>
                      <td style={{ padding: '8px' }}>
                        <span className="cms-tag">{row.isGenericAdmin ? 'ADMIN' : row.role}</span>
                      </td>
                      <td style={{ padding: '8px' }}>{row.accountStatus}</td>
                      <td style={{ padding: '8px', color: '#475569' }}>
                        {row.isGenericAdmin
                          ? 'Full Unrestricted Authority'
                          : `${row.modules.length} modules · ${row.blogPermissions.length} blog perms · ${row.assignmentCount} scope rows`}
                      </td>
                      <td style={{ padding: '8px' }}>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="cms-button cms-button-outline"
                            style={{ minHeight: 28, padding: '0 8px', fontSize: 10 }}
                            onClick={() => void inspectUserPermissions(row.id)}
                          >
                            View Permissions
                          </button>
                          {canEditRow ? (
                            <>
                              <button
                                type="button"
                                className="cms-button cms-button-outline"
                                style={{ minHeight: 28, padding: '0 8px', fontSize: 10 }}
                                onClick={() => setSelectedUserId(row.id)}
                              >
                                Edit Permissions
                              </button>
                              <button
                                type="button"
                                className="cms-button cms-button-outline"
                                style={{ minHeight: 28, padding: '0 8px', fontSize: 10, color: '#991b1b', borderColor: '#fca5a5' }}
                                disabled={saving}
                                onClick={() => void revokeAllForUser(row)}
                              >
                                Revoke Permissions
                              </button>
                            </>
                          ) : (
                            <span style={{ fontSize: 10, color: '#64748b' }}>
                              {row.isGenericAdmin ? 'Protected Admin' : 'Protected'}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="cms-card">
        <h2>{isAdmin ? 'Configure User Permissions (Modules, Blogs, Pages & Sections)' : 'Page & Section Permission Assignments'}</h2>
        <p style={{ margin: '4px 0 16px', color: '#414b60', fontSize: 13 }}>
          {isAdmin
            ? 'Assign module access, independent Blog Management rights, and page/section editing permissions. Module access is enforced before page/section edits.'
            : 'Sub-Admins cannot grant user permissions; contact an Admin or Registered Admin to modify access.'}
        </p>

        {error && <div className="cms-error">{error}</div>}
        {notice && <div className="cms-notice">{notice}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, marginBottom: 16 }}>
          <label className="cms-field" style={{ margin: 0 }}>
            {isAdmin ? 'Select Employee or Sub-Admin' : 'Select Employee'}
            <select value={selectedUserId} onChange={(e) => setSelectedUserId(e.target.value)}>
              {assignableUsers.length === 0 && <option value="">No eligible accounts</option>}
              {assignableUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role} · {u.accountStatus})
                </option>
              ))}
            </select>
          </label>

          <label className="cms-field" style={{ margin: 0 }}>
            Scope
            <select value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
              <option value="SECTION">Section-level</option>
              <option value="PAGE">Page-level</option>
              <option value="GLOBAL">Global / All Pages</option>
            </select>
          </label>

        {(scope === 'PAGE' || scope === 'SECTION') && (
          <label className="cms-field" style={{ margin: 0 }}>
            Page Selector
            <select value={effectivePageId} onChange={(e) => setPageId(e.target.value)}>
              {pages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} (/{p.slug})
                </option>
              ))}
            </select>
          </label>
        )}

        {scope === 'SECTION' && (
          <label className="cms-field" style={{ margin: 0 }}>
            Section Selector
            <select value={effectiveSectionId} onChange={(e) => setSectionId(e.target.value)}>
              {sectionsForPage.length === 0 && <option value="">No sections in page</option>}
              {sectionsForPage.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.sectionKey} ({s.sectionType})
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {isAdmin && (
        <div style={{ display: 'grid', gap: 14, marginBottom: 18 }}>
          <div style={{ padding: 14, borderRadius: 8, background: '#f8fafc', border: '1px solid #dbe4ef' }}>
            <strong style={{ display: 'block', fontSize: 12, color: 'var(--navy)', textTransform: 'uppercase', marginBottom: 10 }}>
              Module-Level Permissions (Required Before Section Access)
            </strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
              {MODULE_OPTIONS.filter(
                (m) =>
                  (!m.adminOnlyTarget || selectedOverviewUser?.role === 'ADMIN') &&
                  (!m.blockEmployee || selectedOverviewUser?.role !== 'EMPLOYEE'),
              ).map((m) => (
                <label key={m.code} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--navy)', cursor: 'pointer' }}>
                  <input type="checkbox" checked={modules.includes(m.code)} onChange={() => toggleModule(m.code)} />
                  {m.label}
                </label>
              ))}
            </div>
          </div>

          {selectedOverviewUser?.role !== 'EMPLOYEE' && (
            <div style={{ padding: 14, borderRadius: 8, background: '#f8fafc', border: '1px solid #dbe4ef' }}>
              <strong style={{ display: 'block', fontSize: 12, color: 'var(--navy)', textTransform: 'uppercase', marginBottom: 10 }}>
                Enquiry &amp; Gmail Settings Permissions (Sub-Admin Delegation)
              </strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
                {EMAIL_ENQUIRY_PERMISSION_OPTIONS.map((ep) => (
                  <label key={ep.code} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--navy)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={emailEnquiryPerms.includes(ep.code)} onChange={() => toggleEmailEnquiryPerm(ep.code)} />
                    {ep.label}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div style={{ padding: 14, borderRadius: 8, background: '#f8fafc', border: '1px solid #dbe4ef' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
              <strong style={{ fontSize: 12, color: 'var(--navy)', textTransform: 'uppercase' }}>
                Independent Blog Management Permissions
              </strong>
              <button
                type="button"
                className="cms-button cms-button-outline"
                style={{ minHeight: 26, padding: '0 8px', fontSize: 10 }}
                onClick={() => {
                  setBlogPerms(['blog.view', 'blog.create', 'blog.edit', 'blog.draft', 'blog.submit', 'blog.media']);
                  setModules((m) => [...new Set([...m, 'module.blogs'])]);
                  setDirty(true);
                }}
              >
                Preset: Blog Author (No Publish)
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
              {BLOG_PERMISSION_OPTIONS.map((bp) => (
                <label key={bp.code} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--navy)', cursor: 'pointer' }}>
                  <input type="checkbox" checked={blogPerms.includes(bp.code)} onChange={() => toggleBlogPerm(bp.code)} />
                  {bp.label}
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      <div style={{ padding: 14, borderRadius: 8, background: '#f8fafc', border: '1px solid #dbe4ef', marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          <strong style={{ fontSize: 12, color: 'var(--navy)', textTransform: 'uppercase' }}>Page &amp; Section Permission Flags</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button
              type="button"
              className="cms-button cms-button-outline"
              style={{ minHeight: 26, padding: '0 8px', fontSize: 10 }}
              onClick={() => setFlags({ canView: true, canCreate: true, canEdit: true, canDelete: false, canSubmit: true, canApprove: false, canPublish: false })}
            >
              Preset: Editor + Submit
            </button>
            <button
              type="button"
              className="cms-button cms-button-outline"
              style={{ minHeight: 26, padding: '0 8px', fontSize: 10 }}
              onClick={() => setFlags({ canView: true, canCreate: true, canEdit: true, canDelete: false, canSubmit: true, canApprove: true, canPublish: false })}
            >
              Preset: Reviewer
            </button>
            {isAdmin && (
              <button
                type="button"
                className="cms-button cms-button-outline"
                style={{ minHeight: 26, padding: '0 8px', fontSize: 10 }}
                onClick={() => setFlags({ canView: true, canCreate: true, canEdit: true, canDelete: true, canSubmit: true, canApprove: true, canPublish: true })}
              >
                Preset: Full + Direct Publish
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', marginBottom: 12 }}>
          {PERM_FLAGS.map((f) => (
            <label key={f.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: 'var(--navy)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={flags[f.key]}
                onChange={(e) => setFlags((prev) => ({ ...prev, [f.key]: e.target.checked }))}
              />
              {f.label}
            </label>
          ))}
        </div>

        <div className="cms-actions">
          <button type="button" className="cms-button cms-button-outline" disabled={!selectedUserId} onClick={addOrMergeAssignment}>
            Stage Assignment
          </button>
          <button type="button" className="cms-button" disabled={saving || !selectedUserId} onClick={savePermissions}>
            {saving ? 'Saving...' : dirty ? 'Save Permissions *' : 'Save Permissions'}
          </button>
        </div>
      </div>

      <h3 style={{ margin: '0 0 10px', fontSize: 15, color: 'var(--navy)' }}>Permission Summary</h3>
      {loading ? (
        <p className="cms-empty">Loading assignments...</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid #dbe4ef', color: '#475569', fontSize: 11, textTransform: 'uppercase' }}>
                <th style={{ padding: '8px' }}>Scope</th>
                <th style={{ padding: '8px' }}>Target</th>
                {PERM_FLAGS.map((f) => (
                  <th key={f.key} style={{ padding: '8px', textAlign: 'center' }}>
                    {f.label}
                  </th>
                ))}
                <th style={{ padding: '8px' }}>Revoke</th>
              </tr>
            </thead>
            <tbody>
              {assignments.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ padding: 14, color: '#64748b' }}>
                    No assignments configured for this user yet.
                  </td>
                </tr>
              ) : (
                assignments.map((row, idx) => (
                  <tr key={row.id ?? `${row.scope}-${row.pageId ?? row.sectionId ?? row.websiteId}-${idx}`} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '8px' }}>
                      <span className="cms-tag">{row.scope}</span>
                    </td>
                    <td style={{ padding: '8px', fontWeight: 600, color: 'var(--navy)' }}>{describeTarget(row)}</td>
                    {PERM_FLAGS.map((f) => (
                      <td key={f.key} style={{ padding: '8px', textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          aria-label={`${describeTarget(row)} ${f.label}`}
                          checked={Boolean(row[f.key])}
                          onChange={() => toggleRowFlag(idx, f.key)}
                        />
                      </td>
                    ))}
                    <td style={{ padding: '8px' }}>
                      <button
                        type="button"
                        className="cms-button cms-button-outline"
                        style={{ minHeight: 28, padding: '0 10px', fontSize: 10, color: '#991b1b', borderColor: '#fca5a5' }}
                        onClick={() => revokeRow(idx)}
                      >
                        Revoke Permissions
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
      </div>

      {viewModalData && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="view-permissions-modal-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setViewModalData(null);
          }}
          style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 85, padding: 16 }}
          onClick={() => setViewModalData(null)}
        >
          <div className="cms-card" style={{ maxWidth: 640, width: '100%', maxHeight: '85vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 id="view-permissions-modal-title" style={{ margin: 0, color: 'var(--navy)' }}>
                Effective Permissions: {viewModalData.user.name} ({viewModalData.user.role})
              </h3>
              <button type="button" className="cms-button cms-button-outline" style={{ minHeight: 28, padding: '0 10px', fontSize: 10 }} onClick={() => setViewModalData(null)}>
                Close
              </button>
            </div>
            <div style={{ display: 'grid', gap: 12, fontSize: 12 }}>
              <div>
                <strong style={{ display: 'block', marginBottom: 4, color: 'var(--navy)' }}>Modules Enabled</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {viewModalData.modules.length === 0 ? <span style={{ color: '#64748b' }}>None</span> : viewModalData.modules.map((m) => <span key={m} className="cms-tag">{m}</span>)}
                </div>
              </div>
              <div>
                <strong style={{ display: 'block', marginBottom: 4, color: 'var(--navy)' }}>Blog Management Permissions</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {viewModalData.blogPermissions.length === 0 ? <span style={{ color: '#64748b' }}>Blog Management Disabled</span> : viewModalData.blogPermissions.map((b) => <span key={b} className="cms-tag">{b}</span>)}
                </div>
              </div>
              <div>
                <strong style={{ display: 'block', marginBottom: 4, color: 'var(--navy)' }}>Enquiry &amp; Email Permissions</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {viewModalData.emailEnquiryPermissions.length === 0 ? (
                    <span style={{ color: '#64748b' }}>{viewModalData.user.role === 'EMPLOYEE' ? 'Assigned enquiries only (SMTP blocked)' : 'None granted'}</span>
                  ) : (
                    viewModalData.emailEnquiryPermissions.map((e) => <span key={e} className="cms-tag">{e}</span>)
                  )}
                </div>
              </div>
              <div>
                <strong style={{ display: 'block', marginBottom: 4, color: 'var(--navy)' }}>Page &amp; Section Scope Rows ({viewModalData.assignments.length})</strong>
                {viewModalData.assignments.length === 0 ? (
                  <span style={{ color: '#64748b' }}>No page/section assignments.</span>
                ) : (
                  <ul className="cms-list">
                    {viewModalData.assignments.map((a, i) => (
                      <li key={i}>
                        <strong>{describeTarget(a)}</strong>
                        <span className="cms-tag">
                          {[a.canView && 'VIEW', a.canEdit && 'EDIT', a.canSubmit && 'SUBMIT', a.canApprove && 'APPROVE', a.canPublish && 'PUBLISH'].filter(Boolean).join(', ')}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
