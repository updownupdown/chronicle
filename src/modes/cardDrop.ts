import type { HistoricalItem } from '../types';
import { ITEM_BY_ID } from '../data/catalog';
import { animate, el, escapeHtml, prefersReducedMotion, wait } from '../lib/dom';
import { noteGame } from '../lib/gameStats';
import { anchorNote, formatAnchorDate, lowerFirst, formatItemDate, formatYearShort, randomShuffle } from '../lib/time';
import { createCard, relatedHtml, revealAnchored, tlCardHtml, updateCard } from '../components/card';
import { openLearnSheet } from '../components/learn';
import { learnMore } from './kit';
import { icon } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';
import { categoryChips, lastCategory, modeHead, poolFor, rememberCategory, scrollToTop, verdictHtml, type PlayableCategory } from './common';

const ROUND_CARDS = 10;

interface DropResult {
  item: HistoricalItem;
  correct: boolean;
}

/**
 * The timeline runs down the screen, newest on top, one row per card with its date in
 * a column on the left. Between the cards are slots; the open slot reads "Place it
 * here" and the arrows move it one place earlier or later. Rows move with a FLIP
 * animation (measure, re-render, slide from the old place), so nothing jumps.
 */
export function mountCardDrop(ctx: ModeContext): ModeHandle {
  let category: PlayableCategory = lastCategory('drop');
  let placed: HistoricalItem[] = [];
  let deck: HistoricalItem[] = [];
  let current: HistoricalItem | null = null;
  let number = 0;
  let results: DropResult[] = [];
  let activeGap = 0;
  let phase: 'choose' | 'reveal' | 'summary' = 'choose';
  /** Right or wrong marks on the card just placed, by id. */
  const marks = new Map<string, 'right' | 'wrong'>();

  const root = el('div', { class: 'stack drop' });
  ctx.stage.append(root);

  const head = modeHead('Card Drop');
  let card: HTMLElement | null = null;
  const cardSlot = el('div');
  const verdict = el('div', { class: 'verdict-slot' });
  const railCount = el('span', { class: 'rail-count' });
  const railHead = el('div', { class: 'section-head' }, el('span', { text: 'Where does it go?' }), railCount);
  const rail = el('div', { class: 'vt', role: 'list', 'aria-label': 'Your timeline, newest on top' });
  const rule = el('p', {
    class: 'vt-rule',
    html: `${icon('catEvent', 15)}<span>People go by birth year. Everything else goes by the year it was made, founded or happened.</span>`,
  });
  const learnSlot = el('div');
  const thumbZone = el('div', { class: 'thumb-zone' }, railHead, rail, rule);
  const askArea = el('div', { class: 'ask-area' }, cardSlot, verdict, thumbZone);

  // ------------------------------------------------------------ the list

  function yearText(item: HistoricalItem): string {
    // A person's year is their birth year, unless all we know is roughly when they lived.
    const label = item.yearLabel ?? '';
    const born = item.category === 'Person' && !/century|legend/i.test(label) && (item.spanStart !== undefined || item.year >= 1900);
    return `${born ? 'b. ' : ''}${formatYearShort(item.year)}`;
  }

  function rangeLabel(idx: number): string {
    const prev = idx > 0 ? placed[idx - 1] : null;
    const next = idx < placed.length ? placed[idx] : null;
    if (!prev && next) return `before ${formatYearShort(next.year)}`;
    if (prev && !next) return `after ${formatYearShort(prev.year)}`;
    if (prev && next) return `between ${formatYearShort(prev.year)} and ${formatYearShort(next.year)}`;
    return 'here';
  }

  function cardRow(item: HistoricalItem): HTMLButtonElement {
    const state = marks.get(item.id) ?? null;
    const b = el('button', {
      type: 'button',
      class: `vt-row${state ? ` is-${state}` : ''}`,
      role: 'listitem',
      'data-key': item.id,
      'aria-label': `${item.title}, ${formatItemDate(item)}. Read about it.`,
      html: `<span class="vt-date">${escapeHtml(yearText(item))}</span><span class="vt-dot" aria-hidden="true"></span>${tlCardHtml(item, state)}`,
    });
    b.addEventListener('click', () => openLearnSheet(ITEM_BY_ID[item.id] ?? item));
    return b;
  }

  function gapRow(idx: number): HTMLButtonElement {
    const on = phase === 'choose' && idx === activeGap;
    const b = el('button', {
      type: 'button',
      class: `vt-gap${on ? ' is-active' : ''}`,
      role: 'listitem',
      'data-key': `gap-${idx}`,
      'aria-label': `Place it ${rangeLabel(idx)}`,
      'aria-current': on ? 'true' : 'false',
      html: `<span class="vt-date">${on ? '?' : ''}</span><span class="vt-dot" aria-hidden="true"></span><span class="vt-slot">${on ? 'Place it here' : ''}</span>`,
    });
    b.disabled = phase !== 'choose';
    b.addEventListener('click', () => {
      if (phase !== 'choose') return;
      activeGap = idx;
      render(true);
    });
    return b;
  }

  /** Draw the list from `order` (oldest first), sliding rows from where they were. */
  function render(animateMoves: boolean, order: HistoricalItem[] = placed, fromCard?: { el: HTMLElement; id: string }) {
    const before = new Map<string, DOMRect>();
    if (animateMoves) rail.querySelectorAll<HTMLElement>('[data-key]').forEach((n) => before.set(n.dataset.key ?? '', n.getBoundingClientRect()));
    const fromRect = fromCard?.el.getBoundingClientRect();
    rail.innerHTML = '';
    const showGaps = phase === 'choose';
    for (let i = order.length; i >= 0; i--) {
      if (showGaps) rail.append(gapRow(i));
      if (i > 0) rail.append(cardRow(order[i - 1]));
    }
    if (phase === 'choose') {
      ctx.actions.setEnabled(0, activeGap > 0);
      ctx.actions.setEnabled(2, activeGap < placed.length);
    }
    const anims: Promise<void>[] = [];
    if (!prefersReducedMotion()) {
      rail.querySelectorAll<HTMLElement>('[data-key]').forEach((n) => {
        const key = n.dataset.key ?? '';
        const now = n.getBoundingClientRect();
        if (fromCard && key === fromCard.id && fromRect) {
          const dy = fromRect.top + fromRect.height / 2 - (now.top + now.height / 2);
          anims.push(
            animate(n, [{ transform: `translateY(${dy}px) scale(1.06)`, opacity: 0 }, { transform: 'none', opacity: 1 }], {
              duration: 460,
              easing: 'cubic-bezier(0.2,0.8,0.2,1)',
            })
          );
          return;
        }
        const was = before.get(key);
        if (!was) return;
        const dy = was.top - now.top;
        if (Math.abs(dy) > 0.5)
          anims.push(animate(n, [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(0.3,0.7,0.2,1)' }));
      });
    }
    return Promise.all(anims);
  }

  function revealActive() {
    const g = rail.querySelector<HTMLElement>('.vt-gap.is-active');
    g?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }

  // Arrow keys move the slot, so the timeline works without a pointer. Up is later.
  rail.addEventListener('keydown', (e) => {
    if (phase !== 'choose') return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      step(e.key === 'ArrowUp' ? 1 : -1);
      rail.querySelector<HTMLElement>('.vt-gap.is-active')?.focus({ preventScroll: true });
    }
  });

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
    marks.clear();
    number = 0;
    activeGap = Math.ceil(placed.length / 2);
    phase = 'choose';
    root.innerHTML = '';
    root.append(head.node, askArea, learnSlot);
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
    marks.clear();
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
    rule.hidden = false;
    askArea.classList.remove('is-revealed');
    ctx.actions.set([
      { label: 'Earlier', icon: 'chevronDown', compact: true, onClick: () => step(-1) },
      { label: 'Place it here', primary: true, onClick: () => void insert() },
      { label: 'Later', icon: 'chevronUp', compact: true, onClick: () => step(1) },
    ]);
    activeGap = Math.max(0, Math.min(placed.length, activeGap));
    void render(false);
    if (animateIn) {
      void animate(card, [{ opacity: 0, transform: 'translateY(-12px)' }, { opacity: 1, transform: 'none' }], {
        duration: 300,
        easing: 'cubic-bezier(0.2,0.8,0.2,1)',
      });
    }
  }

  /** Move the slot one place earlier (down) or later (up). */
  function step(dir: -1 | 1) {
    if (phase !== 'choose') return;
    const next = Math.max(0, Math.min(placed.length, activeGap + dir));
    if (next === activeGap) return;
    activeGap = next;
    void render(true);
    revealActive();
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

    // 1. The card drops into the slot it was given, marked right or wrong.
    marks.set(item.id, correct ? 'right' : 'wrong');
    const chosen = [...placed.slice(0, idx), item, ...placed.slice(idx)];
    await render(true, chosen, { el: card, id: item.id });

    // 2. If it was wrong, it slides to where it belongs.
    placed = [...placed, item].sort((a, b) => a.year - b.year);
    const finalIdx = placed.indexOf(item);
    if (!correct) {
      await wait(650);
      await render(true);
    }
    activeGap = finalIdx + 1;
    rule.hidden = true;
    askArea.classList.add('is-revealed');

    // 3. Say what happened, short, and offer the story.
    revealAnchored(card, item, correct ? 'right' : 'wrong');
    railCount.textContent = correct ? 'Placed' : 'Moved to its place';
    railCount.className = `rail-count ${correct ? 'is-right' : 'is-wrong'}`;
    const prev = finalIdx > 0 ? placed[finalIdx - 1] : null;
    const next = finalIdx < placed.length - 1 ? placed[finalIdx + 1] : null;
    const where =
      prev && next ? `It belongs between ${prev.title} and ${next.title}.` : prev ? `It belongs after ${prev.title}.` : next ? `It belongs before ${next.title}.` : '';
    const date = anchorNote(item) ? formatAnchorDate(item) : formatItemDate(item);
    verdict.innerHTML = verdictHtml(correct ? 'right' : 'wrong', correct ? `Right, ${lowerFirst(date)}` : date, where);
    setHead();
    learnSlot.innerHTML = '';
    learnSlot.append(learnMore([item]));
    const last = deck.length === 0;
    ctx.actions.set([{ label: last ? 'See results' : 'Next card', icon: 'arrowRight', dark: true, onClick: () => void goNext() }]);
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
        list,
        el('h2', { class: 'section-head', text: 'Next game' }),
        categoryChips(category, (c) => {
          category = c;
          rememberCategory('drop', c);
        })
      )
    );
    ctx.actions.set([{ label: 'Play again', icon: 'refresh', primary: true, onClick: () => void scrollToTop().then(newGame) }]);
  }

  newGame();
  return {};
}
