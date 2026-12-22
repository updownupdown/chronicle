import type { HistoricalItem } from '../types';
import { ITEM_BY_ID } from '../data/catalog';
import { LANDMARKS } from '../data/landmarks';
import { dateRange } from './fair';
import { formatYear } from './time';

/** Landmarks the player already knows, to place a date by. */

const MARKS = LANDMARKS.map((l) => ({ ...l, item: ITEM_BY_ID[l.id] })).filter((l) => l.item).sort((a, b) => a.item.year - b.item.year);

const sure = (item: HistoricalItem, within: number): boolean => {
  const [lo, hi] = dateRange(item);
  return hi - lo <= within;
};

const when = (i: HistoricalItem): string => `${sure(i, 0) ? '' : 'c. '}${formatYear(i.year)}`;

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
  return m ? `It came ${guess > item.year ? 'before' : 'after'} ${m.name} (${when(m.item)}).` : null;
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
