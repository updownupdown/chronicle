import type { HistoricalItem } from '../types';
import { ITEM_BY_ID } from '../data/catalog';
import { animate, el, escapeHtml } from '../lib/dom';
import { artHtml, preloadArt } from '../lib/art';
import { yearMiss } from '../lib/fair';
import { dealFrom } from '../lib/familiarity';
import { keepRound, keptRound } from '../lib/rounds';
import { slack } from '../lib/score';
import { upperFirst, formatAnchorDate, formatDuration, formatYear, hasSpan, MIN_YEAR, NOW_YEAR, randomShuffle } from '../lib/time';
import { createCard, revealAnchored, updateCard } from '../components/card';
import { openLearnSheet, timelineNames, CAT_COLOR } from '../components/learn';
import { frameYears, Timeline } from '../components/timeline';
import { RangeSlider } from '../components/rangeSlider';
import type { ModeContext, ModeHandle } from '../components/shell';
import { answered, showFact, finishGame, gameFrame, learnMore, nextButton, type SummaryRow } from './kit';
import { lastCategory, poolFor, scrollToTop, verdictHtml } from './common';
import { recall, remember } from './play';

const ROUNDS = 5;
const PINNED_KEY = 'chronicle_pinned';
const MARKS_KEY = 'chronicle_pin_marks';

interface Result {
  item: HistoricalItem;
  lo: number;
  hi: number;
  points: number;
  /** Years between your range and the date: 0 when it was inside. */
  miss: number;
  state: 'right' | 'near' | 'wrong';
}

/** The question on the card, worded for the kind of thing it is. */
function promptFor(item: HistoricalItem): string {
  switch (item.category) {
    case 'Person':
      return 'When were they born?';
    case 'Invention':
      return /discover|found|proposed/i.test(item.title) ? 'When was that?' : 'When was it invented?';
    case 'Place':
      return 'When was it built?';
    case 'Era':
      return 'When did it begin?';
    default:
      return 'When did it happen?';
  }
}

/**
 * The stretch of history a card is guessed in. It is wide, wider the further back it goes,
 * and the answer can sit anywhere in its middle part, so it never gives the year away.
 */
export function stretchFor(year: number, rnd: () => number = Math.random): [number, number] {
  const age = Math.max(0, NOW_YEAR - year);
  const width = 300 + age * 0.6;
  const step = width < 700 ? 50 : width < 2000 ? 100 : 500;
  const lo = year - width * (0.18 + rnd() * 0.64);
  let a = Math.floor(lo / step) * step;
  let b = Math.ceil((lo + width) / step) * step;
  if (b >= NOW_YEAR) {
    b = NOW_YEAR;
    a = Math.floor((NOW_YEAR - width) / step) * step;
  }
  return [Math.max(MIN_YEAR, a) || 1, b || 1];
}

/** Points for a range that holds the date: 1,000 for the exact year, fewer the wider it is. */
export function pointsInside(width: number, stretch: [number, number]): number {
  return Math.round(1000 * Math.exp(-width / (4 * slack((stretch[0] + stretch[1]) / 2))));
}

/** A near miss still earns something, less with every year outside. */
export function pointsFor(width: number, miss: number, stretch: [number, number]): number {
  const inside = pointsInside(width, stretch);
  return miss === 0 ? inside : Math.round(inside * 0.6 * Math.exp(-miss / slack((stretch[0] + stretch[1]) / 2)));
}

/** Four ways to say how sure you are, in years: wide, narrower, close, and the exact year. */
export function sureWidths([lo, hi]: [number, number]): number[] {
  const fit = (hi - lo) / 3.5;
  const wide = [100, 200, 500, 1000, 2000].reduce((best, w) => (Math.abs(Math.log(w / fit)) < Math.abs(Math.log(best / fit)) ? w : best));
  return [wide, wide * 0.4, wide * 0.1, 0];
}

const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';

