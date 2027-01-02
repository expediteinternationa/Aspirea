const SAFE_INLINE_TAG_RE = /<\/?(br|span|strong|em|b|i|u|small)(\s[^>]*)?>/gi;
const DANGEROUS_BLOCK_RE = /<(script|style|iframe|object|embed|svg|math|form|textarea)[^>]*>[\s\S]*?<\/\1>/gi;
const CLASS_ATTR_RE = /\bclass\s*=\s*(?:"([a-z0-9 _-]+)"|'([a-z0-9 _-]+)')/i;

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Sanitizes CMS-supplied inline rich headings/copy while preserving safe
 * typography tags (`<br />`, `<span class="...">`, `<strong>`, `<em>`, `<b>`, `<i>`, `<u>`, `<small>`).
 */
export function sanitizeRichInlineHtml(raw: unknown): string {
  if (typeof raw !== 'string' || !raw) return '';
  const withoutDangerousBlocks = raw.replace(DANGEROUS_BLOCK_RE, '');

  let out = '';
  let lastIndex = 0;
  SAFE_INLINE_TAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = SAFE_INLINE_TAG_RE.exec(withoutDangerousBlocks)) !== null) {
    if (match.index > lastIndex) {
      out += escapeHtmlText(withoutDangerousBlocks.slice(lastIndex, match.index));
    }
    const fullTag = match[0];
    const tagName = match[1].toLowerCase();
    const isClosing = fullTag.startsWith('</');
    const rawAttrs = match[2] ?? '';

    if (tagName === 'br') {
      out += isClosing ? '' : '<br />';
    } else if (isClosing) {
      out += `</${tagName}>`;
    } else if (tagName === 'span') {
      const clsMatch = CLASS_ATTR_RE.exec(rawAttrs);
      const cls = (clsMatch?.[1] ?? clsMatch?.[2] ?? '').trim();
      out += cls ? `<span class="${cls}">` : '<span>';
    } else {
      out += `<${tagName}>`;
    }
    lastIndex = SAFE_INLINE_TAG_RE.lastIndex;
  }

  if (lastIndex < withoutDangerousBlocks.length) {
    out += escapeHtmlText(withoutDangerousBlocks.slice(lastIndex));
  }
  return out;
}

/**
 * Validates public/navigation/link URLs and blocks javascript:/data:/vbscript:/protocol-relative injection.
 */
export function sanitizeHref(raw: unknown, fallback = '#'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return fallback;
  if (cleaned.startsWith('#')) return cleaned;
  if (cleaned.startsWith('/')) {
    return cleaned.startsWith('//') ? fallback : cleaned;
  }
  try {
    const parsed = new URL(cleaned);
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:' ||
      parsed.protocol === 'tel:'
    ) {
      return cleaned;
    }
  } catch {
    return fallback;
  }
  return fallback;
}
