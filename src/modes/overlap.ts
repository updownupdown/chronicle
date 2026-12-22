import type { HistoricalItem } from '../types';
import { ITEM_BY_ID } from '../data/catalog';
import {
  buildOverlapRound,
  checkOverlap,
  getItemSpan,
  livedAlongside,
  placedMeansYes,
  plainName,
  questionCards,
  type ChainQuestion,
  type CloserQuestion,
  type OverlapQuestion,
  type PlaceQuestion,
  type YesNoQuestion,
} from '../lib/overlap';
import { animate, el, escapeHtml } from '../lib/dom';
import { artHtml, preloadArt } from '../lib/art';
import { yearMiss } from '../lib/fair';
import { keepRound, keptRound } from '../lib/rounds';
import { halves, slack } from '../lib/score';
import { formatDuration, formatRangeDate, formatYear, formatYearShort, NOW_YEAR, yearsBetween } from '../lib/time';
import { icon } from '../components/icons';
import { CAT_COLOR, openLearnSheet, timelineNames } from '../components/learn';
import { frameYears, Timeline, type TimelineBar, type TimelineMarker, type TimelineSpan } from '../components/timeline';
import type { ModeContext, ModeHandle } from '../components/shell';
import { answered as noteAnswer, factFor, finishGame, gameFrame, learnMore, nextButton, type SummaryRow } from './kit';
import { nameFact } from './play';
import { verdictHtml } from './common';

type State = 'right' | 'near' | 'wrong';

/** A photo card with its name on the picture. After the answer, its date shows and a tap opens the look-up. */
function photoCard(item: HistoricalItem, side: 'left' | 'right' | 'solo', dated = false): HTMLButtonElement {
  const b = el('button', {
    type: 'button',
    class: `photo-card side-${side}`,
    'data-item': item.id,
    html: `${artHtml(item, { alt: false })}<span class="photo-fade"></span><span class="photo-text"><span class="photo-date" hidden></span><span class="photo-name">${escapeHtml(item.title)}</span></span>`,
  });
  b.setAttribute('aria-label', item.title);
  if (dated) {
    const d = b.querySelector<HTMLElement>('.photo-date')!;
    d.hidden = false;
    d.innerHTML = `<span>${escapeHtml(spanText(item))}</span>`;
    b.setAttribute('aria-label', `${item.title}, ${spanText(item)}`);
  }
  return b;
}

