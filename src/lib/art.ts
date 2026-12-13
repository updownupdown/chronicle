import manifestData from '../data/art-manifest.json';
import type { ArtManifest, ArtManifestEntry, ArtMetaEntry, ArtMetaMap, HistoricalItem } from '../types';
import { escapeHtml } from './dom';

const manifest = manifestData as ArtManifest;
let metaPromise: Promise<ArtMetaMap> | null = null;

const PALETTE: Record<HistoricalItem['category'], [string, string, string]> = {
  Invention: ['#f3e9e1', '#e8d6c8', '#b5541c'],
  Event: ['#f3e5e3', '#e8d0cc', '#a83a3a'],
  Person: ['#e5efe8', '#d1e2d6', '#3c7a50'],
  Place: ['#e3ebf2', '#cddbe7', '#2f6690'],
  Era: ['#f1ebdd', '#e4d9c1', '#8a6a1f'],
};

function base(): string {
  const b = import.meta.env.BASE_URL || './';
  return b.endsWith('/') ? b : `${b}/`;
}

export function getArtEntry(item: HistoricalItem): ArtManifestEntry | null {
  return manifest[item.id] ?? null;
}

/** Lazily loads full Wikimedia URLs and attribution credits only when Learn More opens. */
export function loadArtMeta(item: HistoricalItem): Promise<ArtMetaEntry | null> {
  if (!metaPromise) {
    metaPromise = fetch(`${base()}art-meta.json`)
      .then((r) => (r.ok ? (r.json() as Promise<ArtMetaMap>) : {}))
      .catch(() => {
        metaPromise = null;
        return {};
      });
  }
  return metaPromise.then((map) => map[item.id] ?? null);
}

/** The bundled card image (small, works offline). */
export function getArtUrl(item: HistoricalItem): string | null {
  const entry = manifest[item.id];
  if (!entry?.file) return null;
  const v = entry.v;
  return `${base()}${entry.file}${v ? `?v=${v}` : ''}`;
}

/** Normalise a Wikimedia Commons URL from art-meta.json for sharp hero display. */
export function largeImageUrl(meta: ArtMetaEntry | null): string | null {
  const url = meta?.originalUrl;
  if (!url) return null;
  return url.replace('://thumb.wikimedia.org/', '://upload.wikimedia.org/').replace(/\?.*$/, '');
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };

/** Commons credits arrive as HTML text, sometimes with footnotes or doubled names. */
export function cleanCredit(text: string): string {
  let t = text.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, k: string) => ENTITIES[k]);
  t = t.replace(/\[\d+\]/g, '').replace(/unknown>/gi, 'Unknown');
  t = t.replace(/^(.{3,}?)\1(?= ·|$)/, '$1');
  return t.replace(/\s+/g, ' ').trim();
}

/** Quiet painted placeholder for cards without a picture. */
let fallbackSeq = 0;

export function fallbackArtSvg(item: HistoricalItem): string {
  const [c1, c2, accent] = PALETTE[item.category];
  let h = 0;
  for (let i = 0; i < item.id.length; i++) h = (h * 31 + item.id.charCodeAt(i)) >>> 0;
  const cx = 60 + (h % 200);
  const cy = 40 + ((h >> 5) % 100);
  // A fresh id each time: the same card can be drawn twice, and a gradient hidden with its first copy would leave the second blank.
  const gid = `g-${item.id}-${++fallbackSeq}`;
  return `<svg class="art-fallback" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${escapeHtml(item.title)}" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
    <rect width="320" height="200" fill="url(#${gid})"/>
    <circle cx="${cx}" cy="${cy}" r="70" fill="${accent}" fill-opacity="0.22"/>
    <path d="M0 150 Q100 122 190 146 T320 136 V200 H0 Z" fill="${accent}" fill-opacity="0.25"/>
  </svg>`;
}

/** The whole-face portrait of a person, when one was built. */
export function getPortraitUrl(item: HistoricalItem): string | null {
  const entry = manifest[item.id];
  if (item.category !== 'Person' || !entry?.pf) return null;
  return `${base()}${entry.pf}${entry.v ? `?v=${entry.v}` : ''}`;
}

/**
 * <img> for the bundled art, or the placeholder. A person with a whole-face portrait is
 * shown whole in any frame: the portrait in the middle on a soft blur of itself.
 */
export function artHtml(item: HistoricalItem, opts: { eager?: boolean; alt?: boolean } = {}): string {
  const alt = opts.alt === false ? '' : escapeHtml(item.title);
  const portrait = getPortraitUrl(item);
  if (portrait) {
    const lazy = opts.eager ? '' : 'loading="lazy"';
    return `<span class="art-pf"><img class="art-pf-bg" src="${escapeHtml(portrait)}" alt="" aria-hidden="true" ${lazy} decoding="async" /><img class="art-pf-img" src="${escapeHtml(portrait)}" alt="${alt}" ${lazy} decoding="async" /></span>`;
  }
  const src = getArtUrl(item);
  if (!src) return fallbackArtSvg(item);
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

/** Start fetching pictures before they're shown, so the next round appears with its pictures in place. */
export function preloadArt(items: HistoricalItem[]): void {
  for (const it of items) {
    const src = getPortraitUrl(it) ?? getArtUrl(it);
    if (!src) continue;
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
  }
}
