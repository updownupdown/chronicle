import manifestData from '../data/art-manifest.json';
import type { ArtManifest, Category, HistoricalItem } from '../types';

const manifest = manifestData as ArtManifest;

const CATEGORY_PALETTE: Record<Category, { bg1: string; bg2: string; accent: string; ink: string; glyph: string }> = {
  Invention: { bg1: '#f0dec4', bg2: '#d9b584', accent: '#b85a3a', ink: '#2d2118', glyph: '⚙' },
  Event: { bg1: '#e6d7c8', bg2: '#c59d82', accent: '#9e3f35', ink: '#2c1e1a', glyph: '✦' },
  Person: { bg1: '#e2e5d5', bg2: '#b3be9f', accent: '#4f6d52', ink: '#212b22', glyph: '◈' },
  Place: { bg1: '#dce3e6', bg2: '#9fb4be', accent: '#3d5e73', ink: '#1d2a33', glyph: '▲' },
  Era: { bg1: '#ece1c8', bg2: '#c9b07d', accent: '#8c692b', ink: '#2c2416', glyph: '❖' },
};

export function getArtUrl(item: HistoricalItem): string | null {
  const entry = manifest[item.id];
  if (!entry?.file) return null;
  const base = import.meta.env.BASE_URL || './';
  return `${base.endsWith('/') ? base : base + '/'}${entry.file}`;
}

export function getOriginalWikiImage(item: HistoricalItem): string | null {
  return manifest[item.id]?.originalUrl ?? null;
}

/** Deterministic warm gouache-style SVG fallback when a card has no raster image. */
export function buildGouacheFallbackSvg(item: HistoricalItem): string {
  const pal = CATEGORY_PALETTE[item.category];
  // Simple hash for subtle geometric variation
  let h = 0;
  for (let i = 0; i < item.id.length; i++) h = (h * 31 + item.id.charCodeAt(i)) >>> 0;
  const cx = 80 + (h % 160);
  const cy = 50 + ((h >> 4) % 90);

  return `
    <svg viewBox="0 0 320 216" class="gouache-fallback-svg" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${item.title}">
      <defs>
        <linearGradient id="g-${item.id}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${pal.bg1}" />
          <stop offset="100%" stop-color="${pal.bg2}" />
        </linearGradient>
      </defs>
      <rect width="320" height="216" fill="url(#g-${item.id})" />
      <circle cx="${cx}" cy="${cy}" r="66" fill="${pal.accent}" fill-opacity="0.18" />
      <path d="M0,164 Q100,136 190,158 T320,148 L320,216 L0,216 Z" fill="${pal.accent}" fill-opacity="0.22" />
      <rect x="14" y="14" width="292" height="188" rx="6" fill="none" stroke="${pal.ink}" stroke-opacity="0.18" stroke-width="1.5" />
      <text x="160" y="114" text-anchor="middle" font-size="44" fill="${pal.accent}" fill-opacity="0.72">${pal.glyph}</text>
      <text x="160" y="152" text-anchor="middle" font-family="serif" font-size="13" letter-spacing="1.5" fill="${pal.ink}" fill-opacity="0.65">${item.category.toUpperCase()} · ${item.region.toUpperCase()}</text>
    </svg>`;
}
