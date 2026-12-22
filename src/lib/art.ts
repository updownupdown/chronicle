import manifestData from '../data/art-manifest.json';
import { ERA_ART } from '../data/eraArt';
import type { ArtManifest, ArtMetaEntry, ArtMetaMap, HistoricalItem } from '../types';
import { escapeHtml } from './dom';
import { creditFile } from './shard';

const manifest = manifestData as ArtManifest;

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

/** Cards drawn so far, so a picture that fails can be replaced without loading the whole catalog here. */
const drawn = new Map<string, HistoricalItem>();

/** The card whose picture this one shows: itself, except for ages that borrow one. */
const artId = (item: HistoricalItem): string => ERA_ART[item.id] ?? item.id;

const creditParts = new Map<string, Promise<ArtMetaMap>>();

/** The full picture's address and who to credit, fetched only when Learn More opens. */
export function loadArtMeta(item: HistoricalItem): Promise<ArtMetaEntry | null> {
  const file = creditFile(artId(item));
  let part = creditParts.get(file);
  if (!part) {
    part = fetch(`${base()}${file}`)
      .then((r) => (r.ok ? (r.json() as Promise<ArtMetaMap>) : {}))
      .catch(() => {
        creditParts.delete(file);
        return {};
      });
    creditParts.set(file, part);
  }
  return part.then((map) => map[artId(item)] ?? null);
}

/** The bundled card image (small, works offline). */
export function getArtUrl(item: HistoricalItem): string | null {
  const entry = manifest[artId(item)];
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
  const entry = manifest[artId(item)];
  if (item.category !== 'Person' || !entry?.pf) return null;
  return `${base()}${entry.pf}${entry.v ? `?v=${entry.v}` : ''}`;
}

/** The small copy of a picture, which the build makes. The dev server has none, so it uses the full one. */
const smallUrl = (url: string): string => (import.meta.env.DEV ? url : url.replace('/art/', '/art-s/'));

export interface ArtOptions {
  eager?: boolean;
  alt?: boolean;
  /** For thumbnails up to about 80 px: a copy a tenth of the size. */
  small?: boolean;
}

/**
 * <img> for the bundled art, or the placeholder. A person with a whole-face portrait is
 * shown whole in any frame: the portrait in the middle on a soft blur of itself.
 */
export function artHtml(item: HistoricalItem, opts: ArtOptions = {}): string {
  drawn.set(item.id, item);
  const alt = opts.alt === false ? '' : escapeHtml(item.title);
  const lazy = opts.eager ? '' : 'loading="lazy"';
  const src = (url: string) => escapeHtml(opts.small ? smallUrl(url) : url);
  const portrait = getPortraitUrl(item);
  if (portrait) {
    return `<span class="art-pf" data-art="${item.id}"><img class="art-pf-bg" src="${escapeHtml(smallUrl(portrait))}" alt="" aria-hidden="true" ${lazy} decoding="async" /><img class="art-pf-img" src="${src(portrait)}" alt="${alt}" ${lazy} decoding="async" /></span>`;
  }
  const url = getArtUrl(item);
  if (!url) return fallbackArtSvg(item);
  return `<img data-art="${item.id}" src="${src(url)}" alt="${alt}" style="object-position:50% ${focusY(item)}%" ${lazy} decoding="async" />`;
}

/**
 * When a picture can't be loaded, offline or after a failed request, put the painted
 * placeholder in its place instead of a broken-image mark.
 */
document.addEventListener(
  'error',
  (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    // Only the soft blur behind a portrait: the portrait itself can stand without it.
    if (img.classList.contains('art-pf-bg')) {
      img.remove();
      return;
    }
    const art = img.closest<HTMLElement>('[data-art]');
    const item = art && drawn.get(art.dataset.art ?? '');
    if (art && item) art.outerHTML = fallbackArtSvg(item);
  },
  true
);

/**
 * Vertical object-position for a card picture. Card bands are much wider than the
 * pictures, so they show only a slice: aim that slice a little above the face so the
 * head stays in view, and lean portraits without a detected face towards the top.
 */
export function focusY(item: HistoricalItem): number {
  const fy = manifest[artId(item)]?.fy;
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
