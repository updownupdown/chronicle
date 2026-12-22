import type { HistoricalItem } from '../types';
import { ITEM_BY_ID } from '../data/catalog';
import { animate, el, prefersReducedMotion } from '../lib/dom';
import { artHtml, preloadArt } from '../lib/art';
import { dateRange, takeClear } from '../lib/fair';
import { fame } from '../lib/familiarity';
import { dropRound, keepRound, keptRound } from '../lib/rounds';
import { halves, slack } from '../lib/score';
import { anchorNote, formatAnchorDate, formatDuration, lowerFirst, formatItemDate, formatYearShort, randomShuffle, yearsBetween } from '../lib/time';
import { createCard, revealAnchored, tlCardHtml, updateCard } from '../components/card';
import { openLearnSheet } from '../components/learn';
import { icon } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';
import { answered, showFact, finishGame, gameFrame, learnMore, nextButton, plural, type SummaryRow } from './kit';
import { lastCategory, poolFor, scrollToTop, verdictHtml, type PlayableCategory } from './common';
import { chancesHtml, pickGroup, recall, remember } from './play';

const ROUND_CARDS = 10;
const CHANCES = 3;
const SETUP_KEY = 'chronicle_drop_setup';

type State = 'right' | 'near' | 'wrong';

interface DropResult {
  item: HistoricalItem;
  state: State;
}

type Known = 'well' | 'mixed' | 'deep';
type Period = 'all' | 'to500' | 'to1500' | 'to1800' | 'now';

interface Setup {
  known: Known;
  period: Period;
  /** Ten cards, or as many as you can place before three misses. */
  long: boolean;
}

const PERIODS: Record<Period, { label: string; a: number; b: number }> = {
  all: { label: 'All of it', a: -Infinity, b: Infinity },
  to500: { label: 'Before 500', a: -Infinity, b: 499 },
  to1500: { label: '500 to 1500', a: 500, b: 1499 },
  to1800: { label: '1500 to 1800', a: 1500, b: 1799 },
  now: { label: 'Since 1800', a: 1800, b: Infinity },
};

const isSetup = (v: unknown): v is Setup => {
  const s = v as Setup | null;
  return !!s && typeof s === 'object' && ['well', 'mixed', 'deep'].includes(s.known) && s.period in PERIODS && typeof s.long === 'boolean';
};

/** How each kind of card is dated, shown under the timeline for the cards in play. */
const RULES: Record<PlayableCategory, string> = {
  all: 'People go by birth year. Everything else goes by the year it was made, founded or happened.',
  Person: 'People go by birth year.',
  Invention: 'Inventions go by the year they were made.',
  Event: 'Events go by the year they happened.',
  Place: 'Places go by the year they were founded or built.',
  Era: 'Eras go by the year they began.',
};

/** Where the overview strip puts each year: not to scale, so that recent centuries get room. */
const STOPS: [number, number][] = [
  [-10000, 0],
  [-3000, 0.07],
  [1, 0.27],
  [1000, 0.44],
  [1500, 0.6],
  [1800, 0.79],
  [2030, 1],
];
const STRIP_LABELS: [number, string][] = [
  [-3000, '3000 BC'],
  [1, 'AD 1'],
  [1000, '1000'],
  [1500, '1500'],
  [1800, '1800'],
];

function stripAt(year: number): number {
  const y = Math.max(STOPS[0][0], Math.min(STOPS[STOPS.length - 1][0], year));
  const k = Math.max(1, STOPS.findIndex(([s]) => y <= s));
  const [y0, u0] = STOPS[k - 1];
  const [y1, u1] = STOPS[k];
  return u0 + ((y - y0) / (y1 - y0)) * (u1 - u0);
}

/**
 * The timeline is a row of photo cards, oldest on the left, with a gap button between each pair.
 * Scrolling snaps a gap to the middle; that gap opens into a card-sized slot by
 * sliding its neighbours aside with transforms, so nothing reflows. Dropping a
 * card swaps the gap for gap + card + gap and moves the scroll by the same
 * amount, so the new card lands exactly where the slot was and nothing jumps.
 * A strip above it shows the whole line at once and moves it when dragged.
 */
