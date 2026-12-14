import type { Category } from '../types';

/** Which cards a game deals: one category, or every card ("all"). Kept light so Home can use it without the catalog. */
export type PlayableCategory = Category | 'all';

const LAST_CAT_KEY = 'chronicle_last_category';

export function lastCategory(mode: string): PlayableCategory {
  try {
    const v = localStorage.getItem(`${LAST_CAT_KEY}_${mode}`);
    if (v && (v === 'all' || ['Invention', 'Event', 'Person', 'Place', 'Era'].includes(v))) return v as PlayableCategory;
  } catch {
    /* ignore */
  }
  return 'all';
}

export function rememberCategory(mode: string, cat: PlayableCategory) {
  try {
    localStorage.setItem(`${LAST_CAT_KEY}_${mode}`, cat);
  } catch {
    /* ignore */
  }
}
