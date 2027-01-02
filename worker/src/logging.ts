import { clientIp } from './security';
import type { AppLogRecord, Env, LogLevel, SessionUser } from './types';

const SENSITIVE_KEY_RE =
  /password|passwd|secret|token|cookie|authorization|csrf|session|hash|apikey|privatekey|apppassword|clientsecret|refreshtoken|accesstoken|encryptedsecrets|xoauth2|credential/i;

export function resolveLogBucket(env: Env): { bucket: R2Bucket; bucketLabel: string } {
  if (env.LOGS_BUCKET) {
    return { bucket: env.LOGS_BUCKET, bucketLabel: 'aspirea-website-logs' };
  }
  return { bucket: env.MEDIA_BUCKET, bucketLabel: 'aspirea-website-media (logs/ prefix)' };
}

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function newTraceId(): string {
  return randomHex(16);
}

export function newSpanId(): string {
  return randomHex(8);
}

export function toNanoseconds(isoOrMs: string | number): string {
  const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  const validMs = Number.isFinite(ms) ? ms : Date.now();
  return `${Math.trunc(validMs)}000000`;
}

export function sanitizeValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > 1500 ? `${value.slice(0, 1500)}…` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (depth >= 4) return '[TRUNCATED]';

  if (Array.isArray(value)) {
    return value.slice(0, 40).map((item) => sanitizeValue(item, depth + 1));
  }

  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>).slice(0, 40);
    for (const [key, val] of entries) {
      if (SENSITIVE_KEY_RE.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = sanitizeValue(val, depth + 1);
      }
    }
    return out;
  }

  return String(value);
}

export type TraceContext = {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  requestId: string;
};

export function parseTraceContext(request: Request): TraceContext {
  const tp = request.headers.get('traceparent')?.trim() ?? '';
  const tpMatch = /^00-([0-9a-f]{32})-([0-9a-f]{16})-[0-9a-f]{2}$/i.exec(tp);
  const xTrace = request.headers.get('x-trace-id')?.trim() ?? '';
  const xReq = request.headers.get('x-request-id')?.trim() ?? '';

  let traceId = tpMatch?.[1]?.toLowerCase() ?? '';
  if (!traceId && /^[0-9a-f]{16,32}$/i.test(xTrace)) {
    traceId = xTrace.toLowerCase().padStart(32, '0');
  }
  if (!traceId || /^0+$/.test(traceId)) {
    traceId = newTraceId();
  }

  const parentSpanId = tpMatch?.[2]?.toLowerCase();
  const spanId = newSpanId();
  const requestId = xReq && xReq.length <= 64 ? xReq : crypto.randomUUID();

  return { traceId, spanId, parentSpanId, requestId };
}

export function formatTraceparent(traceId: string, spanId: string): string {
  return `00-${traceId}-${spanId}-01`;
}

function partitionSegments(date: Date): { dt: string; hr: string } {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hr = String(date.getUTCHours()).padStart(2, '0');
  return { dt: `${yyyy}-${mm}-${dd}`, hr };
}

export function formatSystemTimestamp(date: Date = new Date()): string {
  return date.toISOString()
    .replaceAll('-', '')
    .replaceAll(':', '')
    .replaceAll('.', '')
    .replace('T', '-');
}

export function buildLogObjectKey(date: Date, traceId: string, suffix = randomHex(4)): string {
  const { dt, hr } = partitionSegments(date);
  return `logs/dt=${dt}/hr=${hr}/system-${formatSystemTimestamp(date)}_${date.getTime()}_${traceId}_${suffix}.ndjson`;
}

