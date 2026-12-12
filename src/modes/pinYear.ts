import type { HistoricalItem } from '../types';
import { el, escapeHtml, animate } from '../lib/dom';
import { drawWeightedCards, outcomeFromTiming } from '../lib/progress';
import { formatDuration, formatYear, hasSpan, NOW_YEAR, scoreYearGuess, secondsSince, type YearGuessScore } from '../lib/time';
import { createCard, relatedHtml, revealCard, updateCard } from '../components/card';
import { createLearn, openLearnSheet, timelineNames, CAT_COLOR } from '../components/learn';
import { frameYears, nudgeRow, Timeline } from '../components/timeline';
import type { ModeContext, ModeHandle } from '../components/shell';
import { categoryChips, lastCategory, modeHead, poolFor, record, rememberCategory, scrollToTop, verdictHtml, type PlayableCategory } from './common';

const ROUNDS = 5;
const START_WINDOW: [number, number] = [1100, 2026];

interface RoundResult {
  item: HistoricalItem;
  guess: number;
  score: YearGuessScore;
}

export function mountPinYear(ctx: ModeContext): ModeHandle {
  let category: PlayableCategory = lastCategory('pin');
  let deck: HistoricalItem[] = [];
  let round = 0;
  let results: RoundResult[] = [];
  let startedAt = 0;
  let locked = false;

  const root = el('div', { class: 'stack' });
  ctx.stage.append(root);

  const head = modeHead('Pin the Year');
  const card = createCard(poolFor('all')[0], {}, openLearnSheet);
  const readout = el('div', { class: 'pin-readout' });
  const yearText = el('span', { class: 'pin-year', 'aria-live': 'polite' });
  readout.append(yearText, el('span', { class: 'tl-hint', text: 'Drag the strip or ruler' }));
  const verdict = el('div');
  const tl = new Timeline({
    pick: true,
    window: START_WINDOW,
    label: 'Your guess for the year',
    onChange: (y) => {
      yearText.textContent = formatYear(y);
      if (!locked) ctx.actions.setLabel(0, `Lock in ${formatYear(y)}`);
    },
  });
  const nudges = nudgeRow(tl);
  const learnSlot = el('div');

  function newGame() {
    deck = drawWeightedCards(poolFor(category), ROUNDS);
    round = 0;
    results = [];
    root.innerHTML = '';
    root.append(head.node, card, readout, verdict, tl.el, nudges, learnSlot);
    showRound(false);
  }

  function showRound(animateIn: boolean) {
    const item = deck[round];
    locked = false;
    head.setRight(`Round ${round + 1} of ${ROUNDS}`);
    updateCard(card, item, {});
    card.classList.remove('is-right', 'is-wrong');
    verdict.innerHTML = '';
    learnSlot.innerHTML = '';
    readout.hidden = false;
    nudges.hidden = false;
    tl.setPick(true);
    tl.setContent({ rows: 0 });
    tl.setWindow(START_WINDOW[0], START_WINDOW[1], animateIn);
    yearText.textContent = formatYear(tl.year);
    ctx.actions.set([{ label: `Lock in ${formatYear(tl.year)}`, icon: 'lock', primary: true, onClick: lockIn }]);
    if (animateIn) {
      void animate(card, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], {
        duration: 320,
        easing: 'cubic-bezier(0.2,0.8,0.2,1)',
      });
    }
    startedAt = performance.now();
  }

  function lockIn() {
    if (locked) return;
    locked = true;
    const item = deck[round];
    const guess = tl.year;
    const actual = item.year;
    const score = scoreYearGuess(guess, actual);
    results.push({ item, guess, score });
    const outcome = score.correct
      ? outcomeFromTiming(true, secondsSince(startedAt))
      : score.grade === 'era'
        ? 'close'
        : 'miss';
    record(item, outcome, score.correct, ctx.onProgress);

    const guessColor = score.correct ? 'var(--good)' : score.grade === 'era' ? 'var(--brass)' : 'var(--miss)';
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
    tl.setPick(false);
    tl.setContent({ markers, spans, bars, rows: spans.length + bars.length });
    const years = [guess, actual, ...(bars.length ? [bars[0].a, bars[0].b] : [])];
    const [a, b] = frameYears(years, 20);
    tl.setWindow(a, b, true);

    readout.hidden = true;
    nudges.hidden = true;
    const state = score.correct ? 'right' : score.grade === 'era' ? 'near' : 'wrong';
    verdict.innerHTML = verdictHtml(state, score.headline, score.diff === 0 ? `It was ${formatYear(actual)}.` : `You said ${formatYear(guess)}. It was ${formatYear(actual)}.`);
    revealCard(card, item, score.correct ? 'right' : 'wrong');
    learnSlot.innerHTML = '';
    learnSlot.append(createLearn(item, { inline: true }));
    const last = round + 1 >= ROUNDS;
    ctx.actions.set([{ label: last ? 'See results' : 'Next card', icon: 'arrowRight', primary: true, onClick: next }]);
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
    head.setRight('');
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
      head.node,
      el(
        'div',
        { class: 'start fade-in' },
        el('div', {}, el('div', { class: 'summary-score', text: `${total.toLocaleString('en-US')}` }), el('p', { class: 'muted', text: `points out of ${(ROUNDS * 1000).toLocaleString('en-US')}` })),
        el('p', { class: 'start-lead', html: `Tap a card to read its story. <span class="visually-hidden">${escapeHtml(String(total))}</span>` }),
        list,
        el('h2', { class: 'eyebrow', text: 'Next game' }),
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
