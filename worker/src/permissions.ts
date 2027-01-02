import { notify } from './security';
import type { AssignmentRecord, Env, SessionUser } from './types';

export const MODULE_PERMISSION_CODES = [
  'module.dashboard',
  'module.pages',
  'module.section_editor',
  'module.media',
  'module.blogs',
  'module.drafts',
  'module.activity',
  'module.approvals',
  'module.enquiries',
  'module.email_settings',
  'module.logs',
] as const;

export const EMAIL_ENQUIRY_PERMISSION_CODES = [
  'enquiries.view',
  'enquiries.manage',
  'enquiries.assign',
  'email.settings.manage',
] as const;

export const BLOG_PERMISSION_CODES = [
  'blog.view',
  'blog.create',
  'blog.edit',
  'blog.draft',
  'blog.submit',
  'blog.approve',
  'blog.publish',
  'blog.delete',
  'blog.categories',
  'blog.media',
] as const;

export const PERMISSIONS = [
  'content.view',
  'content.create',
  'content.edit',
  'content.delete',
  'content.submit',
  'content.publish',
  'content.approve',
  'media.upload',
  'navigation.manage',
  'pages.manage',
  'users.manage',
  'permissions.manage',
  'website.maintenance',
  'settings.manage',
  'versions.rollback',
  'audit.view',
  ...EMAIL_ENQUIRY_PERMISSION_CODES,
  ...BLOG_PERMISSION_CODES,
  ...MODULE_PERMISSION_CODES,
] as const;

export type PermissionCode = (typeof PERMISSIONS)[number];

export function isGenericAdmin(user: SessionUser): boolean {
  return user.role === 'ADMIN' && Boolean(user.isGenericAdmin);
}

export function isMainAdmin(user: SessionUser): boolean {
  return user.role === 'ADMIN';
}

export function isSubAdmin(user: SessionUser): boolean {
  return user.role === 'SUB_ADMIN';
}

export async function getActiveUserPermissionCodes(env: Env, userId: string): Promise<Set<string>> {
  const rows = await env.DB.prepare(
    `SELECT p.code
     FROM UserPermission up
     JOIN Permission p ON p.id = up.permissionId
     WHERE up.userId = ? AND up.revokedAt IS NULL`,
  )
    .bind(userId)
    .all<{ code: string }>();
  return new Set((rows.results ?? []).map((r) => r.code));
}

export async function hasModuleAccess(env: Env, user: SessionUser, moduleCode: (typeof MODULE_PERMISSION_CODES)[number]): Promise<boolean> {
  if (isGenericAdmin(user)) return true;
  const activeCodes = await getActiveUserPermissionCodes(env, user.id);
  if (activeCodes.has(moduleCode)) return true;
  // Backward compatibility: if a Registered Admin has not yet had explicit module rows populated/revoked
  if (isMainAdmin(user)) {
    const hasAnyModRow = await env.DB.prepare(
      `SELECT 1 AS hit
       FROM UserPermission up
       JOIN Permission p ON p.id = up.permissionId
       WHERE up.userId = ? AND p.code LIKE 'module.%' LIMIT 1`,
    )
      .bind(user.id)
      .first();
    if (!hasAnyModRow) return true;
  }
  return false;
}

export async function getUserAssignments(env: Env, userId: string): Promise<AssignmentRecord[]> {
  const rows = await env.DB.prepare(
    `SELECT id, userId, scope, websiteId, pageId, sectionId, assignedById,
            canView, canCreate, canEdit, canDelete, canSubmit, canApprove, canPublish,
            createdAt, updatedAt
     FROM PageAssignment WHERE userId = ?`,
  )
    .bind(userId)
    .all<AssignmentRecord>();
  return rows.results ?? [];
}

