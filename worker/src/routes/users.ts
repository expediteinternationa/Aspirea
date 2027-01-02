import {
  BLOG_PERMISSION_CODES,
  EMAIL_ENQUIRY_PERMISSION_CODES,
  MODULE_PERMISSION_CODES,
  getActiveUserPermissionCodes,
  getUserAssignments,
  isGenericAdmin,
  isMainAdmin,
  isSubAdmin,
  type AssignmentInput,
} from '../permissions';
import {
  audit,
  error,
  hashPassword,
  isValidEmail,
  json,
  notify,
  notifyMainAdmins,
  readJson,
  validatePasswordStrength,
} from '../security';
import { ROLES, SCOPES, type Env, type Role, type SessionUser } from '../types';

function canActorProcessRegistration(actor: SessionUser, requestedRole: Role, targetUserId: string): string | null {
  if (targetUserId === actor.id) {
    return 'You cannot approve or reject your own registration.';
  }
  if (isMainAdmin(actor)) {
    return null; // Both Generic Admin and active Registered Admin can approve Admin, Sub-Admin, and Employee registrations.
  }
  if (isSubAdmin(actor)) {
    if (requestedRole === 'EMPLOYEE') return null;
    return 'Sub-Admins can approve or reject Employee registrations only.';
  }
  return 'Employees are not permitted to process registration requests.';
}

async function seedDefaultPermissionsForApprovedUser(
  env: Env,
  userId: string,
  assignedRole: Role,
  grantorId: string,
  now: string,
): Promise<void> {
  const website = await env.DB.prepare(`SELECT id FROM Website LIMIT 1`).first<{ id: string }>();
  const siteId = website?.id ?? 'site-aspirea';
  const perms = await env.DB.prepare(`SELECT id, code FROM Permission`).all<{ id: string; code: string }>();
  const codeToId = new Map((perms.results ?? []).map((p) => [p.code, p.id]));

  const codesToGrant: string[] =
    assignedRole === 'ADMIN'
      ? [...MODULE_PERMISSION_CODES, ...BLOG_PERMISSION_CODES, 'content.view', 'content.create', 'content.edit', 'content.delete', 'content.submit', 'content.approve', 'content.publish', 'media.upload', 'navigation.manage', 'pages.manage', 'users.manage', 'permissions.manage', 'website.maintenance', 'settings.manage', 'versions.rollback', 'audit.view']
      : ['module.dashboard', 'module.activity'];

  const stmts: D1PreparedStatement[] = [];
  for (const code of codesToGrant) {
    const pid = codeToId.get(code);
    if (!pid) continue;
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO UserPermission (id, userId, permissionId, scope, websiteId, pageId, sectionId, grantedById, createdAt)
         VALUES (?, ?, ?, 'GLOBAL', ?, NULL, NULL, ?, ?)`,
      ).bind(crypto.randomUUID(), userId, pid, siteId, grantorId, now),
    );
  }

  if (assignedRole === 'ADMIN') {
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO PageAssignment (
           id, userId, scope, websiteId, pageId, sectionId, assignedById,
           canView, canCreate, canEdit, canDelete, canSubmit, canApprove, canPublish, createdAt, updatedAt
         ) VALUES (?, ?, 'GLOBAL', ?, NULL, NULL, ?, 1, 1, 1, 1, 1, 1, 1, ?, ?)`,
      ).bind(crypto.randomUUID(), userId, siteId, grantorId, now, now),
    );
  }

  if (stmts.length > 0) await env.DB.batch(stmts);
}

export async function handleListUsers(env: Env, actor: SessionUser): Promise<Response> {
  if (!isMainAdmin(actor) && !isSubAdmin(actor)) return error(403, 'Forbidden.');

  const where = isMainAdmin(actor)
    ? `WHERE id != 'user-system'`
    : `WHERE role = 'EMPLOYEE' AND accountStatus IN ('ACTIVE', 'DISABLED', 'SUSPENDED', 'DEACTIVATED') AND id != 'user-system'`;

  const rows = await env.DB.prepare(
    `SELECT id, name, username, email, phone, department, role, isGenericAdmin, disableIdleTimeout, disablePasswordExpiry, requestedRole, accountStatus, active, emailVerified,
            approvedAt, disabledById, disabledAt, disabledUntil, disableReason, createdAt, updatedAt
     FROM User ${where}
     ORDER BY isGenericAdmin DESC, CASE accountStatus WHEN 'PENDING_APPROVAL' THEN 0 WHEN 'ACTIVE' THEN 1 WHEN 'SUSPENDED' THEN 2 WHEN 'DISABLED' THEN 3 WHEN 'DEACTIVATED' THEN 4 ELSE 5 END, createdAt DESC`,
  ).all();

  const historyRows = await env.DB.prepare(
    `SELECT adh.id, adh.userId, adh.disabledById, adh.disabledAt, adh.disabledUntil, adh.reason, adh.status,
            adh.reactivatedById, adh.reactivatedAt, u.name AS disabledByName
     FROM AccountDisableHistory adh
     JOIN User u ON u.id = adh.disabledById
     ORDER BY adh.createdAt DESC LIMIT 200`,
  ).all();

  return json({
    users: rows.results ?? [],
    disableHistory: isMainAdmin(actor)
      ? historyRows.results ?? []
      : (historyRows.results ?? []).filter((h: Record<string, unknown>) =>
          (rows.results ?? []).some((u: Record<string, unknown>) => u.id === h.userId),
        ),
  });
}

export async function handleCreateUser(request: Request, env: Env, actor: SessionUser): Promise<Response> {
  if (!isMainAdmin(actor)) return error(403, 'Only Main Admin can create user accounts directly.');
  const body = await readJson<{
    name?: string;
    username?: string;
    email?: string;
    password?: string;
    role?: Role;
    phone?: string;
    department?: string;
  }>(request);

  const name = (body?.name ?? '').trim();
  const rawUsername = (body?.username ?? '').trim().toLowerCase();
  const email = (body?.email ?? '').trim().toLowerCase();
  const password = body?.password ?? '';
  const role = (body?.role ?? 'EMPLOYEE').toUpperCase() as Role;

  if (!name || !email || !password) return error(400, 'name, email and password are required.');
  if (!isValidEmail(email)) return error(400, 'Invalid email address.');
  const pwErr = validatePasswordStrength(password);
  if (pwErr) return error(400, pwErr);
  if (!ROLES.includes(role) || role === 'ADMIN') {
    return error(400, 'Only EMPLOYEE or SUB_ADMIN accounts can be created directly here.');
  }

  const dup = await env.DB.prepare(`SELECT id FROM User WHERE email = ?`).bind(email).first();
  if (dup) return error(409, 'Email address already registered.');

  const id = crypto.randomUUID();
  const username = rawUsername || `${email.split('@')[0].replace(/[^a-z0-9_-]/g, '') || 'user'}-${id.slice(0, 4)}`;
  if (rawUsername) {
    const dupU = await env.DB.prepare(`SELECT id FROM User WHERE lower(username) = ?`).bind(username).first();
    if (dupU) return error(409, 'Username already taken.');
  }

  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO User (id, name, username, email, passwordHash, phone, department, role, isGenericAdmin, requestedRole, accountStatus, active, emailVerified, approvedById, approvedAt, passwordChangedAt, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'ACTIVE', 1, 1, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      name,
      username,
      email,
      passwordHash,
      body?.phone?.trim() || null,
      body?.department?.trim() || null,
      role,
      role,
      actor.id,
      now,
      now,
      now,
      now,
    )
    .run();

  await seedDefaultPermissionsForApprovedUser(env, id, role, actor.id, now);
  await audit(env, actor.id, 'user.create', 'User', id, { role, email, username }, { newValue: { role, email, accountStatus: 'ACTIVE' } });
  return json({ id, role, accountStatus: 'ACTIVE' }, { status: 201 });
}

