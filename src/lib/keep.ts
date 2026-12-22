import type { HistoricalItem } from '../types';
import { ITEM_BY_ID } from '../data/catalog';
import { LANDMARKS } from '../data/landmarks';
import { getArtUrl, getPortraitUrl } from './art';
import { pickSix } from './daily-pick';
import { todayKey } from './gameStats';
import { readMemory } from './memory';

/** The service worker never trims this cache, and looks in it first for pictures. */
const CACHE = 'chronicle-keep-v1';
/** Small copies of pictures, shared with lib/offline.ts and never trimmed. */
const SMALL_CACHE = 'chronicle-small-v1';
const MAX_MISSED = 60;

/** Keep the pictures a player is sure to want offline: a few days of Daily six, missed cards and the landmarks. */
export async function keepPictures(): Promise<void> {
  if (!('caches' in window) || !navigator.onLine) return;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return;
  const items: (HistoricalItem | undefined)[] = [];
  for (let k = 0; k < 4; k++) {
    const d = new Date();
    d.setDate(d.getDate() + k);
    items.push(...pickSix(todayKey(d)));
  }
  items.push(...Object.keys(readMemory().missed).slice(-MAX_MISSED).map((id) => ITEM_BY_ID[id]));
  items.push(...LANDMARKS.map((l) => ITEM_BY_ID[l.id]));
  const want = new Set<string>();
  const small = new Set<string>();
  for (const it of items) {
    const url = it && (getPortraitUrl(it) ?? getArtUrl(it));
    if (!url) continue;
    want.add(new URL(url, document.baseURI).href);
    small.add(new URL(url.replace('/art/', '/art-s/'), document.baseURI).href);
  }
  try {
    const cache = await caches.open(CACHE);
    const have = new Set((await cache.keys()).map((r) => r.url));
    for (const url of have) if (!want.has(url)) await cache.delete(url);
    // One at a time, so it never competes with the game being played.
    for (const url of want) if (!have.has(url)) await cache.add(url).catch(() => undefined);
    // Their small copies too, for the lists that use those. The service worker keeps them as they arrive.
    const smallCache = await caches.open(SMALL_CACHE);
    for (const url of small) if (!(await smallCache.match(url, { ignoreVary: true }))) await smallCache.add(url).catch(() => undefined);
  } catch {
    /* storage full or blocked: the app works without it */
  }
}
