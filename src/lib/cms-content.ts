'use client';

import { useEffect, useState } from 'react';
import { buildTraceHeaders } from '@/lib/logger';
export { resolveCmsAsset } from '@/lib/cms-asset';

const base = (process.env.NEXT_PUBLIC_CMS_API ?? '').replace(/\/$/, '');

export type PublicSection<T = unknown> = { sectionKey: string; content: T };
export type PublicPage<T = unknown> = { sections: PublicSection<T>[] };
export type PublicSettings = { maintenanceMode: boolean; maintenanceMessage: string; blogFeedUrl?: string };

const inflightPages = new Map<string, Promise<PublicPage | null>>();

function fetchPublicPage(pageSlug: string): Promise<PublicPage | null> {
  if (!base) return Promise.resolve(null);
  const existing = inflightPages.get(pageSlug);
  if (existing) return existing;

  const promise = fetch(`${base}/api/public/pages/${pageSlug}`, { headers: buildTraceHeaders() })
    .then((res) => (res.ok ? (res.json() as Promise<PublicPage>) : null))
    .catch(() => null)
    .finally(() => {
      inflightPages.delete(pageSlug);
    });

  inflightPages.set(pageSlug, promise);
  return promise;
}

/**
 * Loads a published CMS section by page slug and section key.
 * Renders the static fallback first, then swaps in the CMS content when it arrives.
 */
export function useCmsSection<T>(pageSlug: string, sectionKey: string, fallback: T): T {
  const [value, setValue] = useState<T>(fallback);

  useEffect(() => {
    if (!base) return;
    let active = true;
    void fetchPublicPage(pageSlug).then((data) => {
      const match = data?.sections.find((section) => section.sectionKey === sectionKey);
      if (active && match?.content !== undefined) setValue(match.content as T);
    });
    return () => {
      active = false;
    };
  }, [pageSlug, sectionKey]);

  return value;
}

/** Unwraps either an array or a CMS wrapper object ({ items }, { clients }, etc.) safely. */
export function unwrapList<T>(raw: unknown, key: string, fallback: T[]): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const candidate = obj[key] ?? obj.items ?? obj.clients ?? obj.awards ?? obj.policies;
    if (Array.isArray(candidate)) return candidate as T[];
  }
  return fallback;
}

/** Fetches public maintenance status from the CMS Worker. */
export function useCmsSettings(): PublicSettings | null {
  const [settings, setSettings] = useState<PublicSettings | null>(null);

  useEffect(() => {
    if (!base) return;
    let active = true;
    fetch(`${base}/api/public/settings`, { headers: buildTraceHeaders() })
      .then((res) => (res.ok ? (res.json() as Promise<PublicSettings>) : null))
      .then((data) => {
        if (active && data) setSettings(data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return settings;
}