export async function handleListRegistrations(request: Request, env: Env, actor: SessionUser): Promise<Response> {
  if (!isMainAdmin(actor) && !isSubAdmin(actor)) return error(403, 'Forbidden.');

  const url = new URL(request.url);
  const statusFilter = (url.searchParams.get('status') ?? 'ALL').toUpperCase();
  const roleFilter = (url.searchParams.get('role') ?? 'ALL').toUpperCase();

  const conditions: string[] = [];
  const binds: unknown[] = [];

  if (isSubAdmin(actor)) {
    conditions.push(`r.requestedRole = 'EMPLOYEE'`);
  } else if (roleFilter !== 'ALL' && ROLES.includes(roleFilter as Role)) {
    conditions.push(`r.requestedRole = ?`);
    binds.push(roleFilter);
  }

  if (statusFilter === 'PENDING' || statusFilter === 'APPROVED' || statusFilter === 'REJECTED') {
    conditions.push(`r.status = ?`);
    binds.push(statusFilter);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const sql = `
    SELECT r.id, r.userId, r.requestedRole, r.status, r.reviewedById, r.reviewerRole,
           r.reviewedAt, r.rejectionReason, r.remarks, r.createdAt,
           u.name AS userName, u.username AS username, u.email AS userEmail, u.phone, u.department, u.accountStatus,
           rev.name AS reviewerName
    FROM RegistrationApproval r
    JOIN User u ON u.id = r.userId
    LEFT JOIN User rev ON rev.id = r.reviewedById
    ${whereClause}
    ORDER BY CASE r.status WHEN 'PENDING' THEN 0 ELSE 1 END, r.createdAt DESC
    LIMIT 250
  `;

  const stmt = binds.length > 0 ? env.DB.prepare(sql).bind(...binds) : env.DB.prepare(sql);
  const rows = await stmt.all();

  return json({ registrations: rows.results ?? [] });
}

export async function handleApproveRegistration(
  request: Request,
  env: Env,
  actor: SessionUser,
  idOrUserId: string,
): Promise<Response> {
  if (!isMainAdmin(actor) && !isSubAdmin(actor)) {
    return error(403, 'Only Admins or authorized Sub-Admins can approve registrations.');
  }

  const body = await readJson<{ role?: string; remarks?: string }>(request);

  const reg = await env.DB.prepare(
    `SELECT r.id, r.userId, r.requestedRole, r.status,
            u.name, u.email, u.role AS currentRole, u.isGenericAdmin, u.accountStatus
     FROM RegistrationApproval r
     JOIN User u ON u.id = r.userId
     WHERE r.id = ? OR (r.userId = ? AND r.status = 'PENDING')
     ORDER BY r.createdAt DESC LIMIT 1`,
  )
    .bind(idOrUserId, idOrUserId)
    .first<{
      id: string;
      userId: string;
      requestedRole: Role;
      status: string;
      name: string;
      email: string;
      currentRole: string;
      isGenericAdmin: number | null;
      accountStatus: string;
    }>();

  if (!reg) {
    // Fallback check for legacy User rows created without RegistrationApproval row
    const targetUser = await env.DB.prepare(
      `SELECT id, name, email, role, isGenericAdmin, requestedRole, accountStatus FROM User WHERE id = ?`,
    )
      .bind(idOrUserId)
      .first<{
        id: string;
        name: string;
        email: string;
        role: string;
        isGenericAdmin: number | null;
        requestedRole: string | null;
        accountStatus: string;
      }>();
    if (!targetUser) return error(404, 'Registration request not found.');
    if (targetUser.isGenericAdmin) return error(403, 'Admin account cannot be altered.');
    if (targetUser.accountStatus !== 'PENDING_APPROVAL') return error(409, 'Only pending registrations can be approved.');

    const fallbackRole = ((targetUser.requestedRole ?? body?.role ?? 'EMPLOYEE').toUpperCase()) as Role;
    const permErr = canActorProcessRegistration(actor, fallbackRole, targetUser.id);
    if (permErr) return error(403, permErr);

    const now = new Date().toISOString();
    const newRegId = crypto.randomUUID();
    const userGuard = await env.DB.prepare(
      `UPDATE User
       SET role = ?, isGenericAdmin = 0, accountStatus = 'ACTIVE', active = 1, approvedById = ?, approvedAt = ?, updatedAt = ?
       WHERE id = ? AND accountStatus = 'PENDING_APPROVAL'`,
    )
      .bind(fallbackRole, actor.id, now, now, targetUser.id)
      .run();

    if ((userGuard.meta?.changes ?? 0) === 0) {
      return error(409, 'Registration request has already been processed.');
    }

    await env.DB.prepare(
      `INSERT INTO RegistrationApproval (id, userId, requestedRole, status, reviewedById, reviewerRole, reviewedAt, remarks, createdAt)
       VALUES (?, ?, ?, 'APPROVED', ?, ?, ?, ?, ?)`,
    )
      .bind(newRegId, targetUser.id, fallbackRole, actor.id, isGenericAdmin(actor) ? 'ADMIN' : actor.role, now, body?.remarks?.trim() || null, now)
      .run();

    await seedDefaultPermissionsForApprovedUser(env, targetUser.id, fallbackRole, actor.id, now);
    await notify(
      env,
      targetUser.id,
      'REGISTRATION_APPROVED',
      'Registration approved',
      `Your registration as ${fallbackRole} has been approved by ${actor.name}. You may now sign in.`,
      newRegId,
      'RegistrationApproval',
    );
    await audit(
      env,
      actor.id,
      'registration.approve',
      'RegistrationApproval',
      newRegId,
      { userId: targetUser.id, approvedRole: fallbackRole },
      { eventType: 'Approval', module: 'Registration', previousValue: { status: 'PENDING' }, newValue: { status: 'APPROVED', role: fallbackRole } },
    );
    return json({ ok: true, registrationId: newRegId, role: fallbackRole, accountStatus: 'ACTIVE' });
  }

  if (reg.isGenericAdmin) return error(403, 'Admin account cannot be modified.');

  if (body?.role && body.role.trim().toUpperCase() !== reg.requestedRole) {
    return error(400, `Cannot change requested role during approval (requested: ${reg.requestedRole}).`);
  }

  const errMsg = canActorProcessRegistration(actor, reg.requestedRole, reg.userId);
  if (errMsg) return error(403, errMsg);

  if (reg.status !== 'PENDING' || reg.accountStatus !== 'PENDING_APPROVAL') {
    return error(409, 'This registration request has already been processed.');
  }

  const now = new Date().toISOString();
  const approverLabel = isGenericAdmin(actor) ? 'ADMIN' : actor.role === 'ADMIN' ? 'REGISTERED_ADMIN' : actor.role;
  const remarks = body?.remarks?.trim() || null;

  // Atomic conditional guard prevents concurrent duplicate approvals
  const regGuard = await env.DB.prepare(
    `UPDATE RegistrationApproval
     SET status = 'APPROVED', reviewedById = ?, reviewerRole = ?, reviewedAt = ?, remarks = ?
     WHERE id = ? AND status = 'PENDING'`,
  )
    .bind(actor.id, approverLabel, now, remarks, reg.id)
    .run();

  if ((regGuard.meta?.changes ?? 0) === 0) {
    return error(409, 'This registration request has already been processed by another approver.');
  }

  await env.DB.prepare(
    `UPDATE User
     SET role = ?, isGenericAdmin = 0, accountStatus = 'ACTIVE', active = 1, approvedById = ?, approvedAt = ?, updatedAt = ?
     WHERE id = ?`,
  )
    .bind(reg.requestedRole, actor.id, now, now, reg.userId)
    .run();

  await seedDefaultPermissionsForApprovedUser(env, reg.userId, reg.requestedRole, actor.id, now);

  await notify(
    env,
    reg.userId,
    'REGISTRATION_APPROVED',
    'Registration approved',
    `Your registration as ${reg.requestedRole} has been approved by ${actor.name}. You can now sign in at ${reg.requestedRole === 'ADMIN' ? '/admin' : '/cmsaspirea'}.`,
    reg.id,
    'RegistrationApproval',
  );
  await notifyMainAdmins(
    env,
    'REGISTRATION_APPROVED',
    `Registration approved (${reg.requestedRole})`,
    `${actor.name} (${approverLabel}) approved ${reg.name} (${reg.email}) as ${reg.requestedRole}.`,
    reg.id,
    'RegistrationApproval',
    actor.id,
  );
  await audit(
    env,
    actor.id,
    'registration.approve',
    'RegistrationApproval',
    reg.id,
    { userId: reg.userId, requestedRole: reg.requestedRole, approverRole: approverLabel, remarks },
    {
      eventType: 'Approval',
      module: 'Registration',
      previousValue: { status: 'PENDING', accountStatus: 'PENDING_APPROVAL' },
      newValue: { status: 'APPROVED', accountStatus: 'ACTIVE', role: reg.requestedRole },
    },
  );

  return json({ ok: true, registrationId: reg.id, role: reg.requestedRole, accountStatus: 'ACTIVE' });
}

export async function handleRejectRegistration(
  request: Request,
  env: Env,
  actor: SessionUser,
  idOrUserId: string,
): Promise<Response> {
  if (!isMainAdmin(actor) && !isSubAdmin(actor)) {
    return error(403, 'Only Admins or authorized Sub-Admins can reject registrations.');
  }

  const body = await readJson<{ reason?: string; rejectionReason?: string; remarks?: string }>(request);
  const rejectionReason = (body?.rejectionReason ?? body?.reason ?? '').trim() || 'Rejected by approver.';
  const remarks = body?.remarks?.trim() || null;

  const reg = await env.DB.prepare(
    `SELECT r.id, r.userId, r.requestedRole, r.status,
            u.name, u.email, u.isGenericAdmin, u.accountStatus
     FROM RegistrationApproval r
     JOIN User u ON u.id = r.userId
     WHERE r.id = ? OR (r.userId = ? AND r.status = 'PENDING')
     ORDER BY r.createdAt DESC LIMIT 1`,
  )
    .bind(idOrUserId, idOrUserId)
    .first<{
      id: string;
      userId: string;
      requestedRole: Role;
      status: string;
      name: string;
      email: string;
      isGenericAdmin: number | null;
      accountStatus: string;
    }>();

  if (!reg) return error(404, 'Registration request not found.');
  if (reg.isGenericAdmin) return error(403, 'Admin account cannot be modified.');

  const errMsg = canActorProcessRegistration(actor, reg.requestedRole, reg.userId);
  if (errMsg) return error(403, errMsg);

  if (reg.status !== 'PENDING') {
    return error(409, 'This registration request has already been processed.');
  }

  const now = new Date().toISOString();
  const approverLabel = isGenericAdmin(actor) ? 'ADMIN' : actor.role === 'ADMIN' ? 'REGISTERED_ADMIN' : actor.role;

  const regGuard = await env.DB.prepare(
    `UPDATE RegistrationApproval
     SET status = 'REJECTED', reviewedById = ?, reviewerRole = ?, reviewedAt = ?, rejectionReason = ?, remarks = ?
     WHERE id = ? AND status = 'PENDING'`,
  )
    .bind(actor.id, approverLabel, now, rejectionReason, remarks, reg.id)
    .run();

  if ((regGuard.meta?.changes ?? 0) === 0) {
    return error(409, 'This registration request has already been processed by another approver.');
  }

  await env.DB.prepare(`UPDATE User SET accountStatus = 'REJECTED', active = 0, updatedAt = ? WHERE id = ?`)
    .bind(now, reg.userId)
    .run();

  await notifyMainAdmins(
    env,
    'REGISTRATION_REJECTED',
    `Registration rejected (${reg.requestedRole})`,
    `${actor.name} rejected ${reg.name} (${reg.email}). Reason: ${rejectionReason}`,
    reg.id,
    'RegistrationApproval',
    actor.id,
  );
  await audit(
    env,
    actor.id,
    'registration.reject',
    'RegistrationApproval',
    reg.id,
    { userId: reg.userId, requestedRole: reg.requestedRole, rejectionReason, remarks },
    {
      eventType: 'Approval',
      module: 'Registration',
      previousValue: { status: 'PENDING', accountStatus: 'PENDING_APPROVAL' },
      newValue: { status: 'REJECTED', accountStatus: 'REJECTED', rejectionReason },
    },
  );

  return json({ ok: true, registrationId: reg.id, accountStatus: 'REJECTED' });
}

export async function handleApproveUser(request: Request, env: Env, actor: SessionUser, targetId: string): Promise<Response> {
  return handleApproveRegistration(request, env, actor, targetId);
}

export async function handleRejectUser(request: Request, env: Env, actor: SessionUser, targetId: string): Promise<Response> {
  return handleRejectRegistration(request, env, actor, targetId);
}

export async function handleChangeUserRole(request: Request, env: Env, actor: SessionUser, targetId: string, role: Role): Promise<Response> {
  if (!isMainAdmin(actor)) return error(403, 'Only Admins can change user roles.');
  if (targetId === actor.id) return error(400, 'You cannot change your own role.');
  if (!ROLES.includes(role)) return error(400, 'Invalid role.');

  const target = await env.DB.prepare(`SELECT id, name, role, isGenericAdmin FROM User WHERE id = ?`)
    .bind(targetId)
    .first<{ id: string; name: string; role: string; isGenericAdmin: number | null }>();
  if (!target) return error(404, 'User not found.');
  if (target.isGenericAdmin) return error(403, 'Admin authority is protected and cannot be modified.');
  if (target.role === 'ADMIN' && !isGenericAdmin(actor)) {
    return error(403, 'Only Admin can modify another Admin account role.');
  }

  const now = new Date().toISOString();
  await env.DB.prepare(`UPDATE User SET role = ?, isGenericAdmin = 0, updatedAt = ? WHERE id = ?`)
    .bind(role, now, targetId)
    .run();

  await notify(
    env,
    targetId,
    'ROLE_CHANGED',
    'Account role updated',
    `Your CMS role was updated to ${role} by ${actor.name}.`,
    targetId,
    'User',
  );
  await audit(
    env,
    actor.id,
    'user.role_change',
    'User',
    targetId,
    { previousRole: target.role, newRole: role },
    { previousValue: { role: target.role }, newValue: { role } },
  );
  return json({ ok: true, role });
}

export async function handleDisableUser(request: Request, env: Env, actor: SessionUser, targetId: string): Promise<Response> {
  return handleUpdateUserLifecycleStatus(request, env, actor, targetId, 'DISABLED');
}

export async function handleEnableUser(env: Env, actor: SessionUser, targetId: string): Promise<Response> {
  if (!isMainAdmin(actor) && !isSubAdmin(actor)) return error(403, 'Forbidden.');

  const target = await env.DB.prepare(`SELECT id, name, role, isGenericAdmin, accountStatus, disabledById FROM User WHERE id = ?`)
    .bind(targetId)
    .first<{ id: string; name: string; role: string; isGenericAdmin: number | null; accountStatus: string; disabledById: string | null }>();
  if (!target) return error(404, 'User not found.');
  if (target.isGenericAdmin) return error(403, 'Admin authority is protected and cannot be modified.');
  if (target.accountStatus !== 'DISABLED' && target.accountStatus !== 'SUSPENDED' && target.accountStatus !== 'DEACTIVATED') {
    return error(409, 'Only disabled, suspended, or deactivated accounts can be restored.');
  }

  if (isSubAdmin(actor)) {
    if (target.role !== 'EMPLOYEE') return error(403, 'Sub-Admins can only restore Employee accounts.');
    if (target.disabledById) {
      const disabler = await env.DB.prepare(`SELECT role FROM User WHERE id = ?`)
        .bind(target.disabledById)
        .first<{ role: string }>();
      if (disabler?.role === 'ADMIN') {
        return error(403, 'Only Main Admin or Registered Admin can restore an account locked by an Admin.');
      }
    }
  } else if (target.role === 'ADMIN' && !isGenericAdmin(actor)) {
    return error(403, 'Only Admin can restore Registered Admin accounts.');
  }

  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE User
       SET accountStatus = 'ACTIVE', active = 1, disabledById = NULL, disabledAt = NULL, disabledUntil = NULL, disableReason = NULL, updatedAt = ?
       WHERE id = ?`,
    ).bind(now, targetId),
    env.DB.prepare(
      `UPDATE AccountDisableHistory
       SET status = 'REACTIVATED', reactivatedById = ?, reactivatedAt = ?
       WHERE userId = ? AND status = 'DISABLED'`,
    ).bind(actor.id, now, targetId),
  ]);

  await notify(
    env,
    targetId,
    'ACCOUNT_ENABLED',
    'Account re-enabled',
    `Your account has been restored by ${actor.name}. You may sign in again.`,
    targetId,
    'User',
  );
  await notifyMainAdmins(
    env,
    'USER_ENABLED',
    'User account restored',
    `${target.name} (${target.role}) was restored to ACTIVE by ${actor.name}.`,
    targetId,
    'User',
    actor.id,
  );
  await audit(
    env,
    actor.id,
    'user.enable',
    'User',
    targetId,
    { previousStatus: target.accountStatus },
    { previousValue: { accountStatus: target.accountStatus }, newValue: { accountStatus: 'ACTIVE' } },
  );

  return json({ ok: true, accountStatus: 'ACTIVE' });
}

export async function handleUpdateUserLifecycleStatus(
  request: Request,
  env: Env,
  actor: SessionUser,
  targetId: string,
  forcedStatus?: 'DISABLED' | 'SUSPENDED' | 'DEACTIVATED' | 'ACTIVE',
): Promise<Response> {
  if (!isMainAdmin(actor) && !isSubAdmin(actor)) return error(403, 'Forbidden.');
  if (targetId === actor.id) return error(400, 'You cannot change your own account lifecycle status.');

  const body = await readJson<{ status?: string; reason?: string }>(request);
  const nextStatus = (forcedStatus ?? body?.status ?? 'DISABLED').toUpperCase();
  if (nextStatus === 'ACTIVE') {
    return handleEnableUser(env, actor, targetId);
  }
  if (nextStatus !== 'DISABLED' && nextStatus !== 'SUSPENDED' && nextStatus !== 'DEACTIVATED') {
    return error(400, 'Status must be ACTIVE, DISABLED, SUSPENDED, or DEACTIVATED.');
  }

  const target = await env.DB.prepare(`SELECT id, name, role, isGenericAdmin, accountStatus FROM User WHERE id = ?`)
    .bind(targetId)
    .first<{ id: string; name: string; role: string; isGenericAdmin: number | null; accountStatus: string }>();
  if (!target) return error(404, 'User not found.');
  if (target.isGenericAdmin) return error(403, 'Admin authority is protected and cannot be modified.');
  if (target.role === 'ADMIN' && !isGenericAdmin(actor)) {
    return error(403, 'Only Admin can suspend or deactivate a Registered Admin.');
  }
  if (target.accountStatus !== 'ACTIVE') {
    return error(409, 'Only active accounts can be disabled, suspended, or deactivated.');
  }
  if (isSubAdmin(actor) && target.role !== 'EMPLOYEE') {
    return error(403, 'Sub-Admins can only manage Employee accounts.');
  }

  const reason = body?.reason?.trim() || `${nextStatus} by ${actor.name}`;
  const setting = await env.DB.prepare(`SELECT defaultDisableDays FROM AccountDisableSetting LIMIT 1`)
    .first<{ defaultDisableDays: number }>();
  const disableDays = Math.max(1, setting?.defaultDisableDays ?? 5);

  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const disabledUntil = new Date(nowMs + disableDays * 24 * 60 * 60 * 1000).toISOString();
  const historyId = crypto.randomUUID();

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE User
       SET accountStatus = ?, active = 0, disabledById = ?, disabledAt = ?, disabledUntil = ?, disableReason = ?, updatedAt = ?
       WHERE id = ?`,
    ).bind(nextStatus, actor.id, now, disabledUntil, reason, now, targetId),
    env.DB.prepare(
      `INSERT INTO AccountDisableHistory (id, userId, disabledById, disabledAt, disabledUntil, reason, status, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, 'DISABLED', ?)`,
    ).bind(historyId, targetId, actor.id, now, disabledUntil, reason, now),
    env.DB.prepare(`UPDATE Session SET revokedAt = COALESCE(revokedAt, ?) WHERE userId = ?`).bind(now, targetId),
  ]);

  await notify(
    env,
    targetId,
    'ACCOUNT_DISABLED',
    `Account ${nextStatus.toLowerCase()}`,
    `Your account is now ${nextStatus.toLowerCase()} (${reason}). Contact an administrator to restore access.`,
    targetId,
    'User',
  );
  await notifyMainAdmins(
    env,
    'USER_DISABLED',
    `User account ${nextStatus.toLowerCase()}`,
    `${target.name} (${target.role}) was set to ${nextStatus} by ${actor.name}. Reason: ${reason}`,
    targetId,
    'User',
    actor.id,
  );
  await audit(
    env,
    actor.id,
    'user.disable',
    'User',
    targetId,
    { reason, nextStatus, disableDays, disabledUntil },
    { previousValue: { accountStatus: target.accountStatus }, newValue: { accountStatus: nextStatus } },
  );

  return json({ ok: true, accountStatus: nextStatus, disabledUntil, disableDays });
}

