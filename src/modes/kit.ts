import type { HistoricalItem } from '../types';
import { CATALOG, ITEM_BY_ID } from '../data/catalog';
import { el, escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { categoryTag, icon } from '../components/icons';
import { openLearnSheet } from '../components/learn';
import type { ModeContext } from '../components/shell';
import { getGameStat, noteGame } from '../lib/gameStats';
import type { PlayableCategory } from '../lib/deck';
import { dropRound } from '../lib/rounds';
import { halves } from '../lib/score';
import { aroundThen, whyOff } from '../lib/around';
import { buzz } from '../lib/feedback';
import { noteAnswer } from '../lib/memory';
import { formatAnchorDate, formatYear } from '../lib/time';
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
  /** Half right. Shown amber, and offered again with the misses. */
  near?: boolean;
  note: string;
}

export interface FinishOptions {
  gameId: string;
  /** The card type played, so each type keeps its own best. Leave out for games without types. */
  cat?: PlayableCategory;
  score: number;
  /** Out of how many. Leave out for an open score like a streak. */
  max?: number;
  /** Shown in place of "7 of 10" when the score needs other words. */
  scoreText?: string;
  caption: string;
  rows: SummaryRow[];
  onAgain: () => void;
  /** Deal just these cards again in this game. Without it, they come as mixed questions instead. */
  onReplay?: (items: HistoricalItem[]) => void;
  /** A map, chart or timeline between the score and the cards. */
  extra?: Node;
  /** One more thing to do, as a quiet button under the score. */
  secondary?: { label: string; onClick: () => void };
  /** What the button for another game says. */
  againLabel?: string;
  /** False for a replay of missed cards, which should not count as a game or a best. */
  counts?: boolean;
}

/**
 * Note one answered card: a miss goes on the list to come back in a day or so, the game's
 * difficulty follows, and the phone gives a short buzz. Call it once for each card answered.
 */
export function answered(gameId: string, item: HistoricalItem, ok: boolean, near = false): void {
  const result = ok ? 'right' : near ? 'near' : 'wrong';
  buzz(result);
  if (item.category !== 'Era') noteAnswer(gameId, item.id, result);
}

/** The same for a question about several cards at once: one buzz, and every card noted. */
export function answeredAll(gameId: string, cards: { item: HistoricalItem; ok: boolean; near?: boolean }[]): void {
  buzz(cards.every((c) => c.ok) ? 'right' : cards.some((c) => c.ok || c.near) ? 'near' : 'wrong');
  for (const c of cards) if (c.item.category !== 'Era') noteAnswer(gameId, c.item.id, c.ok ? 'right' : c.near ? 'near' : 'wrong');
}

/**
 * The fact under the verdict: why the card matters, then one line that ties its date to
 * something known. After a wrong year, that line is the landmark that would have ruled it out.
 */
export function factFor(item: HistoricalItem, opts: { guess?: number } = {}): HTMLElement {
  const why = item.whyItMattered;
  const tie = (opts.guess !== undefined ? whyOff(item, opts.guess) : null) ?? aroundThen(item);
  return el('aside', {
    class: 'fact-card fade-in',
    'aria-label': `About ${item.title}`,
    html: `<strong class="fact-head">${why ? 'Why it matters' : 'Did you know?'}</strong><p class="fact-why">${escapeHtml(why || item.hook)}</p>${tie ? `<p class="fact-tie">${escapeHtml(tie)}</p>` : ''}`,
  });
}

