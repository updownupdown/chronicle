import type { HistoricalItem } from '../types';
import { CATALOG, ITEM_BY_ID } from '../data/catalog';
import { aliveIn, dateRange, isExact, sureOverlap } from './fair';
import { NOW_YEAR, randomShuffle, yearsBetween } from './time';

/** Did they share any time? Answered yes or no. */
export interface YesNoQuestion {
  kind: 'yesno';
  a: HistoricalItem;
  b: HistoricalItem;
  prompt: string;
  answer: boolean;
}

/** Is `a` closer in time to `b` or to `c`? */
export interface CloserQuestion {
  kind: 'closer';
  a: HistoricalItem;
  b: HistoricalItem;
  c: HistoricalItem;
  prompt: string;
  /** True when `b` is the nearer one. */
  answer: boolean;
}

/** The same kind of question, answered by putting `item` where you think it goes beside `span`. */
export interface PlaceQuestion {
  kind: 'place';
  span: HistoricalItem;
  item: HistoricalItem;
  prompt: string;
  /** The item lasts, so anything built before the span also counts as a yes. */
  stays: boolean;
  answer: boolean;
}

/** Two people who never met in time. Who lived alongside both? */
export interface ChainQuestion {
  kind: 'chain';
  a: HistoricalItem;
  b: HistoricalItem;
  options: HistoricalItem[];
}

export type OverlapQuestion = YesNoQuestion | CloserQuestion | PlaceQuestion | ChainQuestion;

interface Curated {
  a: string;
  b: string;
  c?: string;
  prompt: string;
  /** Asked by placing this card on the timeline beside the other one. */
  place?: 'b';
  stays?: boolean;
}

/** Hand-picked questions with a surprise in them. */
const CURATED: Curated[] = [
  { a: 'plc-pyramid', b: 'evt-mammoths', prompt: 'Were woolly mammoths still alive when the Great Pyramid was finished?' },
  { a: 'plc-oxford', b: 'era-aztec', prompt: 'Was Oxford already teaching while the Aztec Empire stood?' },
  { a: 'era-tokugawa', b: 'inv-fax', place: 'b', prompt: 'Could a samurai in Edo Japan have sent a fax?' },
  { a: 'era-byzantine', b: 'inv-gutenberg', place: 'b', prompt: 'Was the Byzantine Empire still standing when Gutenberg began printing?' },
  { a: 'era-ottoman', b: 'plc-eiffel', place: 'b', prompt: 'Was the Ottoman Empire still around when the Eiffel Tower opened?' },
  { a: 'ppl-galileo', b: 'ppl-shakespeare', prompt: 'Were Galileo and Shakespeare alive at the same time?' },
  { a: 'ppl-darwin', b: 'ppl-lincoln', prompt: 'Were Darwin and Lincoln alive at the same time?' },
  { a: 'era-han', b: 'era-roman-empire', prompt: 'Did China’s Han dynasty rule at the same time as imperial Rome?' },
  { a: 'plc-harvard', b: 'ppl-newton', prompt: 'Did Harvard exist during Isaac Newton’s lifetime?' },
  { a: 'era-qing', b: 'inv-airplane', place: 'b', prompt: 'Was China’s Qing dynasty still ruling when the Wright brothers first flew?' },
  { a: 'era-mali', b: 'era-aztec', prompt: 'Did the Mali Empire and the Aztec Empire exist at the same time?' },
  { a: 'plc-machu-picchu', b: 'ppl-leonardo', prompt: 'Was Machu Picchu in use during Leonardo da Vinci’s lifetime?' },
  { a: 'era-indus', b: 'era-old-kingdom', prompt: 'Did the Indus Valley cities thrive at the same time as Egypt’s Old Kingdom?' },
  { a: 'era-viking', b: 'era-abbasid', prompt: 'Did the Viking Age overlap with Baghdad’s Abbasid Caliphate?' },
  { a: 'era-mughal', b: 'evt-us-declaration', place: 'b', prompt: 'Was the Mughal Empire still standing when the US declared independence?' },
  { a: 'ppl-cleopatra', b: 'plc-colosseum', place: 'b', stays: true, prompt: 'Could Cleopatra have visited the Colosseum?' },
  { a: 'ppl-socrates', b: 'ppl-alexander', prompt: 'Could Socrates have met Alexander the Great?' },
  { a: 'era-classic-maya', b: 'era-tang', prompt: 'Did the Classic Maya cities thrive at the same time as China’s Tang dynasty?' },
  { a: 'ppl-cleopatra', b: 'inv-iphone', c: 'plc-pyramid', prompt: 'Did Cleopatra live closer in time to the iPhone or to the Great Pyramid?' },
  { a: 'inv-lighter', b: 'inv-bicycle', c: 'inv-friction-match', prompt: 'Was the first lighter invented closer in time to the bicycle or to the friction match?' },
  { a: 'plc-oxford', b: 'evt-hastings', c: 'era-aztec', prompt: 'Was Oxford founded closer in time to the Battle of Hastings or to the Aztec Empire?' },
  { a: 'inv-airplane', b: 'evt-apollo11', c: 'inv-hot-air-balloon', prompt: 'Was the Wrights’ first flight closer in time to the Moon landing or to the first hot air balloon?' },
];