export async function handleListAssignments(env: Env, actor: SessionUser, userId?: string | null): Promise<Response> {
  if (!isMainAdmin(actor)) {
    if (userId && userId !== actor.id) {
      return error(403, 'Sub-Admins and Employees cannot view or manage other users’ permissions.');
    }
    const ownRows = await getUserAssignments(env, actor.id);
    return json({ assignments: ownRows });
  }

  if (userId) {
    const target = await env.DB.prepare(`SELECT id FROM User WHERE id = ?`).bind(userId).first();
    if (!target) return error(404, 'User not found.');
    const rows = await getUserAssignments(env, userId);
    return json({ assignments: rows });
  }

  const rows = await env.DB.prepare(
    `SELECT pa.*, u.name AS userName, u.email AS userEmail, u.role AS userRole,
            p.title AS pageTitle, p.slug AS pageSlug, s.sectionKey, s.sectionType
     FROM PageAssignment pa
     JOIN User u ON u.id = pa.userId
     LEFT JOIN Page p ON p.id = pa.pageId
     LEFT JOIN Section s ON s.id = pa.sectionId
     ORDER BY u.name ASC, pa.scope ASC`,
  ).all();
  return json({ assignments: rows.results ?? [] });
}

async function syncUserPermissionsFromAssignments(env: Env, userId: string, grantorId: string): Promise<void> {
  const assignments = await getUserAssignments(env, userId);
  const perms = await env.DB.prepare(`SELECT id, code FROM Permission`).all<{ id: string; code: string }>();
  const codeToId = new Map((perms.results ?? []).map((p) => [p.code, p.id]));
  const now = new Date().toISOString();

  const statements: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE UserPermission
       SET revokedAt = ?, revokedById = ?
       WHERE userId = ? AND revokedAt IS NULL AND permissionId IN (SELECT id FROM Permission WHERE code LIKE 'content.%')`,
    ).bind(now, grantorId, userId),
  ];

  for (const a of assignments) {
    const codes: string[] = [];
    if (a.canView) codes.push('content.view');
    if (a.canCreate) codes.push('content.create');
    if (a.canEdit) codes.push('content.edit');
    if (a.canDelete) codes.push('content.delete');
    if (a.canSubmit) codes.push('content.submit');
    if (a.canApprove) codes.push('content.approve');
    if (a.canPublish) codes.push('content.publish');

    for (const code of codes) {
      const permId = codeToId.get(code);
      if (!permId) continue;
      statements.push(
        env.DB.prepare(
          `INSERT OR IGNORE INTO UserPermission (id, userId, permissionId, scope, websiteId, pageId, sectionId, grantedById, createdAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(crypto.randomUUID(), userId, permId, a.scope, a.websiteId, a.pageId, a.sectionId, grantorId, now),
      );
    }
  }
  await env.DB.batch(statements);
}

