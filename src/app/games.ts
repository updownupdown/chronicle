import type { IconName } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';
import { mountCardDrop } from '../modes/cardDrop';
import { mountPinYear } from '../modes/pinYear';
import { mountOverlap } from '../modes/overlap';
import { mountWhere } from '../modes/where';
import { mountWhichEra } from '../modes/whichEra';
import { mountBeforeAfter } from '../modes/beforeAfter';
import { mountAlive } from '../modes/alive';
import { mountDailySix } from '../modes/dailySix';
import { mountOddOne } from '../modes/oddOne';
import { mountYearsApart } from '../modes/yearsApart';
import { mountCenturySort } from '../modes/centurySort';
import { mountClueLadder } from '../modes/clueLadder';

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
  | 'clue';

export interface GameDef {
  id: GameId;
  name: string;
  /** One short line for the home tile. */
  line: string;
  color: string;
  icon: IconName;
  mount: (ctx: ModeContext) => ModeHandle;
  /** How the best score reads on the tile, e.g. "Best 7 in a row". */
  bestLabel?: (best: number) => string;
}

export const GAMES: GameDef[] = [
  { id: 'six', name: 'Daily six', line: 'Six moments, one order', color: '#3A3F98', icon: 'gSix', mount: mountDailySix },
  { id: 'drop', name: 'Card Drop', line: 'Put cards on the timeline', color: '#D9482B', icon: 'gDrop', mount: mountCardDrop },
  { id: 'pin', name: 'Pin the Year', line: 'Guess the exact year', color: '#2D5BD0', icon: 'gPin', mount: mountPinYear },
  { id: 'overlap', name: 'Overlap', line: 'Did their times meet?', color: '#8B3FA6', icon: 'gOverlap', mount: mountOverlap },
  { id: 'where', name: 'Where on the map', line: 'Drop a pin where it happened', color: '#0E7C70', icon: 'gWhere', mount: mountWhere },
  { id: 'era', name: 'Which era', line: 'Name the age it belongs to', color: '#A86400', icon: 'gEra', mount: mountWhichEra },
  { id: 'beforeafter', name: 'Before or after', line: 'Earlier or later than the last card?', color: '#C0315B', icon: 'gBeforeAfter', mount: mountBeforeAfter, bestLabel: (b) => `Best ${b} in a row` },
  { id: 'alive', name: 'Who was alive', line: 'Who lived in that year?', color: '#2F7D3A', icon: 'gAlive', mount: mountAlive },
  { id: 'odd', name: 'Odd one out', line: 'Spot the other century', color: '#1F7A99', icon: 'gOdd', mount: mountOddOne },
  { id: 'apart', name: 'Years apart', line: 'How far apart in time?', color: '#5E7A1F', icon: 'gApart', mount: mountYearsApart },
  { id: 'sort', name: 'Century sort', line: 'Drop cards in their century', color: '#44546A', icon: 'gSort', mount: mountCenturySort },
  { id: 'clue', name: 'Clue ladder', line: 'Name it in the fewest clues', color: '#7A5230', icon: 'gClue', mount: mountClueLadder },
];

export const GAME_BY_ID = Object.fromEntries(GAMES.map((g) => [g.id, g])) as Record<GameId, GameDef>;

function mix(hex: string, other: number, share: number): string {
  const h = hex.replace('#', '');
  const ch = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const out = ch.map((c) => Math.round(c * share + other * (1 - share)));
  return `#${out.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

/** Point the accent at one game's colour, or back to ink outside the games. */
export function applyAccent(color: string | null): void {
  const root = document.documentElement.style;
  const c = color ?? '#111111';
  root.setProperty('--accent', c);
  root.setProperty('--accent-press', mix(c, 0, 0.85));
  root.setProperty('--soft', mix(c, 255, 0.14));
  root.setProperty('--on-soft', mix(c, 0, 0.55));
  root.setProperty('--brass-bright', mix(c, 0, 0.85));
  root.setProperty('--brass-soft', mix(c, 255, 0.1));
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', '#fafaf9');
}

export const softOf = (c: string) => mix(c, 255, 0.13);
