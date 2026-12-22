import { el, escapeHtml } from '../lib/dom';
import { CATEGORY_ICON, CATEGORY_PLURAL, icon, type IconName } from '../components/icons';
import { openSheet } from '../components/sheet';
import type { ModeContext, ModeHandle } from '../components/shell';
import '../styles/shared.css';
import { EXTRAS, GAMES, GAME_BY_ID, type GameDef, type GameId } from '../app/games';
import { getDaily } from '../lib/daily';
import { lastCategory, type PlayableCategory } from '../lib/deck';
import { dueCards } from '../lib/memory';

let keeping = false;
/** Once per visit, when things are quiet, fetch the pictures worth having offline. */
function keepSoon() {
  if (keeping || !import.meta.env.PROD) return;
  keeping = true;
  setTimeout(() => void import('../lib/keep').then((m) => m.keepPictures()).catch(() => undefined), 6000);
}

/**
 * The home page: today's Daily six on top, then missed cards that are due, journeys, and one
 * row per game. One tap plays, with the card type used last; the small button on the right
 * opens a sheet to change it.
 */
export function mountHome(ctx: ModeContext, open: (id: GameId, cat?: PlayableCategory) => void): ModeHandle {
  ctx.actions.set(null);
  const root = el('div', { class: 'home' });
  ctx.stage.append(root);

  const typeOf = (cat: PlayableCategory): { label: string; ic: IconName } =>
    cat === 'all' ? { label: 'All cards', ic: 'stack' } : { label: CATEGORY_PLURAL[cat], ic: CATEGORY_ICON[cat] };

  /** The type a game was last played with, unless the game no longer offers it. */
  const typeFor = (g: GameDef): PlayableCategory => {
    const cat = lastCategory(g.id);
    return cat !== 'all' && g.types?.includes(cat) ? cat : 'all';
  };

  const rowHtml = (g: GameDef, line = g.line) => {
    const cat = g.types ? typeFor(g) : null;
    const type = cat && typeOf(cat);
    return `<div class="game-line">
      <button type="button" class="game-row${type ? ' has-types' : ''}" data-game="${g.id}" aria-label="${escapeHtml(`Play ${g.name}${type ? ` with ${type.label.toLowerCase()}` : ''}`)}">
        <span class="game-row-icon" aria-hidden="true">${icon(g.icon, 24)}</span>
        <span class="game-row-text"><span class="game-row-name">${escapeHtml(g.name)}</span><span class="game-row-line">${escapeHtml(line)}</span></span>
        ${type ? '' : `<span class="game-row-end" aria-hidden="true">${icon('chevronRight', 20)}</span>`}
      </button>${
        type
          ? `<button type="button" class="game-type" data-types="${g.id}" aria-haspopup="dialog" aria-label="${escapeHtml(`${g.name}: change cards, now ${type.label.toLowerCase()}`)}">${icon(type.ic, 18)}<span>${escapeHtml(type.label)}</span></button>`
          : ''
      }
    </div>`;
  };

  /** The card types for one game, as separate buttons. Picking one closes the sheet, then starts the game. */
  const pickTypes = (id: GameId) => {
    const g = GAME_BY_ID[id];
    let picked: PlayableCategory | null = null;
    // The game opens once the sheet has closed and left history, so Back from the game returns to Home.
    const sheet = openSheet({ title: g.name, onClose: () => picked && open(id, picked) });
    const options = [...(g.types ?? []), 'all' as const].map((cat) => ({ cat, ...typeOf(cat) }));
    const now = typeFor(g);
    const list = el('div', { class: 'type-list' });
    for (const o of options) {
      const b = el('button', {
        type: 'button',
        class: `type-btn${o.cat === now ? ' is-now' : ''}`,
        'aria-label': `Play ${g.name} with ${o.label.toLowerCase()}`,
        html: `<span class="type-icon" aria-hidden="true">${icon(o.ic, 22)}</span><span class="type-name">${escapeHtml(o.label)}</span><span class="type-play" aria-hidden="true">${icon('play', 20)}</span>`,
      });
      b.addEventListener('click', () => {
        if (picked) return;
        picked = o.cat;
        sheet.close();
      });
      list.append(b);
    }
    sheet.body.append(list);
  };

  const render = () => {
    const daily = getDaily();
    const dateText = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    const line = daily.done ? `Done today: ${daily.score} of 6 in place. A new six comes tomorrow.` : 'Six moments to stack in time, oldest at the top.';
    const due = dueCards().length;
    const [second, journeys] = EXTRAS;
    root.innerHTML = `
      <p class="home-date">${escapeHtml(dateText)}</p>
      <button type="button" class="home-today" data-game="six">
        <span class="eyebrow">Today</span>
        <span class="today-title">Daily six</span>
        <span class="today-line">${escapeHtml(line)}</span>
        <span class="today-strip" aria-hidden="true"></span>
        <span class="today-go">${daily.done ? 'See today’s order' : 'Start'}</span>
      </button>
      <div class="game-list">
        ${due ? rowHtml(second, due === 1 ? 'A card you missed is ready to try again' : `${due} cards you missed are ready to try again`) : ''}
        ${rowHtml(journeys)}
      </div>
      <h2 class="eyebrow home-h">Games</h2>
      <div class="game-list">${GAMES.filter((g) => g.id !== 'six').map((g) => rowHtml(g)).join('')}</div>`;
    // Today's pictures come with the game's own code, after the page has drawn.
    void Promise.all([import('../lib/daily-pick'), import('../lib/art')])
      .then(([{ pickSix }, { artHtml }]) => {
        const strip = root.querySelector('.today-strip');
        if (!strip) return;
        strip.innerHTML = pickSix()
          .map((it) => `<span class="today-thumb">${artHtml(it, { alt: false })}</span>`)
          .join('');
      })
      .catch(() => undefined);
  };

  root.addEventListener('click', (e) => {
    const types = (e.target as HTMLElement).closest<HTMLElement>('[data-types]');
    if (types) {
      pickTypes(types.dataset.types as GameId);
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-game]');
    if (!b) return;
    const g = GAME_BY_ID[b.dataset.game as GameId];
    open(g.id, g.types ? typeFor(g) : undefined);
  });
  render();
  keepSoon();
  return { onShow: render };
}
