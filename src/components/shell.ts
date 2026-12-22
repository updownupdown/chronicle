import { el } from '../lib/dom';
import { icon, type IconName } from './icons';

export interface ActionSpec {
  label: string;
  icon?: IconName;
  primary?: boolean;
  /** A black button, for moving on once the answer is shown. */
  dark?: boolean;
  onClick: () => void;
  ariaLabel?: string;
  /** A small round button that shows only its icon; the label is read out instead. */
  compact?: boolean;
  /** Repeats while held down, for nudging a value. */
  repeat?: boolean;
  disabled?: boolean;
}

/** The sticky footer above the nav that holds a screen's main buttons. */
export class ActionBar {
  readonly el: HTMLElement;
  private inner: HTMLElement;
  private buttons: HTMLButtonElement[] = [];

  constructor() {
    this.inner = el('div', { class: 'action-bar-inner' });
    this.el = el('div', { class: 'action-bar is-hidden' }, this.inner);
    this.el.inert = true;
  }

  /** Replace the buttons. Reuses existing buttons when the count matches, so nothing jumps. */
  set(specs: ActionSpec[] | null) {
    if (!specs || specs.length === 0) {
      this.el.classList.add('is-hidden');
      this.el.inert = true;
      document.querySelector('.stage')?.classList.add('no-action');
      return;
    }
    document.querySelector('.stage')?.classList.remove('no-action');
    this.el.classList.remove('is-hidden');
    this.el.inert = false;
    if (this.buttons.length !== specs.length) {
      this.inner.innerHTML = '';
      this.buttons = specs.map(() => {
        const b = el('button', { type: 'button', class: 'btn' });
        this.inner.append(b);
        return b;
      });
    }
    specs.forEach((spec, i) => {
      const b = this.buttons[i];
      b.className = `btn${spec.dark ? ' btn-dark' : spec.primary ? ' btn-primary' : ' btn-quiet'}${spec.compact ? ' btn-compact' : ''}`;
      const text = spec.label.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      b.innerHTML = `${spec.icon ? icon(spec.icon, 22) : ''}<span${spec.compact ? ' class="visually-hidden"' : ''}>${text}</span>`;
      if (spec.ariaLabel) b.setAttribute('aria-label', spec.ariaLabel);
      else b.removeAttribute('aria-label');
      b.disabled = Boolean(spec.disabled);
      b.onpointerdown = null;
      if (spec.repeat) {
        // Press and hold to keep going: slow at first, then faster.
        let timer = 0;
        let fired = false;
        const stop = () => {
          window.clearTimeout(timer);
          window.removeEventListener('pointerup', stop);
          window.removeEventListener('pointercancel', stop);
        };
        b.onpointerdown = () => {
          fired = false;
          let delay = 380;
          const tick = () => {
            fired = true;
            spec.onClick();
            delay = Math.max(60, delay * 0.8);
            timer = window.setTimeout(tick, delay);
          };
          timer = window.setTimeout(tick, delay);
          window.addEventListener('pointerup', stop);
          window.addEventListener('pointercancel', stop);
        };
        b.onclick = () => {
          if (!fired) spec.onClick();
          fired = false;
        };
      } else b.onclick = () => spec.onClick();
    });
  }

  /** Update just the label of one button (e.g. the year in "Lock in 1820"). */
  setLabel(index: number, label: string) {
    const span = this.buttons[index]?.querySelector('span');
    if (span) span.textContent = label;
  }

  setDisabled(disabled: boolean) {
    this.buttons.forEach((b) => (b.disabled = disabled));
  }

  /** Turn one button on or off, such as Lock in before anything is picked. */
  setEnabled(index: number, enabled: boolean) {
    const b = this.buttons[index];
    if (b) b.disabled = !enabled;
  }
}

type ActionsLike = Pick<ActionBar, 'set' | 'setLabel' | 'setDisabled' | 'setEnabled'>;

/**
 * A screen's own handle on the shared action bar. Games stay alive in the background
 * when you switch tabs, so each keeps its buttons here and they reach the real bar only
 * while that screen is showing; showing it again puts its buttons back.
 */
export class ModeActions implements ActionsLike {
  private specs: ActionSpec[] | null = null;
  private labels = new Map<number, string>();
  private disabled = false;
  private enabled = new Map<number, boolean>();
  active = false;

  private bar: ActionBar;

  constructor(bar: ActionBar) {
    this.bar = bar;
  }

  set(specs: ActionSpec[] | null) {
    this.specs = specs;
    this.labels.clear();
    this.enabled.clear();
    this.disabled = false;
    if (this.active) this.bar.set(specs);
  }

  setLabel(index: number, label: string) {
    this.labels.set(index, label);
    if (this.active) this.bar.setLabel(index, label);
  }

  setDisabled(disabled: boolean) {
    this.disabled = disabled;
    if (this.active) this.bar.setDisabled(disabled);
  }

  setEnabled(index: number, enabled: boolean) {
    this.enabled.set(index, enabled);
    if (this.active) this.bar.setEnabled(index, enabled);
  }

  /** Put this screen's buttons on the bar. */
  show() {
    this.active = true;
    this.bar.set(this.specs);
    for (const [i, l] of this.labels) this.bar.setLabel(i, l);
    if (this.disabled) this.bar.setDisabled(true);
    for (const [i, on] of this.enabled) this.bar.setEnabled(i, on);
  }

  hide() {
    this.active = false;
  }
}

export interface ModeContext {
  stage: HTMLElement;
  actions: ActionsLike;
  /** Go back to the list of games. */
  home: () => void;
}

export interface ModeHandle {
  destroy?: () => void;
  /** Called when the screen is shown again after another screen. */
  onShow?: () => void;
}
