import {
  compactAndPruneR2Logs,
  formatSystemTimestamp,
  listR2LogObjects,
  newSpanId,
  queryR2Logs,
  sanitizeValue,
  toNanoseconds,
  type RequestLogger,
} from '../logging';
import { hasModuleAccess, isGenericAdmin, isMainAdmin } from '../permissions';
import {
  checkRateLimit,
  clientIp,
  currentAuth,
  error,
  json,
  timingSafeEqual,
} from '../security';
import type { AppLogRecord, Env, LogLevel, SessionUser } from '../types';

const ALLOWED_LEVELS = new Set<LogLevel>(['debug', 'info', 'warn', 'error']);
const MAX_PAYLOAD_BYTES = 32 * 1024;
const MAX_EVENTS_PER_BATCH = 25;

type ClientLogInput = {
  timestamp?: string;
  level?: string;
  traceId?: string;
  spanId?: string;
  event?: string;
  message?: string;
  path?: string;
  durationMs?: number;
  error?: { name?: string; message?: string; stack?: string };
  attributes?: Record<string, unknown>;
};

export async function handleIngestClientLogs(
  request: Request,
  env: Env,
  logger: RequestLogger,
): Promise<Response> {
  const ip = clientIp(request);
  const rate = await checkRateLimit(env, `clientlog:${ip}`, 120, 60);
  if (!rate.allowed) {
    return error(429, `Log rate limit exceeded. Retry in ${rate.retryAfter}s.`);
  }

  const rawText = await request.text().catch(() => '');
  if (!rawText || rawText.length > MAX_PAYLOAD_BYTES) {
    return error(400, 'Log payload must be non-empty and under 32 KB.');
  }

  let parsed: { events?: ClientLogInput[] } | ClientLogInput | null = null;
  try {
    parsed = JSON.parse(rawText) as { events?: ClientLogInput[] } | ClientLogInput;
  } catch {
    return error(400, 'Invalid JSON log payload.');
  }

  const rawEvents = Array.isArray((parsed as { events?: unknown }).events)
    ? ((parsed as { events: ClientLogInput[] }).events ?? [])
    : [parsed as ClientLogInput];

  if (rawEvents.length === 0) {
    return error(400, 'At least one log event is required.');
  }

  const envLabel = env.LOG_ENVIRONMENT?.trim() || 'production';
  const records: AppLogRecord[] = [];
  for (const item of rawEvents.slice(0, MAX_EVENTS_PER_BATCH)) {
    if (!item || typeof item !== 'object') continue;
    const rawLevel = String(item.level ?? 'info').toLowerCase() as LogLevel;
    const level: LogLevel = ALLOWED_LEVELS.has(rawLevel) ? rawLevel : 'info';
    const ts =
      item.timestamp && Number.isFinite(Date.parse(item.timestamp))
        ? new Date(item.timestamp).toISOString()
        : new Date().toISOString();
    const traceId =
      typeof item.traceId === 'string' && /^[0-9a-f]{16,32}$/i.test(item.traceId.trim())
        ? item.traceId.trim().toLowerCase().padStart(32, '0')
        : logger.trace.traceId;
    const spanId =
      typeof item.spanId === 'string' && /^[0-9a-f]{16}$/i.test(item.spanId.trim())
        ? item.spanId.trim().toLowerCase()
        : newSpanId();

    const rawEventName = String(item.event ?? 'client.event').trim().replace(/[^a-zA-Z0-9_.:-]/g, '_').slice(0, 80);
    const eventName = rawEventName || 'client.event';
    const msg = String(item.message ?? eventName).trim().slice(0, 800);
    const path = typeof item.path === 'string' ? item.path.slice(0, 240) : undefined;

    records.push({
      timestamp: ts,
      tsNs: toNanoseconds(ts),
      level,
      service: 'aspirea-web',
      environment: envLabel,
      traceId,
      spanId,
      requestId: logger.trace.requestId,
      event: eventName,
      message: msg,
      ...(path ? { path } : {}),
      ...(typeof item.durationMs === 'number' && Number.isFinite(item.durationMs)
        ? { durationMs: Math.max(0, Math.round(item.durationMs)) }
        : {}),
      clientIp: ip,
      ...(logger.country ? { country: logger.country } : {}),
      ...(logger.colo ? { colo: logger.colo } : {}),
      ...(logger.userAgent ? { userAgent: logger.userAgent } : {}),
      ...(item.error && typeof item.error === 'object'
        ? {
            error: {
              name: String(item.error.name ?? 'Error').slice(0, 100),
              message: String(item.error.message ?? '').slice(0, 500),
              ...(item.error.stack ? { stack: String(item.error.stack).slice(0, 1500) } : {}),
            },
          }
        : {}),
      ...(item.attributes && typeof item.attributes === 'object'
        ? { attributes: sanitizeValue(item.attributes) as Record<string, unknown> }
        : {}),
    });
  }

  if (records.length === 0) {
    return error(400, 'No valid log events provided.');
  }

  logger.addExternalRecords(records);
  return json({ ok: true, accepted: records.length, traceId: logger.trace.traceId }, { status: 202 });
}

