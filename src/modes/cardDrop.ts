import type { HistoricalItem } from '../types';
import { ITEM_BY_ID } from '../data/catalog';
import { animate, el, prefersReducedMotion, wait } from '../lib/dom';
import { noteGame } from '../lib/gameStats';
import { anchorNote, formatAnchorDate, lowerFirst, formatItemDate, formatYearShort, randomShuffle } from '../lib/time';
import { createCard, relatedHtml, revealAnchored, tlCardHtml, updateCard } from '../components/card';
import { openLearnSheet } from '../components/learn';
import { learnMore } from './kit';
import { icon } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';
import { lastCategory, modeHead, poolFor, scrollToTop, verdictHtml, type PlayableCategory } from './common';

const ROUND_CARDS = 10;

interface DropResult {
  item: HistoricalItem;
  correct: boolean;
}

/**
 * The timeline is a row of photo cards, oldest on the left, with a gap button between each pair.
 * Scrolling snaps a gap to the middle; that gap opens into a card-sized slot by
 * sliding its neighbours aside with transforms, so nothing reflows. Dropping a
 * card swaps the gap for gap + card + gap and moves the scroll by the same
 * amount, so the new card lands exactly where the slot was and nothing jumps.
 */
/** How each kind of card is dated, shown under the timeline for the cards in play. */
const RULES: Record<PlayableCategory, string> = {
  all: 'People go by birth year. Everything else goes by the year it was made, founded or happened.',
  Person: 'People go by birth year.',
  Invention: 'Inventions go by the year they were made.',
  Event: 'Events go by the year they happened.',
  Place: 'Places go by the year they were founded or built.',
  Era: 'Eras go by the year they began.',
};

