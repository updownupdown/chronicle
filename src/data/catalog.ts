import type { Category, HistoricalItem } from '../types';
import { INVENTIONS } from './inventions';
import { ERAS } from './eras';
import { EVENTS } from './events';
import { PEOPLE } from './people';
import { PLACES } from './places';

export const CATALOG: HistoricalItem[] = [
  ...INVENTIONS,
  ...EVENTS,
  ...PEOPLE,
  ...PLACES,
  ...ERAS,
].sort((a, b) => a.year - b.year);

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
  { kind: 'overlap', a: 'plc-pyramid', b: 'evt-mammoths', prompt: 'Did the completed Great Pyramid of Giza overlap with living Woolly Mammoths?' },
  { kind: 'overlap', a: 'plc-oxford', b: 'era-aztec', prompt: 'Was Oxford University already teaching before the Aztec Empire even ended—or did they overlap?' },
  { kind: 'overlap', a: 'era-tokugawa', b: 'inv-fax', prompt: 'Could a Samurai in Edo Japan have lived at the same time as a commercial Fax service?' },
  { kind: 'overlap', a: 'era-byzantine', b: 'inv-gutenberg', prompt: 'Did the Byzantine (Eastern Roman) Empire overlap with Gutenberg’s Printing Press?' },
  { kind: 'overlap', a: 'era-ottoman', b: 'plc-eiffel', prompt: 'Did the Ottoman Empire overlap with the opening of the Eiffel Tower?' },
  { kind: 'overlap', a: 'ppl-galileo', b: 'ppl-shakespeare', prompt: 'Were Galileo Galilei and William Shakespeare alive at the same time?' },
  { kind: 'overlap', a: 'ppl-darwin', b: 'ppl-lincoln', prompt: 'Did Charles Darwin and Abraham Lincoln live overlapping lives?' },
  { kind: 'overlap', a: 'era-han', b: 'era-roman-empire', prompt: 'Did China’s Han Dynasty overlap with the Imperial Roman Empire?' },
  { kind: 'overlap', a: 'plc-harvard', b: 'ppl-newton', prompt: 'Was Harvard College founded during Isaac Newton’s lifetime (or did they overlap)?' },
  { kind: 'overlap', a: 'era-qing', b: 'evt-titanic', prompt: 'Was China’s Qing Dynasty still ruling when the RMS Titanic sank?' },
  { kind: 'overlap', a: 'era-mali', b: 'era-aztec', prompt: 'Did West Africa’s Mali Empire overlap with the Aztec Empire in Mexico?' },
  { kind: 'overlap', a: 'plc-machu-picchu', b: 'ppl-leonardo', prompt: 'Was Machu Picchu an active Inca citadel during Leonardo da Vinci’s lifetime?' },
  { kind: 'overlap', a: 'era-indus', b: 'era-old-kingdom', prompt: 'Did the Mature Indus Valley Civilization overlap with Egypt’s Old Kingdom?' },
  { kind: 'overlap', a: 'era-viking', b: 'era-abbasid', prompt: 'Did the Viking Age overlap with Baghdad’s Abbasid Caliphate?' },
  { kind: 'overlap', a: 'era-mughal', b: 'evt-us-declaration', prompt: 'Was India’s Mughal Empire still standing when the US declared independence?' },
  { kind: 'overlap', a: 'ppl-cleopatra', b: 'plc-colosseum', prompt: 'Could Cleopatra VII have visited the Roman Colosseum?' },
  { kind: 'overlap', a: 'ppl-socrates', b: 'ppl-alexander', prompt: 'Did Socrates live long enough to meet Alexander the Great?' },
  { kind: 'overlap', a: 'era-classic-maya', b: 'era-tang', prompt: 'Did the Classic Maya Civilization overlap with China’s Tang Dynasty?' },
  { kind: 'closer', a: 'ppl-cleopatra', b: 'inv-iphone', c: 'plc-pyramid', prompt: 'Did Cleopatra live closer in time to the 2007 iPhone or to the building of the Great Pyramid?' },
  { kind: 'closer', a: 'inv-lighter', b: 'inv-bicycle', c: 'inv-friction-match', prompt: 'Was the first Lighter invented closer in time to the Bicycle or to the Friction Match?' },
  { kind: 'closer', a: 'plc-oxford', b: 'evt-hastings', c: 'era-aztec', prompt: 'Was Oxford University founded closer in time to the Battle of Hastings or to the Aztec Empire?' },
  { kind: 'closer', a: 'inv-airplane', b: 'evt-apollo11', c: 'inv-hot-air-balloon', prompt: 'Was the Wright brothers’ first flight closer in time to the Apollo 11 Moon landing or to the first Hot Air Balloon?' },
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
    return { overlaps: true, overlapYears: end - start, gapYears: 0 };
  }
  return { overlaps: false, overlapYears: 0, gapYears: start - end };
}

