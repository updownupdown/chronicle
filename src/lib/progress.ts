import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from 'ts-fsrs';
import type { Category, HistoricalItem } from '../types';
import { CATALOG } from '../data/catalog';

const STORAGE_KEY = 'chronicle_progress_v1';
const DAYS_KEY = 'chronicle_play_days';

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Note that the player played today. Kept as a short list of local dates. */
function markPlayedToday(): void {
  try {
    const days = new Set<string>(JSON.parse(localStorage.getItem(DAYS_KEY) ?? '[]') as string[]);
    days.add(dayKey(new Date()));
    localStorage.setItem(DAYS_KEY, JSON.stringify([...days].sort().slice(-400)));
  } catch {
    /* ignore */
  }
}

/** Days played in a row, counting today, or up to yesterday if today has no play yet. */
export function getDayStreak(): number {
  let days: Set<string>;
  try {
    days = new Set<string>(JSON.parse(localStorage.getItem(DAYS_KEY) ?? '[]') as string[]);
  } catch {
    return 0;
  }
  const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(d))) {
    n += 1;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
const COLLECT_STREAK_TARGET = 3;

/**
 * How a play went. Nobody is asked to rate themselves: the outcome comes from
 * whether the answer was right and how long it took (see outcomeFromTiming).
 */
export type PlayOutcome = 'perfect' | 'good' | 'close' | 'miss';

/** Seconds that separate a quick, confident answer from a hesitant one. */
const FAST_SECONDS = 8;
const SLOW_SECONDS = 25;

/**
 * Turn a right/wrong answer plus the time it took into a memory grade.
 * Quick and right means the card is well known; slow and right means it is
 * still shaky and should come back sooner.
 */
export function outcomeFromTiming(correct: boolean, seconds: number, nearMiss = false): PlayOutcome {
  if (!correct) return nearMiss ? 'close' : 'miss';
  if (seconds <= FAST_SECONDS) return 'perfect';
  if (seconds >= SLOW_SECONDS) return 'close';
  return 'good';
}

export interface CardProgress {
  card: Card;
  streak: number;          // Consecutive correct plays (resets on miss)
  collected: boolean;      // Permanently unlocked once streak reaches 3
  collectedAt?: string;
  timesPlayed: number;
  timesCorrect: number;
}

/** No settings yet; kept so saved progress files stay compatible. */
export type UserSettings = Record<string, never>;

export interface ProgressStore {
  version: 1;
  records: Record<string, CardProgress>;
  settings: UserSettings;
  totalPlays: number;
}

const DEFAULT_SETTINGS: UserSettings = {};

const scheduler = fsrs({ enable_fuzz: true, maximum_interval: 365 });

function reviveCard(raw: Card): Card {
  return {
    ...raw,
    due: new Date(raw.due),
    last_review: raw.last_review ? new Date(raw.last_review) : undefined,
  };
}

export function loadProgress(): ProgressStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { version: 1, records: {}, settings: { ...DEFAULT_SETTINGS }, totalPlays: 0 };
    }
    const parsed = JSON.parse(raw) as Partial<ProgressStore>;
    const records: Record<string, CardProgress> = {};
    for (const [id, rec] of Object.entries(parsed.records ?? {})) {
      records[id] = {
        ...rec,
        card: reviveCard(rec.card),
        streak: rec.streak ?? 0,
        collected: Boolean(rec.collected),
        timesPlayed: rec.timesPlayed ?? 0,
        timesCorrect: rec.timesCorrect ?? 0,
      };
    }
    return {
      version: 1,
      records,
      settings: { ...DEFAULT_SETTINGS },
      totalPlays: parsed.totalPlays ?? 0,
    };
  } catch {
    return { version: 1, records: {}, settings: { ...DEFAULT_SETTINGS }, totalPlays: 0 };
  }
}

export function saveProgress(store: ProgressStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota issues
  }
}

export function getSettings(): UserSettings {
  return loadProgress().settings;
}

