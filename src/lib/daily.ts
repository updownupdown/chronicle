import { todayKey } from './gameStats';

/** Today's Daily six and the run of days it has been played. */
export interface DailyState {
  date: string;
  done: boolean;
  score: number;
  /** One mark per card in the order placed: 1 in place, 0 not. */
  marks: number[];
  /** The card ids in the order placed. */
  order: string[];
  streak: number;
  lastDone?: string;
}

const KEY = 'chronicle_daily_six';

function yesterdayKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return todayKey(d);
}

export function getDaily(): DailyState {
  let s: Partial<DailyState> = {};
  try {
    s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<DailyState>;
  } catch {
    /* ignore */
  }
  const today = todayKey();
  const lastDone = s.lastDone;
  const streak = lastDone === today || lastDone === yesterdayKey() ? (s.streak ?? 0) : 0;
  if (s.date !== today) return { date: today, done: false, score: 0, marks: [], order: [], streak, lastDone };
  return { date: today, done: !!s.done, score: s.score ?? 0, marks: s.marks ?? [], order: s.order ?? [], streak, lastDone };
}

export function saveDaily(score: number, marks: number[], order: string[]): DailyState {
  const prev = getDaily();
  const today = todayKey();
  const streak = prev.lastDone === today ? prev.streak : prev.streak + 1;
  const next: DailyState = { date: today, done: true, score, marks, order, streak, lastDone: today };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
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
