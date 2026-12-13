import { MIN_YEAR, NOW_YEAR, formatYear } from '../lib/time';
import { escapeHtml, prefersReducedMotion } from '../lib/dom';

/**
 * The one timeline used across the app (mockup T03, "whole history, then zoom").
 *
 * - A whole-history strip on top (log scale, so recent centuries get room) with a
 *   window that shows what the ruler below covers. Drag the window to move it,
 *   drag its edge handles to zoom, tap elsewhere on the strip to jump there.
 * - A linear ruler below with reference ticks (millennia down to single years).
 *   Drag it to move through time, pinch or ctrl+scroll to zoom.
 * - In "pick" mode a pointer in the middle of the ruler chooses the year.
 * - Markers are triangles pointing up at the axis from their labels; spans are
 *   bracket lines with a label; bars are pills with the name inside (never outside).
 */

export interface TimelineMarker {
  year: number;
  color: string;
  label?: string;
}

export interface TimelineSpan {
  a: number;
  b: number;
  label: string;
  color: string;
  row: number;
}

export interface TimelineBar {
  a: number;
  b: number;
  color: string;
  /** Longest name first; the first that fits inside the pill is shown. */
  names: string[];
  row: number;
}

export interface TimelineBand {
  a: number;
  b: number;
  color: string;
}

export interface TimelineContent {
  markers?: TimelineMarker[];
  spans?: TimelineSpan[];
  bars?: TimelineBar[];
  bands?: TimelineBand[];
  /** Number of content rows above the axis (bars and spans). */
  rows?: number;
}

export interface TimelineOptions extends TimelineContent {
  pick?: boolean;
  window: [number, number];
  onChange?: (year: number) => void;
  /** Accessible name for the pick slider. */
  label?: string;
}

const YMAX = NOW_YEAR;
const LMIN = 2;
const LMAX = Math.log10(YMAX - MIN_YEAR + 100);
const MIN_SPAN = 10;
const MAX_SPAN = YMAX - MIN_YEAR;
const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000];
const PAD = 10;
const ROW_H = 32;
const CONTENT_TOP = 26;
const OVERVIEW_TICKS: Array<{ y: number; text: string }> = [
  { y: MIN_YEAR, text: '10,000 BC' },
  { y: 1, text: 'AD 1' },
  { y: 1500, text: '1500' },
  { y: 1900, text: '1900' },
  { y: YMAX, text: 'Now' },
];

/** Whole-history position 0..1 (log of years before now). */
export function overviewU(y: number): number {
  const c = Math.max(MIN_YEAR, Math.min(YMAX, y));
  return (LMAX - Math.log10(YMAX - c + 100)) / (LMAX - LMIN);
}

function overviewYear(u: number): number {
  const c = Math.max(0, Math.min(1, u));
  return YMAX - (Math.pow(10, LMAX - c * (LMAX - LMIN)) - 100);
}

function textWidth(text: string, bold: boolean): number {
  return Math.ceil(text.length * (bold ? 9.4 : 8.9));
}

/**
 * Keep a window inside history. A pick timeline reads its year from the centre line,
 * so there the centre (not the edges) is kept inside history: the ruler may run past
 * today or before the first year, shaded, so every year can sit under the line.
 */
function clampWindow(a: number, b: number, centred = false): [number, number] {
  if (centred) {
    const span = Math.max(MIN_SPAN, Math.min(MAX_SPAN, b - a));
    const c = Math.max(MIN_YEAR, Math.min(YMAX, a + span / 2));
    return [c - span / 2, c + span / 2];
  }
  let s = Math.max(MIN_SPAN, Math.min(MAX_SPAN, b - a));
  let lo = a;
  let hi = a + s;
  if (lo < MIN_YEAR) {
    lo = MIN_YEAR;
    hi = lo + s;
  }
  if (hi > YMAX) {
    hi = YMAX;
    lo = hi - s;
  }
  if (lo < MIN_YEAR) {
    lo = MIN_YEAR;
    s = hi - lo;
  }
  return [lo, hi];
}

