import type { HistoricalItem } from '../types';
import { el, escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { randomShuffle, secondsSince } from '../lib/time';
import type { PlayOutcome } from '../lib/progress';
import { categoryTag } from '../components/icons';
import { createPickMap, distanceKm } from '../components/pickMap';
import type { ModeContext, ModeHandle } from '../components/shell';
import { record, verdictHtml } from './common';
import { finishGame, gameFrame, learnMore, PLAYABLE, type SummaryRow } from './kit';

const ROUNDS = 5;

function promptFor(item: HistoricalItem): string {
  switch (item.category) {
    case 'Person':
      return 'Where were they born?';
    case 'Invention':
      return 'Where was it made?';
    case 'Place':
      return 'Where is it?';
    default:
      return 'Where did it happen?';
  }
}

/** 1,000 points for a pin on the spot, falling away with distance. */
const pointsFor = (km: number) => Math.round(1000 * Math.exp(-km / 1400));

function outcomeFor(km: number): PlayOutcome {
  if (km <= 250) return 'perfect';
  if (km <= 800) return 'good';
  if (km <= 2000) return 'close';
  return 'miss';
}

export function mountWhere(ctx: ModeContext): ModeHandle {
  const frame = gameFrame(ctx, 'Where on the map');
  const map = createPickMap({ centrePin: true });
  let deck: HistoricalItem[] = [];
  let i = 0;
  let points = 0;
  let rows: SummaryRow[] = [];
  let startedAt = 0;

  const card = document.createElement('div');
  const slot = document.createElement('div');
  slot.className = 'verdict-slot';
  // The card at the top, then the map filling the rest of the screen down to the footer.
  const askArea = el('div', { class: 'ask-area is-map' }, card, slot, map.el);
  const learnSlot = el('div');

  const newGame = () => {
    // Cards with a real place on the map, not "Global" ideas.
    const pool = PLAYABLE.filter((p) => p.region !== 'Global' && Array.isArray(p.coords) && (p.coords[0] !== 0 || p.coords[1] !== 0));
    deck = randomShuffle(pool).slice(0, ROUNDS);
    i = 0;
    points = 0;
    rows = [];
    frame.body.innerHTML = '';
    frame.body.append(askArea, learnSlot);
    ask();
  };

  const ask = () => {
    const item = deck[i];
    map.reset();
    slot.innerHTML = '';
    learnSlot.innerHTML = '';
    startedAt = performance.now();
    frame.head.setProgress(`Place ${i + 1} of ${deck.length}`, i / deck.length, points);
    frame.head.node.querySelector('.progress-right')!.textContent = `${points.toLocaleString()} pts`;
    card.className = 'q-card fade-in';
    delete card.dataset.learn;
    card.innerHTML = `<span class="q-art">${artHtml(item, { alt: false })}</span>
      <span class="q-text">${categoryTag(item.category)}<span class="q-name">${escapeHtml(item.title)}</span><span class="q-ask">${promptFor(item)}</span></span>`;
    ctx.actions.set([{ label: 'Drop the pin here', icon: 'pin', primary: true, onClick: lock }]);
  };

  const lock = () => {
    const item = deck[i];
    const g = map.guess();
    if (!g) return;
    const km = Math.round(distanceKm(g, item.coords));
    const got = pointsFor(km);
    points += got;
    const outcome = outcomeFor(km);
    const ok = outcome === 'perfect' || outcome === 'good';
    record(item, outcome, ok, ctx.onProgress);
    void secondsSince(startedAt);
    const label = item.place ?? item.title;
    map.reveal(item.coords, label);
    card.dataset.learn = item.id;
    rows.push({ item, ok, note: `${km.toLocaleString()} km away · ${label}` });
    learnSlot.innerHTML = '';
    learnSlot.append(learnMore([item]));
    slot.innerHTML = verdictHtml(ok ? 'right' : outcome === 'close' ? 'near' : 'wrong', `${km.toLocaleString()} km away`, `${got.toLocaleString()} ${got === 1 ? 'point' : 'points'} · ${label}`);
    frame.head.setProgress(`Place ${i + 1} of ${deck.length}`, (i + 1) / deck.length, points);
    frame.head.node.querySelector('.progress-right')!.textContent = `${points.toLocaleString()} pts`;
    const last = i === deck.length - 1;
    ctx.actions.set([
      {
        label: last ? 'See how you did' : 'Next place',
        icon: 'arrowRight',
        dark: true,
        onClick: () => {
          if (last) finishGame(ctx, frame, { gameId: 'where', score: points, max: deck.length * 1000, caption: 'points', rows, onAgain: newGame });
          else {
            i++;
            ask();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        },
      },
    ]);
  };

  newGame();
  return {};
}
