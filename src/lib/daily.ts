import { todayKey } from './gameStats';

/** One day's Daily six. Orders hold card ids, oldest first. */
export interface DailyDay {
  date: string;
  /** Every order checked so far, first to last. */
  tries: string[][];
  done: boolean;
  solved: boolean;
  /** Pairs in the right order on the first try, out of 15. Missing for days played before pairs were scored. */
  pairs?: number;
}

/** Where a single day was kept before past days could be played. */
export const DAILY_KEY = 'chronicle_daily_six';
export const DAILY_DAYS_KEY = 'chronicle_daily_days';
/** The first day with a six to play. */
export const FIRST_DAY = '2026-12-01';
export const DAILY_TRIES = 3;
export const DAILY_PAIRS = 15;

const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isOrder = (v: unknown): v is string[] => Array.isArray(v) && v.length === 6 && v.every((id) => typeof id === 'string');

/** Only well-formed days, whatever is stored or in a save file. */
export function cleanDays(v: unknown): Record<string, DailyDay> {
  const out: Record<string, DailyDay> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [date, raw] of Object.entries(v as Record<string, Partial<DailyDay> | null>)) {
    if (!isDate(date) || !raw || typeof raw !== 'object' || !Array.isArray(raw.tries)) continue;
    const tries = raw.tries.filter(isOrder).slice(0, DAILY_TRIES);
    if (!tries.length) continue;
    const pairs = typeof raw.pairs === 'number' && raw.pairs >= 0 && raw.pairs <= DAILY_PAIRS ? Math.round(raw.pairs) : undefined;
    out[date] = { date, tries, done: !!raw.done, solved: !!raw.solved, ...(pairs === undefined ? {} : { pairs }) };
  }
  return out;
}

/** A day saved by an older version: one order, newest first, checked once. */
export function fromOldDaily(v: unknown): DailyDay | null {
  const old = v as { date?: unknown; done?: unknown; order?: unknown; score?: unknown } | null;
  if (!old || typeof old !== 'object' || !old.done || !isDate(old.date) || !isOrder(old.order)) return null;
  return { date: old.date, tries: [[...old.order].reverse()], done: true, solved: old.score === 6 };
}

export function allDays(): Record<string, DailyDay> {
  try {
    const days = cleanDays(JSON.parse(localStorage.getItem(DAILY_DAYS_KEY) ?? '{}'));
    const old = fromOldDaily(JSON.parse(localStorage.getItem(DAILY_KEY) ?? 'null'));
    if (old && !days[old.date]) days[old.date] = old;
    return days;
  } catch {
    return {};
  }
}

export function getDaily(date = todayKey()): DailyDay {
  return allDays()[date] ?? { date, tries: [], done: false, solved: false };
}

/** Save a day under its own date, so a six begun before midnight never counts as the next day's. */
export function saveDaily(day: DailyDay): void {
  try {
    localStorage.setItem(DAILY_DAYS_KEY, JSON.stringify({ ...allDays(), [day.date]: day }));
    localStorage.removeItem(DAILY_KEY);
  } catch {
    /* ignore */
  }
}

/** A number from a date, the same for everyone on the same day. */
export function daySeed(date = todayKey()): number {
  let h = 2166136261;
  for (const ch of date) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The date `n` days from another, as YYYY-MM-DD. */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return todayKey(new Date(y, m - 1, d + n));
}

/** "December 21" */
export function dayName(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
}