/** A window that frames the given years with some breathing room. */
export function frameYears(years: number[], minSpan = 40): [number, number] {
  const lo = Math.min(...years);
  const hi = Math.max(...years);
  const span = Math.max(minSpan, (hi - lo) * 1.5);
  const mid = (lo + hi) / 2;
  return clampWindow(mid - span / 2, mid + span / 2);
}

/** A window centred on a year at a sensible zoom for that part of history. */
export function windowAround(year: number, span?: number): [number, number] {
  const s = span ?? (year < -2000 ? 2000 : year < 500 ? 600 : year < 1500 ? 300 : 150);
  return clampWindow(year - s / 2, year + s / 2);
}

interface LabelItem {
  x: number;
  text: string;
  color?: string;
}

function placeLabels(items: LabelItem[], width: number, bold: boolean) {
  const out: Array<LabelItem & { lx: number; lw: number }> = [];
  let right = -1e9;
  [...items]
    .sort((p, q) => p.x - q.x)
    .forEach((it) => {
      const w = textWidth(it.text, bold);
      let l = Math.round(it.x - w / 2);
      l = Math.max(0, Math.min(width - w, l));
      if (l < right + 8) return;
      out.push({ ...it, lx: l, lw: w });
      right = l + w;
    });
  return out;
}

type DragKind = 'pan' | 'move' | 'left' | 'right';

interface DragState {
  area: 'ruler' | 'overview';
  kind: DragKind;
  id: number;
  x0: number;
  a0: number;
  b0: number;
}

export class Timeline {
  readonly el: HTMLElement;
  private overview: HTMLElement;
  private ruler: HTMLElement;
  private a: number;
  private b: number;
  private width = 358;
  private content: TimelineContent;
  private pick: boolean;
  private onChange?: (year: number) => void;
  private drag: DragState | null = null;
  private pointers = new Map<number, number>();
  private pinch: { d0: number; a0: number; b0: number } | null = null;
  private tween = 0;
  private raf = 0;
  private resizeObs: ResizeObserver;
  private lastYear = NaN;

  constructor(opts: TimelineOptions) {
    this.pick = Boolean(opts.pick);
    this.onChange = opts.onChange;
    this.content = { markers: opts.markers, spans: opts.spans, bars: opts.bars, bands: opts.bands, rows: opts.rows };
    [this.a, this.b] = this.clamp(opts.window[0], opts.window[1]);

    this.el = document.createElement('div');
    this.el.className = 'tl';
    this.overview = document.createElement('div');
    this.overview.className = 'tl-overview';
    this.overview.setAttribute('aria-hidden', 'true');
    this.ruler = document.createElement('div');
    this.ruler.className = 'tl-ruler';
    if (this.pick) {
      this.ruler.tabIndex = 0;
      this.ruler.setAttribute('role', 'slider');
      this.ruler.setAttribute('aria-label', opts.label ?? 'Year');
      this.ruler.setAttribute('aria-valuemin', String(MIN_YEAR));
      this.ruler.setAttribute('aria-valuemax', String(YMAX));
    } else {
      this.ruler.setAttribute('role', 'img');
    }
    this.el.append(this.overview, this.ruler);

    this.bindPointer(this.overview, 'overview');
    this.bindPointer(this.ruler, 'ruler');
    this.ruler.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    this.ruler.addEventListener('keydown', (e) => this.onKey(e));

    this.resizeObs = new ResizeObserver(() => {
      const w = this.el.clientWidth;
      if (w > 0 && Math.abs(w - this.width) > 0.5) {
        this.width = w;
        this.render();
      }
    });
    this.resizeObs.observe(this.el);
    this.render();
  }

  private clamp(a: number, b: number): [number, number] {
    return clampWindow(a, b, this.pick);
  }

  get year(): number {
    return Math.round((this.a + this.b) / 2);
  }

  get window(): [number, number] {
    return [this.a, this.b];
  }

  setContent(content: TimelineContent) {
    this.content = { ...content };
    this.render();
  }

  setPick(pick: boolean) {
    this.pick = pick;
    if (pick) {
      this.ruler.tabIndex = 0;
      this.ruler.setAttribute('role', 'slider');
      this.ruler.setAttribute('aria-valuemin', String(MIN_YEAR));
      this.ruler.setAttribute('aria-valuemax', String(YMAX));
    } else {
      this.ruler.removeAttribute('tabindex');
      this.ruler.setAttribute('role', 'img');
    }
    this.render();
  }

