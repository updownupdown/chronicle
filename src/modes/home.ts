import { el, escapeHtml } from '../lib/dom';
import { icon } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';
import { GAMES, type GameId } from '../app/games';
import { getDaily } from '../lib/daily';

/** The home page: today's Daily six on top, then a two-column grid of the other games. */
export function mountHome(ctx: ModeContext, open: (id: GameId) => void): ModeHandle {
  ctx.actions.set(null);
  const root = el('div', { class: 'home' });
  ctx.stage.append(root);

  const render = () => {
    const daily = getDaily();
    const dateText = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    const line = daily.done ? `Done today: ${daily.score} of 6 in place. A new six comes tomorrow.` : 'Six moments to stack in time, newest on top.';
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
      <div class="game-grid">
        ${GAMES.filter((g) => g.id !== 'six')
          .map(
            (g) => `<button type="button" class="game-tile" data-game="${g.id}" aria-label="${escapeHtml(`${g.name}: ${g.line}`)}">
              <span class="tile-icon">${icon(g.icon, 20)}</span>
              <span class="tile-name">${escapeHtml(g.name)}</span>
            </button>`
          )
          .join('')}
      </div>`;
    // Today's pictures come with the game's own code, after the page has drawn.
    void import('./dailySix').then(({ todaysSix }) => {
      import('../lib/art').then(({ artHtml }) => {
        const strip = root.querySelector('.today-strip');
        if (!strip) return;
        strip.innerHTML = todaysSix()
          .map((it) => `<span class="today-thumb">${artHtml(it, { alt: false })}</span>`)
          .join('');
      });
    });
  };
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-game]') as HTMLElement | null;
    if (b) open(b.dataset.game as GameId);
  });
  render();
  return { onShow: render };
}
