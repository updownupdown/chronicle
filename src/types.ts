export type Category = 'Invention' | 'Event' | 'Person' | 'Place' | 'Era';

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
  /** Human-readable place name, e.g. "London, England". */
  place?: string;
  /** Key person or people behind it (inventor, leader, builder). */
  who?: string;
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
  sourcePage?: string;
  credit?: string;
  width?: number;
  height?: number;
  /** Picture version, bumped when the picture changes. */
  v?: number;
  /** Where the face is, in % from the top, when the picture has one. */
  fy?: number;
  /** A 4:5 portrait that keeps the whole face, for people. */
  pf?: string;
}

export type ArtManifest = Record<string, ArtManifestEntry>;



export interface WikiSummary {
  title: string;
  description?: string;
  extract: string;
  pageUrl: string;
  originalImage?: string;
  thumbnail?: string;
}
