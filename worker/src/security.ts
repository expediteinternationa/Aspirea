import type { AccountStatus, AuthContext, Env, Role, SessionUser } from './types';

export const SESSION_COOKIE = 'aspirea_cms_session';
export const SESSION_TTL_DEFAULT = 60 * 60 * 8; // 8 hours
export const SESSION_TTL_REMEMBER = 60 * 60 * 24 * 30; // 30 days
export const DEFAULT_IDLE_TIMEOUT_MINUTES = 10;
export const DEFAULT_PASSWORD_EXPIRY_DAYS = 90;
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000; // 1 hour
export const EMAIL_VERIFY_TTL_MS = 60 * 60 * 24 * 1000; // 24 hours
const PBKDF2_ITERATIONS = 100_000;

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function timingSafeEqual(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomToken(16);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  );
  return `${salt}$${[...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split('$');
  if (!salt || !hash) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  );
  const actual = [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return timingSafeEqual(actual, hash);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Z]/.test(password)) return 'Password must include at least one uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Password must include at least one lowercase letter.';
  if (!/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password)) {
    return 'Password must include at least one number or special character.';
  }
  return null;
}

export function json(data: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { 'content-type': 'application/json; charset=utf-8', ...(init.headers ?? {}) },
  });
}

export function error(status: number, message: string, extra: Record<string, unknown> = {}): Response {
  return json({ error: message, ...extra }, { status });
}

export async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

export function getCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie') ?? '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export function cookieHeader(value: string, maxAge: number, request?: Request): string {
  let isCrossSiteOrHttps = true;
  if (request) {
    try {
      const reqUrl = new URL(request.url);
      const origin = request.headers.get('origin') ?? '';
      const originHost = origin ? new URL(origin).hostname : reqUrl.hostname;
      const isHttps = reqUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
      isCrossSiteOrHttps = isHttps || originHost !== reqUrl.hostname;
    } catch {
      isCrossSiteOrHttps = true;
    }
  }
  if (isCrossSiteOrHttps) {
    return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=${maxAge}`;
  }
  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

export function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

function isAllowedLocalOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && isLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

export function corsHeaders(request: Request, env: Env): Record<string, string> {
  const allowed = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => Boolean(o) && o !== '*');
  const origin = request.headers.get('origin') ?? '';
  const isLocalWorker = isLoopbackHost(new URL(request.url).hostname);
  const matched =
    allowed.find((o) => o === origin) ??
    (isLocalWorker && isAllowedLocalOrigin(origin) ? origin : undefined);

  const headers: Record<string, string> = {
    vary: 'Origin',
    ...(matched ? { 'access-control-allow-credentials': 'true', 'access-control-allow-origin': matched } : {}),
    'access-control-allow-headers': 'content-type, x-csrf-token, x-trace-id, traceparent, x-request-id, authorization',
    'access-control-expose-headers': 'x-trace-id, x-request-id, traceparent',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  };
  return headers;
}

export function isSafePublicUrl(value: string, options: { allowMailTel?: boolean } = {}): boolean {
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned || cleaned.length > 1000) return false;
  if (cleaned.startsWith('#')) return true;
  if (cleaned.startsWith('/')) return !cleaned.startsWith('//') && !cleaned.includes('..');
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return true;
    if (options.allowMailTel && (parsed.protocol === 'mailto:' || parsed.protocol === 'tel:')) return true;
  } catch {
    return false;
  }
  return false;
}

export function mediaBaseUrl(request: Request, env: Env): string {
  return env.MEDIA_PUBLIC_BASE?.trim()
    ? env.MEDIA_PUBLIC_BASE.replace(/\/$/, '')
    : `${new URL(request.url).origin}/api/public/media`;
}

export async function sessionTokenHash(env: Env, token: string): Promise<string> {
  return sha256Hex(env.SESSION_SECRET ? `${env.SESSION_SECRET}:${token}` : token);
}