export async function writeLogBatchToR2(
  env: Env,
  records: AppLogRecord[],
  traceIdOverride?: string,
): Promise<{ key: string; count: number } | null> {
  if (records.length === 0) return null;
  const { bucket } = resolveLogBucket(env);
  const now = new Date();
  const traceId = traceIdOverride ?? records[0].traceId ?? newTraceId();
  const key = buildLogObjectKey(now, traceId);
  const ndjson = `${records.map((r) => JSON.stringify(r)).join('\n')}\n`;

  const maxLevel = records.some((r) => r.level === 'error')
    ? 'error'
    : records.some((r) => r.level === 'warn')
      ? 'warn'
      : 'info';

  await bucket.put(key, ndjson, {
    httpMetadata: { contentType: 'application/x-ndjson; charset=utf-8' },
    customMetadata: {
      service: records[0].service,
      environment: records[0].environment,
      level: maxLevel,
      traceId,
      count: String(records.length),
    },
  });

  return { key, count: records.length };
}

export class RequestLogger {
  readonly trace: TraceContext;
  readonly startedAt: number;
  readonly environment: string;
  readonly method: string;
  readonly path: string;
  readonly ip: string;
  readonly country?: string;
  readonly colo?: string;
  readonly userAgent?: string;
  private user?: { id: string; role: string };
  private records: AppLogRecord[] = [];
  private flushed = false;

  constructor(request: Request, env: Env) {
    this.trace = parseTraceContext(request);
    this.startedAt = Date.now();
    this.environment = env.LOG_ENVIRONMENT?.trim() || 'production';
    const url = new URL(request.url);
    this.method = request.method;
    this.path = url.pathname;
    this.ip = clientIp(request);
    const cf = (request as Request & { cf?: { country?: string; colo?: string } }).cf;
    this.country = cf?.country;
    this.colo = cf?.colo;
    this.userAgent = request.headers.get('user-agent')?.slice(0, 180) ?? undefined;
  }

  setUser(user: Pick<SessionUser, 'id' | 'role'> | null | undefined) {
    if (user) this.user = { id: user.id, role: user.role };
  }

  private push(level: LogLevel, event: string, message: string, extra: Partial<AppLogRecord> = {}) {
    const ts = new Date().toISOString();
    const record: AppLogRecord = {
      timestamp: ts,
      tsNs: toNanoseconds(ts),
      level,
      service: 'aspirea-worker',
      environment: this.environment,
      traceId: this.trace.traceId,
      spanId: extra.spanId ?? newSpanId(),
      parentSpanId: extra.parentSpanId ?? this.trace.spanId,
      requestId: this.trace.requestId,
      event,
      message,
      method: this.method,
      path: this.path,
      clientIp: this.ip,
      ...(this.country ? { country: this.country } : {}),
      ...(this.colo ? { colo: this.colo } : {}),
      ...(this.userAgent ? { userAgent: this.userAgent } : {}),
      ...(this.user ? { userId: this.user.id, userRole: this.user.role } : {}),
      ...extra,
      ...(extra.attributes ? { attributes: sanitizeValue(extra.attributes) as Record<string, unknown> } : {}),
    };
    this.records.push(record);
  }

  info(event: string, message: string, attributes?: Record<string, unknown>) {
    this.push('info', event, message, attributes ? { attributes } : {});
  }

  warn(event: string, message: string, attributes?: Record<string, unknown>) {
    this.push('warn', event, message, attributes ? { attributes } : {});
  }

  error(event: string, message: string, err?: unknown, attributes?: Record<string, unknown>) {
    const errObj =
      err instanceof Error
        ? { name: err.name, message: err.message, stack: err.stack?.slice(0, 2000) }
        : err
          ? { name: 'Error', message: String(err) }
          : undefined;
    this.push('error', event, message, {
      ...(errObj ? { error: errObj } : {}),
      ...(attributes ? { attributes } : {}),
    });
  }

  addExternalRecords(records: AppLogRecord[]) {
    for (const r of records) {
      this.records.push(r);
    }
  }

