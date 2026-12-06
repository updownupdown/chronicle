import type { Category } from '../types';
import { getCollectedItems, getCollectionStats } from '../lib/progress';
import { openCardInfoModal } from './modals';
import { renderPlayingCard } from './playingCard';

export function mountCollectionMode(root: HTMLElement, onStartPlaying: () => void): void {
  let filterCat: Category | 'all' = 'all';

  function render() {
    const stats = getCollectionStats();
    const collected = getCollectedItems();
    const visible =
      filterCat === 'all' ? collected : collected.filter((item) => item.category === filterCat);

    if (collected.length === 0) {
      root.innerHTML = `
        <div class="coll-empty">
          <div style="font-size:2rem;color:var(--brass);margin-bottom:0.4rem;">✦</div>
          <h2 style="font-family:var(--font-display);font-size:1.35rem;margin:0 0 0.4rem;">Your Collection is Empty</h2>
          <p style="margin:0 0 1.15rem;color:var(--ui-ink-secondary);font-size:0.88rem;line-height:1.5;">
            Answer any card right <strong>3 times in a row</strong> to permanently add it to your cabinet.
          </p>
          <div class="mono" style="font-size:0.78rem;color:var(--ui-ink-muted);margin-bottom:1.15rem;">
            0 / ${stats.totalCatalog} collected${stats.inProgressCount > 0 ? ` · ${stats.inProgressCount} in progress` : ''}
          </div>
          <button type="button" class="btn btn-primary" id="coll-go-play">Play Card Drop</button>
        </div>`;

      root.querySelector('#coll-go-play')?.addEventListener('click', onStartPlaying);
      return;
    }

    root.innerHTML = `
      <div class="coll-header">
        <div>
          <h2 style="font-family:var(--font-display);font-size:1.35rem;margin:0;">Collection</h2>
          <div class="mono" style="font-size:0.76rem;color:var(--ui-ink-muted);margin-top:0.15rem;">
            ${stats.collectedCount} / ${stats.totalCatalog} collected${stats.inProgressCount > 0 ? ` · ${stats.inProgressCount} on a streak` : ''}
          </div>
        </div>
      </div>

      <div class="filter-strip">
        ${(['all', 'Invention', 'Event', 'Person', 'Place', 'Era'] as const)
          .map((c) => {
            const count =
              c === 'all'
                ? collected.length
                : collected.filter((i) => i.category === c).length;
            return `<button type="button" class="filter-chip ${filterCat === c ? 'active' : ''}" data-coll-cat="${c}">
              ${c === 'all' ? 'All' : c + 's'} (${count})
            </button>`;
          })
          .join('')}
      </div>

      ${
        visible.length === 0
          ? `<div class="coll-empty" style="margin-top:1rem;padding:1.5rem;">
              <p style="margin:0;color:var(--ui-ink-secondary);font-size:0.88rem;">No ${filterCat.toLowerCase()}s collected yet.</p>
            </div>`
          : `<div class="coll-grid">
              ${visible
                .map((item) =>
                  renderPlayingCard(item, {
                    showYear: true,
                    compact: true,
                    cardAttr: `data-coll-id="${item.id}" style="cursor:pointer;"`,
                    infoButtonAttr: `data-coll-info="${item.id}"`,
                  })
                )
                .join('')}
            </div>`
      }`;

    root.querySelectorAll<HTMLButtonElement>('[data-coll-cat]').forEach((b) => {
      b.addEventListener('click', () => {
        filterCat = (b.dataset.collCat as Category | 'all') || 'all';
        render();
      });
    });

    root.querySelectorAll<HTMLElement>('[data-coll-id]').forEach((el) => {
      el.addEventListener('click', () => {
        const item = collected.find((i) => i.id === el.dataset.collId);
        if (item) openCardInfoModal(item, { revealed: true });
      });
    });
  }

  render();
}
