const cmsBase = (process.env.NEXT_PUBLIC_CMS_API ?? '').replace(/\/$/, '');

/** Resolves CMS asset URLs (images, videos, PDFs) uploaded via R2 /api paths against NEXT_PUBLIC_CMS_API. */
export function resolveCmsAsset(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('/api/') && cmsBase) return `${cmsBase}${url}`;
  return url;
}
