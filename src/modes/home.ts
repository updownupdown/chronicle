import { el, escapeHtml } from '../lib/dom';
import { icon } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';
import { GAMES, softOf, type GameDef, type GameId } from '../app/games';
import { getGameStat } from '../lib/gameStats';
import { getDaily } from '../lib/daily';
import { getCollectionStats } from '../lib/progress';
import { CATALOG } from '../data/catalog';

function statLabel(g: GameDef): string {
  const s = getGameStat(g.id);
  if (s.played === 0) return 'New';
  if (g.bestLabel) return g.bestLabel(s.best);
  return `Best ${s.best}`;
}

/** The home page: today's Daily six on top, then a tile for every other game. */
export function mountHome(ctx: ModeContext, open: (id: GameId) => void): ModeHandle {
  ctx.actions.set(null);
  const root = el('div', { class: 'home' });
  ctx.stage.append(root);

  const render = () => {
    const daily = getDaily();
    const six = GAMES.find((g) => g.id === 'six')!;
    const { collectedCount } = getCollectionStats();
    const total = CATALOG.length;
    const dateText = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    const status = daily.done
      ? `Done today: ${daily.score} of 6 in place`
      : 'Put six moments in order';
    const streak = daily.streak > 0 ? `<span class="hero-streak">${icon('flame', 15)}${daily.streak} ${daily.streak === 1 ? 'day' : 'days'}</span>` : '';
    root.innerHTML = `
      <button type="button" class="home-hero" data-game="six" style="--g:${six.color}">
        <span class="hero-top"><span class="hero-icon">${icon(six.icon, 22)}</span><span class="hero-date">${escapeHtml(dateText)}</span>${streak}</span>
        <span class="hero-title">Daily six</span>
        <span class="hero-line">${escapeHtml(status)}</span>
        <span class="hero-dots" aria-hidden="true">${[0, 1, 2, 3, 4, 5].map((i) => `<i class="${daily.done ? (daily.marks[i] ? 'is-right' : 'is-wrong') : ''}"></i>`).join('')}</span>
        <span class="hero-go">${daily.done ? 'See today’s' : 'Play today’s'}${icon('arrowRight', 18)}</span>
      </button>
      <h2 class="home-h">Games</h2>
      <div class="game-grid">
        ${GAMES.filter((g) => g.id !== 'six')
          .map(
            (g) => `<button type="button" class="game-tile" data-game="${g.id}" style="--g:${g.color};--gs:${softOf(g.color)}">
              <span class="tile-icon">${icon(g.icon, 22)}</span>
              <span class="tile-name">${escapeHtml(g.name)}</span>
              <span class="tile-line">${escapeHtml(g.line)}</span>
              <span class="tile-stat">${escapeHtml(statLabel(g))}</span>
            </button>`
          )
          .join('')}
      </div>
      <div class="home-coll">
        <span class="home-coll-text"><strong>${collectedCount.toLocaleString()}</strong> of ${total.toLocaleString()} cards collected</span>
        <span class="home-coll-track"><span style="width:${Math.min(100, (collectedCount / total) * 100).toFixed(2)}%"></span></span>
      </div>`;
  };
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-game]') as HTMLElement | null;
    if (b) open(b.dataset.game as GameId);
  });
  render();
  return { onShow: render };
}