/** Put the fact inside the card in play, under its date. In games without one, the verdict and the fact share a panel. */
export function showFact(scope: ParentNode, item: HistoricalItem, opts: { guess?: number } = {}): void {
  scope.querySelector('.fact-card')?.remove();
  const card = scope.querySelector('.poster.is-open');
  if (card) {
    card.append(factFor(item, opts));
    return;
  }
  const at = scope.querySelector('.verdict-in-place') ?? scope.querySelector('.verdict-slot');
  at?.classList.add('answer-panel');
  at?.append(factFor(item, opts));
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

const scoreNumber = halves;

/** The one card to take away: the first miss, or else the least known card that was right. */
function keeper(rows: SummaryRow[]): SummaryRow | null {
  const told = rows.filter((r) => r.item.whyItMattered);
  return told.find((r) => !r.ok) ?? [...told].sort((a, b) => b.item.tier - a.item.tier)[0] ?? null;
}

/** What the row says under the name: the game's own note, unless it only repeats the date on the right. */
function rowNote(r: SummaryRow): string {
  const date = formatAnchorDate(r.item);
  if (r.note === date) return '';
  return r.note.startsWith(`${date}, `) || r.note.startsWith(`${date}. `) ? r.note.slice(date.length + 2) : r.note;
}

/** Every card of the round in one panel, oldest at the top, each with its date and a right or wrong mark. */
function summaryPanel(rows: SummaryRow[]): string {
  const sorted = [...rows].sort((a, b) => a.item.year - b.item.year);
  const html = sorted
    .map((r) => {
      const state = r.ok ? 'right' : r.near ? 'near' : 'wrong';
      const label = r.ok ? 'Right' : r.near ? 'Close' : 'Missed';
      const note = rowNote(r);
      const born = r.item.category === 'Person' ? 'b. ' : '';
      const circa = /^c\./.test(r.item.yearLabel ?? '') ? 'c. ' : '';
      return `<button type="button" class="round-row is-${state}" data-item="${escapeHtml(r.item.id)}">
        <span class="round-art">${artHtml(r.item, { alt: false, small: true })}</span>
        <span class="round-text"><span class="round-name">${escapeHtml(r.item.title)}</span>${note ? `<span class="round-note">${escapeHtml(note)}</span>` : ''}</span>
        <span class="round-date">${born || circa}${escapeHtml(formatYear(r.item.year))}</span>
        <span class="round-mark" role="img" aria-label="${label}">${icon(state === 'right' ? 'check' : state === 'near' ? 'minus' : 'cross', 13)}</span>
      </button>`;
    })
    .join('');
  const ends = sorted.length > 1;
  return `${ends ? `<p class="time-end">${icon('arrowUp', 14)}<span>Older</span></p>` : ''}
    <div class="round-panel">${html}</div>
    ${ends ? `<p class="time-end">${icon('arrowDown', 14)}<span>Newer</span></p>` : ''}`;
}

/**
 * The end of a game: the score with your best beside it, the one card worth remembering, then
 * every card in one panel, oldest at the top. Every card opens its story.
 */
export function finishGame(ctx: ModeContext, frame: GameFrame, o: FinishOptions) {
  const before = getGameStat(o.gameId, o.cat).best;
  const counts = o.counts !== false;
  const beat = counts && noteGame(o.gameId, o.score, o.cat) && before > 0;
  dropRound(o.gameId);
  frame.head.hide();
  // A total in the thousands is long, so it goes beside the score: "2,310", then "of 5,000 points".
  const long = !o.scoreText && o.max !== undefined && o.max >= 1000;
  const scoreText = o.scoreText ?? (o.max !== undefined && !long ? `${scoreNumber(o.score)} of ${scoreNumber(o.max)}` : scoreNumber(o.score));
  const best = Math.max(before, o.score);

  const top = keeper(o.rows);
  const missed = o.rows.filter((r) => !r.ok);
  const again = [...new Set(missed.map((r) => r.item))].filter((i) => i.category !== 'Era');

  const list = el('div', { class: 'summary-list' });
  list.innerHTML =
    (top
      ? `<button type="button" class="keeper" data-item="${top.item.id}" aria-label="One to remember: ${escapeHtml(top.item.title)}. Read about it.">
          <span class="keeper-art">${artHtml(top.item, { alt: false })}</span>
          <span class="keeper-text"><span class="keeper-label">One to remember</span><span class="keeper-name">${escapeHtml(top.item.title)}</span>
          <span class="keeper-date">${escapeHtml(formatAnchorDate(top.item))}</span><span class="keeper-why">${escapeHtml(top.item.whyItMattered)}</span></span>
        </button>`
      : '') +
    (o.rows.length ? summaryPanel(o.rows) : '');
  list.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-item]') as HTMLElement | null;
    const item = b ? ITEM_BY_ID[b.dataset.item ?? ''] : null;
    if (item) openLearnSheet(item);
  });

  const aside = el('div', { class: 'summary-aside' }, el('p', { class: 'summary-caption', text: long ? `of ${scoreNumber(o.max!)} ${o.caption}` : o.caption }));
  const head = el('div', { class: 'summary-head' }, el('div', { class: 'summary-score', text: scoreText }), aside);
  if (counts) {
    aside.append(
      el('p', { class: `best-line${beat ? ' is-new' : ''}`, html: beat ? `${icon('star', 16)}<span>New best</span>` : `<span>Your best: ${escapeHtml(scoreNumber(best))}</span>` })
    );
  }
  if (o.secondary) {
    const b = el('button', { type: 'button', class: 'btn btn-quiet btn-small', text: o.secondary.label });
    b.addEventListener('click', o.secondary.onClick);
    list.append(el('div', { class: 'summary-more' }, b));
  }
  frame.body.innerHTML = '';
  frame.body.append(el('div', { class: 'start fade-in' }, head, o.extra ?? null, list));
  window.scrollTo({ top: 0, behavior: 'smooth' });

  const newGame = () => void scrollToTop().then(o.onAgain);
  if (!again.length) {
    ctx.actions.set([{ label: o.againLabel ?? 'Play again', icon: o.againLabel ? undefined : 'refresh', primary: true, onClick: newGame }]);
    return;
  }
  const replay = () =>
    void scrollToTop().then(async () => {
      if (o.onReplay) {
        o.onReplay(again);
        return;
      }
      const { practise } = await import('./practice');
      practise(ctx, frame, { items: again, gameId: o.gameId, onDone: o.onAgain });
    });
  ctx.actions.set([
    { label: o.againLabel ?? 'New game', onClick: newGame },
    { label: again.length === 1 ? 'Try that one again' : `Try those ${again.length} again`, primary: true, onClick: replay },
  ]);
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
