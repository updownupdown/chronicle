import { escapeHtml } from '../lib/dom';
import { icon } from './icons';
import { baseLayers, isFar, loadWorld, trimLayers, type WorldData } from './map';

/** Great-circle distance in kilometres. */
export function distanceKm(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface MapMark {
  at: [number, number];
  label?: string;
  tone?: 'good' | 'near' | 'miss';
}

export interface PickMap {
  el: HTMLElement;
  guess: () => [number, number] | null;
  ready: () => boolean;
  /** Show the true place next to the guess and fit both in view. */
  reveal: (at: [number, number], label: string) => void;
  /** Darken the map outside a circle that holds the answer, and move there. */
  narrow: (centre: [number, number], km: number) => void;
  /** Small dots for other places, on top of whatever is shown. */
  mark: (marks: MapMark[]) => void;
  /** Clear the pins and show the whole world again. */
  reset: () => void;
  onPick: (cb: (at: [number, number]) => void) => void;
  onReady: (cb: () => void) => void;
}

export interface PickMapOptions {
  /** A pin fixed in the middle: move the map under it, then drop it from the footer. A tap moves that spot to the pin. */
  centrePin?: boolean;
}

/** A world map to tap on: drag to move, pinch or the buttons to zoom, tap to drop a pin. */
export function createPickMap(opts: PickMapOptions = {}): PickMap {
  const wrap = document.createElement('div');
  wrap.className = `map pick-map${opts.centrePin ? ' has-centre-pin' : ''}`;
  const centre = document.createElement('span');
  centre.className = 'pick-centre';
  centre.setAttribute('aria-hidden', 'true');
  centre.innerHTML = `<svg viewBox="0 0 32 44" width="32" height="44"><path d="M16 43 C16 43 2 26 2 16 a14 14 0 0 1 28 0 C30 26 16 43 16 43z" fill="var(--ink)" stroke="#fff" stroke-width="2.5"/><circle cx="16" cy="16" r="5.5" fill="#fff"/></svg><i></i>`;
  wrap.innerHTML = `<div class="skeleton" style="position:absolute;inset:0;height:auto;border-radius:0"></div>`;
  const controls = document.createElement('div');
  controls.className = 'map-controls';
  controls.innerHTML = `<button type="button" data-z="in" aria-label="Zoom in">${icon('plus', 14)}</button><button type="button" data-z="out" aria-label="Zoom out">${icon('minus', 14)}</button>`;

  let guess: [number, number] | null = null;
  let truth: { at: [number, number]; label: string } | null = null;
  let ring: { at: [number, number]; km: number } | null = null;
  let marks: MapMark[] = [];
  let pickCb: ((at: [number, number]) => void) | null = null;
  let readyCb: (() => void) | null = null;
  let api: {
    draw: () => void;
    fit: (pts: Array<[number, number]>) => void;
    home: () => void;
    centre: () => [number, number];
    cancelGlide: () => void;
  } | null = null;
  let locked = false;

  void loadWorld().then((w) => {
    if (!w) {
      wrap.innerHTML = '<p class="muted" style="padding:16px">The map could not load.</p>';
      return;
    }
    api = mount(w);
    readyCb?.();
  });

  function mount(world: WorldData) {
    const S = world.scale;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    const worldW = 360 * S;
    // No names here: they would give the answer away.
    svg.innerHTML = `${baseLayers(world)}<g class="map-labels"></g>`;
    wrap.innerHTML = '';
    wrap.append(svg, controls);
    if (opts.centrePin) wrap.append(centre);
    const labels = svg.querySelector('.map-labels') as SVGGElement;
    const trim = trimLayers(svg, worldW);
    let vw = 250 * S;
    let touched = false;
    let cx = 15 * S;
    let cy = -22 * S;
    let glideRaf = 0;
    const minW = 3 * S;
    const maxW = 400 * S;
    const size = () => {
      const r = wrap.getBoundingClientRect();
      return { w: Math.max(1, r.width), h: Math.max(1, r.height), left: r.left, top: r.top };
    };
    const homeW = () => {
      const { w, h } = size();
      return Math.min(250 * S, (140 * S * w) / h);
    };
    const xy = (at: [number, number]): [number, number] => [at[1] * S, -at[0] * S];
    // Wrap the second point onto the nearest longitude copy of the first (for antimeridian pairs).
    const nearestPair = (a: [number, number], b: [number, number]): [[number, number], [number, number]] => {
      let [ax, ay] = xy(a);
      let [bx, by] = xy(b);
      if (bx - ax > worldW / 2) bx -= worldW;
      else if (ax - bx > worldW / 2) bx += worldW;
      return [[ax, ay], [bx, by]];
    };

    const cancelGlide = () => {
      if (glideRaf) {
        cancelAnimationFrame(glideRaf);
        glideRaf = 0;
      }
    };

    const pin = (x: number, y: number, u: number, cls: string) => {
      const r = 8 * u;
      return `<path class="${cls}" d="M${x} ${y} l${-r} ${-r * 1.5} a${r} ${r} 0 1 1 ${2 * r} 0 z" stroke-width="${2 * u}"/><circle cx="${x}" cy="${y - r * 1.75}" r="${r * 0.38}" fill="#fff"/>`;
    };

    const draw = () => {
      const { w, h } = size();
      const vh = (vw * h) / w;
      svg.setAttribute('viewBox', `${cx - vw / 2} ${cy - vh / 2} ${vw} ${vh}`);
      const u = vw / w;
      svg.classList.toggle('is-far', isFar(u / S));
      trim(cx, vw);
      const parts: string[] = [];
      if (ring && !truth) {
        // A circle on the ground is an ellipse on this map, wider away from the equator.
        const [rx0, ry0] = xy(ring.at);
        const ry = (ring.km / 111.2) * S;
        const rx = ry / Math.max(0.25, Math.cos((ring.at[0] * Math.PI) / 180));
        const far = worldW * 2;
        const hole = [-worldW, 0, worldW].map((dx) => `M${rx0 + dx - rx} ${ry0} a${rx} ${ry} 0 1 0 ${rx * 2} 0 a${rx} ${ry} 0 1 0 ${-rx * 2} 0z`).join('');
        parts.push(`<path class="pick-shade" fill-rule="evenodd" d="M${-far} ${-far}H${far}V${far}H${-far}z${hole}"/><path class="pick-ring" d="${hole}" stroke-width="${2 * u}"/>`);
      }
      for (const m of marks) {
        const [mx, my] = xy(m.at);
        parts.push(`<circle class="pick-mark is-${m.tone ?? 'plain'}" cx="${mx}" cy="${my}" r="${(m.tone ? 6.5 : 4.5) * u}" stroke-width="${2 * u}"/>`);
        if (m.label) parts.push(`<text class="map-pin-label is-small" x="${mx}" y="${my - 11 * u}" text-anchor="middle" style="font-size:${13 * u}px;stroke-width:${4 * u}px">${escapeHtml(m.label)}</text>`);
      }
      let gx = 0;
      let gy = 0;
      let tx = 0;
      let ty = 0;
      if (truth && guess) {
        [[gx, gy], [tx, ty]] = nearestPair(guess, truth.at);
        parts.push(`<line class="pick-line" x1="${gx}" y1="${gy}" x2="${tx}" y2="${ty}" stroke-width="${2.5 * u}" stroke-dasharray="${6 * u} ${5 * u}"/>`);
      } else if (guess) {
        [gx, gy] = xy(guess);
      } else if (truth) {
        [tx, ty] = xy(truth.at);
      }
      if (guess && (!opts.centrePin || truth)) {
        parts.push(pin(gx, gy, u, 'pick-guess'));
      }
      if (truth) {
        parts.push(`<circle cx="${tx}" cy="${ty}" r="${20 * u}" class="pick-halo"/>`, pin(tx, ty, u, 'pick-truth'));
        // Clamp label inside viewport edges so long place names never clip.
        const estHalfW = (truth.label.length * 8.5 * u) / 2;
        const pad = 10 * u;
        const leftBound = cx - vw / 2 + pad + estHalfW;
        const rightBound = cx + vw / 2 - pad - estHalfW;
        const lx = leftBound <= rightBound ? Math.max(leftBound, Math.min(rightBound, tx)) : cx;
        // Under the pin, unless that is off the map or where the guess is.
        const below = ty + 22 * u < cy + vh / 2 - 8 * u && !(guess && gy > ty && gy - ty < 60 * u && Math.abs(gx - lx) < estHalfW + 12 * u);
        const ly = below ? ty + 22 * u : ty - 28 * u;
        parts.push(`<text class="map-pin-label" x="${lx}" y="${ly}" text-anchor="middle" style="font-size:${16 * u}px;stroke-width:${5 * u}px">${escapeHtml(truth.label)}</text>`);
      }
      labels.innerHTML = parts.join('');
    };

    const fit = (pts: Array<[number, number]>) => {
      cancelGlide();
      // The map changes height when the answer shows; that must not zoom it back out.
      touched = true;
      const mapped = pts.length === 2 ? nearestPair(pts[0], pts[1]) : pts.map(xy);
      const xs = mapped.map((q) => q[0]);
      const ys = mapped.map((q) => q[1]);
      const { w, h } = size();
      const bw = Math.max(...xs) - Math.min(...xs);
      const bh = Math.max(...ys) - Math.min(...ys);
      cx = (Math.max(...xs) + Math.min(...xs)) / 2;
      cy = (Math.max(...ys) + Math.min(...ys)) / 2;
      vw = Math.max(14 * S, Math.min(maxW, Math.max(bw * 1.6, ((bh * 1.8) * w) / h)));
      draw();
    };
    const toLatLon = (x: number, y: number): [number, number] => {
      let lon = x / S;
      lon = ((((lon + 180) % 360) + 360) % 360) - 180;
      return [Math.max(-85, Math.min(85, -y / S)), lon];
    };
    const centreAt = (): [number, number] => toLatLon(cx, cy);
    const home = () => {
      cancelGlide();
      touched = false;
      vw = homeW();
      cx = 15 * S;
      cy = -22 * S;
      draw();
    };

    controls.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('[data-z]') as HTMLElement | null;
      if (!b) return;
      cancelGlide();
      touched = true;
      vw = Math.max(minW, Math.min(maxW, vw * (b.dataset.z === 'in' ? 0.55 : 1.8)));
      draw();
    });

    const pointers = new Map<number, { x: number; y: number }>();
    let last: { x: number; y: number } | null = null;
    let downAt: { x: number; y: number } | null = null;
    let moved = 0;
    let pinch0 = 0;
    let vw0 = vw;
    wrap.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('.map-controls')) return;
      cancelGlide();
      touched = true;
      wrap.setPointerCapture(e.pointerId);
      wrap.classList.add('is-dragging');
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        downAt = { x: e.clientX, y: e.clientY };
        moved = 0;
      }
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch0 = Math.hypot(a.x - b.x, a.y - b.y);
        vw0 = vw;
        moved = 99;
      }
      last = { x: e.clientX, y: e.clientY };
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch0 > 10) {
          vw = Math.max(minW, Math.min(maxW, (vw0 * pinch0) / Math.max(10, d)));
          draw();
        }
        return;
      }
      if (!last) return;
      if (downAt) moved = Math.max(moved, Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y));
      const u = vw / size().w;
      cx -= (e.clientX - last.x) * u;
      cy -= (e.clientY - last.y) * u;
      last = { x: e.clientX, y: e.clientY };
      draw();
    });
    const up = (e: PointerEvent) => {
      const wasSingle = pointers.size === 1;
      pointers.delete(e.pointerId);
      if (e.type === 'pointerup' && wasSingle && moved < 8 && !locked) {
        const { w, h, left, top } = size();
        const u = vw / w;
        const vh = (vw * h) / w;
        const x = cx - vw / 2 + (e.clientX - left) * u;
        const y = cy - vh / 2 + (e.clientY - top) * u;
        if (opts.centrePin) {
          cancelGlide();
          const [x0, y0] = [cx, cy];
          const t0 = performance.now();
          const stepTo = (t: number) => {
            if (locked) {
              glideRaf = 0;
              return;
            }
            const k = Math.min(1, (t - t0) / 240);
            const ease = 1 - (1 - k) ** 3;
            cx = x0 + (x - x0) * ease;
            cy = y0 + (y - y0) * ease;
            draw();
            if (k < 1) glideRaf = requestAnimationFrame(stepTo);
            else {
              glideRaf = 0;
              pickCb?.(centreAt());
            }
          };
          glideRaf = requestAnimationFrame(stepTo);
        } else {
          guess = toLatLon(x, y);
          draw();
          pickCb?.(guess);
        }
      }
      if (pointers.size === 0) {
        wrap.classList.remove('is-dragging');
        last = null;
        downAt = null;
      } else last = [...pointers.values()][0];
    };
    wrap.addEventListener('pointerup', up);
    wrap.addEventListener('pointercancel', up);
    wrap.addEventListener(
      'wheel',
      (e) => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        cancelGlide();
        touched = true;
        vw = Math.max(minW, Math.min(maxW, vw * Math.exp(e.deltaY * 0.004)));
        draw();
      },
      { passive: false }
    );
    const ro = new ResizeObserver(() => {
      if (!wrap.isConnected) return ro.disconnect();
      if (!touched) vw = homeW();
      draw();
    });
    ro.observe(wrap);
    vw = homeW();
    draw();
    return { draw, fit, home, centre: centreAt, cancelGlide };
  }

  return {
    el: wrap,
    guess: () => (opts.centrePin && !locked ? (api ? api.centre() : null) : guess),
    ready: () => api !== null,
    reveal(at, label) {
      api?.cancelGlide();
      if (opts.centrePin && api && !locked) guess = api.centre();
      centre.hidden = true;
      truth = { at, label };
      locked = true;
      if (api) api.fit(guess ? [guess, at] : [at]);
    },
    narrow(at, km) {
      ring = { at, km };
      const lon = km / 111.2 / Math.max(0.25, Math.cos((at[0] * Math.PI) / 180));
      const lat = km / 111.2;
      api?.fit([
        [Math.max(-80, at[0] - lat), at[1] - lon],
        [Math.min(80, at[0] + lat), at[1] + lon],
      ]);
    },
    mark(list) {
      marks = list;
      api?.draw();
    },
    reset() {
      ring = null;
      marks = [];
      api?.cancelGlide();
      centre.hidden = false;
      guess = null;
      truth = null;
      locked = false;
      api?.home();
    },
    onPick(cb) {
      pickCb = cb;
    },
    onReady(cb) {
      readyCb = cb;
      if (api) cb();
    },
  };
}

/** A still map of the whole world with a dot for each place, for the end of a game. */
export async function worldMarks(list: MapMark[]): Promise<HTMLElement | null> {
  const world = await loadWorld();
  if (!world) return null;
  const S = world.scale;
  const node = document.createElement('div');
  node.className = 'map end-map';
  const dots = [...list]
    .sort((a, b) => (a.tone === 'good' ? 0 : 1) - (b.tone === 'good' ? 0 : 1))
    .map((m) => `<circle class="pick-mark is-${m.tone ?? 'plain'}" cx="${m.at[1] * S}" cy="${-m.at[0] * S}" r="${(m.tone === 'good' ? 4 : 5) * S}" stroke-width="${1.4 * S}"/>`)
    .join('');
  node.innerHTML = `<svg class="is-far" viewBox="${-170 * S} ${-80 * S} ${355 * S} ${140 * S}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Where the places in this round are">${baseLayers(world, { copies: false, borders: false })}${dots}</svg>`;
  return node;
}
