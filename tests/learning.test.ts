import { beforeEach, describe, expect, it } from 'vitest';
import { CATALOG, ITEM_BY_ID } from '../src/data/catalog';
import { JOURNEYS } from '../src/data/journeys';
import { LANDMARKS } from '../src/data/landmarks';
import { aroundThen, whyOff } from '../src/lib/around';
import { pickSix } from '../src/lib/daily-pick';
import { dealFrom, fame } from '../src/lib/familiarity';
import { cleanMemory, dueCards, levelFor, noteAnswer, readMemory } from '../src/lib/memory';
import { makeQuestion, rightAnswer } from '../src/modes/practice';

const PLAYABLE = CATALOG.filter((i) => i.category !== 'Era');
const dayKey = (n: number) => new Date(Date.UTC(2026, 11, 1 + n)).toISOString().slice(0, 10);

beforeEach(() => localStorage.clear());

describe('Daily six picks', () => {
  it('gives six cards, 25 years apart or more, and rests each for a month', () => {
    const last = new Map<string, number>();
    for (let n = 0; n < 400; n++) {
      const six = pickSix(dayKey(n));
      expect(new Set(six.map((i) => i.id)).size).toBe(6);
      const years = six.map((i) => i.year).sort((a, b) => a - b);
      for (let k = 1; k < 6; k++) expect(years[k] - years[k - 1]).toBeGreaterThanOrEqual(25);
      for (const i of six) {
        expect(n - (last.get(i.id) ?? -99)).toBeGreaterThan(30);
        last.set(i.id, n);
      }
    }
  });

  it('gives a past day the same six after later days have been asked for', () => {
    const early = pickSix('2026-12-05').map((i) => i.id);
    pickSix('2027-06-01');
    expect(pickSix('2026-12-05').map((i) => i.id)).toEqual(early);
  });
});

describe('missed cards', () => {
  it('come back after 1, 3, 7 and 21 days, then leave', () => {
    let day = 100;
    noteAnswer('drop', 'inv-wheel', 'wrong', day);
    for (const gap of [1, 3, 7, 21]) {
      expect(dueCards(day + gap - 1)).toHaveLength(0);
      day += gap;
      expect(dueCards(day).map((d) => d.id)).toEqual(['inv-wheel']);
      noteAnswer('second', 'inv-wheel', 'right', day);
    }
    expect(readMemory().missed).toEqual({});
  });

  it('do not move on when answered right again the same day, and start over after another miss', () => {
    noteAnswer('drop', 'inv-wheel', 'wrong', 100);
    noteAnswer('drop', 'inv-wheel', 'right', 100);
    expect(readMemory().missed['inv-wheel']).toMatchObject({ step: 0, due: 101 });
    noteAnswer('second', 'inv-wheel', 'right', 101);
    noteAnswer('second', 'inv-wheel', 'wrong', 104);
    expect(readMemory().missed['inv-wheel']).toMatchObject({ step: 0, due: 105 });
  });

  it('survive a damaged save', () => {
    expect(cleanMemory({ missed: { a: null, b: { step: 'x', due: 1 }, c: { step: 9, due: 2, game: 'pin' } }, seen: 'no', form: { pin: [1, 7, 0] } })).toEqual({
      missed: { c: { step: 3, due: 2, game: 'pin' } },
      seen: [],
      form: { pin: [1, 0] },
    });
  });
});

describe('difficulty', () => {
  it('starts easy and follows the answers', () => {
    expect(levelFor('drop')).toBeLessThan(0.2);
    for (let i = 0; i < 12; i++) noteAnswer('drop', `x${i}`, 'right', 1);
    expect(levelFor('drop')).toBe(1);
    for (let i = 0; i < 12; i++) noteAnswer('drop', `x${i}`, 'wrong', 1);
    expect(levelFor('drop')).toBe(0);
  });

  it('deals different cards, better known ones when easy', () => {
    const share = (level: number) => {
      const cards = Array.from({ length: 40 }, () => dealFrom(PLAYABLE, 10, 'drop', level));
      for (const c of cards) expect(new Set(c.map((i) => i.id)).size).toBe(10);
      return cards.flat().filter((i) => fame(i) === 1).length / 400;
    };
    expect(share(0)).toBeGreaterThan(0.6);
    expect(share(1)).toBeLessThan(0.25);
  });
});

describe('landmarks and journeys', () => {
  it('use cards that exist, with journeys oldest first', () => {
    for (const l of LANDMARKS) expect(ITEM_BY_ID[l.id], l.id).toBeTruthy();
    for (const j of JOURNEYS) {
      const years = j.steps.map((s) => {
        expect(ITEM_BY_ID[s.id], `${j.id}: ${s.id}`).toBeTruthy();
        return ITEM_BY_ID[s.id].year;
      });
      expect(years, j.id).toEqual([...years].sort((a, b) => a - b));
    }
  });

  it('only name a landmark that lies between the guess and the answer', () => {
    const magna = PLAYABLE.find((i) => i.year === 1158)!;
    expect(whyOff(magna, magna.year)).toBeNull();
    expect(whyOff(magna, 1400)).toMatch(/came before/);
    expect(whyOff(magna, 500)).toMatch(/came after/);
  });

  it('has a line for every card, never about the card itself', () => {
    for (const i of PLAYABLE) {
      const line = aroundThen(i);
      expect(line, i.id).toBeTruthy();
      expect(line!.startsWith(`Around then: ${i.title} was`), i.id).toBe(false);
    }
  });
});

describe('mixed questions', () => {
  it('always hold the right answer, once', () => {
    for (const i of PLAYABLE) {
      for (const f of ['slot', 'century', 'year'] as const) {
        const q = makeQuestion(i, f);
        const right = rightAnswer(q);
        if (q.format === 'slot') {
          expect(q.among!.length, i.id).toBeGreaterThan(0);
          expect(q.among!.some((b) => b.item.id === i.id), i.id).toBe(false);
        } else {
          expect(q.choices!.filter((c) => c === right), i.id).toHaveLength(1);
          expect(new Set(q.choices).size, i.id).toBe(4);
        }
      }
    }
  });
});
