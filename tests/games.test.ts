import { beforeEach, describe, expect, it } from 'vitest';
import { CATALOG } from '../src/data/catalog';
import { DAILY_KEY, getDaily, saveDaily } from '../src/lib/daily';
import { buildOverlapRound, checkOverlap, livedAlongside, placedMeansYes } from '../src/lib/overlap';
import { inOrder, pairsInOrder } from '../src/lib/score';
import { MIN_YEAR, eraInSentence } from '../src/lib/time';
import { mappable } from '../src/modes/where';
import { pointsFor, stretchFor, sureWidths } from '../src/modes/pinYear';

beforeEach(() => localStorage.clear());

describe('Daily six', () => {
  it('scores pairs in order out of 15', () => {
    expect(pairsInOrder([1, 2, 3, 4, 5, 6])).toBe(15);
    expect(pairsInOrder([6, 5, 4, 3, 2, 1])).toBe(0);
    expect(pairsInOrder([2, 1, 3, 4, 5, 6])).toBe(14);
  });

  it('marks only the card that moved', () => {
    expect(inOrder([1, 5, 2, 3, 4, 6])).toEqual([true, false, true, true, true, true]);
    // Two cards locked in place are never shown as the ones to move.
    expect(inOrder([1861, -3100, 1969, 1812, 1512, -7000])).toEqual([false, true, false, true, false, false]);
  });

  it('keeps each day apart, so finishing yesterday never uses up today', () => {
    saveDaily({ date: '2026-12-20', tries: [CATALOG.slice(0, 6).map((c) => c.id)], done: true, solved: false, pairs: 9 });
    expect(getDaily('2026-12-20').done).toBe(true);
    expect(getDaily('2026-12-21').done).toBe(false);
  });

  it('survives a damaged old save', () => {
    localStorage.setItem(DAILY_KEY, '{oops');
    expect(getDaily('2026-12-21').done).toBe(false);
  });
});

describe('Pin the Year', () => {
  it('always deals a stretch that holds the answer, away from its ends', () => {
    // The game leaves out the few cards from before farming.
    for (const c of CATALOG.filter((i) => i.year >= MIN_YEAR)) {
      const [lo, hi] = stretchFor(c.year);
      expect(lo).toBeLessThanOrEqual(c.year);
      expect(hi).toBeGreaterThanOrEqual(c.year);
      expect(hi - lo).toBeGreaterThanOrEqual(250);
    }
  });

  it('pays more for a narrower range and less for a miss', () => {
    const s: [number, number] = [1650, 2026];
    const [wide, mid, close, exact] = sureWidths(s).map((w) => pointsFor(w, 0, s));
    expect(exact).toBe(1000);
    expect(close).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(wide);
    expect(pointsFor(40, 10, s)).toBeLessThan(mid);
    expect(pointsFor(40, 200, s)).toBeLessThan(pointsFor(40, 10, s));
  });
});

describe('Overlap', () => {
  it('deals eight questions whose answers hold up', () => {
    for (let n = 0; n < 40; n++) {
      const round = buildOverlapRound();
      expect(round).toHaveLength(8);
      for (const q of round) {
        if (q.kind === 'yesno') expect(checkOverlap(q.a, q.b).overlaps).toBe(q.answer);
        if (q.kind === 'closer') expect(Math.abs(q.a.year - q.b.year) < Math.abs(q.a.year - q.c.year)).toBe(q.answer);
        if (q.kind === 'place') expect(placedMeansYes(q, q.item.year)).toBe(q.answer);
        if (q.kind === 'chain') expect(q.options.some((p) => livedAlongside(p, q.a) && livedAlongside(p, q.b))).toBe(true);
      }
    }
  });
});

describe('Where on the map', () => {
  it('asks only about cards with one place to pin', () => {
    const cards = CATALOG.filter((c) => c.category !== 'Era' && mappable(c));
    expect(cards.length).toBeGreaterThan(1000);
    for (const c of cards) {
      expect(Math.abs(c.coords[0])).toBeLessThanOrEqual(80);
      expect(c.place).not.toMatch(/orbit|worldwide/i);
    }
  });
});

describe('Era names', () => {
  it('take "the" only where English does', () => {
    expect(eraInSentence('The Cold War')).toBe('the Cold War');
    expect(eraInSentence('Napoleonic Era')).toBe('the Napoleonic Era');
    expect(eraInSentence('Safavid Iran')).toBe('Safavid Iran');
    expect(eraInSentence('Classical Greece')).toBe('Classical Greece');
  });
});