export async function authorizeObservabilityRequest(request: Request, env: Env): Promise<boolean> {
  const expected = env.OBSERVABILITY_TOKEN?.trim();
  const authHeader = request.headers.get('authorization')?.trim() ?? '';
  if (expected && authHeader.toLowerCase().startsWith('bearer ')) {
    const provided = authHeader.slice(7).trim();
    if (provided && timingSafeEqual(provided, expected)) {
      return true;
    }
  }

  const session = await currentAuth(request, env);
  return Boolean(session && isMainAdmin(session.user));
}

export async function handleQueryLogs(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const p = url.searchParams;
  const limit = Number(p.get('limit') ?? '120');
  const format = (p.get('format') ?? 'json').toLowerCase();
  const pageRaw = p.get('page');
  const pageSizeRaw = p.get('pageSize');
  const page = pageRaw ? Number.parseInt(pageRaw, 10) : undefined;
  const pageSize = pageSizeRaw ? Number.parseInt(pageSizeRaw, 10) : undefined;

  const result = await queryR2Logs(env, {
    from: p.get('from') ?? undefined,
    to: p.get('to') ?? undefined,
    level: p.get('level') ?? undefined,
    service: p.get('service') ?? undefined,
    traceId: p.get('traceId') ?? undefined,
    path: p.get('path') ?? undefined,
    event: p.get('event') ?? undefined,
    q: p.get('q') ?? undefined,
    limit: Number.isFinite(limit) ? limit : 120,
    ...(page && Number.isFinite(page) ? { page } : {}),
    ...(pageSize && Number.isFinite(pageSize) ? { pageSize } : {}),
  });

  if (format === 'ndjson') {
    const ndjson = result.logs.map((r) => JSON.stringify(r)).join('\n') + (result.logs.length ? '\n' : '');
    return new Response(ndjson, {
      status: 200,
      headers: {
        'content-type': 'application/x-ndjson; charset=utf-8',
        'content-disposition': `attachment; filename="aspirea-r2-logs-${formatSystemTimestamp()}.ndjson"`,
      },
    });
  }

  return json(result);
}

export async function handleListLogObjects(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const prefix = url.searchParams.get('prefix') ?? 'logs/';
  const limit = Number(url.searchParams.get('limit') ?? '100');
  const pageRaw = url.searchParams.get('page');
  const pageSizeRaw = url.searchParams.get('pageSize');
  const page = pageRaw ? Number.parseInt(pageRaw, 10) : undefined;
  const pageSize = pageSizeRaw ? Number.parseInt(pageSizeRaw, 10) : undefined;

  const listing = await listR2LogObjects(
    env,
    prefix,
    Number.isFinite(limit) ? limit : 100,
    page && Number.isFinite(page) ? page : undefined,
    pageSize && Number.isFinite(pageSize) ? pageSize : undefined,
  );
  return json(listing);
}

export async function handleCompactLogs(env: Env, user: SessionUser): Promise<Response> {
  if (!isMainAdmin(user)) return error(403, 'Main Admin only.');
  const retention = Math.max(1, Number(env.LOG_RETENTION_DAYS ?? '30') || 30);
  const summary = await compactAndPruneR2Logs(env, retention);
  return json({ ok: true, retentionDays: retention, summary });
}

