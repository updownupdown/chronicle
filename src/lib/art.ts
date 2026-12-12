import manifestData from '../data/art-manifest.json';
import type { ArtManifest, ArtManifestEntry, HistoricalItem } from '../types';
import { escapeHtml } from './dom';

const manifest = manifestData as ArtManifest;

const PALETTE: Record<HistoricalItem['category'], [string, string, string]> = {
  Invention: ['#3b2a1e', '#5a3a22', '#b5541c'],
  Event: ['#3a2323', '#55302e', '#a83a3a'],
  Person: ['#22302a', '#2f463a', '#3c7a50'],
  Place: ['#1f2a33', '#2a3e4f', '#2f6690'],
  Era: ['#342b1a', '#4d3f22', '#8a6a1f'],
};

function base(): string {
  const b = import.meta.env.BASE_URL || './';
  return b.endsWith('/') ? b : `${b}/`;
}

export function getArtEntry(item: HistoricalItem): ArtManifestEntry | null {
  return manifest[item.id] ?? null;
}

/** The bundled card image (small, works offline). */
export function getArtUrl(item: HistoricalItem): string | null {
  const entry = manifest[item.id];
  if (!entry?.file) return null;
  const v = entry.v;
  return `${base()}${entry.file}${v ? `?v=${v}` : ''}`;
}

/** A large version from Wikimedia Commons, loaded only when online. */
export function getLargeImageUrl(item: HistoricalItem): string | null {
  const url = manifest[item.id]?.originalUrl;
  if (!url) return null;
  return url.replace('://thumb.wikimedia.org/', '://upload.wikimedia.org/').replace(/\?.*$/, '');
}

export function getImageCredit(item: HistoricalItem): { credit?: string; sourcePage?: string } {
  const e = manifest[item.id];
  return { credit: e?.credit, sourcePage: e?.sourcePage };
}

/** Quiet painted placeholder for cards without a picture. */
export function fallbackArtSvg(item: HistoricalItem): string {
  const [c1, c2, accent] = PALETTE[item.category];
  let h = 0;
  for (let i = 0; i < item.id.length; i++) h = (h * 31 + item.id.charCodeAt(i)) >>> 0;
  const cx = 60 + (h % 200);
  const cy = 40 + ((h >> 5) % 100);
  const gid = `g-${item.id}`;
  return `<svg class="art-fallback" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${escapeHtml(item.title)}" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
    <rect width="320" height="200" fill="url(#${gid})"/>
    <circle cx="${cx}" cy="${cy}" r="70" fill="${accent}" fill-opacity="0.22"/>
    <path d="M0 150 Q100 122 190 146 T320 136 V200 H0 Z" fill="${accent}" fill-opacity="0.25"/>
  </svg>`;
}

/** <img> for the bundled art, or the placeholder. */
export function artHtml(item: HistoricalItem, opts: { eager?: boolean; alt?: boolean } = {}): string {
  const src = getArtUrl(item);
  if (!src) return fallbackArtSvg(item);
  const alt = opts.alt === false ? '' : escapeHtml(item.title);
  return `<img src="${escapeHtml(src)}" alt="${alt}" style="object-position:50% ${focusY(item)}%" ${opts.eager ? '' : 'loading="lazy"'} decoding="async" />`;
}

/**
 * Vertical object-position for a card picture. Card bands are much wider than the
 * pictures, so they show only a slice: aim that slice a little above the face so the
 * head stays in view, and lean portraits without a detected face towards the top.
 */
export function focusY(item: HistoricalItem): number {
  const fy = manifest[item.id]?.fy;
  if (typeof fy === 'number') return Math.max(0, Math.min(100, Math.round(fy - 12)));
  return item.category === 'Person' ? 28 : 50;
}