export function getCardProgress(itemId: string): CardProgress | null {
  const store = loadProgress();
  return store.records[itemId] ?? null;
}

export interface PlayRecordResult {
  streak: number;
  collected: boolean;
  newlyCollected: boolean;
  familiarityLabel: string;
}

/**
 * Automatically updates FSRS memory stability & Collection streak based purely on gameplay.
 * No manual rating buttons required!
 */
export function recordPlayResult(itemId: string, outcome: PlayOutcome, correct = outcome === 'perfect' || outcome === 'good'): PlayRecordResult {
  const store = loadProgress();
  const now = new Date();
  const existing = store.records[itemId];
  const prevCard = existing?.card ?? createEmptyCard(now);

  const grade: Grade =
    outcome === 'perfect'
      ? Rating.Easy
      : outcome === 'good'
        ? Rating.Good
        : outcome === 'close'
          ? Rating.Hard
          : Rating.Again;

  const nextCard = scheduler.repeat(prevCard, now)[grade].card;

  let streak = existing?.streak ?? 0;
  const wasCollected = existing?.collected ?? false;

  if (correct) {
    streak += 1;
  } else if (outcome === 'miss') {
    streak = 0;
  }
  // A near miss holds the streak steady without breaking it

  const collected = wasCollected || streak >= COLLECT_STREAK_TARGET;
  const newlyCollected = !wasCollected && collected;

  store.records[itemId] = {
    card: nextCard,
    streak,
    collected,
    collectedAt: newlyCollected ? now.toISOString() : existing?.collectedAt,
    timesPlayed: (existing?.timesPlayed ?? 0) + 1,
    timesCorrect: (existing?.timesCorrect ?? 0) + (correct ? 1 : 0),
  };
  store.totalPlays += 1;
  saveProgress(store);
  markPlayedToday();

  return {
    streak,
    collected,
    newlyCollected,
    familiarityLabel: getFamiliarityLabel(store.records[itemId]),
  };
}

export function getFamiliarityLabel(rec: CardProgress | null): string {
  if (!rec || rec.timesPlayed === 0) return 'New';
  if (rec.collected && rec.card.stability >= 14) return 'Well Known';
  if (rec.collected) return 'Collected';
  if (rec.streak > 0) return `${rec.streak}/${COLLECT_STREAK_TARGET} Streak`;
  return 'Learning';
}

/**
 * Computes sampling weight for a card based on automatic FSRS scheduling & collection progress:
 * - Recently missed / overdue cards show up much more often
 * - Unseen & in-progress (1/3 or 2/3 streak) cards show up frequently
 * - Well-known high-stability cards show up rarely (so gameplay stays fresh & surprising)
 */
export function getCardWeight(itemId: string, store: ProgressStore): number {
  const rec = store.records[itemId];
  if (!rec) return 3.2; // Fresh unseen card

  const now = Date.now();
  const dueMs = rec.card.due.getTime();
  const isDue = dueMs <= now;

  // Actively in progress toward 3-in-a-row collection? Surface nicely so player can earn it!
  const streakBoost = !rec.collected && rec.streak > 0 ? 1.5 : 1.0;

  if (rec.card.state === State.Relearning || rec.card.lapses > 0 && isDue) {
    return 5.5 * streakBoost;
  }
  if (isDue) {
    return 4.0 * streakBoost;
  }
  // Not due yet: smoothly decay weight as stability grows
  const stability = Math.max(0.5, rec.card.stability);
  if (stability >= 25) return 0.35;
  if (stability >= 10) return 0.65;
  if (stability >= 4) return 1.1 * streakBoost;
  return 2.0 * streakBoost;
}

/** Weighted sampling without replacement so less-known cards show up naturally more often. */
export function drawWeightedCards(pool: HistoricalItem[], count: number): HistoricalItem[] {
  const store = loadProgress();
  const available = [...pool];
  const chosen: HistoricalItem[] = [];

  while (chosen.length < count && available.length > 0) {
    const weights = available.map((item) => getCardWeight(item.id, store));
    const totalW = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * totalW;
    let pickIdx = available.length - 1;
    for (let i = 0; i < available.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        pickIdx = i;
        break;
      }
    }
    chosen.push(available[pickIdx]);
    available.splice(pickIdx, 1);
  }

  return chosen;
}

