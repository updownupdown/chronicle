import { beforeEach, describe, expect, it } from 'vitest';
import { CATALOG, ITEM_BY_ID } from '../src/data/catalog';
import { aliveIn, clearlyApart, dateRange, isExact, isLegendary, sureOverlap, takeClear, yearMiss } from '../src/lib/fair';
import { exportSaveJson, getGameStat, importSaveJson, noteGame, resetAllSaves } from '../src/lib/gameStats';
import { dropRound, keepRound, keptRound } from '../src/lib/rounds';
import { creditFile } from '../src/lib/shard';
import { formatYear, yearsBetween } from '../src/lib/time';

const vague = CATALOG.filter((i) => !isExact(i));
const card = (id: string) => ITEM_BY_ID[id];

beforeEach(() => localStorage.clear());

describe('years', () => {
  it('has no year zero between BC and AD', () => {
    expect(yearsBetween(1, -1)).toBe(1);
    expect(yearsBetween(2000, 1900)).toBe(100);
  });

  it('writes BC and early AD years out', () => {
    expect(formatYear(-44)).toBe('44 BC');
    expect(formatYear(1066)).toBe('1066');
  });
});

describe('uncertain dates', () => {
  it('counts any guess inside the range as spot on', () => {
    expect(vague.length).toBeGreaterThan(300);
    for (const i of vague.slice(0, 200)) {
      const [from, to] = dateRange(i);
      expect(yearMiss(i, from)).toBe(0);
      expect(yearMiss(i, to)).toBe(0);
    }
  });

  it('is exact for a dated event', () => {
    expect(isExact(card('evt-hastings'))).toBe(true);
    expect(yearMiss(card('evt-hastings'), 1070)).toBe(4);
  });

  it('deals only cards whose order is beyond doubt', () => {
    const dealt = takeClear(CATALOG, 8);
    expect(dealt.length).toBe(8);
    for (const a of dealt) for (const b of dealt) if (a !== b) expect(clearlyApart(a, b)).toBe(true);
  });

  it('does not ask whether legendary people were alive', () => {
    const legends = CATALOG.filter((i) => i.category === 'Person' && isLegendary(i));
    expect(legends.length).toBeGreaterThan(0);
    for (const i of legends) expect(aliveIn(i, i.year + 20)).toBe(null);
  });

  it('knows who shared the world', () => {
    expect(sureOverlap(card('ppl-darwin'), card('ppl-lincoln'))).toBe(true);
    expect(sureOverlap(card('ppl-newton'), card('ppl-lincoln'))).toBe(false);
  });
});

describe('saved scores', () => {
  it('keeps a best for each card type', () => {
    noteGame('pin', 900, 'Person');
    noteGame('pin', 400, 'Event');
    expect(getGameStat('pin', 'Person').best).toBe(900);
    expect(getGameStat('pin', 'Event').best).toBe(400);
  });

  it('loads its own file back', () => {
    noteGame('odd', 7);
    const file = exportSaveJson();
    resetAllSaves();
    expect(importSaveJson(file)).toBe(true);
    expect(getGameStat('odd').best).toBe(7);
  });

  it('turns away files that are not a save', () => {
    noteGame('odd', 7);
    for (const bad of ['', 'null', '[]', '{}', '{"stats":"x"}', 'not json']) expect(importSaveJson(bad)).toBe(false);
    expect(getGameStat('odd').best).toBe(7);
  });
});

describe('unfinished rounds', () => {
  it('come back with the same cards, for the same card type only', () => {
    const state = { at: 2, cards: [card('ppl-darwin'), card('evt-hastings')] };
    keepRound('era', 'all', state);
    expect(keptRound('era', 'all')).toEqual(state);
    expect(keptRound('era', 'Person')).toBe(null);
    dropRound('era');
    expect(keptRound('era', 'all')).toBe(null);
  });

  it('are dropped when a card no longer exists', () => {
    localStorage.setItem('chronicle_round_era', JSON.stringify({ cat: 'all', at: Date.now(), state: { cards: [{ $card: 'gone' }] } }));
    expect(keptRound('era', 'all')).toBe(null);
  });
});

it('spreads the picture credits over its files', () => {
  const files = new Set(CATALOG.map((i) => creditFile(i.id)));
  expect(files.size).toBe(48);
});
