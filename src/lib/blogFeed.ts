export type ExternalPost = { id: string; title: string; link: string; date: string; excerpt: string };

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&([a-zA-Z]+);/g, (match, name: string) => ENTITIES[name.toLowerCase()] ?? match)
    .trim();
}

function stripHtml(value: string): string {
  return decodeEntities(value.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function firstMatch(source: string, patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const match = source.match(pattern);
    if (match?.[1]) return match[1];
  }
  return '';
}

export function parseFeed(xml: string): ExternalPost[] {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];

  return blocks
    .map((block, index) => {
      const title = stripHtml(firstMatch(block, [/<title[^>]*>([\s\S]*?)<\/title>/i]));
      const link = decodeEntities(firstMatch(block, [/<link[^>]*href="([^"]+)"/i, /<link[^>]*>([\s\S]*?)<\/link>/i]));
      const rawDate = firstMatch(block, [
        /<pubDate>([\s\S]*?)<\/pubDate>/i,
        /<published>([\s\S]*?)<\/published>/i,
        /<updated>([\s\S]*?)<\/updated>/i,
        /<dc:date>([\s\S]*?)<\/dc:date>/i,
      ]);
      const parsedDate = new Date(rawDate);
      const date = Number.isNaN(parsedDate.getTime()) ? '' : parsedDate.toISOString().slice(0, 10);
      const rawExcerpt = firstMatch(block, [
        /<description>([\s\S]*?)<\/description>/i,
        /<summary[^>]*>([\s\S]*?)<\/summary>/i,
        /<content:encoded>([\s\S]*?)<\/content:encoded>/i,
        /<content[^>]*>([\s\S]*?)<\/content>/i,
      ]);
      const excerpt = stripHtml(rawExcerpt).slice(0, 220);
      return { id: `feed-${index}-${link || title}`, title, link, date, excerpt };
    })
    .filter((post) => post.title && post.link);
}

export async function fetchFeedPosts(feedUrl: string): Promise<ExternalPost[]> {
  if (!feedUrl) return [];
  try {
    const response = await fetch(feedUrl, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
      headers: { 'user-agent': 'AspireaWebsite/1.0 (+blog feed)' },
    });
    if (!response.ok) return [];
    return parseFeed(await response.text());
  } catch {
    return [];
  }
}

export function rssToJsonUrl(feedUrl: string): string {
  return `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(feedUrl)}`;
}
