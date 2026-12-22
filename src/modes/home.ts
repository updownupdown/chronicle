import { el, escapeHtml } from '../lib/dom';
import { CATEGORY_ICON, CATEGORY_PLURAL, icon, type IconName } from '../components/icons';
import { openSheet } from '../components/sheet';
import type { ModeContext, ModeHandle } from '../components/shell';
import { GAMES, GAME_BY_ID, type GameId } from '../app/games';
import { getDaily } from '../lib/daily';
import type { PlayableCategory } from '../lib/deck';

/**
 * The home page: today's Daily six on top, then one row per game.
 * A game with card types opens a sheet listing them, one button each, ending in All cards.
 */
export function mountHome(ctx: ModeContext, open: (id: GameId, cat?: PlayableCategory) => void): ModeHandle {
  ctx.actions.set(null);
  const root = el('div', { class: 'home' });
  ctx.stage.append(root);

  const gameHtml = (g: (typeof GAMES)[number]) => {
    const end = g.types ? icon('chevronRight', 20) : icon('play', 20);
    return `<button type="button" class="game-row${g.types ? '' : ' starts-now'}" data-game="${g.id}" aria-label="${escapeHtml(g.types ? `${g.name}: pick cards` : `Play ${g.name}`)}" ${g.types ? 'aria-haspopup="dialog"' : ''}>
      <span class="game-row-icon" aria-hidden="true">${icon(g.icon, 24)}</span>
      <span class="game-row-text"><span class="game-row-name">${escapeHtml(g.name)}</span><span class="game-row-line">${escapeHtml(g.line)}</span></span>
      <span class="game-row-end" aria-hidden="true">${end}</span>
    </button>`;
  };

  /** The card types for one game, as separate buttons. Picking one closes the sheet, then starts the game. */
  const pickTypes = (id: GameId) => {
    const g = GAME_BY_ID[id];
    let picked: PlayableCategory | null = null;
    // The game opens once the sheet has closed and left history, so Back from the game returns to Home.
    const sheet = openSheet({ title: g.name, onClose: () => picked && open(id, picked) });
    const options: { cat: PlayableCategory; label: string; ic: IconName }[] = [
      ...(g.types ?? []).map((c) => ({ cat: c as PlayableCategory, label: CATEGORY_PLURAL[c], ic: CATEGORY_ICON[c] })),
      { cat: 'all', label: 'All cards', ic: 'stack' },
    ];
    const list = el('div', { class: 'type-list' });
    for (const o of options) {
      const b = el('button', {
        type: 'button',
        class: 'type-btn',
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
    const line = daily.done ? `Done today: ${daily.pairs ?? 0} of 15 pairs in order. A new six comes tomorrow.` : 'Six moments to stack in time, oldest at the top.';
    root.innerHTML = `
      <p class="home-date">${escapeHtml(dateText)}</p>
      <button type="button" class="home-today" data-game="six">
        <span class="eyebrow">Today</span>
        <span class="today-title">Daily six</span>
        <span class="today-line">${escapeHtml(line)}</span>
        <span class="today-strip" aria-hidden="true"></span>
        <span class="today-go">${daily.done ? 'See today’s order' : 'Start'}</span>
      </button>
      <h2 class="eyebrow home-h">Games</h2>
      <div class="game-list">${GAMES.filter((g) => g.id !== 'six').map(gameHtml).join('')}</div>`;
    // Today's pictures come with the game's own code, after the page has drawn.
    void import('../lib/daily-pick').then(({ pickSix }) => {
      import('../lib/art').then(({ artHtml }) => {
        const strip = root.querySelector('.today-strip');
        if (!strip) return;
        strip.innerHTML = pickSix()
          .map((it) => `<span class="today-thumb">${artHtml(it, { alt: false })}</span>`)
          .join('');
      });
    });
  };

  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-game]') as HTMLElement | null;
    if (!b) return;
    const id = b.dataset.game as GameId;
    if (GAME_BY_ID[id].types) pickTypes(id);
    else open(id);
  });
  render();
  return { onShow: render };
}
