import type { HistoricalItem } from '../types';
import { CATALOG, ITEM_BY_ID } from '../data/catalog';
import { LANDMARKS } from '../data/landmarks';
import { dateRange, isLegendary } from './fair';
import { formatDuration, formatYear, yearsBetween } from './time';

/** One line that ties a date to something the player already knows. */

const MARKS = LANDMARKS.map((l) => ({ ...l, item: ITEM_BY_ID[l.id] })).filter((l) => l.item).sort((a, b) => a.item.year - b.item.year);

const sure = (item: HistoricalItem, within: number): boolean => {
  const [lo, hi] = dateRange(item);
  return hi - lo <= within;
};

/** Famous people whose birth and death years are known, so their age in a year can be stated. */
const WITNESSES = CATALOG.filter(
  (i) => i.category === 'Person' && i.tier === 1 && i.spanStart !== undefined && i.spanEnd !== undefined && !isLegendary(i) && sure(i, 0) && i.year > -700
);

const nameOf = (i: HistoricalItem): string => i.title.replace(/\s*\([^)]*\)/g, '').trim();
const circa = (i: HistoricalItem): string => (sure(i, 0) ? '' : 'about ');
const when = (i: HistoricalItem): string => `${sure(i, 0) ? '' : 'c. '}${formatYear(i.year)}`;

/** A steady pick, so a card keeps the same line each time it is seen. */
function steady<T>(list: T[], id: string): T | undefined {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return list[h % Math.max(1, list.length)];
}

/** "Around then: Isaac Newton was 44." or, when nobody famous fits, the nearest landmark. */
export function aroundThen(item: HistoricalItem): string | null {
  if (sure(item, 10) && !isLegendary(item)) {
    const alive = WITNESSES.filter((p) => {
      if (p.id === item.id || (item.who ?? '').includes(nameOf(p)) || item.title.includes(nameOf(p).split(' ').at(-1)!)) return false;
      const age = yearsBetween(item.year, p.spanStart!);
      return item.year > p.spanStart! && item.year < p.spanEnd! && age >= 8 && age <= 90;
    });
    const local = alive.filter((p) => p.region === item.region);
    const p = steady(local.length ? local : alive, item.id);
    if (p) return `Around then: ${nameOf(p)} was ${circa(item)}${yearsBetween(item.year, p.spanStart!)}.`;
  }
  return nearLandmark(item);
}

/** "About 130 years after Magna Carta (1215)." */
function nearLandmark(item: HistoricalItem): string | null {
  const m = MARKS.filter((l) => l.id !== item.id).sort((a, b) => Math.abs(a.item.year - item.year) - Math.abs(b.item.year - item.year))[0];
  if (!m) return null;
  const y = yearsBetween(item.year, m.item.year);
  if (y === 0) return `The same year as ${m.name}.`;
  const rough = !sure(item, 0) || !sure(m.item, 0);
  const span = rough && y >= 20 ? `About ${formatDuration(Math.round(y / 10) * 10)}` : rough ? 'Within a few years' : formatDuration(y);
  return rough && y < 20 ? `Around the same time as ${m.name} (${when(m.item)}).` : `${span} ${item.year > m.item.year ? 'after' : 'before'} ${m.name} (${when(m.item)}).`;
}

/**
 * The landmark that would have ruled a wrong guess out: guess 1500 for something from 1235 and
 * it says the card came before the Black Death. Null when no landmark lies between the two.
 */
export function whyOff(item: HistoricalItem, guess: number): string | null {
  const [lo, hi] = dateRange(item);
  const between = MARKS.filter((l) => {
    if (l.id === item.id) return false;
    const [a, b] = dateRange(l.item);
    return guess > item.year ? a > hi && b < guess : b < lo && a > guess;
  });
  const m = guess > item.year ? between[0] : between.at(-1);
  return m ? `A date to steer by: it came ${guess > item.year ? 'before' : 'after'} ${m.name} (${when(m.item)}).` : null;
}

/** The landmarks on either side of a card, for placing it by eye. */
export function bearings(item: HistoricalItem, count = 3): { id: string; name: string; item: HistoricalItem }[] {
  const [lo, hi] = dateRange(item);
  const clear = MARKS.filter((l) => {
    const [a, b] = dateRange(l.item);
    return l.id !== item.id && (b < lo || a > hi);
  });
  const before = clear.filter((l) => l.item.year < item.year).slice(-count);
  const after = clear.filter((l) => l.item.year > item.year).slice(0, count);
  // Vary how many sit on each side, so the answer isn't always in the middle.
  const left = Math.max(count - after.length, Math.min(before.length, Math.floor(Math.random() * (count + 1))));
  return [...before.slice(before.length - left), ...after.slice(0, count - left)];
}
