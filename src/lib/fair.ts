import type { HistoricalItem } from '../types';
import { yearsBetween } from './time';

/**
 * How sure we are of a date, worked out from the card's own label. "c. 2560 BC" and
 * "5th century" are not single years, so games ask here before calling an answer wrong.
 */

/** People whose lives are legend or guesswork. Fine as cards, but never as facts about who was alive. */
const LEGENDARY = new Set([
  'xp-gilgamesh',
  'xp-dido',
  'xp-homer',
  'xp-queen-of-sheba',
  'xp-laozi',
  'xp-aesop',
  'xp-zoroaster',
  'xp-thiruvalluvar',
]);

export function isLegendary(item: HistoricalItem): boolean {
  return item.category === 'Person' && (LEGENDARY.has(item.id) || /legend/i.test(item.yearLabel ?? ''));
}

/** How far a "c." date may be out, which grows the further back it goes. */
function circaMargin(year: number): number {
  if (year < -5000) return Math.round(-year * 0.08);
  if (year < -1000) return 100;
  if (year < 500) return 30;
  if (year < 1500) return 25;
  return 5;
}

const centurySpan = (n: number, bc: boolean): [number, number] => (bc ? [-n * 100, -(n - 1) * 100 - 1] : [(n - 1) * 100 + 1, n * 100]);

const ranges = new WeakMap<HistoricalItem, [number, number]>();

function workOut(item: HistoricalItem): [number, number] {
  const label = item.yearLabel ?? '';
  const y = item.year;
  const circa = /(^|\s)c\. /.test(label);
  const century = label.match(/(\d+)(?:st|nd|rd|th)\b.*?(century|millennium)/i);
  if (isLegendary(item)) return [y - 150, y + 150];
  if (century) {
    const n = Number(century[1]);
    const bc = /BC/.test(label);
    const [lo, hi] = /millennium/i.test(century[2]) ? (bc ? [-n * 1000, -(n - 1) * 1000 - 1] : [(n - 1) * 1000 + 1, n * 1000]) : centurySpan(n, bc);
    const extra = circa ? 25 : 0;
    return [Math.min(lo - extra, y), Math.max(hi + extra, y)];
  }
  if (/^\d{4}s$/.test(label)) return [Number(label.slice(0, 4)), Number(label.slice(0, 4)) + 9];
  if (circa) return [y - circaMargin(y), y + circaMargin(y)];
  return [y, y];
}

/** The earliest and latest year the card's date could be. The same year twice when the date is known. */
export function dateRange(item: HistoricalItem): [number, number] {
  let r = ranges.get(item);
  if (!r) {
    r = workOut(item);
    ranges.set(item, r);
  }
  return r;
}

export function isExact(item: HistoricalItem): boolean {
  const [lo, hi] = dateRange(item);
  return lo === hi;
}

/** True when one card certainly came before the other, with at least `gap` years between them. */
export function clearlyApart(a: HistoricalItem, b: HistoricalItem, gap = 1): boolean {
  const [a0, a1] = dateRange(a);
  const [b0, b1] = dateRange(b);
  return b0 - a1 >= gap || a0 - b1 >= gap;
}

/** Take cards in order, skipping any whose date can't be told apart from one already taken. */
export function takeClear(cards: readonly HistoricalItem[], n: number, opts: { gap?: number; already?: readonly HistoricalItem[] } = {}): HistoricalItem[] {
  const out: HistoricalItem[] = [];
  const before = opts.already ?? [];
  for (const c of cards) {
    if (out.length >= n) break;
    if ([...before, ...out].every((o) => o.id !== c.id && clearlyApart(o, c, opts.gap ?? 1))) out.push(c);
  }
  return out;
}

/** Years between a guess and the nearest year the date could be: 0 anywhere inside an uncertain date. */
export function yearMiss(item: HistoricalItem, guess: number): number {
  const [lo, hi] = dateRange(item);
  if (guess >= lo && guess <= hi) return 0;
  return yearsBetween(guess, guess < lo ? lo : hi);
}

const centuryOf = (y: number) => (y > 0 ? Math.ceil(y / 100) : -Math.ceil(-y / 100));

