import { el, escapeHtml } from '../lib/dom';
import { categoryBadge, CATEGORY_PLURAL, icon } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';
import { GAMES, type GameId } from '../app/games';
import { getDaily } from '../lib/daily';
import type { PlayableCategory } from '../lib/deck';

/** The game whose list of card types is open, kept while you play so Home comes back the same way. */
let openId: GameId | null = null;

/**
 * The home page: today's Daily six on top, then one row per game.
 * A row opens into a list of card types, one per row, ending in All cards. Tapping a type starts the game with it.
 */
export function mountHome(ctx: ModeContext, open: (id: GameId, cat?: PlayableCategory) => void): ModeHandle {
  ctx.actions.set(null);
  const root = el('div', { class: 'home' });
  ctx.stage.append(root);

  const playIcon = `<span class="play-dot" aria-hidden="true">${icon('play', 16)}</span>`;

  const gameHtml = (g: (typeof GAMES)[number]) => {
    const head = `<span class="tile-icon">${icon(g.icon, 20)}</span>
      <span class="game-row-text"><span class="game-row-name">${escapeHtml(g.name)}</span><span class="game-row-line">${escapeHtml(g.line)}</span></span>`;
    if (!g.types) {
      return `<div class="game-item"><button type="button" class="game-row" data-play="${g.id}" aria-label="${escapeHtml(`Play ${g.name}`)}">${head}${playIcon}</button></div>`;
    }
    const isOpen = openId === g.id;
    const rows = [...g.types.map((c) => ({ cat: c as PlayableCategory, label: CATEGORY_PLURAL[c], badge: categoryBadge(c, 'md') })), { cat: 'all' as PlayableCategory, label: 'All cards', badge: `<span class="cat-badge cat-badge-md cat-all" aria-hidden="true">${icon('stack', 20)}</span>` }];
    return `<div class="game-item${isOpen ? ' is-open' : ''}">
      <button type="button" class="game-row" data-toggle="${g.id}" aria-expanded="${isOpen}" aria-controls="types-${g.id}">${head}<span class="row-chevron" aria-hidden="true">${icon('chevronDown', 20)}</span></button>
      <div class="type-list" id="types-${g.id}" ${isOpen ? '' : 'hidden'}>
        ${rows
          .map(
            (r) => `<button type="button" class="type-row" data-play="${g.id}" data-cat="${r.cat}" aria-label="${escapeHtml(`Play ${g.name} with ${r.label.toLowerCase()}`)}">${r.badge}<span class="type-name">${escapeHtml(r.label)}</span>${playIcon}</button>`
          )
          .join('')}
      </div>
    </div>`;
  };

  const render = () => {
    const daily = getDaily();
    const dateText = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    const line = daily.done ? `Done today: ${daily.score} of 6 in place. A new six comes tomorrow.` : 'Six moments to stack in time, newest on top.';
    root.innerHTML = `
      <p class="home-date">${escapeHtml(dateText)}</p>
      <button type="button" class="home-today" data-play="six">
        <span class="eyebrow">Today</span>
        <span class="today-title">Daily six</span>
        <span class="today-line">${escapeHtml(line)}</span>
        <span class="today-strip" aria-hidden="true"></span>
        <span class="today-go">${daily.done ? 'See today’s order' : 'Start'}</span>
      </button>
      <h2 class="eyebrow home-h">Games</h2>
      <div class="game-list">${GAMES.filter((g) => g.id !== 'six').map(gameHtml).join('')}</div>`;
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
    const t = e.target as HTMLElement;
    const toggle = t.closest('[data-toggle]') as HTMLElement | null;
    if (toggle) {
      const id = toggle.dataset.toggle as GameId;
      const wasOpen = openId === id;
      // One game open at a time.
      root.querySelectorAll('.game-item.is-open').forEach((it) => {
        it.classList.remove('is-open');
        it.querySelector('.game-row')?.setAttribute('aria-expanded', 'false');
        (it.querySelector('.type-list') as HTMLElement | null)?.setAttribute('hidden', '');
      });
      openId = wasOpen ? null : id;
      if (!wasOpen) {
        const item = toggle.parentElement as HTMLElement;
        item.classList.add('is-open');
        toggle.setAttribute('aria-expanded', 'true');
        item.querySelector('.type-list')?.removeAttribute('hidden');
        // Bring the whole list into view when it opens near the bottom of the screen.
        requestAnimationFrame(() => {
          const r = item.getBoundingClientRect();
          const bottom = window.innerHeight - 96;
          if (r.bottom > bottom) window.scrollBy({ top: Math.min(r.bottom - bottom, r.top - 72), behavior: 'smooth' });
        });
      }
      return;
    }
    const play = t.closest('[data-play]') as HTMLElement | null;
    if (play) open(play.dataset.play as GameId, (play.dataset.cat as PlayableCategory | undefined) ?? undefined);
  });
  render();
  return { onShow: render };
}