function assignmentMatchesTarget(
  row: AssignmentRecord,
  target: { websiteId?: string; pageId?: string; sectionId?: string },
): boolean {
  if (row.scope === 'GLOBAL') return true;
  if (target.sectionId && row.scope === 'SECTION' && row.sectionId === target.sectionId) return true;
  if (target.pageId && row.scope === 'PAGE' && row.pageId === target.pageId) return true;
  return false;
}

function assignmentGrantsCode(row: AssignmentRecord, code: string): boolean {
  switch (code) {
    case 'content.view':
    case 'blog.view':
      return Boolean(row.canView || row.canEdit || row.canCreate || row.canSubmit || row.canApprove || row.canPublish);
    case 'content.create':
    case 'blog.create':
      return Boolean(row.canCreate);
    case 'content.edit':
    case 'blog.edit':
      return Boolean(row.canEdit);
    case 'content.delete':
    case 'blog.delete':
      return Boolean(row.canDelete);
    case 'content.submit':
    case 'blog.submit':
      return Boolean(row.canSubmit);
    case 'content.approve':
    case 'blog.approve':
      return Boolean(row.canApprove);
    case 'content.publish':
    case 'blog.publish':
      return Boolean(row.canPublish);
    default:
      return false;
  }
}

export async function hasPermission(
  env: Env,
  user: SessionUser,
  code: string,
  target: { websiteId?: string; pageId?: string; sectionId?: string } = {},
): Promise<boolean> {
  if (isGenericAdmin(user)) return true;

  // Enforce module-level inheritance before evaluating page/section grants (G.7)
  if (code === 'content.approve') {
    const hasApproveModule = (await hasModuleAccess(env, user, 'module.approvals')) || (await hasModuleAccess(env, user, 'module.pages'));
    if (!hasApproveModule && !isMainAdmin(user)) return false;
    if (isMainAdmin(user) && !(await hasModuleAccess(env, user, 'module.approvals'))) return false;
  } else if (code === 'content.view') {
    const okViewMod = (await hasModuleAccess(env, user, 'module.pages')) || (await hasModuleAccess(env, user, 'module.drafts'));
    if (!okViewMod) return false;
  } else if (code.startsWith('content.')) {
    const okPages = await hasModuleAccess(env, user, 'module.pages');
    const okEditor = await hasModuleAccess(env, user, 'module.section_editor');
    if (!okPages || !okEditor) return false;
  }

  if (isMainAdmin(user)) {
    // Registered Admin: verify if explicitly scoped via PageAssignment or UserPermission; otherwise full global scope
    const hasExplicitScope = await env.DB.prepare(
      `SELECT 1 FROM PageAssignment WHERE userId = ? LIMIT 1`,
    ).bind(user.id).first();
    if (!hasExplicitScope) return true;
  }

  const assignments = await getUserAssignments(env, user.id);
  if (assignments.some((r) => assignmentMatchesTarget(r, target) && assignmentGrantsCode(r, code))) {
    return true;
  }

  const legacy = await env.DB.prepare(
    `SELECT up.scope, up.websiteId, up.pageId, up.sectionId
     FROM UserPermission up
     JOIN Permission p ON p.id = up.permissionId
     WHERE up.userId = ? AND p.code = ? AND up.revokedAt IS NULL`,
  )
    .bind(user.id, code)
    .all<{ scope: string; websiteId: string | null; pageId: string | null; sectionId: string | null }>();

  const rows = legacy.results ?? [];
  if (rows.some((r) => r.scope === 'GLOBAL')) return true;
  if (target.sectionId && rows.some((r) => r.scope === 'SECTION' && r.sectionId === target.sectionId)) return true;
  if (target.pageId && rows.some((r) => r.scope === 'PAGE' && r.pageId === target.pageId)) return true;
  return false;
}

