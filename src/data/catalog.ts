import type { Category, HistoricalItem } from '../types';
import { INVENTIONS } from './inventions';
import { ERAS } from './eras';
import { MORE_ERAS } from './eras2';
import { EVENTS } from './events';
import { PEOPLE } from './people';
import { PLACES } from './places';
import { MORE } from './more';
import { WORLD } from './world';
import { META } from './meta';
import { EXTRA } from './extra';
import { isOngoing, NOW_YEAR, randomShuffle, yearsBetween } from '../lib/time';

/** The year the card data was written; a span ending then means "still standing". */
const DATA_YEAR = 2026;

export const CATALOG: HistoricalItem[] = [
  ...INVENTIONS,
  ...EVENTS,
  ...PEOPLE,
  ...PLACES,
  ...ERAS,
  ...MORE_ERAS,
  ...MORE,
  ...WORLD,
  ...EXTRA.filter((x, i, all) => all.findIndex((y) => y.wikiSlug === x.wikiSlug) === i),
]
  .map((item) => {
    const meta = META[item.id];
    const withMeta = meta ? { ...item, place: item.place ?? meta.place, who: item.who ?? meta.who } : item;
    // The data marks things that still stand with the year it was written in; keep them running to the present.
    return typeof withMeta.spanEnd === 'number' && withMeta.spanEnd >= DATA_YEAR ? { ...withMeta, spanEnd: Math.max(NOW_YEAR, withMeta.spanEnd) } : withMeta;
  })
  .sort((a, b) => a.year - b.year);

export const ITEM_BY_ID: Record<string, HistoricalItem> = Object.fromEntries(
  CATALOG.map((item) => [item.id, item])
);

export const BACKBONE_ITEMS: HistoricalItem[] = CATALOG.filter((i) => i.isBackbone);

/** Items that have a meaningful duration span (great for Overlap or Not?). */
export const SPAN_ITEMS: HistoricalItem[] = CATALOG.filter(
  (i) => typeof i.spanStart === 'number' && typeof i.spanEnd === 'number' && i.spanEnd > i.spanStart
);

export function filterCatalog(categories: Category[] | 'all'): HistoricalItem[] {
  if (categories === 'all' || categories.length === 0) return CATALOG;
  const set = new Set(categories);
  return CATALOG.filter((i) => set.has(i.category));
}

export interface OverlapQuestion {
  id: string;
  kind: 'overlap' | 'closer';
  itemA: HistoricalItem;
  itemB: HistoricalItem;
  itemC?: HistoricalItem; // For 'closer' questions: was itemA closer to itemB or itemC?
  prompt: string;
  /** True for the hand-written questions, whose prompt is shown as the question. */
  curated?: boolean;
  answer: boolean; // For overlap: true = overlapped. For closer: true = closer to B, false = closer to C
  explanation: string;
}

