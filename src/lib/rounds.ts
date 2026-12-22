import { ITEM_BY_ID } from '../data/catalog';
import type { HistoricalItem } from '../types';

/**
 * Keeps the round being played, so a refresh or the phone closing the app doesn't lose it.
 * State is plain data; cards inside it are stored by id and looked up again when read.
 */
const PREFIX = 'chronicle_round_';
const KEEP_FOR = 3 * 24 * 60 * 60 * 1000;

const isCard = (v: unknown): v is HistoricalItem => !!v && typeof v === 'object' && 'wikiSlug' in v && 'id' in v;

/** Save where the round has got to. Call it when a question is asked and again once it is answered. */
export function keepRound(game: string, cat: string, state: object): void {
  try {
    const text = JSON.stringify({ cat, at: Date.now(), state }, (_k, v: unknown) => (isCard(v) ? { $card: v.id } : v));
    localStorage.setItem(PREFIX + game, text);
  } catch {
    /* ignore */
  }
}

/** The round left unfinished for this game and card type, or null. */
export function keptRound<T extends object>(game: string, cat: string): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + game);
    if (!raw) return null;
    const kept = JSON.parse(raw, (_k, v: unknown) => {
      if (!v || typeof v !== 'object' || !('$card' in v)) return v;
      const item = ITEM_BY_ID[String(v.$card)];
      // A card that has since been removed makes the whole round unusable.
      if (!item) throw new Error('unknown card');
      return item;
    }) as { cat: string; at: number; state: T };
    if (kept.cat !== cat || Date.now() - kept.at > KEEP_FOR) return null;
    return kept.state;
  } catch {
    dropRound(game);
    return null;
  }
}

export function dropRound(game: string): void {
  try {
    localStorage.removeItem(PREFIX + game);
  } catch {
    /* ignore */
  }
}
