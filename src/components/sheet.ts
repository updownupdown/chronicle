import { icon } from './icons';
import { el } from '../lib/dom';

export interface SheetHandle {
  body: HTMLElement;
  close: () => void;
}

let openCount = 0;
// Ids grow across reloads too, so an old entry left in history never looks newer than a fresh sheet.
let nextId = Date.now();
/** Open sheets, oldest first; only the top one answers Escape and the back gesture. */
const stack: number[] = [];

/**
 * Only the top sheet can be reached: the page and any sheet below it are made inert,
 * so Tab stays inside the open sheet and screen readers don't wander behind it.
 */
function syncInert() {
  const top = stack[stack.length - 1];
  for (const node of Array.from(document.body.children) as HTMLElement[]) {
    if (node.classList.contains('toast')) continue;
    const id = Number(node.dataset.sheet ?? NaN);
    node.inert = top !== undefined && id !== top;
  }
}

/**
 * Bottom sheet for deep dives and settings. Closes on the X, the backdrop,
 * Escape, or the phone's back gesture. A `story` sheet opens on a full-width picture, so
 * its title bar gives way to a close button that floats over the picture.
 */
export function openSheet(opts: { title: string; full?: boolean; story?: boolean; onClose?: () => void }): SheetHandle {
  const backdrop = el('div', { class: 'sheet-backdrop' });
  const closeBtn = el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', html: icon('close') });
  const body = el('div', { class: 'sheet-body' });
  const sheet = el(
    'div',
    { class: `sheet${opts.full ? ' is-full' : ''}${opts.story ? ' is-story' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.title },
    el('div', { class: 'sheet-head' }, el('div', { class: 'sheet-title', text: opts.title }), closeBtn),
    body
  );
  const marker = { chronicleSheet: nextId++ };
  backdrop.dataset.sheet = sheet.dataset.sheet = String(marker.chronicleSheet);
  document.body.append(backdrop, sheet);
  openCount += 1;
  document.body.style.overflow = 'hidden';
  const prevFocus = document.activeElement as HTMLElement | null;

  requestAnimationFrame(() => {
    backdrop.classList.add('is-open');
    sheet.classList.add('is-open');
    closeBtn.focus({ preventScroll: true });
  });

  let closed = false;
  stack.push(marker.chronicleSheet);
  syncInert();
  history.pushState(marker, '');
  const isTop = () => stack[stack.length - 1] === marker.chronicleSheet;

  const finish = () => {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('popstate', onPop);
    stack.splice(stack.indexOf(marker.chronicleSheet), 1);
    syncInert();
    backdrop.classList.remove('is-open');
    sheet.classList.remove('is-open');
    openCount = Math.max(0, openCount - 1);
    if (openCount === 0) document.body.style.overflow = '';
    window.setTimeout(() => {
      backdrop.remove();
      sheet.remove();
    }, 340);
    prevFocus?.focus?.({ preventScroll: true });
    opts.onClose?.();
  };

  const close = () => {
    if (closed) return;
    // Pop our history entry; the popstate handler finishes the close.
    if (history.state && (history.state as typeof marker).chronicleSheet === marker.chronicleSheet) history.back();
    else finish();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && isTop()) close();
  };
  // Going back closes the sheets opened after the history entry we land on, so the one below stays.
  const onPop = () => {
    const landed = (history.state as Partial<typeof marker> | null)?.chronicleSheet ?? 0;
    if (marker.chronicleSheet > landed) finish();
  };

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  window.addEventListener('keydown', onKey);
  window.addEventListener('popstate', onPop);

  return { body, close };
}

let toastTimer = 0;

export function showToast(html: string) {
  document.querySelector('.toast')?.remove();
  const t = el('div', { class: 'toast', role: 'status', html });
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('is-in'));
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    t.classList.remove('is-in');
    window.setTimeout(() => t.remove(), 300);
  }, 2800);
}
