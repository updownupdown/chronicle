import { DAILY_KEY } from './daily';
import { cleanMemory, MEMORY_KEY } from './memory';

/** A small record per game: how often it was played and the best score. */
export interface GameStat {
  played: number;
  best: number;
  last?: number;
}

const KEY = 'chronicle_game_stats';

// Clean up legacy known/streak keys from older versions if present.
try {
  localStorage.removeItem('chronicle_play_days');
  localStorage.removeItem('chronicle_progress_v1');
  localStorage.removeItem('chronicle_collection_filter');
  localStorage.removeItem('chronicle_route');
} catch {
  /* ignore */
}

/** Counts and scores; some games give half points. */
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v * 2) / 2 : 0);

/** Only well-formed records, whatever a save file or old version holds. */
function cleanStats(v: unknown): Record<string, GameStat> {
  const out: Record<string, GameStat> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [id, s] of Object.entries(v as Record<string, Partial<GameStat> | null>)) {
    if (!/^[a-z]+(:[A-Za-z]+)?$/.test(id) || !s || typeof s !== 'object') continue;
    out[id] = { played: count(s.played), best: count(s.best), ...(s.last === undefined ? {} : { last: count(s.last) }) };
  }
  return out;
}

function readAll(): Record<string, GameStat> {
  try {
    return cleanStats(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    return {};
  }
}

/** Each card type keeps its own record; "all" (every card) uses the game's own id. */
const statKey = (id: string, cat = 'all') => (cat === 'all' ? id : `${id}:${cat}`);

export function getGameStat(id: string, cat?: string): GameStat {
  return readAll()[statKey(id, cat)] ?? { played: 0, best: 0 };
}

/** Finished games of every kind. */
export function gamesPlayed(): number {
  return Object.values(readAll()).reduce((n, s) => n + (s.played || 0), 0);
}

/** Note a finished game and its score. Returns true when it beats the best. */
export function noteGame(id: string, score: number, cat?: string): boolean {
  const all = readAll();
  const key = statKey(id, cat);
  const prev = all[key] ?? { played: 0, best: 0 };
  const beat = score > prev.best;
  all[key] = { played: prev.played + 1, best: Math.max(prev.best, score), last: score };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
  return beat;
}

function stored(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function exportSaveJson(): string {
  const daily = stored(DAILY_KEY);
  const memory = stored(MEMORY_KEY);
  return JSON.stringify({ version: 3, gameStats: readAll(), ...(daily ? { dailySix: daily } : {}), ...(memory ? { memory } : {}) }, null, 2);
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** A Daily six result is only worth loading when it has its date, marks and order. */
function isDaily(v: unknown): boolean {
  return isRecord(v) && /^\d{4}-\d{2}-\d{2}$/.test(String(v.date)) && Array.isArray(v.marks) && Array.isArray(v.order) && v.order.every((id) => typeof id === 'string');
}

/** Load a save file. Anything malformed in it is left out, and a file with nothing usable is refused. */
export function importSaveJson(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return false;
    const stats = cleanStats(parsed.gameStats);
    const hasStats = Object.keys(stats).length > 0;
    const daily = isDaily(parsed.dailySix) ? parsed.dailySix : null;
    // A file saved before any game was finished is still a Chronicle file.
    const empty = isRecord(parsed.gameStats) && Object.keys(parsed.gameStats).length === 0;
    const memory = isRecord(parsed.memory) ? cleanMemory(parsed.memory) : null;
    if (!hasStats && !daily && !memory && !empty) return false;
    if (memory) localStorage.setItem(MEMORY_KEY, JSON.stringify(memory));
    if (hasStats) localStorage.setItem(KEY, JSON.stringify(stats));
    if (daily) localStorage.setItem(DAILY_KEY, JSON.stringify(daily));
    return true;
  } catch {
    return false;
  }
}

export function resetAllSaves(): void {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(DAILY_KEY);
    localStorage.removeItem(MEMORY_KEY);
    for (const k of Object.keys(localStorage)) if (k.startsWith('chronicle_round_')) localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
}

/** Local date as YYYY-MM-DD. */
export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