/** Curated mind-warp Overlap & Closer-in-Time questions guaranteed to delight. */
const CURATED_OVERLAPS: Array<{
  kind: 'overlap' | 'closer';
  a: string;
  b: string;
  c?: string;
  prompt?: string;
}> = [
  { kind: 'overlap', a: 'plc-pyramid', b: 'evt-mammoths', prompt: 'Were woolly mammoths still alive when the Great Pyramid was finished?' },
  { kind: 'overlap', a: 'plc-oxford', b: 'era-aztec', prompt: 'Was Oxford already teaching while the Aztec Empire stood?' },
  { kind: 'overlap', a: 'era-tokugawa', b: 'inv-fax', prompt: 'Could a samurai in Edo Japan have sent a fax?' },
  { kind: 'overlap', a: 'era-byzantine', b: 'inv-gutenberg', prompt: 'Was the Byzantine Empire still standing when Gutenberg began printing?' },
  { kind: 'overlap', a: 'era-ottoman', b: 'plc-eiffel', prompt: 'Was the Ottoman Empire still around when the Eiffel Tower opened?' },
  { kind: 'overlap', a: 'ppl-galileo', b: 'ppl-shakespeare', prompt: 'Were Galileo and Shakespeare alive at the same time?' },
  { kind: 'overlap', a: 'ppl-darwin', b: 'ppl-lincoln', prompt: 'Were Darwin and Lincoln alive at the same time?' },
  { kind: 'overlap', a: 'era-han', b: 'era-roman-empire', prompt: 'Did China’s Han dynasty rule at the same time as imperial Rome?' },
  { kind: 'overlap', a: 'plc-harvard', b: 'ppl-newton', prompt: 'Did Harvard exist during Isaac Newton’s lifetime?' },
  { kind: 'overlap', a: 'era-qing', b: 'inv-airplane', prompt: 'Was China’s Qing dynasty still ruling when the Wright brothers first flew?' },
  { kind: 'overlap', a: 'era-mali', b: 'era-aztec', prompt: 'Did the Mali Empire and the Aztec Empire exist at the same time?' },
  { kind: 'overlap', a: 'plc-machu-picchu', b: 'ppl-leonardo', prompt: 'Was Machu Picchu in use during Leonardo da Vinci’s lifetime?' },
  { kind: 'overlap', a: 'era-indus', b: 'era-old-kingdom', prompt: 'Did the Indus Valley cities thrive at the same time as Egypt’s Old Kingdom?' },
  { kind: 'overlap', a: 'era-viking', b: 'era-abbasid', prompt: 'Did the Viking Age overlap with Baghdad’s Abbasid Caliphate?' },
  { kind: 'overlap', a: 'era-mughal', b: 'evt-us-declaration', prompt: 'Was the Mughal Empire still standing when the US declared independence?' },
  { kind: 'overlap', a: 'ppl-cleopatra', b: 'plc-colosseum', prompt: 'Could Cleopatra have visited the Colosseum?' },
  { kind: 'overlap', a: 'ppl-socrates', b: 'ppl-alexander', prompt: 'Could Socrates have met Alexander the Great?' },
  { kind: 'overlap', a: 'era-classic-maya', b: 'era-tang', prompt: 'Did the Classic Maya cities thrive at the same time as China’s Tang dynasty?' },
  { kind: 'closer', a: 'ppl-cleopatra', b: 'inv-iphone', c: 'plc-pyramid', prompt: 'Did Cleopatra live closer in time to the iPhone or to the Great Pyramid?' },
  { kind: 'closer', a: 'inv-lighter', b: 'inv-bicycle', c: 'inv-friction-match', prompt: 'Was the first lighter invented closer in time to the bicycle or to the friction match?' },
  { kind: 'closer', a: 'plc-oxford', b: 'evt-hastings', c: 'era-aztec', prompt: 'Was Oxford founded closer in time to the Battle of Hastings or to the Aztec Empire?' },
  { kind: 'closer', a: 'inv-airplane', b: 'evt-apollo11', c: 'inv-hot-air-balloon', prompt: 'Was the Wrights’ first flight closer in time to the Moon landing or to the first hot air balloon?' },
];

export function getItemSpan(item: HistoricalItem): [number, number] {
  const s = item.spanStart ?? item.year;
  const e = item.spanEnd ?? item.year;
  return [Math.min(s, e), Math.max(s, e)];
}

export function checkOverlap(a: HistoricalItem, b: HistoricalItem): {
  overlaps: boolean;
  overlapYears: number;
  gapYears: number;
} {
  const [a0, a1] = getItemSpan(a);
  const [b0, b1] = getItemSpan(b);
  const start = Math.max(a0, b0);
  const end = Math.min(a1, b1);
  if (start <= end) {
    return { overlaps: true, overlapYears: yearsBetween(end, start), gapYears: 0 };
  }
  return { overlaps: false, overlapYears: 0, gapYears: yearsBetween(start, end) };
}

function overlapQuestion(a: HistoricalItem, b: HistoricalItem, prompt?: string): OverlapQuestion {
  const res = checkOverlap(a, b);
  return {
    id: `ov-${a.id}-${b.id}`,
    kind: 'overlap',
    itemA: a,
    itemB: b,
    prompt: prompt ?? `Did ${a.title} overlap in time with ${b.title}?`,
    answer: res.overlaps,
    explanation: res.overlaps
      ? `Yes! They overlapped for ${res.overlapYears === 0 ? 'the same year' : `~${res.overlapYears.toLocaleString()} years`}.`
      : `No! They missed each other by ~${res.gapYears.toLocaleString()} years.`,
  };
}

function closerQuestion(a: HistoricalItem, b: HistoricalItem, c: HistoricalItem, prompt?: string): OverlapQuestion {
  const distB = Math.abs(a.year - b.year);
  const distC = Math.abs(a.year - c.year);
  return {
    id: `cl-${a.id}-${b.id}-${c.id}`,
    kind: 'closer',
    itemA: a,
    itemB: b,
    itemC: c,
    prompt: prompt ?? `Was ${a.title} closer in time to ${b.title} or ${c.title}?`,
    answer: distB < distC,
    explanation: `${a.title} was ${distB.toLocaleString()} years from ${b.title} vs. ${distC.toLocaleString()} years from ${c.title}.`.replace(/\.\.$/, '.'),
  };
}

function curatedQuestions(): OverlapQuestion[] {
  const out: OverlapQuestion[] = [];
  for (const q of CURATED_OVERLAPS) {
    const a = ITEM_BY_ID[q.a];
    const b = ITEM_BY_ID[q.b];
    const c = q.c ? ITEM_BY_ID[q.c] : undefined;
    if (!a || !b) continue;
    if (q.kind === 'overlap') out.push({ ...overlapQuestion(a, b, q.prompt), curated: Boolean(q.prompt) });
    else if (c) out.push({ ...closerQuestion(a, b, c, q.prompt), curated: Boolean(q.prompt) });
  }
  return out;
}