export async function getSecurityPolicy(env: Env): Promise<{
  sessionIdleTimeoutMinutes: number;
  passwordExpiryDays: number;
}> {
  const row = await env.DB.prepare(
    `SELECT sessionIdleTimeoutMinutes, passwordExpiryDays FROM WebsiteSetting LIMIT 1`,
  )
    .first<{ sessionIdleTimeoutMinutes?: number | null; passwordExpiryDays?: number | null }>()
    .catch(() => null);
  const idle = Number(row?.sessionIdleTimeoutMinutes);
  const expiry = Number(row?.passwordExpiryDays);
  return {
    sessionIdleTimeoutMinutes: Number.isFinite(idle) && idle >= 1 ? Math.round(idle) : DEFAULT_IDLE_TIMEOUT_MINUTES,
    passwordExpiryDays: Number.isFinite(expiry) && expiry >= 1 ? Math.round(expiry) : DEFAULT_PASSWORD_EXPIRY_DAYS,
  };
}

export async function currentAuthWithStatus(
  request: Request,
  env: Env,
): Promise<{ auth: AuthContext | null; idleExpired: boolean; idleMinutes: number }> {
  const token = getCookie(request, SESSION_COOKIE);
  const policy = await getSecurityPolicy(env);
  if (!token) return { auth: null, idleExpired: false, idleMinutes: policy.sessionIdleTimeoutMinutes };
  const tokenHash = await sessionTokenHash(env, token);
  const nowIso = new Date().toISOString();
  const row = await env.DB.prepare(
    `SELECT s.id AS sessionId, s.csrfTokenHash, s.lastActivityAt, s.createdAt AS sessionCreatedAt,
            u.id, u.name, u.username, u.email, u.phone, u.department, u.role, u.isGenericAdmin, u.disableIdleTimeout, u.disablePasswordExpiry, u.requestedRole, u.accountStatus, u.active, u.emailVerified
     FROM Session s
     JOIN User u ON u.id = s.userId
     WHERE s.tokenHash = ? AND s.revokedAt IS NULL AND s.expiresAt > ?`,
  )
    .bind(tokenHash, nowIso)
    .first<{
      sessionId: string;
      csrfTokenHash: string | null;
      lastActivityAt: string | null;
      sessionCreatedAt: string;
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
    }>();
  if (!row) return { auth: null, idleExpired: false, idleMinutes: policy.sessionIdleTimeoutMinutes };
  if (!row.active || row.accountStatus !== 'ACTIVE') {
    return { auth: null, idleExpired: false, idleMinutes: policy.sessionIdleTimeoutMinutes };
  }

  const lastActiveMs = Date.parse(row.lastActivityAt || row.sessionCreatedAt);
  const nowMs = Date.now();
  if (!row.disableIdleTimeout) {
    const idleLimitMs = policy.sessionIdleTimeoutMinutes * 60 * 1000;
    if (Number.isFinite(lastActiveMs) && nowMs - lastActiveMs >= idleLimitMs) {
      await env.DB.prepare(`UPDATE Session SET revokedAt = ? WHERE id = ?`).bind(nowIso, row.sessionId).run();
      await audit(env, row.id, 'auth.session_idle_expired', 'Session', row.sessionId, {
        idleTimeoutMinutes: policy.sessionIdleTimeoutMinutes,
      });
      return { auth: null, idleExpired: true, idleMinutes: policy.sessionIdleTimeoutMinutes };
    }
  }

  // Sliding idle refresh in D1 (throttled to >=15s between updates to avoid hot-loop writes)
  if (!Number.isFinite(lastActiveMs) || nowMs - lastActiveMs >= 15_000) {
    await env.DB.prepare(`UPDATE Session SET lastActivityAt = ? WHERE id = ?`).bind(nowIso, row.sessionId).run();
  }

  const user: SessionUser = {
    id: row.id,
    name: row.name,
    username: row.username,
    email: row.email,
    phone: row.phone,
    department: row.department,
    role: row.role as Role,
    isGenericAdmin: Boolean(row.isGenericAdmin),
    disableIdleTimeout: Boolean(row.disableIdleTimeout),
    disablePasswordExpiry: Boolean(row.disablePasswordExpiry),
    requestedRole: (row.requestedRole as Role | null) ?? null,
    accountStatus: row.accountStatus as AccountStatus,
    active: Boolean(row.active),
    emailVerified: Boolean(row.emailVerified),
  };
  return {
    auth: { user, sessionId: row.sessionId, csrfTokenHash: row.csrfTokenHash },
    idleExpired: false,
    idleMinutes: policy.sessionIdleTimeoutMinutes,
  };
}

export async function currentAuth(request: Request, env: Env): Promise<AuthContext | null> {
  const res = await currentAuthWithStatus(request, env);
  return res.auth;
}

