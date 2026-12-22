import type { HistoricalItem } from '../types';
import { ITEM_BY_ID } from '../data/catalog';
import { escapeHtml, prefersReducedMotion } from '../lib/dom';
import { artHtml } from '../lib/art';
import { formatAnchorDate, formatDuration, formatYearShort, seededShuffle, yearsBetween } from '../lib/time';
import { addDays, allDays, DAILY_PAIRS, DAILY_TRIES, dayName, daySeed, FIRST_DAY, getDaily, saveDaily, type DailyDay } from '../lib/daily';
import { pickSix } from '../lib/daily-pick';
import { noteGame, todayKey } from '../lib/gameStats';
import { inOrder, pairsInOrder } from '../lib/score';
import { icon } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';
import { gameFrame, learnMore } from './kit';
import { timeEnd } from './play';
import { scrollToTop } from './common';

const cardsOf = (ids: string[]): HistoricalItem[] | null => {
  const cards = ids.map((id) => ITEM_BY_ID[id]);
  return cards.every(Boolean) ? cards : null;
};
const byYear = (cards: HistoricalItem[]) => [...cards].sort((a, b) => a.year - b.year);
/** Which places hold the right card. Two cards from the same year can stand in for each other. */
const inPlace = (order: HistoricalItem[]): boolean[] => {
  const right = byYear(order);
  return order.map((it, i) => it.year === right[i].year);
};

