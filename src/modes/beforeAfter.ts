import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { formatAnchorDate, formatDuration, randomShuffle, yearsBetween } from '../lib/time';
import { getGameStat } from '../lib/gameStats';
import type { ModeContext, ModeHandle } from '../components/shell';
import { showVerdict, verdictHtml, lastCategory, poolFor } from './common';
import { finishGame, gameFrame, learnMore, type SummaryRow } from './kit';
import { icon } from '../components/icons';

/** The cards this game deals from, set each time it opens from the category the player picked. */
let PLAYABLE: HistoricalItem[] = [];

/** How far apart the next card may be: wide at first, closer as the run grows. */
function windowFor(count: number): number {
  return Math.max(25, Math.round(700 / (1 + count * 0.35)));
}

function nextCard(anchor: HistoricalItem, count: number, used: Set<string>): HistoricalItem {
  const w = windowFor(count);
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
  PLAYABLE = poolFor(lastCategory('beforeafter'));
  const frame = gameFrame(ctx, 'Before or after');
  let anchor: HistoricalItem;
  let next: HistoricalItem;
  let score = 0;
  let used = new Set<string>();
  let rows: SummaryRow[] = [];

  const setHead = () => {
    const best = Math.max(getGameStat('beforeafter').best, score);
    frame.head.setProgress(`${score} in a row`, Math.min(1, score / Math.max(best, 1)), score);
    frame.head.node.querySelector('.progress-right')!.textContent = best ? `Best ${best}` : '';
  };

  const newGame = () => {
    score = 0;
    rows = [];
    used = new Set();
    anchor = randomShuffle(PLAYABLE.filter((i) => i.tier === 1))[0] ?? PLAYABLE[0];
    used.add(anchor.id);
    ask();
  };

  const ask = () => {
    next = nextCard(anchor, score, used);
    used.add(next.id);
    setHead();
    // The question sits on top, the new card below it, and dashed guides run from the card
    // down to the two places it could go on a slim line: earlier on the left, later on the right.
    frame.body.innerHTML = `
      <div class="ask-area ba-h">
        <p class="game-q">Earlier or later than <strong>${escapeHtml(anchor.title)}</strong>?</p>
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
      <div class="learn-slot"></div>`;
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
    const isBefore = next.year < anchor.year;
    const ok = saidBefore === isBefore;
    const gap = yearsBetween(next.year, anchor.year);
    rows.push({ item: next, ok, note: `${formatDuration(gap)} ${isBefore ? 'before' : 'after'} ${anchor.title}` });
    // A dated copy of the card lands on the side where it belongs. The big card stays put,
    // so nothing above the line jumps or leaves an empty gap.
    const side = frame.body.querySelector(isBefore ? '.is-earlier .ba-drop' : '.is-later .ba-drop')!;
    side.innerHTML = photo(next, true, ok ? 'is-right' : 'is-wrong');
    side.classList.add('is-filled');
    frame.body.querySelector('.ba-guides')?.classList.add('is-done');
    side.firstElementChild?.classList.add('fade-in');
    showVerdict(
      frame.body,
      verdictHtml(ok ? 'right' : 'wrong', ok ? `Right, ${isBefore ? 'earlier' : 'later'}` : `Not quite, it came ${isBefore ? 'earlier' : 'later'}`, `${formatDuration(gap)} apart`)
    );
    frame.body.querySelector('.learn-slot')!.append(learnMore([next, anchor]));
    if (ok) {
      score++;
      setHead();
      ctx.actions.set([{ label: 'Next card', icon: 'arrowRight', dark: true, onClick: () => { anchor = next; ask(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }]);
    } else {
      ctx.actions.set([{ label: 'See how you did', icon: 'arrowRight', dark: true, onClick: () => finishGame(ctx, frame, { gameId: 'beforeafter', score, caption: score === 1 ? 'card in a row' : 'cards in a row', rows, onAgain: newGame }) }]);
    }
  };

  newGame();
  return { destroy: () => window.removeEventListener('resize', onResize), onShow: drawGuides };
}
