import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { artHtml, preloadArt } from '../lib/art';
import { clearlyApart, dateRange } from '../lib/fair';
import { dealFrom } from '../lib/familiarity';
import { keepRound, keptRound } from '../lib/rounds';
import { ITEM_BY_ID } from '../data/catalog';
import { LANDMARKS } from '../data/landmarks';
import { formatAnchorDate, formatDuration, lowerFirst, NOW_YEAR, yearsBetween } from '../lib/time';
import { halves } from '../lib/score';
import type { ModeContext, ModeHandle } from '../components/shell';
import { showVerdict, verdictHtml, lastCategory, poolFor } from './common';
import { answeredAll, finishGame, gameFrame, learnMore, nextButton, showFact, type SummaryRow } from './kit';

/** The cards this game deals from, set each time it opens from the category the player picked. */
let PLAYABLE: HistoricalItem[] = [];

const ROUNDS = 8;
/** How many times a round you may see one of the two dates. */
const PEEKS = 2;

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

const doubt = (i: HistoricalItem) => dateRange(i)[1] - dateRange(i)[0];

/** Two cards 15 to 2,500 years apart, each dated closely enough for the gap to mean something. */
function makeQ(seen: Set<string>): Q | null {
  const a = dealFrom(PLAYABLE.filter((x) => !seen.has(x.id)), 1, 'apart')[0];
  if (!a) return null;
  const fits = PLAYABLE.filter((x) => {
    const gap = Math.abs(x.year - a.year);
    return x.id !== a.id && !seen.has(x.id) && gap >= 15 && gap <= 2500 && clearlyApart(a, x, 10) && doubt(a) + doubt(x) <= gap * 0.2;
  });
  const b = dealFrom(fits, 1, 'apart')[0];
  if (!b) return null;
  const [first, second] = a.year < b.year ? [a, b] : [b, a];
  return { a: first, b: second, gap: yearsBetween(a.year, b.year) };
}

const MARKS = LANDMARKS.map((l) => ({ name: l.name.split(',')[0], ago: yearsBetween(NOW_YEAR, ITEM_BY_ID[l.id]?.year ?? 0) }));

