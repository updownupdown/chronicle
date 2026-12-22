import type { HistoricalItem } from '../types';
import { artHtml } from '../lib/art';
import { escapeHtml } from '../lib/dom';
import { anchorNote, formatAnchorDate, formatItemDate, formatYearShort } from '../lib/time';
import { categoryTag, icon } from './icons';

export interface CardOptions {
  /** 'hand' is the tall card in Card Drop; 'short' is the shorter card in Pin the Year. */
  size?: 'hand' | 'short';
  /** A line shown in place of the clue, such as "When was it finished?" */
  prompt?: string;
  /** A small note beside the category tag, such as "Placed by birth year". */
  note?: string | null;
}

export function wikiUrl(item: HistoricalItem): string {
  return `https://en.wikipedia.org/wiki/${item.wikiSlug}`;
}

type CardNode = HTMLElement & { _item?: HistoricalItem; _open?: (item: HistoricalItem) => void };

function cardInner(item: HistoricalItem, opts: CardOptions): string {
  const line = opts.prompt ?? item.clue;
  return `
    <div class="poster-media">${artHtml(item, { eager: true })}</div>
    <div class="poster-fade" aria-hidden="true"></div>
    <div class="poster-text">
      <div class="poster-tag">${categoryTag(item.category, true)}${opts.note ? `<span class="tag on-photo tag-note">${escapeHtml(opts.note)}</span>` : ''}</div>
      <h2 class="poster-title">${escapeHtml(item.title)}</h2>
      <p class="poster-line">${escapeHtml(line)}</p>
    </div>`;
}

/**
 * The card in your hand: a full photograph with its words on the picture.
 * Update it in place with updateCard so the layout never jumps. Once the answer
 * is known, revealCard shows the date and the whole card opens the look-up.
 */
export function createCard(item: HistoricalItem, opts: CardOptions = {}, onOpen?: (item: HistoricalItem) => void): HTMLElement {
  const node = document.createElement('article') as CardNode;
  node.className = `poster is-${opts.size ?? 'hand'}`;
  node.innerHTML = cardInner(item, opts);
  node._item = item;
  node._open = onOpen;
  const open = () => {
    if (node.classList.contains('is-open') && node._open && node._item) node._open(node._item);
  };
  node.addEventListener('click', open);
  node.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && node.classList.contains('is-open')) {
      e.preventDefault();
      open();
    }
  });
  return node;
}

export function updateCard(node: HTMLElement, item: HistoricalItem, opts: CardOptions = {}) {
  const n = node as CardNode;
  n._item = item;
  n.className = `poster is-${opts.size ?? 'hand'}`;
  n.removeAttribute('role');
  n.removeAttribute('tabindex');
  n.removeAttribute('aria-label');
  n.innerHTML = cardInner(item, opts);
}

/** Show the answer on the card (a green or red pill with the date) and let the card open the look-up. */
export function revealCard(
  node: HTMLElement,
  item: HistoricalItem,
  state: 'right' | 'wrong' | 'near' | null,
  prefix?: string,
  dateText?: string
) {
  node.classList.toggle('is-right', state === 'right');
  node.classList.toggle('is-wrong', state === 'wrong');
  node.classList.add('is-open');
  node.setAttribute('role', 'button');
  node.tabIndex = 0;
  node.setAttribute('aria-label', `${item.title}, ${formatItemDate(item)}. Read about it.`);
  const text = node.querySelector('.poster-text');
  if (text) {
    node.querySelector('.poster-answer')?.remove();
    const date = dateText ?? formatItemDate(item);
    const shown = date.charAt(0).toUpperCase() === date.charAt(0) || /^c\./.test(date) ? date : date.charAt(0).toUpperCase() + date.slice(1);
    const word = state === 'right' ? 'Right' : state === 'near' ? 'Close' : 'Missed';
    const chip = state ? `<span class="mark-chip is-${state}">${icon(state === 'right' ? 'check' : state === 'near' ? 'minus' : 'cross', 22)}<span>${word}</span></span>` : '';
    text.insertAdjacentHTML('afterbegin', `<div class="poster-answer fade-in"><span class="poster-date${shown.length > 9 ? ' is-long' : ''}">${escapeHtml(shown)}</span>${chip}</div>`);
  }
}

/**
 * Reveal a card by the year it was placed by. People and Eras read "Right, born 1643" or
 * "Born 1643" rather than their whole lifespan, which is not what the game asked for.
 */
export function revealAnchored(node: HTMLElement, item: HistoricalItem, state: 'right' | 'wrong' | 'near') {
  if (!anchorNote(item)) {
    revealCard(node, item, state, state === 'near' ? 'Close, it was' : undefined);
    return;
  }
  const date = formatAnchorDate(item);
  const lower = date.charAt(0).toLowerCase() + date.slice(1);
  if (state === 'right') revealCard(node, item, state, 'Right', lower);
  else if (state === 'near') revealCard(node, item, state, 'Close,', lower);
  else revealCard(node, item, state, '', date);
}

/** A row card for Card Drop's timeline: a small picture, the name, and its kind or a right or wrong mark. */
/** A person goes by birth year, unless all we know is roughly when they lived. */
function bornPrefix(item: HistoricalItem): boolean {
  const label = item.yearLabel ?? '';
  return item.category === 'Person' && !/century|legend/i.test(label) && (item.spanStart !== undefined || item.year >= 1900);
}

/** A small photo card on Card Drop's timeline, with its year under a short stem. */
export function tlCardHtml(item: HistoricalItem, state: 'right' | 'wrong' | null = null): string {
  const mark = state ? icon(state === 'right' ? 'check' : 'cross', 12) : '';
  return `
    <span class="tl-photo">${artHtml(item, { alt: false })}<span class="tl-fade"></span><span class="tl-name">${escapeHtml(item.title)}</span></span>
    <span class="tl-stem" aria-hidden="true"></span>
    <span class="tl-year">${mark}${bornPrefix(item) ? '<span class="tl-pre">b.</span>' : ''}${escapeHtml(formatYearShort(item.year))}</span>`;
}

export function relatedHtml(item: HistoricalItem, why: string): string {
  return `<button type="button" class="related-item" data-item="${escapeHtml(item.id)}">
    <span class="related-thumb">${artHtml(item, { alt: false, small: true })}</span>
    <span class="related-text">
      <span class="related-title">${escapeHtml(item.title)}</span>
      <span class="related-why">${escapeHtml(why)}</span>
    </span>
    ${icon('chevronRight', 20)}
  </button>`;
}
