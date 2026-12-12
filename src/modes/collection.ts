import type { Category, HistoricalItem } from '../types';
import { CATALOG } from '../data/catalog';
import { el, escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { COLLECT_STREAK_TARGET, getCollectionStats, loadProgress } from '../lib/progress';
import { formatItemDate } from '../lib/time';
import { categoryBadge, CATEGORY_PLURAL, icon } from '../components/icons';
import { openLearnSheet } from '../components/learn';
import type { ModeContext, ModeHandle } from '../components/shell';
import { modeHead } from './common';

type Filter = 'all' | 'collected' | Category;

const FILTER_KEY = 'chronicle_collection_filter';

export function mountCollection(ctx: ModeContext): ModeHandle {
  ctx.actions.set(null);
  let filter: Filter = (localStorage.getItem(FILTER_KEY) as Filter | null) ?? 'all';

  const root = el('div', { class: 'stack' });
  ctx.stage.append(root);
  const head = modeHead('Collection');
  const stats = el('div', { class: 'coll-stats' });
  const intro = el('p', {
    class: 'muted',
    text: `Every card in the game. Get one right ${COLLECT_STREAK_TARGET} times in a row to collect it. Tap any card to read its story.`,
  });
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Show' });
  const grid = el('div', { class: 'coll-grid' });
  root.append(head.node, stats, intro, chips, grid);

  const options: Array<{ f: Filter; label: string }> = [
    { f: 'all', label: 'All' },
    { f: 'collected', label: 'Collected' },
    { f: 'Invention', label: CATEGORY_PLURAL.Invention },
    { f: 'Person', label: CATEGORY_PLURAL.Person },
    { f: 'Event', label: CATEGORY_PLURAL.Event },
    { f: 'Place', label: CATEGORY_PLURAL.Place },
    { f: 'Era', label: CATEGORY_PLURAL.Era },
  ];
  for (const o of options) {
    const isCat = o.f !== 'all' && o.f !== 'collected';
    const b = el('button', {
      type: 'button',
      class: `chip${isCat ? '' : ' no-badge'}`,
      'aria-pressed': String(o.f === filter),
      html: `${isCat ? categoryBadge(o.f as Category, 'sm') : o.f === 'collected' ? icon('star', 18) : ''}<span>${o.label}</span>`,
    });
    b.addEventListener('click', () => {
      filter = o.f;
      try {
        localStorage.setItem(FILTER_KEY, filter);
      } catch {
        /* ignore */
      }
      chips.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      renderGrid();
    });
    chips.append(b);
  }

  grid.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('[data-item]') as HTMLElement | null;
    const item = CATALOG.find((i) => i.id === btn?.dataset.item);
    if (item) openLearnSheet(item);
  });

  function renderStats() {
    const s = getCollectionStats();
    stats.innerHTML = `
      <div class="stat"><span class="stat-num">${s.collectedCount}</span><span class="stat-label">collected</span></div>
      <div class="stat"><span class="stat-num">${s.seenCount}</span><span class="stat-label">seen</span></div>
      <div class="stat"><span class="stat-num">${s.totalCatalog}</span><span class="stat-label">cards</span></div>`;
    head.setRight(`${s.collectedCount} of ${s.totalCatalog}`);
  }

  function cardHtml(item: HistoricalItem, records: ReturnType<typeof loadProgress>['records']): string {
    const rec = records[item.id];
    const seen = Boolean(rec);
    const collected = Boolean(rec?.collected);
    const streak = Math.min(COLLECT_STREAK_TARGET, rec?.streak ?? 0);
    const pips = collected
      ? `<span class="coll-star">${icon('star', 18)} Collected</span>`
      : `<span class="pips" aria-label="${streak} of ${COLLECT_STREAK_TARGET} in a row">${Array.from({ length: COLLECT_STREAK_TARGET }, (_, i) => `<span class="pip${i < streak ? ' is-on' : ''}"></span>`).join('')}</span>`;
    return `<button type="button" class="coll-card${collected ? ' is-collected' : ''}${seen ? '' : ' is-unseen'}" data-item="${escapeHtml(item.id)}">
      <span class="coll-media">${artHtml(item, { alt: false })}${categoryBadge(item.category, 'sm')}</span>
      <span class="coll-body">
        <span class="coll-title">${escapeHtml(item.title)}</span>
        <span class="coll-meta">${seen ? escapeHtml(formatItemDate(item)) : 'Not played yet'}</span>
        ${pips}
      </span>
    </button>`;
  }

  function renderGrid() {
    const records = loadProgress().records;
    const items = CATALOG.filter((i) => {
      if (filter === 'all') return true;
      if (filter === 'collected') return Boolean(records[i.id]?.collected);
      return i.category === filter;
    }).sort((a, b) => a.year - b.year);
    grid.innerHTML = items.length
      ? items.map((i) => cardHtml(i, records)).join('')
      : `<p class="muted">Nothing here yet. Get a card right ${COLLECT_STREAK_TARGET} times in a row and it lands here.</p>`;
  }

  renderStats();
  renderGrid();
  return {};
}
