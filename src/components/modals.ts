import type { HistoricalItem } from '../types';
import { getMeanwhileContext, ITEM_BY_ID } from '../data/catalog';
import { formatItemDate, formatSpanLabel, formatYear } from '../lib/time';
import {
  exportProgressJson,
  getCardProgress,
  getCollectionStats,
  getFamiliarityLabel,
  getSettings,
  importProgressJson,
  resetAllProgress,
  updateSettings,
} from '../lib/progress';
import { getOriginalWikiImage } from '../lib/art';
import { fetchWikiSummary } from '../lib/wiki';
import { escapeHtml, renderArtFrame } from './cardArt';
import { renderStreakPips } from './playingCard';
import { renderMiniWorldMap } from './worldMap';

let activeBackdrop: HTMLDivElement | null = null;

// Capture native PWA beforeinstallprompt event if available
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e as BeforeInstallPromptEvent;
});

export function closeModal(): void {
  if (activeBackdrop) {
    activeBackdrop.remove();
    activeBackdrop = null;
  }
}

function createModal(html: string): HTMLDivElement {
  closeModal();
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal-sheet" role="dialog" aria-modal="true">${html}</div>`;
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      document.removeEventListener('keydown', onKey);
      closeModal();
    }
  };
  document.addEventListener('keydown', onKey);
  document.body.appendChild(backdrop);
  activeBackdrop = backdrop;

  backdrop.querySelector('[data-close-modal]')?.addEventListener('click', closeModal);
  return backdrop;
}

/* =========================================
   1. Custom Confirm Modal (End Game / Reset)
   ========================================= */
export function openConfirmDialog(opts: {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
}): void {
  const modal = createModal(`
    <div class="modal-head">
      <h3 class="modal-title">${escapeHtml(opts.title)}</h3>
      <button type="button" class="modal-close" data-close-modal aria-label="Close">✕</button>
    </div>
    <p style="margin:0;color:var(--ui-ink-secondary);font-size:0.9rem;">${escapeHtml(opts.message)}</p>
    <div class="modal-footer">
      <button type="button" class="btn btn-ghost btn-sm" data-close-modal>${escapeHtml(opts.cancelLabel ?? 'Keep Playing')}</button>
      <button type="button" class="btn btn-sm ${opts.danger ? 'btn-danger' : 'btn-primary'}" id="confirm-ok-btn">${escapeHtml(opts.confirmLabel)}</button>
    </div>
  `);

  modal.querySelector('#confirm-ok-btn')?.addEventListener('click', () => {
    closeModal();
    opts.onConfirm();
  });
}

/* =========================================
   2. Quick Info Modal (Before OR After Placing)
   ========================================= */