async function ensureRequiredModulesIfUnrevoked(
  env: Env,
  userId: string,
  grantorId: string,
  assignments: AssignmentInput[],
): Promise<void> {
  if (assignments.length === 0) return;
  const website = await env.DB.prepare(`SELECT id FROM Website LIMIT 1`).first<{ id: string }>();
  const siteId = website?.id ?? 'site-aspirea';
  const needed = new Set<string>(['module.dashboard', 'module.pages', 'module.section_editor', 'module.drafts', 'module.activity']);
  if (assignments.some((a) => a.canApprove)) needed.add('module.approvals');

  const existingOrRevoked = await env.DB.prepare(
    `SELECT p.code FROM UserPermission up JOIN Permission p ON p.id = up.permissionId WHERE up.userId = ? AND p.code LIKE 'module.%'`,
  ).bind(userId).all<{ code: string }>();
  const touched = new Set((existingOrRevoked.results ?? []).map((r) => r.code));

  const perms = await env.DB.prepare(`SELECT id, code FROM Permission WHERE code LIKE 'module.%'`).all<{ id: string; code: string }>();
  const codeToId = new Map((perms.results ?? []).map((p) => [p.code, p.id]));
  const now = new Date().toISOString();
  const stmts: D1PreparedStatement[] = [];
  for (const code of needed) {
    if (touched.has(code)) continue;
    const pid = codeToId.get(code);
    if (!pid) continue;
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO UserPermission (id, userId, permissionId, scope, websiteId, pageId, sectionId, grantedById, createdAt)
         VALUES (?, ?, ?, 'GLOBAL', ?, NULL, NULL, ?, ?)`,
      ).bind(crypto.randomUUID(), userId, pid, siteId, grantorId, now),
    );
  }
  if (stmts.length > 0) await env.DB.batch(stmts);
}

export async function handleSetAssignments(
  request: Request,
  env: Env,
  actor: SessionUser,
  targetUserId: string,
): Promise<Response> {
  // G.1: Only Generic Admin and Registered Admin can manage user permissions.
  if (!isMainAdmin(actor)) return error(403, 'Only Admin or Registered Admin can manage user permissions.');

  const target = await env.DB.prepare(`SELECT id, name, role, isGenericAdmin FROM User WHERE id = ?`)
    .bind(targetUserId)
    .first<{ id: string; name: string; role: string; isGenericAdmin: number | null }>();
  if (!target) return error(404, 'User not found.');
  if (target.isGenericAdmin) return error(403, 'Admin authority is protected and cannot be modified.');
  if (!isGenericAdmin(actor) && targetUserId === actor.id) {
    return error(403, 'You cannot alter your own permissions.');
  }

  const body = await readJson<{ assignments?: AssignmentInput[] }>(request);
  if (!Array.isArray(body?.assignments)) return error(400, 'assignments array is required.');

  const website = await env.DB.prepare(`SELECT id FROM Website LIMIT 1`).first<{ id: string }>();
  if (!website) return error(500, 'No website row seeded.');

  const prevAssignments = await getUserAssignments(env, targetUserId);
  const dedupedMap = new Map<string, AssignmentInput>();
  for (const a of body.assignments) {
    if (!SCOPES.includes(a.scope)) return error(400, `Invalid scope ${a.scope}.`);
    const item: AssignmentInput = {
      scope: a.scope,
      websiteId: a.scope === 'GLOBAL' ? (a.websiteId || website.id) : null,
      pageId: a.scope === 'PAGE' ? (a.pageId || null) : null,
      sectionId: a.scope === 'SECTION' ? (a.sectionId || null) : null,
      canView: Boolean(a.canView),
      canCreate: Boolean(a.canCreate),
      canEdit: Boolean(a.canEdit),
      canDelete: Boolean(a.canDelete),
      canSubmit: Boolean(a.canSubmit),
      canApprove: Boolean(a.canApprove),
      canPublish: Boolean(a.canPublish),
    };
    const targets = [item.websiteId, item.pageId, item.sectionId].filter(Boolean).length;
    if (targets !== 1) return error(400, 'Exactly one target (websiteId, pageId, or sectionId) is required.');
    const key = `${item.scope}|${item.websiteId ?? ''}|${item.pageId ?? ''}|${item.sectionId ?? ''}`;
    dedupedMap.set(key, item);
  }
  const normalized = [...dedupedMap.values()];

  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [
    env.DB.prepare(`DELETE FROM PageAssignment WHERE userId = ?`).bind(targetUserId),
  ];

  for (const a of normalized) {
    if (!a.canView && !a.canCreate && !a.canEdit && !a.canDelete && !a.canSubmit && !a.canApprove && !a.canPublish) {
      continue;
    }
    statements.push(
      env.DB.prepare(
        `INSERT INTO PageAssignment (id, userId, scope, websiteId, pageId, sectionId, assignedById,
           canView, canCreate, canEdit, canDelete, canSubmit, canApprove, canPublish, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        crypto.randomUUID(),
        targetUserId,
        a.scope,
        a.websiteId ?? null,
        a.pageId ?? null,
        a.sectionId ?? null,
        actor.id,
        a.canView ? 1 : 0,
        a.canCreate ? 1 : 0,
        a.canEdit ? 1 : 0,
        a.canDelete ? 1 : 0,
        a.canSubmit ? 1 : 0,
        a.canApprove ? 1 : 0,
        a.canPublish ? 1 : 0,
        now,
        now,
      ),
    );
  }

  await env.DB.batch(statements);
  await syncUserPermissionsFromAssignments(env, targetUserId, actor.id);
  await ensureRequiredModulesIfUnrevoked(env, targetUserId, actor.id, normalized);

  await notify(
    env,
    targetUserId,
    'PERMISSIONS_ASSIGNED',
    'Permissions updated',
    `Your page and section permissions were updated by ${actor.name}.`,
    targetUserId,
    'User',
  );
  await audit(
    env,
    actor.id,
    'assignments.set',
    'User',
    targetUserId,
    normalized,
    { eventType: 'Permission Management', previousValue: prevAssignments, newValue: normalized },
  );

  return json({ ok: true });
}

