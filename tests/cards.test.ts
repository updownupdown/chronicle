import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOG, ITEM_BY_ID } from '../src/data/catalog';
import { ERA_ART } from '../src/data/eraArt';
import { bestEra, eraHolds, hasArea } from '../src/data/eraAreas';
import { dateRange } from '../src/lib/fair';

/**
 * The card checker. Each check collects every card that fails, so one run lists all there is to fix.
 */
const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const manifest = JSON.parse(read('src/data/art-manifest.json')) as Record<string, { file: string; pf?: string }>;
const credits = JSON.parse(read('src/data/art-meta.json')) as Record<string, { credit?: string; sourcePage?: string }>;
const REGIONS = ['Americas', 'Europe', 'MENA', 'Africa', 'South Asia', 'East Asia', 'Oceania', 'Global'];
const ids = (items: { id: string }[]) => items.map((i) => i.id);
const eras = CATALOG.filter((i) => i.category === 'Era');
const cards = CATALOG.filter((i) => i.category !== 'Era');

/** Cards still waiting for a picture. Take one off the list when it gets one. */
const NO_PICTURE = ['xl-my-son'];

describe('every card', () => {
  it('has its own id', () => {
    expect(Object.keys(ITEM_BY_ID).length).toBe(CATALOG.length);
  });

  it('has a title, clue, hook and article', () => {
    expect(ids(CATALOG.filter((i) => ![i.title, i.clue, i.hook, i.wikiSlug].every((t) => t?.trim())))).toEqual([]);
  });

  it('has a known region and a real place on the map', () => {
    expect(ids(CATALOG.filter((i) => !REGIONS.includes(i.region)))).toEqual([]);
    expect(ids(CATALOG.filter((i) => i.coords && (Math.abs(i.coords[0]) > 90 || Math.abs(i.coords[1]) > 180)))).toEqual([]);
  });

  it('puts Australia and the Pacific in Oceania', () => {
    const inBox = ([lat, lon]: [number, number]) => lat < -10 && lat > -48 && lon > 112;
    expect(ids(cards.filter((i) => i.coords && inBox(i.coords as [number, number]) && !['Oceania', 'Global'].includes(i.region)))).toEqual([]);
  });

  it('has dates that make sense', () => {
    expect(ids(CATALOG.filter((i) => !Number.isInteger(i.year) || i.year === 0))).toEqual([]);
    expect(ids(CATALOG.filter((i) => i.spanEnd !== undefined && i.spanEnd < (i.spanStart ?? i.year)))).toEqual([]);
    expect(ids(CATALOG.filter((i) => i.category === 'Person' && i.spanEnd !== undefined && i.spanEnd - i.year > 115))).toEqual([]);
    expect(
      ids(
        CATALOG.filter((i) => {
          const [from, to] = dateRange(i);
          return !(from <= i.year && i.year <= to);
        })
      )
    ).toEqual([]);
  });

  it('has a hook that says who it is about', () => {
    expect(ids(CATALOG.filter((i) => i.category !== 'Person' && /^(He|She|His|Her|They|Their)\b/.test(i.hook)))).toEqual([]);
  });

  it('has a picture and a credit for it', () => {
    const art = (id: string) => ERA_ART[id] ?? id;
    expect(ids(CATALOG.filter((i) => !manifest[art(i.id)])).filter((id) => !NO_PICTURE.includes(id))).toEqual([]);
    expect(ids(CATALOG.filter((i) => manifest[art(i.id)] && !(credits[art(i.id)]?.credit && credits[art(i.id)]?.sourcePage)))).toEqual([]);
  });

  it('points at picture files that exist', () => {
    const files = new Set((readdirSync(new URL('public/art/', root), { recursive: true }) as string[]).map((f) => `art/${f}`));
    const named = Object.values(manifest).flatMap((e) => [e.file, ...(e.pf ? [e.pf] : [])]);
    expect(named.filter((f) => !files.has(f))).toEqual([]);
  });
});

describe('text files', () => {
  const rows = (path: string) =>
    read(path)
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));

  it('has 13 fields on every line of the extra cards, and loads each one', () => {
    const lines = readdirSync(new URL('src/data/extra/', root)).flatMap((f) => rows(`src/data/extra/${f}`).map((l) => `${f}: ${l}`));
    expect(lines.filter((l) => l.split('|').length !== 13)).toEqual([]);
    const slugs = new Set(CATALOG.map((i) => i.wikiSlug));
    expect(lines.filter((l) => !slugs.has(l.split('|')[10].trim()))).toEqual([]);
  });

  it('says why it matters only for cards that exist, once each', () => {
    const named = readdirSync(new URL('src/data/why/', root)).flatMap((f) => rows(`src/data/why/${f}`).map((l) => l.split('|')[0].trim()));
    expect(named.filter((id) => !ITEM_BY_ID[id])).toEqual([]);
    expect(named.filter((id, i) => named.indexOf(id) !== i)).toEqual([]);
  });

  it('rates only cards that exist', () => {
    expect(rows('src/data/tiers.txt').filter((l) => !/^[12] /.test(l) || !ITEM_BY_ID[l.slice(2)])).toEqual([]);
  });
});

describe('ages', () => {
  it('each has the lands it held', () => {
    expect(ids(eras.filter((e) => !hasArea(e.id)))).toEqual([]);
  });

  it('never matches a card with an age from another part of the world', () => {
    const age = (id: string) => bestEra(ITEM_BY_ID[id], eras)?.id;
    expect(age('ppl-mandela')).not.toBe('era-ottoman');
    expect(age('ppl-cleopatra')).toBe('era-hellenistic');
    expect(eraHolds(ITEM_BY_ID['era-han'], ITEM_BY_ID['ppl-cleopatra'])).toBe(false);
  });

  it('covers most of the cards', () => {
    expect(cards.filter((c) => bestEra(c, eras)).length).toBeGreaterThan(1500);
  });
});
