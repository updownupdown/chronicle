import type { HistoricalItem, Region } from '../types';
import { CATALOG } from '../data/catalog';
import { el, escapeHtml } from '../lib/dom';
import { artHtml, preloadArt } from '../lib/art';
import { birthplaceKnown, namesItsPlace } from '../lib/fair';
import { dealFrom, fame } from '../lib/familiarity';
import { keepRound, keptRound } from '../lib/rounds';
import { randomShuffle } from '../lib/time';
import { tlCardHtml } from '../components/card';
import { categoryTag } from '../components/icons';
import { createPickMap, distanceKm, worldMarks } from '../components/pickMap';
import type { ModeContext, ModeHandle } from '../components/shell';
import { verdictHtml, lastCategory, poolFor } from './common';
import { answered, finishGame, gameFrame, learnMore, nextButton, showFact, type SummaryRow } from './kit';

const ROUNDS = 5;
/** Each hint takes this share off what the place can still earn. */
const HINT_COST = 0.3;
const RING_KM = 1400;

/** Cards that left the ground, or whose name alone doesn't say what the pin stands for. */
const ASK: Record<string, { ask: string; label?: string }> = {
  'inv-sputnik': { ask: 'Where was it launched from?' },
  'evt-apollo11': { ask: 'Where did it launch from?', label: 'Cape Canaveral, Florida' },
  'xi-hubble-space-telescope': { ask: 'Where was it launched from?', label: 'Cape Canaveral, Florida' },
  'xi-james-webb-space-telescope': { ask: 'Where was it launched from?', label: 'Kourou, French Guiana' },
  'xe-chandrayaan-3': { ask: 'Where did it launch from?', label: 'Sriharikota, India' },
  'evt-zheng-he': { ask: 'Where did the fleet set off from?', label: 'Nanjing, China' },
  'evt-magellan': { ask: 'Where did the voyage end?' },
  'evt-hijra': { ask: 'Where did it end?', label: 'Medina, Arabia' },
  'evt-titanic': { ask: 'Where did it sink?' },
  'xe-selma-to-montgomery-marches': { ask: 'Where did they start?' },
  'xe-salt-march': { ask: 'Where did it end?' },
  'inv-radio': { ask: 'Where was it sent from?' },
  'inv-container': { ask: 'Where did it first sail from?' },
  'inv-antikythera': { ask: 'Where was it found?' },
  'inv-iphone': { ask: 'Where was it first shown?' },
  'inv-cinema': { ask: 'Where was it shown?' },
  'inv-airplane': { ask: 'Where did they fly?' },
  'inv-hot-air-balloon': { ask: 'Where did it fly?' },
  'inv-jet': { ask: 'Where did it fly?' },
};

function promptFor(item: HistoricalItem): string {
  const own = ASK[item.id];
  if (own) return own.ask;
  switch (item.category) {
    case 'Person':
      return birthplaceKnown(item) ? 'Where were they born?' : 'Where did they live?';
    case 'Invention':
      if (/discover|found\b/i.test(item.title) || item.anchorVerb === 'Discovered') return 'Where was that?';
      if (/theory|law|table|calculus|drift|proposed|message|algebra|numerals/i.test(item.title) || ['Published', 'Proposed'].includes(item.anchorVerb)) return 'Where was it worked out?';
      if (/demonstration|trial|first ran|sold|opened/i.test(`${item.title} ${item.anchorVerb}`)) return 'Where was that?';
      return 'Where was it invented?';
    case 'Place':
      return 'Where is it?';
    default:
      return 'Where did it happen?';
  }
}

const placeOf = (item: HistoricalItem) => ASK[item.id]?.label ?? item.place ?? item.title;

/** Places too wide for one pin to be fair: whole continents, and events spread over two countries. */
const TOO_WIDE = /\borbit\b|\bMoon\b|worldwide|\bL2\b|many places|International|^(Europe|Western Europe|Central Europe|(West|Central|Southern|East|North) Africa|Beringia|Fertile Crescent|Middle East|Hellenistic world|Roman Empire|Eastern Mediterranean|The Mediterranean world|Southeast Asia|United States|Great Lakes|North Atlantic Ocean)$|\b(and|to) (the )?[A-Z]/i;