export function mountCardDrop(ctx: ModeContext): ModeHandle {
  const category: PlayableCategory = lastCategory('drop');
  let placed: HistoricalItem[] = [];
  let deck: HistoricalItem[] = [];
  let current: HistoricalItem | null = null;
  let number = 0;
  let results: DropResult[] = [];
  let activeGap = 0;
  let phase: 'choose' | 'reveal' | 'summary' = 'choose';

  const root = el('div', { class: 'stack drop' });
  ctx.stage.append(root);

  const head = modeHead('Card Drop');
  let card: HTMLElement | null = null;
  const cardSlot = el('div');
  const verdict = el('div', { class: 'verdict-slot' });
  const railCount = el('span', { class: 'rail-count' });
  const railHead = el('div', { class: 'section-head rail-head' }, el('span', { text: 'Your timeline' }), railCount);
  const rail = el('div', { class: 'rail', role: 'list', 'aria-label': 'Your timeline' });
  const railShell = el('div', { class: 'rail-shell' }, el('div', { class: 'rail-axis', 'aria-hidden': 'true' }), rail);
  const learnSlot = el('div', { class: 'learn-slot' });
  const rule = el('p', {
    class: 'rail-rule',
    html: `${icon('catEvent', 15)}<span>${RULES[category]}</span>`,
  });
  // The card stays at the top; the timeline sits low, where a thumb can swipe it.
  const thumbZone = el('div', { class: 'thumb-zone' }, railHead, railShell, rule);
  const askArea = el('div', { class: 'ask-area' }, cardSlot, verdict, thumbZone);
  const spacerL = el('div', { class: 'rail-spacer', 'aria-hidden': 'true' });
  const spacerR = el('div', { class: 'rail-spacer', 'aria-hidden': 'true' });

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
    const right = results.filter((r) => r.correct).length;
    head.setProgress(`Card ${number} of ${ROUND_CARDS}`, (number - (phase === 'choose' ? 1 : 0)) / ROUND_CARDS, right);
  }

  // ------------------------------------------------------------ game flow

  function newGame() {
    const pool = poolFor(category);
    const drawn = randomShuffle(pool).slice(0, Math.min(pool.length, ROUND_CARDS + 3));
    const seeds = drawn.slice(0, 5).sort((a, b) => a.year - b.year);
    const anchors = seeds.length >= 5 ? [seeds[0], seeds[2], seeds[4]] : seeds.slice(0, 3);
    const ids = new Set(anchors.map((a) => a.id));
    placed = [...anchors].sort((a, b) => a.year - b.year);
    deck = drawn.filter((d) => !ids.has(d.id)).slice(0, ROUND_CARDS);
    results = [];
    number = 0;
    activeGap = 1;
    root.innerHTML = '';
    root.append(head.node, askArea, learnSlot);
    buildRail();
    nextCard(false);
  }

  function nextCard(animateIn: boolean) {
    current = deck.shift() ?? null;
    if (!current) {
      showSummary();
      return;
    }
    number += 1;
    const wasReveal = phase === 'reveal';
    phase = 'choose';
    setHead();
    if (!card) {
      card = createCard(current, { size: 'hand' }, openLearnSheet);
      cardSlot.replaceWith(card);
    } else {
      updateCard(card, current, { size: 'hand' });
    }
    verdict.innerHTML = '';
    learnSlot.innerHTML = '';
    railCount.textContent = `${number - 1} of ${ROUND_CARDS} placed`;
    railCount.className = 'rail-count';
    rail.classList.remove('is-locked');
    rail.querySelectorAll<HTMLElement>('.tl-card.is-right, .tl-card.is-wrong').forEach((m) => {
      const item = ITEM_BY_ID[m.dataset.item ?? ''];
      m.classList.remove('is-right', 'is-wrong');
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
    const item = current;
    ctx.actions.setDisabled(true);
    rail.classList.add('is-locked');

    const idx = activeGap;
    const prevYear = idx > 0 ? placed[idx - 1].year : -Infinity;
    const nextYear = idx < placed.length ? placed[idx].year : Infinity;
    const correct = item.year >= prevYear && item.year <= nextYear;
    results.push({ item, correct });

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

    placed = [...placed, item].sort((a, b) => a.year - b.year);
    const finalIdx = placed.indexOf(item);

    // 2. Right or wrong, shown on the card and its year.
    tl.classList.add(correct ? 'is-right' : 'is-wrong');
    tl.innerHTML = tlCardHtml(item, correct ? 'right' : 'wrong');

    // 3. If it was wrong, it moves to where it belongs and the row follows it.
    if (!correct) {
      await wait(700);
      const target = gaps().filter((g) => g !== newGap)[finalIdx];
      const nodes = items();
      const before = new Map(nodes.map((n) => [n, n.getBoundingClientRect().left]));
      const startScroll = rail.scrollLeft;
      still(() => {
        target.after(tl, newGap);
        rail.scrollLeft = Math.max(0, centerOf(tl));
      });
      const shift = rail.scrollLeft - startScroll;
      if (!prefersReducedMotion()) {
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
    revealAnchored(card, item, correct ? 'right' : 'wrong');
    railCount.textContent = correct ? 'Placed' : 'Moved to its place';
    railCount.className = `rail-count ${correct ? 'is-right' : 'is-wrong'}`;
    const prev = finalIdx > 0 ? placed[finalIdx - 1] : null;
    const next = finalIdx < placed.length - 1 ? placed[finalIdx + 1] : null;
    const where =
      prev && next ? `It belongs between ${prev.title} and ${next.title}.` : prev ? `It belongs after ${prev.title}.` : next ? `It belongs before ${next.title}.` : '';
    const date = lowerFirst(anchorNote(item) ? formatAnchorDate(item) : formatItemDate(item));
    verdict.innerHTML = verdictHtml(correct ? 'right' : 'wrong', `${correct ? 'Right' : 'Not quite'}, ${date}`, where);
    setHead();
    learnSlot.innerHTML = '';
    learnSlot.append(learnMore([item]));
    const last = deck.length === 0;
    ctx.actions.set([{ label: last ? 'See results' : 'Next card', icon: 'arrowRight', primary: true, dark: true, onClick: () => void goNext() }]);
  }

  async function goNext() {
    ctx.actions.setDisabled(true);
    await Promise.all([scrollToTop(), animate(learnSlot, [{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' })]);
    learnSlot.getAnimations().forEach((a) => a.cancel());
    nextCard(true);
  }

  function showSummary() {
    phase = 'summary';
    const score = results.filter((r) => r.correct).length;
    noteGame('drop', score);
    root.innerHTML = '';
    head.hide();
    const list = el('div', { class: 'summary-list' });
    list.innerHTML = results
      .map((r) => `<div class="summary-row"><span class="dot ${r.correct ? 'is-right' : 'is-wrong'}" aria-label="${r.correct ? 'Right' : 'Wrong'}"></span>${relatedHtml(r.item, formatItemDate(r.item))}</div>`)
      .join('');
    list.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('[data-item]') as HTMLElement | null;
      const item = btn ? ITEM_BY_ID[btn.dataset.item ?? ''] : null;
      if (item) openLearnSheet(item);
    });
    root.append(
      el(
        'div',
        { class: 'start fade-in' },
        el('div', { class: 'summary-head' }, el('div', { class: 'summary-score', text: `${score} of ${ROUND_CARDS}` }), el('p', { class: 'muted', text: 'cards placed correctly' })),
        list
      )
    );
    ctx.actions.set([{ label: 'Play again', icon: 'refresh', primary: true, onClick: () => void scrollToTop().then(newGame) }]);
  }

  newGame();
  return { destroy: () => resizeObs.disconnect() };
}
