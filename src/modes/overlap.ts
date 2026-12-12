import type { HistoricalItem } from '../types';
import { buildOverlapDeck, checkOverlap, getItemSpan, ITEM_BY_ID, type OverlapQuestion } from '../data/catalog';
import { animate, el } from '../lib/dom';
import { outcomeFromTiming } from '../lib/progress';
import { formatDuration, formatYear, NOW_YEAR, randomShuffle, secondsSince } from '../lib/time';
import { createCard, relatedHtml, revealCard } from '../components/card';
import { CAT_COLOR, createLearn, openLearnSheet, timelineNames } from '../components/learn';
import { frameYears, Timeline, type TimelineBar, type TimelineMarker, type TimelineSpan } from '../components/timeline';
import type { ModeContext, ModeHandle } from '../components/shell';
import { modeHead, record, scrollToTop, verdictHtml } from './common';

const ROUNDS = 8;

interface Result {
  q: OverlapQuestion;
  correct: boolean;
}

function promptFor(q: OverlapQuestion): string {
  if (q.kind === 'closer') return 'Which is it closer to in time?';
  if (q.itemA.category === 'Person' && q.itemB.category === 'Person') return 'Were they alive at the same time?';
  return 'Did they overlap in time?';
}

function end(item: HistoricalItem): number {
  return Math.min(NOW_YEAR, getItemSpan(item)[1]);
}

