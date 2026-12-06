import type { Category } from '../types';
import { getCollectionStats } from '../lib/progress';

export type PlayableCategory = Category | 'all';

interface PickerConfig {
  title: string;
  subtitle: string;
  includeEras?: boolean;
  onSelect: (category: PlayableCategory) => void;
}

export function renderCategoryPicker(root: HTMLElement, cfg: PickerConfig): void {
  const stats = getCollectionStats();
  const nonEraTotal =
    stats.byCategory.Invention.total +
    stats.byCategory.Event.total +
    stats.byCategory.Person.total +
    stats.byCategory.Place.total;
  const nonEraCollected =
    stats.byCategory.Invention.collected +
    stats.byCategory.Event.collected +
    stats.byCategory.Person.collected +
    stats.byCategory.Place.collected;

  const allTotal = cfg.includeEras ? stats.totalCatalog : nonEraTotal;
  const allCollected = cfg.includeEras ? stats.collectedCount : nonEraCollected;

  const tiles: Array<{ key: PlayableCategory; label: string; total: number; collected: number; featured?: boolean }> = [
    { key: 'all', label: 'All Categories', total: allTotal, collected: allCollected, featured: true },
    { key: 'Invention', label: 'Inventions', ...stats.byCategory.Invention },
    { key: 'Event', label: 'Events', ...stats.byCategory.Event },
    { key: 'Person', label: 'People', ...stats.byCategory.Person },
    { key: 'Place', label: 'Places', ...stats.byCategory.Place },
  ];

  root.innerHTML = `
    <div class="picker-wrap">
      <div>
        <h2 class="picker-title">${cfg.title}</h2>
        <p class="picker-sub">${cfg.subtitle}</p>
      </div>

      <div class="cat-grid">
        ${tiles
          .map(
            (t) => `
          <button type="button" class="cat-tile ${t.featured ? 'featured' : ''}" data-pick-cat="${t.key}">
            <span class="cat-tile-name">
              <span class="pip-dot ${t.key}"></span>
              ${t.label}
            </span>
            <span class="cat-tile-meta">${t.total} cards · ${t.collected} collected</span>
          </button>`
          )
          .join('')}
      </div>
    </div>`;

  root.querySelectorAll<HTMLButtonElement>('[data-pick-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      cfg.onSelect((btn.dataset.pickCat as PlayableCategory) || 'all');
    });
  });
}
