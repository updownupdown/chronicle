import type { HistoricalItem } from '../types';
import { CATALOG } from '../data/catalog';
import { clearlyApart } from './fair';
import { todayKey } from './gameStats';

/**
 * Which six cards each day gets. Days are worked out in order from a fixed start, so any past
 * date gives the same six, everyone gets the same six, and a card rests for a month or more.
 */
const START = Date.UTC(2026, 11, 1);
const DAY = 86400000;
const REST_DAYS = 30;
const GAP_YEARS = 25;
/** Three household names a day at least, so every puzzle has somewhere to start. */
const FAMOUS = 3;

function hash(text: string): number {
  let h = 2166136261;
  for (const ch of text) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return h >>> 0;
}

const POOL = CATALOG.filter((i) => i.category !== 'Era' && i.tier <= 2);
const days: HistoricalItem[][] = [];
const lastUsed = new Map<string, number>();
const timesUsed = new Map<string, number>();

function nextDay(n: number): HistoricalItem[] {
  // Least used first, then in an order that belongs to the day.
  const order = POOL.filter((i) => n - (lastUsed.get(i.id) ?? -Infinity) > REST_DAYS)
    .map((item) => ({ item, used: timesUsed.get(item.id) ?? 0, h: hash(`${n}:${item.id}`) }))
    .sort((a, b) => a.used - b.used || a.h - b.h)
    .map((x) => x.item);
  const six: HistoricalItem[] = [];
  const take = (list: HistoricalItem[], upTo: number, gap: number) => {
    for (const it of list) {
      if (six.length >= upTo) return;
      if (!six.includes(it) && six.every((o) => clearlyApart(o, it, gap))) six.push(it);
    }
  };
  take(order.filter((i) => i.tier === 1), FAMOUS, GAP_YEARS);
  take(order, 6, GAP_YEARS);
  take(order, 6, 1);
  for (const it of six) {
    lastUsed.set(it.id, n);
    timesUsed.set(it.id, (timesUsed.get(it.id) ?? 0) + 1);
  }
  return six;
}

/** The six for a date written YYYY-MM-DD. Dates before the start get the first day's. */
export function pickSix(date = todayKey()): HistoricalItem[] {
  const [y, m, d] = date.split('-').map(Number);
  const n = Math.max(0, Math.round((Date.UTC(y, m - 1, d) - START) / DAY)) || 0;
  while (days.length <= n) days.push(nextDay(days.length));
  return [...days[n]];
}
