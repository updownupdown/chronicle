import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { artHtml, preloadArt } from '../lib/art';
import { clearlyApart, dateRange } from '../lib/fair';
import { dealFrom, fame } from '../lib/familiarity';
import { keepRound, keptRound } from '../lib/rounds';
import { formatAnchorDate, formatDuration, formatYearShort, randomShuffle, yearsBetween } from '../lib/time';
import type { ModeContext, ModeHandle } from '../components/shell';
import { showVerdict, verdictHtml, lastCategory, poolFor } from './common';
import { answered, finishGame, gameFrame, learnMore, nextButton, plural, showFact, type SummaryRow } from './kit';
import { nameFact, chancesHtml } from './play';
import { icon } from '../components/icons';

const CHANCES = 3;

/** How far apart the next card may be: wide at first, closer as you get more right. */
function windowFor(count: number): number {
  return Math.max(25, Math.round(700 / (1 + count * 0.35)));
}

/** "Within 300 years of each other", rounded up so it is always true and never gives the gap away. */
function stakeFor(a: HistoricalItem, b: HistoricalItem): string {
  const [a0, a1] = dateRange(a);
  const [b0, b1] = dateRange(b);
  const most = Math.max(a1, b1) - Math.min(a0, b0);
  const step = [25, 50, 100, 200, 300, 500, 700, 1000, 2000, 3000, 5000, 10000].find((s) => s >= most);
  return step ? `They are within ${step.toLocaleString()} years of each other.` : 'They are a very long way apart.';
}

function photo(item: HistoricalItem, dated: boolean, state: '' | 'is-right' | 'is-wrong' = ''): string {
  return `<button type="button" class="ba-card ${state}"${dated ? ` data-learn="${item.id}"` : ''} aria-label="${escapeHtml(item.title)}${dated ? `, ${escapeHtml(formatAnchorDate(item))}` : ''}">
    <span class="ba-art">${artHtml(item, { alt: false })}</span><span class="photo-fade"></span>
    <span class="ba-text">${dated ? `<span class="ba-date">${escapeHtml(formatAnchorDate(item))}</span>` : ''}<span class="ba-name">${escapeHtml(item.title)}</span></span>
  </button>`;
}

interface State {
  anchor: HistoricalItem;
  next: HistoricalItem | null;
  score: number;
  left: number;
  used: HistoricalItem[];
  rows: SummaryRow[];
  /** Missed cards being tried again. Null in an ordinary game. */
  queue: HistoricalItem[] | null;
}

