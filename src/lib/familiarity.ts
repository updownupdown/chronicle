import type { HistoricalItem } from '../types';
import specialistText from '../data/specialist.txt?raw';
import { dayNumber, dueCards, levelFor, readMemory } from './memory';
import { randomShuffle } from './time';

const SPECIALIST = new Set(specialistText.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.trim()));

/** How well known a card is: 1 household names, 2 widely known, 3 less known, 4 few people know it. */
export function fame(item: HistoricalItem): 1 | 2 | 3 | 4 {
  return item.tier === 3 && SPECIALIST.has(item.id) ? 4 : item.tier;
}

/** The share of cards from each level of fame, for an easy game and for a hard one. */
const EASY = [0.75, 0.22, 0.03, 0];
const HARD = [0.12, 0.3, 0.33, 0.25];

/**
 * Deal cards that suit how the player is doing in this game: famous cards at first, less
 * known ones as answers go well, and back again after misses. Cards played lately are kept
 * back, and up to two missed cards that are due come along, when they were missed elsewhere.
 */
export function dealFrom(pool: readonly HistoricalItem[], n: number, game: string, level = levelFor(game)): HistoricalItem[] {
  const seen = new Set(readMemory().seen);
  const byFame: HistoricalItem[][] = [[], [], [], []];
  // Cards not played lately come first within each level of fame.
  const mixed = randomShuffle(pool);
  for (const it of [...mixed.filter((i) => !seen.has(i.id)), ...mixed.filter((i) => seen.has(i.id))]) byFame[fame(it) - 1].push(it);

  const inPool = new Map(pool.map((i) => [i.id, i]));
  const out: HistoricalItem[] = [];
  for (const { id, missed } of dueCards(dayNumber())) {
    if (out.length >= Math.min(2, Math.floor(n / 4))) break;
    const it = inPool.get(id);
    if (it && missed.game !== game) out.push(it);
  }
  const used = new Set(out.map((i) => i.id));
  const next = (f: number): HistoricalItem | undefined => {
    while (byFame[f].length) {
      const it = byFame[f].shift()!;
      if (!used.has(it.id)) return it;
    }
    return undefined;
  };
  while (out.length < n) {
    let r = Math.random();
    let want = 0;
    for (let f = 0; f < 4; f++) {
      want = f;
      r -= EASY[f] + (HARD[f] - EASY[f]) * level;
      if (r < 0) break;
    }
    // When a level has run out, take the nearest one that hasn't, better known first.
    const order = [0, 1, 2, 3].sort((a, b) => Math.abs(a - want) - Math.abs(b - want) || a - b);
    let it: HistoricalItem | undefined;
    for (const f of order) if ((it = next(f))) break;
    if (!it) break;
    used.add(it.id);
    out.push(it);
  }
  return randomShuffle(out);
}
