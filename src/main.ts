import './styles/tokens.css';
import './styles/app.css';
import './styles/gallery.css';
import { el } from './lib/dom';
import { getCollectionStats, getDayStreak } from './lib/progress';
import { icon, type IconName } from './components/icons';
import { ActionBar, type ModeContext, type ModeHandle } from './components/shell';
import { mountCardDrop } from './modes/cardDrop';
import { mountPinYear } from './modes/pinYear';
import { mountOverlap } from './modes/overlap';
import { mountCollection } from './modes/collection';
import { openSettings } from './app/settings';

type Mode = 'drop' | 'pin' | 'overlap' | 'collection';

const MODES: Array<{ id: Mode; label: string; title: string; icon: IconName; mount: (ctx: ModeContext) => ModeHandle }> = [
  { id: 'drop', label: 'Card Drop', title: 'Card Drop', icon: 'navDrop', mount: mountCardDrop },
  { id: 'pin', label: 'Pin Year', title: 'Pin the Year', icon: 'navPin', mount: mountPinYear },
  { id: 'overlap', label: 'Overlap', title: 'Overlap', icon: 'navOverlap', mount: mountOverlap },
  { id: 'collection', label: 'Collection', title: 'Collection', icon: 'navCollection', mount: mountCollection },
];

const MODE_KEY = 'chronicle_mode';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}


const app = document.querySelector<HTMLDivElement>('#app')!;
const settingsBtn = el('button', { type: 'button', class: 'round-btn', 'aria-label': 'Settings', html: icon('sliders', 20) });
const title = el('h1', { class: 'page-title', text: 'Chronicle' });
const streakCoin = el('span', { class: 'coin', role: 'img' });
const topbar = el(
  'header',
  { class: 'topbar' },
  el('div', { class: 'topbar-inner' }, title, el('div', { class: 'topbar-tools' }, streakCoin, settingsBtn))
);
const stage = el('main', { class: 'stage', id: 'main' });
const actions = new ActionBar();
const nav = el('nav', { class: 'bottom-nav', 'aria-label': 'Games' });
const navInner = el('div', { class: 'bottom-nav-inner' });
nav.append(navInner);

const navButtons = new Map<Mode, HTMLButtonElement>();
for (const m of MODES) {
  const b = el('button', {
    type: 'button',
    class: 'nav-item',
    'aria-label': m.label,
    html: `${icon(m.icon, 22)}<span class="nav-label">${m.label}</span>${m.id === 'collection' ? '<span class="nav-count" data-count hidden></span>' : ''}`,
  });
  b.addEventListener('click', () => switchMode(m.id));
  navButtons.set(m.id, b);
  navInner.append(b);
}

app.append(topbar, stage, actions.el, nav);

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

let current: { mode: Mode; handle: ModeHandle } | null = null;

function switchMode(mode: Mode, force = false) {
  if (!force && current?.mode === mode) return;
  current?.handle.destroy?.();
  stage.innerHTML = '';
  actions.set(null);
  window.scrollTo({ top: 0 });
  for (const [id, b] of navButtons) {
    if (id === mode) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* ignore */
  }
  const def = MODES.find((m) => m.id === mode) ?? MODES[0];
  title.textContent = def.title;
  document.title = `${def.title} · Chronicle`;
  current = { mode: def.id, handle: def.mount({ stage, actions, onProgress: updateCount }) };
}

settingsBtn.addEventListener('click', () =>
  openSettings(() => {
    updateCount();
    if (current?.mode === 'collection') switchMode('collection', true);
  })
);

updateCount();
const saved = localStorage.getItem(MODE_KEY) as Mode | null;
switchMode(saved && MODES.some((m) => m.id === saved) ? saved : 'drop');