export async function hasBlogPermission(
  env: Env,
  user: SessionUser,
  action: 'view' | 'create' | 'edit' | 'draft' | 'delete' | 'submit' | 'approve' | 'publish' | 'categories' | 'media',
): Promise<boolean> {
  if (isGenericAdmin(user)) return true;
  if (!(await hasModuleAccess(env, user, 'module.blogs'))) return false;

  const activeCodes = await getActiveUserPermissionCodes(env, user.id);
  if (activeCodes.has(`blog.${action}`)) return true;

  // Backward compatibility if a Registered Admin has module.blogs enabled without stripped granular grants
  if (isMainAdmin(user)) {
    const anyBlogRow = await env.DB.prepare(
      `SELECT 1 FROM UserPermission up JOIN Permission p ON p.id = up.permissionId WHERE up.userId = ? AND p.code LIKE 'blog.%' LIMIT 1`,
    ).bind(user.id).first();
    if (!anyBlogRow) return true;
  }

  return false;
}

export async function hasAnyBlogScope(
  env: Env,
  user: SessionUser,
  action: 'view' | 'create' | 'edit' | 'draft' | 'delete' | 'submit' | 'approve' | 'publish' | 'categories' | 'media',
): Promise<boolean> {
  return hasBlogPermission(env, user, action);
}

export async function canAccessEmailSettings(env: Env, user: SessionUser): Promise<boolean> {
  if (user.role === 'EMPLOYEE') return false;
  if (isMainAdmin(user)) return true;
  if (!isSubAdmin(user)) return false;
  const active = await getActiveUserPermissionCodes(env, user.id);
  return active.has('module.email_settings') || active.has('email.settings.manage');
}

export async function getEnquiryAccess(
  env: Env,
  user: SessionUser,
): Promise<{
  canView: boolean;
  assignedOnly: boolean;
  canManage: boolean;
  canAssign: boolean;
  canRetryEmail: boolean;
  canExport: boolean;
}> {
  if (isMainAdmin(user)) {
    return {
      canView: true,
      assignedOnly: false,
      canManage: true,
      canAssign: true,
      canRetryEmail: true,
      canExport: true,
    };
  }
  if (isSubAdmin(user)) {
    const active = await getActiveUserPermissionCodes(env, user.id);
    const hasView =
      active.has('module.enquiries') ||
      active.has('enquiries.view') ||
      active.has('enquiries.manage') ||
      active.has('enquiries.assign');
    const canManage = active.has('enquiries.manage');
    const canAssign = active.has('enquiries.assign');
    return {
      canView: hasView,
      assignedOnly: false,
      canManage,
      canAssign,
      canRetryEmail: canManage,
      canExport: hasView,
    };
  }
  // Employees may view & update status/notes strictly on enquiries assigned to them; never access SMTP credentials or all enquiries.
  return {
    canView: user.role === 'EMPLOYEE',
    assignedOnly: true,
    canManage: false,
    canAssign: false,
    canRetryEmail: false,
    canExport: false,
  };
}

export async function notifySubAdminsForContent(
  env: Env,
  pageId: string,
  sectionId: string,
  type: string,
  title: string,
  message: string,
  referenceId?: string | null,
  referenceType?: string | null,
  excludeUserId?: string | null,
): Promise<void> {
  const subs = await env.DB.prepare(
    `SELECT DISTINCT u.id
     FROM User u
     JOIN PageAssignment pa ON pa.userId = u.id
     WHERE u.role = 'SUB_ADMIN' AND u.active = 1 AND u.accountStatus = 'ACTIVE'
       AND pa.canApprove = 1
       AND (pa.scope = 'GLOBAL' OR (pa.scope = 'PAGE' AND pa.pageId = ?) OR (pa.scope = 'SECTION' AND pa.sectionId = ?))`,
  )
    .bind(pageId, sectionId)
    .all<{ id: string }>();

  for (const s of subs.results ?? []) {
    if (s.id !== excludeUserId) {
      await notify(env, s.id, type, title, message, referenceId, referenceType);
    }
  }
}

