import '@fontsource-variable/outfit';
import './styles/main.css';
import { el } from './lib/dom';
import { icon, logoSvg } from './components/icons';
import { ActionBar, ModeActions, type ModeHandle } from './components/shell';
import { mountHome } from './modes/home';
import { openSettings } from './app/settings';
import { applyAccent, GAMES, GAME_BY_ID, type GameId, type ModeMount } from './app/games';
import { checkOnLaunch } from './lib/update';
import { lastCategory, rememberCategory, type PlayableCategory } from './lib/deck';

type Route = 'home' | `game:${GameId}`;

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
    void checkOnLaunch();
    // Ask the browser to keep scores and streaks even when the phone runs low on space.
    void navigator.storage?.persist?.().catch(() => false);
  });
  // A PWA left open in the background counts as launched again when it comes back.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkOnLaunch();
  });
}

const app = document.querySelector<HTMLDivElement>('#app')!;
const settingsBtn = el('button', { type: 'button', class: 'round-btn', 'aria-label': 'Settings', html: icon('sliders', 20) });
const backBtn = el('button', { type: 'button', class: 'round-btn back-btn', 'aria-label': 'Back to games', html: icon('chevronLeft', 22) });
const brand = el('span', { class: 'top-brand', html: logoSvg(26) });
const gameDot = el('span', { class: 'game-dot', 'aria-hidden': 'true' });
const title = el('h1', { class: 'page-title', text: 'Chronicle' });
const topbar = el(
  'header',
  { class: 'topbar' },
  el('div', { class: 'topbar-inner' }, el('div', { class: 'topbar-title' }, backBtn, brand, gameDot, title), el('div', { class: 'topbar-tools' }, settingsBtn))
);
const stage = el('main', { class: 'stage', id: 'main' });
const actions = new ActionBar();

app.append(topbar, stage, actions.el);

interface Screen {
  route: Route;
  handle: ModeHandle;
  pane: HTMLElement;
  actions: ModeActions;
  scrollY: number;
  keep: boolean;
  /** The card type the game was opened with, so picking another type starts a fresh game. */
  cat?: PlayableCategory;
}

/** Games stay mounted while you go back to home, so a game in progress is still there when you return. */
const screens = new Map<Route, Screen>();
let current: Screen | null = null;
let targetRoute: Route = 'home';
/** True while the entry under the current game is the home page, so Back can simply go back. */
let pushedFromHome = false;

function isRoute(r: unknown): r is Route {
  if (typeof r !== 'string') return false;
  if (r === 'home') return true;
  return r.startsWith('game:') && r.slice(5) in GAME_BY_ID;
}

function defFor(route: Route): { title: string; color: string | null; keep: boolean; load: () => Promise<ModeMount> } {
  if (route.startsWith('game:')) {
    const g = GAME_BY_ID[route.slice(5) as GameId];
    return { title: g.name, color: g.color, keep: true, load: g.load };
  }
  return {
    title: 'Chronicle',
    color: null,
    keep: false,
    load: async () => (ctx) => mountHome(ctx, openGame),
  };
}

async function show(route: Route, force = false) {
  if (!force && current?.route === route && targetRoute === route) return;
  targetRoute = route;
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
  brand.hidden = inGame;
  title.textContent = def.title;
  document.title = route === 'home' ? 'Chronicle' : `${def.title} · Chronicle`;

  let screen = screens.get(route);
  if (screen) {
    screen.pane.hidden = false;
    screen.actions.show();
    window.scrollTo({ top: screen.scrollY });
    screen.handle.onShow?.();
    current = screen;
    return;
  }

  const pane = el('div', { class: 'stage-pane' });
  stage.append(pane);
  const modeActions = new ModeActions(actions);
  modeActions.active = true;
  actions.set(null);
  window.scrollTo({ top: 0 });

  const mount = await def.load();
  // User navigated elsewhere while the game chunk was loading.
  if (targetRoute !== route) {
    pane.remove();
    return;
  }
  const handle = mount({ stage: pane, actions: modeActions, home: goHome });
  screen = { route, handle, pane, actions: modeActions, scrollY: 0, keep: def.keep, cat: route.startsWith('game:') ? lastCategory(route.slice(5)) : undefined };
  screens.set(route, screen);
  current = screen;
}

/** Open a game from Home. A new card type starts a fresh game; the same type picks up where you left off. */
function openGame(id: GameId, cat?: PlayableCategory) {
  const route: Route = `game:${id}`;
  if (cat) {
    rememberCategory(id, cat);
    const kept = screens.get(route);
    if (kept && kept !== current && kept.cat !== cat) {
      kept.handle.destroy?.();
      kept.pane.remove();
      screens.delete(route);
    }
  }
  openRoute(route);
}

/** Go to a screen. Opening a game from home leaves a history entry, so the phone's back gesture returns home. */
function openRoute(route: Route) {
  if (targetRoute === route && current?.route === route) return;
  if (route.startsWith('game:') && current?.route === 'home') {
    history.pushState({ route }, '');
    pushedFromHome = true;
  } else {
    history.replaceState({ route }, '');
    pushedFromHome = false;
  }
  void show(route);
}

function goHome() {
  if (pushedFromHome) history.back();
  else openRoute('home');
}
backBtn.addEventListener('click', goHome);

window.addEventListener('popstate', (e) => {
  const st = e.state as { route?: unknown } | null;
  // A sheet's own history entry: the sheet handles it.
  if (!st || !('route' in st)) return;
  if (isRoute(st.route)) {
    if (!String(st.route).startsWith('game:')) pushedFromHome = false;
    void show(st.route);
  }
});

settingsBtn.addEventListener('click', () =>
  openSettings(() => {
    const route = current?.route ?? 'home';
    for (const sc of screens.values()) {
      sc.handle.destroy?.();
      sc.pane.remove();
    }
    screens.clear();
    current = null;
    void show(route, true);
  })
);

history.replaceState({ route: 'home' }, '');
void show('home');

// Warm the shared card catalog in the background once Home has painted, so tapping any game feels instant.
// Then fetch every game's code once, so the service worker keeps it and each game opens offline too.
const warm = () => {
  void import('./data/catalog').then(() => {
    for (const g of GAMES) void g.load().catch(() => undefined);
  });
};
if ('requestIdleCallback' in window) {
  (window as Window & { requestIdleCallback: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback(warm, { timeout: 2500 });
} else {
  setTimeout(warm, 800);
}
