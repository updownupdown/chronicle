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
import { gameFrame, PLAYABLE, spreadPick } from './kit';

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
    placed = [];
    startedAt = performance.now();
    draw();
  };

  const draw = () => {
    frame.head.setProgress(`${placed.length} of 6 placed`, placed.length / 6, 0);
    frame.head.node.querySelector('.progress-right')!.textContent = '';
    const left = deck.filter((d) => !placed.includes(d));
    frame.body.innerHTML = `
      <p class="game-q">Put them in order, earliest first</p>
      <ol class="six-slots" aria-label="Your order">
        ${[0, 1, 2, 3, 4, 5]
          .map((i) => {
            const it = placed[i];
            return it
              ? `<li><button type="button" class="six-slot is-filled" data-take="${it.id}" aria-label="${escapeHtml(it.title)}, place ${i + 1}. Tap to take it back.">
                  <span class="six-n">${i + 1}</span><span class="six-thumb">${artHtml(it, { alt: false })}</span><span class="six-name">${escapeHtml(it.title)}</span>${icon('close', 16)}</button></li>`
              : `<li><span class="six-slot${i === placed.length ? ' is-next' : ''}"><span class="six-n">${i + 1}</span><span class="six-hint">${i === 0 ? 'Earliest' : i === 5 ? 'Latest' : ''}</span></span></li>`;
          })
          .join('')}
      </ol>
      <div class="six-pool">
        ${left
          .map(
            (it) => `<button type="button" class="six-card" data-put="${it.id}">
              <span class="six-card-art">${artHtml(it, { alt: false })}</span>
              <span class="six-card-name">${escapeHtml(it.title)}</span></button>`
          )
          .join('')}
      </div>`;
    ctx.actions.set(placed.length === 6 ? [{ label: 'Check my order', icon: 'check', primary: true, onClick: check }] : null);
  };

  frame.body.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const put = t.closest('[data-put]') as HTMLElement | null;
    const take = t.closest('[data-take]') as HTMLElement | null;
    if (put) {
      const it = ITEM_BY_ID[put.dataset.put!];
      if (it && placed.length < 6 && !placed.includes(it)) placed.push(it);
      draw();
    } else if (take) {
      placed = placed.filter((p) => p.id !== take.dataset.take);
      draw();
    }
  });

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
