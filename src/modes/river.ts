import type { Category, HistoricalItem, Region } from '../types';
import { CATALOG, ITEM_BY_ID } from '../data/catalog';
import { el, escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { formatItemDate } from '../lib/time';
import { loadProgress } from '../lib/progress';
import { CATEGORY_ICON, CATEGORY_PLURAL, icon } from '../components/icons';
import { openLearnSheet } from '../components/learn';
import type { ModeContext, ModeHandle } from '../components/shell';
import { century, centuryLabel } from './kit';

type Kind = 'all' | Exclude<Category, 'Era'>;

const KINDS: Array<{ k: Kind; label: string }> = [
  { k: 'all', label: 'All' },
  { k: 'Invention', label: CATEGORY_PLURAL.Invention },
  { k: 'Event', label: CATEGORY_PLURAL.Event },
  { k: 'Person', label: CATEGORY_PLURAL.Person },
  { k: 'Place', label: CATEGORY_PLURAL.Place },
];

const REGIONS: Array<{ r: Region | 'all'; label: string }> = [
  { r: 'all', label: 'Everywhere' },
  { r: 'Europe', label: 'Europe' },
  { r: 'MENA', label: 'Middle East and North Africa' },
  { r: 'Africa', label: 'Africa' },
  { r: 'South Asia', label: 'South Asia' },
  { r: 'East Asia', label: 'East Asia' },
  { r: 'Americas', label: 'The Americas' },
  { r: 'Global', label: 'Worldwide' },
];

const ERAS = CATALOG.filter((i) => i.category === 'Era' && i.spanStart !== undefined && i.spanEnd !== undefined);

/** Before 10,000 BC is one stretch; then millennia until 1000 BC, then centuries. */
function bucketOf(year: number): { key: number; label: string; from: number; to: number } {
  if (year < -10000) return { key: -200000, label: 'Before 10,000 BC', from: -1e7, to: -10001 };
  if (year < -1000) {
    const m = Math.ceil(-year / 1000);
    return { key: -100000 - m, label: `${m === 1 ? '1st' : m === 2 ? '2nd' : m === 3 ? '3rd' : `${m}th`} millennium BC`, from: -m * 1000, to: -(m - 1) * 1000 - 1 };
  }
  const c = century(year);
  const from = c > 0 ? (c - 1) * 100 + 1 : c * 100;
  return { key: c, label: centuryLabel(c), from, to: from + 99 };
}

/** The date a section starts at, for the bar: "3000 BC", "AD 1", "1500". */
function shortLabel(key: number, from: number): string {
  if (key === -200000) return 'Earlier';
  if (from < 0) return `${(-from).toLocaleString()} BC`;
  const start = from - 1;
  return start <= 0 ? 'AD 1' : String(start);
}

/** Explore: every card in one river of time, grouped by century, with the ages of the world alongside. */
export function mountRiver(ctx: ModeContext): ModeHandle {
  ctx.actions.set(null);
  let kind: Kind = 'all';
  let region: Region | 'all' = 'all';
  let onlyCollected = false;
  let query = '';

  const root = el('div', { class: 'river' });
  ctx.stage.append(root);

  const search = el('input', { type: 'search', class: 'river-search', placeholder: 'Search cards', 'aria-label': 'Search cards' }) as HTMLInputElement;
  const searchWrap = el('label', { class: 'river-search-wrap', html: icon('search', 18) }, search);
  const filterBtn = el('button', { type: 'button', class: 'river-filter-btn', 'aria-expanded': 'false', 'aria-controls': 'river-filters', html: `${icon('sliders', 18)}<span>Filters</span><span class="river-filter-n" hidden></span>` });
  const kindChips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Kind' });
  const regionSel = el('select', { class: 'river-region', 'aria-label': 'Region' }) as HTMLSelectElement;
  regionSel.innerHTML = REGIONS.map((r) => `<option value="${r.r}">${escapeHtml(r.label)}</option>`).join('');
  const collectedBtn = el('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', html: `${icon('star', 15)}<span>Collected</span>` });
  const count = el('p', { class: 'river-count muted' });
  const filters = el('div', { class: 'river-filters', id: 'river-filters', hidden: '' }, kindChips, el('div', { class: 'river-row' }, regionSel, collectedBtn), count);
  /** The dates you can jump to, one per section; the one in view is marked and kept in sight. */
  const dates = el('div', { class: 'river-dates', role: 'navigation', 'aria-label': 'Jump to a time' });
  const bar = el('div', { class: 'river-bar' }, el('div', { class: 'river-bar-row' }, searchWrap, filterBtn), filters, dates);
  const list = el('div', { class: 'river-list' });
  root.append(bar, list);

  filterBtn.addEventListener('click', () => {
    const open = filters.hidden;
    filters.hidden = !open;
    filterBtn.setAttribute('aria-expanded', String(open));
  });
  const markFilters = () => {
    const n = (kind !== 'all' ? 1 : 0) + (region !== 'all' ? 1 : 0) + (onlyCollected ? 1 : 0);
    const badge = filterBtn.querySelector<HTMLElement>('.river-filter-n')!;
    badge.textContent = String(n);
    badge.hidden = n === 0;
    filterBtn.classList.toggle('is-on', n > 0);
  };

  for (const k of KINDS) {
    const b = el('button', { type: 'button', class: 'chip', 'aria-pressed': String(k.k === kind), html: `${k.k === 'all' ? '' : icon(CATEGORY_ICON[k.k], 15)}<span>${k.label}</span>` });
    b.addEventListener('click', () => {
      kind = k.k;
      kindChips.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      render();
    });
    kindChips.append(b);
  }
  regionSel.addEventListener('change', () => {
    region = regionSel.value as Region | 'all';
    render();
  });
  collectedBtn.addEventListener('click', () => {
    onlyCollected = !onlyCollected;
    collectedBtn.setAttribute('aria-pressed', String(onlyCollected));
    render();
  });
  let t = 0;
  search.addEventListener('input', () => {
    clearTimeout(t);
    t = window.setTimeout(() => {
      query = search.value.trim().toLowerCase();
      render();
    }, 160);
  });

  list.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-item]') as HTMLElement | null;
    const item = b ? ITEM_BY_ID[b.dataset.item ?? ''] : null;
    if (item) openLearnSheet(item);
  });

  let sections: Array<{ node: HTMLElement; label: string; short: string }> = [];

  function render() {
    markFilters();
    const records = loadProgress().records;
    const isCollected = (id: string) => !!records[id]?.collected;
    const items = CATALOG.filter(
      (i) =>
        i.category !== 'Era' &&
        (kind === 'all' || i.category === kind) &&
        (region === 'all' || i.region === region) &&
        (!onlyCollected || isCollected(i.id)) &&
        (!query || i.title.toLowerCase().includes(query) || (i.who ?? '').toLowerCase().includes(query) || (i.place ?? '').toLowerCase().includes(query))
    );
    count.textContent = `${items.length.toLocaleString()} ${items.length === 1 ? 'card' : 'cards'}`;
    const groups = new Map<number, { label: string; from: number; to: number; items: HistoricalItem[] }>();
    for (const it of items) {
      const b = bucketOf(it.year);
      const g = groups.get(b.key) ?? { label: b.label, from: b.from, to: b.to, items: [] };
      g.items.push(it);
      groups.set(b.key, g);
    }
    const keys = [...groups.keys()].sort((a, b) => {
      const ga = groups.get(a)!;
      const gb = groups.get(b)!;
      return ga.from - gb.from;
    });
    list.innerHTML = keys.length
      ? keys
          .map((key) => {
            const g = groups.get(key)!;
            const eras = ERAS.filter((e) => e.spanStart! <= g.to && e.spanEnd! >= g.from && (region === 'all' || e.region === region || e.region === 'Global'));
            return `<section class="river-sec" data-short="${escapeHtml(shortLabel(key, g.from))}" style="contain-intrinsic-size: auto ${g.items.length * 64 + 80}px">
              <h2 class="river-h"><span>${escapeHtml(g.label)}</span><span class="river-n">${g.items.length}</span></h2>
              ${eras.length ? `<div class="river-eras">${eras.map((e) => `<button type="button" class="river-era" data-item="${e.id}">${escapeHtml(e.title)}</button>`).join('')}</div>` : ''}
              <ul class="river-items">${g.items
                .map(
                  (it) => `<li><button type="button" class="river-item cat-${it.category}" data-item="${it.id}">
                    <span class="river-thumb">${artHtml(it, { alt: false })}</span>
                    <span class="river-text"><span class="river-title">${escapeHtml(it.title)}</span><span class="river-date">${icon(CATEGORY_ICON[it.category], 13)}${escapeHtml(formatItemDate(it))}${it.place ? ` · ${escapeHtml(it.place)}` : ''}</span></span>
                    ${isCollected(it.id) ? `<span class="river-got" aria-label="Collected">${icon('check', 14)}</span>` : ''}
                  </button></li>`
                )
                .join('')}</ul>
            </section>`;
          })
          .join('')
      : `<p class="river-empty muted">No cards match. Try fewer filters.</p>`;
    sections = [...list.querySelectorAll<HTMLElement>('.river-sec')].map((node) => ({ node, label: node.querySelector('.river-h span')!.textContent ?? '', short: node.dataset.short ?? '' }));
    drawDates();
  }

  function drawDates() {
    dates.hidden = sections.length < 2;
    dates.innerHTML = sections.map((s, i) => `<button type="button" class="river-date-chip" data-i="${i}" aria-label="${escapeHtml(s.label)}">${escapeHtml(s.short)}</button>`).join('');
    active = -1;
    markActive();
  }

  /** How far down the page the list's content starts to hide behind the header and the bar. */
  const coverTop = () => bar.getBoundingClientRect().bottom + 8;

  dates.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-i]') as HTMLElement | null;
    const s = b ? sections[Number(b.dataset.i)] : null;
    if (!s) return;
    window.scrollTo({ top: s.node.getBoundingClientRect().top + window.scrollY - coverTop() + 2 });
  });

  let active = -1;
  function markActive() {
    if (!sections.length || root.offsetParent === null) return;
    const line = coverTop() + 4;
    let idx = 0;
    for (let i = 0; i < sections.length; i++) {
      if (sections[i].node.getBoundingClientRect().top <= line) idx = i;
      else break;
    }
    if (idx === active) return;
    active = idx;
    dates.querySelectorAll('.river-date-chip').forEach((c, i) => {
      if (i === idx) c.setAttribute('aria-current', 'true');
      else c.removeAttribute('aria-current');
    });
    const chip = dates.children[idx] as HTMLElement | undefined;
    if (chip) dates.scrollTo({ left: chip.offsetLeft - dates.clientWidth / 2 + chip.offsetWidth / 2, behavior: 'smooth' });
  }
  let raf = 0;
  const onScroll = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      markActive();
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });

  render();
  return {
    onShow: () => {
      // Collected marks may have changed in a game; keep the place in the river.
      const y = window.scrollY;
      render();
      window.scrollTo({ top: y });
      markActive();
    },
    destroy: () => window.removeEventListener('scroll', onScroll),
  };
}
