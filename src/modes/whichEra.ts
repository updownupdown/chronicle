import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { formatAnchorDate, formatYearShort, randomShuffle, secondsSince } from '../lib/time';
import { outcomeFromTiming } from '../lib/progress';
import type { ModeContext, ModeHandle } from '../components/shell';
import { record, verdictHtml } from './common';
import { ERAS_ONLY, finishGame, gameFrame, learnMore, PLAYABLE, qCardHtml, type SummaryRow } from './kit';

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

/**
 * The three eras as bars on one shared axis. While asking, each row is a button to pick;
 * once answered, a line marks the card's year and the right era is marked.
 */
function eraPickHtml(q: Q, answered: { picked: string } | null): string {
  const lo = Math.min(q.item.year, ...q.options.map((o) => o.spanStart!));
  const hi = Math.max(q.item.year, ...q.options.map((o) => o.spanEnd!));
  const pad = (hi - lo) * 0.06 || 10;
  const a = lo - pad;
  const span = hi + pad - a;
  const pct = (y: number) => (((y - a) / span) * 100).toFixed(2);
  const ticks = [lo, Math.round((lo + hi) / 2), hi];
  return `<div class="era-axis era-pick" role="radiogroup" aria-label="Which age">
    ${q.options
      .map((o) => {
        const state = answered ? (o.id === q.right.id ? ' is-right' : o.id === answered.picked ? ' is-wrong' : ' is-dim') : '';
        return `<button type="button" class="era-row era-opt${state}" role="radio" aria-checked="${answered?.picked === o.id}" data-value="${o.id}"${answered ? ' disabled' : ''}>
          <span class="era-row-label"><span class="era-row-name">${escapeHtml(o.title)}</span><span class="era-row-dates">${escapeHtml(formatYearShort(o.spanStart!))} to ${escapeHtml(formatYearShort(o.spanEnd!))}</span></span>
          <span class="era-track"><span class="era-bar" style="left:${pct(o.spanStart!)}%;width:${Math.max(1.5, ((o.spanEnd! - o.spanStart!) / span) * 100).toFixed(2)}%"></span></span>
        </button>`;
      })
      .join('')}
    <div class="era-ticks" aria-hidden="true">${ticks.map((t) => `<span style="left:${pct(t)}%">${escapeHtml(formatYearShort(t))}</span>`).join('')}</div>
    ${answered ? `<span class="era-marker fade-in" style="left:${pct(q.item.year)}%" aria-hidden="true"><span>${escapeHtml(formatYearShort(q.item.year))}</span></span>` : ''}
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

  let picked: string | null = null;

  const ask = () => {
    const q = deck[i];
    picked = null;
    startedAt = performance.now();
    frame.head.setProgress(`Card ${i + 1} of ${deck.length}`, i / deck.length, rows.filter((r) => r.ok).length);
    frame.body.innerHTML = `
      <div class="ask-area">
        ${qCardHtml(q.item)}
        <div class="verdict-slot"></div>
        <div class="thumb-zone">
          <p class="game-q">Which age does it belong to?</p>
          <div class="era-slot">${eraPickHtml(q, null)}</div>
        </div>
      </div>
      <div class="learn-slot"></div>`;
    frame.body.querySelector('.era-slot')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('.era-opt') as HTMLButtonElement | null;
      if (!b || b.disabled) return;
      picked = b.dataset.value!;
      frame.body.querySelectorAll('.era-opt').forEach((o) => o.setAttribute('aria-checked', String(o === b)));
      const era = q.options.find((o) => o.id === picked)!;
      ctx.actions.setLabel(0, `Lock in ${era.title.replace(/\s*\([^)]*\)/g, '')}`);
      ctx.actions.setEnabled(0, true);
    });
    ctx.actions.set([{ label: 'Pick an age', icon: 'check', primary: true, disabled: true, onClick: () => picked && answer(picked) }]);
  };

  const answer = (choice: string) => {
    const q = deck[i];
    const ok = choice === q.right.id;
    record(q.item, outcomeFromTiming(ok, secondsSince(startedAt)), ok, ctx.onProgress);
    rows.push({ item: q.item, ok, note: `${formatAnchorDate(q.item)}, in the ${q.right.title}` });
    (frame.body.querySelector('.q-card') as HTMLElement).dataset.learn = q.item.id;
    frame.body.querySelector('.era-slot')!.innerHTML = eraPickHtml(q, { picked: choice });
    frame.body.querySelector('.verdict-slot')!.innerHTML = verdictHtml(ok ? 'right' : 'wrong', ok ? 'Right' : `It was the ${q.right.title}`, formatAnchorDate(q.item));
    // Learn more about the card, the age it belongs to, and the other two choices.
    frame.body.querySelector('.learn-slot')!.append(learnMore([q.item, q.right, ...q.options.filter((o) => o.id !== q.right.id)]));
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
