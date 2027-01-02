import { sendPasswordResetEmail } from '../email';
import { getEffectivePermissionsSummary } from '../permissions';
import {
  audit,
  checkRateLimit,
  clientIp,
  cookieHeader,
  currentAuth,
  EMAIL_VERIFY_TTL_MS,
  error,
  getSecurityPolicy,
  hashPassword,
  isLoopbackHost,
  isValidEmail,
  json,
  notifyActiveSubAdmins,
  notifyMainAdmins,
  PASSWORD_RESET_TTL_MS,
  randomToken,
  readJson,
  SESSION_TTL_DEFAULT,
  SESSION_TTL_REMEMBER,
  sessionTokenHash,
  sha256Hex,
  validatePasswordStrength,
  verifyCsrf,
  verifyPassword,
} from '../security';
import { ROLES, type AuthContext, type Env, type Role, type SessionUser } from '../types';

export async function handleRegister(request: Request, env: Env): Promise<Response> {
  const body = await readJson<{
    name?: string;
    username?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
    requestedRole?: string;
    phone?: string;
    department?: string;
  }>(request);

  const name = (body?.name ?? '').trim();
  const rawUsername = (body?.username ?? '').trim().toLowerCase();
  const email = (body?.email ?? '').trim().toLowerCase();
  const password = body?.password ?? '';
  const confirmPassword = body?.confirmPassword ?? '';
  const requestedRoleRaw = (body?.requestedRole ?? 'EMPLOYEE').trim().toUpperCase();
  const phone = (body?.phone ?? '').trim() || null;
  const department = (body?.department ?? '').trim() || null;

  const ip = clientIp(request);
  const rate = await checkRateLimit(env, `reg:${ip}`, 15, 900);
  if (!rate.allowed) return error(429, `Too many registration attempts. Try again in ${rate.retryAfter}s.`);

  if (!name || name.length < 2) return error(400, 'Full name is required.');
  if (!ROLES.includes(requestedRoleRaw as Role)) {
    return error(400, 'Requested role must be Admin, Sub-Admin, or Employee.');
  }
  const requestedRole = requestedRoleRaw as Role;

  if (rawUsername && !/^[a-z0-9_.-]{3,40}$/.test(rawUsername)) {
    return error(400, 'Username must be 3-40 lowercase letters, digits, underscores, dots, or hyphens.');
  }
  if (!isValidEmail(email)) return error(400, 'Please enter a valid email address.');
  const pwErr = validatePasswordStrength(password);
  if (pwErr) return error(400, pwErr);
  if (password !== confirmPassword) return error(400, 'Password and confirmation do not match.');

  const existing = await env.DB.prepare(`SELECT id FROM User WHERE email = ?`).bind(email).first();
  if (existing) return error(409, 'An account with this email address already exists.');

  const id = crypto.randomUUID();
  const username =
    rawUsername ||
    `${email.split('@')[0].replace(/[^a-z0-9_-]/g, '') || 'user'}-${id.slice(0, 4)}`;

  if (rawUsername) {
    const existingUsername = await env.DB.prepare(`SELECT id FROM User WHERE lower(username) = ?`)
      .bind(username)
      .first();
    if (existingUsername) return error(409, 'This username is already taken.');
  }

  const passwordHash = await hashPassword(password);
  const registrationId = crypto.randomUUID();
  const now = new Date().toISOString();

  await env.DB.batch([
    // Never grant elevated role or permissions prior to approval: store as EMPLOYEE + PENDING_APPROVAL.
    env.DB.prepare(
      `INSERT INTO User (id, name, username, email, passwordHash, phone, department, active, role, isGenericAdmin, requestedRole, accountStatus, emailVerified, passwordChangedAt, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'EMPLOYEE', 0, ?, 'PENDING_APPROVAL', 0, ?, ?, ?)`,
    ).bind(id, name, username, email, passwordHash, phone, department, requestedRole, now, now, now),
    env.DB.prepare(
      `INSERT INTO RegistrationApproval (id, userId, requestedRole, status, createdAt)
       VALUES (?, ?, ?, 'PENDING', ?)`,
    ).bind(registrationId, id, requestedRole, now),
  ]);

  const verifyRaw = randomToken(32);
  const verifyHash = await sha256Hex(verifyRaw);
  const verifyExpires = new Date(Date.now() + EMAIL_VERIFY_TTL_MS).toISOString();
  await env.DB.prepare(
    `INSERT INTO EmailVerificationToken (id, userId, tokenHash, expiresAt, createdAt) VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(crypto.randomUUID(), id, verifyHash, verifyExpires, now)
    .run();

  const roleDisplay = requestedRole === 'ADMIN' ? 'Admin' : requestedRole === 'SUB_ADMIN' ? 'Sub-Admin' : 'Employee';
  await notifyMainAdmins(
    env,
    'USER_REGISTERED',
    `New ${roleDisplay} registration awaiting approval`,
    `${name} (${email}) requested role "${roleDisplay}" and is awaiting approval.`,
    registrationId,
    'RegistrationApproval',
  );
  if (requestedRole === 'EMPLOYEE') {
    await notifyActiveSubAdmins(
      env,
      'USER_REGISTERED',
      'New Employee registration awaiting approval',
      `${name} (${email}) requested an Employee account and is awaiting approval.`,
      registrationId,
      'RegistrationApproval',
    );
  }

  await audit(
    env,
    id,
    'auth.register',
    'RegistrationApproval',
    registrationId,
    { email, username, requestedRole, department },
    { userName: name, userRole: 'PENDING', ipAddress: ip },
  );

  return json(
    {
      ok: true,
      registrationId,
      requestedRole,
      accountStatus: 'PENDING_APPROVAL',
      message: `Registration received (${roleDisplay}). Your account is awaiting approval before you can sign in.`,
    },
    { status: 201 },
  );
}

export async function handleVerifyEmail(request: Request, env: Env): Promise<Response> {
  const body = await readJson<{ token?: string }>(request);
  const token = (body?.token ?? '').trim();
  if (!token) return error(400, 'Verification token is required.');

  const ip = clientIp(request);
  const rate = await checkRateLimit(env, `verify:${ip}`, 15, 900);
  if (!rate.allowed) return error(429, `Too many attempts. Try again in ${rate.retryAfter}s.`);

  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();
  const row = await env.DB.prepare(
    `SELECT id, userId FROM EmailVerificationToken WHERE tokenHash = ? AND usedAt IS NULL AND expiresAt > ?`,
  )
    .bind(tokenHash, now)
    .first<{ id: string; userId: string }>();

  if (!row) return error(400, 'Verification link is invalid or has expired.');

  await env.DB.batch([
    env.DB.prepare(`UPDATE EmailVerificationToken SET usedAt = ? WHERE id = ?`).bind(now, row.id),
    env.DB.prepare(`UPDATE User SET emailVerified = 1, emailVerifiedAt = ?, updatedAt = ? WHERE id = ?`).bind(now, now, row.userId),
  ]);
  await audit(env, row.userId, 'auth.email_verified', 'User', row.userId);
  return json({ ok: true, message: 'Email address verified.' });
}

export async function handleLogin(request: Request, env: Env): Promise<Response> {
  const body = await readJson<{ email?: string; password?: string; rememberMe?: boolean }>(request);
  const email = (body?.email ?? '').trim().toLowerCase();
  const password = body?.password ?? '';
  const rememberMe = Boolean(body?.rememberMe);

  if (!email || !password) return error(400, 'Email and password are required.');

  const ip = clientIp(request);
  const ipRate = await checkRateLimit(env, `login_ip:${ip}`, 45, 900);
  if (!ipRate.allowed) return error(429, `Too many login attempts from this IP. Try again in ${ipRate.retryAfter}s.`);
  const rate = await checkRateLimit(env, `login:${ip}:${email}`, 15, 900);
  if (!rate.allowed) return error(429, `Too many login attempts. Try again in ${rate.retryAfter}s.`);

  const user = await env.DB.prepare(
    `SELECT id, name, username, email, phone, department, role, isGenericAdmin, disableIdleTimeout, disablePasswordExpiry, requestedRole, accountStatus, active, emailVerified, passwordHash, passwordChangedAt, updatedAt, createdAt, disabledUntil, disableReason
     FROM User WHERE email = ?`,
  )
    .bind(email)
    .first<{
      id: string;
      name: string;
      username: string | null;
      email: string;
      phone: string | null;
      department: string | null;
      role: string;
      isGenericAdmin: number | null;
      disableIdleTimeout: number | null;
      disablePasswordExpiry: number | null;
      requestedRole: string | null;
      accountStatus: string;
      active: number;
      emailVerified: number;
      passwordHash: string;
      passwordChangedAt: string | null;
      updatedAt: string;
      createdAt: string;
      disabledUntil: string | null;
      disableReason: string | null;
    }>();

  if (!user) return error(401, 'Invalid credentials.');

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) {
    await audit(env, user.id, 'auth.login_failed', 'User', user.id, { ip }, { status: 'FAILURE', ipAddress: ip });
    return error(401, 'Invalid credentials.');
  }

  if (user.accountStatus === 'PENDING_APPROVAL') {
    return error(403, 'Your registration is pending approval.', { accountStatus: 'PENDING_APPROVAL' });
  }
  if (user.accountStatus === 'REJECTED') {
    return error(403, 'Your registration was rejected. Please contact an administrator.', { accountStatus: 'REJECTED' });
  }
  if (user.accountStatus === 'SUSPENDED' || user.accountStatus === 'DEACTIVATED' || user.accountStatus === 'DISABLED' || !user.active) {
    return error(403, `Your account is ${user.accountStatus.toLowerCase()}. Contact an administrator to restore access.`, {
      accountStatus: user.accountStatus,
      disabledUntil: user.disabledUntil,
      disableReason: user.disableReason,
    });
  }

  const policy = await getSecurityPolicy(env);
  if (!user.disablePasswordExpiry) {
    const changedAtMs = Date.parse(user.passwordChangedAt || user.updatedAt || user.createdAt);
    const expiryMs = policy.passwordExpiryDays * 86_400_000;
    if (Number.isFinite(changedAtMs) && Date.now() - changedAtMs >= expiryMs) {
      await audit(env, user.id, 'auth.password_expired', 'User', user.id, { passwordExpiryDays: policy.passwordExpiryDays });
      return error(
        403,
        `Your password expired after ${policy.passwordExpiryDays} days (3 months). Please set a new password to continue.`,
        { code: 'PASSWORD_EXPIRED', passwordExpiryDays: policy.passwordExpiryDays },
      );
    }
  }

  const token = randomToken(32);
  const tokenHash = await sessionTokenHash(env, token);
  const csrfToken = randomToken(24);
  const csrfTokenHash = await sha256Hex(csrfToken);
  const ttlSeconds = rememberMe ? SESSION_TTL_REMEMBER : SESSION_TTL_DEFAULT;
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO Session (id, userId, tokenHash, rememberMe, csrfTokenHash, userAgent, ipAddress, expiresAt, lastActivityAt, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      crypto.randomUUID(),
      user.id,
      tokenHash,
      rememberMe ? 1 : 0,
      csrfTokenHash,
      request.headers.get('user-agent')?.slice(0, 200) ?? null,
      ip,
      expiresAt,
      now,
      now,
    )
    .run();

  const sessionUser: SessionUser = {
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
    phone: user.phone,
    department: user.department,
    role: user.role as Role,
    isGenericAdmin: Boolean(user.isGenericAdmin),
    disableIdleTimeout: Boolean(user.disableIdleTimeout),
    disablePasswordExpiry: Boolean(user.disablePasswordExpiry),
    requestedRole: (user.requestedRole as Role | null) ?? null,
    accountStatus: user.accountStatus as SessionUser['accountStatus'],
    active: Boolean(user.active),
    emailVerified: Boolean(user.emailVerified),
  };

  const permissions = await getEffectivePermissionsSummary(env, sessionUser);

  await audit(env, user.id, 'auth.login', 'Session', null, { rememberMe, role: user.role }, { ipAddress: ip });

  return json(
    {
      user: sessionUser,
      permissions,
      csrfToken,
      sessionIdleTimeoutMinutes: policy.sessionIdleTimeoutMinutes,
      passwordExpiryDays: policy.passwordExpiryDays,
    },
    {
      headers: { 'set-cookie': cookieHeader(token, ttlSeconds, request) },
    },
  );
}

export async function handleLogout(request: Request, env: Env): Promise<Response> {
  const auth = await currentAuth(request, env);
  if (auth) {
    if (auth.csrfTokenHash && !(await verifyCsrf(request, auth))) {
      return error(403, 'Invalid or missing CSRF token.');
    }
    await env.DB.prepare(`UPDATE Session SET revokedAt = ? WHERE id = ?`)
      .bind(new Date().toISOString(), auth.sessionId)
      .run();
    await audit(env, auth.user.id, 'auth.logout', 'Session', auth.sessionId);
  }
  return json({ ok: true }, { headers: { 'set-cookie': cookieHeader('', 0, request) } });
}

export async function handleMe(env: Env, auth: AuthContext): Promise<Response> {
  // Issue/refresh a session-bound CSRF token for the active SPA session.
  const csrfToken = randomToken(24);
  const csrfTokenHash = await sha256Hex(csrfToken);
  const now = new Date().toISOString();
  await env.DB.prepare(`UPDATE Session SET csrfTokenHash = ?, lastActivityAt = ? WHERE id = ?`)
    .bind(csrfTokenHash, now, auth.sessionId)
    .run();
  const [permissions, policy] = await Promise.all([
    getEffectivePermissionsSummary(env, auth.user),
    getSecurityPolicy(env),
  ]);
  return json({
    user: auth.user,
    permissions,
    csrfToken,
    sessionIdleTimeoutMinutes: policy.sessionIdleTimeoutMinutes,
    passwordExpiryDays: policy.passwordExpiryDays,
  });
}

export async function handleSessionHeartbeat(env: Env, auth: AuthContext): Promise<Response> {
  const now = new Date().toISOString();
  await env.DB.prepare(`UPDATE Session SET lastActivityAt = ? WHERE id = ?`).bind(now, auth.sessionId).run();
  const policy = await getSecurityPolicy(env);
  return json({
    ok: true,
    sessionIdleTimeoutMinutes: policy.sessionIdleTimeoutMinutes,
    passwordExpiryDays: policy.passwordExpiryDays,
  });
}

function resolveSafePortalOrigin(request: Request, env: Env): string {
  const candidates = [request.headers.get('origin')?.trim() ?? '', request.headers.get('referer')?.trim() ?? ''];
  const allowed = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (allowed.includes(parsed.origin) || isLoopbackHost(parsed.hostname)) {
        return parsed.origin;
      }
    } catch {
      // ignore invalid URL header
    }
  }
  return 'https://aspirea.in';
}

export async function handleForgotPassword(request: Request, env: Env): Promise<Response> {
  const body = await readJson<{ email?: string; portal?: string }>(request);
  const email = (body?.email ?? '').trim().toLowerCase();
  const portalPath = body?.portal === 'admin' ? 'admin' : 'cmsaspirea';
  if (!isValidEmail(email)) return error(400, 'Please enter a valid email address.');

  const ip = clientIp(request);
  const rate = await checkRateLimit(env, `forgot:${ip}:${email}`, 5, 900);
  if (!rate.allowed) return error(429, `Too many reset requests. Try again in ${rate.retryAfter}s.`);

  const user = await env.DB.prepare(`SELECT id, name, accountStatus, active FROM User WHERE email = ? AND id != 'user-system'`)
    .bind(email)
    .first<{ id: string; name: string; accountStatus: string; active: number }>();

  if (user && user.accountStatus === 'ACTIVE' && user.active) {
    const rawToken = randomToken(32);
    const tokenHash = await sha256Hex(rawToken);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS).toISOString();
    await env.DB.batch([
      env.DB.prepare(`UPDATE PasswordResetToken SET usedAt = ? WHERE userId = ? AND usedAt IS NULL`).bind(now, user.id),
      env.DB.prepare(
        `INSERT INTO PasswordResetToken (id, userId, tokenHash, expiresAt, createdAt) VALUES (?, ?, ?, ?, ?)`,
      ).bind(crypto.randomUUID(), user.id, tokenHash, expiresAt, now),
    ]);

    const baseOrigin = resolveSafePortalOrigin(request, env);
    const resetUrl = `${baseOrigin}/${portalPath}/?resetToken=${encodeURIComponent(rawToken)}`;
    const mailRes = await sendPasswordResetEmail(env, {
      toEmail: email,
      recipientName: user.name,
      resetUrl,
      expiresMinutes: 60,
    });
    await audit(env, user.id, 'auth.forgot_password', 'PasswordResetToken', user.id, {
      emailDelivered: mailRes.sent,
      smtpConfigured: mailRes.configured,
    });
  }

  return json({
    ok: true,
    message: 'If an active account matches that email address, a password reset link has been sent to your email.',
  });
}

export async function handleResetPassword(request: Request, env: Env): Promise<Response> {
  const body = await readJson<{ token?: string; password?: string; confirmPassword?: string }>(request);
  const token = (body?.token ?? '').trim();
  const password = body?.password ?? '';
  const confirmPassword = body?.confirmPassword ?? '';

  const ip = clientIp(request);
  const rate = await checkRateLimit(env, `reset:${ip}`, 10, 900);
  if (!rate.allowed) return error(429, `Too many reset attempts. Try again in ${rate.retryAfter}s.`);

  if (!token) return error(400, 'Reset token is required.');
  const pwErr = validatePasswordStrength(password);
  if (pwErr) return error(400, pwErr);
  if (password !== confirmPassword) return error(400, 'Password and confirmation do not match.');

  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();
  const row = await env.DB.prepare(
    `SELECT prt.id, prt.userId, u.accountStatus, u.active
     FROM PasswordResetToken prt
     JOIN User u ON u.id = prt.userId
     WHERE prt.tokenHash = ? AND prt.usedAt IS NULL AND prt.expiresAt > ?`,
  )
    .bind(tokenHash, now)
    .first<{ id: string; userId: string; accountStatus: string; active: number }>();

  if (!row) return error(400, 'Reset link is invalid or has expired. Request a new password reset.');
  if (row.accountStatus === 'DISABLED' || !row.active) {
    return error(403, 'Disabled accounts cannot reset passwords.');
  }

  const passwordHash = await hashPassword(password);
  await env.DB.batch([
    env.DB.prepare(`UPDATE PasswordResetToken SET usedAt = ? WHERE id = ?`).bind(now, row.id),
    env.DB.prepare(`UPDATE User SET passwordHash = ?, passwordChangedAt = ?, updatedAt = ? WHERE id = ?`)
      .bind(passwordHash, now, now, row.userId),
    env.DB.prepare(`UPDATE Session SET revokedAt = COALESCE(revokedAt, ?) WHERE userId = ?`).bind(now, row.userId),
  ]);
  await audit(env, row.userId, 'auth.reset_password', 'User', row.userId);

  return json({ ok: true, message: 'Password updated cleanly. You can now sign in with your new password.' });
}

export async function handleChangeExpiredPassword(request: Request, env: Env): Promise<Response> {
  const body = await readJson<{
    email?: string;
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>(request);

  const email = (body?.email ?? '').trim().toLowerCase();
  const currentPassword = body?.currentPassword ?? '';
  const newPassword = body?.newPassword ?? '';
  const confirmPassword = body?.confirmPassword ?? '';

  const ip = clientIp(request);
  const rate = await checkRateLimit(env, `expired_pw:${ip}:${email}`, 10, 900);
  if (!rate.allowed) return error(429, `Too many password attempts. Try again in ${rate.retryAfter}s.`);

  if (!isValidEmail(email) || !currentPassword) return error(400, 'Email and current password are required.');
  const pwErr = validatePasswordStrength(newPassword);
  if (pwErr) return error(400, pwErr);
  if (newPassword !== confirmPassword) return error(400, 'New password and confirmation do not match.');
  if (newPassword === currentPassword) return error(400, 'New password must be different from your expired password.');

  const user = await env.DB.prepare(
    `SELECT id, passwordHash, accountStatus, active FROM User WHERE email = ?`,
  )
    .bind(email)
    .first<{ id: string; passwordHash: string; accountStatus: string; active: number }>();

  if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
    return error(401, 'Current email or password is incorrect.');
  }
  if (user.accountStatus !== 'ACTIVE' || !user.active) {
    return error(403, 'Account is not active.');
  }

  const nextHash = await hashPassword(newPassword);
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`UPDATE User SET passwordHash = ?, passwordChangedAt = ?, updatedAt = ? WHERE id = ?`)
      .bind(nextHash, now, now, user.id),
    env.DB.prepare(`UPDATE Session SET revokedAt = COALESCE(revokedAt, ?) WHERE userId = ?`).bind(now, user.id),
  ]);
  await audit(env, user.id, 'auth.expired_password_changed', 'User', user.id);

  return json({ ok: true, message: 'Password updated cleanly. Please sign in with your new password.' });
}

export async function handleUpdateProfile(request: Request, env: Env, auth: AuthContext): Promise<Response> {
  const body = await readJson<{
    name?: string;
    phone?: string;
    department?: string;
    currentPassword?: string;
    newPassword?: string;
  }>(request);

  if (!body) return error(400, 'Invalid request body.');
  const now = new Date().toISOString();
  const nextName = (body.name ?? auth.user.name).trim();
  if (!nextName || nextName.length < 2) return error(400, 'Name must be at least 2 characters.');

  if (body.newPassword) {
    const pwRate = await checkRateLimit(env, `profile_pw:${auth.user.id}:${clientIp(request)}`, 10, 900);
    if (!pwRate.allowed) return error(429, `Too many password attempts. Try again in ${pwRate.retryAfter}s.`);
    const pwErr = validatePasswordStrength(body.newPassword);
    if (pwErr) return error(400, pwErr);
    const existing = await env.DB.prepare(`SELECT passwordHash FROM User WHERE id = ?`)
      .bind(auth.user.id)
      .first<{ passwordHash: string }>();
    if (!existing || !body.currentPassword || !(await verifyPassword(body.currentPassword, existing.passwordHash))) {
      return error(400, 'Current password is incorrect.');
    }
    const newHash = await hashPassword(body.newPassword);
    await env.DB.batch([
      env.DB.prepare(`UPDATE User SET passwordHash = ?, passwordChangedAt = ?, updatedAt = ? WHERE id = ?`).bind(newHash, now, now, auth.user.id),
      env.DB.prepare(`UPDATE Session SET revokedAt = COALESCE(revokedAt, ?) WHERE userId = ? AND id != ?`).bind(
        now,
        auth.user.id,
        auth.sessionId,
      ),
    ]);
  }

  await env.DB.prepare(`UPDATE User SET name = ?, phone = ?, department = ?, updatedAt = ? WHERE id = ?`)
    .bind(
      nextName,
      body.phone !== undefined ? (body.phone.trim() || null) : auth.user.phone,
      body.department !== undefined ? (body.department.trim() || null) : auth.user.department,
      now,
      auth.user.id,
    )
    .run();

  await audit(env, auth.user.id, 'profile.update', 'User', auth.user.id);
  return json({ ok: true });
}
