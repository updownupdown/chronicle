import type { HistoricalItem } from '../types';
import { ITEM_BY_ID } from '../data/catalog';
import { escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { formatAnchorDate, seededShuffle } from '../lib/time';
import { outcomeFromTiming } from '../lib/progress';
import { daySeed, getDaily, saveDaily } from '../lib/daily';
import { noteGame } from '../lib/gameStats';
import { icon } from '../components/icons';
import { showToast } from '../components/sheet';
import type { ModeContext, ModeHandle } from '../components/shell';
import { record } from './common';
import { gameFrame, learnMore, PLAYABLE, spreadPick } from './kit';

/** Today's six: well-known cards, spread out in time, the same for everyone on the day. */
export function todaysSix(): HistoricalItem[] {
  const seed = daySeed();
  const known = PLAYABLE.filter((i) => i.tier <= 2);
  const pool = seededShuffle(known.length >= 60 ? known : PLAYABLE, seed);
  const picked = spreadPick(pool, 6, 25);
  return picked.length === 6 ? picked : spreadPick(pool, 6, 1);
}

export function mountDailySix(ctx: ModeContext): ModeHandle {
  const frame = gameFrame(ctx, 'Daily six');
  let deck: HistoricalItem[] = [];
  let placed: HistoricalItem[] = [];
  let startedAt = 0;

  const start = () => {
    const today = getDaily();
    frame.root.dataset.day = today.date;
    deck = todaysSix();
    if (today.done && today.order.length === 6 && today.order.every((id) => ITEM_BY_ID[id])) {
      placed = today.order.map((id) => ITEM_BY_ID[id]);
      showResult(today.marks, false);
      return;
    }
    // Today's six, shuffled the same way for everyone, and never already in order.
    let order = seededShuffle(deck, daySeed() + 7);
    for (let k = 1; k < 6 && order.every((it, j) => j === 0 || order[j - 1].year <= it.year); k++) order = seededShuffle(deck, daySeed() + 7 + k);
    placed = order;
    startedAt = performance.now();
    draw();
  };

  const rowLabel = (it: HistoricalItem, i: number) => `${it.title}, place ${i + 1} of 6. Drag, or use the arrow keys, to move it.`;

  const rowHtml = (it: HistoricalItem, i: number) => `<li class="six-row-item" data-id="${it.id}" tabindex="0" aria-label="${escapeHtml(rowLabel(it, i))}">
      <span class="six-thumb">${artHtml(it, { alt: false })}</span>
      <span class="six-name">${escapeHtml(it.title)}</span>
      <span class="six-grip" aria-hidden="true"><i></i><i></i><i></i></span>
    </li>`;

  const draw = () => {
    frame.head.setProgress('Put them in order', 0, 0);
    frame.head.node.querySelector('.progress-right')!.textContent = '';
    frame.body.innerHTML = `
      <div class="ask-area">
        <p class="game-q">Drag them into order: oldest at the top, newest at the bottom</p>
        <div class="thumb-zone">
          <span class="six-end">${icon('arrowUp', 16)}Oldest</span>
          <ol class="six-list" aria-label="Your order">${placed.map(rowHtml).join('')}</ol>
          <span class="six-end">${icon('arrowDown', 16)}Newest</span>
        </div>
      </div>`;
    sortable(frame.body.querySelector('.six-list') as HTMLElement);
    ctx.actions.set([{ label: 'Lock in my order', icon: 'lock', primary: true, onClick: check }]);
  };

  const syncOrder = (list: HTMLElement) => {
    const rows = [...list.querySelectorAll<HTMLElement>('.six-row-item')];
    placed = rows.map((li) => ITEM_BY_ID[li.dataset.id!]);
    rows.forEach((li, i) => li.setAttribute('aria-label', rowLabel(placed[i], i)));
  };

  /** Slide the other rows to where they now sit, so a reorder reads as movement. */
  const flip = (list: HTMLElement, move: () => void, skip?: HTMLElement) => {
    const rows = [...list.querySelectorAll<HTMLElement>('.six-row-item')];
    const before = new Map(rows.map((r) => [r, r.getBoundingClientRect().top]));
    move();
    for (const r of rows) {
      if (r === skip) continue;
      const dy = (before.get(r) ?? 0) - r.getBoundingClientRect().top;
      if (Math.abs(dy) > 0.5) r.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(0.2,0.8,0.2,1)' });
    }
  };

  /** Drag a row up or down the list; arrow keys do the same one place at a time. */
  const sortable = (list: HTMLElement) => {
    let drag: { li: HTMLElement; id: number; startY: number; base: number; dy: number } | null = null;
    list.addEventListener('pointerdown', (e) => {
      const li = (e.target as HTMLElement).closest('.six-row-item') as HTMLElement | null;
      if (!li) return;
      e.preventDefault();
      li.setPointerCapture(e.pointerId);
      drag = { li, id: e.pointerId, startY: e.clientY, base: 0, dy: 0 };
      li.classList.add('is-dragging');
    });
    list.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      const li = d.li;
      const h = li.getBoundingClientRect().height;
      const dy = e.clientY - d.startY - d.base;
      const prev = li.previousElementSibling as HTMLElement | null;
      const next = li.nextElementSibling as HTMLElement | null;
      if ((prev && dy < -h / 2) || (next && dy > h / 2)) {
        li.style.transform = '';
        const top = li.getBoundingClientRect().top;
        flip(list, () => (dy < 0 ? list.insertBefore(li, prev) : list.insertBefore(next as HTMLElement, li)), li);
        d.base += li.getBoundingClientRect().top - top;
      }
      d.dy = e.clientY - d.startY - d.base;
      li.style.transform = `translateY(${d.dy}px)`;
    });
    const end = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { li, dy } = drag;
      drag = null;
      li.classList.remove('is-dragging');
      li.style.transform = '';
      if (Math.abs(dy) > 0.5) li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 160, easing: 'cubic-bezier(0.2,0.8,0.2,1)' });
      syncOrder(list);
    };
    list.addEventListener('pointerup', end);
    list.addEventListener('pointercancel', end);
    list.addEventListener('keydown', (e) => {
      const li = (e.target as HTMLElement).closest('.six-row-item') as HTMLElement | null;
      if (!li || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const other = (e.key === 'ArrowUp' ? li.previousElementSibling : li.nextElementSibling) as HTMLElement | null;
      if (!other) return;
      flip(list, () => (e.key === 'ArrowUp' ? list.insertBefore(li, other) : list.insertBefore(other, li)));
      li.focus();
      syncOrder(list);
    });
  };

  const check = () => {
    const sorted = [...placed].sort((a, b) => a.year - b.year);
    const marks = placed.map((p, i) => (p.year === sorted[i].year ? 1 : 0));
    const score = marks.reduce<number>((a, b) => a + b, 0);
    const secs = (performance.now() - startedAt) / 1000;
    placed.forEach((p, i) => record(p, outcomeFromTiming(!!marks[i], secs / 6), !!marks[i], ctx.onProgress));
    saveDaily(score, marks, placed.map((p) => p.id));
    noteGame('six', score);
    showResult(marks, true);
  };

  const shareText = (marks: number[]) => {
    const day = getDaily().date;
    return `Chronicle Daily six ${day}\n${marks.map((m) => (m ? '🟩' : '🟥')).join('')} ${marks.filter(Boolean).length}/6`;
  };

  const showResult = (marks: number[], fresh: boolean) => {
    frame.head.hide();
    const sorted = [...placed].sort((a, b) => a.year - b.year);
    const score = marks.filter(Boolean).length;
    const streak = getDaily().streak;
    frame.body.innerHTML = `
      <div class="six-result fade-in">
        <div class="summary-head">
          <div class="summary-score">${score} of 6</div>
          <p class="muted">in the right place${streak > 1 ? ` · ${streak} days in a row` : ''}</p>
          <div class="six-marks" aria-hidden="true">${marks.map((m) => `<i class="${m ? 'is-right' : 'is-wrong'}"></i>`).join('')}</div>
        </div>
        <h3 class="game-sub">The right order</h3>
        <ol class="six-answer">
          ${sorted
            .map((it) => {
              const yourIndex = placed.indexOf(it);
              const ok = !!marks[yourIndex];
              return `<li><button type="button" class="six-row ${ok ? 'is-right' : 'is-wrong'}" data-learn="${it.id}">
                <span class="six-thumb">${artHtml(it, { alt: false })}</span>
                <span class="six-row-text"><span class="six-name">${escapeHtml(it.title)}</span><span class="six-year">${escapeHtml(formatAnchorDate(it))}${ok ? '' : ` · you put it ${yourIndex + 1}`}</span></span>
                ${icon(ok ? 'check' : 'cross', 18)}</button></li>`;
            })
            .join('')}
        </ol>
        <p class="muted six-next">A new six comes tomorrow.</p>
      </div>`;
    frame.body.append(learnMore(sorted));
    ctx.actions.set([
      {
        label: 'Share result',
        icon: 'share',
        primary: true,
        onClick: () => {
          const text = shareText(marks);
          const nav = navigator as Navigator & { share?: (d: { text: string }) => Promise<void> };
          if (nav.share) void nav.share({ text }).catch(() => {});
          else
            void navigator.clipboard
              ?.writeText(text)
              .then(() => showToast(`${icon('check', 20)}<span>Copied your result</span>`))
              .catch(() => {});
        },
      },
    ]);
    if (fresh) ctx.onProgress();
  };

  start();
  return {
    onShow: () => {
      // A new day may have started while the game sat in the background.
      if (getDaily().date !== frame.root.dataset.day) start();
    },
  };
}