export function mountBeforeAfter(ctx: ModeContext): ModeHandle {
  const cat = lastCategory('beforeafter');
  const pool = poolFor(cat);
  const frame = gameFrame(ctx, 'Before or after');
  let s!: State;

  const setHead = () => {
    const done = s.queue ? s.rows.length / Math.max(1, s.rows.length + s.queue.length + (s.next ? 1 : 0)) : s.rows.length % 10 / 10;
    frame.head.setProgress(s.queue ? 'Trying again' : `Card ${s.rows.length + (s.next ? 1 : 0)}`, done, s.score);
    const right = frame.head.node.querySelector('.progress-right')!;
    right.innerHTML = s.queue ? `${s.score} right` : `${s.score} right${chancesHtml(s.left, CHANCES)}`;
    frame.head.node.classList.toggle('is-open-ended', !s.queue);
  };

  /** A card near enough in time to be a question, and never one whose dates could go either way. */
  const draw = (): HistoricalItem | null => {
    if (s.queue) return s.queue.shift() ?? null;
    const used = new Set(s.used.map((i) => i.id));
    const free = pool.filter((i) => !used.has(i.id) && clearlyApart(i, s.anchor));
    const w = windowFor(s.score);
    const near = free.filter((i) => Math.abs(i.year - s.anchor.year) <= w);
    return dealFrom(near.length >= 3 ? near : free, 1, 'beforeafter')[0] ?? null;
  };

  /** Something well known to start from, or to compare a replayed card with. */
  const anchorFor = (item?: HistoricalItem): HistoricalItem => {
    const known = pool.filter((i) => fame(i) === 1 && i.id !== item?.id && (!item || clearlyApart(i, item)));
    const near = item ? known.filter((i) => Math.abs(i.year - item.year) <= 300) : known;
    return randomShuffle(near.length ? near : known.length ? known : pool.filter((i) => i.id !== item?.id))[0];
  };

  const keep = () => keepRound('beforeafter', cat, s);

  const newGame = (cards?: HistoricalItem[]) => {
    const queue = cards ? randomShuffle(cards) : null;
    s = { anchor: anchorFor(queue?.[0]), next: null, score: 0, left: CHANCES, used: [], rows: [], queue };
    s.used.push(s.anchor);
    s.next = draw();
    ask();
  };

  const finish = () =>
    finishGame(ctx, frame, {
      gameId: 'beforeafter',
      cat,
      score: s.score,
      max: s.queue ? s.rows.length : undefined,
      caption: s.queue ? 'right this time' : `${s.score === 1 ? 'card' : 'cards'} right before the third miss`,
      rows: s.rows,
      counts: !s.queue,
      onAgain: () => newGame(),
      onReplay: (items) => newGame(items),
    });

  /** Every card so far on one line, older on the left. */
  const runHtml = (latest?: HistoricalItem) => {
    const cards = [...s.used].sort((a, b) => a.year - b.year);
    return `<div class="run-head"><span>Older</span><span>Your cards so far</span><span>Newer</span></div>
      <div class="run-row">${cards
        .map((c) => {
          const missed = s.rows.some((r) => r.item === c && !r.ok);
          return `<button type="button" class="run-card${c === latest ? ' is-latest' : ''}${missed ? ' is-miss' : ''}" data-learn="${c.id}" aria-label="${escapeHtml(c.title)}, ${escapeHtml(formatAnchorDate(c))}. Read about it."><span class="run-art">${artHtml(c, { alt: false, small: true })}</span><span class="run-year">${escapeHtml(formatYearShort(c.year))}</span></button>`;
        })
        .join('')}</div>`;
  };
  const showRun = (latest?: HistoricalItem) => {
    const run = frame.body.querySelector<HTMLElement>('.run')!;
    run.hidden = s.used.length < 2;
    run.innerHTML = runHtml(latest);
    const row = run.querySelector<HTMLElement>('.run-row')!;
    const mine = row.querySelector<HTMLElement>('.is-latest');
    if (mine) row.scrollLeft = mine.offsetLeft - row.clientWidth / 2 + mine.offsetWidth / 2;
  };

  const ask = () => {
    const next = s.next;
    if (!next) {
      finish();
      return;
    }
    const { anchor } = s;
    keep();
    setHead();
    // The question sits on top, the new card below it, and dashed guides run from the card
    // down to the two places it could go on a slim line: earlier on the left, later on the right.
    frame.body.innerHTML = `
      <div class="ask-area ba-h">
        <p class="game-q">Earlier or later than <strong>${escapeHtml(anchor.title)}</strong>?<span class="q-stake">${stakeFor(anchor, next)}</span></p>
        <div class="ba-stage">
          <svg class="ba-guides" aria-hidden="true"></svg>
          <div class="ba-new fade-in">${photo(next, false)}</div>
          <div class="ba-line">
            <div class="ba-side is-earlier"><div class="ba-drop"><span class="ba-side-label">${icon('chevronLeft', 18)}Earlier</span></div></div>
            <div class="ba-anchor">${photo(anchor, true)}</div>
            <div class="ba-side is-later"><div class="ba-drop"><span class="ba-side-label">Later${icon('chevronRight', 18)}</span></div></div>
          </div>
        </div>
      </div>
      <section class="run" aria-label="Your cards so far"></section>
      <div class="learn-slot"></div>`;
    showRun(anchor);
    drawGuides();
    ctx.actions.set([
      { label: 'Earlier', icon: 'chevronLeft', primary: true, onClick: () => answer(true) },
      { label: 'Later', icon: 'chevronRight', primary: true, onClick: () => answer(false) },
    ]);
  };

  /** Dashed curves from the bottom of the new card to the top of each empty spot. */
  const drawGuides = () => {
    const stage = frame.body.querySelector<HTMLElement>('.ba-stage');
    const svg = stage?.querySelector<SVGSVGElement>('.ba-guides');
    const card = stage?.querySelector<HTMLElement>('.ba-new');
    if (!stage || !svg || !card) return;
    const box = stage.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    const x0 = c.left + c.width / 2 - box.left;
    const y0 = c.bottom - box.top;
    svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    svg.innerHTML = `<circle cx="${x0}" cy="${y0 + 3}" r="3"/>` + [...stage.querySelectorAll<HTMLElement>('.ba-drop')]
      .map((d) => {
        const r = d.getBoundingClientRect();
        const x1 = r.left + r.width / 2 - box.left;
        const y1 = r.top - box.top;
        const mid = (y0 + y1) / 2;
        return `<path d="M${x0} ${y0} C${x0} ${mid} ${x1} ${mid} ${x1} ${y1 - 4}"/><circle cx="${x1}" cy="${y1 - 3}" r="3"/>`;
      })
      .join('');
  };
  const onResize = () => drawGuides();
  window.addEventListener('resize', onResize);

  const answer = (saidBefore: boolean) => {
    const next = s.next!;
    const { anchor } = s;
    const isBefore = next.year < anchor.year;
    const ok = saidBefore === isBefore;
    const gap = yearsBetween(next.year, anchor.year);
    s.rows.push({ item: next, ok, note: `${formatDuration(gap)} ${isBefore ? 'before' : 'after'} ${anchor.title}` });
    s.used.push(next);
    if (ok) s.score++;
    else if (!s.queue) s.left--;
    answered('beforeafter', next, ok);
    // A dated copy of the card lands on the side where it belongs. The big card stays put,
    // so nothing above the line jumps or leaves an empty gap.
    const side = frame.body.querySelector(isBefore ? '.is-earlier .ba-drop' : '.is-later .ba-drop')!;
    side.innerHTML = photo(next, true, ok ? 'is-right' : 'is-wrong');
    side.classList.add('is-filled');
    frame.body.querySelector('.ba-guides')?.classList.add('is-done');
    side.firstElementChild?.classList.add('fade-in');
    const over = !s.queue && s.left === 0;
    const chances = s.queue || ok ? '' : over ? ' That was your last chance.' : ` ${plural(s.left, 'chance')} left.`;
    showVerdict(
      frame.body,
      verdictHtml(ok ? 'right' : 'wrong', ok ? `Right, ${isBefore ? 'earlier' : 'later'}` : `Not quite, it came ${isBefore ? 'earlier' : 'later'}`, `${formatDuration(gap)} apart.${chances}`)
    );
    showFact(frame.body, next);
    nameFact(frame.body, next);
    // The fact goes under the cards, so they stay where they were.
    const fact = frame.body.querySelector('.fact-card');
    if (fact) frame.body.querySelector('.ask-area')!.append(fact);
    showRun(next);
    frame.body.querySelector('.learn-slot')!.append(learnMore([next, anchor]));

    s.next = null;
    if (!over) {
      if (s.queue) {
        s.next = draw();
        if (s.next) s.anchor = anchorFor(s.next);
      } else {
        s.anchor = next;
        s.next = draw();
      }
    }
    setHead();
    keep();
    if (s.next) preloadArt([s.next, s.anchor]);
    nextButton(ctx, { last: !s.next, label: 'Next card', onNext: ask, onFinish: finish });
  };

  const kept = keptRound<State>('beforeafter', cat);
  if (kept?.anchor && Array.isArray(kept.used)) {
    s = kept;
    ask();
  } else newGame();
  return { destroy: () => window.removeEventListener('resize', onResize), onShow: drawGuides };
}