  async flush(env: Env, status: number, extraAttributes?: Record<string, unknown>): Promise<void> {
    if (this.flushed) return;
    this.flushed = true;

    const durationMs = Math.max(0, Date.now() - this.startedAt);
    const level: LogLevel = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
    const ts = new Date().toISOString();

    const httpRecord: AppLogRecord = {
      timestamp: ts,
      tsNs: toNanoseconds(ts),
      level,
      service: 'aspirea-worker',
      environment: this.environment,
      traceId: this.trace.traceId,
      spanId: this.trace.spanId,
      ...(this.trace.parentSpanId ? { parentSpanId: this.trace.parentSpanId } : {}),
      requestId: this.trace.requestId,
      event: 'http.request',
      message: `${this.method} ${this.path} -> ${status} (${durationMs}ms)`,
      method: this.method,
      path: this.path,
      status,
      durationMs,
      clientIp: this.ip,
      ...(this.country ? { country: this.country } : {}),
      ...(this.colo ? { colo: this.colo } : {}),
      ...(this.userAgent ? { userAgent: this.userAgent } : {}),
      ...(this.user ? { userId: this.user.id, userRole: this.user.role } : {}),
      ...(extraAttributes ? { attributes: sanitizeValue(extraAttributes) as Record<string, unknown> } : {}),
    };

    const batch = [...this.records, httpRecord];
    if (level === 'error') {
      console.error(JSON.stringify(httpRecord));
    } else {
      console.log(JSON.stringify(httpRecord));
    }

    try {
      await writeLogBatchToR2(env, batch, this.trace.traceId);
    } catch (err) {
      console.error('Failed to persist logs to R2:', err instanceof Error ? err.message : String(err));
    }
  }
}

export type LogQueryFilters = {
  from?: string;
  to?: string;
  level?: string;
  service?: string;
  traceId?: string;
  path?: string;
  event?: string;
  q?: string;
  limit?: number;
  page?: number;
  pageSize?: number;
};

function enumerateHourPartitions(fromMs: number, toMs: number): { dt: string; hr: string }[] {
  const safeEnd = Math.max(fromMs, toMs);
  const maxWindowMs = 72 * 60 * 60 * 1000;
  const safeStart = Math.max(fromMs, safeEnd - maxWindowMs);
  const cursor = new Date(safeEnd);
  cursor.setUTCMinutes(0, 0, 0);

  const partitions: { dt: string; hr: string }[] = [];
  while (cursor.getTime() >= safeStart - 3600 * 1000 && partitions.length < 75) {
    partitions.push(partitionSegments(cursor));
    cursor.setUTCHours(cursor.getUTCHours() - 1);
  }
  return partitions;
}

async function listR2KeysDescending(bucket: R2Bucket, prefix: string, maxCollect = 2000): Promise<string[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const listed = await bucket.list({ prefix, limit: 500, cursor });
    for (const obj of listed.objects ?? []) {
      keys.push(obj.key);
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor && keys.length < maxCollect);
  return keys.sort().reverse();
}

