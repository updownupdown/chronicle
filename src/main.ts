import '@fontsource-variable/outfit';
import './styles/main.css';
import './styles/shared.css';
import './styles/games.css';
import './styles/finish.css';
import './styles/landscape.css';
import { el } from './lib/dom';
import { icon, logoSvg } from './components/icons';
import { ActionBar, ModeActions, type ModeHandle } from './components/shell';
import { mountHome } from './modes/home';
import { openSettings } from './app/settings';
import { applyAccent, EXTRAS, GAMES, GAME_BY_ID, type GameId, type ModeMount } from './app/games';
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
/** Counts screen changes, so a slow load that has been overtaken knows to stop. */
let turn = 0;

/** Each game has its own address, such as "#pin", so a refresh or a bookmark opens it again. */
const urlFor = (route: Route): string => location.pathname + location.search + (route === 'home' ? '' : `#${route.slice(5)}`);

function routeFromUrl(): Route {
  const route = `game:${location.hash.slice(1)}`;
  return isRoute(route) ? route : 'home';
}

function isRoute(r: unknown): r is Route {
  if (typeof r !== 'string') return false;
  if (r === 'home') return true;
  return r.startsWith('game:') && Object.hasOwn(GAME_BY_ID, r.slice(5));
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
  const mine = ++turn;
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

  // Until the new screen is ready there is nothing to put away.
  current = null;
  const slow = window.setTimeout(() => pane.append(el('p', { class: 'load-note muted', role: 'status', text: 'Loading…' })), 400);
  let mount: ModeMount;
  try {
    mount = await def.load();
  } catch {
    if (mine !== turn) pane.remove();
    else loadFailed(pane, route, 'This game couldn’t load. Check your connection, then try again.');
    return;
  } finally {
    window.clearTimeout(slow);
  }
  // Another screen was opened while this one was loading.
  if (mine !== turn) {
    pane.remove();
    return;
  }
  pane.replaceChildren();
  let handle: ModeHandle;
  try {
    handle = mount({ stage: pane, actions: modeActions, home: goHome });
  } catch (err) {
    console.error(err);
    // A round saved by an older version may be what broke it, so the next try starts fresh.
    if (route.startsWith('game:')) void import('./lib/rounds').then(({ dropRound }) => dropRound(route.slice(5)));
    modeActions.hide();
    loadFailed(pane, route, 'Something went wrong opening this game. Try again to start a fresh round.');
    return;
  }
  screen = { route, handle, pane, actions: modeActions, scrollY: 0, keep: def.keep, cat: route.startsWith('game:') ? lastCategory(route.slice(5)) : undefined };
  screens.set(route, screen);
  current = screen;
}

/** Says a screen didn't open, with a way to try again. A reload is needed: browsers remember a failed file until then. */
function loadFailed(pane: HTMLElement, route: Route, message: string) {
  const again = el('button', { type: 'button', class: 'btn btn-primary', text: 'Try again' });
  again.addEventListener('click', () => location.reload());
  pane.replaceChildren(el('div', { class: 'load-failed', role: 'alert' }, el('p', { text: message }), again));
  current = {
    route,
    pane,
    actions: new ModeActions(actions),
    scrollY: 0,
    keep: false,
    handle: {},
  };
}

/** Open a game from Home. A new card type starts a fresh game; the same type picks up where you left off. */
function openGame(id: GameId, cat?: PlayableCategory) {
  const route: Route = `game:${id}`;
  if (cat) rememberCategory(id, cat);
  const kept = screens.get(route);
  // A finished game would only show its old score, so one tap deals a new one.
  if (kept && kept !== current && ((cat && kept.cat !== cat) || kept.pane.querySelector('.summary-head'))) {
    kept.handle.destroy?.();
    kept.pane.remove();
    screens.delete(route);
  }
  openRoute(route);
}

/** Go to a screen. Opening a game from home leaves a history entry, so the phone's back gesture returns home. */
function openRoute(route: Route) {
  if (targetRoute === route && current?.route === route) return;
  if (route.startsWith('game:') && current?.route === 'home') {
    history.pushState({ route, fromHome: true }, '', urlFor(route));
    pushedFromHome = true;
  } else {
    history.replaceState({ route }, '', urlFor(route));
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
  const st = e.state as { route?: unknown; fromHome?: boolean } | null;
  if (!st) {
    // The address was typed or edited by hand.
    const route = routeFromUrl();
    history.replaceState({ route }, '', urlFor(route));
    pushedFromHome = false;
    void show(route);
    return;
  }
  // A sheet's own history entry: the sheet handles it.
  if (!('route' in st)) return;
  if (isRoute(st.route)) {
    pushedFromHome = Boolean(st.fromHome);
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

const startRoute = routeFromUrl();
pushedFromHome = Boolean((history.state as { fromHome?: boolean } | null)?.fromHome);
if (startRoute !== 'home' && !history.state) {
  // Opened straight at a game: put Home under it, so Back leads there and not out of the app.
  history.replaceState({ route: 'home' }, '', urlFor('home'));
  history.pushState({ route: startRoute, fromHome: true }, '', urlFor(startRoute));
  pushedFromHome = true;
} else {
  history.replaceState({ route: startRoute, fromHome: pushedFromHome }, '', urlFor(startRoute));
}
void show(startRoute);

// Warm the shared card catalog in the background once Home has painted, so tapping any game feels instant.
// Then fetch every game's code once, so the service worker keeps it and each game opens offline too.
const warm = () => {
  void import('./data/catalog')
    .then(() => {
      for (const g of [...GAMES, ...EXTRAS]) void g.load().catch(() => undefined);
    })
    .catch(() => undefined);
};
if ('requestIdleCallback' in window) {
  (window as Window & { requestIdleCallback: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback(warm, { timeout: 2500 });
} else {
  setTimeout(warm, 800);
}
