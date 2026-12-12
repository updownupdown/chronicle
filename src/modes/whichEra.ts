import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { formatAnchorDate, formatYearShort, randomShuffle, secondsSince } from '../lib/time';
import { outcomeFromTiming } from '../lib/progress';
import { categoryTag } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';
import { record, verdictHtml } from './common';
import { choiceButton, ERAS_ONLY, finishGame, gameFrame, markChoices, PLAYABLE, type SummaryRow } from './kit';

const ROUNDS = 8;

interface Q {
  item: HistoricalItem;
  right: HistoricalItem;
  options: HistoricalItem[];
}

const inside = (e: HistoricalItem, y: number) => e.spanStart! <= y && y <= e.spanEnd!;

function buildRound(): Q[] {
  const out: Q[] = [];
  const used = new Set<string>();
  for (const item of randomShuffle(PLAYABLE)) {
    if (out.length === ROUNDS) break;
    const containing = ERAS_ONLY.filter((e) => inside(e, item.year));
    if (!containing.length) continue;
    const sameRegion = containing.filter((e) => e.region === item.region);
    const right = (sameRegion.length ? sameRegion : containing)[Math.floor(Math.random() * (sameRegion.length || containing.length))];
    if (used.has(right.id) && Math.random() < 0.6) continue;
    // Wrong answers: eras that don't hold the year, mostly ones not too far away so it isn't a giveaway.
    const others = ERAS_ONLY.filter((e) => !inside(e, item.year) && e.id !== right.id);
    const near = randomShuffle(others.filter((e) => Math.min(Math.abs(e.spanStart! - item.year), Math.abs(e.spanEnd! - item.year)) < 900));
    const wrong = [...near, ...randomShuffle(others)].filter((e, i, a) => a.indexOf(e) === i).slice(0, 2);
    if (wrong.length < 2) continue;
    used.add(right.id);
    out.push({ item, right, options: randomShuffle([right, ...wrong]) });
  }
  return out;
}

/** The three eras as bars on one axis, with a line at the card's year. */
function axisHtml(q: Q): string {
  const lo = Math.min(q.item.year, ...q.options.map((o) => o.spanStart!));
  const hi = Math.max(q.item.year, ...q.options.map((o) => o.spanEnd!));
  const pad = (hi - lo) * 0.06 || 10;
  const a = lo - pad;
  const span = hi + pad - a;
  const pct = (y: number) => (((y - a) / span) * 100).toFixed(2);
  return `<div class="era-axis fade-in" aria-hidden="true">
    ${q.options
      .map(
        (o) => `<div class="era-row"><span class="era-bar ${o.id === q.right.id ? 'is-right' : ''}" style="left:${pct(o.spanStart!)}%;width:${(((o.spanEnd! - o.spanStart!) / span) * 100).toFixed(2)}%"></span>
          <span class="era-row-label">${escapeHtml(o.title)} · ${escapeHtml(formatYearShort(o.spanStart!))} to ${escapeHtml(formatYearShort(o.spanEnd!))}</span></div>`
      )
      .join('')}
    <span class="era-marker" style="left:${pct(q.item.year)}%"><span>${escapeHtml(formatYearShort(q.item.year))}</span></span>
  </div>`;
}

export function mountWhichEra(ctx: ModeContext): ModeHandle {
  const frame = gameFrame(ctx, 'Which era');
  let deck: Q[] = [];
  let i = 0;
  let rows: SummaryRow[] = [];
  let startedAt = 0;

  const newGame = () => {
    deck = buildRound();
    i = 0;
    rows = [];
    ask();
  };

  const ask = () => {
    const q = deck[i];
    startedAt = performance.now();
    frame.head.setProgress(`Card ${i + 1} of ${deck.length}`, i / deck.length, rows.filter((r) => r.ok).length);
    frame.body.innerHTML = `
      <div class="q-card fade-in">
        <span class="q-art">${artHtml(q.item, { alt: false })}</span>
        <span class="q-text">${categoryTag(q.item.category)}<span class="q-name">${escapeHtml(q.item.title)}</span></span>
      </div>
      <p class="game-q">Which age does it belong to?</p>
      <div class="choices"></div>
      <div class="verdict-slot"></div>`;
    const wrap = frame.body.querySelector('.choices') as HTMLElement;
    for (const o of q.options) wrap.append(choiceButton(`<span class="choice-name">${escapeHtml(o.title)}</span>`, o.id));
    wrap.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('.choice') as HTMLButtonElement | null;
      if (b && !b.disabled) answer(b.dataset.value!);
    });
    ctx.actions.set(null);
  };

  const answer = (picked: string) => {
    const q = deck[i];
    const ok = picked === q.right.id;
    record(q.item, outcomeFromTiming(ok, secondsSince(startedAt)), ok, ctx.onProgress);
    rows.push({ item: q.item, ok, note: `${formatAnchorDate(q.item)}, in the ${q.right.title}` });
    (frame.body.querySelector('.q-card') as HTMLElement).dataset.learn = q.item.id;
    const wrap = frame.body.querySelector('.choices') as HTMLElement;
    markChoices(wrap, q.right.id, picked);
    wrap.insertAdjacentHTML('afterend', axisHtml(q));
    frame.body.querySelector('.verdict-slot')!.innerHTML = verdictHtml(ok ? 'right' : 'wrong', ok ? 'Right' : `It was the ${q.right.title}`, formatAnchorDate(q.item));
    frame.head.setProgress(`Card ${i + 1} of ${deck.length}`, (i + 1) / deck.length, rows.filter((r) => r.ok).length);
    const last = i === deck.length - 1;
    ctx.actions.set([
      {
        label: last ? 'See how you did' : 'Next card',
        icon: 'arrowRight',
        dark: true,
        onClick: () => {
          if (last) finishGame(ctx, frame, { gameId: 'era', score: rows.filter((r) => r.ok).length, max: deck.length, caption: 'placed in the right age', rows, onAgain: newGame });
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