export async function handleListUsersPermissionsOverview(env: Env, actor: SessionUser): Promise<Response> {
  if (!isMainAdmin(actor)) return error(403, 'Only Admins can inspect permission overview.');

  const users = await env.DB.prepare(
    `SELECT u.id, u.name, u.username, u.email, u.role, u.isGenericAdmin, u.accountStatus, u.createdAt,
            (SELECT COUNT(*) FROM PageAssignment pa WHERE pa.userId = u.id) AS assignmentCount
     FROM User u
     WHERE u.id != 'user-system'
     ORDER BY u.isGenericAdmin DESC, u.role ASC, u.name ASC`,
  ).all<{
    id: string;
    name: string;
    username: string | null;
    email: string;
    role: Role;
    isGenericAdmin: number | null;
    accountStatus: string;
    createdAt: string;
    assignmentCount: number;
  }>();

  const permRows = await env.DB.prepare(
    `SELECT up.userId, p.code
     FROM UserPermission up
     JOIN Permission p ON p.id = up.permissionId
     WHERE up.revokedAt IS NULL AND (p.code LIKE 'module.%' OR p.code LIKE 'blog.%' OR p.code LIKE 'enquiries.%' OR p.code LIKE 'email.%')`,
  ).all<{ userId: string; code: string }>();

  const modMap = new Map<string, string[]>();
  const blogMap = new Map<string, string[]>();
  const eeMap = new Map<string, string[]>();
  for (const r of permRows.results ?? []) {
    if (r.code.startsWith('module.')) {
      const arr = modMap.get(r.userId) ?? [];
      arr.push(r.code);
      modMap.set(r.userId, arr);
    } else if (r.code.startsWith('blog.')) {
      const arr = blogMap.get(r.userId) ?? [];
      arr.push(r.code);
      blogMap.set(r.userId, arr);
    } else {
      const arr = eeMap.get(r.userId) ?? [];
      arr.push(r.code);
      eeMap.set(r.userId, arr);
    }
  }

  return json({
    users: (users.results ?? []).map((u) => ({
      ...u,
      isGenericAdmin: Boolean(u.isGenericAdmin),
      modules: u.isGenericAdmin ? [...MODULE_PERMISSION_CODES] : (modMap.get(u.id) ?? []),
      blogPermissions: u.isGenericAdmin ? [...BLOG_PERMISSION_CODES] : (blogMap.get(u.id) ?? []),
      emailEnquiryPermissions: u.isGenericAdmin ? [...EMAIL_ENQUIRY_PERMISSION_CODES] : (eeMap.get(u.id) ?? []),
    })),
  });
}

