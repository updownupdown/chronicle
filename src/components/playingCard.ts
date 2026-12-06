import type { HistoricalItem } from '../types';
import { formatItemDate, formatSpanLabel } from '../lib/time';
import { COLLECT_STREAK_TARGET, getCardProgress } from '../lib/progress';
import { escapeHtml, renderArtFrame } from './cardArt';

export interface PlayingCardOptions {
  showYear: boolean;
  showSpan?: boolean;
  extraClass?: string;
  compact?: boolean;
  infoButtonAttr?: string;
  cardAttr?: string;
  showStreakPips?: boolean;
}

export function renderStreakPips(streak: number, collected: boolean): string {
  if (collected) {
    return `<span class="mono" style="color:var(--brass);font-size:0.72rem;font-weight:700;" title="Collected">★ Collected</span>`;
  }
  const pips = Array.from({ length: COLLECT_STREAK_TARGET }, (_, i) =>
    `<span class="streak-pip ${i < streak ? 'filled' : ''}"></span>`
  ).join('');
  return `<span class="streak-pips" title="${streak}/${COLLECT_STREAK_TARGET} in a row to collect">${pips}</span>`;
}

/**
 * Renders a crisp pale category-tinted playing card with dark ink and NO description text on the face.
 * Always includes an `i` info button for quick facts (and Wiki modal once revealed).
 */
export function renderPlayingCard(item: HistoricalItem, opts: PlayingCardOptions): string {
  const rec = opts.showStreakPips ? getCardProgress(item.id) : null;
  const dateText = opts.showSpan ? formatSpanLabel(item) : formatItemDate(item);

  return `
    <article class="play-card cat-${item.category} ${opts.extraClass ?? ''}" ${opts.cardAttr ?? ''}>
      <div class="card-top-row">
        <span class="card-cat-label">
          <span class="pip-dot ${item.category}"></span>
          ${escapeHtml(item.category)}
        </span>
        <button
          type="button"
          class="card-info-btn"
          aria-label="Info about ${escapeHtml(item.title)}"
          title="Quick info"
          ${opts.infoButtonAttr ?? `data-info-id="${item.id}"`}
        >i</button>
      </div>

      ${renderArtFrame(item)}

      <h3 class="card-title">${escapeHtml(item.title)}</h3>

      ${
        opts.showYear
          ? `<div class="card-year-badge">${escapeHtml(dateText)}</div>`
          : `<div class="card-sub-meta">
               <span>${escapeHtml(item.anchorVerb)}</span>
               <span>${escapeHtml(item.region)}</span>
             </div>`
      }

      ${
        opts.showYear && !opts.compact
          ? `<div class="card-sub-meta">
               <span>${escapeHtml(item.region)}</span>
               ${rec ? renderStreakPips(rec.streak, rec.collected) : ''}
             </div>`
          : ''
      }
    </article>`;
}
