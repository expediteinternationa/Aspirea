'use client';

export type ClientLogLevel = 'debug' | 'info' | 'warn' | 'error';

export type ClientLogEntry = {
  timestamp: string;
  level: ClientLogLevel;
  traceId: string;
  spanId: string;
  event: string;
  message: string;
  path?: string;
  durationMs?: number;
  error?: { name: string; message: string; stack?: string };
  attributes?: Record<string, unknown>;
};

const cmsBase = (process.env.NEXT_PUBLIC_CMS_API ?? '').replace(/\/$/, '');
const MAX_QUEUE = 20;
const FLUSH_INTERVAL_MS = 4000;

let queue: ClientLogEntry[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let currentTraceId = '';
let consecutiveFailures = 0;
let nextFlushAllowedAt = 0;

function randomHex(byteLength: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(byteLength);
    crypto.getRandomValues(bytes);
    return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let out = '';
  for (let i = 0; i < byteLength * 2; i += 1) {
    out += Math.floor(Math.random() * 16).toString(16);
  }
  return out;
}

export function createTraceId(): string {
  return randomHex(16);
}

export function createSpanId(): string {
  return randomHex(8);
}

export function getActiveTraceId(): string {
  if (!currentTraceId) currentTraceId = createTraceId();
  return currentTraceId;
}

export function rotateTraceId(): string {
  currentTraceId = createTraceId();
  return currentTraceId;
}

export function buildTraceHeaders(traceId = getActiveTraceId()): Record<string, string> {
  const spanId = createSpanId();
  return {
    'x-trace-id': traceId,
    traceparent: `00-${traceId}-${spanId}-01`,
  };
}

function scheduleFlush() {
  if (typeof window === 'undefined' || flushTimer !== null) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushLogs();
  }, FLUSH_INTERVAL_MS);
}

export async function flushLogs(useBeacon = false): Promise<void> {
  if (typeof window === 'undefined' || !cmsBase || queue.length === 0) return;
  if (!useBeacon && Date.now() < nextFlushAllowedAt) return;
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }

  const batch = queue.splice(0, 25);
  const endpoint = `${cmsBase}/api/public/logs`;
  const payload = JSON.stringify({ events: batch });

  if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    const blob = new Blob([payload], { type: 'text/plain;charset=UTF-8' });
    const sent = navigator.sendBeacon(endpoint, blob);
    if (sent) return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: payload,
      keepalive: true,
      signal: controller.signal,
    });
    if (res.ok) {
      consecutiveFailures = 0;
      nextFlushAllowedAt = 0;
    } else {
      throw new Error(`HTTP ${res.status}`);
    }
  } catch {
    consecutiveFailures = Math.min(consecutiveFailures + 1, 5);
    nextFlushAllowedAt = Date.now() + Math.min(60_000, 2000 * 2 ** consecutiveFailures);
    // Re-queue up to MAX_QUEUE on transient failure without looping endlessly
    if (queue.length < MAX_QUEUE) {
      queue = [...batch.slice(0, MAX_QUEUE - queue.length), ...queue];
    }
  } finally {
    clearTimeout(timeout);
  }
}

export function logClientEvent(
  event: string,
  message: string,
  options: {
    level?: ClientLogLevel;
    traceId?: string;
    path?: string;
    durationMs?: number;
    error?: unknown;
    attributes?: Record<string, unknown>;
    immediate?: boolean;
  } = {},
): string {
  const traceId = options.traceId || getActiveTraceId();
  if (typeof window === 'undefined' || !cmsBase) return traceId;

  const entry: ClientLogEntry = {
    timestamp: new Date().toISOString(),
    level: options.level ?? 'info',
    traceId,
    spanId: createSpanId(),
    event,
    message,
    path: options.path ?? window.location.pathname,
    ...(typeof options.durationMs === 'number' ? { durationMs: Math.round(options.durationMs) } : {}),
    ...(options.error
      ? {
          error:
            options.error instanceof Error
              ? { name: options.error.name, message: options.error.message, stack: options.error.stack?.slice(0, 1500) }
              : { name: 'Error', message: String(options.error) },
        }
      : {}),
    ...(options.attributes ? { attributes: options.attributes } : {}),
  };

  queue.push(entry);
  if (queue.length >= 8 || options.level === 'error' || options.immediate) {
    void flushLogs();
  } else {
    scheduleFlush();
  }
  return traceId;
}

export function logClientError(event: string, err: unknown, attributes?: Record<string, unknown>): string {
  const msg = err instanceof Error ? err.message : String(err);
  return logClientEvent(event, msg, {
    level: 'error',
    error: err,
    attributes,
    immediate: true,
  });
}
