import type { HistoricalItem } from '../types';

/** The present, for spans that are still running and for "years ago". */
export const NOW_YEAR = new Date().getFullYear();
/** Earliest year the timelines can show. */
export const MIN_YEAR = -10000;

/**
 * Plain year label: "1759", "AD 476", "2,560 BC".
 * Years before 1000 get "AD" so a bare "476" is not mistaken for a count.
 */
/** Four-digit years read as years (2560 BC); only longer ones get commas (10,000 BC). */
const bcNum = (n: number) => (n >= 10000 ? n.toLocaleString('en-US') : String(n));

export function formatYear(year: number): string {
  const y = Math.round(year);
  if (y < 0) return `${bcNum(Math.abs(y))} BC`;
  if (y < 1000) return `AD ${Math.max(1, y)}`;
  return String(y);
}

/** Compact form for tight spaces (gap labels, tick labels). */
export function formatYearShort(year: number): string {
  const y = Math.round(year);
  if (y < 0) return `${bcNum(Math.abs(y))} BC`;
  return String(Math.max(1, y));
}

const commas = (t: string) => t.replace(/\d{5,}/g, (n) => Number(n).toLocaleString('en-US'));

/**
 * One date style everywhere: "1643–1727", "AD 748–814", "c. 2,560 BC", "202 BC – AD 220".
 * The data's labels use BCE/CE; they are normalised here.
 */
export function normaliseDateLabel(label: string): string {
  const t = label.trim();
  const mixed = t.match(/^(c\. )?(.+?)\s*BCE\s*[–-]\s*(.+?)\s*CE$/);
  if (mixed) return `${mixed[1] ?? ''}${commas(mixed[2])} BC – AD ${mixed[3]}`;
  if (/BCE$/.test(t)) return commas(t.replace(/\s*BCE$/, ' BC'));
  if (/CE$/.test(t)) {
    const body = t.replace(/\s*CE$/, '');
    const nums = (body.match(/\d+/g) ?? []).map(Number);
    if (nums.length && Math.max(...nums) < 1000) return body.replace(/^(c\. )?/, (c) => `${c}AD `);
    return body;
  }
  return t;
}

export function formatItemDate(item: HistoricalItem): string {
  if (item.yearLabel) return normaliseDateLabel(item.yearLabel);
  return formatYear(item.year);
}

/** Person and Era cards are placed by one year (birth, start) though their label is a range. */
function anchorWord(item: HistoricalItem): string | null {
  if (item.category === 'Person') return 'Born';
  if (item.category === 'Era') return 'Began';
  return null;
}

/** The year a card is placed by, said plainly: "Born 1643", "Began 550 BC", otherwise its usual date. */
export function formatAnchorDate(item: HistoricalItem): string {
  const word = anchorWord(item);
  if (!word) return formatItemDate(item);
  const circa = /^c\./.test(item.yearLabel ?? '') ? 'c. ' : '';
  return `${word} ${circa}${formatYear(item.year)}`;
}

/** Where a card's own label differs from the year it is placed by, the extra words to show beside it. */
export function anchorNote(item: HistoricalItem): string | null {
  if (item.category === 'Person') return 'Placed by birth year';
  if (item.category === 'Era') return 'Placed by start year';
  return null;
}

/** What a card's date stands for, shown under its kind so a person's card and an event about them never look alike. */
export function dateNote(item: HistoricalItem): string {
  switch (item.category) {
    case 'Person':
      return 'Dated by birth year';
    case 'Era':
      return 'Dated by start year';
    case 'Event':
      return 'Dated by when it happened';
    case 'Invention':
      return 'Dated by when it was made';
    default:
      return 'Dated by when it was built or founded';
  }
}

