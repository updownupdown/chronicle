import { el, prefersReducedMotion } from '../lib/dom';
import { NOW_YEAR, formatYearShort } from '../lib/time';
import { icon } from './icons';

export interface YearSliderOptions {
  /** The furthest the range may ever reach. */
  min: number;
  max: number;
  /** The range shown at the start. */
  lo: number;
  hi: number;
  value: number;
  label: string;
  onChange: (year: number) => void;
  /** Called when the shown range changes. */
  onRange?: (lo: number, hi: number) => void;
}

const EDGE_PX = 14;
const NICE = [1, 2, 5];

function niceStep(span: number, count: number): number {
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const n of NICE) if (n * mag >= raw) return n * mag;
  return 10 * mag;
}

/**
 * A year slider whose scale looks after itself. Drag into either end, or past it,
 * and the range slides and widens in that direction for as long as you hold there,
 * faster the further you push. The arrows at the ends do the same in one step.
 */
export class YearSlider {
  readonly el: HTMLElement;
  value: number;
  lo: number;
  hi: number;
  private opts: YearSliderOptions;
  private track: HTMLElement;
  private fill: HTMLElement;
  private rest: HTMLElement;
  private handle: HTMLElement;
  private bubble: HTMLElement;
  private labels: HTMLElement;
  private edgeL: HTMLButtonElement;
  private edgeR: HTMLButtonElement;
  private dragging = false;
  private pointerX = 0;
  private raf = 0;
  private lastT = 0;

  private ro: ResizeObserver;

  constructor(opts: YearSliderOptions) {
    this.opts = opts;
    this.lo = opts.lo;
    this.hi = opts.hi;
    this.value = opts.value;
    this.bubble = el('div', { class: 'ys-bubble', 'aria-hidden': 'true' });
    this.fill = el('div', { class: 'ys-fill' });
    this.rest = el('div', { class: 'ys-rest' });
    this.handle = el('div', { class: 'ys-handle' });
    this.track = el(
      'div',
      { class: 'ys-track', role: 'slider', tabindex: '0', 'aria-label': opts.label, 'aria-valuemin': String(opts.min), 'aria-valuemax': String(opts.max) },
      this.fill,
      this.rest,
      this.handle
    );
    this.edgeL = el('button', { type: 'button', class: 'ys-edge', 'aria-label': 'Show earlier years', html: icon('chevronLeft', 18) });
    this.edgeR = el('button', { type: 'button', class: 'ys-edge', 'aria-label': 'Show later years', html: icon('chevronRight', 18) });
    this.labels = el('div', { class: 'ys-labels', 'aria-hidden': 'true' });
    const row = el('div', { class: 'ys-row' }, this.edgeL, el('div', { class: 'ys-body' }, this.bubble, this.track, this.labels), this.edgeR);
    this.el = el('div', { class: 'ys' }, row);

    this.edgeL.addEventListener('click', () => this.step(-1));
    this.edgeR.addEventListener('click', () => this.step(1));
    this.track.addEventListener('pointerdown', (e) => this.down(e));
    this.track.addEventListener('pointermove', (e) => this.move(e));
    this.track.addEventListener('pointerup', (e) => this.up(e));
    this.track.addEventListener('pointercancel', (e) => this.up(e));
    this.track.addEventListener('keydown', (e) => this.key(e));
    this.ro = new ResizeObserver(() => (this.track.isConnected ? this.render() : this.ro.disconnect()));
    this.ro.observe(this.track);
    this.render();
  }