/** Cards with one real spot on the map: not "worldwide", not in orbit, and not named after the answer. */
export function mappable(item: HistoricalItem): boolean {
  if (item.region === 'Global' || !Array.isArray(item.coords) || (item.coords[0] === 0 && item.coords[1] === 0)) return false;
  if (ASK[item.id]) return true;
  if (TOO_WIDE.test(item.place ?? '')) return false;
  return !namesItsPlace(item);
}

/** 1,000 points for a pin on the spot, falling away with distance. */
const pointsAt = (km: number, hints: number) => Math.round(1000 * (1 - HINT_COST * hints) * Math.exp(-km / 1400));

function gradeFor(km: number): 'right' | 'near' | 'wrong' {
  if (km <= 800) return 'right';
  if (km <= 2000) return 'near';
  return 'wrong';
}

/** The country or area, without giving away the town: the last part of the place. */
function areaOf(item: HistoricalItem): string | null {
  const parts = placeOf(item).replace(/\s*\([^)]*\)/g, '').split(',').map((p) => p.trim());
  return parts.length > 1 ? parts[parts.length - 1] : null;
}

const REGION_TEXT: Partial<Record<Region, string>> = {
  Americas: 'the Americas',
  Europe: 'Europe',
  MENA: 'the Middle East and North Africa',
  Africa: 'Africa',
  'South Asia': 'South Asia',
  'East Asia': 'East and Southeast Asia',
  Oceania: 'Australia and the Pacific',
};

interface Row extends SummaryRow {
  km: number;
}

