/**
 * Which cards were missed and when each should come back, plus how recent answers went.
 * Kept free of the catalog so Home can read it straight away. There is no score or streak
 * here: a card is on the list after a miss and leaves it once it has been placed again a few times.
 */
export const MEMORY_KEY = 'chronicle_memory_v1';

/** Days until a missed card returns, growing each time it is answered right. */
const GAPS = [1, 3, 7, 21];
const MAX_MISSED = 300;
const MAX_SEEN = 150;
const MAX_FORM = 12;

export interface Missed {
  /** How many times it has been right since the last miss. */
  step: number;
  /** The day it is due, as days since 1970 in local time. */
  due: number;
  /** The game it was last answered in, so it can come back in another. */
  game: string;
}

interface Store {
  missed: Record<string, Missed>;
  /** The latest cards played, newest last. */
  seen: string[];
  /** The latest results in each game, 1 for right, 0.5 for close, 0 for wrong, newest last. */
  form: Record<string, number[]>;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Only well-formed entries, whatever a save file or an old version holds. */
export function cleanMemory(v: unknown): Store {
  const out: Store = { missed: {}, seen: [], form: {} };
  if (!isRecord(v)) return out;
  if (isRecord(v.missed)) {
    for (const [id, m] of Object.entries(v.missed)) {
      if (!isRecord(m) || !Number.isFinite(m.due) || !Number.isFinite(m.step)) continue;
      out.missed[id] = { step: Math.max(0, Math.min(GAPS.length - 1, Math.round(m.step as number))), due: Math.round(m.due as number), game: String(m.game ?? '') };
    }
  }
  if (Array.isArray(v.seen)) out.seen = v.seen.filter((x): x is string => typeof x === 'string').slice(-MAX_SEEN);
  if (isRecord(v.form)) {
    for (const [g, list] of Object.entries(v.form)) {
      if (Array.isArray(list)) out.form[g] = list.filter((n): n is number => n === 0 || n === 0.5 || n === 1).slice(-MAX_FORM);
    }
  }
  return out;
}

export function readMemory(): Store {
  try {
    return cleanMemory(JSON.parse(localStorage.getItem(MEMORY_KEY) ?? 'null'));
  } catch {
    return cleanMemory(null);
  }
}

function write(s: Store): void {
  try {
    localStorage.setItem(MEMORY_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

/** Today as a day number in local time, so a card is due from midnight where the player is. */
export function dayNumber(d = new Date()): number {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}

/** Note one answered card. A miss puts it on the list; a right answer on or after its day moves it on. */
export function noteAnswer(game: string, id: string, result: 'right' | 'near' | 'wrong', today = dayNumber()): void {
  const s = readMemory();
  s.seen = [...s.seen.filter((x) => x !== id), id].slice(-MAX_SEEN);
  s.form[game] = [...(s.form[game] ?? []), result === 'right' ? 1 : result === 'near' ? 0.5 : 0].slice(-MAX_FORM);
  const m = s.missed[id];
  if (result === 'wrong') {
    s.missed[id] = { step: 0, due: today + GAPS[0], game };
    const ids = Object.keys(s.missed);
    if (ids.length > MAX_MISSED) {
      ids.sort((a, b) => s.missed[a].due - s.missed[b].due);
      for (const old of ids.filter((x) => x !== id).slice(0, ids.length - MAX_MISSED)) delete s.missed[old];
    }
  } else if (result === 'right' && m && m.due <= today) {
    if (m.step + 1 >= GAPS.length) delete s.missed[id];
    else s.missed[id] = { step: m.step + 1, due: today + GAPS[m.step + 1], game };
  }
  write(s);
}

/** Cards ready to be seen again, longest waiting first. */
export function dueCards(today = dayNumber()): { id: string; missed: Missed }[] {
  return Object.entries(readMemory().missed)
    .filter(([, m]) => m.due <= today)
    .sort((a, b) => a[1].due - b[1].due)
    .map(([id, missed]) => ({ id, missed }));
}

/** Drop cards that no longer exist from the list. */
export function forgetCards(ids: string[]): void {
  if (!ids.length) return;
  const s = readMemory();
  for (const id of ids) delete s.missed[id];
  write(s);
}

/**
 * How hard a game should be right now, from 0 (easy) to 1 (hard), from the last dozen answers in it.
 * A new player starts easy; about two in three right keeps things where they are.
 */
export function levelFor(game: string): number {
  const form = readMemory().form[game] ?? [];
  if (form.length < 4) return 0.15;
  const share = form.reduce((a, b) => a + b, 0) / form.length;
  // Short records count for less, so one good round doesn't jump straight to the hardest cards.
  const trust = form.length / MAX_FORM;
  const level = Math.max(0, Math.min(1, (share - 0.35) / 0.55));
  return 0.15 + (level - 0.15) * trust;
}