export function openCardInfoModal(item: HistoricalItem, opts: { revealed: boolean }): void {
  const rec = getCardProgress(item.id);
  const famLabel = getFamiliarityLabel(rec);

  if (!opts.revealed) {
    // Pre-placement: spoiler-free clue & context only!
    createModal(`
      <div class="modal-head">
        <div>
          <div style="font-size:0.72rem;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--brass);margin-bottom:0.2rem;">
            ${escapeHtml(item.category)} · ${escapeHtml(item.region)}
          </div>
          <h3 class="modal-title">${escapeHtml(item.title)}</h3>
        </div>
        <button type="button" class="modal-close" data-close-modal aria-label="Close">✕</button>
      </div>

      <div class="modal-box">
        <div class="modal-box-label">Clue (${escapeHtml(item.anchorVerb)} · Date Hidden)</div>
        <p style="margin:0;color:var(--ui-ink);font-size:0.92rem;line-height:1.5;">${escapeHtml(item.clue)}</p>
      </div>

      <div style="display:flex;align-items:center;justify-content:space-between;font-size:0.78rem;color:var(--ui-ink-muted);">
        <span>Collection status: <strong style="color:var(--ui-ink);">${escapeHtml(famLabel)}</strong></span>
        ${renderStreakPips(rec?.streak ?? 0, Boolean(rec?.collected))}
      </div>
    `);
    return;
  }

  // Post-placement / Collection: full quick facts + Meanwhile + Wiki modal CTA
  const ctx = getMeanwhileContext(item);
  const chips: string[] = [];
  for (const p of ctx.alivePeople.slice(0, 2)) {
    chips.push(`
      <button type="button" class="meanwhile-btn" data-mw-id="${p.item.id}">
        <span><strong>${escapeHtml(p.item.title)}</strong> (${p.age === 0 ? 'born this year' : `age ${p.age}`})</span>
        <span class="mono" style="color:var(--ui-ink-muted);font-size:0.72rem;">Alive</span>
      </button>`);
  }
  for (const e of ctx.activeEras.slice(0, 2)) {
    chips.push(`
      <button type="button" class="meanwhile-btn" data-mw-id="${e.id}">
        <span><strong>${escapeHtml(e.title)}</strong></span>
        <span class="mono" style="color:var(--ui-ink-muted);font-size:0.72rem;">${escapeHtml(formatSpanLabel(e))}</span>
      </button>`);
  }
  for (const m of ctx.nearbyMoments.slice(0, 2)) {
    chips.push(`
      <button type="button" class="meanwhile-btn" data-mw-id="${m.id}">
        <span><strong>${escapeHtml(m.title)}</strong></span>
        <span class="mono" style="color:var(--ui-ink-muted);font-size:0.72rem;">${escapeHtml(formatYear(m.year))}</span>
      </button>`);
  }

  const modal = createModal(`
    <div class="modal-head">
      <div>
        <div style="font-size:0.72rem;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--brass);margin-bottom:0.2rem;">
          ${escapeHtml(item.category)} · ${escapeHtml(item.region)}
        </div>
        <h3 class="modal-title">${escapeHtml(item.title)}</h3>
        <div class="mono" style="color:var(--brass-bright);font-size:0.9rem;font-weight:600;margin-top:0.2rem;">
          ${escapeHtml(item.anchorVerb)}: ${escapeHtml(formatItemDate(item))}
        </div>
      </div>
      <button type="button" class="modal-close" data-close-modal aria-label="Close">✕</button>
    </div>

    <div style="display:flex;align-items:center;justify-content:space-between;font-size:0.78rem;color:var(--ui-ink-muted);">
      <span>Familiarity: <strong style="color:var(--ui-ink);">${escapeHtml(famLabel)}</strong></span>
      ${renderStreakPips(rec?.streak ?? 0, Boolean(rec?.collected))}
    </div>

    <div class="modal-box" style="border-color:rgba(220,167,84,0.35);">
      <div class="modal-box-label">Time-Warp Anchor</div>
      <p style="margin:0;color:var(--ui-ink);line-height:1.45;">${escapeHtml(item.hook)}</p>
    </div>

    <div class="modal-box">
      <div class="modal-box-label">Why It Mattered</div>
      <p style="margin:0;line-height:1.45;">${escapeHtml(item.whyItMattered)}</p>
    </div>

    ${
      chips.length > 0
        ? `<div class="modal-box">
            <div class="modal-box-label">Meanwhile around ${escapeHtml(formatYear(item.year))}</div>
            <div style="display:flex;flex-direction:column;gap:0.35rem;margin-top:0.35rem;">${chips.join('')}</div>
          </div>`
        : ''
    }

    <div class="modal-footer">
      <button type="button" class="btn btn-ghost btn-sm" data-close-modal>Close</button>
      <button type="button" class="btn btn-primary btn-sm" id="open-wiki-from-info">Wikipedia &amp; Map →</button>
    </div>
  `);

  modal.querySelector('#open-wiki-from-info')?.addEventListener('click', () => openWikiModal(item));
  modal.querySelectorAll<HTMLButtonElement>('[data-mw-id]').forEach((b) => {
    b.addEventListener('click', () => {
      const target = ITEM_BY_ID[b.dataset.mwId ?? ''];
      if (target) openCardInfoModal(target, { revealed: true });
    });
  });
}

/* =========================================
   3. Dedicated Wikipedia Learning Modal
   ========================================= */
