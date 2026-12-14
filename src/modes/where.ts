import type { HistoricalItem } from '../types';
import { el, escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { randomShuffle } from '../lib/time';
import { categoryTag } from '../components/icons';
import { createPickMap, distanceKm } from '../components/pickMap';
import type { ModeContext, ModeHandle } from '../components/shell';
import { verdictHtml, lastCategory, poolFor } from './common';
import { finishGame, gameFrame, learnMore, type SummaryRow } from './kit';

/** The cards this game deals from, set each time it opens from the category the player picked. */
let PLAYABLE: HistoricalItem[] = [];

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

function gradeFor(km: number): 'right' | 'near' | 'wrong' {
  if (km <= 800) return 'right';
  if (km <= 2000) return 'near';
  return 'wrong';
}

export function mountWhere(ctx: ModeContext): ModeHandle {
  PLAYABLE = poolFor(lastCategory('where'));
  const frame = gameFrame(ctx, 'Where on the map');
  const map = createPickMap({ centrePin: true });
  let deck: HistoricalItem[] = [];
  let i = 0;
  let points = 0;
  let rows: SummaryRow[] = [];
  let asking = false;

  map.onReady(() => {
    if (asking) ctx.actions.setEnabled(0, true);
  });

  const card = document.createElement('div');
  const slot = document.createElement('div');
  // The verdict sits over the top of the map, so the card and the map stay where they were.
  slot.className = 'verdict-slot map-verdict';
  // The card at the top, then the map filling the rest of the screen down to the footer.
  const askArea = el('div', { class: 'ask-area is-map' }, card, map.el);
  map.el.append(slot);
  const learnSlot = el('div', { class: 'learn-slot' });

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
    asking = true;
    map.reset();
    slot.innerHTML = '';
    learnSlot.innerHTML = '';
    frame.head.setProgress(`Place ${i + 1} of ${deck.length}`, i / deck.length, points);
    frame.head.node.querySelector('.progress-right')!.textContent = `${points.toLocaleString()} ${points === 1 ? 'pt' : 'pts'}`;
    card.className = 'q-card fade-in';
    delete card.dataset.learn;
    card.innerHTML = `<span class="q-art">${artHtml(item, { alt: false })}</span>
      <span class="q-text">${categoryTag(item.category)}<span class="q-name">${escapeHtml(item.title)}</span><span class="q-ask">${promptFor(item)}</span></span>`;
    ctx.actions.set([{ label: 'Drop the pin here', icon: 'pin', primary: true, disabled: !map.ready(), onClick: lock }]);
  };

  const lock = () => {
    const item = deck[i];
    const g = map.guess();
    if (!g) return;
    asking = false;
    const km = Math.round(distanceKm(g, item.coords));
    const got = pointsFor(km);
    points += got;
    const state = gradeFor(km);
    const ok = state === 'right';
    const label = item.place ?? item.title;
    map.reveal(item.coords, label);
    card.dataset.learn = item.id;
    rows.push({ item, ok, note: `${km.toLocaleString()} km away · ${label}` });
    learnSlot.innerHTML = '';
    learnSlot.append(learnMore([item]));
    if (!slot.isConnected) map.el.append(slot);
    slot.innerHTML = verdictHtml(state, `${km.toLocaleString()} km away`, `${got.toLocaleString()} ${got === 1 ? 'point' : 'points'} · ${label}`);
    frame.head.setProgress(`Place ${i + 1} of ${deck.length}`, (i + 1) / deck.length, points);
    frame.head.node.querySelector('.progress-right')!.textContent = `${points.toLocaleString()} ${points === 1 ? 'pt' : 'pts'}`;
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