  /** Move or zoom the window, optionally animated. */
  setWindow(a: number, b: number, animate = false) {
    const [ta, tb] = this.clamp(a, b);
    cancelAnimationFrame(this.tween);
    if (!animate || prefersReducedMotion()) {
      this.a = ta;
      this.b = tb;
      this.render();
      return;
    }
    // Animate in "whole-history" space so long jumps feel even.
    const ua0 = overviewU(this.a);
    const ub0 = overviewU(this.b);
    const ua1 = overviewU(ta);
    const ub1 = overviewU(tb);
    const t0 = performance.now();
    const dur = 650;
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      if (t >= 1) {
        this.a = ta;
        this.b = tb;
      } else {
        this.a = overviewYear(ua0 + (ua1 - ua0) * e);
        this.b = overviewYear(ub0 + (ub1 - ub0) * e);
      }
      this.render();
      if (t < 1) this.tween = requestAnimationFrame(step);
    };
    this.tween = requestAnimationFrame(step);
  }

  /** Move the picked year by n years without changing the zoom. */
  nudge(n: number) {
    const s = this.b - this.a;
    let c = Math.round((this.a + this.b) / 2) + n;
    c = this.pick ? Math.max(MIN_YEAR, Math.min(YMAX, c)) : Math.max(MIN_YEAR + s / 2, Math.min(YMAX - s / 2, c));
    this.a = c - s / 2;
    this.b = c + s / 2;
    this.render();
  }

  destroy() {
    this.resizeObs.disconnect();
    cancelAnimationFrame(this.tween);
    cancelAnimationFrame(this.raf);
  }

  // ---------------------------------------------------------------- input

  private bindPointer(node: HTMLElement, area: 'ruler' | 'overview') {
    node.addEventListener('pointerdown', (e) => {
      cancelAnimationFrame(this.tween);
      const x = e.clientX - node.getBoundingClientRect().left;
      this.pointers.set(e.pointerId, e.clientX);
      if (area === 'ruler' && this.pointers.size === 2) {
        const [p, q] = [...this.pointers.values()];
        this.pinch = { d0: Math.max(20, Math.abs(p - q)), a0: this.a, b0: this.b };
        this.drag = null;
        return;
      }
      let kind: DragKind = 'pan';
      if (area === 'overview') {
        const xa = overviewU(this.a) * this.width;
        const xb = overviewU(this.b) * this.width;
        const handleReach = 22;
        if (Math.abs(x - xa) <= handleReach && x <= (xa + xb) / 2) kind = 'left';
        else if (Math.abs(x - xb) <= handleReach && x >= (xa + xb) / 2) kind = 'right';
        else if (x > xa && x < xb) kind = 'move';
        else {
          // Tap outside the window: jump there, then keep dragging it.
          const c = overviewYear(x / this.width);
          const h = (this.b - this.a) / 2;
          [this.a, this.b] = this.clamp(c - h, c + h);
          this.render();
          kind = 'move';
        }
      }
      try {
        node.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      this.drag = { area, kind, id: e.pointerId, x0: x, a0: this.a, b0: this.b };
      node.classList.add('is-dragging');
      e.preventDefault();
    });

    node.addEventListener('pointermove', (e) => {
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, e.clientX);
      if (this.pinch && this.pointers.size >= 2) {
        const [p, q] = [...this.pointers.values()];
        const d = Math.max(20, Math.abs(p - q));
        const scale = this.pinch.d0 / d;
        const mid = (this.pinch.a0 + this.pinch.b0) / 2;
        const span = (this.pinch.b0 - this.pinch.a0) * scale;
        this.applyWindow(mid - span / 2, mid + span / 2);
        return;
      }
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      const x = e.clientX - node.getBoundingClientRect().left;
      const W = this.width;
      if (d.area === 'ruler') {
        const dw = W - PAD * 2;
        const dy = (-(x - d.x0) / dw) * (d.b0 - d.a0);
        this.applyWindow(d.a0 + dy, d.b0 + dy);
        return;
      }
      const du = (x - d.x0) / W;
      if (d.kind === 'left') {
        const a = Math.max(MIN_YEAR, Math.min(overviewYear(overviewU(d.a0) + du), d.b0 - MIN_SPAN));
        this.applyWindow(a, d.b0);
      } else if (d.kind === 'right') {
        const b = Math.min(YMAX, Math.max(overviewYear(overviewU(d.b0) + du), d.a0 + MIN_SPAN));
        this.applyWindow(d.a0, b);
      } else {
        const c = overviewYear(overviewU((d.a0 + d.b0) / 2) + du);
        const h = (d.b0 - d.a0) / 2;
        this.applyWindow(c - h, c + h);
      }
    });

    const end = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (this.drag && this.drag.id === e.pointerId) {
        this.drag = null;
        node.classList.remove('is-dragging');
        if (this.pick) this.snapToYear();
      }
    };
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
  }

  private onWheel(e: WheelEvent) {
    // Trackpad pinch (ctrl+wheel) zooms; horizontal scrolling pans. Plain vertical
    // scrolling is left to the page so the timeline never traps the scroll.
    if (e.ctrlKey) {
      e.preventDefault();
      const factor = Math.exp(e.deltaY * 0.01);
      const mid = (this.a + this.b) / 2;
      const span = (this.b - this.a) * factor;
      this.applyWindow(mid - span / 2, mid + span / 2);
    } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      e.preventDefault();
      const dy = (e.deltaX / (this.width - PAD * 2)) * (this.b - this.a);
      this.applyWindow(this.a + dy, this.b + dy);
    }
  }

  private onKey(e: KeyboardEvent) {
    if (!this.pick) return;
    const big = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      this.nudge(-big);
      e.preventDefault();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      this.nudge(big);
      e.preventDefault();
    } else if (e.key === 'PageDown') {
      this.nudge(-100);
      e.preventDefault();
    } else if (e.key === 'PageUp') {
      this.nudge(100);
      e.preventDefault();
    }
  }

  private applyWindow(a: number, b: number) {
    [this.a, this.b] = this.clamp(a, b);
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => this.render());
  }

  /** After a drag, settle so the pointer sits exactly on a whole year. */
  private snapToYear() {
    const c = this.year;
    const h = (this.b - this.a) / 2;
    [this.a, this.b] = this.clamp(c - h, c + h);
    this.render();
  }

  // ---------------------------------------------------------------- render

  private render() {
    const W = this.width || this.el.clientWidth || 358;
    this.renderOverview(W);
    this.renderRuler(W);
    if (this.pick) {
      const y = this.year;
      this.ruler.setAttribute('aria-valuenow', String(y));
      this.ruler.setAttribute('aria-valuetext', formatYear(y));
      if (y !== this.lastYear) {
        this.lastYear = y;
        this.onChange?.(y);
      }
    }
  }

  private renderOverview(W: number) {
    const xa = overviewU(this.a) * W;
    const xb = overviewU(this.b) * W;
    let wx = xa;
    let ww = xb - xa;
    if (ww < 12) {
      wx = (xa + xb) / 2 - 6;
      ww = 12;
    }
    wx = Math.max(0, Math.min(W - ww, wx));
    const parts: string[] = ['<div class="tl-ov-track"></div>'];
    for (const t of OVERVIEW_TICKS.slice(1, -1)) {
      parts.push(`<div class="tl-ov-div" style="left:${(overviewU(t.y) * W).toFixed(1)}px"></div>`);
    }
    for (const m of this.content.markers ?? []) {
      parts.push(
        `<div class="tl-ov-dot" style="left:${(overviewU(m.year) * W - 3).toFixed(1)}px;background:${m.color}"></div>`
      );
    }
    parts.push(`<div class="tl-ov-window" style="left:${wx.toFixed(1)}px;width:${ww.toFixed(1)}px"></div>`);
    parts.push(`<div class="tl-ov-handle" style="left:${Math.max(0, Math.min(wx, xa) - 12).toFixed(1)}px"></div>`);
    parts.push(`<div class="tl-ov-handle" style="left:${Math.min(W - 10, Math.max(wx + ww, xb) + 2).toFixed(1)}px"></div>`);
    OVERVIEW_TICKS.forEach((t, i) => {
      const x = overviewU(t.y) * W;
      const align = i === 0 ? 'left' : i === OVERVIEW_TICKS.length - 1 ? 'right' : 'center';
      const left = align === 'left' ? 0 : align === 'right' ? W - 90 : x - 45;
      parts.push(`<div class="tl-ov-label" style="left:${left.toFixed(1)}px;text-align:${align}">${t.text}</div>`);
    });
    this.overview.innerHTML = parts.join('');
  }

  private renderRuler(W: number) {
    const { a, b } = this;
    const span = b - a;
    const DW = W - PAD * 2;
    const X = (y: number) => PAD + ((y - a) / span) * DW;
    const inRange = (y: number) => y >= a - 1e-6 && y <= b + 1e-6;
    const rows = Math.max(this.content.rows ?? 0, this.pick ? 1 : 0);
    const axisY = Math.max(CONTENT_TOP + rows * ROW_H + 6, this.pick ? 65 : 44);
    const markers = (this.content.markers ?? []).filter((m) => inRange(m.year));
    const height = axisY + (markers.length ? 38 : 16);
    this.ruler.style.height = `${height}px`;

    const step = STEPS.find((s) => span / s <= 6) ?? 5000;
    const minor = step === 1 ? 1 : step % 5 === 0 ? step / 5 : step / 2;
    const parts: string[] = [];
    const majors: LabelItem[] = [];
    const tickParts: string[] = [];
    for (let y = Math.ceil(Math.max(a, MIN_YEAR) / minor) * minor; y <= Math.min(b, YMAX) + 1e-6; y += minor) {
      if (Math.round(y) === 0 && minor === 1) continue;
      const major = Math.round(y) % step === 0;
      tickParts.push(
        `<div class="tl-tick${major ? ' is-major' : ''}" style="left:${(X(y) - 0.75).toFixed(1)}px;top:${axisY + 1}px"></div>`
      );
      if (major) majors.push({ x: X(y), text: formatYear(y === 0 ? 1 : y) });
    }
    const labels = placeLabels(majors, W, false);
    for (const l of labels) {
      parts.push(
        `<div class="tl-grid" style="left:${(l.x - 0.5).toFixed(1)}px;top:22px;height:${axisY - 22}px"></div>`
      );
    }
    if (b > YMAX) {
      const x1 = X(YMAX);
      parts.push(`<div class="tl-beyond" style="left:${x1.toFixed(1)}px;width:${(W - x1).toFixed(1)}px;top:22px;height:${axisY - 22 + 10}px"></div>`);
      parts.push(`<div class="tl-beyond-label" style="left:${(x1 + 6).toFixed(1)}px">Today</div>`);
    }
    if (a < MIN_YEAR) {
      const x2 = X(MIN_YEAR);
      parts.push(`<div class="tl-beyond" style="left:0;width:${x2.toFixed(1)}px;top:22px;height:${axisY - 22 + 10}px"></div>`);
    }
    for (const band of this.content.bands ?? []) {
      if (band.b < a || band.a > b) continue;
      const x1 = X(Math.max(band.a, a));
      const x2 = X(Math.min(band.b, b));
      parts.push(
        `<div class="tl-band" style="left:${x1.toFixed(1)}px;width:${Math.max(2, x2 - x1).toFixed(1)}px;top:22px;height:${axisY - 22}px;background:${band.color}"></div>`
      );
    }
    for (const l of labels) {
      parts.push(`<div class="tl-label" style="left:${l.lx}px;width:${l.lw}px">${l.text}</div>`);
    }
    for (const s of this.content.spans ?? []) {
      if (s.b < a || s.a > b) continue;
      const x1 = X(Math.max(s.a, a));
      const x2 = X(Math.min(s.b, b));
      if (x2 - x1 < 2) continue;
      const top = CONTENT_TOP + s.row * ROW_H - 2;
      parts.push(
        `<div class="tl-span" style="left:${x1.toFixed(1)}px;width:${(x2 - x1).toFixed(1)}px;top:${top + 22}px;background:${s.color}"></div>`
      );
      if (inRange(s.a)) parts.push(`<div class="tl-cap" style="left:${(x1 - 1).toFixed(1)}px;top:${top + 17}px;background:${s.color}"></div>`);
      if (inRange(s.b)) parts.push(`<div class="tl-cap" style="left:${(x2 - 1).toFixed(1)}px;top:${top + 17}px;background:${s.color}"></div>`);
      if (textWidth(s.label, true) + 8 <= x2 - x1) {
        parts.push(
          `<div class="tl-span-label" style="left:${x1.toFixed(1)}px;width:${(x2 - x1).toFixed(1)}px;top:${top}px;color:${s.color}">${escapeHtml(s.label)}</div>`
        );
      }
    }
    for (const br of this.content.bars ?? []) {
      const r1 = X(br.a);
      const r2 = X(br.b);
      const x1 = Math.max(r1, -8);
      const x2 = Math.min(r2, W + 8);
      if (x2 - x1 < 1) continue;
      const w = Math.max(6, x2 - x1);
      const name = br.names.find((n) => textWidth(n, true) + 14 <= w) ?? '';
      const L = r1 >= -8 ? '14px' : '0';
      const R = r2 <= W + 8 ? '14px' : '0';
      const top = CONTENT_TOP + br.row * ROW_H;
      parts.push(
        `<div class="tl-bar" style="left:${x1.toFixed(1)}px;width:${w.toFixed(1)}px;top:${top}px;background:${br.color};border-radius:${L} ${R} ${R} ${L}">${escapeHtml(name)}</div>`
      );
      // A bar too short for its name gets the name beside it, so no bar is left unnamed.
      const outside = name ? '' : [...br.names].filter(Boolean).sort((p, q) => p.length - q.length)[0] ?? '';
      if (outside) {
        const tw = textWidth(outside, true) + 4;
        const lx = x1 + w + 6 + tw <= W ? x1 + w + 6 : x1 - 6 - tw >= 0 ? x1 - 6 - tw : -1;
        if (lx >= 0) {
          parts.push(
            `<div class="tl-bar-out" style="left:${lx.toFixed(1)}px;width:${tw.toFixed(1)}px;top:${top}px;color:${br.color}">${escapeHtml(outside)}</div>`
          );
        }
      }
    }
    if (this.pick) {
      parts.push(`<div class="tl-pointer-head" style="left:${(W / 2 - 8).toFixed(1)}px"></div>`);
      parts.push(`<div class="tl-pointer" style="left:${(W / 2 - 1.5).toFixed(1)}px;height:${axisY - 30}px"></div>`);
    }
    parts.push(`<div class="tl-axis" style="top:${axisY}px"></div>`);
    parts.push(...tickParts);
    for (const m of markers) {
      parts.push(
        `<div class="tl-tri" style="left:${(X(m.year) - 7).toFixed(1)}px;top:${axisY + 4}px;border-bottom-color:${m.color}"></div>`
      );
    }
    const mlabels = placeLabels(
      markers.map((m) => ({ x: X(m.year), text: m.label ?? formatYear(m.year), color: m.color })),
      W,
      true
    );
    for (const ml of mlabels) {
      parts.push(
        `<div class="tl-mlabel" style="left:${ml.lx}px;width:${ml.lw}px;top:${axisY + 16}px;color:${ml.color}">${escapeHtml(ml.text)}</div>`
      );
    }
    this.ruler.innerHTML = parts.join('');
  }
}

/** Standard −10 −1 +1 +10 row for a pick timeline. */
export function nudgeRow(tl: Timeline): HTMLElement {
  const row = document.createElement('div');
  row.className = 'nudge-row';
  const steps: Array<[number, string, string]> = [
    [-10, '−10', 'Back 10 years'],
    [-1, '−1', 'Back 1 year'],
    [1, '+1', 'Forward 1 year'],
    [10, '+10', 'Forward 10 years'],
  ];
  for (const [n, text, label] of steps) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-quiet nudge';
    btn.textContent = text;
    btn.setAttribute('aria-label', label);
    btn.addEventListener('click', () => tl.nudge(n));
    row.append(btn);
  }
  return row;
}
