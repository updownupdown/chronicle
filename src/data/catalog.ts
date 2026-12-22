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
import { NOW_YEAR } from '../lib/time';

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

/** Items that have a meaningful duration span (what Overlap deals from). */
export const SPAN_ITEMS: HistoricalItem[] = CATALOG.filter(
  (i) => typeof i.spanStart === 'number' && typeof i.spanEnd === 'number' && i.spanEnd > i.spanStart
);

export function filterCatalog(categories: Category[] | 'all'): HistoricalItem[] {
  if (categories === 'all' || categories.length === 0) return CATALOG;
  const set = new Set(categories);
  return CATALOG.filter((i) => set.has(i.category));
}