export function getItemSpan(item: HistoricalItem): [number, number] {
  const s = item.spanStart ?? item.year;
  const e = Math.min(NOW_YEAR, item.spanEnd ?? item.year);
  return [Math.min(s, e), Math.max(s, e)];
}

export function checkOverlap(a: HistoricalItem, b: HistoricalItem): { overlaps: boolean; overlapYears: number; gapYears: number } {
  const [a0, a1] = getItemSpan(a);
  const [b0, b1] = getItemSpan(b);
  const start = Math.max(a0, b0);
  const end = Math.min(a1, b1);
  if (start <= end) return { overlaps: true, overlapYears: yearsBetween(end, start), gapYears: 0 };
  return { overlaps: false, overlapYears: 0, gapYears: yearsBetween(start, end) };
}

/** The name without its bracketed note: "Han Dynasty (China)" reads as "Han Dynasty". */
export const plainName = (item: HistoricalItem): string => item.title.replace(/\s*\([^)]*\)/g, '').trim();
const theEra = (item: HistoricalItem): string => {
  const n = plainName(item);
  if (/^the\s/i.test(n)) return `the ${n.slice(4)}`;
  return /^Classical Greece/.test(n) ? n : `the ${n}`;
};
const whose = (item: HistoricalItem): string => {
  const n = plainName(item);
  return /s$/.test(n) ? `${n}’` : `${n}’s`;
};

/** Does the placed year make the answer yes? */
export function placedMeansYes(q: PlaceQuestion, year: number): boolean {
  const [s0, s1] = getItemSpan(q.span);
  return q.stays ? year <= s1 : year >= s0 && year <= s1;
}

function placePrompt(span: HistoricalItem, item: HistoricalItem): string {
  const when = span.category === 'Person' ? `in ${whose(span)} lifetime` : `during ${theEra(span)}`;
  const verb = item.category === 'Event' ? 'did it happen' : item.category === 'Place' ? 'was it built' : /discover|found|proposed/i.test(item.title) ? 'was that' : 'was it invented';
  return `${plainName(item)}: ${verb} ${when}?`;
}

function yesNoPrompt(a: HistoricalItem, b: HistoricalItem): string {
  if (a.category === 'Person' && b.category === 'Person') return `Were ${plainName(a)} and ${plainName(b)} alive at the same time?`;
  if (a.category === 'Person') return `Was ${plainName(a)} alive during ${theEra(b)}?`;
  if (b.category === 'Person') return `Was ${plainName(b)} alive during ${theEra(a)}?`;
  return `Did ${theEra(a)} and ${theEra(b)} exist at the same time?`;
}

const PEOPLE = CATALOG.filter((i) => i.category === 'Person' && i.spanStart !== undefined && i.spanEnd !== undefined && isExact(i));
const KNOWN_PEOPLE = PEOPLE.filter((p) => p.tier <= 2);
const ERAS = CATALOG.filter((i) => i.category === 'Era' && i.spanStart !== undefined && i.spanEnd !== undefined);
const SPANS = [...KNOWN_PEOPLE, ...ERAS];
const POINTS = CATALOG.filter((i) => i.tier <= 2 && ['Event', 'Invention', 'Place'].includes(i.category));

const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];

/** Try random draws until one makes a fair question. */
function draw<T>(make: () => T | null, tries = 400): T | null {
  for (let t = 0; t < tries; t++) {
    const q = make();
    if (q) return q;
  }
  return null;
}

/** Whether the item's date falls in the span, or null when its date is too uncertain to say. */
function within(span: HistoricalItem, item: HistoricalItem): boolean | null {
  const [lo, hi] = dateRange(item);
  const x = aliveIn(span, lo);
  return x === aliveIn(span, hi) ? x : null;
}

