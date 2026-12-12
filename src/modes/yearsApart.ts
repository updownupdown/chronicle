import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { formatAnchorDate, randomShuffle, secondsSince } from '../lib/time';
import { outcomeFromTiming } from '../lib/progress';
import type { ModeContext, ModeHandle } from '../components/shell';
import { record, verdictHtml } from './common';
import { choiceButton, finishGame, gameFrame, markChoices, pick, PLAYABLE, type SummaryRow } from './kit';

const ROUNDS = 8;

function unitFor(g: number): number {
  if (g < 60) return 5;
  if (g < 300) return 10;
  if (g < 1000) return 50;
  return 100;
}
const roundGap = (g: number) => Math.max(unitFor(g), Math.round(g / unitFor(g)) * unitFor(g));

interface Q {
  a: HistoricalItem;
  b: HistoricalItem;
  gap: number;
  options: number[];
}

function makeQ(): Q | null {
  const a = pick(PLAYABLE);
  const b = pick(PLAYABLE.filter((x) => x.id !== a.id && Math.abs(x.year - a.year) >= 15 && Math.abs(x.year - a.year) <= 2500));
  if (!b) return null;
  const gap = roundGap(Math.abs(a.year - b.year));
  const set = new Set<number>([gap]);
  for (const f of randomShuffle([0.4, 0.6, 1.5, 1.8, 2.4, 3])) {
    const v = roundGap(gap * f);
    if (v > 0 && !set.has(v) && Math.abs(v - gap) >= unitFor(gap)) set.add(v);
    if (set.size === 4) break;
  }
  if (set.size < 4) return null;
  const [first, second] = a.year < b.year ? [a, b] : [b, a];
  return { a: first, b: second, gap, options: [...set].sort((x, y) => x - y) };
}

export function mountYearsApart(ctx: ModeContext): ModeHandle {
  const frame = gameFrame(ctx, 'Years apart');
  let deck: Q[] = [];
  let i = 0;
  let rows: SummaryRow[] = [];
  let startedAt = 0;

  const newGame = () => {
    deck = [];
    let guard = 0;
    while (deck.length < ROUNDS && guard++ < 200) {
      const q = makeQ();
      if (q && !deck.some((d) => d.a === q.a || d.b === q.b)) deck.push(q);
    }
    i = 0;
    rows = [];
    ask();
  };

  const pair = (q: Q, dated: boolean) =>
    [q.a, q.b]
      .map(
        (it) => `<div class="apart-card" data-learn="${it.id}"><span class="apart-art">${artHtml(it, { alt: false })}</span>
          <span class="apart-name">${escapeHtml(it.title)}</span>${dated ? `<span class="apart-date fade-in">${escapeHtml(formatAnchorDate(it))}</span>` : ''}</div>`
      )
      .join('<span class="apart-gap" aria-hidden="true"></span>');

  const ask = () => {
    const q = deck[i];
    startedAt = performance.now();
    frame.head.setProgress(`Pair ${i + 1} of ${deck.length}`, i / deck.length, rows.filter((r) => r.ok).length);
    frame.body.innerHTML = `
      <div class="apart-pair fade-in">${pair(q, false)}</div>
      <p class="game-q">How many years apart are they?</p>
      <div class="choices is-grid"></div>
      <div class="verdict-slot"></div>`;
    const wrap = frame.body.querySelector('.choices') as HTMLElement;
    for (const o of q.options) wrap.append(choiceButton(`<span class="choice-num">${o.toLocaleString()}</span><span class="choice-unit">years</span>`, String(o)));
    wrap.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('.choice') as HTMLButtonElement | null;
      if (b && !b.disabled) answer(Number(b.dataset.value));
    });
    ctx.actions.set(null);
  };

  const answer = (picked: number) => {
    const q = deck[i];
    const ok = picked === q.gap;
    const exact = Math.abs(q.a.year - q.b.year);
    const secs = secondsSince(startedAt);
    record(q.b, outcomeFromTiming(ok, secs), ok, ctx.onProgress);
    rows.push({ item: q.b, ok, note: `${exact.toLocaleString()} years after ${q.a.title}` });
    markChoices(frame.body.querySelector('.choices') as HTMLElement, String(q.gap), String(picked));
    frame.body.querySelector('.apart-pair')!.innerHTML = pair(q, true);
    frame.body.querySelector('.verdict-slot')!.innerHTML = verdictHtml(ok ? 'right' : 'wrong', ok ? 'Right' : `About ${q.gap.toLocaleString()} years`, `Exactly ${exact.toLocaleString()} years`);
    frame.head.setProgress(`Pair ${i + 1} of ${deck.length}`, (i + 1) / deck.length, rows.filter((r) => r.ok).length);
    const last = i === deck.length - 1;
    ctx.actions.set([
      {
        label: last ? 'See how you did' : 'Next pair',
        icon: 'arrowRight',
        dark: true,
        onClick: () => {
          if (last) finishGame(ctx, frame, { gameId: 'apart', score: rows.filter((r) => r.ok).length, max: deck.length, caption: 'gaps guessed right', rows, onAgain: newGame });
          else {
            i++;
            ask();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        },
      },
    ]);
  };

  newGame();
  return {};
}
