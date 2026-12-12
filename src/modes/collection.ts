import type { Category, HistoricalItem } from '../types';
import { CATALOG } from '../data/catalog';
import { el, escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { COLLECT_STREAK_TARGET, getCollectionStats, loadProgress } from '../lib/progress';
import { formatItemDate } from '../lib/time';
import { CATEGORY_PLURAL, icon } from '../components/icons';
import { openLearnSheet } from '../components/learn';
import type { ModeContext, ModeHandle } from '../components/shell';

type Filter = 'all' | 'collected' | Category;

const FILTER_KEY = 'chronicle_collection_filter';

export function mountCollection(ctx: ModeContext): ModeHandle {
  ctx.actions.set(null);
  let filter: Filter = (localStorage.getItem(FILTER_KEY) as Filter | null) ?? 'all';

  const root = el('div', { class: 'stack coll' });
  ctx.stage.append(root);
  const stats = el('div', { class: 'coll-summary' });
  const chips = el('div', { class: 'chips coll-chips', role: 'group', 'aria-label': 'Show' });
  const grid = el('div', { class: 'coll-wall' });
  root.append(stats, chips, grid);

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
    const b = el('button', {
      type: 'button',
      class: 'chip',
      'aria-pressed': String(o.f === filter),
      html: `<span>${o.label}</span>`,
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
    const pct = s.totalCatalog ? s.collectedCount / s.totalCatalog : 0;
    const r = 26;
    const c = 2 * Math.PI * r;
    const away = s.nearlyCount ? ` · ${s.nearlyCount} one answer away` : s.seenCount ? ` · ${s.seenCount} seen` : '';
    stats.innerHTML = `
      <svg class="ring" width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="${r}" fill="none" class="ring-bg" stroke-width="8"/>
        <circle cx="32" cy="32" r="${r}" fill="none" class="ring-fg" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(c * pct).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 32 32)"${pct === 0 ? ' hidden' : ''}/>
        <text x="32" y="37" text-anchor="middle">${Math.round(pct * 100)}%</text>
      </svg>
      <div><div class="coll-count">${s.collectedCount} of ${s.totalCatalog}</div><div class="coll-sub">collected${away}</div></div>`;
    stats.setAttribute('aria-label', `${s.collectedCount} of ${s.totalCatalog} cards collected. Get a card right ${COLLECT_STREAK_TARGET} times in a row to collect it.`);
    stats.setAttribute('role', 'group');
  }

  function cardHtml(item: HistoricalItem, records: ReturnType<typeof loadProgress>['records'], i: number): string {
    const rec = records[item.id];
    const seen = Boolean(rec);
    const collected = Boolean(rec?.collected);
    const streak = Math.min(COLLECT_STREAK_TARGET, rec?.streak ?? 0);
    const mark = collected
      ? `<span class="wall-mark is-star" aria-label="Collected">${icon('star', 16)}</span>`
      : seen
        ? `<span class="wall-mark" aria-label="${streak} of ${COLLECT_STREAK_TARGET} in a row">${Array.from({ length: COLLECT_STREAK_TARGET }, (_, k) => `<i class="${k < streak ? 'is-on' : ''}"></i>`).join('')}</span>`
        : '';
    const tall = i % 4 === 0 || i % 4 === 3;
    return `<button type="button" class="wall-tile${tall ? ' is-tall' : ''}${collected ? ' is-collected' : ''}${seen ? '' : ' is-unseen'}" data-item="${escapeHtml(item.id)}">
      ${artHtml(item, { alt: false })}
      <span class="wall-fade"></span>${mark}
      <span class="wall-text"><span class="wall-title">${escapeHtml(item.title)}</span><span class="wall-meta">${seen ? escapeHtml(formatItemDate(item)) : 'Not played yet'}</span></span>
    </button>`;
  }

  /** Tiles are added a batch at a time as you scroll, so a big collection opens fast. */
  const BATCH = 36;
  let pending: HistoricalItem[] = [];
  let shown = 0;
  let records: ReturnType<typeof loadProgress>['records'] = {};
  const cols = [el('div', { class: 'wall-col' }), el('div', { class: 'wall-col' })];
  const sentinel = el('div', { class: 'wall-more', 'aria-hidden': 'true' });
  const more: Pick<IntersectionObserver, 'observe' | 'disconnect'> =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
          if (entries.some((e) => e.isIntersecting)) addBatch();
        }, { rootMargin: '800px 0px' })
      : { observe: () => { while (shown < pending.length) addBatch(); }, disconnect: () => {} };

  function addBatch() {
    const next = pending.slice(shown, shown + BATCH);
    next.forEach((item, k) => {
      const i = shown + k;
      cols[i % 2].insertAdjacentHTML('beforeend', cardHtml(item, records, i));
    });
    shown += next.length;
    if (shown >= pending.length) more.disconnect();
  }

  function renderGrid() {
    records = loadProgress().records;
    pending = CATALOG.filter((i) => {
      if (filter === 'all') return true;
      if (filter === 'collected') return Boolean(records[i.id]?.collected);
      return i.category === filter;
    }).sort((a, b) => a.year - b.year);
    shown = 0;
    more.disconnect();
    cols.forEach((c) => (c.innerHTML = ''));
    if (!pending.length) {
      grid.innerHTML = `<p class="muted wall-empty">Nothing here yet. Get a card right ${COLLECT_STREAK_TARGET} times in a row and it lands here.</p>`;
      return;
    }
    // Two columns of photos in reading order: left, right, left, right, with heights that alternate.
    grid.replaceChildren(...cols, sentinel);
    addBatch();
    if (shown < pending.length) more.observe(sentinel);
  }

  renderStats();
  renderGrid();
  return { destroy: () => more.disconnect() };
}
