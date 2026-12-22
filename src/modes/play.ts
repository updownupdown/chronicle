import type { HistoricalItem } from '../types';
import { el, escapeHtml } from '../lib/dom';
import { icon } from '../components/icons';

/** Small pieces shared by the games themselves. */

/** The quiet word at each end of a list that runs through time: older on top, newer below. */
export function timeEnd(end: 'older' | 'newer'): string {
  return `<p class="time-end is-${end}">${icon(end === 'older' ? 'arrowUp' : 'arrowDown', 13)}<span>${end === 'older' ? 'Older' : 'Newer'}</span></p>`;
}

/** Head the fact with the card's name, for questions with several cards in play. */
export function nameFact(scope: ParentNode, item: HistoricalItem): void {
  scope.querySelector('.fact-card .fact-text')?.prepend(el('strong', { class: 'fact-head', text: item.title }));
}

/** The chances left in a game that ends on the third miss. */
export function chancesHtml(left: number, of = 3): string {
  return `<span class="chances" role="img" aria-label="${left} of ${of} chances left">${Array.from({ length: of }, (_, k) => `<i class="${k < left ? 'is-left' : ''}"></i>`).join('')}</span>`;
}

/** Remember a small choice between visits. */
export function recall<T>(key: string, fallback: T, ok: (v: unknown) => v is T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown;
    return ok(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

export function remember(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export interface PickOption<T extends string> {
  value: T;
  label: string;
  /** A second line under the label. */
  line?: string;
  art?: string;
  disabled?: boolean;
}

/** One question with a row of choices, one of them on. */
export function pickGroup<T extends string>(title: string, options: PickOption<T>[], value: T, onPick: (v: T) => void, wide = false): HTMLElement {
  const wrap = el('section', { class: `pick-group${wide ? ' is-wide' : ''}`, role: 'radiogroup', 'aria-label': title });
  wrap.append(el('h2', { class: 'game-q', text: title }));
  const row = el('div', { class: 'pick-row' });
  for (const o of options) {
    const b = el('button', {
      type: 'button',
      role: 'radio',
      class: 'pick-btn',
      'aria-checked': o.value === value ? 'true' : 'false',
      disabled: o.disabled,
      html: `<span class="pick-text"><span class="pick-label">${escapeHtml(o.label)}</span>${o.line ? `<span class="pick-line">${escapeHtml(o.line)}</span>` : ''}</span>${o.art ? `<span class="pick-art" aria-hidden="true">${o.art}</span>` : ''}`,
    });
    b.addEventListener('click', () => onPick(o.value));
    row.append(b);
  }
  wrap.append(row);
  return wrap;
}

/** Cards on one line, older on the left, spaced by when they were. */
export function miniTimeline(items: { item: HistoricalItem; tone?: 'good' | 'miss' | 'plain'; label: string }[], band?: { a: number; b: number; label: string }): HTMLElement {
  const years = [...items.map((i) => i.item.year), ...(band ? [band.a, band.b] : [])];
  const lo = Math.min(...years);
  const hi = Math.max(...years);
  const pad = Math.max(5, (hi - lo) * 0.08);
  const at = (y: number) => ((y - lo + pad) / (hi - lo + pad * 2)) * 100;
  const node = el('div', { class: 'mini-tl fade-in' });
  // Labels sit on up to three lines so that close years never overlap.
  const ends = [-100, -100, -100];
  const marks = [...items]
    .sort((p, q) => p.item.year - q.item.year)
    .map((i) => {
      const x = at(i.item.year);
      const w = i.label.length * 2.1 + 3;
      const centre = Math.max(w / 2, Math.min(100 - w / 2, x));
      let row = ends.findIndex((e) => centre - w / 2 >= e);
      if (row < 0) row = ends.indexOf(Math.min(...ends));
      ends[row] = centre + w / 2;
      return `<span class="mini-dot is-${i.tone ?? 'plain'}" style="left:${x.toFixed(2)}%"></span><span class="mini-label is-${i.tone ?? 'plain'}" style="left:${centre.toFixed(2)}%;top:${26 + row * 19}px">${escapeHtml(i.label)}</span>`;
    });
  const rows = ends.filter((e) => e > -100).length;
  node.style.height = `${32 + rows * 19}px`;
  node.innerHTML = `<span class="mini-line"></span>${band ? `<span class="mini-band" style="left:${at(band.a).toFixed(2)}%;width:${(at(band.b) - at(band.a)).toFixed(2)}%" title="${escapeHtml(band.label)}"></span>` : ''}${marks.join('')}`;
  return node;
}
