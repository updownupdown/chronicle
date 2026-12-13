import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { formatAnchorDate, randomShuffle, secondsSince } from '../lib/time';
import { outcomeFromTiming } from '../lib/progress';
import type { ModeContext, ModeHandle } from '../components/shell';
import { record, verdictHtml } from './common';
import { century, centuryLabel, finishGame, gameFrame, learnMore, PLAYABLE, qCardHtml, type SummaryRow } from './kit';

const CARDS = 12;
const SPAN = 5;

/** The whole game is one shelf of five centuries in a row, with a dozen cards spread across them. */
interface Shelf {
  centuries: number[];
  cards: HistoricalItem[];
}

const nextC = (c: number) => (c === -1 ? 1 : c + 1);

/** "1400s" for the 15th century; BC and the first century keep their names. */
export function shelfLabel(c: number): string {
  if (c >= 2) return `${((c - 1) * 100).toString()}s`;
  return centuryLabel(c).replace(' century', ' c.');
}

function buildShelf(): Shelf {
  const byC = new Map<number, HistoricalItem[]>();
  for (const it of PLAYABLE) byC.set(century(it.year), [...(byC.get(century(it.year)) ?? []), it]);
  const windows: number[][] = [];
  for (const c0 of byC.keys()) {
    const cs = [c0];
    while (cs.length < SPAN) cs.push(nextC(cs[cs.length - 1]));
    if (cs.every((c) => (byC.get(c)?.length ?? 0) >= 2)) windows.push(cs);
  }
  const centuries = randomShuffle(windows)[0] ?? [16, 17, 18, 19, 20];
  // At least one card from each century, the rest at random.
  const groups = centuries.map((c) => randomShuffle(byC.get(c) ?? []));
  const firsts = groups.map((g) => g[0]).filter(Boolean);
  const rest = randomShuffle(groups.flatMap((g) => g.slice(1)));
  return { centuries, cards: randomShuffle([...firsts, ...rest.slice(0, CARDS - firsts.length)]) };
}

export function mountCenturySort(ctx: ModeContext): ModeHandle {
  const frame = gameFrame(ctx, 'Century sort');
  let shelf: Shelf = { centuries: [], cards: [] };
  let k = 0;
  let rows: SummaryRow[] = [];
  let startedAt = 0;
  let chosen: number | null = null;

  const newGame = () => {
    shelf = buildShelf();
    k = 0;
    rows = [];
    ask();
  };

  const shelfHtml = (answer: { right: number; picked: number } | null) =>
    `<div class="shelf" role="radiogroup" aria-label="Which century">${shelf.centuries
      .map((c) => {
        const inIt = shelf.cards.slice(0, answer ? k + 1 : k).filter((x) => century(x.year) === c);
        const state = answer ? (c === answer.right ? ' is-right' : c === answer.picked ? ' is-wrong' : '') : '';
        return `<button type="button" class="shelf-slot${state}" role="radio" aria-checked="${chosen === c}" data-c="${c}" aria-label="${escapeHtml(centuryLabel(c))}, ${inIt.length} so far"${answer ? ' disabled' : ''}>
          <span class="shelf-name">${escapeHtml(shelfLabel(c))}</span>
          <span class="shelf-items">${inIt.map((x) => `<span class="shelf-thumb" data-learn="${x.id}">${artHtml(x, { alt: false })}</span>`).join('')}</span>
        </button>`;
      })
      .join('')}</div>`;

  const ask = () => {
    const it = shelf.cards[k];
    chosen = null;
    startedAt = performance.now();
    frame.head.setProgress(`Card ${k + 1} of ${shelf.cards.length}`, k / shelf.cards.length, rows.filter((r) => r.ok).length);
    frame.body.innerHTML = `
      <div class="ask-area">
        ${qCardHtml(it)}
        <div class="verdict-slot"></div>
        <div class="thumb-zone">
          <p class="game-q">Which century does it belong in?</p>
          <div class="shelf-slot-wrap">${shelfHtml(null)}</div>
        </div>
      </div>
      <div class="learn-slot"></div>`;
    frame.body.querySelector('.shelf-slot-wrap')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('.shelf-slot') as HTMLButtonElement | null;
      if (!b || b.disabled) return;
      e.stopPropagation();
      chosen = Number(b.dataset.c);
      frame.body.querySelectorAll('.shelf-slot').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      ctx.actions.setLabel(0, `Put in the ${shelfLabel(chosen)}`);
      ctx.actions.setEnabled(0, true);
    });
    ctx.actions.set([{ label: 'Pick a century', icon: 'arrowDown', primary: true, disabled: true, onClick: () => chosen !== null && answer(chosen) }]);
  };

  const answer = (picked: number) => {
    const it = shelf.cards[k];
    const right = century(it.year);
    const ok = picked === right;
    record(it, outcomeFromTiming(ok, secondsSince(startedAt)), ok, ctx.onProgress);
    rows.push({ item: it, ok, note: `${formatAnchorDate(it)}, the ${centuryLabel(right)}` });
    (frame.body.querySelector('.q-card') as HTMLElement).dataset.learn = it.id;
    frame.body.querySelector('.shelf-slot-wrap')!.innerHTML = shelfHtml({ right, picked });
    frame.body.querySelector('.verdict-slot')!.innerHTML = verdictHtml(ok ? 'right' : 'wrong', ok ? 'Right' : `The ${shelfLabel(right)}`, `${formatAnchorDate(it)}, the ${centuryLabel(right)}`);
    frame.body.querySelector('.learn-slot')!.append(learnMore([it]));
    k++;
    frame.head.setProgress(`Card ${k} of ${shelf.cards.length}`, k / shelf.cards.length, rows.filter((r) => r.ok).length);
    const last = k === shelf.cards.length;
    ctx.actions.set([
      {
        label: last ? 'See how you did' : 'Next card',
        icon: 'arrowRight',
        dark: true,
        onClick: () => {
          if (last) {
            finishGame(ctx, frame, { gameId: 'sort', score: rows.filter((r) => r.ok).length, max: shelf.cards.length, caption: 'sorted into the right century', rows, onAgain: newGame });
            return;
          }
          ask();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
      },
    ]);
  };

  newGame();
  return {};
}
