import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { formatAnchorDate, formatDuration, yearsBetween } from '../lib/time';
import type { ModeContext, ModeHandle } from '../components/shell';
import { showVerdict, verdictHtml, lastCategory, poolFor } from './common';
import { finishGame, gameFrame, learnMore, pick, type SummaryRow } from './kit';

/** The cards this game deals from, set each time it opens from the category the player picked. */
let PLAYABLE: HistoricalItem[] = [];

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
}

function makeQ(): Q | null {
  const a = pick(PLAYABLE);
  const b = pick(PLAYABLE.filter((x) => x.id !== a.id && Math.abs(x.year - a.year) >= 15 && Math.abs(x.year - a.year) <= 2500));
  if (!b) return null;
  const [first, second] = a.year < b.year ? [a, b] : [b, a];
  return { a: first, b: second, gap: yearsBetween(a.year, b.year) };
}

// The slider runs on a log scale, so 20 years and 2,000 years both get room.
const MIN_GAP = 5;
const MAX_GAP = 3000;
const STEPS = 1000;
const toGap = (v: number) => roundGap(Math.exp(Math.log(MIN_GAP) + (v / STEPS) * (Math.log(MAX_GAP) - Math.log(MIN_GAP))));
const toPos = (g: number) => Math.round(((Math.log(Math.max(MIN_GAP, Math.min(MAX_GAP, g))) - Math.log(MIN_GAP)) / (Math.log(MAX_GAP) - Math.log(MIN_GAP))) * STEPS);
const pctOf = (g: number) => (toPos(g) / STEPS) * 100;

/** Right within a quarter of the gap (or one step for short gaps); close within a half. */
function judge(guess: number, gap: number): 'right' | 'near' | 'wrong' {
  const ratio = Math.max(guess, gap) / Math.max(1, Math.min(guess, gap));
  if (ratio <= 1.25 || Math.abs(guess - gap) <= unitFor(gap)) return 'right';
  if (ratio <= 1.6) return 'near';
  return 'wrong';
}

export function mountYearsApart(ctx: ModeContext): ModeHandle {
  PLAYABLE = poolFor(lastCategory('apart'));
  const frame = gameFrame(ctx, 'Years apart');
  let deck: Q[] = [];
  let i = 0;
  let rows: SummaryRow[] = [];

  const newGame = () => {
    deck = [];
    const seen = new Set<string>();
    let guard = 0;
    while (deck.length < ROUNDS && guard++ < 200) {
      const q = makeQ();
      if (q && !seen.has(q.a.id) && !seen.has(q.b.id)) {
        deck.push(q);
        seen.add(q.a.id);
        seen.add(q.b.id);
      }
    }
    i = 0;
    rows = [];
    ask();
  };

  // Only allow opening the Learn sheet after answering so dates never leak early.
  const pair = (q: Q, dated: boolean) =>
    [q.a, q.b]
      .map(
        (it) => `<div class="apart-card${dated ? ' is-open' : ''}"${dated ? ` data-learn="${it.id}"` : ''}><span class="apart-art">${artHtml(it, { alt: false })}</span>
          <span class="apart-name">${escapeHtml(it.title)}</span>${dated ? `<span class="apart-date fade-in">${escapeHtml(formatAnchorDate(it))}</span>` : '<span class="apart-date is-placeholder" aria-hidden="true">&nbsp;</span>'}</div>`
      )
      .join('<span class="apart-gap" aria-hidden="true"></span>');

  let guess = 100;

  const setGuess = (g: number) => {
    guess = Math.max(MIN_GAP, Math.min(MAX_GAP, g));
    const range = frame.body.querySelector('.apart-range') as HTMLInputElement | null;
    if (range) {
      range.value = String(toPos(guess));
      range.style.setProperty('--fill', `${pctOf(guess)}%`);
      range.setAttribute('aria-valuetext', `${guess.toLocaleString()} years`);
    }
    const out = frame.body.querySelector('.apart-num');
    if (out) out.textContent = guess.toLocaleString();
    ctx.actions.setLabel(1, `Lock in ${guess.toLocaleString()} years`);
  };

  const nudge = (dir: -1 | 1) => {
    const u = unitFor(guess);
    setGuess(dir > 0 ? roundGap(guess + u) : Math.max(MIN_GAP, roundGap(guess - u)));
  };

  const ask = () => {
    const q = deck[i];
    frame.head.setProgress(`Pair ${i + 1} of ${deck.length}`, i / deck.length, rows.filter((r) => r.ok).length);
    frame.body.innerHTML = `
      <div class="ask-area">
        <div class="apart-pair fade-in">${pair(q, false)}</div>
        <div class="thumb-zone">
          <p class="game-q">How many years apart are they?</p>
          <div class="apart-readout" aria-hidden="true"><span class="apart-num"></span><span class="apart-unit">years</span></div>
          <div class="apart-slider">
            <input type="range" class="apart-range" min="0" max="${STEPS}" step="1" aria-label="Years apart" />
            <div class="apart-ticks" aria-hidden="true">${[10, 50, 250, 1500].map((t) => `<span style="left:${pctOf(t)}%">${t.toLocaleString()}</span>`).join('')}</div>
          </div>
        </div>
      </div>
      <div class="learn-slot"></div>`;
    const range = frame.body.querySelector('.apart-range') as HTMLInputElement;
    range.addEventListener('input', () => setGuess(toGap(Number(range.value))));
    ctx.actions.set([
      { label: 'Fewer years', icon: 'minus', compact: true, repeat: true, onClick: () => nudge(-1) },
      { label: 'Lock in', icon: 'check', primary: true, onClick: () => answer(guess) },
      { label: 'More years', icon: 'plus', compact: true, repeat: true, onClick: () => nudge(1) },
    ]);
    setGuess(100);
  };

  const answer = (picked: number) => {
    const q = deck[i];
    const state = judge(picked, q.gap);
    const ok = state === 'right';
    rows.push({ item: q.b, ok, note: `${formatDuration(q.gap)} after ${q.a.title}` });
    frame.body.querySelector('.apart-pair')!.innerHTML = pair(q, true);
    const range = frame.body.querySelector('.apart-range') as HTMLInputElement;
    range.disabled = true;
    const slider = frame.body.querySelector('.apart-slider')!;
    slider.classList.add('is-answered', `is-${state}`);
    slider.insertAdjacentHTML('beforeend', `<span class="apart-truth fade-in" style="left:${pctOf(q.gap)}%"><span>${q.gap.toLocaleString()}</span></span>`);
    // The verdict takes the question's place; your number stays in the readout, the slider shows both marks.
    showVerdict(
      frame.body,
      verdictHtml(state, `${ok ? 'Right, ' : state === 'near' ? 'Close, ' : 'Not quite, '}${formatDuration(q.gap)} apart`, '')
    );
    frame.body.querySelector('.apart-unit')!.textContent = 'years, your guess';
    frame.body.querySelector('.learn-slot')!.append(learnMore([q.a, q.b]));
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