export async function notifySubAdminsForBlog(
  env: Env,
  type: string,
  title: string,
  message: string,
  referenceId?: string | null,
  referenceType?: string | null,
  excludeUserId?: string | null,
): Promise<void> {
  const subs = await env.DB.prepare(
    `SELECT DISTINCT u.id
     FROM User u
     LEFT JOIN PageAssignment pa ON pa.userId = u.id
     LEFT JOIN Page p ON p.id = pa.pageId
     LEFT JOIN UserPermission up ON up.userId = u.id
     LEFT JOIN Permission perm ON perm.id = up.permissionId
     WHERE u.role = 'SUB_ADMIN' AND u.active = 1 AND u.accountStatus = 'ACTIVE'
       AND (
         (pa.canApprove = 1 AND (pa.scope = 'GLOBAL' OR p.slug = 'news-room'))
         OR perm.code = 'blog.approve'
       )`,
  ).all<{ id: string }>();

  for (const s of subs.results ?? []) {
    if (s.id !== excludeUserId) {
      await notify(env, s.id, type, title, message, referenceId, referenceType);
    }
  }
}

export type AssignmentInput = {
  scope: 'GLOBAL' | 'PAGE' | 'SECTION';
  websiteId?: string | null;
  pageId?: string | null;
  sectionId?: string | null;
  canView?: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canSubmit?: boolean;
  canApprove?: boolean;
  canPublish?: boolean;
};

/**
 * Checks whether a SUB_ADMIN has delegated authority to grant every requested permission.
 */
export async function getEffectivePermissionsSummary(env: Env, user: SessionUser) {
  if (isGenericAdmin(user)) {
    return {
      modules: [...MODULE_PERMISSION_CODES],
      blogPermissions: [...BLOG_PERMISSION_CODES],
      emailEnquiryPermissions: [...EMAIL_ENQUIRY_PERMISSION_CODES],
      canApproveRegistrations: true,
      canApproveAdminRegistrations: true,
      canApproveSubAdminRegistrations: true,
      canApproveEmployeeRegistrations: true,
      canManagePermissions: true,
      canManageUsers: true,
      canAccessEmailSettings: true,
    };
  }
  const active = await getActiveUserPermissionCodes(env, user.id);
  const modules: string[] = [];
  for (const mod of MODULE_PERMISSION_CODES) {
    if (mod === 'module.email_settings' && user.role === 'EMPLOYEE') continue;
    if (await hasModuleAccess(env, user, mod)) modules.push(mod);
  }
  const blogPermissions: string[] = [];
  for (const bp of BLOG_PERMISSION_CODES) {
    const action = bp.slice('blog.'.length) as 'view' | 'create' | 'edit' | 'draft' | 'delete' | 'submit' | 'approve' | 'publish' | 'categories' | 'media';
    if (await hasBlogPermission(env, user, action)) blogPermissions.push(bp);
  }
  const emailEnquiryPermissions = EMAIL_ENQUIRY_PERMISSION_CODES.filter((code) => {
    if (user.role === 'EMPLOYEE') return false;
    return isMainAdmin(user) || active.has(code);
  });
  const canEmailSettings = await canAccessEmailSettings(env, user);

  if (isMainAdmin(user)) {
    return {
      modules,
      blogPermissions,
      emailEnquiryPermissions: [...EMAIL_ENQUIRY_PERMISSION_CODES],
      canApproveRegistrations: true,
      canApproveAdminRegistrations: true,
      canApproveSubAdminRegistrations: true,
      canApproveEmployeeRegistrations: true,
      canManagePermissions: true,
      canManageUsers: true,
      canAccessEmailSettings: canEmailSettings,
    };
  }
  const resolvedModules = modules.length > 0 ? modules : ['module.dashboard', 'module.activity'];
  if (user.role === 'EMPLOYEE' && !resolvedModules.includes('module.enquiries')) {
    resolvedModules.push('module.enquiries');
  }
  return {
    modules: resolvedModules,
    blogPermissions,
    emailEnquiryPermissions,
    canApproveRegistrations: isSubAdmin(user),
    canApproveAdminRegistrations: false,
    canApproveSubAdminRegistrations: false,
    canApproveEmployeeRegistrations: isSubAdmin(user),
    canManagePermissions: false,
    canManageUsers: isSubAdmin(user),
    canAccessEmailSettings: canEmailSettings,
    hasExplicitModuleGrants: active.size > 0,
  };
}