  destroy() {
    this.ro.disconnect();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** Start again on a fresh range. */
  reset(lo: number, hi: number, value: number) {
    this.lo = lo;
    this.hi = hi;
    this.value = Math.round(value);
    this.render();
    this.opts.onChange(this.value);
    this.opts.onRange?.(this.lo, this.hi);
  }

  /** Set the year (from the +/- buttons), sliding the range along if the year leaves it. */
  setValue(v: number) {
    const value = Math.round(Math.max(this.opts.min, Math.min(this.opts.max, v)));
    const span = this.hi - this.lo;
    if (value < this.lo) this.setRange(value - span * 0.1, value - span * 0.1 + span);
    else if (value > this.hi) this.setRange(value + span * 0.1 - span, value + span * 0.1);
    this.value = value;
    this.render();
    this.opts.onChange(this.value);
  }

  private setRange(lo: number, hi: number) {
    const { min, max } = this.opts;
    let a = lo;
    let b = hi;
    if (a < min) {
      b += min - a;
      a = min;
    }
    if (b > max) {
      a -= b - max;
      b = max;
    }
    this.lo = Math.max(min, a);
    this.hi = Math.min(max, b);
    this.opts.onRange?.(this.lo, this.hi);
  }

  /** One step from an end arrow: slide a quarter of the way and widen a little. */
  private step(dir: -1 | 1) {
    const span = this.hi - this.lo;
    const move = span * 0.3;
    if (dir < 0) this.setRange(this.lo - move, this.hi - move * 0.5);
    else this.setRange(this.lo + move * 0.5, this.hi + move);
    this.value = Math.round(Math.max(this.lo, Math.min(this.hi, this.value)));
    this.render();
    this.opts.onChange(this.value);
  }

  private width(): number {
    return this.track.clientWidth || 1;
  }

  private xFor(year: number): number {
    return ((year - this.lo) / (this.hi - this.lo)) * this.width();
  }

  private yearAt(x: number): number {
    const t = Math.max(0, Math.min(1, x / this.width()));
    return Math.round(this.lo + t * (this.hi - this.lo));
  }

  private down(e: PointerEvent) {
    this.dragging = true;
    this.track.setPointerCapture(e.pointerId);
    this.track.classList.add('is-dragging');
    this.move(e);
  }

  private move(e: PointerEvent) {
    if (!this.dragging) return;
    const r = this.track.getBoundingClientRect();
    this.pointerX = e.clientX - r.left;
    this.follow();
    if (this.edgeDepth() !== 0 && !this.raf) {
      this.lastT = performance.now();
      this.raf = requestAnimationFrame((t) => this.tick(t));
    }
  }

  private up(e: PointerEvent) {
    if (!this.dragging) return;
    this.dragging = false;
    this.track.classList.remove('is-dragging');
    if (this.track.hasPointerCapture(e.pointerId)) this.track.releasePointerCapture(e.pointerId);
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.render();
  }

  /** Negative inside or past the left end, positive at the right end, zero in between. */
  private edgeDepth(): number {
    const w = this.width();
    if (this.pointerX < EDGE_PX && this.lo > this.opts.min) return this.pointerX - EDGE_PX;
    if (this.pointerX > w - EDGE_PX && this.hi < this.opts.max) return this.pointerX - (w - EDGE_PX);
    return 0;
  }

  private follow() {
    const v = this.yearAt(this.pointerX);
    if (v !== this.value) {
      this.value = v;
      this.opts.onChange(v);
    }
    this.render();
  }

  private tick(t: number) {
    const depth = this.edgeDepth();
    if (!this.dragging || depth === 0) {
      this.raf = 0;
      this.render();
      return;
    }
    const dt = Math.min(0.05, (t - this.lastT) / 1000);
    this.lastT = t;
    const span = this.hi - this.lo;
    // Slow at the very end, quicker the further past it the finger goes.
    const rate = 0.35 + 1.6 * Math.min(1, Math.abs(depth) / 70);
    const move = span * rate * dt;
    if (depth < 0) this.setRange(this.lo - move, this.hi - move * 0.45);
    else this.setRange(this.lo + move * 0.45, this.hi + move);
    this.follow();
    this.raf = requestAnimationFrame((n) => this.tick(n));
  }

  private key(e: KeyboardEvent) {
    const span = this.hi - this.lo;
    const big = Math.max(10, Math.round(niceStep(span, 10)));
    const delta: Record<string, number> = {
      ArrowLeft: e.shiftKey ? -10 : -1,
      ArrowDown: e.shiftKey ? -10 : -1,
      ArrowRight: e.shiftKey ? 10 : 1,
      ArrowUp: e.shiftKey ? 10 : 1,
      PageDown: -big,
      PageUp: big,
    };
    if (e.key in delta) {
      e.preventDefault();
      this.setValue(this.value + delta[e.key]);
    } else if (e.key === 'Home') {
      e.preventDefault();
      this.setValue(this.lo);
    } else if (e.key === 'End') {
      e.preventDefault();
      this.setValue(this.hi);
    }
  }

  private render() {
    const w = this.width();
    const x = Math.max(0, Math.min(w, this.xFor(this.value)));
    this.fill.style.width = `${Math.max(0, x - 6)}px`;
    this.rest.style.left = `${Math.min(w, x + 6)}px`;
    this.handle.style.transform = `translateX(${x}px)`;
    this.bubble.style.transform = `translateX(${x}px)`;
    this.bubble.textContent = formatYearShort(this.value);
    this.track.setAttribute('aria-valuenow', String(this.value));
    this.track.setAttribute('aria-valuetext', formatYearShort(this.value));

    const depth = this.dragging ? this.edgeDepth() : 0;
    this.edgeL.classList.toggle('is-on', depth < 0);
    this.edgeR.classList.toggle('is-on', depth > 0);
    this.edgeL.disabled = this.lo <= this.opts.min;
    this.edgeR.disabled = this.hi >= this.opts.max;

    // The two ends of the range, plus round numbers in between, about one every 90px.
    const span = this.hi - this.lo;
    const step = niceStep(span, Math.max(2, Math.floor(w / 90)));
    const first = Math.ceil(this.lo / step) * step;
    const endLabel = (y: number) => (y >= NOW_YEAR ? 'Now' : formatYearShort(Math.round(y)));
    const parts: string[] = [
      `<span class="is-start" style="left:0">${endLabel(this.lo)}</span>`,
      `<span class="is-end" style="left:${w}px">${endLabel(this.hi)}</span>`,
    ];
    for (let y = first; y <= this.hi + 1e-6; y += step) {
      const px = this.xFor(y);
      if (px < 52 || px > w - 52) continue;
      parts.push(`<span style="left:${px.toFixed(1)}px">${formatYearShort(y)}</span>`);
    }
    this.labels.innerHTML = parts.join('');
    this.el.classList.toggle('is-moving', this.raf !== 0 && !prefersReducedMotion());
  }
}