export async function verifyCsrf(request: Request, auth: AuthContext): Promise<boolean> {
  if (!auth.csrfTokenHash) return false;
  const headerToken = request.headers.get('x-csrf-token')?.trim() ?? '';
  if (!headerToken) return false;
  const actualHash = await sha256Hex(headerToken);
  return timingSafeEqual(actualHash, auth.csrfTokenHash);
}

export function clientIp(request: Request): string {
  return request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
}

export async function checkRateLimit(
  env: Env,
  key: string,
  maxAttempts: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; retryAfter: number }> {
  const now = Date.now();
  const existing = await env.DB.prepare(`SELECT count, resetAt FROM RateLimit WHERE key = ?`)
    .bind(key)
    .first<{ count: number; resetAt: string }>();

  const resetMs = existing ? Date.parse(existing.resetAt) : 0;
  if (!existing || Number.isNaN(resetMs) || resetMs <= now) {
    const nextReset = new Date(now + windowSeconds * 1000).toISOString();
    await env.DB.prepare(
      `INSERT INTO RateLimit (key, count, resetAt) VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET count = 1, resetAt = excluded.resetAt`,
    )
      .bind(key, nextReset)
      .run();
    return { allowed: true, retryAfter: 0 };
  }

  if (existing.count >= maxAttempts) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((resetMs - now) / 1000)) };
  }

  await env.DB.prepare(`UPDATE RateLimit SET count = count + 1 WHERE key = ?`).bind(key).run();
  return { allowed: true, retryAfter: 0 };
}

const REDACT_LOG_KEY_RE = /password|passwd|passwordhash|secret|token|cookie|authorization|csrf|session|hash|apikey|privatekey/i;

export function sanitizeAuditPayload(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return value.length > 2000 ? `${value.slice(0, 2000)}…` : value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (depth >= 4) return '[TRUNCATED]';
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => sanitizeAuditPayload(item, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>).slice(0, 50)) {
      out[key] = REDACT_LOG_KEY_RE.test(key) ? '[REDACTED]' : sanitizeAuditPayload(val, depth + 1);
    }
    return out;
  }
  return String(value);
}

function inferLogCategory(action: string, entityType: string): { eventType: string; module: string; status: string } {
  if (action.startsWith('auth.register') || entityType === 'RegistrationApproval') {
    return {
      eventType: action.includes('approve') || action.includes('reject') ? 'Approval' : 'Registration',
      module: 'Registration',
      status: action.includes('failed') || action.includes('rejected') ? 'WARNING' : 'SUCCESS',
    };
  }
  if (action.startsWith('auth.')) {
    return {
      eventType: 'Authentication',
      module: 'Authentication',
      status: action.includes('failed') ? 'FAILURE' : 'SUCCESS',
    };
  }
  if (action.startsWith('approval.') || action.startsWith('user.approve') || action.startsWith('user.reject')) {
    return {
      eventType: 'Approval',
      module: entityType === 'User' ? 'User Management' : 'Content Approvals',
      status: 'SUCCESS',
    };
  }
  if (action.startsWith('user.') || action.startsWith('profile.')) {
    return { eventType: 'User Management', module: 'User Management', status: 'SUCCESS' };
  }
  if (action.startsWith('assignments.') || action.startsWith('permission')) {
    return { eventType: 'Permission Management', module: 'Permission Management', status: 'SUCCESS' };
  }
  if (action.startsWith('blog.')) {
    return { eventType: 'Blog Management', module: 'Blog Management', status: 'SUCCESS' };
  }
  if (action.startsWith('media.')) {
    return { eventType: 'Media Management', module: 'Media Management', status: 'SUCCESS' };
  }
  if (action.startsWith('page.') || action.startsWith('section.') || action.startsWith('version.') || action.startsWith('draft.')) {
    return { eventType: 'Page Management', module: 'Page Management', status: 'SUCCESS' };
  }
  if (action.startsWith('error.')) {
    return { eventType: 'Errors', module: entityType || 'System', status: 'FAILURE' };
  }
  return { eventType: 'System Events', module: entityType || 'System', status: 'SUCCESS' };
}

export type AuditOptions = {
  eventType?: string;
  module?: string;
  previousValue?: unknown;
  newValue?: unknown;
  status?: 'SUCCESS' | 'FAILURE' | 'WARNING' | 'INFO';
  errorDetails?: string | null;
  ipAddress?: string | null;
  userName?: string | null;
  userRole?: string | null;
};