export async function handleGetUserPermissions(env: Env, actor: SessionUser, targetUserId: string): Promise<Response> {
  if (!isMainAdmin(actor)) return error(403, 'Only Admins can inspect user permissions.');
  const target = await env.DB.prepare(
    `SELECT id, name, username, email, role, isGenericAdmin, accountStatus FROM User WHERE id = ?`,
  )
    .bind(targetUserId)
    .first<{ id: string; name: string; username: string | null; email: string; role: Role; isGenericAdmin: number | null; accountStatus: string }>();
  if (!target) return error(404, 'User not found.');

  const active = await getActiveUserPermissionCodes(env, targetUserId);
  const assignments = await getUserAssignments(env, targetUserId);
  const history = await env.DB.prepare(
    `SELECT up.id, p.code, up.scope, up.grantedById, up.createdAt, up.revokedAt, up.revokedById
     FROM UserPermission up
     JOIN Permission p ON p.id = up.permissionId
     WHERE up.userId = ?
     ORDER BY COALESCE(up.revokedAt, up.createdAt) DESC LIMIT 100`,
  )
    .bind(targetUserId)
    .all();

  const modules = target.isGenericAdmin ? [...MODULE_PERMISSION_CODES] : MODULE_PERMISSION_CODES.filter((m) => active.has(m));
  const blogPermissions = target.isGenericAdmin ? [...BLOG_PERMISSION_CODES] : BLOG_PERMISSION_CODES.filter((b) => active.has(b));
  const emailEnquiryPermissions = target.isGenericAdmin
    ? [...EMAIL_ENQUIRY_PERMISSION_CODES]
    : EMAIL_ENQUIRY_PERMISSION_CODES.filter((code) => active.has(code));

  return json({
    user: { ...target, isGenericAdmin: Boolean(target.isGenericAdmin) },
    modules,
    blogPermissions,
    emailEnquiryPermissions,
    assignments,
    history: history.results ?? [],
  });
}

