/** Reads the plain-text cards in src/data/extra/*.txt, the same way src/data/extra.ts does. */
import fs from 'node:fs/promises';
import path from 'node:path';

export const EXTRA_DIR = path.resolve(import.meta.dirname, '..', 'src', 'data', 'extra');
const KIND = { I: 'Invention', E: 'Event', P: 'Person', L: 'Place' };

export function idFor(kind, slug) {
  const base = slug
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return `x${kind.toLowerCase()}-${base}`;
}

export async function readExtra() {
  const names = (await fs.readdir(EXTRA_DIR).catch(() => [])).filter((n) => n.endsWith('.txt')).sort();
  const cards = [];
  for (const name of names) {
    const text = await fs.readFile(path.join(EXTRA_DIR, name), 'utf8');
    for (const [n, raw] of text.split('\n').entries()) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const f = line.split('|').map((s) => s.trim());
      if (f.length < 13) {
        console.warn(`${name}:${n + 1} has ${f.length} fields`);
        continue;
      }
      const [kind, title, year, end, label, region, place, lat, lon, who, slug, clue, hook] = f;
      cards.push({
        file: name,
        line: n + 1,
        id: idFor(kind, slug),
        kind,
        category: KIND[kind],
        title,
        year: Number(year),
        end: end === '' ? null : Number(end),
        label,
        region,
        place,
        coords: [Number(lat), Number(lon)],
        who,
        slug,
        clue,
        hook,
      });
    }
  }
  return cards;
}