export function buildOverlapDeck(): OverlapQuestion[] {
  const questions: OverlapQuestion[] = [];

  for (const q of CURATED_OVERLAPS) {
    const a = ITEM_BY_ID[q.a];
    const b = ITEM_BY_ID[q.b];
    if (!a || !b) continue;

    if (q.kind === 'overlap') {
      const res = checkOverlap(a, b);
      const explain = res.overlaps
        ? `Yes! They overlapped for ${res.overlapYears === 0 ? 'the same year' : `~${res.overlapYears.toLocaleString()} years`}.`
        : `No! They missed each other by ~${res.gapYears.toLocaleString()} years.`;
      questions.push({
        id: `ov-${a.id}-${b.id}`,
        kind: 'overlap',
        itemA: a,
        itemB: b,
        prompt: q.prompt ?? `Did ${a.title} overlap with ${b.title}?`,
        answer: res.overlaps,
        explanation: explain,
      });
    } else if (q.c) {
      const c = ITEM_BY_ID[q.c];
      if (!c) continue;
      const distB = Math.abs(a.year - b.year);
      const distC = Math.abs(a.year - c.year);
      const closerToB = distB < distC;
      questions.push({
        id: `cl-${a.id}-${b.id}-${c.id}`,
        kind: 'closer',
        itemA: a,
        itemB: b,
        itemC: c,
        prompt: q.prompt ?? `Was ${a.title} closer in time to ${b.title} or ${c.title}?`,
        answer: closerToB,
        explanation: `${a.title} was ${distB.toLocaleString()} years from ${b.title} vs. ${distC.toLocaleString()} years from ${c.title}.`,
      });
    }
  }

  // Also add dynamic interesting span-vs-span pairs (within 350 years of each other so they're genuinely tricky!)
  const used = new Set(questions.map((q) => q.id));
  const pool = [...SPAN_ITEMS];
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      const a = pool[i];
      const b = pool[j];
      if (a.spanEnd === 2026 && b.spanEnd === 2026) continue; // skip two still-standing places
      const key = `ov-${a.id}-${b.id}`;
      if (used.has(key) || used.has(`ov-${b.id}-${a.id}`)) continue;
      const res = checkOverlap(a, b);
      // Keep tricky pairs: either overlap or miss by 10..280 years
      if (res.overlaps || (res.gapYears >= 10 && res.gapYears <= 280)) {
        if (questions.length < 60) {
          used.add(key);
          questions.push({
            id: key,
            kind: 'overlap',
            itemA: a,
            itemB: b,
            prompt: `Did ${a.title} overlap in time with ${b.title}?`,
            answer: res.overlaps,
            explanation: res.overlaps
              ? `Yes! They overlapped for ~${Math.max(1, res.overlapYears).toLocaleString()} years.`
              : `No! They missed each other by ~${res.gapYears.toLocaleString()} years.`,
          });
        }
      }
    }
  }

  return questions;
}

export interface MeanwhileContext {
  activeEras: HistoricalItem[];
  alivePeople: Array<{ item: HistoricalItem; age: number }>;
  nearbyMoments: HistoricalItem[];
}

/** Computes rich "Meanwhile in [Year]" context for the Post-Guess Learning Panel & Zoom-In Drawer. */
export function getMeanwhileContext(target: HistoricalItem): MeanwhileContext {
  const y = target.year;

  const activeEras = CATALOG.filter(
    (it) =>
      it.id !== target.id &&
      it.category === 'Era' &&
      typeof it.spanStart === 'number' &&
      typeof it.spanEnd === 'number' &&
      y >= it.spanStart &&
      y <= it.spanEnd
  ).slice(0, 4);

  const alivePeople = CATALOG.filter(
    (it) =>
      it.id !== target.id &&
      it.category === 'Person' &&
      typeof it.spanStart === 'number' &&
      typeof it.spanEnd === 'number' &&
      y >= it.spanStart &&
      y <= it.spanEnd
  )
    .map((item) => ({ item, age: y - (item.spanStart as number) }))
    .sort((a, b) => Math.abs(a.age - 35) - Math.abs(b.age - 35))
    .slice(0, 4);

  const windowYears = y < 0 ? 180 : y < 1500 ? 75 : 22;
  const nearbyMoments = CATALOG.filter(
    (it) =>
      it.id !== target.id &&
      it.category !== 'Era' &&
      it.category !== 'Person' &&
      Math.abs(it.year - y) <= windowYears
  )
    .sort((a, b) => Math.abs(a.year - y) - Math.abs(b.year - y))
    .slice(0, 4);

  return { activeEras, alivePeople, nearbyMoments };
}