export async function audit(
  env: Env,
  actorId: string | null,
  action: string,
  entityType: string,
  entityId?: string | null,
  details: unknown = {},
  options: AuditOptions = {},
): Promise<void> {
  const safeDetails = sanitizeAuditPayload(details);
  const now = new Date().toISOString();
  const inferred = inferLogCategory(action, entityType);
  const eventType = options.eventType ?? inferred.eventType;
  const moduleName = options.module ?? inferred.module;
  const status = options.status ?? inferred.status;

  let userName = options.userName ?? null;
  let userRole = options.userRole ?? null;
  if ((!userName || !userRole) && actorId && actorId !== 'user-system') {
    const actorRow = await env.DB.prepare(`SELECT name, role FROM User WHERE id = ?`)
      .bind(actorId)
      .first<{ name: string; role: string }>()
      .catch(() => null);
    if (actorRow) {
      userName = userName ?? actorRow.name;
      userRole = userRole ?? actorRow.role;
    }
  }

  const prevStr =
    options.previousValue !== undefined ? JSON.stringify(sanitizeAuditPayload(options.previousValue)) : null;
  const nextStr = options.newValue !== undefined ? JSON.stringify(sanitizeAuditPayload(options.newValue)) : null;

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO AuditLog (id, actorId, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(crypto.randomUUID(), actorId, action, entityType, entityId ?? null, JSON.stringify(safeDetails), now),
    env.DB.prepare(
      `INSERT INTO ApplicationLog (
         id, userId, userName, userRole, eventType, module, action, targetType, targetId,
         previousValue, newValue, status, errorDetails, details, ipAddress, createdAt
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      actorId,
      userName,
      userRole,
      eventType,
      moduleName,
      action,
      entityType,
      entityId ?? null,
      prevStr,
      nextStr,
      status,
      options.errorDetails ?? null,
      JSON.stringify(safeDetails),
      options.ipAddress ?? null,
      now,
    ),
  ]).catch((err) => {
    console.warn('audit insert failed:', err instanceof Error ? err.message : String(err));
  });
}

export async function notify(
  env: Env,
  recipientId: string,
  type: string,
  title: string,
  message: string,
  referenceId?: string | null,
  referenceType?: string | null,
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO Notification (id, recipientId, type, title, message, referenceId, referenceType, isRead, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  )
    .bind(crypto.randomUUID(), recipientId, type, title, message, referenceId ?? null, referenceType ?? null, new Date().toISOString())
    .run();
}

export async function notifyMainAdmins(
  env: Env,
  type: string,
  title: string,
  message: string,
  referenceId?: string | null,
  referenceType?: string | null,
  excludeUserId?: string | null,
): Promise<void> {
  const admins = await env.DB.prepare(
    `SELECT id FROM User WHERE role = 'ADMIN' AND active = 1 AND accountStatus = 'ACTIVE' AND id != 'user-system'`,
  ).all<{ id: string }>();
  const now = new Date().toISOString();
  const stmts = (admins.results ?? [])
    .filter((a) => a.id !== excludeUserId)
    .map((a) =>
      env.DB.prepare(
        `INSERT INTO Notification (id, recipientId, type, title, message, referenceId, referenceType, isRead, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      ).bind(crypto.randomUUID(), a.id, type, title, message, referenceId ?? null, referenceType ?? null, now),
    );
  if (stmts.length > 0) await env.DB.batch(stmts);
}

export async function notifyActiveSubAdmins(
  env: Env,
  type: string,
  title: string,
  message: string,
  referenceId?: string | null,
  referenceType?: string | null,
  excludeUserId?: string | null,
): Promise<void> {
  const subs = await env.DB.prepare(
    `SELECT id FROM User WHERE role = 'SUB_ADMIN' AND active = 1 AND accountStatus = 'ACTIVE' AND id != 'user-system'`,
  ).all<{ id: string }>();
  const now = new Date().toISOString();
  const stmts = (subs.results ?? [])
    .filter((s) => s.id !== excludeUserId)
    .map((s) =>
      env.DB.prepare(
        `INSERT INTO Notification (id, recipientId, type, title, message, referenceId, referenceType, isRead, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      ).bind(crypto.randomUUID(), s.id, type, title, message, referenceId ?? null, referenceType ?? null, now),
    );
  if (stmts.length > 0) await env.DB.batch(stmts);
}
