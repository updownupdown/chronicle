import type { HistoricalItem } from '../types';
import { CATALOG, ITEM_BY_ID } from '../data/catalog';
import { el, escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { dateNote } from '../lib/time';
import { relatedHtml } from '../components/card';
import { categoryTag, icon } from '../components/icons';
import { createLearn, openLearnSheet } from '../components/learn';
import type { ModeContext } from '../components/shell';
import { getGameStat, noteGame } from '../lib/gameStats';
import { modeHead, scrollToTop, type ModeHead } from './common';

/** Cards that can be played: everything but the eras, which are the backdrop. */
export const PLAYABLE: HistoricalItem[] = CATALOG.filter((i) => i.category !== 'Era');
export const ERAS_ONLY: HistoricalItem[] = CATALOG.filter((i) => i.category === 'Era' && i.spanStart !== undefined && i.spanEnd !== undefined);
export const PEOPLE_WITH_SPAN: HistoricalItem[] = CATALOG.filter((i) => i.category === 'Person' && i.spanStart !== undefined);

export function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function century(year: number): number {
  return year > 0 ? Math.ceil(year / 100) : -Math.ceil(-year / 100);
}

export function centuryLabel(c: number): string {
  const n = Math.abs(c);
  const suf = n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
  return `${n}${suf} century${c < 0 ? ' BC' : ''}`;
}

/** The bones every new game shares: a progress row and a body that the game fills. */
export interface GameFrame {
  root: HTMLElement;
  head: ModeHead;
  body: HTMLElement;
}

export function gameFrame(ctx: ModeContext, name: string): GameFrame {
  const root = el('div', { class: 'stack game' });
  const head = modeHead(name);
  const body = el('div', { class: 'game-body' });
  root.append(head.node, body);
  ctx.stage.append(root);
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-learn]') as HTMLElement | null;
    const item = b ? ITEM_BY_ID[b.dataset.learn ?? ''] : null;
    if (item) openLearnSheet(item);
  });
  return { root, head, body };
}

export interface SummaryRow {
  item: HistoricalItem;
  ok: boolean;
  note: string;
}

export interface FinishOptions {
  gameId: string;
  score: number;
  /** Out of how many. Leave out for an open score like a streak. */
  max?: number;
  caption: string;
  rows: SummaryRow[];
  onAgain: () => void;
}

/** The end of a game: the score, a note when it's a new best, and each card to read about. */
export function finishGame(ctx: ModeContext, frame: GameFrame, o: FinishOptions) {
  const before = getGameStat(o.gameId).best;
  const beat = noteGame(o.gameId, o.score) && before > 0;
  frame.head.hide();
  const scoreText = o.max !== undefined ? `${o.score.toLocaleString()} of ${o.max.toLocaleString()}` : o.score.toLocaleString();
  const list = el('div', { class: 'summary-list' });
  list.innerHTML = o.rows
    .map((r) => `<div class="summary-row"><span class="dot ${r.ok ? 'is-right' : 'is-wrong'}" aria-label="${r.ok ? 'Right' : 'Wrong'}"></span>${relatedHtml(r.item, r.note)}</div>`)
    .join('');
  list.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-item]') as HTMLElement | null;
    const item = b ? ITEM_BY_ID[b.dataset.item ?? ''] : null;
    if (item) openLearnSheet(item);
  });
  const best = Math.max(before, o.score);
  frame.body.innerHTML = '';
  frame.body.append(
    el(
      'div',
      { class: 'start fade-in' },
      el(
        'div',
        { class: 'summary-head' },
        el('div', { class: 'summary-score', text: scoreText }),
        el('p', { class: 'muted', text: o.caption }),
        el('p', { class: `best-line${beat ? ' is-new' : ''}`, html: beat ? `${icon('star', 16)}<span>New best</span>` : `<span>Best ${escapeHtml(String(best))}</span>` })
      ),
      list
    )
  );
  window.scrollTo({ top: 0, behavior: 'smooth' });
  ctx.actions.set([{ label: 'Play again', icon: 'refresh', primary: true, onClick: () => void scrollToTop().then(o.onAgain) }]);
}

/** Spread picks over time: no two within `gap` years of each other. */
export function spreadPick(shuffled: readonly HistoricalItem[], n: number, gap: number): HistoricalItem[] {
  const out: HistoricalItem[] = [];
  for (const it of shuffled) {
    if (out.every((o) => Math.abs(o.year - it.year) >= gap)) out.push(it);
    if (out.length === n) break;
  }
  return out;
}

/** The kind of answer button these games share: a big tappable choice. */
export function choiceButton(html: string, value: string, extra = ''): HTMLButtonElement {
  return el('button', { type: 'button', class: `choice ${extra}`, 'data-value': value, html });
}

export function markChoices(wrap: HTMLElement, right: string, picked: string | null) {
  wrap.querySelectorAll<HTMLButtonElement>('.choice').forEach((b) => {
    b.disabled = true;
    const v = b.dataset.value;
    if (v === right) b.classList.add('is-right');
    else if (v === picked) b.classList.add('is-wrong');
    else b.classList.add('is-dim');
  });
}

export { escapeHtml };

/**
 * While a question is open, the game fills the screen and its controls sit at the
 * bottom, just above the action bar, where a thumb can reach them.
 */
export function asking(frame: GameFrame, on: boolean) {
  frame.root.classList.toggle('is-asking', on);
}

/** A card at the top of a question: picture, kind, what its date stands for, and name. */
export function qCardHtml(item: HistoricalItem, opts: { learn?: boolean; dated?: string } = {}): string {
  return `<div class="q-card fade-in"${opts.learn ? ` data-learn="${item.id}"` : ''}>
    <span class="q-art">${artHtml(item, { alt: false })}</span>
    <span class="q-text">${categoryTag(item.category)}<span class="q-name">${escapeHtml(item.title)}</span>
      <span class="q-note">${escapeHtml(opts.dated ?? dateNote(item))}</span></span>
  </div>`;
}

function shortName(item: HistoricalItem): string {
  return item.title.replace(/\s*\([^)]*\)/g, '').trim();
}

/**
 * Learn more, under every answer: the full story of the card in play. When several
 * cards were in play, a row of their pictures switches between them.
 */
export function learnMore(items: HistoricalItem[], opts: { label?: string } = {}): HTMLElement {
  const list = items.filter((it, i) => items.indexOf(it) === i);
  const wrap = el('section', { class: 'learn-more fade-in' });
  const slot = el('div', { class: 'learn-more-slot' });
  const show = (it: HistoricalItem, btn?: HTMLElement) => {
    wrap.querySelectorAll('.learn-pick-btn').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    slot.innerHTML = '';
    slot.append(createLearn(it, { inline: true }));
  };
  if (list.length > 1) {
    wrap.append(el('h2', { class: 'eyebrow learn-switch-label', text: opts.label ?? 'Learn more about' }));
    const row = el('div', { class: 'learn-pick', role: 'group', 'aria-label': opts.label ?? 'Learn more about' });
    for (const it of list) {
      const b = el('button', {
        type: 'button',
        class: 'learn-pick-btn',
        'aria-pressed': 'false',
        html: `<span class="learn-pick-art">${artHtml(it, { alt: false })}</span><span class="learn-pick-name">${escapeHtml(shortName(it))}</span>`,
      });
      b.addEventListener('click', () => show(it, b));
      row.append(b);
    }
    wrap.append(row);
    wrap.append(slot);
    show(list[0], row.firstElementChild as HTMLElement);
  } else if (list.length === 1) {
    wrap.append(slot);
    show(list[0]);
  }
  return wrap;
}
