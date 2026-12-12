import type { HistoricalItem } from '../types';
import { el, escapeHtml, animate } from '../lib/dom';
import { artHtml } from '../lib/art';
import { drawWeightedCards, outcomeFromTiming } from '../lib/progress';
import { formatDuration, formatYear, formatYearShort, hasSpan, MIN_YEAR, NOW_YEAR, scoreYearGuess, secondsSince, type YearGuessScore } from '../lib/time';
import { createCard, relatedHtml, revealCard, updateCard } from '../components/card';
import { createLearn, openLearnSheet, timelineNames, CAT_COLOR } from '../components/learn';
import { frameYears, Timeline } from '../components/timeline';
import { YearSlider } from '../components/yearSlider';
import { icon } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';
import { categoryChips, lastCategory, modeHead, poolFor, record, rememberCategory, scrollToTop, verdictHtml, type PlayableCategory } from './common';

const ROUNDS = 5;
const START: [number, number] = [1000, NOW_YEAR];
/** Where the guess starts: a round year near the middle, not an odd one like 1513. */
const START_GUESS = 1500;

interface RoundResult {
  item: HistoricalItem;
  guess: number;
  score: YearGuessScore;
}

/** The question on the card, worded for the kind of thing it is. */
function promptFor(item: HistoricalItem): string {
  switch (item.category) {
    case 'Person':
      return 'When were they born?';
    case 'Invention':
      return 'When was it invented?';
    case 'Place':
      return 'When was it built?';
    case 'Era':
      return 'When did it begin?';
    default:
      return 'When did it happen?';
  }
}

/** The big numeral: "1872", or "2,560" with a small "BC", or a small "AD" before "476". */
function bigYearHtml(y: number): string {
  if (y < 0) return `<span class="big-num">${Math.abs(y).toLocaleString('en-US')}</span><span class="big-era">BC</span>`;
  if (y < 1000) return `<span class="big-era">AD</span><span class="big-num">${Math.max(1, y)}</span>`;
  return `<span class="big-num">${y}</span>`;
}