function makePlace(want: boolean, free: (i: HistoricalItem) => boolean): PlaceQuestion | null {
  const span = pick(SPANS);
  const item = pick(POINTS);
  if (!free(span) || !free(item) || within(span, item) !== want) return null;
  const [s0, s1] = getItemSpan(span);
  const len = s1 - s0;
  const off = item.year < s0 ? s0 - item.year : item.year > s1 ? item.year - s1 : 0;
  // A miss has to be a near miss, and a long age should not swallow everything.
  if (!want && (off < 8 || off > Math.max(60, Math.min(250, len * 0.8)))) return null;
  if (want && len > 700) return null;
  return { kind: 'place', span, item, prompt: placePrompt(span, item), stays: false, answer: want };
}

function makeYesNo(want: boolean, free: (i: HistoricalItem) => boolean, bothPeople: boolean): YesNoQuestion | null {
  const a = pick(bothPeople ? KNOWN_PEOPLE : SPANS);
  const b = pick(bothPeople ? PEOPLE : ERAS);
  if (a.id === b.id || !free(a) || !free(b) || sureOverlap(a, b) !== want) return null;
  const r = checkOverlap(a, b);
  if (want ? r.overlapYears < 3 || r.overlapYears > (bothPeople ? 45 : 200) : r.gapYears < 5 || r.gapYears > (bothPeople ? 80 : 250)) return null;
  return { kind: 'yesno', a, b, prompt: yesNoPrompt(a, b), answer: want };
}

/** The least and most years there could be between two cards. */
function distance(a: HistoricalItem, b: HistoricalItem): [number, number] {
  const [a0, a1] = dateRange(a);
  const [b0, b1] = dateRange(b);
  const most = Math.max(yearsBetween(a0, b1), yearsBetween(a1, b0));
  const least = a1 < b0 ? yearsBetween(a1, b0) : b1 < a0 ? yearsBetween(b1, a0) : 0;
  return [least, most];
}

function makeCloser(free: (i: HistoricalItem) => boolean): CloserQuestion | null {
  const pool = CATALOG.filter((i) => i.tier <= 2 && i.category !== 'Era' && i.category !== 'Person' && free(i));
  return draw(() => {
    const a = pick(pool);
    const b = pick(pool);
    const c = pick(pool);
    if ((b.year - a.year) * (c.year - a.year) >= 0) return null;
    const db = distance(a, b);
    const dc = distance(a, c);
    const [near, far] = db[1] < dc[0] ? [db, dc] : dc[1] < db[0] ? [dc, db] : [null, null];
    // Clear enough to answer, close enough to be interesting.
    if (!near || near[0] < 10 || far[1] > 2500 || far[0] < near[1] * 1.35 || far[0] > near[1] * 4) return null;
    return { kind: 'closer' as const, a, b, c, prompt: `Which is closer in time to ${plainName(a)}?`, answer: near === db };
  });
}

/** True when the person lived alongside this other one for at least five years. */
export const livedAlongside = (p: HistoricalItem, other: HistoricalItem): boolean => sureOverlap(p, other) === true && checkOverlap(p, other).overlapYears >= 5;

function makeChain(free: (i: HistoricalItem) => boolean): ChainQuestion | null {
  return draw(() => {
    const [x, y] = [pick(KNOWN_PEOPLE), pick(KNOWN_PEOPLE)];
    if (x.id === y.id || !free(x) || !free(y)) return null;
    const [a, b] = x.year < y.year ? [x, y] : [y, x];
    const gap = checkOverlap(a, b);
    if (gap.overlaps || gap.gapYears < 5 || gap.gapYears > 65) return null;
    const others = PEOPLE.filter((p) => free(p) && p.id !== a.id && p.id !== b.id && p.year > a.year - 60 && p.year < b.year + 60);
    const bridges = others.filter((p) => livedAlongside(p, a) && livedAlongside(p, b));
    // Wrong choices certainly missed one of the two, so nobody is a coin toss.
    const wrong = others.filter((p) => sureOverlap(p, a) === false || sureOverlap(p, b) === false);
    const famousFirst = (list: HistoricalItem[]) => randomShuffle(list).sort((p, q) => p.tier - q.tier);
    if (!bridges.length || wrong.length < 5) return null;
    const right = famousFirst(bridges).slice(0, bridges.length > 1 && Math.random() < 0.5 ? 2 : 1);
    return { kind: 'chain' as const, a, b, options: randomShuffle([...right, ...famousFirst(wrong).slice(0, 6 - right.length)]) };
  }, 1500);
}

