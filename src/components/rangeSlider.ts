import { el } from '../lib/dom';
import { formatYear, formatYearShort, NOW_YEAR } from '../lib/time';

export interface RangeSliderOptions {
  onChange: (lo: number, hi: number) => void;
}

/** Years have no 0: 1 BC is followed by AD 1. */
const real = (y: number) => Math.round(y) || 1;

const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500];

/**
 * Two handles on a fixed stretch of years, for "somewhere between these two".
 * Drag a handle to move one end, or the bar between them to move the whole guess.
 * The handles sit outside the bar, so they can meet on a single year without covering it.
 */
export class RangeSlider {
  readonly el: HTMLElement;
  min = 0;
  max = 1;
  lo = 0;
  hi = 1;
  private track: HTMLElement;
  private bar: HTMLElement;
  private a: HTMLElement;
  private b: HTMLElement;
  private labels: HTMLElement;
  private marks: HTMLElement;
  private drag: { part: 'a' | 'b' | 'bar'; id: number; x: number; lo: number; hi: number } | null = null;
  private opts: RangeSliderOptions;
  private ro: ResizeObserver;

  constructor(opts: RangeSliderOptions) {
    this.opts = opts;
    const handle = (which: string, label: string) => el('div', { class: `rs-handle is-${which}`, role: 'slider', tabindex: '0', 'aria-label': label });
    this.a = handle('a', 'Earliest year of your guess');
    this.b = handle('b', 'Latest year of your guess');
    this.bar = el('div', { class: 'rs-bar' });
    this.marks = el('div', { class: 'rs-marks', 'aria-hidden': 'true' });
    this.track = el('div', { class: 'rs-track' }, el('div', { class: 'rs-rail' }), this.bar, this.a, this.b);
    this.labels = el('div', { class: 'rs-labels', 'aria-hidden': 'true' });
    this.el = el('div', { class: 'rs' }, this.marks, this.track, this.labels);
    this.track.addEventListener('pointerdown', (e) => this.down(e));
    this.track.addEventListener('pointermove', (e) => this.move(e));
    const up = (e: PointerEvent) => {
      if (this.drag?.id !== e.pointerId) return;
      this.drag = null;
      this.track.classList.remove('is-dragging');
    };
    this.track.addEventListener('pointerup', up);
    this.track.addEventListener('pointercancel', up);
    this.a.addEventListener('keydown', (e) => this.key(e, 'a'));
    this.b.addEventListener('keydown', (e) => this.key(e, 'b'));
    this.ro = new ResizeObserver(() => this.render());
    this.ro.observe(this.track);
  }

  /** How many years wide the guess is. AD 1 stands in for the missing year 0, so AD 1 to AD 500 is 500 years. */
  get years(): number {
    if (this.lo === 1 && this.hi >= 10 && this.hi % 10 === 0) return this.hi;
    if (this.hi === 1 && this.lo <= -10 && this.lo % 10 === 0) return -this.lo;
    return this.hi - this.lo;
  }

  destroy() {
    this.ro.disconnect();
  }

  reset(min: number, max: number, lo: number, hi: number) {
    this.min = min;
    this.max = max;
    this.set(lo, hi);
  }

  /** Make the guess this many years wide, about its middle and inside the stretch. */
  setWidth(years: number) {
    const mid = (this.lo + this.hi) / 2;
    const a = Math.max(this.min, Math.min(this.max - years, this.tidy(Math.round(mid - years / 2), years)));
    this.set(a, a + years);
  }

  /** Cards already placed, shown above the line to steer by. */
  setMarks(html: { year: number; html: string }[]) {
    this.marks.innerHTML = html.map((m) => `<span class="rs-mark" data-year="${m.year}">${m.html}</span>`).join('');
    this.marks.hidden = html.length === 0;
    this.render();
  }

  /** Round a dragged year to tidy steps on a long stretch, unless the range is already narrow. */
  private tidy(y: number, w: number): number {
    const span = this.max - this.min;
    const step = span > 1200 ? 10 : span > 500 ? 5 : 1;
    return w < step * 3 || y <= this.min || y >= this.max ? y : Math.round(y / step) * step;
  }

  private set(lo: number, hi: number) {
    let a = Math.max(this.min, Math.min(this.max, lo));
    let b = Math.max(this.min, Math.min(this.max, hi));
    if (a > b) a = b = (a + b) / 2;
    this.lo = real(a);
    this.hi = Math.max(this.lo, real(b));
    this.render();
    this.opts.onChange(this.lo, this.hi);
  }

