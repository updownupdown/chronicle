import type { HistoricalItem } from '../types';

/** Minimalist equirectangular vector world outline styled for the dark-oak Wiki modal. */
export function renderMiniWorldMap(item: HistoricalItem): string {
  const [lat, lon] = item.coords;
  const x = ((lon + 180) / 360) * 240;
  const y = ((90 - lat) / 180) * 116;

  return `
    <svg viewBox="0 0 240 116" width="148" height="72" style="flex-shrink:0;border-radius:6px;background:var(--oak-panel);border:1px solid var(--oak-border);" role="img" aria-label="World location for ${item.region}">
      <path d="M18,22 L62,18 L72,42 L52,58 L68,94 L55,104 L42,68 L22,42 Z" fill="rgba(235,222,200,0.28)" />
      <path d="M104,18 L138,16 L142,38 L108,42 Z" fill="rgba(235,222,200,0.28)" />
      <path d="M106,46 L140,46 L148,70 L128,98 L112,74 Z" fill="rgba(235,222,200,0.28)" />
      <path d="M140,18 L216,20 L210,58 L174,66 L158,52 L142,40 Z" fill="rgba(235,222,200,0.28)" />
      <path d="M188,76 L216,76 L216,96 L190,96 Z" fill="rgba(235,222,200,0.28)" />
      <line x1="0" y1="58" x2="240" y2="58" stroke="rgba(235,222,200,0.12)" stroke-dasharray="2,3" />
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="10" fill="#dca754" fill-opacity="0.28" />
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#dca754" stroke="#15100c" stroke-width="1.5" />
    </svg>`;
}