export async function queryR2Logs(
  env: Env,
  filters: LogQueryFilters = {},
): Promise<{
  logs: AppLogRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  scannedObjects: number;
  truncated: boolean;
  bucket: string;
}> {
  const { bucket, bucketLabel } = resolveLogBucket(env);
  const now = Date.now();
  const hasExplicitTo = Boolean(filters.to && Number.isFinite(Date.parse(filters.to)));
  const toMs = hasExplicitTo ? Date.parse(filters.to!) : now + 60_000;
  const fromMs =
    filters.from && Number.isFinite(Date.parse(filters.from))
      ? Date.parse(filters.from)
      : now - 24 * 60 * 60 * 1000;
  const limit = Math.min(500, Math.max(1, filters.limit ?? 120));
  const hasExplicitPage = typeof filters.page === 'number' || typeof filters.pageSize === 'number';
  const pageNum = Math.max(1, filters.page ?? 1);
  const pageSize = hasExplicitPage
    ? [10, 25, 50, 100].includes(filters.pageSize ?? 10)
      ? (filters.pageSize as number)
      : 10
    : limit;
  const collectCap = Math.min(1000, Math.max(limit * 2, pageNum * pageSize + 150));

  const levelFilter = filters.level?.trim().toLowerCase() || '';
  const serviceFilter = filters.service?.trim().toLowerCase() || '';
  const traceFilter = filters.traceId?.trim().toLowerCase() || '';
  const pathFilter = filters.path?.trim().toLowerCase() || '';
  const eventFilter = filters.event?.trim().toLowerCase() || '';
  const qFilter = filters.q?.trim().toLowerCase() || '';

  const partitions = enumerateHourPartitions(fromMs, toMs);
  const candidateKeys: string[] = [];

  for (const part of partitions) {
    if (candidateKeys.length >= 220) break;
    const prefixes = [
      `logs/dt=${part.dt}/hr=${part.hr}/`,
      `logs/archive/dt=${part.dt}/hr=${part.hr}/`,
    ];
    for (const prefix of prefixes) {
      const keys = await listR2KeysDescending(bucket, prefix);
      for (const k of keys) {
        if (traceFilter && !prefix.includes('/archive/') && !k.toLowerCase().includes(traceFilter)) {
          // Still check archive files, only skip unarchived fragment keys that carry another traceId
          const parts = k.split('_');
          if (parts.length >= 2 && parts[1].toLowerCase() !== traceFilter) continue;
        }
        candidateKeys.push(k);
        if (candidateKeys.length >= 220) break;
      }
      if (candidateKeys.length >= 220) break;
    }
  }

  const matched: AppLogRecord[] = [];
  let scannedObjects = 0;
  let truncated = false;
  const MAX_READS = 140;

  for (const key of candidateKeys) {
    if (scannedObjects >= MAX_READS) {
      truncated = true;
      break;
    }
    const obj = await bucket.get(key);
    scannedObjects += 1;
    if (!obj) continue;
    const text = await obj.text();
    const lines = text.split('\n');
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const line = lines[i].trim();
      if (!line) continue;
      let rec: AppLogRecord;
      try {
        rec = JSON.parse(line) as AppLogRecord;
      } catch {
        continue;
      }
      const tsMs = Date.parse(rec.timestamp);
      if (Number.isFinite(tsMs) && (tsMs < fromMs || tsMs > toMs)) continue;
      if (levelFilter && rec.level.toLowerCase() !== levelFilter) continue;
      if (serviceFilter && rec.service.toLowerCase() !== serviceFilter) continue;
      if (traceFilter && rec.traceId.toLowerCase() !== traceFilter) continue;
      if (pathFilter && !(rec.path ?? '').toLowerCase().includes(pathFilter)) continue;
      if (eventFilter && !rec.event.toLowerCase().includes(eventFilter)) continue;
      if (qFilter && !line.toLowerCase().includes(qFilter)) continue;

      matched.push(rec);
      if (matched.length >= collectCap) {
        truncated = true;
        break;
      }
    }
    if (matched.length >= collectCap) break;
  }

  matched.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(pageNum, totalPages);
  const offset = (safePage - 1) * pageSize;

  return {
    logs: hasExplicitPage ? matched.slice(offset, offset + pageSize) : matched.slice(0, limit),
    total,
    page: safePage,
    pageSize,
    totalPages,
    scannedObjects,
    truncated,
    bucket: bucketLabel,
  };
}