  private width() {
    return this.track.clientWidth || 1;
  }

  private x(year: number) {
    return ((year - this.min) / (this.max - this.min)) * this.width();
  }

  private down(e: PointerEvent) {
    if (this.drag) return;
    const x = e.clientX - this.track.getBoundingClientRect().left;
    const xa = this.x(this.lo);
    const xb = this.x(this.hi);
    const t = e.target as HTMLElement;
    let part: 'a' | 'b' | 'bar' = t === this.a ? 'a' : t === this.b ? 'b' : 'bar';
    // A tap away from the bar brings the whole guess there.
    if (part === 'bar' && (x < xa - 6 || x > xb + 6)) {
      const c = this.min + (x / this.width()) * (this.max - this.min);
      const half = (this.hi - this.lo) / 2;
      this.shift(c - half, this.hi - this.lo);
    }
    this.track.setPointerCapture(e.pointerId);
    this.track.classList.add('is-dragging');
    this.drag = { part, id: e.pointerId, x: e.clientX, lo: this.lo, hi: this.hi };
    e.preventDefault();
    if (part !== 'bar') t.focus({ preventScroll: true });
  }

  private shift(lo: number, w: number) {
    const a = Math.max(this.min, Math.min(this.max - w, this.tidy(lo, w)));
    this.set(a, a + w);
  }

  private move(e: PointerEvent) {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    const dy = ((e.clientX - d.x) / this.width()) * (this.max - this.min);
    if (d.part === 'bar') this.shift(d.lo + dy, d.hi - d.lo);
    else if (d.part === 'a') this.set(Math.min(this.tidy(d.lo + dy, d.hi - d.lo - dy), d.hi), d.hi);
    else this.set(d.lo, Math.max(this.tidy(d.hi + dy, d.hi + dy - d.lo), d.lo));
  }

  private key(e: KeyboardEvent, part: 'a' | 'b') {
    const big = Math.max(5, Math.round((this.max - this.min) / 40));
    const delta: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -big, PageUp: big };
    if (!(e.key in delta)) return;
    e.preventDefault();
    const by = delta[e.key] * (e.shiftKey ? 10 : 1);
    // Step over the missing year 0.
    const step = (y: number) => (y + by === 0 ? Math.sign(by) : y + by);
    if (part === 'a') this.set(Math.min(step(this.lo), this.hi), this.hi);
    else this.set(this.lo, Math.max(step(this.hi), this.lo));
  }

  private render() {
    const w = this.width();
    const xa = this.x(this.lo);
    const xb = this.x(this.hi);
    this.a.style.transform = `translateX(${xa}px)`;
    this.b.style.transform = `translateX(${xb}px)`;
    this.bar.style.left = `${xa}px`;
    this.bar.style.width = `${Math.max(2, xb - xa)}px`;
    for (const [h, y, lo, hi] of [
      [this.a, this.lo, this.min, this.hi],
      [this.b, this.hi, this.lo, this.max],
    ] as const) {
      h.setAttribute('aria-valuemin', String(real(lo)));
      h.setAttribute('aria-valuemax', String(real(hi)));
      h.setAttribute('aria-valuenow', String(y));
      h.setAttribute('aria-valuetext', formatYear(y));
    }
    this.marks.querySelectorAll<HTMLElement>('.rs-mark').forEach((m) => (m.style.left = `${this.x(Number(m.dataset.year))}px`));
    // The two ends, and round years between them about every 80px.
    const span = this.max - this.min;
    const step = STEPS.find((s) => (s / span) * w >= 76) ?? 5000;
    const end = (y: number) => (y >= NOW_YEAR ? 'Now' : real(y) > 0 && y < 1000 ? formatYear(real(y)) : formatYearShort(real(y)));
    const parts = [`<span class="is-start">${end(this.min)}</span>`, `<span class="is-end">${end(this.max)}</span>`];
    for (let y = Math.ceil(this.min / step) * step; y < this.max; y += step) {
      const px = this.x(y);
      if (px > 50 && px < w - 50) parts.push(`<span style="left:${px.toFixed(1)}px">${formatYearShort(real(y))}</span>`);
    }
    this.labels.innerHTML = parts.join('');
  }
}