export function openWikiModal(item: HistoricalItem): void {
  const origUrl = getOriginalWikiImage(item);
  let showOriginal = false;

  const renderWiki = () => {
    const modal = createModal(`
      <div class="modal-head">
        <div>
          <div style="font-size:0.72rem;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--brass);margin-bottom:0.2rem;">
            Wikipedia · ${escapeHtml(item.category)}
          </div>
          <h3 class="modal-title">${escapeHtml(item.title)}</h3>
          <div class="mono" style="color:var(--brass-bright);font-size:0.86rem;font-weight:600;margin-top:0.15rem;">
            ${escapeHtml(item.anchorVerb)}: ${escapeHtml(formatItemDate(item))}
            ${item.spanStart !== undefined && item.spanEnd !== undefined ? ` <span style="color:var(--ui-ink-muted);font-weight:400;">(${escapeHtml(formatSpanLabel(item))})</span>` : ''}
          </div>
        </div>
        <button type="button" class="modal-close" data-close-modal aria-label="Close">✕</button>
      </div>

      <div>
        ${renderArtFrame(item, { useOriginal: showOriginal, originalUrl: origUrl ?? undefined })}
        ${
          origUrl
            ? `<div style="display:flex;justify-content:space-between;align-items:center;margin-top:0.4rem;font-size:0.74rem;color:var(--ui-ink-muted);">
                <span>${showOriginal ? 'Original Wikimedia Commons image' : 'Chronicle gouache card art'}</span>
                <button type="button" class="btn btn-ghost btn-sm" style="min-height:28px;padding:0.2rem 0.55rem;font-size:0.74rem;" id="wiki-toggle-img">
                  ${showOriginal ? 'Show Gouache' : 'Original Photo'}
                </button>
              </div>`
            : ''
        }
      </div>

      <div class="modal-box" id="wiki-extract-box">
        <div class="modal-box-label">Wikipedia Summary</div>
        <p style="margin:0;">Loading from Wikipedia…</p>
      </div>

      <div class="modal-box" style="display:flex;align-items:center;gap:0.8rem;">
        ${renderMiniWorldMap(item)}
        <div style="font-size:0.8rem;">
          <div style="font-weight:600;color:var(--ui-ink);">${escapeHtml(item.region)}</div>
          <div class="mono" style="color:var(--ui-ink-muted);margin-top:0.15rem;">${item.coords[0].toFixed(1)}°, ${item.coords[1].toFixed(1)}°</div>
          <p style="margin:0.35rem 0 0;font-size:0.76rem;color:var(--ui-ink-secondary);">${escapeHtml(item.hook)}</p>
        </div>
      </div>

      <div class="modal-footer">
        <button type="button" class="btn btn-ghost btn-sm" id="wiki-back-info">← Quick Facts</button>
        <a class="btn btn-primary btn-sm" style="text-decoration:none;" href="https://en.wikipedia.org/wiki/${encodeURIComponent(item.wikiSlug)}" target="_blank" rel="noopener noreferrer">Full Article ↗</a>
      </div>
    `);

    modal.querySelector('#wiki-toggle-img')?.addEventListener('click', () => {
      showOriginal = !showOriginal;
      renderWiki();
    });
    modal.querySelector('#wiki-back-info')?.addEventListener('click', () => openCardInfoModal(item, { revealed: true }));

    const box = modal.querySelector('#wiki-extract-box');
    fetchWikiSummary(item.wikiSlug).then((summary) => {
      if (!box) return;
      if (!summary) {
        box.innerHTML = `
          <div class="modal-box-label">Wikipedia Summary</div>
          <p style="margin:0;">Unable to load live extract right now. Tap <strong>Full Article</strong> below to open Wikipedia directly.</p>`;
        return;
      }
      box.innerHTML = `
        <div class="modal-box-label">From Wikipedia · ${escapeHtml(summary.title)}</div>
        <p style="margin:0;color:var(--ui-ink);line-height:1.55;">${escapeHtml(summary.extract)}</p>`;
    });
  };

  renderWiki();
}

/* =========================================
   4. Settings Modal (Install App, Import/Export, Reset)
   ========================================= */
