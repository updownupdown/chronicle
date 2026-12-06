import type { HistoricalItem } from '../types';
import { buildGouacheFallbackSvg, getArtUrl } from '../lib/art';

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderArtFrame(item: HistoricalItem, opts?: { useOriginal?: boolean; originalUrl?: string }): string {
  const gouacheUrl = getArtUrl(item);
  const src = opts?.useOriginal && opts.originalUrl ? opts.originalUrl : gouacheUrl;

  if (src) {
    return `
      <div class="card-media" style="border-radius:10px;">
        <img src="${escapeHtml(src)}" alt="${escapeHtml(item.title)}" loading="lazy" decoding="async" />
      </div>`;
  }

  return `<div class="card-media" style="border-radius:10px;">${buildGouacheFallbackSvg(item)}</div>`;
}
