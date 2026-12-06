import type { HistoricalItem } from '../types';
import { formatItemDate, formatSpanLabel } from '../lib/time';
import { getCardProgress } from '../lib/progress';
import { buildGouacheFallbackSvg, getArtUrl } from '../lib/art';
import { escapeHtml } from './cardArt';
import { renderStreakPips } from './ui';

export interface PlayingCardOptions {
  showYear: boolean;
  showSpan?: boolean;
  extraClass?: string;
  compact?: boolean;
  infoButtonAttr?: string;
  cardAttr?: string;
  showStreakPips?: boolean;
  pickCtaText?: string;
}

export { renderStreakPips };

/**
 * Clean, borderless pale playing card with full-bleed Kuwahara gouache artwork,
 * subtle category stock tint, Newsreader title, and a floating corner `i` button.
 */
export function renderPlayingCard(item: HistoricalItem, opts: PlayingCardOptions): string {
  const rec = opts.showStreakPips ? getCardProgress(item.id) : null;
  const dateText = opts.showSpan ? formatSpanLabel(item) : formatItemDate(item);
  const artUrl = getArtUrl(item);

  return `
    <article class="play-card cat-${item.category} ${opts.extraClass ?? ''}" ${opts.cardAttr ?? ''}>
      <div class="card-media">
        ${
          artUrl
            ? `<img src="${escapeHtml(artUrl)}" alt="${escapeHtml(item.title)}" loading="lazy" decoding="async" />`
            : buildGouacheFallbackSvg(item)
        }
        <div class="card-overlay-top">
          <span class="card-cat-chip">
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
      </div>

      <div class="card-body">
        <h3 class="card-title">${escapeHtml(item.title)}</h3>

        ${
          opts.showYear
            ? `<div class="card-year-pill">${escapeHtml(dateText)}</div>`
            : `<div class="card-footer-row">
                 <span>${escapeHtml(item.anchorVerb)}</span>
                 <span>${escapeHtml(item.region)}</span>
               </div>`
        }

        ${
          opts.showYear && !opts.compact
            ? `<div class="card-footer-row">
                 <span>${escapeHtml(item.region)}</span>
                 ${rec ? renderStreakPips(rec.streak, rec.collected) : ''}
               </div>`
            : ''
        }

        ${opts.pickCtaText ? `<div class="pick-cta-bar">${escapeHtml(opts.pickCtaText)}</div>` : ''}
      </div>
    </article>`;
}
