import type { WikiSummary } from '../types';

const cache = new Map<string, WikiSummary | null>();

export async function fetchWikiSummary(slug: string): Promise<WikiSummary | null> {
  if (cache.has(slug)) return cache.get(slug) ?? null;

  try {
    const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      cache.set(slug, null);
      return null;
    }
    const data = await res.json();
    const summary: WikiSummary = {
      title: data.title ?? slug.replace(/_/g, ' '),
      description: data.description,
      extract: data.extract ?? '',
      pageUrl: data.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${slug}`,
      originalImage: data.originalimage?.source,
      thumbnail: data.thumbnail?.source,
    };
    cache.set(slug, summary);
    return summary;
  } catch {
    cache.set(slug, null);
    return null;
  }
}
