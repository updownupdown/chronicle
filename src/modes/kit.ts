import type { HistoricalItem } from '../types';
import { CATALOG, ITEM_BY_ID } from '../data/catalog';
import { el, escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { relatedHtml } from '../components/card';
import { categoryTag, icon } from '../components/icons';
import { openLearnSheet } from '../components/learn';
import type { ModeContext } from '../components/shell';
import { getGameStat, noteGame } from '../lib/gameStats';
import type { PlayableCategory } from '../lib/deck';
import { dropRound } from '../lib/rounds';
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
  /** The card type played, so each type keeps its own best. Leave out for games without types. */
  cat?: PlayableCategory;
  score: number;
  /** Out of how many. Leave out for an open score like a streak. */
  max?: number;
  caption: string;
  rows: SummaryRow[];
  onAgain: () => void;
}

/** The button under every answer: on to the next question, or to the score after the last one. */
export function nextButton(ctx: ModeContext, o: { last: boolean; label: string; onNext: () => void; onFinish: () => void }) {
  ctx.actions.set([
    {
      label: o.last ? 'See how you did' : o.label,
      icon: 'arrowRight',
      dark: true,
      onClick: () => {
        if (o.last) {
          o.onFinish();
          return;
        }
        o.onNext();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
    },
  ]);
}

/** "1 point", "4 points". */
export const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** The end of a game: the score, a note when it's a new best, and each card to read about. */
export function finishGame(ctx: ModeContext, frame: GameFrame, o: FinishOptions) {
  const before = getGameStat(o.gameId, o.cat).best;
  const beat = noteGame(o.gameId, o.score, o.cat) && before > 0;
  dropRound(o.gameId);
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
        el('p', { class: `best-line${beat ? ' is-new' : ''}`, html: beat ? `${icon('star', 16)}<span>New best</span>` : `<span>Your best: ${escapeHtml(best.toLocaleString())}</span>` })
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
      ${opts.dated ? `<span class="q-note">${escapeHtml(opts.dated)}</span>` : ''}</span>
  </div>`;
}

/**
 * Dig deeper, under every answer: one row per card in play (three at most), each a
 * picture, the name and one surprising line. A row opens the card's full story.
 * It is the same band in every game, so the way to learn more never moves.
 */
export function learnMore(items: HistoricalItem[], opts: { label?: string } = {}): HTMLElement {
  const list = items.filter((it, i) => items.indexOf(it) === i).slice(0, 3);
  const wrap = el('section', { class: 'dig fade-in', 'aria-label': opts.label ?? 'Dig deeper' });
  wrap.append(el('h2', { class: 'dig-head', text: opts.label ?? 'Dig deeper' }));
  for (const it of list) {
    const b = el('button', {
      type: 'button',
      class: 'dig-row',
      'aria-label': `Read about ${it.title}`,
      html: `<span class="dig-art">${artHtml(it, { alt: false, small: true })}</span><span class="dig-text"><span class="dig-name">${escapeHtml(it.title)}</span><span class="dig-line">${escapeHtml(it.hook)}</span></span>${icon('chevronRight', 18)}`,
    });
    b.addEventListener('click', () => openLearnSheet(it));
    wrap.append(b);
  }
  return wrap;
}
