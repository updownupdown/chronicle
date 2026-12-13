import '@fontsource-variable/inter';
import '@fontsource-variable/bricolage-grotesque/opsz.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/gallery.css';
import './styles/games.css';
import './styles/r10.css';
import { el } from './lib/dom';
import { getCollectionStats, getDayStreak } from './lib/progress';
import { icon, logoSvg, type IconName } from './components/icons';
import { ActionBar, ModeActions, type ModeContext, type ModeHandle } from './components/shell';
import { mountCollection } from './modes/collection';
import { mountHome } from './modes/home';
import { mountRiver } from './modes/river';
import { openSettings } from './app/settings';
import { applyAccent, GAME_BY_ID, type GameId } from './app/games';

type Tab = 'home' | 'explore' | 'progress';
type Route = Tab | `game:${GameId}`;

const TABS: Array<{ id: Tab; label: string; title: string; icon: IconName; mount: (ctx: ModeContext) => ModeHandle; keep?: boolean }> = [
  { id: 'home', label: 'Play', title: 'Chronicle', icon: 'home', mount: (ctx) => mountHome(ctx, (id) => openRoute(`game:${id}`)) },
  { id: 'explore', label: 'Explore', title: 'Explore', icon: 'explore', mount: mountRiver, keep: true },
  { id: 'progress', label: 'Progress', title: 'Progress', icon: 'progress', mount: mountCollection },
];

const ROUTE_KEY = 'chronicle_route';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

const app = document.querySelector<HTMLDivElement>('#app')!;
const settingsBtn = el('button', { type: 'button', class: 'round-btn', 'aria-label': 'Settings', html: icon('sliders', 20) });
const backBtn = el('button', { type: 'button', class: 'round-btn back-btn', 'aria-label': 'Back to games', html: icon('chevronLeft', 22) });
const brand = el('span', { class: 'top-brand', html: logoSvg(26) });
const gameDot = el('span', { class: 'game-dot', 'aria-hidden': 'true' });
const title = el('h1', { class: 'page-title', text: 'Chronicle' });
const streakCoin = el('span', { class: 'coin', role: 'img' });
const topbar = el(
  'header',
  { class: 'topbar' },
  el('div', { class: 'topbar-inner' }, el('div', { class: 'topbar-title' }, backBtn, brand, gameDot, title), el('div', { class: 'topbar-tools' }, streakCoin, settingsBtn))
);
const stage = el('main', { class: 'stage', id: 'main' });
const actions = new ActionBar();
const nav = el('nav', { class: 'bottom-nav', 'aria-label': 'Sections' });
const navInner = el('div', { class: 'bottom-nav-inner' });
nav.append(navInner);

const navButtons = new Map<Tab, HTMLButtonElement>();
for (const t of TABS) {
  const b = el('button', {
    type: 'button',
    class: 'nav-item',
    'aria-label': t.label,
    html: `${icon(t.icon, 22)}<span class="nav-label">${t.label}</span>${t.id === 'progress' ? '<span class="nav-count" data-count hidden></span>' : ''}`,
  });
  b.addEventListener('click', () => openRoute(t.id, true));
  navButtons.set(t.id, b);
  navInner.append(b);
}

app.append(topbar, stage, actions.el, nav);

interface Screen {
  route: Route;
  handle: ModeHandle;
  pane: HTMLElement;
  actions: ModeActions;
  scrollY: number;
  keep: boolean;
}

/** Games and Explore stay mounted while you go elsewhere, so a game in progress is still there when you come back. */
const screens = new Map<Route, Screen>();
let current: Screen | null = null;
/** True while the entry under the current game is the home page, so Back can simply go back. */
let pushedFromHome = false;

function updateCount() {
  const days = getDayStreak();
  streakCoin.innerHTML = `${icon('flame', 17)}<span>${days}</span>`;
  streakCoin.setAttribute('aria-label', `${days} ${days === 1 ? 'day' : 'days'} in a row`);
  streakCoin.title = `${days} ${days === 1 ? 'day' : 'days'} in a row`;
  streakCoin.classList.toggle('is-cold', days === 0);
  const { collectedCount } = getCollectionStats();
  const badge = nav.querySelector<HTMLElement>('[data-count]');
  if (badge) {
    badge.textContent = String(collectedCount);
    badge.hidden = collectedCount === 0;
  }
}