export interface CollectionStats {
  totalCatalog: number;
  collectedCount: number;
  inProgressCount: number;
  seenCount: number;
  /** Cards one more right answer away from being collected. */
  nearlyCount: number;
  byCategory: Record<Category, { total: number; collected: number }>;
}

export function getCollectionStats(): CollectionStats {
  const store = loadProgress();
  const byCategory: Record<Category, { total: number; collected: number }> = {
    Invention: { total: 0, collected: 0 },
    Event: { total: 0, collected: 0 },
    Person: { total: 0, collected: 0 },
    Place: { total: 0, collected: 0 },
    Era: { total: 0, collected: 0 },
  };

  let collectedCount = 0;
  let inProgressCount = 0;
  let seenCount = 0;
  let nearlyCount = 0;

  for (const item of CATALOG) {
    byCategory[item.category].total += 1;
    const rec = store.records[item.id];
    if (!rec) continue;
    seenCount += 1;
    if (rec.collected) {
      collectedCount += 1;
      byCategory[item.category].collected += 1;
    } else if (rec.streak > 0) {
      inProgressCount += 1;
      if (rec.streak >= COLLECT_STREAK_TARGET - 1) nearlyCount += 1;
    }
  }

  return {
    totalCatalog: CATALOG.length,
    collectedCount,
    inProgressCount,
    seenCount,
    nearlyCount,
    byCategory,
  };
}

export function getCollectedItems(): HistoricalItem[] {
  const store = loadProgress();
  return CATALOG.filter((item) => Boolean(store.records[item.id]?.collected));
}

export function exportProgressJson(): string {
  let days: string[] = [];
  try {
    days = JSON.parse(localStorage.getItem(DAYS_KEY) ?? '[]') as string[];
  } catch {
    /* ignore */
  }
  let gameStats: unknown = {};
  try {
    gameStats = JSON.parse(localStorage.getItem('chronicle_game_stats') ?? '{}');
  } catch {
    /* ignore */
  }
  return JSON.stringify({ ...loadProgress(), playDays: days, gameStats }, null, 2);
}

export function importProgressJson(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as Partial<ProgressStore> & { playDays?: unknown; gameStats?: unknown };
    if (!parsed || typeof parsed.records !== 'object' || parsed.records === null) return false;
    // Every record needs a memory card, or loading it later would throw and lose everything.
    for (const rec of Object.values(parsed.records)) {
      if (!rec || typeof rec !== 'object' || !rec.card || Number.isNaN(new Date(rec.card.due).getTime())) return false;
    }
    if (Array.isArray(parsed.playDays)) {
      const mine = new Set<string>(JSON.parse(localStorage.getItem(DAYS_KEY) ?? '[]') as string[]);
      for (const d of parsed.playDays) if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) mine.add(d);
      localStorage.setItem(DAYS_KEY, JSON.stringify([...mine].sort().slice(-400)));
    }
    if (parsed.gameStats && typeof parsed.gameStats === 'object' && !Array.isArray(parsed.gameStats)) {
      localStorage.setItem('chronicle_game_stats', JSON.stringify(parsed.gameStats));
    }
    saveProgress({
      version: 1,
      records: parsed.records,
      settings: { ...DEFAULT_SETTINGS },
      totalPlays: parsed.totalPlays ?? 0,
    });
    return true;
  } catch {
    return false;
  }
}

export function resetAllProgress(): void {
  const settings = getSettings();
  saveProgress({ version: 1, records: {}, settings, totalPlays: 0 });
  try {
    localStorage.removeItem(DAYS_KEY);
    localStorage.removeItem('chronicle_game_stats');
    localStorage.removeItem('chronicle_daily_six');
  } catch {
    /* ignore */
  }
}

export { COLLECT_STREAK_TARGET };