/** "1564 to 1616" */
function spanText(item: HistoricalItem): string {
  const [a, b] = getItemSpan(item);
  return a === b ? formatYear(a) : `${formatYear(a)} to ${b >= NOW_YEAR ? 'today' : formatYear(b)}`;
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

const bothPeople = (q: { a: HistoricalItem; b: HistoricalItem }) => q.a.category === 'Person' && q.b.category === 'Person';

/** Whole years someone had lived by a year; there is no year 0. */
const ageIn = (p: HistoricalItem, year: number) => yearsBetween(p.spanStart!, year);

/** A slider through the years two people shared, showing how old each one was. */
function agesPanel(a: HistoricalItem, b: HistoricalItem): HTMLElement {
  const [a0, a1] = getItemSpan(a);
  const [b0, b1] = getItemSpan(b);
  const from = Math.max(a0, b0);
  const to = Math.min(a1, b1);
  const lo = Math.min(a0, b0);
  const hi = Math.max(a1, b1);
  const pct = (y: number) => ((y - lo) / Math.max(1, hi - lo)) * 100;
  const bar = (p: HistoricalItem, s: number, e: number) =>
    `<div class="ages-row"><span class="ages-name">${escapeHtml(plainName(p))}</span><span class="ages-track"><i style="left:${pct(s)}%;width:${pct(e) - pct(s)}%"></i></span></div>`;
  const node = el('div', { class: 'ages fade-in' });
  node.innerHTML = `
    <div class="ages-pair">
      ${[a, b].map((p, k) => `<div class="ages-one"><strong data-age="${k}"></strong><span>${escapeHtml(plainName(p))}</span></div>`).join('')}
    </div>
    <label class="ages-slide"><span>How old were they in <strong data-year></strong>?</span>
      <input type="range" class="apart-range" min="${from}" max="${to}" step="1" value="${Math.round((from + to) / 2)}" />
      <span class="ages-ends"><span>${escapeHtml(formatYear(from))}</span><span>${escapeHtml(formatYear(to))}</span></span>
    </label>
    <div class="ages-bars" aria-hidden="true">${bar(a, a0, a1)}${bar(b, b0, b1)}<span class="ages-lines"><i></i></span></div>`;
  const input = node.querySelector('input')!;
  const show = () => {
    const y = Number(input.value) || 1;
    node.querySelector('[data-year]')!.textContent = formatYear(y);
    [a, b].forEach((p, k) => (node.querySelector(`[data-age="${k}"]`)!.textContent = String(ageIn(p, y))));
    input.style.setProperty('--fill', `${((Number(input.value) - from) / Math.max(1, to - from)) * 100}%`);
    input.setAttribute('aria-valuetext', `${formatYear(y)}: ${plainName(a)} was ${ageIn(a, y)}, ${plainName(b)} was ${ageIn(b, y)}`);
    node.querySelector<HTMLElement>('.ages-lines > i')!.style.left = `${pct(y)}%`;
  };
  input.addEventListener('input', show);
  show();
  return node;
}

export function mountOverlap(ctx: ModeContext): ModeHandle {
  const frame = gameFrame(ctx, 'Overlap');
  let deck: OverlapQuestion[] = [];
  let i = 0;
  let rows: SummaryRow[] = [];
  let tl: Timeline | null = null;
  let done = false;

  const points = () => rows.reduce((s, r) => s + (r.ok ? 1 : r.near ? 0.5 : 0), 0);
  const keep = (at: number) => keepRound('overlap', 'all', { deck, i: at, rows });

  const newGame = () => {
    deck = buildOverlapRound();
    i = 0;
    rows = [];
    ask(false);
  };

  const setHead = (n: number) => {
    frame.head.setProgress(`Question ${i + 1} of ${deck.length}`, n / deck.length, 0);
    frame.head.node.querySelector('.progress-right')!.textContent = `${halves(points())} right`;
  };

  let body = el('div', { class: 'stack overlap' });

  const ask = (animateIn: boolean) => {
    const q = deck[i];
    done = false;
    tl?.destroy();
    tl = null;
    keep(i);
    setHead(i);
    if (deck[i + 1]) preloadArt(questionCards(deck[i + 1]));
    body = el('div', { class: 'stack overlap' }, el('p', { class: 'question is-long', text: q.kind === 'chain' ? 'Who could have met both of them?' : q.prompt }), el('div', { class: 'verdict-slot' }));
    // After the answer, a tap on a picture opens its story.
    body.addEventListener('click', (e) => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('.photo-card.is-open, .chain-card.is-open');
      const item = c ? ITEM_BY_ID[c.dataset.item ?? ''] : null;
      if (item && done) openLearnSheet(item);
    });
    ctx.actions.set(null);
    frame.body.innerHTML = '';
    frame.body.append(body, el('div', { class: 'learn-slot' }));
    if (q.kind === 'yesno') askYesNo(q);
    else if (q.kind === 'closer') askCloser(q);
    else if (q.kind === 'place') askPlace(q);
    else askChain(q);
    if (animateIn) void animate(body, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(0.2,0.8,0.2,1)' });
  };

  /** Everything after an answer that is the same for each kind of question. */
  const settle = (state: State, title: string, sub: string, row: { item: HistoricalItem; note: string }, chart: Node | null, cards: HistoricalItem[]) => {
    done = true;
    rows.push({ item: row.item, ok: state === 'right', near: state === 'near', note: row.note });
    noteAnswer('overlap', row.item, state === 'right', state === 'near');
    setHead(i + 1);
    keep(i + 1);
    const learn = frame.body.querySelector('.learn-slot')!;
    // One panel under the pictures: the verdict, the fact, and the two lives or times drawn to scale.
    const panel = el('div', { class: 'answer-panel', html: verdictHtml(state, title, sub) });
    panel.append(factFor(row.item));
    if (chart) panel.append(chart);
    body.classList.add('is-answered');
    body.append(panel);
    nameFact(body, row.item);
    learn.append(learnMore(cards));
    nextButton(ctx, {
      last: i + 1 >= deck.length,
      label: 'Next question',
      onNext: () => {
        i += 1;
        ask(true);
      },
      onFinish: finish,
    });
  };

  const openCards = (items: HistoricalItem[], states: Record<string, 'right' | 'wrong' | null> = {}) =>
    body.querySelectorAll<HTMLElement>('.photo-card').forEach((c) => {
      const item = items.find((x) => x.id === c.dataset.item);
      if (item) showDate(c, item, states[item.id] ?? null);
    });

  /** Bars for spans and triangles for single years, with what they share or what lies between. */
  const spanChart = (a: HistoricalItem, b: HistoricalItem): HTMLElement => {
    const res = checkOverlap(a, b);
    const bars: TimelineBar[] = [];
    const markers: TimelineMarker[] = [];
    const spans: TimelineSpan[] = [];
    const [a0, a1] = getItemSpan(a);
    const [b0, b1] = getItemSpan(b);
    [a, b].forEach((it, row) => {
      const [s, e] = getItemSpan(it);
      if (e > s) bars.push({ a: s, b: e, color: CAT_COLOR[it.category], names: timelineNames(it), row });
      else {
        markers.push({ year: s, color: CAT_COLOR[it.category], label: formatYear(s) });
        bars.push({ a: s - 0.5, b: s + 0.5, color: CAT_COLOR[it.category], names: [''], row });
      }
    });
    if (res.overlaps && res.overlapYears > 0) spans.push({ a: Math.max(a0, b0), b: Math.min(a1, b1), label: `${formatDuration(res.overlapYears)} together`, color: 'var(--good)', row: 2 });
    else if (!res.overlaps) spans.push({ a: a1 < b0 ? a1 : b1, b: a1 < b0 ? b0 : a0, label: `${formatDuration(res.gapYears)} apart`, color: 'var(--miss)', row: 2 });
    // When one span dwarfs the other (a pyramid that still stands), frame the short one and what links them.
    let years = [a0, a1, b0, b1];
    const [s0, s1, l0, l1] = a1 - a0 <= b1 - b0 ? [a0, a1, b0, b1] : [b0, b1, a0, a1];
    const short = Math.max(1, s1 - s0);
    if (l1 - l0 > 4 * short + 50) {
      const pad = Math.max(30, short * 0.8);
      years = [Math.min(s0, Math.max(l0, s0 - pad * 3)) - pad, Math.max(s1, Math.min(l1, s1 + pad * 3)) + pad];
    }
    tl = new Timeline({ window: frameYears(years, 20), markers, spans, bars, rows: 3 });
    return tl.el;
  };

  // ------------------------------------------------------------ yes or no

  const askYesNo = (q: YesNoQuestion) => {
    body.append(el('div', { class: 'photo-pair' }, photoCard(q.a, 'left'), el('span', { class: 'pair-q', 'aria-hidden': 'true', text: '?' }), photoCard(q.b, 'right')));
    ctx.actions.set([
      { label: 'No', icon: 'separate', onClick: () => answerYesNo(q, false) },
      { label: 'Yes', icon: 'overlap', primary: true, onClick: () => answerYesNo(q, true) },
    ]);
  };

  const answerYesNo = (q: YesNoQuestion, said: boolean) => {
    if (done) return;
    const ok = said === q.answer;
    const res = checkOverlap(q.a, q.b);
    openCards([q.a, q.b]);
    body.querySelector('.photo-pair')!.classList.add('is-answered');
    const people = bothPeople(q);
    const title = q.answer
      ? res.overlapYears === 0
        ? 'Yes, in the same year'
        : `Yes, ${people ? 'their lives overlapped' : 'they overlapped'} for ${formatDuration(res.overlapYears)}`
      : `No, ${formatDuration(res.gapYears)} separate them`;
    const [first, second] = getItemSpan(q.a)[0] <= getItemSpan(q.b)[0] ? [q.a, q.b] : [q.b, q.a];
    const sub = q.answer ? '' : `${plainName(first)} ${first.category === 'Person' ? 'died' : 'ended'} in ${formatYear(getItemSpan(first)[1])}, before ${plainName(second)} ${second.category === 'Person' ? 'was born' : 'began'} in ${formatYear(getItemSpan(second)[0])}.`;
    const chart = q.answer && people && res.overlapYears >= 8 ? agesPanel(q.a, q.b) : spanChart(q.a, q.b);
    settle(ok ? 'right' : 'wrong', title, `${ok ? '' : `You said ${said ? 'yes' : 'no'}. `}${sub}`.trim(), { item: q.a, note: `${q.answer ? 'Overlapped with' : 'Separate from'} ${plainName(q.b)}` }, chart, [q.a, q.b]);
  };

  // ------------------------------------------------------------ closer to which

  const askCloser = (q: CloserQuestion) => {
    const anchor = photoCard(q.a, 'solo');
    anchor.classList.add('is-anchor');
    const pair = el('div', { class: 'photo-pair is-choice' });
    for (const [item, choice, side] of [[q.b, true, 'left'], [q.c, false, 'right']] as Array<[HistoricalItem, boolean, 'left' | 'right']>) {
      const c = photoCard(item, side);
      c.classList.add('is-pickable');
      c.setAttribute('aria-label', `Closer to ${item.title}`);
      c.addEventListener('click', (e) => {
        if (done) return;
        e.stopPropagation();
        answerCloser(q, choice);
      });
      pair.append(c);
    }
    body.append(anchor, pair);
  };

  const answerCloser = (q: CloserQuestion, choice: boolean) => {
    const ok = choice === q.answer;
    const near = q.answer ? q.b : q.c;
    const far = q.answer ? q.c : q.b;
    openCards([q.a, q.b, q.c], { [near.id]: 'right', ...(ok ? {} : { [far.id]: 'wrong' }) });
    body.querySelector('.photo-pair')!.classList.add('is-answered');
    body.querySelectorAll('.is-pickable').forEach((c) => c.classList.remove('is-pickable'));
    const dNear = formatDuration(yearsBetween(q.a.year, near.year));
    const dFar = formatDuration(yearsBetween(q.a.year, far.year));
    const range = (x: HistoricalItem, label: string, color: string, row: number): TimelineSpan => ({ a: Math.min(q.a.year, x.year), b: Math.max(q.a.year, x.year), label, color, row });
    tl = new Timeline({
      window: frameYears([q.a.year, near.year, far.year], 20),
      markers: [q.a, q.b, q.c].map((it) => ({ year: it.year, color: CAT_COLOR[it.category], label: formatYear(it.year) })),
      spans: [range(near, dNear, 'var(--good)', 0), range(far, dFar, 'var(--ink-2)', 1)],
      rows: 2,
    });
    settle(ok ? 'right' : 'wrong', ok ? `Yes, closer to ${plainName(near)}` : `It’s closer to ${plainName(near)}`, `${dNear} from ${plainName(near)}, ${dFar} from ${plainName(far)}.`, { item: q.a, note: `Closer to ${plainName(near)}` }, tl.el, [q.a, near, far]);
  };

  // ------------------------------------------------------------ put it on the timeline

  const askPlace = (q: PlaceQuestion) => {
    body.append(el('div', { class: 'photo-pair is-place' }, photoCard(q.span, 'left', true), photoCard(q.item, 'right')));
    const [s0, s1] = getItemSpan(q.span);
    const len = s1 - s0;
    const off = q.item.year < s0 ? s0 - q.item.year : q.item.year > s1 ? q.item.year - s1 : 0;
    // The same room on both sides, so the edges never hint at the answer.
    const pad = Math.max(60, len * 0.6, off * 1.35);
    const lo = Math.round(s0 - pad);
    const hi = Math.min(NOW_YEAR, Math.round(s1 + pad));
    const at = (y: number) => ((y - lo) / (hi - lo)) * 100;
    let year: number | null = null;
    const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => (hi - lo) / s <= 5) ?? 1000;
    const ticks: number[] = [];
    for (let y = Math.ceil(lo / step) * step; y <= hi; y += step) if (at(y) > 6 && at(y) < 94) ticks.push(y);
    const board = el('div', { class: 'placer', tabindex: '0', role: 'slider', 'aria-label': `The year for ${plainName(q.item)}`, 'aria-valuemin': String(lo), 'aria-valuemax': String(hi) });
    board.innerHTML = `
      <span class="placer-chip"><span class="placer-art">${artHtml(q.item, { alt: false })}</span><strong>?</strong></span>
      <span class="placer-stem"></span>
      <span class="placer-bar" style="left:${at(s0)}%;width:${at(s1) - at(s0)}%"><span>${escapeHtml(plainName(q.span))}</span></span>
      <span class="placer-axis"></span>
      ${ticks.map((y) => `<span class="placer-tick" style="left:${at(y)}%">${escapeHtml(formatYearShort(y || 1))}</span>`).join('')}`;
    const said = el('p', { class: 'placer-said', 'aria-live': 'polite', text: 'Drag it to the year you think it goes.' });
    body.append(el('div', { class: 'placer-wrap' }, board, said));
    const chip = board.querySelector<HTMLElement>('.placer-chip')!;
    const stem = board.querySelector<HTMLElement>('.placer-stem')!;
    const put = (y: number) => {
      year = Math.max(lo, Math.min(hi, Math.round(y))) || 1;
      board.classList.add('is-set');
      const x = (at(year) / 100) * board.clientWidth;
      const half = chip.offsetWidth / 2;
      chip.style.left = `${Math.max(half, Math.min(board.clientWidth - half, x))}px`;
      stem.style.left = `${x}px`;
      chip.querySelector('strong')!.textContent = formatYear(year);
      const yes = placedMeansYes(q, year);
      said.textContent = `At ${formatYear(year)}, your answer is ${yes ? 'yes' : 'no'}.`;
      board.setAttribute('aria-valuenow', String(year));
      board.setAttribute('aria-valuetext', `${formatYear(year)}, so ${yes ? 'yes' : 'no'}`);
      ctx.actions.setLabel(0, `Lock in ${yes ? 'yes' : 'no'}, ${formatYear(year)}`);
      ctx.actions.setEnabled(0, true);
    };
    const from = (e: PointerEvent) => {
      const r = board.getBoundingClientRect();
      put(lo + ((e.clientX - r.left) / r.width) * (hi - lo));
    };
    let id: number | null = null;
    board.addEventListener('pointerdown', (e) => {
      if (done) return;
      id = e.pointerId;
      board.setPointerCapture(e.pointerId);
      e.preventDefault();
      board.focus({ preventScroll: true });
      from(e);
    });
    board.addEventListener('pointermove', (e) => {
      if (e.pointerId === id && !done) from(e);
    });
    const end = () => (id = null);
    board.addEventListener('pointerup', end);
    board.addEventListener('pointercancel', end);
    board.addEventListener('keydown', (e) => {
      const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -step, PageUp: step }[e.key];
      if (!by || done) return;
      e.preventDefault();
      const next = (year ?? Math.round((lo + hi) / 2)) + by * (e.shiftKey ? 10 : 1);
      put(next === 0 ? Math.sign(by) : next);
    });
    ctx.actions.set([{ label: 'Lock in', icon: 'check', primary: true, disabled: true, onClick: () => year !== null && answerPlace(q, year) }]);
  };

  const answerPlace = (q: PlaceQuestion, year: number) => {
    if (done) return;
    const yes = placedMeansYes(q, year);
    const miss = yearMiss(q.item, year);
    const state: State = yes === q.answer ? 'right' : miss <= slack(q.item.year) ? 'near' : 'wrong';
    openCards([q.span, q.item]);
    body.querySelector('.placer-wrap')?.remove();
    const [s0, s1] = getItemSpan(q.span);
    const when = q.answer
      ? `${plainName(q.item)}: ${formatYear(q.item.year)}.`
      : `${plainName(q.item)}: ${formatYear(q.item.year)}, ${formatDuration(yearsBetween(q.item.year, q.item.year < s0 ? s0 : s1))} ${q.span.category === 'Person' ? (q.item.year < s0 ? `before ${plainName(q.span)} was born` : `after ${plainName(q.span)} died`) : q.item.year < s0 ? 'before it began' : 'after it ended'}.`;
    const by = miss === 0 ? 'You placed it spot on.' : `You were ${formatDuration(miss)} out.`;
    settle(state, state === 'near' ? `${q.answer ? 'Yes' : 'No'}, but you were close: half a point` : q.answer ? 'Yes' : q.item.year < s0 ? 'No, it came before' : 'No, it came after', `${when} ${by}`, { item: q.item, note: `${formatYear(q.item.year)}. You said ${formatYear(year)}.` }, spanChart(q.span, q.stays ? { ...q.item, spanEnd: q.item.year } : q.item), [q.item, q.span]);
  };

  // ------------------------------------------------------------ handshakes

  const askChain = (q: ChainQuestion) => {
    let chosen: HistoricalItem | null = null;
    const end = (p: HistoricalItem) =>
      `<span class="chain-art">${artHtml(p, { alt: false })}</span><span class="chain-text"><strong>${escapeHtml(plainName(p))}</strong><span>${escapeHtml(spanText(p))}</span></span>`;
    const middle = el('div', { class: 'chain-card is-middle', html: '<span class="chain-text"><span>Pick someone who lived alongside both</span></span>' });
    // Older on top, as everywhere a list runs through time.
    const chain = el('div', { class: 'chain' }, el('div', { class: 'chain-card', 'data-item': q.a.id, html: end(q.a) }), middle, el('div', { class: 'chain-card', 'data-item': q.b.id, html: end(q.b) }));
    const grid = el('div', { class: 'chain-grid' });
    for (const p of q.options) {
      const c = photoCard(p, 'solo');
      c.classList.add('is-pickable');
      c.setAttribute('aria-pressed', 'false');
      c.addEventListener('click', (e) => {
        if (done) return;
        e.stopPropagation();
        chosen = p;
        grid.querySelectorAll('.photo-card').forEach((x) => x.setAttribute('aria-pressed', String(x === c)));
        middle.classList.add('is-set');
        middle.dataset.item = p.id;
        middle.innerHTML = `<span class="chain-art">${artHtml(p, { alt: false })}</span><span class="chain-text"><strong>${escapeHtml(plainName(p))}</strong><span>Your pick</span></span>`;
        ctx.actions.setEnabled(0, true);
      });
      grid.append(c);
    }
    body.append(chain, grid);
    ctx.actions.set([{ label: 'Check the link', icon: 'link', primary: true, disabled: true, onClick: () => chosen && answerChain(q, chosen) }]);
  };

  const answerChain = (q: ChainQuestion, p: HistoricalItem) => {
    if (done) return;
    const works = (x: HistoricalItem) => livedAlongside(x, q.a) && livedAlongside(x, q.b);
    const ok = works(p);
    const good = q.options.filter(works);
    const link = ok ? p : good[0];
    // The chain is shown whole, with someone who does link the two; the other choices are done with.
    body.querySelector('.chain-grid')?.remove();
    const middle = body.querySelector<HTMLElement>('.chain-card.is-middle')!;
    middle.classList.add('is-set', 'is-right');
    middle.dataset.item = link.id;
    middle.innerHTML = `<span class="chain-art">${artHtml(link, { alt: false })}</span><span class="chain-text"><strong>${escapeHtml(plainName(link))}</strong><span>${escapeHtml(spanText(link))}</span></span>`;
    body.querySelectorAll('.chain-card').forEach((c) => c.classList.add('is-open'));
    const diedA = getItemSpan(q.a)[1];
    const bornB = getItemSpan(q.b)[0];
    const bridge = `${plainName(link)} was ${ageIn(link, diedA)} when ${plainName(q.a)} died and ${ageIn(link, bornB)} when ${plainName(q.b)} was born.`;
    const missed = [q.a, q.b].filter((x) => !checkOverlap(p, x).overlaps);
    const why = missed.length
      ? `${plainName(p)} missed ${missed.map((x) => `${plainName(x)} by ${formatDuration(checkOverlap(p, x).gapYears)}`).join(' and ')}. `
      : '';
    const list = [q.a, link, q.b];
    tl = new Timeline({
      window: frameYears(list.flatMap((x) => getItemSpan(x)), 20),
      bars: list.map((x, row) => ({ a: getItemSpan(x)[0], b: getItemSpan(x)[1], color: x === link ? 'var(--good)' : CAT_COLOR[x.category], names: timelineNames(x), row })),
      rows: 3,
    });
    settle(ok ? 'right' : 'wrong', ok ? 'Yes, they link up' : `Not ${plainName(p)}`, ok ? bridge : `${why}${bridge}`, { item: ok ? p : link, note: `Links ${plainName(q.a)} and ${plainName(q.b)}` }, tl.el, [link, q.a, q.b]);
  };

  const finish = () => {
    tl?.destroy();
    tl = null;
    finishGame(ctx, frame, { gameId: 'overlap', score: points(), scoreText: `${halves(points())} of ${deck.length}`, max: deck.length, caption: 'answered correctly', rows, onAgain: newGame });
  };

  const kept = keptRound<{ deck: OverlapQuestion[]; i: number; rows: SummaryRow[] }>('overlap', 'all');
  if (kept?.deck.length && kept.deck.every((q) => ['yesno', 'closer', 'place', 'chain'].includes(q.kind))) {
    ({ deck, i, rows } = kept);
    if (i < deck.length) ask(false);
    else finish();
  } else newGame();
  return { destroy: () => tl?.destroy() };
}