export function mountOverlap(ctx: ModeContext): ModeHandle {
  let deck: OverlapQuestion[] = [];
  let index = 0;
  let results: Result[] = [];
  let answered = false;
  let startedAt = 0;
  let tl: Timeline | null = null;

  const root = el('div', { class: 'stack' });
  ctx.stage.append(root);
  const head = modeHead('Overlap');

  function newGame() {
    deck = randomShuffle(buildOverlapDeck()).slice(0, ROUNDS);
    index = 0;
    results = [];
    showQuestion(false);
  }

  function setHead() {
    const right = results.filter((r) => r.correct).length;
    head.setRight(`<span>Question ${index + 1} of ${deck.length}</span><span class="score-pill">${right} right</span>`);
  }

  function showQuestion(animateIn: boolean) {
    const q = deck[index];
    answered = false;
    tl?.destroy();
    tl = null;
    root.innerHTML = '';
    setHead();
    const body = el('div', { class: 'stack' });
    body.append(el('p', { class: 'question', text: promptFor(q) }));

    if (q.kind === 'closer' && q.itemC) {
      const anchor = createCard(q.itemA, { compact: true }, openLearnSheet);
      anchor.classList.add('anchor-card');
      const pair = el('div', { class: 'pair' });
      for (const [item, choice] of [[q.itemB, true], [q.itemC, false]] as Array<[HistoricalItem, boolean]>) {
        const c = createCard(item, { clue: false }, openLearnSheet);
        c.classList.add('pair-card', 'is-pickable');
        c.setAttribute('role', 'button');
        c.tabIndex = 0;
        c.setAttribute('aria-label', `Closer to ${item.title}`);
        const pickIt = () => answer(choice, pair, c);
        c.addEventListener('click', (e) => {
          if ((e.target as HTMLElement).closest('.card-tools')) return;
          pickIt();
        });
        c.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            pickIt();
          }
        });
        pair.append(c);
      }
      body.prepend(anchor);
      body.append(pair, el('p', { class: 'muted', text: 'Tap the card that is closer in time.' }));
      ctx.actions.set(null);
    } else {
      const pair = el('div', { class: 'pair' });
      pair.append(createCard(q.itemA, {}, openLearnSheet), createCard(q.itemB, {}, openLearnSheet));
      body.append(pair);
      ctx.actions.set([
        { label: 'Overlap', icon: 'overlap', onClick: () => answer(true, pair) },
        { label: 'Separate', icon: 'separate', onClick: () => answer(false, pair) },
      ]);
    }
    root.append(head.node, body);
    if (animateIn) {
      void animate(body, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], {
        duration: 320,
        easing: 'cubic-bezier(0.2,0.8,0.2,1)',
      });
    }
    startedAt = performance.now();
  }

  function answer(choice: boolean, pair: HTMLElement, picked?: HTMLElement) {
    if (answered) return;
    answered = true;
    const q = deck[index];
    const correct = choice === q.answer;
    results.push({ q, correct });
    const outcome = correct ? outcomeFromTiming(true, secondsSince(startedAt)) : 'miss';
    record(q.itemA, outcome, correct, ctx.onProgress);
    if (q.kind === 'overlap') record(q.itemB, outcome, correct, ctx.onProgress);
    setHead();

    const body = root.lastElementChild as HTMLElement;
    const items = q.kind === 'closer' && q.itemC ? [q.itemA, q.itemB, q.itemC] : [q.itemA, q.itemB];
    const cards = [...body.querySelectorAll<HTMLElement>('.card')];
    cards.forEach((c, i) => {
      const item = items[i];
      if (!item) return;
      c.classList.remove('is-pickable');
      c.removeAttribute('role');
      c.removeAttribute('tabindex');
      let state: 'right' | 'wrong' | null = null;
      if (q.kind === 'closer') {
        if (c === picked) state = correct ? 'right' : 'wrong';
      } else if (i < 2) {
        state = correct ? 'right' : 'wrong';
      }
      revealCard(c, item, state);
    });
    pair.classList.add('is-answered');

    // Verdict
    let title: string;
    let sub: string;
    const spans: TimelineSpan[] = [];
    const bars: TimelineBar[] = [];
    const markers: TimelineMarker[] = [];
    if (q.kind === 'closer' && q.itemC) {
      const near = q.answer ? q.itemB : q.itemC;
      const far = q.answer ? q.itemC : q.itemB;
      const dNear = Math.abs(q.itemA.year - near.year);
      const dFar = Math.abs(q.itemA.year - far.year);
      title = correct ? `Yes, closer to ${near.title}` : `It's closer to ${near.title}`;
      sub = `${formatDuration(dNear)} from ${near.title}, ${formatDuration(dFar)} from ${far.title}.`;
      for (const it of items) markers.push({ year: it.year, color: CAT_COLOR[it.category], label: formatYear(it.year) });
      spans.push({ a: Math.min(q.itemA.year, near.year), b: Math.max(q.itemA.year, near.year), label: formatDuration(dNear), color: 'var(--good)', row: 0 });
      spans.push({ a: Math.min(q.itemA.year, far.year), b: Math.max(q.itemA.year, far.year), label: formatDuration(dFar), color: 'var(--ink-2)', row: 1 });
    } else {
      const res = checkOverlap(q.itemA, q.itemB);
      const said = choice ? 'Overlap' : 'Separate';
      title = correct ? `${said}. You got it.` : `Not quite: they ${q.answer ? 'overlapped' : 'never met'}`;
      sub = res.overlaps
        ? res.overlapYears === 0
          ? 'They share the same year.'
          : `They overlapped for ${formatDuration(res.overlapYears)}.`
        : `${formatDuration(res.gapYears)} separate them.`;
      [q.itemA, q.itemB].forEach((it, row) => {
        const [a, b] = getItemSpan(it);
        if (b > a) {
          bars.push({ a, b: end(it), color: CAT_COLOR[it.category], names: timelineNames(it), row });
        } else {
          markers.push({ year: a, color: CAT_COLOR[it.category], label: formatYear(a) });
          bars.push({ a: a - 0.5, b: a + 0.5, color: CAT_COLOR[it.category], names: [''], row });
        }
      });
      const [a0, a1] = getItemSpan(q.itemA);
      const [b0, b1] = getItemSpan(q.itemB);
      if (res.overlaps && res.overlapYears > 0) {
        spans.push({ a: Math.max(a0, b0), b: Math.min(end(q.itemA), end(q.itemB)), label: `${formatDuration(res.overlapYears)} together`, color: 'var(--good)', row: 2 });
      } else if (!res.overlaps) {
        const gapA = a1 < b0 ? a1 : b1;
        const gapB = a1 < b0 ? b0 : a0;
        spans.push({ a: gapA, b: gapB, label: `${formatDuration(res.gapYears)} apart`, color: 'var(--miss)', row: 2 });
      }
    }
    let years = [...items.flatMap((it) => [getItemSpan(it)[0], end(it)])];
    if (q.kind === 'overlap') {
      // When one span dwarfs the other (a pyramid that still stands), frame the short one and what links them.
      const [a0, a1] = [getItemSpan(q.itemA)[0], end(q.itemA)];
      const [b0, b1] = [getItemSpan(q.itemB)[0], end(q.itemB)];
      const la = a1 - a0;
      const lb = b1 - b0;
      const [s0, s1, l0, l1] = la <= lb ? [a0, a1, b0, b1] : [b0, b1, a0, a1];
      const short = Math.max(1, s1 - s0);
      if (Math.max(la, lb) > 4 * short + 50) {
        const pad = Math.max(30, short * 0.8);
        const lo = Math.min(s0, Math.max(l0, s0 - pad * 3));
        const hi = Math.max(s1, Math.min(l1, s1 + pad * 3));
        years = [lo - pad, hi + pad];
      }
    }
    const [wa, wb] = frameYears(years, 20);
    tl = new Timeline({ window: [wa, wb], markers, spans, bars, rows: Math.max(spans.length + (q.kind === 'closer' ? 0 : 2), bars.length) });

    const verdictNode = el('div', { html: verdictHtml(correct ? 'right' : 'wrong', title, sub) });
    body.querySelector(':scope > .muted')?.remove();
    body.append(verdictNode, tl.el);

    // Learn more: one deep dive at a time, switchable.
    const learnSlot = el('div');
    const seg = el('div', { class: 'segmented', role: 'group', 'aria-label': 'Read about' });
    const show = (it: HistoricalItem, btn: HTMLButtonElement) => {
      seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      learnSlot.innerHTML = '';
      learnSlot.append(createLearn(it, { inline: true }));
    };
    items.forEach((it) => {
      const b = el('button', { type: 'button', 'aria-pressed': 'false', text: it.title });
      b.addEventListener('click', () => show(it, b));
      seg.append(b);
    });
    body.append(el('h2', { class: 'eyebrow learn-switch-label', text: 'Read more about' }), seg, learnSlot);
    show(items[0], seg.querySelector('button') as HTMLButtonElement);

    const last = index + 1 >= deck.length;
    ctx.actions.set([{ label: last ? 'See results' : 'Next question', icon: 'arrowRight', primary: true, onClick: () => void next() }]);
  }

  async function next() {
    ctx.actions.setDisabled(true);
    await scrollToTop();
    if (index + 1 >= deck.length) {
      showSummary();
      return;
    }
    index += 1;
    showQuestion(true);
  }

  function showSummary() {
    tl?.destroy();
    tl = null;
    const score = results.filter((r) => r.correct).length;
    root.innerHTML = '';
    head.setRight('');
    const list = el('div', { class: 'summary-list' });
    list.innerHTML = results
      .map((r) => {
        const other = r.q.kind === 'closer' ? (r.q.answer ? r.q.itemB : r.q.itemC) : r.q.itemB;
        const why = other ? `${r.q.kind === 'closer' ? 'Closer to' : r.q.answer ? 'Overlapped with' : 'Separate from'} ${other.title}` : '';
        return `<div class="summary-row"><span class="dot ${r.correct ? 'is-right' : 'is-wrong'}" aria-label="${r.correct ? 'Right' : 'Wrong'}"></span>${relatedHtml(r.q.itemA, why)}</div>`;
      })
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
        el('div', {}, el('div', { class: 'summary-score', text: `${score} / ${deck.length}` }), el('p', { class: 'muted', text: 'answered correctly' })),
        el('p', { class: 'start-lead', text: 'Tap any of them to read its story.' }),
        list
      )
    );
    ctx.actions.set([{ label: 'Play again', icon: 'refresh', primary: true, onClick: () => void scrollToTop().then(newGame) }]);
  }

  newGame();
  return { destroy: () => tl?.destroy() };
}