export function mountWhere(ctx: ModeContext): ModeHandle {
  const cat = lastCategory('where');
  const POOL = poolFor(cat).filter(mappable);
  const frame = gameFrame(ctx, 'Where on the map');
  const map = createPickMap({ centrePin: true });
  let deck: HistoricalItem[] = [];
  let i = 0;
  let points = 0;
  let rows: Row[] = [];
  let hints: ('ring' | 'area')[] = [];
  /** Where the hint circle sits: off to one side, so its middle is not the answer. */
  let ringAt: [number, number] = [0, 0];
  let asking = false;
  let counts = true;

  map.onReady(() => {
    if (!asking) return;
    ctx.actions.setEnabled(0, true);
    if (hints.includes('ring')) map.narrow(ringAt, RING_KM);
  });

  const card = document.createElement('div');
  const slot = el('div', { class: 'verdict-slot map-verdict' });
  const hintRow = el('div', { class: 'hint-row' });
  const nearby = el('div', { class: 'nearby' });
  // The card at the top, then the map filling the rest of the screen down to the footer.
  const askArea = el('div', { class: 'ask-area is-map' }, card, map.el, hintRow);
  // The verdict sits over the top of the map, so the card and the map stay where they were.
  map.el.append(slot);
  const learnSlot = el('div', { class: 'learn-slot' });

  const setHead = (done: number) => {
    frame.head.setProgress(`Place ${i + 1} of ${deck.length}`, done / deck.length, 0);
    frame.head.node.querySelector('.progress-right')!.textContent = `${points.toLocaleString()} ${points === 1 ? 'pt' : 'pts'}`;
  };
  const keep = (at: number) => keepRound('where', cat, { deck, i: at, points, rows, hints: at === i ? hints : [], ringAt, counts });

  const newGame = (cards?: HistoricalItem[], real = true) => {
    deck = cards ? randomShuffle(cards).slice(0, ROUNDS) : dealFrom(POOL, ROUNDS, 'where');
    counts = real;
    i = 0;
    points = 0;
    rows = [];
    hints = [];
    ask();
  };

  const drawHints = () => {
    const item = deck[i];
    const area = areaOf(item);
    const worth = Math.round(1000 * (1 - HINT_COST * hints.length));
    hintRow.innerHTML = '';
    const button = (kind: 'ring' | 'area', label: string, used: string) => {
      const on = hints.includes(kind);
      const b = el('button', { type: 'button', class: 'hint-btn', disabled: on, html: on ? `<span>${escapeHtml(used)}</span>` : `<span>${label}</span><small>−300 points</small>` });
      b.addEventListener('click', () => {
        hints.push(kind);
        if (kind === 'ring') map.narrow(ringAt, RING_KM);
        keep(i);
        drawHints();
      });
      hintRow.append(b);
    };
    button('ring', 'Narrow it down', 'It’s inside the circle');
    if (area) button('area', 'Name the area', `It’s in ${area}`);
    if (hints.length) hintRow.append(el('p', { class: 'hint-worth', text: `Now worth up to ${worth} points.` }));
  };

  const ask = () => {
    const item = deck[i];
    asking = true;
    if (!askArea.isConnected) {
      frame.body.innerHTML = '';
      frame.body.append(askArea, learnSlot);
    }
    if (!hints.length) {
      const turn = Math.random() * Math.PI * 2;
      const far = (0.35 + Math.random() * 0.45) * (RING_KM / 111.2);
      ringAt = [Math.max(-60, Math.min(70, item.coords[0] + Math.sin(turn) * far)), item.coords[1] + (Math.cos(turn) * far) / Math.max(0.3, Math.cos((item.coords[0] * Math.PI) / 180))];
      // Near the poles the clamp can push the circle off the answer, so centre it instead.
      if (distanceKm(ringAt, item.coords) > RING_KM * 0.9) ringAt = [...item.coords];
    }
    map.reset();
    if (hints.includes('ring')) map.narrow(ringAt, RING_KM);
    keep(i);
    if (deck[i + 1]) preloadArt([deck[i + 1]]);
    slot.innerHTML = '';
    learnSlot.innerHTML = '';
    nearby.remove();
    askArea.querySelector('.fact-card')?.remove();
    hintRow.hidden = false;
    drawHints();
    setHead(i);
    card.className = 'q-card fade-in';
    delete card.dataset.learn;
    card.innerHTML = `<span class="q-art">${artHtml(item, { alt: false })}</span>
      <span class="q-text">${categoryTag(item.category)}<span class="q-name">${escapeHtml(item.title)}</span><span class="q-ask">${promptFor(item)}</span></span>`;
    ctx.actions.set([{ label: 'Drop the pin here', icon: 'pin', primary: true, disabled: !map.ready(), onClick: lock }]);
  };

  /** What else happened close by, oldest on the left. */
  const showNearby = (item: HistoricalItem) => {
    const others = CATALOG.filter((c) => c.category !== 'Era' && c.id !== item.id && c.region !== 'Global' && !/orbit|worldwide/i.test(c.place ?? '') && Array.isArray(c.coords))
      .map((c) => ({ c, km: distanceKm(c.coords, item.coords) }))
      .filter((x) => x.km <= 400);
    const here = others.filter((x) => x.km <= 40);
    const near = here.length >= 2 ? here : others;
    if (!near.length) return;
    const chosen = near.sort((a, b) => fame(a.c) - fame(b.c) || a.km - b.km).slice(0, 7);
    const list = [...chosen.map((x) => x.c), item].sort((a, b) => a.year - b.year);
    nearby.innerHTML = `<div class="nearby-head"><h2>${here.length >= 2 ? 'What else happened here' : 'What else happened nearby'}</h2><span>Older to newer</span></div>
      <div class="nearby-row">${list.map((c) => `<button type="button" class="tl-card${c === item ? ' is-here' : ''}" data-learn="${c.id}" aria-label="${escapeHtml(c.title)}. Read about it.">${tlCardHtml(c)}</button>`).join('')}</div>`;
    learnSlot.before(nearby);
    // Start with the card you just placed in view, among its neighbours.
    const row = nearby.querySelector<HTMLElement>('.nearby-row')!;
    const mine = row.querySelector<HTMLElement>('.is-here')!;
    row.scrollLeft = mine.offsetLeft - row.clientWidth / 2 + mine.offsetWidth / 2;
  };

  const lock = () => {
    const item = deck[i];
    const g = map.guess();
    if (!g) return;
    asking = false;
    const km = Math.round(distanceKm(g, item.coords));
    const got = pointsAt(km, hints.length);
    points += got;
    const state = gradeFor(km);
    const label = placeOf(item);
    map.reveal(item.coords, label);
    card.dataset.learn = item.id;
    rows.push({ item, ok: state === 'right', near: state === 'near', note: `${km.toLocaleString()} km away · ${label}`, km });
    answered('where', item, state === 'right', state === 'near');
    hintRow.hidden = true;
    if (!slot.isConnected) map.el.append(slot);
    slot.innerHTML = verdictHtml(state, `${km.toLocaleString()} km away`, `${got.toLocaleString()} ${got === 1 ? 'point' : 'points'} · ${label}`);
    // The fact goes under the map, which holds the verdict.
    showFact(askArea, item);
    const fact = askArea.querySelector('.fact-card');
    if (fact) map.el.after(fact);
    showNearby(item);
    learnSlot.innerHTML = '';
    learnSlot.append(learnMore([item]));
    setHead(i + 1);
    hints = [];
    keep(i + 1);
    nextButton(ctx, {
      last: i === deck.length - 1,
      label: 'Next place',
      onNext: () => {
        i++;
        ask();
      },
      onFinish: finish,
    });
  };

  /** Every place of the round on one map, with how far out each guess was. */
  const endNode = (): HTMLElement => {
    const wrap = el('div', { class: 'where-end' });
    const tone = (r: Row) => (r.ok ? ('good' as const) : r.near ? ('near' as const) : ('miss' as const));
    const hold = el('div', { class: 'end-map-hold' });
    wrap.append(hold);
    void worldMarks(rows.map((r) => ({ at: r.item.coords, tone: tone(r) }))).then((m) => m && hold.replaceWith(m));
    const most = Math.max(...rows.map((r) => r.km), 1);
    wrap.append(
      el('div', {
        class: 'far-list',
        html: rows
          .map((r) => `<div class="far-row"><span class="far-name">${escapeHtml(r.item.title)}</span><span class="far-track"><i class="is-${tone(r)}" style="width:${Math.max(2, (r.km / most) * 100).toFixed(1)}%"></i></span><span class="far-km">${r.km.toLocaleString()} km</span></div>`)
          .join(''),
      })
    );
    const worst = [...rows].sort((a, b) => b.km - a.km)[0];
    const region = worst?.item.region;
    const cards = POOL.filter((c) => c.region === region);
    if (worst && worst.km > 800 && region && REGION_TEXT[region] && cards.length >= ROUNDS) {
      const b = el('button', { type: 'button', class: 'btn btn-quiet btn-small', text: 'Practise' });
      b.addEventListener('click', () => newGame(dealFrom(cards, ROUNDS, 'where'), false));
      wrap.append(el('div', { class: 'practise-row' }, el('p', {}, el('strong', { text: `Your furthest miss was in ${REGION_TEXT[region]}.` }), ` There are ${cards.length} cards to practise with.`), b));
    }
    return wrap;
  };

  const finish = () => finishGame(ctx, frame, { gameId: 'where', cat, score: points, max: deck.length * 1000, caption: 'points', rows, extra: endNode(), counts, onAgain: () => newGame(), onReplay: (items) => newGame(items, false) });

  const kept = keptRound<{ deck: HistoricalItem[]; i: number; points: number; rows: Row[]; hints: ('ring' | 'area')[]; ringAt: [number, number]; counts: boolean }>('where', cat);
  if (kept?.deck.length && Array.isArray(kept.hints)) {
    ({ deck, i, points, rows, hints, ringAt, counts } = kept);
    if (i < deck.length) ask();
    else finish();
  } else newGame();
  return {};
}