export function mountPinYear(ctx: ModeContext): ModeHandle {
  let category: PlayableCategory = lastCategory('pin');
  let deck: HistoricalItem[] = [];
  let round = 0;
  let results: RoundResult[] = [];
  let startedAt = 0;
  let locked = false;

  const root = el('div', { class: 'stack pin' });
  ctx.stage.append(root);

  const head = modeHead('Pin the Year');
  const card = createCard(poolFor('all')[0], { size: 'short' }, openLearnSheet);

  // Your guess: big numerals between minus and plus.
  const bigYear = el('div', { class: 'guess-year', 'aria-live': 'polite' });
  const minus = el('button', { type: 'button', class: 'guess-step', 'aria-label': 'One year earlier', html: icon('minus', 24) });
  const plus = el('button', { type: 'button', class: 'guess-step', 'aria-label': 'One year later', html: icon('plus', 24) });
  const panel = el('div', { class: 'guess-panel' }, minus, el('div', { class: 'guess-mid' }, el('div', { class: 'guess-label', text: 'Your guess' }), bigYear), plus);

  const showing = el('div', { class: 'range-chip', hidden: true });
  const lastRow = el('div', { class: 'last-round', hidden: true });

  const slider = new YearSlider({
    min: MIN_YEAR,
    max: NOW_YEAR,
    lo: START[0],
    hi: START[1],
    value: START_GUESS,
    label: 'Your guess for the year',
    onChange: (y) => {
      bigYear.innerHTML = bigYearHtml(y);
      bigYear.classList.toggle('is-long', Math.abs(y) >= 10000 || y < 0);
      if (!locked) ctx.actions.setLabel(0, `Lock in ${formatYear(y)}`);
    },
    onRange: (lo, hi) => {
      const moved = lo !== START[0] || hi !== START[1];
      showing.hidden = !moved;
      showing.innerHTML = `${icon('expand', 14)}<span>Showing ${escapeHtml(formatYearShort(lo))} to ${escapeHtml(formatYearShort(hi))}</span>`;
      lastRow.classList.toggle('is-tucked', moved);
    },
  });

  // Hold +/- to keep going; the steps grow the longer you hold.
  function holdRepeat(btn: HTMLButtonElement, dir: -1 | 1) {
    let timer = 0;
    let count = 0;
    const stop = () => {
      window.clearTimeout(timer);
      timer = 0;
    };
    const go = () => {
      const size = count < 8 ? 1 : count < 20 ? 5 : count < 40 ? 25 : 100;
      slider.setValue(slider.value + dir * size);
      count += 1;
      timer = window.setTimeout(go, count === 1 ? 420 : 70);
    };
    btn.addEventListener('pointerdown', (e) => {
      if (locked) return;
      e.preventDefault();
      count = 0;
      go();
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, stop));
    // A keyboard press or a screen reader sends a click with no pointer: step once.
    btn.addEventListener('click', (e) => {
      if (locked || e.detail !== 0) return;
      slider.setValue(slider.value + dir);
    });
  }
  holdRepeat(minus, -1);
  holdRepeat(plus, 1);

  const play = el('div', { class: 'pin-play' }, panel, slider.el, el('div', { class: 'pin-under' }, showing, lastRow));
  const verdict = el('div', { class: 'verdict-slot' });
  const tl = new Timeline({ window: START, rows: 0 });
  tl.el.hidden = true;
  const learnSlot = el('div');

  function newGame() {
    deck = drawWeightedCards(poolFor(category), ROUNDS);
    round = 0;
    results = [];
    root.innerHTML = '';
    root.append(head.node, card, play, verdict, tl.el, learnSlot);
    showRound(false);
  }

  function setHead(done: number) {
    head.setProgress(`Round ${round + 1} of ${ROUNDS}`, done / ROUNDS, results.filter((r) => r.score.correct).length);
  }

  function showLast() {
    const r = results[results.length - 1];
    if (!r) {
      lastRow.hidden = true;
      return;
    }
    const state = r.score.correct ? 'won' : r.score.grade === 'era' ? 'close' : 'missed';
    const said = r.score.diff === 0 ? `spot on, ${formatYear(r.item.year)}` : `you said ${formatYear(r.guess)}, it was ${formatYear(r.item.year)}`;
    lastRow.hidden = false;
    lastRow.innerHTML = `<span class="last-thumb">${artHtml(r.item, { alt: false })}</span>
      <span class="last-text"><span class="last-label is-${state}">Last round · ${state}</span><span class="last-line">${escapeHtml(r.item.title)}: ${escapeHtml(said)}</span></span>`;
  }

  function showRound(animateIn: boolean) {
    const item = deck[round];
    locked = false;
    setHead(round);
    updateCard(card, item, { size: 'short', prompt: promptFor(item) });
    verdict.innerHTML = '';
    learnSlot.innerHTML = '';
    play.hidden = false;
    tl.el.hidden = true;
    ctx.actions.set([{ label: 'Lock in', icon: 'lock', primary: true, onClick: lockIn }]);
    slider.reset(START[0], START[1], START_GUESS);
    showLast();
    if (animateIn) {
      void animate(card, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], {
        duration: 300,
        easing: 'cubic-bezier(0.2,0.8,0.2,1)',
      });
    }
    startedAt = performance.now();
  }

  function lockIn() {
    if (locked) return;
    locked = true;
    const item = deck[round];
    const guess = slider.value;
    const actual = item.year;
    const score = scoreYearGuess(guess, actual);
    results.push({ item, guess, score });
    const outcome = score.correct
      ? outcomeFromTiming(true, secondsSince(startedAt))
      : score.grade === 'era'
        ? 'close'
        : 'miss';
    record(item, outcome, score.correct, ctx.onProgress);

    const guessColor = score.correct ? 'var(--good)' : score.grade === 'era' ? 'var(--accent)' : 'var(--miss)';
    const markers = [
      { year: actual, color: 'var(--ink)', label: formatYear(actual) },
      ...(score.diff > 0 ? [{ year: guess, color: guessColor, label: formatYear(guess) }] : []),
    ];
    const spans = score.diff > 0
      ? [{ a: Math.min(guess, actual), b: Math.max(guess, actual), label: formatDuration(score.diff), color: guessColor, row: 0 }]
      : [];
    const bars = hasSpan(item)
      ? [{ a: item.spanStart as number, b: Math.min(NOW_YEAR, item.spanEnd as number), color: CAT_COLOR[item.category], names: timelineNames(item), row: spans.length }]
      : [];
    tl.setContent({ markers, spans, bars, rows: spans.length + bars.length });
    const years = [guess, actual, ...(bars.length ? [bars[0].a, bars[0].b] : [])];
    const [a, b] = frameYears(years, 20);
    tl.el.hidden = false;
    tl.setWindow(a, b, false);

    play.hidden = true;
    setHead(round + 1);
    const state = score.correct ? 'right' : score.grade === 'era' ? 'near' : 'wrong';
    verdict.innerHTML = verdictHtml(state, score.headline, score.diff === 0 ? `It was ${formatYear(actual)}.` : `You said ${formatYear(guess)}. It was ${formatYear(actual)}.`);
    revealCard(card, item, state === 'near' ? 'near' : score.correct ? 'right' : 'wrong', state === 'near' ? 'Close, it was' : undefined);
    learnSlot.innerHTML = '';
    learnSlot.append(createLearn(item, { inline: true }));
    const last = round + 1 >= ROUNDS;
    ctx.actions.set([{ label: last ? 'See results' : 'Next card', icon: 'arrowRight', dark: true, onClick: next }]);
  }

  async function next() {
    ctx.actions.setDisabled(true);
    if (round + 1 >= ROUNDS) {
      await scrollToTop();
      showSummary();
      return;
    }
    await Promise.all([
      scrollToTop(),
      animate(learnSlot, [{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }),
    ]);
    learnSlot.getAnimations().forEach((a) => a.cancel());
    round += 1;
    showRound(true);
  }

  function showSummary() {
    const total = results.reduce((s, r) => s + r.score.points, 0);
    root.innerHTML = '';
    head.hide();
    const list = el('div', { class: 'summary-list' });
    list.innerHTML = results
      .map((r) => {
        const state = r.score.correct ? 'is-right' : r.score.grade === 'era' ? 'is-near' : 'is-wrong';
        const why = r.score.diff === 0 ? `Spot on: ${formatYear(r.item.year)}` : `You said ${formatYear(r.guess)}. It was ${formatYear(r.item.year)}.`;
        return `<div class="summary-row"><span class="dot ${state}" aria-hidden="true"></span>${relatedHtml(r.item, why)}</div>`;
      })
      .join('');
    list.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('[data-item]') as HTMLElement | null;
      const r = results.find((x) => x.item.id === btn?.dataset.item);
      if (r) openLearnSheet(r.item);
    });
    root.append(
      el(
        'div',
        { class: 'start fade-in' },
        el('div', { class: 'summary-head' }, el('div', { class: 'summary-score', text: `${total.toLocaleString('en-US')}` }), el('p', { class: 'muted', text: `points out of ${(ROUNDS * 1000).toLocaleString('en-US')}` })),
        list,
        el('h2', { class: 'section-head', text: 'Next game' }),
        categoryChips(category, (c) => {
          category = c;
          rememberCategory('pin', c);
        })
      )
    );
    ctx.actions.set([{ label: 'Play again', icon: 'refresh', primary: true, onClick: () => void scrollToTop().then(newGame) }]);
  }

  newGame();
  return { destroy: () => tl.destroy() };
}