export const lowerFirst = (t: string): string => (/^[A-Z]{2}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
export const upperFirst = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

/** An era's name inside a sentence: "the Mongol Empire", but "Safavid Iran" and "Classical Greece" with no "the". */
export function eraInSentence(title: string): string {
  if (/^the\s/i.test(title)) return `the ${title.slice(4)}`;
  return /^(Archaic|Classical|Colonial|Spanish Colonial|Safavid|Asuka|Republican|Apartheid|Kyivan|Westward)\b/.test(title) ? title : `the ${title}`;
}

export function hasSpan(item: HistoricalItem): boolean {
  return typeof item.spanStart === 'number' && typeof item.spanEnd === 'number' && item.spanEnd > item.spanStart;
}

export function isOngoing(item: HistoricalItem): boolean {
  return item.category !== 'Person' && typeof item.spanEnd === 'number' && item.spanEnd >= NOW_YEAR;
}

export function formatSpanLabel(item: HistoricalItem): string {
  if (hasSpan(item)) {
    const end = isOngoing(item) ? 'today' : formatYear(item.spanEnd as number);
    const circa = /^c\./.test(item.yearLabel ?? '') ? 'c. ' : '';
    return `${circa}${formatYear(item.spanStart as number)} – ${end}`;
  }
  return formatItemDate(item);
}

/**
 * The date to show where a card stands for its whole span (Overlap): its own label when
 * that is already a range, otherwise the span, so a pyramid reads "c. 2,560 BC – today".
 */
export function formatRangeDate(item: HistoricalItem): string {
  const own = formatItemDate(item);
  return hasSpan(item) && !/[–-]/.test(own) ? formatSpanLabel(item) : own;
}

/**
 * Whole years between two years, where negative years are BC. There is no year 0
 * (1 BC is followed by AD 1), so a stretch that crosses from BC to AD is one year shorter
 * than plain subtraction says. A stray 0 reads as AD 1, the way formatYear shows it.
 */
export function yearsBetween(a: number, b: number): number {
  const x = Math.round(a) || 1;
  const y = Math.round(b) || 1;
  return Math.abs(x - y) - ((x < 0) !== (y < 0) ? 1 : 0);
}

/** "61 years", "1 year", "4,500 years" for long stretches. */
export function formatDuration(years: number): string {
  const n = Math.abs(Math.round(years));
  if (n === 1) return '1 year';
  if (n >= 3000) return `${(Math.round(n / 100) * 100).toLocaleString('en-US')} years`;
  return `${n.toLocaleString('en-US')} years`;
}

export function yearsAgo(year: number): string {
  const n = Math.round(year) >= NOW_YEAR ? 0 : yearsBetween(NOW_YEAR, year);
  if (n <= 0) return 'This year';
  if (n >= 1000) return `About ${(Math.round(n / 100) * 100).toLocaleString('en-US')} years ago`;
  return `${n.toLocaleString('en-US')} years ago`;
}

export interface YearGuessScore {
  points: number; // 0..1000
  diff: number;
  grade: 'exact' | 'close' | 'era' | 'miss';
  /** Headline shown after locking in, e.g. "61 years too late". */
  headline: string;
  /** True when the guess was close enough to count as right for memory and streaks. */
  correct: boolean;
}

/** How many years count as "close" depends on how long ago it was. */
export function toleranceFor(actual: number): { close: number; era: number } {
  if (actual < -1500) return { close: 150, era: 600 };
  if (actual < 500) return { close: 50, era: 250 };
  if (actual < 1600) return { close: 20, era: 100 };
  return { close: 5, era: 30 };
}

/** Era-aware scoring so antiquity and modern years both feel fair. */
export function scoreYearGuess(guess: number, actual: number): YearGuessScore {
  const diff = yearsBetween(guess, actual);
  const tol = toleranceFor(actual);
  const direction = guess > actual ? 'too late' : 'too early';

  if (diff === 0) return { points: 1000, diff, grade: 'exact', headline: 'Spot on', correct: true };
  if (diff <= tol.close) {
    return {
      points: Math.round(800 + (1 - diff / tol.close) * 180),
      diff,
      grade: 'close',
      headline: `Very close: ${formatDuration(diff)} ${direction}`,
      correct: true,
    };
  }
  if (diff <= tol.era) {
    return {
      points: Math.round(400 + (1 - (diff - tol.close) / (tol.era - tol.close)) * 380),
      diff,
      grade: 'era',
      headline: `Right era: ${formatDuration(diff)} ${direction}`,
      correct: false,
    };
  }
  const points = Math.max(0, Math.round(380 * Math.exp(-(diff - tol.era) / (tol.era * 2))));
  return { points, diff, grade: 'miss', headline: `${formatDuration(diff)} ${direction}`, correct: false };
}

export function seededShuffle<T>(arr: readonly T[], seed: number): T[] {
  const out = [...arr];
  let s = seed >>> 0;
  const next = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function randomShuffle<T>(arr: readonly T[]): T[] {
  return seededShuffle(arr, Math.floor(Math.random() * 1e9) ^ Date.now());
}