export async function handleQueryAppLogs(request: Request, env: Env, user: SessionUser): Promise<Response> {
  const canViewLogs = isGenericAdmin(user) || (isMainAdmin(user) && (await hasModuleAccess(env, user, 'module.logs')));
  if (!canViewLogs) return error(403, 'Application Logs access is restricted to authorized administrators.');

  const url = new URL(request.url);
  const from = url.searchParams.get('from')?.trim() || '';
  const to = url.searchParams.get('to')?.trim() || '';
  const userQuery = url.searchParams.get('user')?.trim().toLowerCase() || '';
  const role = url.searchParams.get('role')?.trim().toUpperCase() || '';
  const eventType = url.searchParams.get('eventType')?.trim() || '';
  const moduleName = url.searchParams.get('module')?.trim() || '';
  const status = url.searchParams.get('status')?.trim().toUpperCase() || '';
  const q = url.searchParams.get('q')?.trim().toLowerCase() || '';

  const pageNum = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1);
  const rawSize = Number.parseInt(url.searchParams.get('pageSize') ?? '10', 10) || 10;
  const pageSize = [10, 25, 50, 100].includes(rawSize) ? rawSize : 10;
  const offset = (pageNum - 1) * pageSize;

  const conditions: string[] = ['1 = 1'];
  const binds: unknown[] = [];

  if (from && Number.isFinite(Date.parse(from))) {
    conditions.push('al.createdAt >= ?');
    binds.push(new Date(from).toISOString());
  }
  if (to && Number.isFinite(Date.parse(to))) {
    const endIso = to.length === 10 ? `${to}T23:59:59.999Z` : new Date(to).toISOString();
    conditions.push('al.createdAt <= ?');
    binds.push(endIso);
  }
  if (userQuery) {
    conditions.push('(lower(COALESCE(al.userName,\'\')) LIKE ? OR lower(COALESCE(al.userId,\'\')) LIKE ?)');
    binds.push(`%${userQuery}%`, `%${userQuery}%`);
  }
  if (role && role !== 'ALL') {
    conditions.push('upper(COALESCE(al.userRole,\'\')) = ?');
    binds.push(role);
  }
  if (eventType && eventType !== 'ALL') {
    conditions.push('al.eventType = ?');
    binds.push(eventType);
  }
  if (moduleName && moduleName !== 'ALL') {
    conditions.push('al.module = ?');
    binds.push(moduleName);
  }
  if (status && status !== 'ALL') {
    conditions.push('upper(al.status) = ?');
    binds.push(status);
  }
  if (q) {
    conditions.push(
      `(lower(al.action) LIKE ? OR lower(al.eventType) LIKE ? OR lower(al.module) LIKE ? OR lower(COALESCE(al.userName,'')) LIKE ? OR lower(COALESCE(al.targetId,'')) LIKE ? OR lower(COALESCE(al.details,'')) LIKE ?)`,
    );
    const pat = `%${q}%`;
    binds.push(pat, pat, pat, pat, pat, pat);
  }

  const whereSql = conditions.join(' AND ');
  const [countRow, categoryRes, statusRes, rows] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS total FROM ApplicationLog al WHERE ${whereSql}`)
      .bind(...binds)
      .first<{ total: number }>(),
    env.DB.prepare(
      `SELECT al.eventType, COUNT(*) AS count
       FROM ApplicationLog al
       GROUP BY al.eventType
       ORDER BY count DESC, al.eventType ASC`,
    ).all<{ eventType: string; count: number }>(),
    env.DB.prepare(
      `SELECT upper(al.status) AS status, COUNT(*) AS count
       FROM ApplicationLog al
       GROUP BY upper(al.status)
       ORDER BY count DESC`,
    ).all<{ status: string; count: number }>(),
    env.DB.prepare(
      `SELECT al.id, al.userId, al.userName, al.userRole, al.eventType, al.module, al.action,
              al.targetType, al.targetId, al.previousValue, al.newValue, al.status,
              al.errorDetails, al.details, al.ipAddress, al.createdAt
       FROM ApplicationLog al
       WHERE ${whereSql}
       ORDER BY al.createdAt DESC
       LIMIT ? OFFSET ?`,
    )
      .bind(...binds, pageSize, offset)
      .all(),
  ]);

  const total = countRow?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return json({
    items: rows.results ?? [],
    total,
    page: Math.min(pageNum, totalPages),
    pageSize,
    totalPages,
    categorySummary: categoryRes.results ?? [],
    statusSummary: statusRes.results ?? [],
  });
}
