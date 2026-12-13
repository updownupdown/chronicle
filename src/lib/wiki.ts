/**
 * Wikipedia content for the deep dives, loaded in the player's browser.
 * Everything here is optional: the app works without it, and a failure just
 * leaves the card's own text in place.
 */

export interface WikiSection {
  title: string;
  level: number;
  paragraphs: string[];
}

export interface WikiArticle {
  title: string;
  description?: string;
  lead: string[];
  sections: WikiSection[];
  pageUrl: string;
  image?: { url: string; width: number; height: number };
}

export interface WikiMedia {
  url: string;
  caption: string;
}

const API = 'https://en.wikipedia.org/w/api.php';
const REST = 'https://en.wikipedia.org/api/rest_v1';
const SKIP = /^(see also|references|notes|footnotes|citations|further reading|external links|bibliography|sources|gallery|works cited|explanatory notes|notes and references|literature|primary sources|secondary sources)$/i;

const articleCache = new Map<string, Promise<WikiArticle | null>>();
const mediaCache = new Map<string, Promise<WikiMedia[]>>();

function titleFromSlug(slug: string): string {
  try {
    return decodeURIComponent(slug).replace(/_/g, ' ');
  } catch {
    return slug.replace(/_/g, ' ');
  }
}

function clean(p: string): string {
  return p
    .trim()
    .replace(/^[.,;:]\s*/, '') // left behind where a template was removed
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/([a-z\)\]])\.([A-Z])/g, '$1. $2') // "unorthodox.Starting" where two paragraphs ran together
    .replace(/\(\s*[;,]?\s*\)/g, '')
    .replace(/\s{2,}/g, ' ');
}

function toParagraphs(text: string): string[] {
  return text
    .split(/\n+/)
    .map(clean)
    .filter((p) => p.length > 1 && !/\{\\displaystyle|\\[a-z]+\{/.test(p));
}

export function fetchArticle(slug: string): Promise<WikiArticle | null> {
  const cached = articleCache.get(slug);
  if (cached) return cached;
  const title = titleFromSlug(slug);
  const params = new URLSearchParams({
    action: 'query',
    prop: 'extracts|pageimages|description|info',
    explaintext: '1',
    exsectionformat: 'wiki',
    redirects: '1',
    piprop: 'thumbnail',
    pithumbsize: '1200',
    inprop: 'url',
    titles: title,
    format: 'json',
    formatversion: '2',
    origin: '*',
  });
  const p = fetch(`${API}?${params}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      const page = data?.query?.pages?.[0];
      if (!page || page.missing || !page.extract) return null;
      const parts = String(page.extract).split(/^(={2,5}) *(.+?) *\1\s*$/m);
      const lead = toParagraphs(parts[0] ?? '');
      const sections: WikiSection[] = [];
      for (let i = 1; i < parts.length; i += 3) {
        const level = (parts[i] ?? '==').length;
        const heading = (parts[i + 1] ?? '').trim();
        const body = toParagraphs(parts[i + 2] ?? '');
        if (!heading) continue;
        sections.push({ title: heading, level, paragraphs: body });
      }
      // Drop reference-style sections and anything nested under them.
      const kept: WikiSection[] = [];
      let skipping = false;
      for (const s of sections) {
        if (s.level === 2) skipping = SKIP.test(s.title);
        if (!skipping) kept.push(s);
      }
      const thumb = page.thumbnail;
      return {
        title: page.title,
        description: page.description,
        lead,
        sections: kept,
        pageUrl: page.fullurl ?? `https://en.wikipedia.org/wiki/${slug}`,
        image: thumb?.source ? { url: thumb.source, width: thumb.width, height: thumb.height } : undefined,
      } satisfies WikiArticle;
    })
    .catch(() => null)
    .then((a) => {
      // A failed load (offline for a moment) is tried again next time.
      if (!a) articleCache.delete(slug);
      return a;
    });
  articleCache.set(slug, p);
  return p;
}

/** Pictures used in the article, with their captions. */
export function fetchMedia(slug: string): Promise<WikiMedia[]> {
  const cached = mediaCache.get(slug);
  if (cached) return cached;
  const p: Promise<WikiMedia[]> = fetch(`${REST}/page/media-list/${encodeURIComponent(titleFromSlug(slug).replace(/ /g, '_'))}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((data): WikiMedia[] | null => {
      if (!data) return null;
      const out: WikiMedia[] = [];
      const seen = new Set<string>();
      for (const it of data?.items ?? []) {
        if (it.type !== 'image') continue;
        const t = String(it.title ?? '');
        if (/\.svg$/i.test(t) || /(icon|logo|flag|symbol|signature|commons-|wiki|question_book|edit-clear|padlock)/i.test(t)) continue;
        const src = it.srcset?.[it.srcset.length - 1]?.src ?? it.srcset?.[0]?.src;
        if (!src) continue;
        const url = src.startsWith('//') ? `https:${src}` : src;
        if (seen.has(url)) continue;
        seen.add(url);
        const caption = String(it.caption?.text ?? '').replace(/\[(?:\d+|[a-z]|note \d+|[a-z ]{0,24}needed|circular reference|dubious|verification)\]/gi, '').replace(/\s+([,.;:])/g, '$1').trim();
        out.push({ url, caption });
        if (out.length >= 12) break;
      }
      return out;
    })
    .catch(() => null)
    .then((m) => {
      if (!m) mediaCache.delete(slug);
      return m ?? [];
    });
  mediaCache.set(slug, p);
  return p;
}