export function openSettingsModal(onDataChanged: () => void): void {
  const renderSettings = () => {
    const stats = getCollectionStats();
    const settings = getSettings();
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;

    const modal = createModal(`
      <div class="modal-head">
        <h3 class="modal-title">Settings</h3>
        <button type="button" class="modal-close" data-close-modal aria-label="Close">✕</button>
      </div>

      <div class="modal-box">
        <div class="modal-box-label">Install Chronicle App</div>
        ${
          isStandalone
            ? `<p style="margin:0;color:var(--good);">Chronicle is installed on your device.</p>`
            : deferredInstallPrompt
              ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;">
                  <span>Install on your home screen for full-screen offline play.</span>
                  <button type="button" class="btn btn-primary btn-sm" id="pwa-install-btn">Install</button>
                </div>`
              : `<p style="margin:0;line-height:1.45;">
                  To install as an app: on iOS Safari tap <strong>Share → Add to Home Screen</strong>; on Android Chrome tap <strong>Menu (⋮) → Install app</strong>.
                </p>`
        }
      </div>

      <div class="modal-box" style="padding:0.2rem 0.85rem;">
        <div class="setting-row">
          <div>
            <div style="font-weight:600;color:var(--ui-ink);font-size:0.86rem;">Show year range on pointer</div>
            <div style="font-size:0.76rem;color:var(--ui-ink-muted);">Display target gap dates while scrolling in Card Drop</div>
          </div>
          <input type="checkbox" id="set-pointer-range" ${settings.showPointerRange ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--brass);" />
        </div>
      </div>

      <div class="modal-box">
        <div class="modal-box-label">Progress &amp; Collection Backup</div>
        <p style="margin:0 0 0.7rem;font-size:0.82rem;">
          <strong class="mono" style="color:var(--ui-ink);">${stats.collectedCount} / ${stats.totalCatalog}</strong> cards collected ·
          <strong class="mono" style="color:var(--ui-ink);">${stats.seenCount}</strong> cards played.
          Familiarity is tracked automatically so newer &amp; missed cards show up more often.
        </p>
        <div style="display:flex;flex-wrap:wrap;gap:0.45rem;">
          <button type="button" class="btn btn-sm" id="set-export-btn">Export JSON</button>
          <label class="btn btn-sm" style="cursor:pointer;">
            Import JSON
            <input type="file" id="set-import-input" accept="application/json" style="display:none;" />
          </label>
          <button type="button" class="btn btn-danger btn-sm" id="set-reset-btn">Reset Progress</button>
        </div>
        <div id="set-status-msg" style="margin-top:0.5rem;font-size:0.78rem;color:var(--good);"></div>
      </div>
    `);

    modal.querySelector('#pwa-install-btn')?.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      await deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      renderSettings();
    });

    modal.querySelector<HTMLInputElement>('#set-pointer-range')?.addEventListener('change', (e) => {
      updateSettings({ showPointerRange: (e.target as HTMLInputElement).checked });
      onDataChanged();
    });

    modal.querySelector('#set-export-btn')?.addEventListener('click', () => {
      const blob = new Blob([exportProgressJson()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'chronicle-backup.json';
      a.click();
      URL.revokeObjectURL(url);
      const msg = modal.querySelector('#set-status-msg');
      if (msg) msg.textContent = 'Backup downloaded.';
    });

    modal.querySelector<HTMLInputElement>('#set-import-input')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const ok = importProgressJson(await file.text());
      const msg = modal.querySelector('#set-status-msg');
      if (ok) {
        onDataChanged();
        renderSettings();
      } else if (msg) {
        msg.textContent = 'Invalid backup file.';
      }
    });

    modal.querySelector('#set-reset-btn')?.addEventListener('click', () => {
      openConfirmDialog({
        title: 'Reset all progress?',
        message: 'This clears your Collection and card familiarity history on this device.',
        confirmLabel: 'Reset Everything',
        cancelLabel: 'Cancel',
        danger: true,
        onConfirm: () => {
          resetAllProgress();
          onDataChanged();
        },
      });
    });
  };

  renderSettings();
}