const SEEN_KEY = 'chronicle_overlap_seen';

function seenCurated(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

/** Hand-picked questions, the ones not asked lately first. */
function curatedQuestions(): { id: string; q: OverlapQuestion }[] {
  const seen = seenCurated();
  const out: { id: string; q: OverlapQuestion }[] = [];
  for (const c of randomShuffle(CURATED)) {
    const a = ITEM_BY_ID[c.a];
    const b = ITEM_BY_ID[c.b];
    if (!a || !b) continue;
    const id = `${c.a}+${c.b}`;
    if (c.c) {
      const third = ITEM_BY_ID[c.c];
      if (third) out.push({ id, q: { kind: 'closer', a, b, c: third, prompt: c.prompt, answer: yearsBetween(a.year, b.year) < yearsBetween(a.year, third.year) } });
    } else if (c.place) {
      out.push({ id, q: { kind: 'place', span: a, item: b, prompt: c.prompt, stays: !!c.stays, answer: checkOverlap(a, b).overlaps } });
    } else out.push({ id, q: { kind: 'yesno', a, b, prompt: c.prompt, answer: checkOverlap(a, b).overlaps } });
  }
  return out.sort((x, y) => seen.indexOf(x.id) - seen.indexOf(y.id));
}

export function questionCards(q: OverlapQuestion): HistoricalItem[] {
  if (q.kind === 'closer') return [q.a, q.b, q.c];
  if (q.kind === 'place') return [q.span, q.item];
  if (q.kind === 'chain') return [q.a, q.b, ...q.options];
  return [q.a, q.b];
}

/**
 * A round of eight: three yes or no, two to place on the timeline, one closer-in-time
 * and two chains. Two are hand-picked. No card appears twice, and yes is as likely as no.
 */
export function buildOverlapRound(): OverlapQuestion[] {
  const used = new Set<string>();
  const free = (i: HistoricalItem) => !used.has(i.id);
  const take = <Q extends OverlapQuestion>(q: Q | null, into: OverlapQuestion[]) => {
    if (!q) return;
    into.push(q);
    questionCards(q).forEach((i) => used.add(i.id));
  };
  const yesNo: OverlapQuestion[] = [];
  const place: OverlapQuestion[] = [];
  const closer: OverlapQuestion[] = [];
  const chains: OverlapQuestion[] = [];
  const asked: string[] = [];
  const room = { yesno: 1, place: 1, closer: Math.random() < 0.4 ? 1 : 0, chain: 0 };
  for (const { id, q } of curatedQuestions()) {
    if (room[q.kind] <= 0 || !questionCards(q).every(free)) continue;
    room[q.kind]--;
    take(q, q.kind === 'yesno' ? yesNo : q.kind === 'place' ? place : closer);
    asked.push(id);
  }
  // Yes and no take turns from a random start, counting the hand-picked ones.
  const said = [...yesNo, ...place].filter((q) => q.kind !== 'chain' && q.answer).length;
  const wants = randomShuffle([true, true, false, false, Math.random() < 0.5]);
  for (let k = 0; k < said; k++) wants.splice(wants.indexOf(true), 1);
  for (let k = said; k < yesNo.length + place.length; k++) wants.splice(wants.indexOf(false), 1);
  const next = () => wants.shift() ?? Math.random() < 0.5;
  for (let k = 0; k < 2; k++) take(makeChain(free), chains);
  while (yesNo.length < 3) {
    const want = next();
    const people = yesNo.length === 2;
    const q = draw(() => makeYesNo(want, free, people), 4000);
    if (!q) break;
    take(q, yesNo);
  }
  while (place.length < 2) {
    const want = next();
    const q = draw(() => makePlace(want, free), 4000);
    if (!q) break;
    take(q, place);
  }
  if (!closer.length) take(makeCloser(free), closer);
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seenCurated().filter((id) => !asked.includes(id)), ...asked].slice(-14)));
  } catch {
    /* ignore */
  }
  // The chains come fourth and last, once the simpler questions have warmed you up.
  const rest = randomShuffle([...yesNo, ...place, ...closer]);
  return [...rest.slice(0, 3), ...chains.slice(0, 1), ...rest.slice(3), ...chains.slice(1)];
}