function isRoute(r: unknown): r is Route {
  if (typeof r !== 'string') return false;
  if (r === 'home' || r === 'explore' || r === 'progress') return true;
  return r.startsWith('game:') && r.slice(5) in GAME_BY_ID;
}

function defFor(route: Route): { title: string; color: string | null; keep: boolean; mount: (ctx: ModeContext) => ModeHandle } {
  if (route.startsWith('game:')) {
    const g = GAME_BY_ID[route.slice(5) as GameId];
    return { title: g.name, color: g.color, keep: true, mount: g.mount };
  }
  const t = TABS.find((x) => x.id === route)!;
  return { title: t.title, color: null, keep: !!t.keep, mount: t.mount };
}

function show(route: Route, force = false) {
  if (!force && current?.route === route) return;
  const def = defFor(route);
  if (current) {
    current.scrollY = window.scrollY;
    current.actions.hide();
    current.pane.hidden = true;
    if (!current.keep || (force && current.route === route)) {
      current.handle.destroy?.();
      current.pane.remove();
      screens.delete(current.route);
    }
  }
  const inGame = route.startsWith('game:');
  document.body.classList.toggle('in-game', inGame);
  applyAccent(def.color);
  gameDot.style.background = def.color ?? '';
  backBtn.hidden = !inGame;
  gameDot.hidden = !inGame;
  brand.hidden = route !== 'home';
  const tab: Tab = inGame ? 'home' : (route as Tab);
  for (const [id, b] of navButtons) {
    if (id === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  nav.inert = inGame;
  try {
    localStorage.setItem(ROUTE_KEY, route);
  } catch {
    /* ignore */
  }
  title.textContent = def.title;
  document.title = route === 'home' ? 'Chronicle' : `${def.title} · Chronicle`;

  let screen = screens.get(route);
  if (screen) {
    screen.pane.hidden = false;
    screen.actions.show();
    window.scrollTo({ top: screen.scrollY });
    screen.handle.onShow?.();
  } else {
    const pane = el('div', { class: 'stage-pane' });
    stage.append(pane);
    const modeActions = new ModeActions(actions);
    modeActions.active = true;
    actions.set(null);
    window.scrollTo({ top: 0 });
    const handle = def.mount({ stage: pane, actions: modeActions, onProgress: updateCount });
    screen = { route, handle, pane, actions: modeActions, scrollY: 0, keep: def.keep };
    screens.set(route, screen);
  }
  current = screen;
}

/** Go to a screen. Opening a game from home leaves a history entry, so the phone's back gesture returns home. */
function openRoute(route: Route, fromNav = false) {
  if (current?.route === route) {
    if (fromNav) window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  if (route.startsWith('game:') && current?.route === 'home') {
    history.pushState({ route }, '');
    pushedFromHome = true;
  } else {
    history.replaceState({ route }, '');
    pushedFromHome = false;
  }
  show(route);
}

backBtn.addEventListener('click', () => {
  if (pushedFromHome) history.back();
  else openRoute('home');
});

window.addEventListener('popstate', (e) => {
  const st = e.state as { route?: unknown } | null;
  // A sheet's own history entry: the sheet handles it.
  if (!st || !('route' in st)) return;
  if (isRoute(st.route)) {
    if (!String(st.route).startsWith('game:')) pushedFromHome = false;
    show(st.route);
  }
});

settingsBtn.addEventListener('click', () =>
  openSettings(() => {
    // Progress was loaded or erased: screens kept in the background start fresh.
    updateCount();
    const route = current?.route ?? 'home';
    for (const sc of screens.values()) {
      sc.handle.destroy?.();
      sc.pane.remove();
    }
    screens.clear();
    current = null;
    show(route, true);
  })
);

function startRoute(): Route {
  try {
    const saved = localStorage.getItem(ROUTE_KEY);
    if (saved === 'explore' || saved === 'progress') return saved;
  } catch {
    /* ignore */
  }
  return 'home';
}

updateCount();
const first = startRoute();
history.replaceState({ route: first }, '');
show(first);
