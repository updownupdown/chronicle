import { DAILY_KEY } from './daily';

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

function readAll(): Record<string, GameStat> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, GameStat>;
  } catch {
    return {};
  }
}

export function getGameStat(id: string): GameStat {
  return readAll()[id] ?? { played: 0, best: 0 };
}

/** Note a finished game and its score. Returns true when it beats the best. */
export function noteGame(id: string, score: number): boolean {
  const all = readAll();
  const prev = all[id] ?? { played: 0, best: 0 };
  const beat = score > prev.best;
  all[id] = { played: prev.played + 1, best: Math.max(prev.best, score), last: score };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
  return beat;
}

export function exportSaveJson(): string {
  let daily: unknown = null;
  try {
    const raw = localStorage.getItem(DAILY_KEY);
    if (raw) daily = JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return JSON.stringify({ version: 2, gameStats: readAll(), ...(daily ? { dailySix: daily } : {}) }, null, 2);
}

export function importSaveJson(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as { gameStats?: unknown; dailySix?: unknown; records?: unknown };
    if (!parsed || typeof parsed !== 'object') return false;
    const hasStats = parsed.gameStats && typeof parsed.gameStats === 'object' && !Array.isArray(parsed.gameStats);
    const hasDaily = parsed.dailySix && typeof parsed.dailySix === 'object' && !Array.isArray(parsed.dailySix);
    // Accept v2 files as well as legacy v1 exports that included gameStats or records.
    if (!hasStats && !hasDaily && !parsed.records) return false;
    if (hasStats) localStorage.setItem(KEY, JSON.stringify(parsed.gameStats));
    if (hasDaily) localStorage.setItem(DAILY_KEY, JSON.stringify(parsed.dailySix));
    return true;
  } catch {
    return false;
  }
}

export function resetAllSaves(): void {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(DAILY_KEY);
  } catch {
    /* ignore */
  }
}

/** Local date as YYYY-MM-DD. */
export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