export async function handleSetUserPermissions(
  request: Request,
  env: Env,
  actor: SessionUser,
  targetUserId: string,
): Promise<Response> {
  if (!isMainAdmin(actor)) return error(403, 'Only Admin or Registered Admin can manage user permissions.');

  const target = await env.DB.prepare(`SELECT id, name, role, isGenericAdmin FROM User WHERE id = ?`)
    .bind(targetUserId)
    .first<{ id: string; name: string; role: string; isGenericAdmin: number | null }>();
  if (!target) return error(404, 'User not found.');
  if (target.isGenericAdmin) return error(403, 'Admin authority is protected and cannot be modified.');
  if (!isGenericAdmin(actor) && targetUserId === actor.id) {
    return error(403, 'You cannot alter your own permissions.');
  }
  if (!isGenericAdmin(actor) && target.role === 'ADMIN') {
    return error(403, 'Only Admin can modify another Registered Admin’s permissions.');
  }

  const body = await readJson<{
    modules?: string[];
    blogPermissions?: string[];
    emailEnquiryPermissions?: string[];
    assignments?: AssignmentInput[];
  }>(request);
  if (!body) return error(400, 'Invalid payload.');

  const website = await env.DB.prepare(`SELECT id FROM Website LIMIT 1`).first<{ id: string }>();
  const siteId = website?.id ?? 'site-aspirea';
  const prevActive = await getActiveUserPermissionCodes(env, targetUserId);
  const prevAssignments = await getUserAssignments(env, targetUserId);

  const perms = await env.DB.prepare(`SELECT id, code FROM Permission`).all<{ id: string; code: string }>();
  const codeToId = new Map((perms.results ?? []).map((p) => [p.code, p.id]));
  const now = new Date().toISOString();
  const stmts: D1PreparedStatement[] = [];

  if (Array.isArray(body.modules)) {
    const validMods = new Set(
      body.modules.filter((m) => {
        if (!(MODULE_PERMISSION_CODES as readonly string[]).includes(m)) return false;
        // Defense in depth: Employees can never be granted access to Email Settings / SMTP credentials.
        if (target.role === 'EMPLOYEE' && m === 'module.email_settings') return false;
        return true;
      }),
    );
    for (const modCode of MODULE_PERMISSION_CODES) {
      const pid = codeToId.get(modCode);
      if (!pid) continue;
      if (validMods.has(modCode) && !prevActive.has(modCode)) {
        stmts.push(
          env.DB.prepare(
            `INSERT OR IGNORE INTO UserPermission (id, userId, permissionId, scope, websiteId, pageId, sectionId, grantedById, createdAt)
             VALUES (?, ?, ?, 'GLOBAL', ?, NULL, NULL, ?, ?)`,
          ).bind(crypto.randomUUID(), targetUserId, pid, siteId, actor.id, now),
        );
      } else if (!validMods.has(modCode) && prevActive.has(modCode)) {
        stmts.push(
          env.DB.prepare(
            `UPDATE UserPermission SET revokedAt = ?, revokedById = ? WHERE userId = ? AND permissionId = ? AND revokedAt IS NULL`,
          ).bind(now, actor.id, targetUserId, pid),
        );
      }
    }
  }

  if (Array.isArray(body.emailEnquiryPermissions)) {
    const validEe = new Set(
      body.emailEnquiryPermissions.filter((code) => {
        if (!(EMAIL_ENQUIRY_PERMISSION_CODES as readonly string[]).includes(code)) return false;
        if (target.role === 'EMPLOYEE' && code === 'email.settings.manage') return false;
        return true;
      }),
    );
    for (const eeCode of EMAIL_ENQUIRY_PERMISSION_CODES) {
      const pid = codeToId.get(eeCode);
      if (!pid) continue;
      if (validEe.has(eeCode) && !prevActive.has(eeCode)) {
        stmts.push(
          env.DB.prepare(
            `INSERT OR IGNORE INTO UserPermission (id, userId, permissionId, scope, websiteId, pageId, sectionId, grantedById, createdAt)
             VALUES (?, ?, ?, 'GLOBAL', ?, NULL, NULL, ?, ?)`,
          ).bind(crypto.randomUUID(), targetUserId, pid, siteId, actor.id, now),
        );
      } else if (!validEe.has(eeCode) && prevActive.has(eeCode)) {
        stmts.push(
          env.DB.prepare(
            `UPDATE UserPermission SET revokedAt = ?, revokedById = ? WHERE userId = ? AND permissionId = ? AND revokedAt IS NULL`,
          ).bind(now, actor.id, targetUserId, pid),
        );
      }
    }
  }

  if (Array.isArray(body.blogPermissions)) {
    const validBlogs = new Set(body.blogPermissions.filter((b) => (BLOG_PERMISSION_CODES as readonly string[]).includes(b)));
    // Enable module.blogs automatically if any blog permission granted and caller didn't explicitly omit module.blogs in modules
    if (!Array.isArray(body.modules)) {
      const modBlogId = codeToId.get('module.blogs');
      if (modBlogId) {
        if (validBlogs.size > 0 && !prevActive.has('module.blogs')) {
          stmts.push(
            env.DB.prepare(
              `INSERT OR IGNORE INTO UserPermission (id, userId, permissionId, scope, websiteId, pageId, sectionId, grantedById, createdAt)
               VALUES (?, ?, ?, 'GLOBAL', ?, NULL, NULL, ?, ?)`,
            ).bind(crypto.randomUUID(), targetUserId, modBlogId, siteId, actor.id, now),
          );
        } else if (validBlogs.size === 0 && prevActive.has('module.blogs')) {
          stmts.push(
            env.DB.prepare(
              `UPDATE UserPermission SET revokedAt = ?, revokedById = ? WHERE userId = ? AND permissionId = ? AND revokedAt IS NULL`,
            ).bind(now, actor.id, targetUserId, modBlogId),
          );
        }
      }
    }
    for (const bCode of BLOG_PERMISSION_CODES) {
      const pid = codeToId.get(bCode);
      if (!pid) continue;
      if (validBlogs.has(bCode) && !prevActive.has(bCode)) {
        stmts.push(
          env.DB.prepare(
            `INSERT OR IGNORE INTO UserPermission (id, userId, permissionId, scope, websiteId, pageId, sectionId, grantedById, createdAt)
             VALUES (?, ?, ?, 'GLOBAL', ?, NULL, NULL, ?, ?)`,
          ).bind(crypto.randomUUID(), targetUserId, pid, siteId, actor.id, now),
        );
      } else if (!validBlogs.has(bCode) && prevActive.has(bCode)) {
        stmts.push(
          env.DB.prepare(
            `UPDATE UserPermission SET revokedAt = ?, revokedById = ? WHERE userId = ? AND permissionId = ? AND revokedAt IS NULL`,
          ).bind(now, actor.id, targetUserId, pid),
        );
      }
    }
  }

  if (stmts.length > 0) await env.DB.batch(stmts);

  if (Array.isArray(body.assignments)) {
    const dedupedMap = new Map<string, AssignmentInput>();
    for (const a of body.assignments) {
      if (!SCOPES.includes(a.scope)) return error(400, `Invalid scope ${a.scope}.`);
      const item: AssignmentInput = {
        scope: a.scope,
        websiteId: a.scope === 'GLOBAL' ? (a.websiteId || siteId) : null,
        pageId: a.scope === 'PAGE' ? (a.pageId || null) : null,
        sectionId: a.scope === 'SECTION' ? (a.sectionId || null) : null,
        canView: Boolean(a.canView),
        canCreate: Boolean(a.canCreate),
        canEdit: Boolean(a.canEdit),
        canDelete: Boolean(a.canDelete),
        canSubmit: Boolean(a.canSubmit),
        canApprove: Boolean(a.canApprove),
        canPublish: Boolean(a.canPublish),
      };
      const key = `${item.scope}|${item.websiteId ?? ''}|${item.pageId ?? ''}|${item.sectionId ?? ''}`;
      dedupedMap.set(key, item);
    }
    const normalized = [...dedupedMap.values()];
    const aStmts: D1PreparedStatement[] = [env.DB.prepare(`DELETE FROM PageAssignment WHERE userId = ?`).bind(targetUserId)];
    for (const a of normalized) {
      if (!a.canView && !a.canCreate && !a.canEdit && !a.canDelete && !a.canSubmit && !a.canApprove && !a.canPublish) continue;
      aStmts.push(
        env.DB.prepare(
          `INSERT INTO PageAssignment (id, userId, scope, websiteId, pageId, sectionId, assignedById,
             canView, canCreate, canEdit, canDelete, canSubmit, canApprove, canPublish, createdAt, updatedAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          crypto.randomUUID(),
          targetUserId,
          a.scope,
          a.websiteId ?? null,
          a.pageId ?? null,
          a.sectionId ?? null,
          actor.id,
          a.canView ? 1 : 0,
          a.canCreate ? 1 : 0,
          a.canEdit ? 1 : 0,
          a.canDelete ? 1 : 0,
          a.canSubmit ? 1 : 0,
          a.canApprove ? 1 : 0,
          a.canPublish ? 1 : 0,
          now,
          now,
        ),
      );
    }
    await env.DB.batch(aStmts);
    await syncUserPermissionsFromAssignments(env, targetUserId, actor.id);
  }

  await notify(
    env,
    targetUserId,
    'PERMISSIONS_UPDATED',
    'Permissions updated',
    `Your module, blog, and page permissions were updated by ${actor.name}.`,
    targetUserId,
    'User',
  );
  await audit(
    env,
    actor.id,
    'permissions.update',
    'User',
    targetUserId,
    { modules: body.modules, blogPermissions: body.blogPermissions, assignmentCount: body.assignments?.length },
    {
      eventType: 'Permission Management',
      previousValue: { permissions: [...prevActive], assignments: prevAssignments },
      newValue: { modules: body.modules, blogPermissions: body.blogPermissions, assignments: body.assignments },
    },
  );

  return json({ ok: true });
}

export async function handleRevokeAllUserPermissions(env: Env, actor: SessionUser, targetUserId: string): Promise<Response> {
  if (!isMainAdmin(actor)) return error(403, 'Only Admin or Registered Admin can revoke user permissions.');
  const target = await env.DB.prepare(`SELECT id, name, role, isGenericAdmin FROM User WHERE id = ?`)
    .bind(targetUserId)
    .first<{ id: string; name: string; role: string; isGenericAdmin: number | null }>();
  if (!target) return error(404, 'User not found.');
  if (target.isGenericAdmin) return error(403, 'Admin authority is protected and cannot be revoked.');
  if (!isGenericAdmin(actor) && targetUserId === actor.id) return error(403, 'Cannot revoke your own permissions.');
  if (!isGenericAdmin(actor) && target.role === 'ADMIN') {
    return error(403, 'Only Admin can revoke another Registered Admin’s permissions.');
  }

  const prevActive = [...(await getActiveUserPermissionCodes(env, targetUserId))];
  const prevAssignments = await getUserAssignments(env, targetUserId);
  const now = new Date().toISOString();

  // Revoke permissions without deleting existing published website content or user drafts (G.8)
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE UserPermission SET revokedAt = ?, revokedById = ? WHERE userId = ? AND revokedAt IS NULL`,
    ).bind(now, actor.id, targetUserId),
    env.DB.prepare(`DELETE FROM PageAssignment WHERE userId = ?`).bind(targetUserId),
  ]);

  await notify(
    env,
    targetUserId,
    'PERMISSIONS_REVOKED',
    'Permissions revoked',
    `Your dashboard content and blog permissions were revoked by ${actor.name}. Existing published content and saved drafts remain preserved.`,
    targetUserId,
    'User',
  );
  await audit(
    env,
    actor.id,
    'permissions.revoke_all',
    'User',
    targetUserId,
    { targetUser: target.name },
    {
      eventType: 'Permission Management',
      previousValue: { permissions: prevActive, assignments: prevAssignments },
      newValue: { permissions: [], assignments: [] },
    },
  );

  return json({ ok: true });
}
