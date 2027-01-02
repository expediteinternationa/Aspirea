'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { flushLogs, logClientError, logClientEvent, rotateTraceId } from '@/lib/logger';

export function AppTelemetry() {
  const pathname = usePathname() ?? '/';
  const initialTracked = useRef(false);

  useEffect(() => {
    const traceId = rotateTraceId();
    let durationMs: number | undefined;
    if (!initialTracked.current && typeof performance !== 'undefined') {
      initialTracked.current = true;
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      if (nav && nav.duration > 0) {
        durationMs = Math.round(nav.duration);
      }
    }

    logClientEvent('client.pageview', `Viewed ${pathname}`, {
      traceId,
      path: pathname,
      durationMs,
      attributes: {
        viewportWidth: typeof window !== 'undefined' ? window.innerWidth : undefined,
        viewportHeight: typeof window !== 'undefined' ? window.innerHeight : undefined,
      },
    });
  }, [pathname]);

  useEffect(() => {
    function onError(event: ErrorEvent) {
      logClientError('client.uncaught_error', event.error ?? event.message, {
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
      });
    }

    function onRejection(event: PromiseRejectionEvent) {
      logClientError('client.unhandled_rejection', event.reason);
    }

    function onPageHide() {
      void flushLogs(true);
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') {
        void flushLogs(true);
      }
    }

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return null;
}
