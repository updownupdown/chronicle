import type { Category, HistoricalItem, Region } from '../types';

/**
 * The larger collection, kept as plain text so 1,700 cards cost little to load.
 * One card per line, fields split by "|":
 *   kind | title | year | end | date label | region | place | lat | lon | who | Wikipedia page | clue | did you know
 * kind is I (invention), E (event), P (person) or L (place). For a person, year is the birth
 * year and end the death year. Lines starting with # are notes.
 */
const files = import.meta.glob('./extra/*.txt', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const KIND: Record<string, Category> = { I: 'Invention', E: 'Event', P: 'Person', L: 'Place' };
const VERB: Record<Category, string> = { Invention: 'Invented', Event: 'Happened', Person: 'Born', Place: 'Built', Era: 'Began' };
const REGIONS = new Set<Region>(['Americas', 'Europe', 'MENA', 'Africa', 'South Asia', 'East Asia', 'Global']);

/** A date label that starts with words ("from 1506", "first climbed 1865") says what the year marks. */
const LABEL_VERB: [RegExp, string][] = [
  [/^from\b/i, 'Begun'],
  [/^first climbed\b/i, 'First climbed'],
  [/^park from\b/i, 'Made a park'],
  [/^prison from\b/i, 'Opened as a prison'],
  [/^museum\b/i, 'Opened as a museum'],
  [/^darwin's visit\b/i, 'Visited by Darwin'],
];

function verbFor(category: Category, label: string): string {
  for (const [re, verb] of LABEL_VERB) if (re.test(label)) return verb;
  return VERB[category];
}

function idFor(kind: string, slug: string): string {
  const base = slug
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return `x${kind.toLowerCase()}-${base}`;
}

function parse(text: string): HistoricalItem[] {
  const out: HistoricalItem[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const f = line.split('|').map((s) => s.trim());
    if (f.length < 13) continue;
    const [kind, title, year, end, label, region, place, lat, lon, who, slug, clue, hook] = f;
    const category = KIND[kind];
    if (!category || !REGIONS.has(region as Region)) continue;
    const y = Number(year);
    const e = end === '' ? undefined : Number(end);
    out.push({
      id: idFor(kind, slug),
      title,
      category,
      region: region as Region,
      year: y,
      ...(label ? { yearLabel: label } : {}),
      anchorVerb: verbFor(category, label),
      ...(e !== undefined && Number.isFinite(e) ? { spanStart: y, spanEnd: e } : {}),
      coords: [Number(lat), Number(lon)],
      ...(place ? { place } : {}),
      ...(who ? { who } : {}),
      clue,
      hook,
      whyItMattered: '',
      wikiSlug: slug,
      tier: 3,
    });
  }
  return out;
}

export const EXTRA: HistoricalItem[] = Object.keys(files)
  .sort()
  .flatMap((k) => parse(files[k]));
