/**
 * Downloads the small copy of every picture, and who made each one, so all cards can be
 * played offline. The service worker answers from the same cache.
 */
const SMALL_CACHE = 'chronicle-small-v1';

interface Pack {
  bytes: number;
  files: string[];
}

export const canDownload = (): boolean => 'caches' in window && import.meta.env.PROD;

/** The list of pictures and their total size, or null when the site can't be reached. */
export async function packInfo(): Promise<Pack | null> {
  try {
    const res = await fetch('./art-s/pack.json', { cache: 'no-store' });
    return res.ok ? ((await res.json()) as Pack) : null;
  } catch {
    return null;
  }
}

const keyOf = (url: string): string => new URL(url, document.baseURI).href;

export async function missingFrom(pack: Pack): Promise<string[]> {
  const cache = await caches.open(SMALL_CACHE);
  const have = new Set((await cache.keys()).map((r) => r.url));
  return pack.files.filter((f) => !have.has(keyOf(f)));
}

/** Fetches what is missing, a few at a time, and clears copies of pictures that have since changed. */
export async function downloadPack(pack: Pack, onProgress: (done: number, total: number) => void): Promise<boolean> {
  const cache = await caches.open(SMALL_CACHE);
  const wanted = new Set(pack.files.map(keyOf));
  for (const r of await cache.keys()) if (!wanted.has(r.url)) await cache.delete(r);
  const queue = await missingFrom(pack);
  const total = queue.length;
  let done = 0;
  let failed = 0;
  const worker = async () => {
    // A run of failures means the connection has gone; what is saved so far stays.
    for (let f = queue.pop(); f && failed < 20; f = queue.pop()) {
      try {
        const res = await fetch(f);
        if (!res.ok) throw new Error(String(res.status));
        await cache.put(keyOf(f), res);
        onProgress(++done, total);
      } catch {
        failed += 1;
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return done === total;
}