/** The card's century, or null when its date could fall in more than one. */
export function sureCentury(item: HistoricalItem): number | null {
  const [lo, hi] = dateRange(item);
  return centuryOf(lo) === centuryOf(hi) ? centuryOf(lo) : null;
}

/** The first and last year of a card's span, each as earliest and latest it could be. */
function spanEdges(item: HistoricalItem): { start: [number, number]; end: [number, number] } | null {
  if (item.spanStart === undefined || item.spanEnd === undefined || isLegendary(item)) return null;
  const [lo, hi] = dateRange(item);
  const before = item.year - lo;
  const after = hi - item.year;
  const sameStart = item.spanStart === item.year;
  // Only a person's death shares the doubt over their birth; other spans end at a known date.
  const doubt = item.category === 'Person' ? Math.max(before, after) : 0;
  return {
    start: sameStart ? [lo, hi] : [item.spanStart, item.spanStart],
    end: [item.spanEnd - doubt, item.spanEnd + doubt],
  };
}

/** Was it there in that year? Null when the dates are too uncertain to say, or the end is not known. */
export function aliveIn(item: HistoricalItem, year: number): boolean | null {
  const e = spanEdges(item);
  if (!e) return null;
  if (year >= e.start[1] && year <= e.end[0]) return true;
  if (year < e.start[0] || year > e.end[1]) return false;
  return null;
}

/** Did two spans share any time? Null when the dates are too uncertain to say. */
export function sureOverlap(a: HistoricalItem, b: HistoricalItem): boolean | null {
  const edges = (i: HistoricalItem) => spanEdges(i) ?? (isLegendary(i) ? null : { start: dateRange(i), end: dateRange(i) });
  const x = edges(a);
  const y = edges(b);
  if (!x || !y) return null;
  if (Math.max(x.start[1], y.start[1]) <= Math.min(x.end[0], y.end[0])) return true;
  if (x.end[1] < y.start[0] || y.end[1] < x.start[0]) return false;
  return null;
}

const plain = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
const COMMON = new Set(['north', 'south', 'east', 'west', 'northern', 'southern', 'eastern', 'western', 'central', 'near', 'city', 'island', 'islands', 'river', 'valley', 'state', 'modern', 'county', 'ancient', 'bay', 'lake', 'mount', 'sea', 'new', 'the', 'and', 'from', 'across']);

/** True when the card's own name says where it is, such as "Florence Cathedral" in Florence. */
export function namesItsPlace(item: HistoricalItem): boolean {
  const title = plain(item.title).split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
  return plain(item.place ?? '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !COMMON.has(w))
    .some((w) => title.some((t) => t === w || (w.length >= 5 && t.length >= 5 && (t.startsWith(w.slice(0, 5)) && Math.abs(t.length - w.length) <= 3))));
}

/** People whose birthplace is unknown or disputed: the map shows where they lived, so ask that instead. */
const BIRTHPLACE_UNKNOWN = new Set([
  'ppl-charlemagne', 'ppl-euclid', 'ppl-aryabhata', 'ppl-mansa-musa', 'ppl-hypatia', 'ppl-murasaki',
  'xp-aesop', 'xp-homer', 'xp-laozi', 'xp-faxian', 'xp-nagarjuna', 'xp-samudragupta', 'xp-xerxes-i', 'xp-nebuchadnezzar-ii',
  'xp-croesus', 'xp-spartacus', 'xp-attila', 'xp-gilgamesh', 'xp-vyasa', 'xp-yu-the-great', 'xp-king-wu-of-zhou', 'xp-menelik-i',
  'xp-queen-of-sheba', 'xp-kanishka', 'xp-olaudah-equiano', 'xp-phillis-wheatley', 'xp-crazy-horse', 'xp-jamal-al-din-al-afghani',
  'xp-ban-zhao', 'xp-li-bai', 'xp-askia-the-great', 'xp-harun-al-rashid', 'xp-zoroaster', 'xp-boudica', 'xp-saint-patrick',
]);

export const birthplaceKnown = (item: HistoricalItem): boolean => item.category !== 'Person' || !(BIRTHPLACE_UNKNOWN.has(item.id) || isLegendary(item));