export function mountPinYear(ctx: ModeContext): ModeHandle {
  const cat = lastCategory('pin');
  const frame = gameFrame(ctx, 'Pin the Year');
  frame.root.classList.add('pin');
  let deck: HistoricalItem[] = [];
  let stretches: [number, number][] = [];
  let i = 0;
  let results: Result[] = [];
  /** True for a round made from cards you missed. */
  let replay = false;
  let card: HTMLElement | null = null;
  let showMarks = recall(MARKS_KEY, true, isBool);

  const big = el('div', { class: 'pin-range', 'aria-live': 'polite' });
  const worth = el('div', { class: 'pin-worth' });
  const marksHead = el('div', { class: 'pin-marks-head' });
  const sureRow = el('div', { class: 'sure-row', role: 'group', 'aria-label': 'How sure are you' });
  const slider = new RangeSlider({
    onChange: (lo, hi) => {
      big.innerHTML = lo === hi ? `<span>${escapeHtml(formatYear(lo))}</span>` : `<span>${escapeHtml(formatYear(lo))}</span><small>to</small><span>${escapeHtml(formatYear(hi))}</span>`;
      const width = slider.years;
      const p = pointsInside(width, stretches[i]);
      worth.innerHTML = `<span class="pin-worth-label">${lo === hi ? 'If it’s that exact year' : 'If it’s in there'}</span><span class="pin-worth-bar"><i style="width:${p / 10}%"></i></span><strong>${p.toLocaleString('en-US')} points</strong>`;
      sureRow.querySelectorAll<HTMLElement>('.sure-btn').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.width) === width)));
      ctx.actions.setLabel(0, lo === hi ? `Lock in ${formatYear(lo)}` : `Lock in ${formatDuration(width)}`);
    },
  });
  const play = el('div', { class: 'pin-play' }, el('p', { class: 'pin-ask', text: 'Somewhere between' }), big, marksHead, slider.el, el('p', { class: 'pin-ask', text: 'How sure are you?' }), sureRow, worth);
  const tl = new Timeline({ window: [1000, NOW_YEAR], rows: 0 });
  const verdict = el('div', { class: 'verdict-slot' });
  const answerBox = el('div', { class: 'pin-answer' }, tl.el);
  const learnSlot = el('div', { class: 'learn-slot' });
  const cardSlot = el('div');
  const askArea = el('div', { class: 'ask-area' }, cardSlot, verdict, el('div', { class: 'thumb-zone' }, play, answerBox));

  const total = () => results.reduce((s, r) => s + r.points, 0);
  const setHead = (done: number) => {
    frame.head.setProgress(`Round ${i + 1} of ${deck.length}`, done / deck.length, 0);
    frame.head.node.querySelector('.progress-right')!.textContent = total() === 1 ? '1 point' : `${total().toLocaleString('en-US')} points`;
  };
  const keep = (at: number) => keepRound('pin', cat, { replay, deck, stretches, i: at, results });

  const newGame = (cards?: HistoricalItem[]) => {
    replay = !!cards?.length;
    deck = cards?.length ? randomShuffle(cards).slice(0, ROUNDS) : dealFrom(poolFor(cat).filter((c) => c.year >= MIN_YEAR), ROUNDS, 'pin');
    stretches = deck.map((c) => stretchFor(c.year));
    i = 0;
    results = [];
    showRound(false);
  };

  /** Up to four cards you have pinned before, well apart, to steer by. */
  const drawMarks = () => {
    const [lo, hi] = stretches[i];
    const pinned = recall(PINNED_KEY, [], isIds)
      .map((id) => ITEM_BY_ID[id])
      .filter((c) => c && !deck.slice(i).includes(c) && c.year > lo + (hi - lo) * 0.07 && c.year < hi - (hi - lo) * 0.07)
      .sort((a, b) => a.tier - b.tier);
    const chosen: HistoricalItem[] = [];
    for (const c of pinned) if (chosen.length < 4 && chosen.every((o) => Math.abs(o.year - c.year) > (hi - lo) * 0.17)) chosen.push(c);
    marksHead.hidden = chosen.length === 0;
    marksHead.innerHTML = '';
    if (chosen.length) {
      const b = el('button', { type: 'button', class: 'text-btn', text: showMarks ? 'Hide' : 'Show' });
      b.addEventListener('click', () => {
        showMarks = !showMarks;
        remember(MARKS_KEY, showMarks);
        drawMarks();
      });
      marksHead.append(el('span', { text: 'Cards you’ve pinned before' }), b);
    }
    slider.setMarks(
      showMarks ? chosen.map((c) => ({ year: c.year, html: `<span class="rs-art" title="${escapeHtml(c.title)}">${artHtml(c, { alt: false })}</span><span class="rs-year">${escapeHtml(formatYear(c.year))}</span>` })) : []
    );
  };

  const showRound = (animateIn: boolean) => {
    const item = deck[i];
    keep(i);
    if (!askArea.isConnected) {
      frame.body.innerHTML = '';
      frame.body.append(askArea, learnSlot);
    }
    setHead(i);
    if (!card) {
      card = createCard(item, { size: 'short', prompt: promptFor(item) }, openLearnSheet);
      cardSlot.replaceWith(card);
    } else updateCard(card, item, { size: 'short', prompt: promptFor(item) });
    if (deck[i + 1]) preloadArt([deck[i + 1]]);
    verdict.innerHTML = '';
    askArea.querySelector('.fact-card')?.remove();
    learnSlot.innerHTML = '';
    play.hidden = false;
    answerBox.hidden = true;
    ctx.actions.set([{ label: 'Lock in', icon: 'pin', primary: true, onClick: lockIn }]);
    const [lo, hi] = stretches[i];
    const widths = sureWidths(stretches[i]);
    sureRow.innerHTML = '';
    for (const w of widths) {
      const b = el('button', { type: 'button', class: 'sure-btn', 'data-width': w, 'aria-pressed': 'false', html: `<span class="sure-name">${w ? formatDuration(w) : 'Exact'}</span><span class="sure-pts">${pointsInside(w, stretches[i]).toLocaleString('en-US')} pts</span>` });
      b.addEventListener('click', () => slider.setWidth(w));
      sureRow.append(b);
    }
    const mid = Math.round((lo + hi) / 2);
    const w = widths[0];
    drawMarks();
    slider.reset(lo, hi, mid - w / 2, mid + w / 2);
    slider.setWidth(w);
    if (animateIn) void animate(card, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(0.2,0.8,0.2,1)' });
  };

  const lockIn = () => {
    if (!card) return;
    const item = deck[i];
    const { lo, hi } = slider;
    const stretch = stretches[i];
    // An uncertain date counts as right anywhere it could be.
    const miss = Math.min(yearMiss(item, lo), yearMiss(item, hi), lo <= item.year && item.year <= hi ? 0 : Infinity);
    const points = pointsFor(slider.years, miss, stretch);
    const state = miss === 0 ? 'right' : miss <= slack(item.year) ? 'near' : 'wrong';
    results.push({ item, lo, hi, points, miss, state });
    answered('pin', item, state === 'right', state === 'near');
    if (state === 'right') remember(PINNED_KEY, [...recall(PINNED_KEY, [], isIds).filter((id) => id !== item.id), item.id].slice(-200));

    const side = item.year < lo ? 'earlier' : 'later';
    const pts = `${points.toLocaleString('en-US')} ${points === 1 ? 'point' : 'points'}`;
    verdict.innerHTML = verdictHtml(
      state,
      state === 'right' ? (lo === hi ? `Spot on, ${pts}` : `Inside your range, ${pts}`) : state === 'near' ? `Close, ${pts}` : `Not quite, ${pts}`,
      `${upperFirst(formatAnchorDate(item))}${miss ? `, ${formatDuration(miss)} ${side} than your range` : ''}.`
    );
    revealAnchored(card, item, state);
    const tone = state === 'right' ? 'var(--good)' : state === 'near' ? 'var(--accent)' : 'var(--miss)';
    const bars = hasSpan(item) ? [{ a: item.spanStart as number, b: Math.min(NOW_YEAR, item.spanEnd as number), color: CAT_COLOR[item.category], names: timelineNames(item), row: 1 }] : [];
    const spans = lo === hi ? [] : [{ a: lo, b: hi, label: 'Your range', color: tone, row: 0 }];
    const markers = [{ year: item.year, color: 'var(--ink)', label: formatYear(item.year) }, ...(lo === hi && lo !== item.year ? [{ year: lo, color: tone, label: formatYear(lo) }] : [])];
    tl.setContent({ markers, spans, bars, rows: bars.length ? 2 : 1 });
    play.hidden = true;
    answerBox.hidden = false;
    showFact(askArea, item, miss ? { guess: Math.round((lo + hi) / 2) || 1 } : {});
    // A place that still stands would squash everything else, so frame the guess and the start.
    const long = bars.length && bars[0].b - bars[0].a > (hi - lo + Math.abs(item.year - lo)) * 4 + 200;
    tl.setWindow(...frameYears([lo, hi, item.year, ...(bars.length && !long ? [bars[0].b] : [])], 20), false);
    learnSlot.innerHTML = '';
    learnSlot.append(learnMore([item]));
    setHead(i + 1);
    keep(i + 1);
    nextButton(ctx, {
      last: i + 1 >= deck.length,
      label: 'Next card',
      onNext: () => {
        i += 1;
        showRound(true);
      },
      onFinish: () => void scrollToTop().then(finish),
    });
  };

  /** How early or late the middle of each guess was, and what that says about you. */
  const patternNode = (): HTMLElement => {
    const off = results.map((r) => {
      const mid = (r.lo + r.hi) / 2;
      return { r, share: Math.max(-1, Math.min(1, (mid - r.item.year) / (slack(r.item.year) * 4))) };
    });
    const node = el('div', { class: 'pin-pattern' });
    node.innerHTML = `<div class="pp-head" aria-hidden="true"><span>Too early</span><span>Too late</span></div>
      ${off
        .map(({ r, share }) => {
          const w = Math.abs(share) * 50;
          return `<div class="pp-row"><span class="pp-name">${escapeHtml(r.item.title)}</span><span class="pp-track"><i class="is-${r.state}" style="left:${share < 0 ? 50 - w : 50}%;width:${Math.max(1.5, w)}%"></i></span><span class="pp-pts">${r.points.toLocaleString('en-US')}</span></div>`;
        })
        .join('')}`;
    const late = off.filter((o) => o.r.miss > 0 && o.share > 0).length;
    const early = off.filter((o) => o.r.miss > 0 && o.share < 0).length;
    const inside = off.filter((o) => o.r.miss === 0);
    let title = '';
    let line = '';
    if (late >= 3 && !early) [title, line] = ['You tend to guess too late', `${late} of your ${results.length} guesses came after the real date. Try going earlier than your first instinct.`];
    else if (early >= 3 && !late) [title, line] = ['You tend to guess too early', `${early} of your ${results.length} guesses came before the real date. Try going later than your first instinct.`];
    else if (inside.length >= 4 && inside.every((o) => o.r.points < 600)) [title, line] = ['You know more than you think', `${inside.length} of your ${results.length} ranges held the date. Narrow them to score more.`];
    if (title) node.insertAdjacentHTML('beforeend', `<p class="six-note"><strong>${escapeHtml(title)}.</strong> ${escapeHtml(line)}</p>`);
    return node;
  };

  const finish = () => {
    const rows: SummaryRow[] = results.map((r) => ({
      item: r.item,
      ok: r.state === 'right',
      near: r.state === 'near',
      note: r.lo === r.hi && r.miss === 0 ? `Spot on: ${formatYear(r.item.year)}` : `${formatAnchorDate(r.item)}. You said ${r.lo === r.hi ? formatYear(r.lo) : `${formatYear(r.lo)} to ${formatYear(r.hi)}`}.`,
    }));
    finishGame(ctx, frame, { gameId: 'pin', cat, score: total(), max: deck.length * 1000, caption: 'points', rows, extra: patternNode(), counts: !replay, onAgain: () => newGame(), onReplay: (items) => newGame(items) });
  };

  const kept = keptRound<{ replay?: boolean; deck: HistoricalItem[]; stretches: [number, number][]; i: number; results: Result[] }>('pin', cat);
  if (kept?.deck.length && kept.stretches?.length === kept.deck.length) {
    ({ deck, stretches, i, results } = kept);
    replay = !!kept.replay;
    if (i < deck.length) showRound(false);
    else finish();
  } else newGame();
  return {
    destroy: () => {
      tl.destroy();
      slider.destroy();
    },
  };
}