export function mountCardDrop(ctx: ModeContext): ModeHandle {
  const category: PlayableCategory = lastCategory('drop');
  let setup = recall<Setup>(SETUP_KEY, { known: 'well', period: 'all', long: false }, isSetup);
  let placed: HistoricalItem[] = [];
  let deck: HistoricalItem[] = [];
  let current: HistoricalItem | null = null;
  let number = 0;
  let results: DropResult[] = [];
  let activeGap = 0;
  let phase: 'setup' | 'choose' | 'reveal' | 'summary' = 'setup';
  /** True for a round made from cards you missed, which always runs to its end. */
  let replay = false;

  const frame = gameFrame(ctx, 'Card Drop');
  frame.root.classList.add('drop');
  const root = frame.root;
  const head = frame.head;

  let card: HTMLElement | null = null;
  const cardSlot = el('div');
  const verdict = el('div', { class: 'verdict-slot' });
  const railCount = el('span', { class: 'rail-count' });
  const railHead = el('div', { class: 'section-head rail-head' }, el('span', { text: 'Your timeline' }), railCount);
  const rail = el('div', { class: 'rail', role: 'list', 'aria-label': 'Your timeline, oldest on the left' });
  const railShell = el('div', { class: 'rail-shell' }, el('div', { class: 'rail-axis', 'aria-hidden': 'true' }), rail);
  const strip = el('div', { class: 'strip', 'aria-hidden': 'true' });
  const learnSlot = el('div', { class: 'learn-slot' });
  const rule = el('p', {
    class: 'rail-rule',
    html: `${icon('catEvent', 15)}<span>${RULES[category]}</span>`,
  });
  // The card stays at the top; the timeline sits low, where a thumb can swipe it.
  const thumbZone = el('div', { class: 'thumb-zone' }, strip, railHead, railShell, rule);
  const askArea = el('div', { class: 'ask-area' }, cardSlot, verdict, thumbZone);
  const spacerL = el('div', { class: 'rail-spacer', 'aria-hidden': 'true' });
  const spacerR = el('div', { class: 'rail-spacer', 'aria-hidden': 'true' });

  const long = () => setup.long && !replay;
  const score = () => results.reduce((s, r) => s + (r.state === 'right' ? 1 : r.state === 'near' ? 0.5 : 0), 0);
  const chances = () => CHANCES - results.filter((r) => r.state === 'wrong').length;

  // ------------------------------------------------------------ tap to skip

  let skipping = false;
  let wake: (() => void) | null = null;
  /** A pause that ends early when you tap. */
  const pause = (ms: number) =>
    new Promise<void>((r) => {
      if (skipping || prefersReducedMotion()) return r();
      const t = window.setTimeout(done, ms);
      function done() {
        window.clearTimeout(t);
        wake = null;
        r();
      }
      wake = done;
    });
  let busy = false;
  root.addEventListener('pointerdown', () => {
    if (!busy) return;
    skipping = true;
    wake?.();
    root.getAnimations({ subtree: true }).forEach((a) => a.effect?.getComputedTiming().iterations === 1 && a.finish());
  });

  // ------------------------------------------------------------ the whole line at once

  function drawStrip() {
    const at = (y: number) => (stripAt(y) * 100).toFixed(2);
    const lo = activeGap > 0 ? stripAt(placed[activeGap - 1].year) : 0;
    const hi = activeGap < placed.length ? stripAt(placed[activeGap].year) : 1;
    const mid = (lo + hi) / 2;
    const w = Math.max(0.05, hi - lo);
    const a = Math.max(0, Math.min(1 - w, mid - w / 2));
    strip.innerHTML = `<span class="strip-line"></span>
      ${phase === 'choose' ? `<span class="strip-window" style="left:${(a * 100).toFixed(2)}%;width:${(w * 100).toFixed(2)}%"></span>` : ''}
      ${placed.map((p) => `<span class="strip-dot${phase === 'reveal' && p === current ? ' is-now' : ''}" style="left:${at(p.year)}%"></span>`).join('')}
      ${STRIP_LABELS.map(([y, t]) => `<span class="strip-label" style="left:${at(y)}%">${t}</span>`).join('')}<span class="strip-label is-end">Now</span>`;
  }

  let stripId: number | null = null;
  const stripTo = (e: PointerEvent, smooth: boolean) => {
    const r = strip.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const idx = placed.filter((p) => stripAt(p.year) < u).length;
    if (idx !== activeGap || smooth) centerGap(idx, smooth);
  };
  strip.addEventListener('pointerdown', (e) => {
    if (phase !== 'choose') return;
    stripId = e.pointerId;
    strip.setPointerCapture(e.pointerId);
    stripTo(e, true);
  });
  strip.addEventListener('pointermove', (e) => {
    if (e.pointerId === stripId && phase === 'choose') stripTo(e, false);
  });
  const stripEnd = () => (stripId = null);
  strip.addEventListener('pointerup', stripEnd);
  strip.addEventListener('pointercancel', stripEnd);

  // ------------------------------------------------------------ geometry

  function metrics() {
    const css = getComputedStyle(rail);
    const w = parseFloat(css.getPropertyValue('--tl-w')) || 96;
    const g = parseFloat(css.getPropertyValue('--tl-gap')) || 18;
    // How far each neighbour slides so a card-sized slot opens with a gap on both sides.
    return { w, g, open: w / 2 + g - g / 2 };
  }

  function gaps(): HTMLButtonElement[] {
    return [...rail.querySelectorAll<HTMLButtonElement>('.rail-gap')];
  }

  function items(): HTMLElement[] {
    return [...rail.querySelectorAll<HTMLElement>('.rail-gap, .tl-card')];
  }

  function makeGap(): HTMLButtonElement {
    const g = el('button', {
      type: 'button',
      class: 'rail-gap',
      role: 'listitem',
      html: `<span class="gap-plus">${icon('plus', 14)}</span><span class="gap-slot" aria-hidden="true"><span class="gap-drop">${icon('arrowDown', 20)}</span></span><span class="gap-range"></span>`,
    });
    g.addEventListener('click', () => {
      if (phase !== 'choose') return;
      centerGap(gaps().indexOf(g), true);
    });
    return g;
  }

  function makeCard(item: HistoricalItem, state: 'right' | 'wrong' | null = null): HTMLButtonElement {
    const m = el('button', {
      type: 'button',
      class: `tl-card${state ? ` is-${state}` : ''}`,
      role: 'listitem',
      'data-item': item.id,
      'aria-label': `${item.title}, ${formatItemDate(item)}. Read about it.`,
      html: tlCardHtml(item, state),
    });
    m.addEventListener('click', () => openLearnSheet(ITEM_BY_ID[m.dataset.item ?? ''] ?? item));
    return m;
  }

  function rangeLabel(idx: number): string {
    const prev = idx > 0 ? placed[idx - 1] : null;
    const next = idx < placed.length ? placed[idx] : null;
    if (!prev && next) return `Before ${formatYearShort(next.year)}`;
    if (prev && !next) return `After ${formatYearShort(prev.year)}`;
    if (prev && next) return `${formatYearShort(prev.year)}–${formatYearShort(next.year)}`;
    return '';
  }

  /**
   * Open the slot at gap idx: cards before it slide left, cards after it slide right.
   * Gap buttons never move (they are the scroll-snap points); only their "+" moves with the cards.
   */
  function applyOpen(idx: number | null) {
    const { open } = metrics();
    let side = -1;
    const gs = gaps();
    for (const node of items()) {
      if (node.classList.contains('rail-gap')) {
        const on = idx !== null && gs.indexOf(node as HTMLButtonElement) === idx;
        node.classList.toggle('is-active', on);
        if (on) side = 1;
        const plus = node.querySelector<HTMLElement>('.gap-plus');
        if (plus) plus.style.transform = idx === null || on ? '' : `translateX(${side * open}px)`;
      } else {
        node.style.transform = idx === null ? '' : `translateX(${side * open}px)`;
      }
    }
  }

  function setActive(idx: number) {
    activeGap = Math.max(0, Math.min(placed.length, idx));
    gaps().forEach((g, i) => {
      const range = rangeLabel(i);
      g.setAttribute('aria-label', `Place it ${range ? range.replace('–', ' to ').toLowerCase() : 'here'}`);
      g.setAttribute('aria-current', i === activeGap ? 'true' : 'false');
      const r = g.querySelector('.gap-range');
      if (r) r.textContent = range;
    });
    if (phase === 'choose') {
      drawStrip();
      applyOpen(activeGap);
      ctx.actions.setEnabled(0, activeGap > 0);
      ctx.actions.setEnabled(2, activeGap < placed.length);
    }
  }

  function sizeSpacers() {
    const { g } = metrics();
    const w = Math.max(0, rail.clientWidth / 2 - g / 2);
    spacerL.style.width = `${w}px`;
    spacerR.style.width = `${w}px`;
  }

  function centerOf(node: HTMLElement): number {
    return node.offsetLeft + node.offsetWidth / 2 - rail.clientWidth / 2;
  }

  function centerGap(idx: number, smooth: boolean) {
    const g = gaps()[idx];
    if (!g) return;
    rail.scrollTo({ left: Math.max(0, centerOf(g)), behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto' });
    setActive(idx);
  }

  let scrollRaf = 0;
  rail.addEventListener('scroll', () => {
    if (phase !== 'choose') return;
    cancelAnimationFrame(scrollRaf);
    scrollRaf = requestAnimationFrame(() => {
      const mid = rail.scrollLeft + rail.clientWidth / 2;
      let best = 0;
      let bestD = Infinity;
      gaps().forEach((g, i) => {
        const d = Math.abs(g.offsetLeft + g.offsetWidth / 2 - mid);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      if (best !== activeGap) setActive(best);
    });
  });

  // Arrow keys move between gaps, so the timeline works without a pointer.
  rail.addEventListener('keydown', (e) => {
    if (phase !== 'choose') return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const idx = activeGap + (e.key === 'ArrowLeft' ? -1 : 1);
      centerGap(Math.max(0, Math.min(placed.length, idx)), true);
      gaps()[activeGap]?.focus({ preventScroll: true });
    }
  });

  const resizeObs = new ResizeObserver(() => {
    sizeSpacers();
    if (phase === 'choose') centerGap(activeGap, false);
  });
  resizeObs.observe(rail);

  function buildRail() {
    rail.innerHTML = '';
    rail.append(spacerL, makeGap());
    for (const p of placed) rail.append(makeCard(p), makeGap());
    rail.append(spacerR);
    sizeSpacers();
  }

  /** Move nodes without animating their transform (used when swapping geometry in one frame). */
  function still(run: () => void) {
    rail.classList.add('no-anim');
    run();
    void rail.offsetWidth;
    rail.classList.remove('no-anim');
  }

  function setHead() {
    const right = head.node.querySelector('.progress-right')!;
    if (long()) {
      // An open-ended game: how long the line is, and the chances left.
      head.setProgress(`${plural(placed.length, 'card')} long`, 0, 0);
      right.innerHTML = chancesHtml(chances());
      head.node.classList.add('is-open-ended');
      return;
    }
    head.node.classList.remove('is-open-ended');
    const of = results.length + deck.length + (phase === 'choose' ? 1 : 0);
    head.setProgress(`Card ${number} of ${of}`, results.length / of, 0);
    right.textContent = `${halves(score())} right`;
  }

  const keep = () => keepRound('drop', category, { setup, replay, placed, deck, current: phase === 'choose' ? current : null, number, results, activeGap });

  // ------------------------------------------------------------ game flow

  /** The cards these choices leave to deal from. */
  function poolOf(x: Setup): HistoricalItem[] {
    const p = PERIODS[x.period];
    const inTime = poolFor(category).filter((i) => i.year >= p.a && i.year <= p.b);
    if (x.known === 'mixed') return inTime;
    return inTime.filter((i) => (x.known === 'well') === fame(i) >= 3);
  }

  const enough = (x: Setup) => poolOf(x).length >= ROUND_CARDS + 3;

  function showSetup() {
    phase = 'setup';
    head.hide();
    dropRound('drop');
    const pick = (change: Partial<Setup>) => {
      setup = { ...setup, ...change };
      // A narrow period may not hold enough of the best-known cards.
      if (!enough(setup) && 'period' in change) setup.known = (['well', 'mixed', 'deep'] as const).find((known) => enough({ ...setup, known })) ?? 'mixed';
      remember(SETUP_KEY, setup);
      showSetup();
    };
    // The pictures stay put while you choose: the first few of each kind.
    const art = (known: Known) =>
      poolOf({ ...setup, known })
        .filter((_, k, all) => all.length < 3 || k % Math.floor(all.length / 3) === 0)
        .slice(0, 3)
        .map((i) => `<span>${artHtml(i, { alt: false })}</span>`)
        .join('');
    const n = (known: Known) => plural(poolOf({ ...setup, known }).length, 'card');
    const page = el('div', { class: 'drop-setup' });
    page.append(
      pickGroup<Known>(
        'How well known should the cards be?',
        [
          { value: 'well', label: 'Well known', line: `${n('well')} most people have heard of`, art: art('well'), disabled: !enough({ ...setup, known: 'well' }) },
          { value: 'mixed', label: 'Mixed', line: 'A few surprises among the famous ones', art: art('mixed'), disabled: !enough({ ...setup, known: 'mixed' }) },
          { value: 'deep', label: 'Deep cuts', line: `${n('deep')} for people who love this`, art: art('deep'), disabled: !enough({ ...setup, known: 'deep' }) },
        ],
        setup.known,
        (known) => pick({ known }),
        true
      ),
      pickGroup<Period>(
        'Which part of history?',
        (Object.keys(PERIODS) as Period[]).map((value) => ({ value, label: PERIODS[value].label, disabled: !(['well', 'mixed', 'deep'] as const).some((known) => enough({ ...setup, period: value, known })) })),
        setup.period,
        (period) => pick({ period })
      ),
      pickGroup<'ten' | 'long'>(
        'How long?',
        [
          { value: 'ten', label: `${ROUND_CARDS} cards` },
          { value: 'long', label: 'Until three misses' },
        ],
        setup.long ? 'long' : 'ten',
        (v) => pick({ long: v === 'long' })
      )
    );
    frame.body.innerHTML = '';
    frame.body.append(page);
    ctx.actions.set([{ label: 'Start', icon: 'play', primary: true, disabled: !enough(setup), onClick: () => newGame() }]);
  }

  /** Deal cards whose dates can be told apart, at least `gap` years from each other to begin with. */
  function deal(pool: HistoricalItem[], n: number): HistoricalItem[] {
    let list = randomShuffle(pool);
    // Mixed leans on cards people know, with about one surprise in three.
    if (setup.known === 'mixed') {
      const known = list.filter((i) => fame(i) >= 3);
      const rest = list.filter((i) => fame(i) < 3);
      list = [];
      while (known.length || rest.length) list.push((Math.random() < 0.65 ? (known.shift() ?? rest.shift()) : (rest.shift() ?? known.shift()))!);
    }
    for (const gap of [8, 3, 1]) {
      const got = takeClear(list, n, { gap });
      if (got.length >= n) return got;
    }
    // Too few clear dates in a small set: take what is left as it comes.
    const got = takeClear(list, n);
    return [...got, ...list.filter((i) => !got.includes(i))].slice(0, n);
  }

  function newGame(cards?: HistoricalItem[]) {
    replay = !!cards?.length;
    results = [];
    number = 0;
    const pool = poolOf(setup);
    if (cards?.length) {
      deck = randomShuffle(cards);
      const rest = randomShuffle(poolFor(category).filter((i) => fame(i) >= 3 && !cards.includes(i)));
      placed = takeClear(rest, 3, { gap: 40, already: cards });
    } else {
      const drawn = deal(pool, setup.long ? Math.min(pool.length, 60) : ROUND_CARDS + 3);
      // Start from three cards well apart, so the first gaps are wide.
      const seeds = drawn.slice(0, 5).sort((a, b) => a.year - b.year);
      placed = [seeds[0], seeds[2], seeds[4]];
      deck = drawn.filter((d) => !placed.includes(d));
    }
    placed.sort((a, b) => a.year - b.year);
    activeGap = 1;
    begin();
  }

  function begin() {
    phase = 'choose';
    card?.replaceWith(cardSlot);
    card = null;
    frame.body.innerHTML = '';
    frame.body.append(askArea, learnSlot);
    buildRail();
    nextCard(false);
  }

  function nextCard(animateIn: boolean) {
    current = deck.shift() ?? null;
    if (!current || (long() && chances() <= 0)) {
      showSummary();
      return;
    }
    number += 1;
    const wasReveal = phase === 'reveal';
    phase = 'choose';
    setHead();
    keep();
    if (deck.length) preloadArt(deck.slice(0, 2));
    if (!card) {
      card = createCard(current, { size: 'hand' }, openLearnSheet);
      cardSlot.replaceWith(card);
    } else {
      updateCard(card, current, { size: 'hand' });
    }
    verdict.innerHTML = '';
    askArea.querySelector('.fact-card')?.remove();
    learnSlot.innerHTML = '';
    railCount.textContent = plural(placed.length, 'card');
    railCount.className = 'rail-count';
    rail.classList.remove('is-locked');
    rail.querySelectorAll<HTMLElement>('.tl-card.is-right, .tl-card.is-wrong, .tl-card.is-near').forEach((m) => {
      const item = ITEM_BY_ID[m.dataset.item ?? ''];
      m.classList.remove('is-right', 'is-wrong', 'is-near');
      if (item) m.innerHTML = tlCardHtml(item);
    });
    ctx.actions.set([
      { label: 'Earlier', icon: 'chevronLeft', compact: true, onClick: () => step(-1) },
      { label: 'Place it here', icon: 'arrowDown', primary: true, onClick: () => void insert() },
      { label: 'Later', icon: 'chevronRight', compact: true, onClick: () => step(1) },
    ]);

    // Open the slot just after the card that was placed last, gliding the row as one.
    const idx = Math.min(activeGap, placed.length);
    if (wasReveal) {
      const nodes = [...rail.querySelectorAll<HTMLElement>('.tl-card, .gap-plus')];
      const before = new Map(nodes.map((n) => [n, n.getBoundingClientRect().left]));
      still(() => {
        rail.scrollLeft = Math.max(0, centerOf(gaps()[idx]));
        setActive(idx);
      });
      if (!prefersReducedMotion()) {
        for (const n of nodes) {
          const dx = (before.get(n) ?? 0) - n.getBoundingClientRect().left;
          if (Math.abs(dx) > 0.5) {
            const base = n.style.transform || 'translateX(0px)';
            n.animate([{ transform: `translateX(${dx}px) ${base}` }, { transform: base }], { duration: 360, easing: 'cubic-bezier(0.2,0.8,0.2,1)' });
          }
        }
      }
    } else {
      requestAnimationFrame(() => still(() => centerGap(idx, false)));
    }
    if (animateIn) {
      void animate(card, [{ opacity: 0, transform: 'translateY(-12px)' }, { opacity: 1, transform: 'none' }], {
        duration: 300,
        easing: 'cubic-bezier(0.2,0.8,0.2,1)',
      });
    }
  }

  /** Move the slot one place earlier or later along the timeline. */
  function step(dir: -1 | 1) {
    if (phase !== 'choose') return;
    centerGap(Math.max(0, Math.min(placed.length, activeGap + dir)), true);
  }

  async function insert() {
    if (phase !== 'choose' || !current || !card) return;
    phase = 'reveal';
    busy = true;
    skipping = false;
    const item = current;
    ctx.actions.setDisabled(true);
    rail.classList.add('is-locked');

    const idx = activeGap;
    // An uncertain date is right anywhere it could be.
    const [from, till] = dateRange(item);
    const prev0 = idx > 0 ? placed[idx - 1] : null;
    const next0 = idx < placed.length ? placed[idx] : null;
    const correct = (!prev0 || till >= dateRange(prev0)[0]) && (!next0 || from <= dateRange(next0)[1]);
    // One place out, and only a few years past that neighbour, earns half.
    const over = correct ? null : prev0 && item.year < prev0.year ? { by: prev0, side: 'before' as const, stop: placed[idx - 2] } : { by: next0!, side: 'after' as const, stop: placed[idx + 1] };
    const onePlace = !!over && (!over.stop || (over.side === 'before' ? item.year >= over.stop.year : item.year <= over.stop.year));
    const off = over ? yearsBetween(item.year, over.by.year) : 0;
    const state: State = correct ? 'right' : onePlace && off <= slack(item.year) ? 'near' : 'wrong';
    results.push({ item, state });
    answered('drop', item, state === 'right', state === 'near');

    // 1. The card drops into the slot. Swap the gap for gap + card + gap and move the
    //    scroll by the slide distance, in one frame, so every card stays where it was.
    const gapEl = gaps()[idx];
    const tl = makeCard(item);
    const newGap = makeGap();
    const cardRect = card.getBoundingClientRect();
    const slot = gapEl.getBoundingClientRect();
    const slotCenter = slot.left + slot.width / 2;
    still(() => {
      gapEl.after(tl, newGap);
      applyOpen(null);
      // Measure rather than assume, so the new card lands exactly where the slot was.
      const r = tl.getBoundingClientRect();
      rail.scrollLeft += r.left + r.width / 2 - slotCenter;
    });
    const to = tl.getBoundingClientRect();
    const dy = cardRect.top + cardRect.height / 2 - (to.top + to.height / 2);
    const scale = Math.min(2.4, cardRect.width / to.width);
    await animate(
      tl,
      [
        { transform: `translateY(${dy}px) scale(${scale})`, opacity: 0 },
        { transform: `translateY(${dy * 0.15}px) scale(1.04)`, opacity: 1, offset: 0.7 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 480, easing: 'cubic-bezier(0.2,0.8,0.2,1)' }
    );

    // Right cards stay where you put them, even when an uncertain date would sort elsewhere.
    const later = placed.findIndex((p) => p.year > item.year);
    const finalIdx = correct ? idx : later < 0 ? placed.length : later;
    placed = [...placed.slice(0, finalIdx), item, ...placed.slice(finalIdx)];

    // 2. Right or wrong, shown on the card and its year.
    tl.classList.add(`is-${state}`);
    tl.innerHTML = tlCardHtml(item, state === 'near' ? null : state);

    // 3. If it was wrong, it moves to where it belongs and the row follows it.
    if (!correct) {
      await pause(700);
      const target = gaps().filter((g) => g !== newGap)[finalIdx];
      const nodes = items();
      const before = new Map(nodes.map((n) => [n, n.getBoundingClientRect().left]));
      const startScroll = rail.scrollLeft;
      still(() => {
        target.after(tl, newGap);
        rail.scrollLeft = Math.max(0, centerOf(tl));
      });
      const shift = rail.scrollLeft - startScroll;
      if (!prefersReducedMotion() && !skipping) {
        await Promise.all(
          nodes.map((n) => {
            const dx = (before.get(n) ?? 0) - n.getBoundingClientRect().left;
            if (Math.abs(dx) < 0.5) return Promise.resolve();
            return animate(n, [{ transform: `translateX(${dx}px)` }, { transform: 'none' }], {
              duration: Math.min(900, 420 + Math.abs(shift) / 3),
              easing: 'cubic-bezier(0.3,0.7,0.2,1)',
            });
          })
        );
      }
    }
    activeGap = finalIdx + 1;
    setActive(activeGap);

    // 4. Reveal and teach.
    busy = false;
    drawStrip();
    revealAnchored(card, item, state);
    railCount.textContent = correct ? 'Placed' : state === 'near' ? 'Moved one place' : 'Moved to its place';
    railCount.className = `rail-count is-${state}`;
    const prev = finalIdx > 0 ? placed[finalIdx - 1] : null;
    const next = finalIdx < placed.length - 1 ? placed[finalIdx + 1] : null;
    const date = lowerFirst(anchorNote(item) ? formatAnchorDate(item) : formatItemDate(item));
    let title = `Right, ${date}`;
    let where = prev && next ? `It belongs between ${prev.title} and ${next.title}.` : prev ? `It belongs after ${prev.title}.` : next ? `It belongs before ${next.title}.` : '';
    if (state === 'near' && over) {
      title = 'Close: one place out, half a point';
      where = `It came ${formatDuration(off)} ${over.side} ${over.by.title}, ${date}.`;
    } else if (state === 'wrong') title = `Not quite, ${date}`;
    verdict.innerHTML = verdictHtml(state, title, where);
    showFact(askArea, item);
    setHead();
    learnSlot.innerHTML = '';
    learnSlot.append(learnMore([item]));
    keep();
    const last = deck.length === 0 || (long() && chances() <= 0);
    nextButton(ctx, { last, label: 'Next card', onNext: () => void goNext(), onFinish: () => void goNext() });
  }

  async function goNext() {
    ctx.actions.setDisabled(true);
    await Promise.all([scrollToTop(), animate(learnSlot, [{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' })]);
    learnSlot.getAnimations().forEach((a) => a.cancel());
    nextCard(true);
  }

  /** The finished line, every card in order. */
  function lineNode(): HTMLElement {
    const wrap = el('div', { class: 'drop-line-wrap' }, el('h2', { class: 'game-sub', text: `Your timeline, ${plural(placed.length, 'card')} long` }));
    const line = el('div', { class: 'drop-line' });
    for (const p of placed) {
      const r = results.find((x) => x.item === p);
      line.append(el('button', { type: 'button', class: `drop-tile${r ? ` is-${r.state}` : ''}`, 'data-learn': p.id, 'aria-label': `${p.title}, ${formatItemDate(p)}. Read about it.`, html: `<span>${artHtml(p, { alt: false })}</span><small>${formatYearShort(p.year)}</small>` }));
    }
    wrap.append(line);
    return wrap;
  }

  function showSummary() {
    phase = 'summary';
    const rows: SummaryRow[] = results.map((r) => ({ item: r.item, ok: r.state === 'right', near: r.state === 'near', note: formatAnchorDate(r.item) }));
    const isLong = long();
    dropRound('drop');
    finishGame(ctx, frame, {
      gameId: isLong ? 'droplong' : 'drop',
      cat: category,
      score: score(),
      scoreText: isLong ? `${halves(score())} placed` : `${halves(score())} of ${results.length}`,
      ...(isLong ? {} : { max: results.length }),
      caption: isLong ? 'before your third miss' : 'cards placed correctly',
      rows,
      extra: lineNode(),
      onAgain: () => newGame(),
      onReplay: (items) => newGame(items),
      secondary: { label: 'Change cards', onClick: showSetup },
    });
  }

  const kept = keptRound<{ setup: Setup; replay: boolean; placed: HistoricalItem[]; deck: HistoricalItem[]; current: HistoricalItem | null; number: number; results: DropResult[]; activeGap: number }>('drop', category);
  if (kept?.placed.length && isSetup(kept.setup)) {
    ({ setup, replay, placed, deck, number, results, activeGap } = kept);
    // The card in hand goes back on top of the deck and is dealt again.
    if (kept.current) {
      deck = [kept.current, ...deck];
      number -= 1;
    }
    begin();
  } else showSetup();
  return { destroy: () => resizeObs.disconnect() };
}