let pairCache: { yes: OverlapQuestion[]; no: OverlapQuestion[] } | null = null;

/**
 * Pairs worth asking about, split by answer: spans that share only a short stretch
 * (under 150 years, the surprising kind), and spans that miss each other by 10 to 280 years.
 */
function trickyPairs(): { yes: OverlapQuestion[]; no: OverlapQuestion[] } {
  if (pairCache) return pairCache;
  const yes: OverlapQuestion[] = [];
  const no: OverlapQuestion[] = [];
  for (let i = 0; i < SPAN_ITEMS.length; i++) {
    for (let j = i + 1; j < SPAN_ITEMS.length; j++) {
      const a = SPAN_ITEMS[i];
      const b = SPAN_ITEMS[j];
      if (isOngoing(a) && isOngoing(b)) continue;
      const res = checkOverlap(a, b);
      if (res.overlaps && res.overlapYears <= 150) yes.push(overlapQuestion(a, b));
      else if (!res.overlaps && res.gapYears >= 10 && res.gapYears <= 280) no.push(overlapQuestion(a, b));
    }
  }
  pairCache = { yes, no };
  return pairCache;
}

/** A "closer in time" question from three moments (no spans, so each has one clear year). */
function randomCloser(used: Set<string>): OverlapQuestion | null {
  const points = CATALOG.filter((i) => typeof i.spanStart !== 'number' && !used.has(i.id));
  for (let t = 0; t < 300; t++) {
    const a = points[Math.floor(Math.random() * points.length)];
    const before = points.filter((p) => p.year < a.year - 10 && p.year > a.year - 2500);
    const after = points.filter((p) => p.year > a.year + 10 && p.year < a.year + 2500);
    if (!before.length || !after.length) continue;
    const b = before[Math.floor(Math.random() * before.length)];
    const c = after[Math.floor(Math.random() * after.length)];
    const dB = a.year - b.year;
    const dC = c.year - a.year;
    // Clear enough to answer, close enough to be interesting.
    if (Math.max(dB, dC) / Math.min(dB, dC) < 1.35 || Math.max(dB, dC) / Math.min(dB, dC) > 4) continue;
    return Math.random() < 0.5 ? closerQuestion(a, b, c) : closerQuestion(a, c, b);
  }
  return null;
}

/**
 * One game of Overlap: a couple of hand-picked questions, one or two "closer in time"
 * questions, and tricky pairs, with about as many Yes answers as No so guessing doesn't pay.
 * No card appears twice in a game.
 */
export function buildOverlapRound(count: number): OverlapQuestion[] {
  const used = new Set<string>();
  const fits = (q: OverlapQuestion) => [q.itemA, q.itemB, q.itemC].every((it) => !it || !used.has(it.id));
  const take = (q: OverlapQuestion) => [q.itemA, q.itemB, q.itemC].forEach((it) => it && used.add(it.id));
  const out: OverlapQuestion[] = [];
  const curated = randomShuffle(curatedQuestions());

  const closers = Math.random() < 0.5 ? 1 : 2;
  const overlaps = count - closers;
  let yesLeft = Math.floor(overlaps / 2) + (overlaps % 2 && Math.random() < 0.5 ? 1 : 0);
  let noLeft = overlaps - yesLeft;

  // Hand-picked questions first (two at most), while they fit the Yes/No balance.
  for (const q of curated.filter((x) => x.kind === 'overlap')) {
    if (out.length >= 2) break;
    if ((q.answer ? yesLeft : noLeft) <= 0 || !fits(q)) continue;
    out.push(q);
    take(q);
    if (q.answer) yesLeft -= 1;
    else noLeft -= 1;
  }
  const { yes, no } = trickyPairs();
  for (const [pool, n] of [[randomShuffle(yes), yesLeft], [randomShuffle(no), noLeft]] as const) {
    let left = n;
    for (const q of pool) {
      if (left <= 0) break;
      if (!fits(q)) continue;
      out.push(q);
      take(q);
      left -= 1;
    }
  }
  // Closer-in-time questions: a hand-picked one when it fits, otherwise a fresh one.
  let closerLeft = closers;
  for (const q of curated.filter((x) => x.kind === 'closer')) {
    if (closerLeft <= 0) break;
    if (Math.random() < 0.5 || !fits(q)) continue;
    out.push(q);
    take(q);
    closerLeft -= 1;
  }
  while (closerLeft > 0) {
    const q = randomCloser(used);
    if (!q) break;
    out.push(q);
    take(q);
    closerLeft -= 1;
  }
  return randomShuffle(out).slice(0, count);
}
