export type Category = 'Invention' | 'Event' | 'Person' | 'Place' | 'Era';
// Note: 'Deep Time' is shelved for a future expansion pack.

export type Region =
  | 'Americas'
  | 'Europe'
  | 'MENA'
  | 'Africa'
  | 'South Asia'
  | 'East Asia'
  | 'Global';

export interface HistoricalItem {
  id: string;
  title: string;
  category: Category;
  region: Region;
  year: number;
  yearLabel?: string;
  anchorVerb: string;
  spanStart?: number;
  spanEnd?: number;
  coords: [number, number];
  clue: string;
  hook: string;
  whyItMattered: string;
  wikiSlug: string;
  tier: 1 | 2 | 3;
  isBackbone?: boolean;
}

export interface ArtManifestEntry {
  file: string;
  originalUrl?: string;
  width?: number;
  height?: number;
}

export type ArtManifest = Record<string, ArtManifestEntry>;

export type AppMode = 'card-drop' | 'date-slider' | 'overlap' | 'collection';

export interface WikiSummary {
  title: string;
  description?: string;
  extract: string;
  pageUrl: string;
  originalImage?: string;
  thumbnail?: string;
}
