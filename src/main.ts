import './styles/tokens.css';
import './styles/app.css';
import type { AppMode } from './types';
import { getCollectionStats } from './lib/progress';
import { mountCardDrop } from './components/modeCardDrop';
import { mountDateSlider } from './components/modeDateSlider';
import { mountOverlapMode } from './components/modeOverlap';
import { mountCollectionMode } from './components/modeCollection';
import { openSettingsModal } from './components/modals';

// Register lightweight service worker for PWA installability
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

let activeMode: AppMode = 'card-drop';

function updateCollectionCounters() {
  const { collectedCount } = getCollectionStats();
  document.querySelectorAll<HTMLElement>('[data-coll-badge]').forEach((el) => {
    el.textContent = String(collectedCount);
    el.style.display = collectedCount > 0 ? '' : 'none';
  });
}

function switchMode(mode: AppMode) {
  activeMode = mode;
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  renderApp();
}

function renderApp() {
  const app = document.querySelector<HTMLDivElement>('#app');
  if (!app) return;

  const { collectedCount } = getCollectionStats();

  app.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="topbar-inner">
          <div class="brand">
            <img src="./icon.svg" alt="" class="brand-mark" />
            <h1 class="brand-title">Chronicle</h1>
          </div>

          <nav class="desktop-nav" role="tablist" aria-label="Modes">
            <button type="button" class="nav-pill ${activeMode === 'card-drop' ? 'active' : ''}" data-mode="card-drop">Card Drop</button>
            <button type="button" class="nav-pill ${activeMode === 'date-slider' ? 'active' : ''}" data-mode="date-slider">Pin the Year</button>
            <button type="button" class="nav-pill ${activeMode === 'overlap' ? 'active' : ''}" data-mode="overlap">Overlap</button>
            <button type="button" class="nav-pill ${activeMode === 'collection' ? 'active' : ''}" data-mode="collection">
              Collection <span class="nav-count" data-coll-badge style="${collectedCount > 0 ? '' : 'display:none;'}">${collectedCount}</span>
            </button>
          </nav>

          <button type="button" class="icon-btn" id="open-settings-btn" aria-label="Settings" title="Settings">
            ⚙ Settings
          </button>
        </div>
      </header>

      <main class="main-stage" id="mode-stage"></main>

      <nav class="bottom-nav" role="tablist" aria-label="Navigation">
        <button type="button" class="bnav-item ${activeMode === 'card-drop' ? 'active' : ''}" data-mode="card-drop">
          <span class="bnav-icon">▤</span>
          <span>Card Drop</span>
        </button>
        <button type="button" class="bnav-item ${activeMode === 'date-slider' ? 'active' : ''}" data-mode="date-slider">
          <span class="bnav-icon">◎</span>
          <span>Pin Year</span>
        </button>
        <button type="button" class="bnav-item ${activeMode === 'overlap' ? 'active' : ''}" data-mode="overlap">
          <span class="bnav-icon">⧖</span>
          <span>Overlap</span>
        </button>
        <button type="button" class="bnav-item ${activeMode === 'collection' ? 'active' : ''}" data-mode="collection">
          <span class="bnav-icon">★</span>
          <span>Collection</span>
          <span class="bnav-dot" data-coll-badge style="${collectedCount > 0 ? '' : 'display:none;'}">${collectedCount}</span>
        </button>
      </nav>
    </div>`;

  app.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => switchMode(btn.dataset.mode as AppMode));
  });

  app.querySelector('#open-settings-btn')?.addEventListener('click', () => {
    openSettingsModal(() => renderApp());
  });

  const stage = app.querySelector<HTMLElement>('#mode-stage');
  if (!stage) return;

  if (activeMode === 'card-drop') mountCardDrop(stage, updateCollectionCounters);
  else if (activeMode === 'date-slider') mountDateSlider(stage, updateCollectionCounters);
  else if (activeMode === 'overlap') mountOverlapMode(stage, updateCollectionCounters);
  else if (activeMode === 'collection') mountCollectionMode(stage, () => switchMode('card-drop'));
}

renderApp();