export async function validateSubAdminGrantSubset(
  env: Env,
  subAdmin: SessionUser,
  grants: AssignmentInput[],
): Promise<string | null> {
  if (isMainAdmin(subAdmin)) return null;
  if (!isSubAdmin(subAdmin)) return 'Only Main Admin or Sub-Admin can assign pages.';

  const own = await getUserAssignments(env, subAdmin.id);
  if (own.length === 0) return 'You have no delegated scope to assign.';

  for (const g of grants) {
    // Resolve parent pageId when assigning a SECTION so PAGE-level Sub-Admin delegation covers child sections.
    let targetPageId = g.pageId ?? undefined;
    if (g.scope === 'SECTION' && g.sectionId && !targetPageId) {
      const sec = await env.DB.prepare(`SELECT pageId FROM Section WHERE id = ?`).bind(g.sectionId).first<{ pageId: string }>();
      targetPageId = sec?.pageId;
    }

    const covering = own.filter((r) => {
      if (r.scope === 'GLOBAL') return true;
      if (g.scope === 'PAGE' && r.scope === 'PAGE' && r.pageId === g.pageId) return true;
      if (g.scope === 'SECTION') {
        if (r.scope === 'SECTION' && r.sectionId === g.sectionId) return true;
        if (r.scope === 'PAGE' && targetPageId && r.pageId === targetPageId) return true;
      }
      return false;
    });

    if (covering.length === 0) {
      return 'Sub-Admins can only assign pages or sections delegated by Main Admin.';
    }

    const merged = covering.reduce(
      (acc, r) => ({
        canView: acc.canView || Boolean(r.canView),
        canCreate: acc.canCreate || Boolean(r.canCreate),
        canEdit: acc.canEdit || Boolean(r.canEdit),
        canDelete: acc.canDelete || Boolean(r.canDelete),
        canSubmit: acc.canSubmit || Boolean(r.canSubmit),
        canApprove: acc.canApprove || Boolean(r.canApprove),
        canPublish: acc.canPublish || Boolean(r.canPublish),
      }),
      { canView: false, canCreate: false, canEdit: false, canDelete: false, canSubmit: false, canApprove: false, canPublish: false },
    );

    if (
      (g.canView && !merged.canView) ||
      (g.canCreate && !merged.canCreate) ||
      (g.canEdit && !merged.canEdit) ||
      (g.canDelete && !merged.canDelete) ||
      (g.canSubmit && !merged.canSubmit) ||
      (g.canApprove && !merged.canApprove) ||
      (g.canPublish && !merged.canPublish)
    ) {
      return 'Sub-Admins cannot grant permissions greater than those delegated by Main Admin.';
    }
  }

  return null;
}

export async function getSubAdminVisiblePageIds(env: Env, subAdminId: string): Promise<Set<string> | 'ALL'> {
  const assignments = await getUserAssignments(env, subAdminId);
  if (assignments.some((a) => a.scope === 'GLOBAL')) return 'ALL';
  const ids = new Set<string>();
  for (const a of assignments) {
    if (a.pageId) ids.add(a.pageId);
    if (a.sectionId) {
      const sec = await env.DB.prepare(`SELECT pageId FROM Section WHERE id = ?`).bind(a.sectionId).first<{ pageId: string }>();
      if (sec?.pageId) ids.add(sec.pageId);
    }
  }
  return ids;
}
