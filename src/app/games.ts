import type { Category } from '../types';
import type { IconName } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';

export type GameId =
  | 'drop'
  | 'pin'
  | 'overlap'
  | 'where'
  | 'era'
  | 'beforeafter'
  | 'alive'
  | 'six'
  | 'odd'
  | 'apart'
  | 'sort'
  | 'clue'
  | 'second'
  | 'journeys';

export type ModeMount = (ctx: ModeContext) => ModeHandle;

export interface GameDef {
  id: GameId;
  name: string;
  /** One short line for the home tile. */
  line: string;
  color: string;
  icon: IconName;
  /** The card types a player can pick from Home. Games without a list start straight away. */
  types?: Category[];
  /** Lazy-loaded so the Home screen boots fast without parsing all 12 games and 2,000 cards first. */
  load: () => Promise<ModeMount>;
}

export const GAMES: GameDef[] = [
  { id: 'six', name: 'Daily six', line: 'Six moments, one order', color: '#3A3F98', icon: 'gSix', load: () => import('../modes/dailySix').then((m) => m.mountDailySix) },
  { id: 'drop', name: 'Card Drop', line: 'Put cards on the timeline', color: '#D9482B', icon: 'gDrop', types: ['Invention', 'Event', 'Place', 'Person', 'Era'], load: () => import('../modes/cardDrop').then((m) => m.mountCardDrop) },
  { id: 'pin', name: 'Pin the Year', line: 'Guess the exact year', color: '#2D5BD0', icon: 'gPin', types: ['Invention', 'Event', 'Place', 'Person', 'Era'], load: () => import('../modes/pinYear').then((m) => m.mountPinYear) },
  { id: 'overlap', name: 'Overlap', line: 'Overlaps and near misses in time', color: '#8B3FA6', icon: 'gOverlap', load: () => import('../modes/overlap').then((m) => m.mountOverlap) },
  { id: 'where', name: 'Where on the map', line: 'Drop a pin where it happened', color: '#0E7C70', icon: 'gWhere', types: ['Invention', 'Event', 'Place', 'Person'], load: () => import('../modes/where').then((m) => m.mountWhere) },
  { id: 'era', name: 'Which era', line: 'Name the age it belongs to', color: '#A86400', icon: 'gEra', types: ['Invention', 'Event', 'Place', 'Person'], load: () => import('../modes/whichEra').then((m) => m.mountWhichEra) },
  { id: 'beforeafter', name: 'Before or after', line: 'Earlier or later than the last card?', color: '#C0315B', icon: 'gBeforeAfter', types: ['Invention', 'Event', 'Place', 'Person'], load: () => import('../modes/beforeAfter').then((m) => m.mountBeforeAfter) },
  { id: 'alive', name: 'Who was alive', line: 'Who lived in that year?', color: '#2F7D3A', icon: 'gAlive', load: () => import('../modes/alive').then((m) => m.mountAlive) },
  { id: 'odd', name: 'Odd one out', line: 'Spot the other century', color: '#1F7A99', icon: 'gOdd', types: ['Invention', 'Event', 'Place', 'Person'], load: () => import('../modes/oddOne').then((m) => m.mountOddOne) },
  { id: 'apart', name: 'Years apart', line: 'How far apart in time?', color: '#5E7A1F', icon: 'gApart', types: ['Invention', 'Event', 'Place', 'Person'], load: () => import('../modes/yearsApart').then((m) => m.mountYearsApart) },
  { id: 'sort', name: 'Century sort', line: 'Drop cards in their century', color: '#44546A', icon: 'gSort', types: ['Invention', 'Event', 'Place', 'Person'], load: () => import('../modes/centurySort').then((m) => m.mountCenturySort) },
  { id: 'clue', name: 'Clue ladder', line: 'Name it in the fewest clues', color: '#7A5230', icon: 'gClue', types: ['Invention', 'Event', 'Place', 'Person'], load: () => import('../modes/clueLadder').then((m) => m.mountClueLadder) },
];

/** Not games of their own: Home gives each its own place above the list. */
export const EXTRAS: GameDef[] = [
  { id: 'second', name: 'Second look', line: 'Cards you missed, asked another way', color: '#3E5C76', icon: 'refresh', load: () => import('../modes/secondLook').then((m) => m.mountSecondLook) },
  { id: 'journeys', name: 'Journeys', line: 'Place a few cards, then read their story', color: '#3E5C76', icon: 'book', load: () => import('../modes/journeys').then((m) => m.mountJourneys) },
];

export const GAME_BY_ID = Object.fromEntries([...GAMES, ...EXTRAS].map((g) => [g.id, g])) as Record<GameId, GameDef>;

function mix(hex: string, other: number, share: number): string {
  const h = hex.replace('#', '');
  const ch = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const out = ch.map((c) => Math.round(c * share + other * (1 - share)));
  return `#${out.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

/** Slate's one accent, the same in every game, so the app reads as one calm place. */
export const SLATE = '#3E5C76';

/** Set the accent. Every game shares Slate's blue; the per-game colours are kept only as names. */
export function applyAccent(_color: string | null): void {
  const root = document.documentElement.style;
  const c = SLATE;
  root.setProperty('--accent', c);
  root.setProperty('--accent-press', mix(c, 0, 0.85));
  root.setProperty('--soft', mix(c, 255, 0.14));
  root.setProperty('--on-soft', mix(c, 0, 0.55));
  root.setProperty('--brass-bright', mix(c, 0, 0.85));
  root.setProperty('--brass-soft', mix(c, 255, 0.1));
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', '#F3F3F1');
}

export const softOf = (c: string) => mix(c, 255, 0.13);
