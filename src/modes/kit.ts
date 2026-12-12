import type { HistoricalItem } from '../types';
import { CATALOG, ITEM_BY_ID } from '../data/catalog';
import { el, escapeHtml } from '../lib/dom';
import { relatedHtml } from '../components/card';
import { icon } from '../components/icons';
import { openLearnSheet } from '../components/learn';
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