export function mountDailySix(ctx: ModeContext): ModeHandle {
  const frame = gameFrame(ctx, 'Daily six');
  /** The day on screen. It stays put past midnight, so a six is always saved under its own date. */
  let day: DailyDay = getDaily();
  let openedOn = todayKey();
  let order: HistoricalItem[] = [];
  let locked: boolean[] = [];
  /** True once a row has been moved, so a new day doesn't sweep the order away. */
  let touched = false;

  const open = (date: string) => {
    touched = false;
    day = getDaily(date);
    openedOn = todayKey();
    const last = day.tries.length ? cardsOf(day.tries[day.tries.length - 1]) : null;
    if (last && day.done) {
      showResult();
      return;
    }
    if (last) {
      order = last;
      locked = inPlace(last);
    } else {
      day = { date, tries: [], done: false, solved: false };
      const deck = pickSix(date);
      // The same shuffle for everyone on the day, and never already in order.
      order = seededShuffle(deck, daySeed(date) + 7);
      for (let k = 1; k < 8 && inPlace(order).filter(Boolean).length > 2; k++) order = seededShuffle(deck, daySeed(date) + 7 + k);
      locked = order.map(() => false);
    }
    ask();
  };

  // ------------------------------------------------------------ putting them in order

  const rowLabel = (it: HistoricalItem, i: number) =>
    locked[i] ? `${it.title}, ${formatAnchorDate(it)}, place ${i + 1} of 6. In the right place.` : `${it.title}, place ${i + 1} of 6. Drag, or use the arrow keys, to move it.`;

  const rowHtml = (it: HistoricalItem, i: number) => `<li class="six-row-item${locked[i] ? ' is-locked' : ''}" data-id="${it.id}" ${locked[i] ? `data-learn="${it.id}"` : 'tabindex="0"'} aria-label="${escapeHtml(rowLabel(it, i))}">
      <span class="six-thumb">${artHtml(it, { alt: false })}</span>
      <span class="six-row-text"><span class="six-name">${escapeHtml(it.title)}</span>${locked[i] ? `<span class="six-year">${escapeHtml(formatAnchorDate(it))}</span>` : ''}</span>
      ${locked[i] ? icon('lock', 18) : '<span class="six-grip" aria-hidden="true"><i></i><i></i><i></i></span>'}
    </li>`;

  const NUMBER = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];

  const ask = () => {
    const done = locked.filter(Boolean).length;
    const tryNo = day.tries.length + 1;
    frame.head.setProgress(dayName(day.date), done / 6, 0);
    const side = frame.head.node.querySelector('.progress-right')!;
    side.innerHTML = '';
    const past = document.createElement('button');
    past.type = 'button';
    past.className = 'text-btn';
    past.textContent = 'Past days';
    past.addEventListener('click', () => showDays());
    side.append(past);
    const title = tryNo === 1 ? 'Put them in order, oldest on top.' : done === 0 ? 'None in place yet. Move them around.' : `${NUMBER[done]} ${done === 1 ? 'is' : 'are'} right. Move the rest.`;
    frame.body.innerHTML = `
      <div class="ask-area">
        <h2 class="game-q">${title}</h2>
        <p class="six-tries"><span class="chances" aria-hidden="true">${Array.from({ length: DAILY_TRIES }, (_, k) => `<i class="${k < tryNo ? 'is-left' : ''}"></i>`).join('')}</span><span>Try ${tryNo} of ${DAILY_TRIES}</span></p>
        <div class="thumb-zone six-zone">
          ${timeEnd('older')}
          <ol class="six-list" aria-label="Your order, oldest on top">${order.map(rowHtml).join('')}</ol>
          ${timeEnd('newer')}
        </div>
      </div>`;
    sortable(frame.body.querySelector('.six-list') as HTMLElement);
    ctx.actions.set([{ label: tryNo === 1 ? 'Check order' : 'Check again', primary: true, onClick: check }]);
  };

  const syncOrder = (list: HTMLElement) => {
    touched = true;
    const rows = [...list.querySelectorAll<HTMLElement>('.six-row-item')];
    order = rows.map((li) => ITEM_BY_ID[li.dataset.id!]);
    rows.forEach((li, i) => li.setAttribute('aria-label', rowLabel(order[i], i)));
  };

  /** Swap two rows; everything between them stays, so locked cards keep their places. */
  const swap = (list: HTMLElement, a: HTMLElement, b: HTMLElement, held?: HTMLElement) => {
    const rows = [...list.children] as HTMLElement[];
    const before = new Map(rows.map((r) => [r, r.getBoundingClientRect().top]));
    const mark = document.createComment('');
    a.replaceWith(mark);
    b.replaceWith(a);
    mark.replaceWith(b);
    if (prefersReducedMotion()) return;
    for (const r of rows) {
      if (r === held) continue;
      const dy = (before.get(r) ?? 0) - r.getBoundingClientRect().top;
      if (Math.abs(dy) > 0.5) r.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(0.2,0.8,0.2,1)' });
    }
  };

  /** The next row up or down that can move. */
  const openRow = (li: HTMLElement, dir: -1 | 1): HTMLElement | null => {
    let n = (dir < 0 ? li.previousElementSibling : li.nextElementSibling) as HTMLElement | null;
    while (n?.classList.contains('is-locked')) n = (dir < 0 ? n.previousElementSibling : n.nextElementSibling) as HTMLElement | null;
    return n;
  };

  /** Drag a row up or down the list; arrow keys do the same one place at a time. */
  const sortable = (list: HTMLElement) => {
    let drag: { li: HTMLElement; id: number; startY: number; dy: number } | null = null;
    const middle = (n: HTMLElement) => n.offsetTop + n.offsetHeight / 2;
    list.addEventListener('pointerdown', (e) => {
      const li = (e.target as HTMLElement).closest('.six-row-item') as HTMLElement | null;
      if (!li || li.classList.contains('is-locked') || drag) return;
      e.preventDefault();
      li.focus({ preventScroll: true });
      // The list keeps the pointer: a row loses it when it is moved in the page.
      list.setPointerCapture(e.pointerId);
      drag = { li, id: e.pointerId, startY: e.clientY, dy: 0 };
      li.classList.add('is-dragging');
    });
    list.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { li } = drag;
      drag.dy = e.clientY - drag.startY;
      // One direction per move: turning back mid-loop could swap the same two rows for ever.
      const dir = drag.dy < 0 ? -1 : 1;
      while (Math.sign(drag.dy) === dir) {
        const other = openRow(li, dir);
        if (!other || Math.abs(drag.dy) < Math.abs(middle(other) - middle(li)) / 2 + 2) break;
        const from = li.offsetTop;
        swap(list, li, other, li);
        const moved = li.offsetTop - from;
        if (!moved) break;
        drag.startY += moved;
        drag.dy -= moved;
      }
      li.style.transform = `translateY(${drag.dy}px)`;
    });
    const end = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { li, dy } = drag;
      drag = null;
      li.classList.remove('is-dragging');
      li.style.transform = '';
      if (Math.abs(dy) > 0.5 && !prefersReducedMotion()) li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 160, easing: 'cubic-bezier(0.2,0.8,0.2,1)' });
      syncOrder(list);
    };
    list.addEventListener('pointerup', end);
    list.addEventListener('pointercancel', end);
    list.addEventListener('keydown', (e) => {
      const li = (e.target as HTMLElement).closest('.six-row-item') as HTMLElement | null;
      if (!li || li.classList.contains('is-locked') || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const other = openRow(li, e.key === 'ArrowUp' ? -1 : 1);
      if (!other) return;
      swap(list, li, other);
      li.focus();
      syncOrder(list);
    });
  };

  const check = () => {
    const now = inPlace(order);
    const solved = now.every(Boolean);
    const tries = [...day.tries, order.map((p) => p.id)];
    const done = solved || tries.length >= DAILY_TRIES;
    const pairs = day.pairs ?? pairsInOrder(order.map((p) => p.year));
    day = { date: day.date, tries, done, solved, pairs };
    saveDaily(day);
    locked = now;
    if (done) {
      noteGame('six', pairs);
      void scrollToTop().then(showResult);
      return;
    }
    ask();
  };

  // ------------------------------------------------------------ the result

  const firstTry = () => cardsOf(day.tries[0]) ?? [];
  const pairsOf = () => day.pairs ?? pairsInOrder(firstTry().map((p) => p.year));
  const solvedLine = () =>
    day.solved ? (day.tries.length === 1 ? 'Solved on the first try' : `Solved on try ${day.tries.length} of ${DAILY_TRIES}`) : `Not solved in ${day.tries.length === 1 ? 'one try' : `${day.tries.length} tries`}`;

  const daysButton = () => ({ label: 'Past days', icon: 'calendar' as const, onClick: () => showDays() });

  /** Which cards were out of place on the first try, in one sentence. */
  const outOfPlace = (first: HistoricalItem[]): string => {
    const keep = inOrder(first.map((p) => p.year));
    const moved = first.filter((_, i) => !keep[i]);
    if (!moved.length) return '';
    if (moved.length > 1) return `${NUMBER[moved.length]} cards were out of place on your first try.`;
    const [it] = moved;
    const i = first.indexOf(it);
    // The neighbour it was on the wrong side of.
    const before = first.slice(0, i).filter((p) => p.year > it.year);
    const other = before[0] ?? first.slice(i + 1).filter((p) => p.year < it.year).at(-1);
    return other
      ? `Only ${it.title} was out of place. It came ${formatDuration(yearsBetween(it.year, other.year))} ${it.year > other.year ? 'after' : 'before'} ${other.title}.`
      : `Only ${it.title} was out of place.`;
  };

  /** Your first order beside the right one, with a line from each card to where it belongs. */
  const compareHtml = (first: HistoricalItem[], right: HistoricalItem[]): string => {
    const keep = inOrder(first.map((p) => p.year));
    const ROW = 58;
    const cell = (it: HistoricalItem, text: string, off: boolean) =>
      `<button type="button" class="cmp-cell${off ? ' is-off' : ''}" data-learn="${it.id}" aria-label="${escapeHtml(`${it.title}, ${formatAnchorDate(it)}. Read about it.`)}"><span class="cmp-art">${artHtml(it, { alt: false })}</span><span class="cmp-text">${escapeHtml(text)}</span></button>`;
    const lines = first
      .map((it, i) => {
        const j = right.indexOf(it);
        const y0 = i * ROW + 25;
        const y1 = j * ROW + 25;
        return { off: !keep[i], d: `M0 ${y0} C50 ${y0} 50 ${y1} 100 ${y1}` };
      })
      .sort((a, b) => Number(a.off) - Number(b.off))
      .map((l) => `<path class="${l.off ? 'is-off' : ''}" d="${l.d}" vector-effect="non-scaling-stroke"/>`)
      .join('');
    return `<div class="cmp">
        <span class="cmp-head">Your order</span><span></span><span class="cmp-head">Right order</span>
        <div class="cmp-col">${first.map((it, i) => cell(it, formatYearShort(it.year), !keep[i])).join('')}</div>
        <svg class="cmp-lines" viewBox="0 0 100 ${ROW * 6 - 8}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
        <div class="cmp-col">${right.map((it) => cell(it, it.title, !keep[first.indexOf(it)])).join('')}</div>
      </div>`;
  };

  const headHtml = () => {
    const pairs = pairsOf();
    return `<div class="summary-head">
        <div class="summary-score">${pairs} of ${DAILY_PAIRS}</div>
        <div class="summary-aside">
          <p class="summary-caption">pairs right on your first try</p>
          <p class="best-line"><span>${escapeHtml(`${dayName(day.date)} · ${solvedLine()}`)}</span></p>
        </div>
      </div>`;
  };

  const showResult = () => {
    frame.head.hide();
    const first = firstTry();
    if (first.length !== 6) {
      // Cards from an old save that no longer exist: play the day again.
      day = { date: day.date, tries: [], done: false, solved: false };
      saveDaily(day);
      open(day.date);
      return;
    }
    const right = byYear(first);
    const note = outOfPlace(first);
    if (!note) {
      showScale(true);
      return;
    }
    frame.body.innerHTML = `<div class="six-result fade-in">
        ${headHtml()}
        <p class="six-note">${escapeHtml(note)}</p>
        ${timeEnd('older')}
        ${compareHtml(first, right)}
        ${timeEnd('newer')}
      </div>`;
    window.scrollTo({ top: 0 });
    ctx.actions.set([daysButton(), { label: 'See them in time', icon: 'arrowRight', primary: true, onClick: () => showScale(false) }]);
  };

  /** The six on one line, as far apart as they really were. Oldest at the top. */
  const showScale = (withHead: boolean) => {
    frame.head.hide();
    const cards = byYear(firstTry());
    const span = Math.max(1, cards[5].year - cards[0].year);
    const H = 470;
    const LABEL = 60;
    const at = cards.map((c) => 26 + ((c.year - cards[0].year) / span) * (H - 52));
    // Names keep clear of each other: push them down, then back up from the bottom edge.
    const rows = [...at];
    for (let i = 1; i < 6; i++) rows[i] = Math.max(rows[i], rows[i - 1] + LABEL);
    rows[5] = Math.min(rows[5], H - 26);
    for (let i = 4; i >= 0; i--) rows[i] = Math.min(rows[i], rows[i + 1] - LABEL);
    let g = 0;
    for (let i = 1; i < 5; i++) if (cards[i + 1].year - cards[i].year > cards[g + 1].year - cards[g].year) g = i;
    const gap = yearsBetween(cards[g].year, cards[g + 1].year);
    const more = gap > yearsBetween(cards[0].year, cards[5].year) / 2;
    const free = rows[g + 1] - rows[g] - LABEL;
    frame.body.innerHTML = `<div class="six-result fade-in">
        ${withHead ? headHtml() : ''}
        <h2 class="game-q">Your six, as far apart as they really were</h2>
        ${timeEnd('older')}
        <div class="scale" style="height:${H}px">
          <span class="scale-line" style="top:${at[0]}px;height:${at[5] - at[0]}px"></span>
          <span class="scale-gap" style="top:${at[g] + 5}px;height:${Math.max(4, at[g + 1] - at[g] - 10)}px"></span>
          <svg class="scale-links" width="60" height="${H}" aria-hidden="true">${cards.map((_, i) => `<path d="M6 ${at[i]} C36 ${at[i]} 24 ${rows[i]} 54 ${rows[i]}"/>`).join('')}</svg>
          ${cards.map((c, i) => `<span class="scale-dot" style="top:${at[i]}px"></span><button type="button" class="scale-row" style="top:${rows[i] - 26}px" data-learn="${c.id}"><span class="six-thumb">${artHtml(c, { alt: false })}</span><span class="six-row-text"><span class="six-name">${escapeHtml(c.title)}</span><span class="six-year">${escapeHtml(formatAnchorDate(c))}</span></span></button>`).join('')}
          ${free >= 46 ? `<p class="scale-note" style="top:${(rows[g] + rows[g + 1]) / 2 - 22}px"><strong>${escapeHtml(formatDuration(gap))}</strong> with none of the six</p>` : ''}
        </div>
        ${timeEnd('newer')}
        <p class="six-note">The longest gap is ${escapeHtml(formatDuration(gap))}, between ${escapeHtml(cards[g].title)} and ${escapeHtml(cards[g + 1].title)}.${more ? ' That is longer than all the other gaps put together.' : ''}</p>
      </div>`;
    frame.body.append(learnMore(cards));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const missed = lastMissed();
    ctx.actions.set([daysButton(), ...(missed ? [{ label: `Play ${dayName(missed)}`, icon: 'play' as const, primary: true, onClick: () => open(missed) }] : [])]);
  };

  // ------------------------------------------------------------ past days

  /** The latest day before today that was never finished. */
  const lastMissed = (): string | null => {
    const days = allDays();
    for (let d = addDays(todayKey(), -1), n = 0; d >= FIRST_DAY && n < 400; d = addDays(d, -1), n++) if (!days[d]?.done) return d;
    return null;
  };

  const showDays = (month = day.date.slice(0, 7)) => {
    frame.head.hide();
    const today = todayKey();
    const days = allDays();
    const [y, m] = month.split('-').map(Number);
    const count = new Date(y, m, 0).getDate();
    let startsOn = 0;
    try {
      const loc = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
      startsOn = ((loc.getWeekInfo?.() ?? loc.weekInfo)?.firstDay ?? 7) % 7;
    } catch {
      /* Sunday */
    }
    const lead = (new Date(y, m - 1, 1).getDay() - startsOn + 7) % 7;
    const wd = Array.from({ length: 7 }, (_, k) => new Date(2023, 0, 1 + ((startsOn + k) % 7)).toLocaleDateString(undefined, { weekday: 'narrow' }));
    let played = 0;
    let could = 0;
    const cells = Array.from({ length: count }, (_, k) => {
      const date = `${month}-${String(k + 1).padStart(2, '0')}`;
      const can = date >= FIRST_DAY && date <= today;
      if (!can) return `<span class="day is-off">${k + 1}</span>`;
      could++;
      const d = days[date];
      if (d?.done) played++;
      const first = d?.tries[0] ? cardsOf(d.tries[0]) : null;
      const pairs = d?.pairs ?? (first ? pairsInOrder(first.map((p) => p.year)) : 0);
      const tone = !d?.done ? 'is-open' : pairs === DAILY_PAIRS ? 'is-all' : pairs >= 11 ? 'is-most' : 'is-some';
      const said = !d?.done ? (d?.tries.length ? 'started' : 'not played') : `${pairs} of ${DAILY_PAIRS} pairs`;
      return `<button type="button" class="day ${tone}${date === today ? ' is-today' : ''}" data-day="${date}" aria-label="${escapeHtml(`${dayName(date)}, ${said}`)}">${k + 1}</button>`;
    }).join('');
    const prev = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}`;
    const next = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}`;
    const missed = lastMissed();
    frame.body.innerHTML = `<div class="six-days fade-in">
        <div class="days-head">
          <button type="button" class="round-btn" data-month="${prev}" aria-label="Month before" ${prev < FIRST_DAY.slice(0, 7) ? 'disabled' : ''}>${icon('chevronLeft', 20)}</button>
          <h2>${escapeHtml(new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}</h2>
          <button type="button" class="round-btn" data-month="${next}" aria-label="Month after" ${next > today.slice(0, 7) ? 'disabled' : ''}>${icon('chevronRight', 20)}</button>
        </div>
        <p class="muted days-count">${played} of ${could} played</p>
        <div class="days-grid">${wd.map((w) => `<span class="day-name" aria-hidden="true">${escapeHtml(w)}</span>`).join('')}${'<span></span>'.repeat(lead)}${cells}</div>
        <div class="days-key" aria-hidden="true"><span><i class="is-all"></i>All 15 pairs</span><span><i class="is-most"></i>11 to 14</span><span><i class="is-some"></i>10 or fewer</span><span><i class="is-open"></i>Not played</span></div>
        <p class="six-note">Tap any day to play it or look back at your order.</p>
      </div>`;
    window.scrollTo({ top: 0 });
    const todayDone = days[today]?.done;
    ctx.actions.set([
      ...(missed && !todayDone ? [{ label: `Play ${dayName(missed)}`, onClick: () => open(missed) }] : []),
      ...(todayDone ? (missed ? [{ label: 'Today', onClick: () => open(today) }, { label: `Play ${dayName(missed)}`, icon: 'play' as const, primary: true, onClick: () => open(missed) }] : [{ label: 'Back to today', primary: true, onClick: () => open(today) }]) : [{ label: 'Play today', icon: 'play' as const, primary: true, onClick: () => open(today) }]),
    ]);
  };

  frame.body.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const month = t.closest<HTMLElement>('[data-month]');
    const date = t.closest<HTMLElement>('[data-day]');
    if (month) showDays(month.dataset.month);
    else if (date) open(date.dataset.day!);
  });

  open(todayKey());
  return {
    onShow: () => {
      // A new day began while this sat in the background. An order already under way is left alone.
      if (todayKey() !== openedOn && (day.done || (!day.tries.length && !touched))) open(todayKey());
    },
  };
}