export async function listR2LogObjects(
  env: Env,
  prefix = 'logs/',
  limit = 100,
  page?: number,
  pageSize?: number,
): Promise<{
  bucket: string;
  objects: { key: string; size: number; uploaded: string }[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}> {
  const { bucket, bucketLabel } = resolveLogBucket(env);
  const safePrefix = prefix.startsWith('logs/') ? prefix : 'logs/';
  const targetLimit = Math.min(500, Math.max(1, limit));
  const hasExplicitPage = typeof page === 'number' || typeof pageSize === 'number';
  const safeSize = hasExplicitPage && [10, 25, 50, 100].includes(pageSize ?? 10) ? (pageSize as number) : hasExplicitPage ? 10 : targetLimit;
  const safePageNum = Math.max(1, page ?? 1);
  const collected: { key: string; size: number; uploaded: string }[] = [];
  let cursor: string | undefined;
  do {
    const res = await bucket.list({ prefix: safePrefix, limit: 500, cursor });
    for (const o of res.objects ?? []) {
      collected.push({
        key: o.key,
        size: o.size,
        uploaded: o.uploaded.toISOString(),
      });
    }
    cursor = res.truncated ? res.cursor : undefined;
  } while (cursor && collected.length < 2000);

  const sorted = collected.sort((a, b) => b.key.localeCompare(a.key));
  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const clampedPage = Math.min(safePageNum, totalPages);
  const offset = (clampedPage - 1) * safeSize;
  const objects = hasExplicitPage ? sorted.slice(offset, offset + safeSize) : sorted.slice(0, targetLimit);
  return {
    bucket: bucketLabel,
    objects,
    total,
    page: clampedPage,
    pageSize: safeSize,
    totalPages,
  };
}

export type R2CompactionSummary = {
  compactedBatches: number;
  compactedObjects: number;
  deletedExpiredObjects: number;
};

export async function compactAndPruneR2Logs(env: Env, retentionDays = 30): Promise<R2CompactionSummary> {
  const { bucket } = resolveLogBucket(env);
  const now = Date.now();
  const cutoffMs = now - Math.max(1, retentionDays) * 24 * 60 * 60 * 1000;
  const currentPartition = partitionSegments(new Date(now - 60 * 60 * 1000));
  const currentHourKey = `${currentPartition.dt}/${currentPartition.hr}`;

  let compactedBatches = 0;
  let compactedObjects = 0;
  let deletedExpiredObjects = 0;

  const list = await bucket.list({ prefix: 'logs/', limit: 500 });
  const byHour = new Map<string, R2Object[]>();
  const expiredKeys: string[] = [];

  for (const obj of list.objects ?? []) {
    const dtMatch = /dt=(\d{4}-\d{2}-\d{2})\/hr=(\d{2})\//.exec(obj.key);
    if (!dtMatch) continue;
    const [, dt, hr] = dtMatch;
    const partitionDateMs = Date.parse(`${dt}T${hr}:00:00.000Z`);
    if (Number.isFinite(partitionDateMs) && partitionDateMs < cutoffMs) {
      expiredKeys.push(obj.key);
      continue;
    }
    if (obj.key.startsWith('logs/archive/')) continue;
    if (`${dt}/${hr}` >= currentHourKey) continue;

    const arr = byHour.get(`${dt}/${hr}`) ?? [];
    arr.push(obj);
    byHour.set(`${dt}/${hr}`, arr);
  }

  if (expiredKeys.length > 0) {
    await bucket.delete(expiredKeys);
    deletedExpiredObjects = expiredKeys.length;
  }

  for (const [hourKey, objs] of byHour.entries()) {
    if (objs.length < 3 || compactedBatches >= 5) continue;
    const [dt, hr] = hourKey.split('/');
    const chunk = objs.slice(0, 60);
    const parts: string[] = [];
    const mergedKeys: string[] = [];
    for (const o of chunk) {
      const got = await bucket.get(o.key);
      if (!got) continue;
      const body = (await got.text()).trim();
      if (body) parts.push(body);
      mergedKeys.push(o.key);
    }
    if (parts.length > 0) {
      const archiveKey = `logs/archive/dt=${dt}/hr=${hr}/compact-system-${formatSystemTimestamp(new Date(now))}_${now}-${randomHex(4)}.ndjson`;
      await bucket.put(archiveKey, `${parts.join('\n')}\n`, {
        httpMetadata: { contentType: 'application/x-ndjson; charset=utf-8' },
        customMetadata: { compactedFrom: String(mergedKeys.length) },
      });
      await bucket.delete(mergedKeys);
      compactedBatches += 1;
      compactedObjects += mergedKeys.length;
    }
  }

  return { compactedBatches, compactedObjects, deletedExpiredObjects };
}
