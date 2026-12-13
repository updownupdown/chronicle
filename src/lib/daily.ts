import { todayKey } from './gameStats';

/** Today's Daily six result. */
export interface DailyState {
  date: string;
  done: boolean;
  score: number;
  /** One mark per card in the order placed: 1 in place, 0 not. */
  marks: number[];
  /** The card ids in the order placed. */
  order: string[];
}

export const DAILY_KEY = 'chronicle_daily_six';

export function getDaily(): DailyState {
  let s: Partial<DailyState> = {};
  try {
    s = JSON.parse(localStorage.getItem(DAILY_KEY) ?? '{}') as Partial<DailyState>;
  } catch {
    /* ignore */
  }
  const today = todayKey();
  if (s.date !== today) return { date: today, done: false, score: 0, marks: [], order: [] };
  return { date: today, done: !!s.done, score: s.score ?? 0, marks: s.marks ?? [], order: s.order ?? [] };
}

export function saveDaily(score: number, marks: number[], order: string[]): DailyState {
  const today = todayKey();
  const next: DailyState = { date: today, done: true, score, marks, order };
  try {
    localStorage.setItem(DAILY_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

/** A number from today's date, the same for everyone on the same day. */
export function daySeed(date = todayKey()): number {
  let h = 2166136261;
  for (const ch of date) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A small seeded random generator (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
