import { ITEM_BY_ID } from '../data/catalog';
import { JOURNEYS, type Journey } from '../data/journeys';
import type { HistoricalItem } from '../types';
import { icon } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';
import { artHtml, preloadArt } from '../lib/art';
import { escapeHtml } from '../lib/dom';
import { getGameStat, noteGame } from '../lib/gameStats';
import { dropRound, keepRound, keptRound } from '../lib/rounds';
import { formatAnchorDate, randomShuffle } from '../lib/time';
import { scrollToTop } from './common';
import { answered, gameFrame, nextButton } from './kit';
import { askQuestion, makeQuestion } from './practice';

/** Where a journey has got to. The first card in the deck is given; the rest are placed one by one. */
interface Trip {
  id: string;
  deck: HistoricalItem[];
  i: number;
  right: number;
}

/** Short stories told in order: place each card, then read how one led to the next. */
export function mountJourneys(ctx: ModeContext): ModeHandle {
  const frame = gameFrame(ctx, 'Journeys');
  let onList = true;

  const list = () => {
    onList = true;
    dropRound('journeys');
    frame.head.hide();
    ctx.actions.set(null);
    frame.body.innerHTML = `<div class="journey-list fade-in">
      <p class="muted journey-intro">Each journey is one story. Its cards come out of order; place them, then read it from start to end.</p>
      ${JOURNEYS.map((j) => {
        const best = getGameStat('journeys', j.id);
        const of = j.steps.length - 1;
        return `<button type="button" class="game-row" data-journey="${j.id}">
          <span class="game-row-icon" aria-hidden="true">${icon(best.played ? 'check' : j.icon, 24)}</span>
          <span class="game-row-text"><span class="game-row-name">${escapeHtml(j.title)}</span><span class="game-row-line">${escapeHtml(j.line)}${best.played ? `. Best: ${best.best} of ${of}` : ''}</span></span>
          <span class="game-row-end" aria-hidden="true">${icon('chevronRight', 20)}</span>
        </button>`;
      }).join('')}
    </div>`;
  };

  const begin = (j: Journey) => {
    const cards = j.steps.map((s) => ITEM_BY_ID[s.id]).filter((i): i is HistoricalItem => !!i);
    // Start from a card near the middle, so there is room on both sides.
    const first = cards[Math.floor(cards.length / 2)];
    void scrollToTop().then(() => ask(j, { id: j.id, deck: [first, ...randomShuffle(cards.filter((c) => c !== first))], i: 1, right: 0 }));
  };

  const ask = (j: Journey, trip: Trip) => {
    onList = false;
    keepRound('journeys', 'all', trip);
    const total = trip.deck.length - 1;
    if (trip.i > total) {
      story(j, trip.right, total, false);
      return;
    }
    const item = trip.deck[trip.i];
    preloadArt(trip.deck.slice(trip.i, trip.i + 2));
    frame.head.setProgress(`Card ${trip.i} of ${total}`, (trip.i - 1) / total, trip.right);
    const placed = trip.deck.slice(0, trip.i).map((c) => ({ item: c }));
    askQuestion(ctx, frame, makeQuestion(item, 'slot', placed), (ok) => {
      answered('journeys', item, ok);
      const next: Trip = { ...trip, i: trip.i + 1, right: trip.right + (ok ? 1 : 0) };
      // Saved as answered, so a refresh moves on instead of asking the same card again.
      keepRound('journeys', 'all', next);
      frame.head.setProgress(`Card ${trip.i} of ${total}`, trip.i / total, next.right);
      nextButton(ctx, {
        last: false,
        label: trip.i === total ? 'Read the story' : 'Next card',
        onNext: () => (trip.i === total ? story(j, next.right, total, true) : ask(j, next)),
        onFinish: () => undefined,
      });
    });
  };

  const story = (j: Journey, right: number, total: number, note: boolean) => {
    onList = false;
    dropRound('journeys');
    if (note) noteGame('journeys', right, j.id);
    frame.head.hide();
    const steps = j.steps.map((s) => ({ ...s, item: ITEM_BY_ID[s.id] })).filter((s) => s.item);
    frame.body.innerHTML = `<div class="story fade-in">
      <h2 class="question">${escapeHtml(j.title)}</h2>
      <p class="muted">${right === total ? `All ${total} in the right place.` : `${right} of ${total} in the right place.`} Here is the story in order.</p>
      <ol class="story-list">${steps
        .map(
          ({ item, link }) => `<li><button type="button" class="story-step" data-learn="${item!.id}" aria-label="Read about ${escapeHtml(item!.title)}">
            <span class="story-art">${artHtml(item!, { alt: false, small: true })}</span>
            <span class="story-text"><span class="story-date">${escapeHtml(formatAnchorDate(item!))}</span><span class="story-name">${escapeHtml(item!.title)}</span><span class="story-line">${escapeHtml(link)}</span></span>
          </button></li>`
        )
        .join('')}</ol>
    </div>`;
    ctx.actions.set([
      { label: 'Play again', onClick: () => begin(j) },
      { label: 'More journeys', primary: true, onClick: () => void scrollToTop().then(list) },
    ]);
  };

  frame.body.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-journey]');
    const j = b && JOURNEYS.find((x) => x.id === b.dataset.journey);
    if (j) begin(j);
  });

  const kept = keptRound<Trip>('journeys', 'all');
  const going = kept && JOURNEYS.find((j) => j.id === kept.id);
  if (kept && going) ask(going, kept);
  else list();
  return { onShow: () => onList && list() };
}
