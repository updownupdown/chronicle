import type { HistoricalItem } from '../types';
import { ITEM_BY_ID } from '../data/catalog';
import { animate, el, flip, wait } from '../lib/dom';
import { drawWeightedCards, outcomeFromTiming } from '../lib/progress';
import { formatItemDate, formatYearShort, secondsSince } from '../lib/time';
import { createCard, miniHtml, relatedHtml, revealCard, updateCard } from '../components/card';
import { createLearn, openLearnSheet } from '../components/learn';
import type { ModeContext, ModeHandle } from '../components/shell';
import { categoryChips, lastCategory, modeHead, poolFor, record, rememberCategory, scrollToTop, verdictHtml, type PlayableCategory } from './common';

const ROUND_CARDS = 10;

interface DropResult {
  item: HistoricalItem;
  correct: boolean;
}

export function mountCardDrop(ctx: ModeContext): ModeHandle {
  let category: PlayableCategory = lastCategory('drop');
  let placed: HistoricalItem[] = [];
  let deck: HistoricalItem[] = [];
  let current: HistoricalItem | null = null;
  let number = 0;
  let results: DropResult[] = [];
  let activeGap = 0;
  let phase: 'choose' | 'reveal' | 'summary' = 'choose';
  let startedAt = 0;

  const root = el('div', { class: 'stack' });
  ctx.stage.append(root);

  const head = modeHead('Card Drop');
  const card = createCard(poolFor('all')[0], { compact: true }, openLearnSheet);
  const verdict = el('div');
  const railHint = el('span', { class: 'tl-hint', text: 'Scroll to choose a gap' });
  const railHead = el('div', { class: 'rail-head' }, el('span', { class: 'rail-title', text: 'Your timeline' }), railHint);
  const rail = el('div', { class: 'rail', role: 'list', 'aria-label': 'Your timeline' });
  const guide = el('div', { class: 'rail-guide', 'aria-hidden': 'true' });
  const railShell = el('div', { class: 'rail-shell' }, guide, rail);
  const learnSlot = el('div');
  const spacerL = el('div', { class: 'rail-spacer', 'aria-hidden': 'true' });
  const spacerR = el('div', { class: 'rail-spacer', 'aria-hidden': 'true' });

  // ------------------------------------------------------------ rail helpers

  function gaps(): HTMLButtonElement[] {
    return [...rail.querySelectorAll<HTMLButtonElement>('.rail-gap')];
  }

  function makeGap(): HTMLButtonElement {
    const g = el('button', { type: 'button', class: 'rail-gap', role: 'listitem' });
    g.addEventListener('click', () => {
      if (phase !== 'choose') return;
      const idx = gaps().indexOf(g);
      centerGap(idx, true);
    });
    return g;
  }

  function makeMini(item: HistoricalItem, state: 'right' | 'wrong' | null = null): HTMLButtonElement {
    const m = el('button', {
      type: 'button',
      class: `mini${state ? ` is-${state}` : ''}`,
      role: 'listitem',
      'data-item': item.id,
      'aria-label': `${item.title}, ${formatItemDate(item)}. Read more.`,
      html: miniHtml(item, state),
    });
    m.addEventListener('click', () => openLearnSheet(ITEM_BY_ID[m.dataset.item ?? ''] ?? item));
    return m;
  }

  function gapLabel(idx: number): string {
    const prev = idx > 0 ? placed[idx - 1] : null;
    const next = idx < placed.length ? placed[idx] : null;
    if (!prev && next) return `Insert before ${formatYearShort(next.year)}`;
    if (prev && !next) return `Insert after ${formatYearShort(prev.year)}`;
    if (prev && next) return `Insert ${formatYearShort(prev.year)} – ${formatYearShort(next.year)}`;
    return 'Insert';
  }

  function setActive(idx: number) {
    activeGap = Math.max(0, Math.min(placed.length, idx));
    gaps().forEach((g, i) => {
      g.classList.toggle('is-active', i === activeGap);
      const prev = i > 0 ? placed[i - 1] : null;
      const next = i < placed.length ? placed[i] : null;
      const where = prev && next ? `between ${formatYearShort(prev.year)} and ${formatYearShort(next.year)}` : prev ? `after ${formatYearShort(prev.year)}` : next ? `before ${formatYearShort(next.year)}` : '';
      g.setAttribute('aria-label', `Gap ${where}`);
      g.setAttribute('aria-current', i === activeGap ? 'true' : 'false');
    });
    if (phase === 'choose') ctx.actions.setLabel(0, gapLabel(activeGap));
  }

  function sizeSpacers() {
    const g = gaps()[0];
    const gw = g ? g.offsetWidth : 44;
    const w = Math.max(0, rail.clientWidth / 2 - gw / 2);
    spacerL.style.width = `${w}px`;
    spacerR.style.width = `${w}px`;
  }

  function scrollLeftFor(node: HTMLElement): number {
    return node.offsetLeft + node.offsetWidth / 2 - rail.clientWidth / 2;
  }

  function centerNode(node: HTMLElement, smooth: boolean) {
    rail.scrollTo({ left: Math.max(0, scrollLeftFor(node)), behavior: smooth ? 'smooth' : 'auto' });
  }

  function centerGap(idx: number, smooth: boolean) {
    const g = gaps()[idx];
    if (!g) return;
    centerNode(g, smooth);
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

  const resizeObs = new ResizeObserver(() => {
    sizeSpacers();
  });
  resizeObs.observe(rail);

  function buildRail() {
    rail.innerHTML = '';
    rail.append(spacerL);
    rail.append(makeGap());
    for (const p of placed) {
      rail.append(makeMini(p), makeGap());
    }
    rail.append(spacerR);
    sizeSpacers();
  }

  // ------------------------------------------------------------ game flow

  function newGame() {
    const pool = poolFor(category);
    const drawn = drawWeightedCards(pool, Math.min(pool.length, ROUND_CARDS + 3));
    const seeds = drawn.slice(0, 5).sort((a, b) => a.year - b.year);
    const anchors = seeds.length >= 5 ? [seeds[0], seeds[2], seeds[4]] : seeds.slice(0, 3);
    const ids = new Set(anchors.map((a) => a.id));
    placed = [...anchors].sort((a, b) => a.year - b.year);
    deck = drawn.filter((d) => !ids.has(d.id)).slice(0, ROUND_CARDS);
    results = [];
    number = 0;
    root.innerHTML = '';
    root.append(head.node, card, verdict, railHead, railShell, learnSlot);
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
    phase = 'choose';
    head.setRight(`<span>Card ${number} of ${ROUND_CARDS}</span><span class="score-pill">${results.filter((r) => r.correct).length} right</span>`);
    updateCard(card, current, { compact: true });
    card.classList.remove('is-right', 'is-wrong');
    verdict.innerHTML = '';
    learnSlot.innerHTML = '';
    railHint.textContent = 'Scroll to choose a gap';
    rail.classList.remove('is-locked');
    guide.classList.remove('is-off');
    rail.querySelectorAll('.mini').forEach((m) => {
      m.classList.remove('is-right', 'is-wrong', 'is-new');
      m.querySelector('.mini-mark')?.remove();
    });
    ctx.actions.set([{ label: gapLabel(activeGap), icon: 'arrowDown', primary: true, onClick: () => void insert() }]);
    // Keep the player's spot: stay on the gap they were near.
    requestAnimationFrame(() => centerGap(Math.min(activeGap, placed.length), animateIn));
    if (animateIn) {
      void animate(card, [{ opacity: 0, transform: 'translateY(-16px)' }, { opacity: 1, transform: 'none' }], {
        duration: 320,
        easing: 'cubic-bezier(0.2,0.8,0.2,1)',
      });
    }
    startedAt = performance.now();
  }

  async function insert() {
    if (phase !== 'choose' || !current) return;
    phase = 'reveal';
    const item = current;
    const seconds = secondsSince(startedAt);
    ctx.actions.setDisabled(true);
    rail.classList.add('is-locked');
    guide.classList.add('is-off');

    const idx = activeGap;
    const prevYear = idx > 0 ? placed[idx - 1].year : -Infinity;
    const nextYear = idx < placed.length ? placed[idx].year : Infinity;
    const correct = item.year >= prevYear && item.year <= nextYear;
    results.push({ item, correct });
    record(item, correct ? outcomeFromTiming(true, seconds) : 'miss', correct, ctx.onProgress);

    // 1. The card drops into the chosen gap; the cards after it slide over.
    const gapEl = gaps()[idx];
    const mini = makeMini(item);
    mini.classList.add('is-new');
    const newGap = makeGap();
    const movers = [...rail.querySelectorAll<HTMLElement>('.mini, .rail-gap')];
    const cardRect = card.getBoundingClientRect();
    const slide = flip(movers, () => gapEl.after(mini, newGap), 380);
    // Fly it in from the card above, then glide the rail so it sits in the middle.
    const to = mini.getBoundingClientRect();
    const dx = cardRect.left + cardRect.width / 2 - (to.left + to.width / 2);
    const dy = cardRect.top + cardRect.height / 2 - (to.top + to.height / 2);
    await Promise.all([
      slide,
      animate(
        mini,
        [
          { transform: `translate(${dx}px, ${dy}px) scale(1.25)`, opacity: 0.4 },
          { transform: 'translate(0,0) scale(1)', opacity: 1 },
        ],
        { duration: 460, easing: 'cubic-bezier(0.2,0.8,0.2,1)' }
      ),
    ]);
    centerNode(mini, true);

    // 2. Right or wrong, shown on the card itself.
    mini.classList.add(correct ? 'is-right' : 'is-wrong');
    mini.innerHTML = miniHtml(item, correct ? 'right' : 'wrong');

    placed = [...placed, item].sort((a, b) => a.year - b.year);
    const finalIdx = placed.indexOf(item);

    // 3. If it was wrong, it moves to where it belongs.
    if (!correct) {
      await wait(650);
      const gs = gaps().filter((g) => g !== newGap);
      const target = gs[finalIdx];
      const moversNow = [...rail.querySelectorAll<HTMLElement>('.mini, .rail-gap')];
      await flip(moversNow, () => target.after(mini, newGap), 520);
      centerNode(mini, true);
    }
    activeGap = finalIdx;
    setActive(finalIdx);

    // 4. Reveal and teach.
    revealCard(card, item, correct ? 'right' : 'wrong');
    const prev = finalIdx > 0 ? placed[finalIdx - 1] : null;
    const next = finalIdx < placed.length - 1 ? placed[finalIdx + 1] : null;
    const where = [prev ? `after ${prev.title}` : '', next ? `before ${next.title}` : ''].filter(Boolean).join(' and ');
    verdict.innerHTML = verdictHtml(
      correct ? 'right' : 'wrong',
      correct ? 'Right where it belongs' : 'Not quite',
      `${item.title}: ${formatItemDate(item)}${where ? `, ${where}` : ''}.`
    );
    railHint.textContent = 'Tap a card to read about it';
    learnSlot.innerHTML = '';
    learnSlot.append(createLearn(item, { inline: true }));
    head.setRight(`<span>Card ${number} of ${ROUND_CARDS}</span><span class="score-pill">${results.filter((r) => r.correct).length} right</span>`);
    const last = deck.length === 0;
    ctx.actions.set([{ label: last ? 'See results' : 'Next card', icon: 'arrowRight', primary: true, onClick: () => void goNext() }]);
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
    root.innerHTML = '';
    head.setRight('');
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
      head.node,
      el(
        'div',
        { class: 'start fade-in' },
        el('div', {}, el('div', { class: 'summary-score', text: `${score} / ${ROUND_CARDS}` }), el('p', { class: 'muted', text: 'cards placed correctly' })),
        el('p', { class: 'start-lead', text: 'Tap a card to read its story.' }),
        list,
        el('h2', { class: 'eyebrow', text: 'Next game' }),
        categoryChips(category, (c) => {
          category = c;
          rememberCategory('drop', c);
        })
      )
    );
    ctx.actions.set([{ label: 'Play again', icon: 'refresh', primary: true, onClick: () => void scrollToTop().then(newGame) }]);
  }

  newGame();
  return { destroy: () => resizeObs.disconnect() };
}
