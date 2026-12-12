import type { Category, HistoricalItem } from '../types';
import { CATALOG } from '../data/catalog';
import { el, escapeHtml } from '../lib/dom';
import { recordPlayResult, type PlayOutcome } from '../lib/progress';
import { categoryBadge, CATEGORY_PLURAL, icon } from '../components/icons';
import { showToast } from '../components/sheet';

export type PlayableCategory = Category | 'all';

const LAST_CAT_KEY = 'chronicle_last_category';

export function lastCategory(mode: string): PlayableCategory {
  try {
    const v = localStorage.getItem(`${LAST_CAT_KEY}_${mode}`);
    if (v && (v === 'all' || ['Invention', 'Event', 'Person', 'Place', 'Era'].includes(v))) return v as PlayableCategory;
  } catch {
    /* ignore */
  }
  return 'all';
}

export function rememberCategory(mode: string, cat: PlayableCategory) {
  try {
    localStorage.setItem(`${LAST_CAT_KEY}_${mode}`, cat);
  } catch {
    /* ignore */
  }
}

export function poolFor(cat: PlayableCategory): HistoricalItem[] {
  if (cat === 'all') return CATALOG.filter((i) => i.category !== 'Era');
  return CATALOG.filter((i) => i.category === cat);
}

export interface ModeHead {
  node: HTMLElement;
  /** "Card 4 of 10", the share of the game done (0 to 1), and how many were right. */
  setProgress: (label: string, done: number, right: number) => void;
  hide: () => void;
}

/** The progress row under the page title: a label, a bar and the score. */
export function modeHead(name: string): ModeHead {
  const label = el('span', { class: 'progress-label' });
  const fill = el('span', { class: 'progress-fill' });
  const bar = el('span', { class: 'progress-track', role: 'progressbar', 'aria-label': `${name} progress`, 'aria-valuemin': '0', 'aria-valuemax': '100' }, fill, el('span', { class: 'progress-end' }));
  const right = el('span', { class: 'progress-right' });
  const node = el('div', { class: 'progress-row' }, label, bar, right);
  return {
    node,
    setProgress(text, done, n) {
      node.hidden = false;
      label.textContent = text;
      const pct = Math.round(Math.max(0, Math.min(1, done)) * 100);
      fill.style.width = `${pct}%`;
      bar.setAttribute('aria-valuenow', String(pct));
      right.textContent = `${n} right`;
    },
    hide() {
      node.hidden = true;
    },
  };
}

export function categoryChips(selected: PlayableCategory, onChange: (c: PlayableCategory) => void): HTMLElement {
  const wrap = el('div', { class: 'chips', role: 'group', 'aria-label': 'Which cards' });
  const options: PlayableCategory[] = ['all', 'Invention', 'Event', 'Person', 'Place', 'Era'];
  for (const c of options) {
    const label = c === 'all' ? 'All cards' : CATEGORY_PLURAL[c];
    const b = el('button', {
      type: 'button',
      class: `chip${c === 'all' ? ' no-badge' : ''}`,
      'aria-pressed': String(c === selected),
      html: `${c === 'all' ? '' : categoryBadge(c, 'sm')}<span>${label}</span>`,
    });
    b.addEventListener('click', () => {
      wrap.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', 'true');
      onChange(c);
    });
    wrap.append(b);
  }
  return wrap;
}

/** Record a play, and celebrate when it completes a card. */
export function record(item: HistoricalItem, outcome: PlayOutcome, correct: boolean, onProgress: () => void) {
  const res = recordPlayResult(item.id, outcome, correct);
  if (res.newlyCollected) {
    showToast(`${icon('star', 22)}<span>Collected: <strong>${escapeHtml(item.title)}</strong></span>`);
  }
  onProgress();
  return res;
}

export function verdictHtml(state: 'right' | 'wrong' | 'near', title: string, sub: string): string {
  const ic = state === 'right' ? 'check' : state === 'near' ? 'minus' : 'cross';
  return `<div class="verdict is-${state} fade-in" role="status">
    <div class="verdict-icon">${icon(ic, 24)}</div>
    <div><div class="verdict-title">${escapeHtml(title)}</div><div class="verdict-sub">${escapeHtml(sub)}</div></div>
  </div>`;
}

/** Smoothly bring the top of the stage back into view before swapping content. */
export function scrollToTop(): Promise<void> {
  if (window.scrollY < 4) return Promise.resolve();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  return new Promise((resolve) => {
    let n = 0;
    const tick = () => {
      if (window.scrollY < 4 || ++n > 50) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
