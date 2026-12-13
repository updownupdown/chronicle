import type { HistoricalItem } from '../types';
import { buildOverlapRound, checkOverlap, getItemSpan, ITEM_BY_ID, type OverlapQuestion } from '../data/catalog';
import { animate, el, escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { noteGame } from '../lib/gameStats';
import { formatDuration, formatRangeDate, formatYear, NOW_YEAR, yearsBetween } from '../lib/time';
import { relatedHtml } from '../components/card';
import { icon } from '../components/icons';
import { CAT_COLOR, openLearnSheet, timelineNames } from '../components/learn';
import { learnMore } from './kit';
import { frameYears, Timeline, type TimelineBar, type TimelineMarker, type TimelineSpan } from '../components/timeline';
import type { ModeContext, ModeHandle } from '../components/shell';
import { modeHead, scrollToTop, verdictHtml } from './common';

const ROUNDS = 8;

interface Result {
  q: OverlapQuestion;
  correct: boolean;
}

function promptFor(q: OverlapQuestion): string {
  if (q.curated) return q.prompt;
  if (q.kind === 'closer') return 'Which is it closer to in time?';
  if (q.itemA.category === 'Person' && q.itemB.category === 'Person') return 'Were they alive at the same time?';
  return 'Did they overlap in time?';
}

/** A photo card with its name on the picture. After the answer, its date shows and a tap opens the look-up. */
function photoCard(item: HistoricalItem, side: 'left' | 'right' | 'solo'): HTMLButtonElement {
  const b = el('button', {
    type: 'button',
    class: `photo-card side-${side}`,
    'data-item': item.id,
    html: `${artHtml(item, { alt: false })}<span class="photo-fade"></span><span class="photo-text"><span class="photo-date" hidden></span><span class="photo-name">${escapeHtml(item.title)}</span></span>`,
  });
  b.setAttribute('aria-label', item.title);
  return b;
}

function showDate(c: HTMLElement, item: HistoricalItem, state: 'right' | 'wrong' | null) {
  const d = c.querySelector<HTMLElement>('.photo-date');
  if (d) {
    d.hidden = false;
    d.className = `photo-date fade-in${state ? ` is-${state}` : ''}`;
    d.innerHTML = `${state ? icon(state === 'right' ? 'check' : 'cross', 13) : ''}<span>${escapeHtml(formatRangeDate(item))}</span>`;
  }
  c.classList.add('is-open');
  c.classList.toggle('is-right', state === 'right');
  c.classList.toggle('is-wrong', state === 'wrong');
  c.setAttribute('aria-label', `${item.title}, ${formatRangeDate(item)}. Read about it.`);
}


function answerTiles(q: OverlapQuestion): { yesSub: string; noSub: string } {
  if (q.itemA.category === 'Person' && q.itemB.category === 'Person') return { yesSub: 'Their lives overlapped', noSub: 'Their lives never met' };
  return { yesSub: 'They shared some years', noSub: 'Years apart' };
}

function end(item: HistoricalItem): number {
  return Math.min(NOW_YEAR, getItemSpan(item)[1]);
}

export function mountOverlap(ctx: ModeContext): ModeHandle {
  let deck: OverlapQuestion[] = [];
  let index = 0;
  let results: Result[] = [];
  let answered = false;
  let tl: Timeline | null = null;

  const root = el('div', { class: 'stack' });
  ctx.stage.append(root);
  const head = modeHead('Overlap');

  function newGame() {
    deck = buildOverlapRound(ROUNDS);
    index = 0;
    results = [];
    showQuestion(false);
  }

  function setHead() {
    const right = results.filter((r) => r.correct).length;
    head.setProgress(`Question ${index + 1} of ${deck.length}`, (index + (answered ? 1 : 0)) / deck.length, right);
  }

  function showQuestion(animateIn: boolean) {
    const q = deck[index];
    answered = false;
    tl?.destroy();
    tl = null;
    root.innerHTML = '';
    setHead();
    const body = el('div', { class: 'stack' });
    body.append(el('p', { class: `question${q.curated ? ' is-long' : ''}`, text: promptFor(q) }));
    ctx.actions.set(null);

    const openCard = (e: Event) => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('.photo-card');
      if (!c || !c.classList.contains('is-open')) return false;
      const item = ITEM_BY_ID[c.dataset.item ?? ''];
      if (item) openLearnSheet(item);
      return true;
    };

    if (q.kind === 'closer' && q.itemC) {
      const anchor = photoCard(q.itemA, 'solo');
      anchor.classList.add('is-anchor');
      const pair = el('div', { class: 'photo-pair is-choice' });
      for (const [item, choice, side] of [[q.itemB, true, 'left'], [q.itemC, false, 'right']] as Array<[HistoricalItem, boolean, 'left' | 'right']>) {
        const c = photoCard(item, side);
        c.classList.add('is-pickable');
        c.setAttribute('aria-label', `Closer to ${item.title}`);
        c.addEventListener('click', (e) => {
          if (openCard(e)) return;
          answer(choice, pair, c);
        });
        pair.append(c);
      }
      anchor.addEventListener('click', openCard);
      body.append(anchor, pair);
    } else {
      const pair = el('div', { class: 'photo-pair' }, photoCard(q.itemA, 'left'), el('span', { class: 'pair-q', 'aria-hidden': 'true', text: '?' }), photoCard(q.itemB, 'right'));
      pair.addEventListener('click', openCard);
      const subs = answerTiles(q);
      // The two answers sit in the footer, under your thumb, with what each one means.
      body.append(pair, el('div', { class: 'answer-key', html: `<span>${icon('separate', 20)}${escapeHtml(subs.noSub)}</span><span>${icon('overlap', 20)}${escapeHtml(subs.yesSub)}</span>` }));
      ctx.actions.set([
        { label: 'No', icon: 'separate', onClick: () => answer(false, pair, null) },
        { label: 'Yes', icon: 'overlap', primary: true, onClick: () => answer(true, pair, null) },
      ]);
    }
    root.append(head.node, body);
    if (animateIn) {
      void animate(body, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], {
        duration: 300,
        easing: 'cubic-bezier(0.2,0.8,0.2,1)',
      });
    }
  }

  function answer(choice: boolean, pair: HTMLElement, picked: HTMLElement | null) {
    if (answered) return;
    answered = true;
    const q = deck[index];
    const correct = choice === q.answer;
    results.push({ q, correct });
    setHead();

    const body = root.lastElementChild as HTMLElement;
    const items = q.kind === 'closer' && q.itemC ? [q.itemA, q.itemB, q.itemC] : [q.itemA, q.itemB];
    const cards = [...body.querySelectorAll<HTMLElement>('.photo-card')];
    cards.forEach((c) => {
      const item = ITEM_BY_ID[c.dataset.item ?? ''];
      if (!item) return;
      c.classList.remove('is-pickable');
      let state: 'right' | 'wrong' | null = null;
      if (q.kind === 'closer' && q.itemC) {
        // Your pick shows right or wrong; the right answer always shows green.
        const near = q.answer ? q.itemB : q.itemC;
        if (c === picked) state = correct ? 'right' : 'wrong';
        else if (item.id === near.id) state = 'right';
      }
      showDate(c, item, state);
    });
    pair.classList.add('is-answered');
    // The tile you chose shows whether it was right; the other steps back.
    body.querySelector('.answer-key')?.remove();

    // Verdict
    let title: string;
    let sub: string;
    const spans: TimelineSpan[] = [];
    const bars: TimelineBar[] = [];
    const markers: TimelineMarker[] = [];
    if (q.kind === 'closer' && q.itemC) {
      const near = q.answer ? q.itemB : q.itemC;
      const far = q.answer ? q.itemC : q.itemB;
      const dNear = yearsBetween(q.itemA.year, near.year);
      const dFar = yearsBetween(q.itemA.year, far.year);
      title = correct ? `Yes, closer to ${near.title}` : `It's closer to ${near.title}`;
      sub = `${formatDuration(dNear)} from ${near.title}, ${formatDuration(dFar)} from ${far.title}.`;
      for (const it of items) markers.push({ year: it.year, color: CAT_COLOR[it.category], label: formatYear(it.year) });
      spans.push({ a: Math.min(q.itemA.year, near.year), b: Math.max(q.itemA.year, near.year), label: formatDuration(dNear), color: 'var(--good)', row: 0 });
      spans.push({ a: Math.min(q.itemA.year, far.year), b: Math.max(q.itemA.year, far.year), label: formatDuration(dFar), color: 'var(--ink-2)', row: 1 });
    } else {
      const res = checkOverlap(q.itemA, q.itemB);
      const both = q.itemA.category === 'Person' && q.itemB.category === 'Person';
      const [a0, a1] = getItemSpan(q.itemA);
      const [b0, b1] = getItemSpan(q.itemB);
      const oneIsSpan = a1 > a0 || b1 > b0;
      title = correct
        ? `${choice ? 'Yes' : 'No'}, you got it`
        : `Not quite: ${both ? (q.answer ? 'their lives overlapped' : 'their lives never met') : q.answer ? 'they overlapped in time' : 'they were years apart'}`;
      sub = res.overlaps
        ? res.overlapYears === 0
          ? oneIsSpan
            ? 'It happened during that time.'
            : 'They share the same year.'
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
    body.append(verdictNode, tl.el);

    // Learn more: one deep dive at a time, switchable.
    body.append(learnMore(items));

    const last = index + 1 >= deck.length;
    ctx.actions.set([{ label: last ? 'See results' : 'Next question', icon: 'arrowRight', dark: true, onClick: () => void next() }]);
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
    noteGame('overlap', score);
    root.innerHTML = '';
    head.hide();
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
      el(
        'div',
        { class: 'start fade-in' },
        el('div', { class: 'summary-head' }, el('div', { class: 'summary-score', text: `${score} of ${deck.length}` }), el('p', { class: 'muted', text: 'answered correctly' })),
        list
      )
    );
    ctx.actions.set([{ label: 'Play again', icon: 'refresh', primary: true, onClick: () => void scrollToTop().then(newGame) }]);
  }

  newGame();
  return { destroy: () => tl?.destroy() };
}
