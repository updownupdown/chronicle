/** A small record per game for the home page: how often it was played and the best score. */
export interface GameStat {
  played: number;
  best: number;
  last?: number;
}

const KEY = 'chronicle_game_stats';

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

/** Note a finished game (or a finished streak) and its score. Returns true when it beats the best. */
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

export function resetGameStats(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** Local date as YYYY-MM-DD. */
export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
