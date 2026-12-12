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
      b.className = `btn${spec.dark ? ' btn-dark' : spec.primary ? ' btn-primary' : ' btn-quiet'}`;
      b.innerHTML = `${spec.icon ? icon(spec.icon, 22) : ''}<span>${spec.label.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`;
      if (spec.ariaLabel) b.setAttribute('aria-label', spec.ariaLabel);
      else b.removeAttribute('aria-label');
      b.disabled = false;
      b.onclick = () => spec.onClick();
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
}

export interface ModeContext {
  stage: HTMLElement;
  actions: ActionBar;
  onProgress: () => void;
}

export interface ModeHandle {
  destroy?: () => void;
}
