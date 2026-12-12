import type { HistoricalItem } from '../types';
import { artHtml } from '../lib/art';
import { escapeHtml } from '../lib/dom';
import { formatItemDate } from '../lib/time';
import { categoryBadge, icon } from './icons';

export interface CardOptions {
  /** Show the date (only once the answer is known). */
  showDate?: boolean;
  /** Show the info and Wikipedia buttons (only once the answer is known). */
  tools?: boolean;
  compact?: boolean;
  clue?: boolean;
}

export function wikiUrl(item: HistoricalItem): string {
  return `https://en.wikipedia.org/wiki/${item.wikiSlug}`;
}

function cardInner(item: HistoricalItem, opts: CardOptions): string {
  const tools = opts.tools
    ? `<div class="card-tools">
        <button type="button" class="icon-btn on-image" data-action="info" aria-label="Learn more about ${escapeHtml(item.title)}">${icon('info', 22)}</button>
        <a class="icon-btn on-image" href="${escapeHtml(wikiUrl(item))}" target="_blank" rel="noopener" aria-label="Open ${escapeHtml(item.title)} on Wikipedia">${icon('book', 22)}</a>
      </div>`
    : '';
  const date = opts.showDate ? `<div class="card-date">${escapeHtml(formatItemDate(item))}</div>` : '';
  const clue = opts.clue === false ? '' : `<p class="card-clue">${escapeHtml(item.clue)}</p>`;
  return `
    <div class="card-media">${artHtml(item, { eager: true })}${categoryBadge(item.category)}${tools}</div>
    <div class="card-body">
      <div class="card-title-row"><h2 class="card-title">${escapeHtml(item.title)}</h2>${date}</div>
      ${clue}
    </div>`;
}

/** The big playing card. Update it in place with updateCard so layout never jumps. */
export function createCard(item: HistoricalItem, opts: CardOptions = {}, onInfo?: (item: HistoricalItem) => void): HTMLElement {
  const node = document.createElement('article');
  node.className = `card${opts.compact ? ' is-compact' : ''}`;
  node.innerHTML = cardInner(item, opts);
  node.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('[data-action="info"]');
    if (btn && onInfo) onInfo((node as HTMLElement & { _item?: HistoricalItem })._item ?? item);
  });
  (node as HTMLElement & { _item?: HistoricalItem })._item = item;
  return node;
}

export function updateCard(node: HTMLElement, item: HistoricalItem, opts: CardOptions = {}) {
  (node as HTMLElement & { _item?: HistoricalItem })._item = item;
  node.classList.toggle('is-compact', Boolean(opts.compact));
  node.innerHTML = cardInner(item, opts);
}

/** Reveal the date and tools on a card that is already on screen, without rebuilding the picture. */
export function revealCard(node: HTMLElement, item: HistoricalItem, state: 'right' | 'wrong' | null) {
  node.classList.toggle('is-right', state === 'right');
  node.classList.toggle('is-wrong', state === 'wrong');
  const row = node.querySelector('.card-title-row');
  if (row && !row.querySelector('.card-date')) {
    row.insertAdjacentHTML('beforeend', `<div class="card-date fade-in">${escapeHtml(formatItemDate(item))}</div>`);
  }
  const media = node.querySelector('.card-media');
  if (media && !media.querySelector('.card-tools')) {
    media.insertAdjacentHTML(
      'beforeend',
      `<div class="card-tools fade-in">
        <button type="button" class="icon-btn on-image" data-action="info" aria-label="Learn more about ${escapeHtml(item.title)}">${icon('info', 22)}</button>
        <a class="icon-btn on-image" href="${escapeHtml(wikiUrl(item))}" target="_blank" rel="noopener" aria-label="Open ${escapeHtml(item.title)} on Wikipedia">${icon('book', 22)}</a>
      </div>`
    );
  }
}

/** Small card for the Card Drop rail and lists. */
export function miniHtml(item: HistoricalItem, state: 'right' | 'wrong' | null = null): string {
  const mark = state
    ? `<span class="mini-mark" aria-label="${state === 'right' ? 'Placed correctly' : 'Misplaced'}">${icon(state === 'right' ? 'check' : 'cross', 18)}</span>`
    : '';
  return `
    <span class="mini-media">${artHtml(item, { alt: false })}${categoryBadge(item.category, 'sm')}${mark}</span>
    <span class="mini-body">
      <span class="mini-date">${escapeHtml(formatItemDate(item))}</span>
      <span class="mini-title">${escapeHtml(item.title)}</span>
    </span>`;
}

export function relatedHtml(item: HistoricalItem, why: string): string {
  return `<button type="button" class="related-item" data-item="${escapeHtml(item.id)}">
    <span class="related-thumb">${artHtml(item, { alt: false })}</span>
    <span class="related-text">
      <span class="related-title">${escapeHtml(item.title)}</span>
      <span class="related-why">${escapeHtml(why)}</span>
    </span>
    ${icon('arrowRight', 20)}
  </button>`;
}