/** Something to measure a number of years against: lifetimes for short gaps, a landmark for long ones. */
function yardstick(g: number): string {
  if (g < 18) return 'Less than a childhood';
  if (g < 40) return 'About one generation';
  if (g < 65) return 'About two generations';
  if (g < 100) return 'About one long life';
  const mark = [...MARKS].sort((x, y) => Math.abs(Math.log(x.ago / g)) - Math.abs(Math.log(y.ago / g)))[0];
  if (Math.abs(mark.ago - g) <= g * 0.12) return `As long ago as ${mark.name}`;
  return `About ${Math.round(g / 80)} lifetimes, end to end`;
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
  const cat = lastCategory('apart');
  PLAYABLE = poolFor(cat);
  const frame = gameFrame(ctx, 'Years apart');
  let deck: Q[] = [];
  let i = 0;
  let rows: SummaryRow[] = [];
  let peeks = PEEKS;
  /** The card whose date is showing before the answer, by its id. */
  let peeked: string | null = null;

  const score = () => rows.reduce((n, r) => n + (r.ok ? 1 : r.near ? 0.5 : 0), 0);
  const setHead = (done: number) => {
    frame.head.setProgress(`Pair ${i + 1} of ${deck.length}`, done / deck.length, 0);
    frame.head.node.querySelector('.progress-right')!.textContent = `${halves(score())} right`;
  };
  const keep = (at: number) => keepRound('apart', cat, { deck, i: at, rows, peeks, peeked });

  const newGame = () => {
    deck = [];
    const seen = new Set<string>();
    let guard = 0;
    while (deck.length < ROUNDS && guard++ < 60) {
      const q = makeQ(seen);
      if (!q) continue;
      deck.push(q);
      seen.add(q.a.id);
      seen.add(q.b.id);
    }
    i = 0;
    rows = [];
    peeks = PEEKS;
    peeked = null;
    ask();
  };

  // Only allow opening the Learn sheet after answering so dates never leak early.
  const pair = (q: Q, dated: boolean) =>
    [q.a, q.b]
      .map(
        (it) => `<div class="apart-card${dated ? ' is-open' : ''}" data-card="${it.id}"${dated ? ` data-learn="${it.id}"` : ''}><span class="apart-art">${artHtml(it, { alt: false })}</span>
          <span class="apart-name">${escapeHtml(it.title)}</span>${dated || it.id === peeked ? `<span class="apart-date fade-in">${escapeHtml(formatAnchorDate(it))}</span>` : '<span class="apart-date is-placeholder" aria-hidden="true">&nbsp;</span>'}</div>`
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
    const stick = frame.body.querySelector('.apart-stick');
    if (stick) stick.textContent = yardstick(guess);
    ctx.actions.setLabel(1, `Lock in ${guess.toLocaleString()} years`);
  };

  const nudge = (dir: -1 | 1) => {
    const u = unitFor(guess);
    setGuess(dir > 0 ? roundGap(guess + u) : Math.max(MIN_GAP, roundGap(guess - u)));
  };

  const ask = () => {
    const q = deck[i];
    keep(i);
    setHead(i);
    if (deck[i + 1]) preloadArt([deck[i + 1].a, deck[i + 1].b]);
    frame.body.innerHTML = `
      <div class="ask-area">
        <div class="apart-pair fade-in">${pair(q, false)}</div>
        <div class="thumb-zone">
          <p class="game-q">How many years apart are they?</p>
          <div class="apart-readout" aria-hidden="true"><span class="apart-num"></span><span class="apart-unit">years</span></div>
          <p class="apart-stick" aria-live="polite"></p>
          <div class="apart-slider">
            <input type="range" class="apart-range" min="0" max="${STEPS}" step="1" aria-label="Years apart" />
            <div class="apart-ticks" aria-hidden="true">${[10, 50, 250, 1500].map((t) => `<span style="left:${pctOf(t)}%">${t.toLocaleString()}</span>`).join('')}</div>
          </div>
          <div class="peek-row"></div>
        </div>
      </div>
      <div class="learn-slot"></div>`;
    drawPeek();
    const range = frame.body.querySelector('.apart-range') as HTMLInputElement;
    range.addEventListener('input', () => setGuess(toGap(Number(range.value))));
    ctx.actions.set([
      { label: 'Fewer years', icon: 'minus', compact: true, repeat: true, onClick: () => nudge(-1) },
      { label: 'Lock in', icon: 'check', primary: true, onClick: () => answer(guess) },
      { label: 'More years', icon: 'plus', compact: true, repeat: true, onClick: () => nudge(1) },
    ]);
    setGuess(100);
  };

  /** One date for free, twice a round: enough to turn a blind guess into a sum. */
  const drawPeek = () => {
    const row = frame.body.querySelector('.peek-row')!;
    row.innerHTML = '';
    if (peeked || !peeks) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'text-btn';
    b.textContent = `Show one date (${peeks} left this round)`;
    b.addEventListener('click', () => {
      const q = deck[i];
      peeks--;
      peeked = Math.random() < 0.5 ? q.a.id : q.b.id;
      frame.body.querySelector('.apart-pair')!.innerHTML = pair(q, false);
      keep(i);
      drawPeek();
    });
    row.append(b);
  };

  const answer = (picked: number) => {
    const q = deck[i];
    const state = judge(picked, q.gap);
    const ok = state === 'right';
    const near = state === 'near';
    rows.push({ item: q.b, ok, near, note: `${formatDuration(q.gap)} after ${q.a.title}` });
    answeredAll('apart', [
      { item: q.a, ok, near },
      { item: q.b, ok, near },
    ]);
    frame.body.querySelector('.peek-row')!.innerHTML = '';
    frame.body.querySelector('.apart-pair')!.innerHTML = pair(q, true);
    const range = frame.body.querySelector('.apart-range') as HTMLInputElement;
    range.disabled = true;
    const slider = frame.body.querySelector('.apart-slider')!;
    slider.classList.add('is-answered', `is-${state}`);
    slider.insertAdjacentHTML('beforeend', `<span class="apart-truth fade-in" style="left:${pctOf(q.gap)}%"><span>${q.gap.toLocaleString()}</span></span>`);
    // The verdict takes the question's place; your number stays in the readout, the slider shows both marks.
    showVerdict(
      frame.body,
      verdictHtml(state, `${ok ? 'Right, ' : state === 'near' ? 'Close, ' : 'Not quite, '}${formatDuration(q.gap)} apart`, near ? 'Half a point for being close.' : '')
    );
    frame.body.querySelector('.apart-unit')!.textContent = 'years, your guess';
    frame.body.querySelector('.apart-stick')!.textContent = `The real gap: ${lowerFirst(yardstick(q.gap))}`;
    showFact(frame.body, q.b);
    const learn = frame.body.querySelector('.learn-slot')!;
    const fact = frame.body.querySelector('.fact-card');
    if (fact) learn.append(fact);
    learn.append(learnMore([q.a, q.b]));
    peeked = null;
    setHead(i + 1);
    keep(i + 1);
    nextButton(ctx, {
      last: i === deck.length - 1,
      label: 'Next pair',
      onNext: () => {
        i++;
        ask();
      },
      onFinish: finish,
    });
  };

  const finish = () => finishGame(ctx, frame, { gameId: 'apart', cat, score: score(), scoreText: `${halves(score())} of ${deck.length}`, max: deck.length, caption: 'gaps guessed right', rows, onAgain: newGame });

  const kept = keptRound<{ deck: Q[]; i: number; rows: SummaryRow[]; peeks: number; peeked: string | null }>('apart', cat);
  if (kept?.deck.length) {
    ({ deck, i, rows, peeks, peeked } = kept);
    if (i < deck.length) ask();
    else finish();
  } else newGame();
  return {};
}
