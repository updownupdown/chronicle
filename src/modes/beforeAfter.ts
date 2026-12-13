import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { formatAnchorDate, formatDuration, randomShuffle, secondsSince } from '../lib/time';
import { outcomeFromTiming } from '../lib/progress';
import { getGameStat } from '../lib/gameStats';
import type { ModeContext, ModeHandle } from '../components/shell';
import { record, verdictHtml } from './common';
import { finishGame, gameFrame, learnMore, PLAYABLE, type SummaryRow } from './kit';
import { icon } from '../components/icons';

/** How far apart the next card may be: wide at first, closer as the streak grows. */
function windowFor(streak: number): number {
  return Math.max(25, Math.round(700 / (1 + streak * 0.35)));
}

function nextCard(anchor: HistoricalItem, streak: number, used: Set<string>): HistoricalItem {
  const w = windowFor(streak);
  const near = PLAYABLE.filter((i) => !used.has(i.id) && i.year !== anchor.year && Math.abs(i.year - anchor.year) <= w);
  const pool = near.length >= 3 ? near : PLAYABLE.filter((i) => !used.has(i.id) && i.year !== anchor.year);
  return pool[Math.floor(Math.random() * pool.length)];
}

function photo(item: HistoricalItem, dated: boolean, state: '' | 'is-right' | 'is-wrong' = ''): string {
  return `<button type="button" class="ba-card ${state}"${dated ? ` data-learn="${item.id}"` : ''} aria-label="${escapeHtml(item.title)}${dated ? `, ${escapeHtml(formatAnchorDate(item))}` : ''}">
    <span class="ba-art">${artHtml(item, { alt: false })}</span><span class="photo-fade"></span>
    <span class="ba-text">${dated ? `<span class="ba-date">${escapeHtml(formatAnchorDate(item))}</span>` : ''}<span class="ba-name">${escapeHtml(item.title)}</span></span>
  </button>`;
}

export function mountBeforeAfter(ctx: ModeContext): ModeHandle {
  const frame = gameFrame(ctx, 'Before or after');
  let anchor: HistoricalItem;
  let next: HistoricalItem;
  let streak = 0;
  let used = new Set<string>();
  let rows: SummaryRow[] = [];
  let startedAt = 0;

  const newGame = () => {
    streak = 0;
    rows = [];
    used = new Set();
    anchor = randomShuffle(PLAYABLE.filter((i) => i.tier === 1))[0] ?? PLAYABLE[0];
    used.add(anchor.id);
    ask();
  };

  const ask = () => {
    next = nextCard(anchor, streak, used);
    used.add(next.id);
    startedAt = performance.now();
    const best = getGameStat('beforeafter').best;
    frame.head.setProgress(`Streak ${streak}`, best > 0 ? Math.min(1, streak / Math.max(best, 1)) : 0, streak);
    frame.head.node.querySelector('.progress-right')!.textContent = best ? `Best ${best}` : '';
    // The new card waits at the top; the line below runs from earlier on the left to later on the right.
    frame.body.innerHTML = `
      <div class="ask-area ba-h">
        <div class="ba-new fade-in">${photo(next, false)}</div>
        <p class="game-q">Earlier or later than <strong>${escapeHtml(anchor.title)}</strong>?</p>
        <div class="verdict-slot"></div>
        <div class="thumb-zone">
          <div class="ba-line">
            <div class="ba-side is-earlier"><span class="ba-side-label">${icon('chevronLeft', 18)}Earlier</span><div class="ba-drop"></div></div>
            <div class="ba-anchor">${photo(anchor, true)}</div>
            <div class="ba-side is-later"><span class="ba-side-label">Later${icon('chevronRight', 18)}</span><div class="ba-drop"></div></div>
          </div>
        </div>
      </div>
      <div class="learn-slot"></div>`;
    ctx.actions.set([
      { label: 'Earlier', icon: 'chevronLeft', primary: true, onClick: () => answer(true) },
      { label: 'Later', icon: 'chevronRight', primary: true, onClick: () => answer(false) },
    ]);
  };

  const answer = (saidBefore: boolean) => {
    const isBefore = next.year < anchor.year;
    const ok = saidBefore === isBefore;
    const gap = Math.abs(next.year - anchor.year);
    record(next, outcomeFromTiming(ok, secondsSince(startedAt)), ok, ctx.onProgress);
    rows.push({ item: next, ok, note: `${formatDuration(gap)} ${isBefore ? 'before' : 'after'} ${anchor.title}` });
    // The card moves to the side where it belongs, with its date.
    frame.body.querySelector('.ba-new')!.classList.add('is-gone');
    const side = frame.body.querySelector(isBefore ? '.is-earlier .ba-drop' : '.is-later .ba-drop')!;
    side.innerHTML = photo(next, true, ok ? 'is-right' : 'is-wrong');
    side.firstElementChild?.classList.add('fade-in');
    frame.body.querySelector('.verdict-slot')!.innerHTML = verdictHtml(
      ok ? 'right' : 'wrong',
      ok ? `Right, ${isBefore ? 'earlier' : 'later'}` : `It came ${isBefore ? 'earlier' : 'later'}`,
      `${formatDuration(gap)} apart`
    );
    frame.body.querySelector('.learn-slot')!.append(learnMore([next, anchor]));
    if (ok) {
      streak++;
      const top = Math.max(getGameStat('beforeafter').best, streak);
      frame.head.setProgress(`Streak ${streak}`, Math.min(1, streak / Math.max(top, 1)), streak);
      ctx.actions.set([{ label: 'Next card', icon: 'arrowRight', dark: true, onClick: () => { anchor = next; ask(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }]);
    } else {
      ctx.actions.set([{ label: 'See how you did', icon: 'arrowRight', dark: true, onClick: () => finishGame(ctx, frame, { gameId: 'beforeafter', score: streak, caption: streak === 1 ? 'card in a row' : 'cards in a row', rows, onAgain: newGame }) }]);
    }
  };

  newGame();
  return {};
}
