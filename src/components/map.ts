import { escapeHtml } from '../lib/dom';
import { icon } from './icons';

/**
 * Offline vector map (Natural Earth 1:50m, bundled as public/world.json).
 * Equirectangular, with the horizontal scale corrected for the pin's latitude
 * so shapes look right near the place being shown. Drag to pan; pinch, Ctrl and
 * wheel, double-click or the buttons to zoom.
 */

export interface WorldData {
  scale: number;
  land: number[][];
  borders: number[][];
  rivers: number[][];
  lakes: number[][];
  cities: Array<[string, number, number, number]>;
  /** Name, longitude, latitude, and the web map zoom it first shows at (scripts/map.mjs). Missing from older cached copies. */
  countries?: Array<[string, number, number, number]>;
  seas?: Array<[string, number, number, number]>;
}

let worldPromise: Promise<WorldData | null> | null = null;
let paths: { land: string; sea: string; borders: string; rivers: string; lakes: string } | null = null;

const publicUrl = (file: string): string => {
  const base = import.meta.env.BASE_URL || './';
  return `${base.endsWith('/') ? base : base + '/'}${file}`;
};

export function loadWorld(): Promise<WorldData | null> {
  if (!worldPromise) {
    worldPromise = fetch(publicUrl('world.json'))
      .then((r) => (r.ok ? (r.json() as Promise<WorldData>) : null))
      .catch(() => null);
  }
  return worldPromise;
}

function ringsToPath(rings: number[][], close: boolean): string {
  const out: string[] = [];
  for (const r of rings) {
    let x = r[0];
    let y = -r[1];
    let d = `M${x} ${y}`;
    for (let i = 2; i < r.length; i += 2) {
      x += r[i];
      y -= r[i + 1];
      d += `L${x} ${y}`;
    }
    out.push(close ? `${d}Z` : d);
  }
  return out.join('');
}

export function buildPaths(w: WorldData) {
  if (!paths) {
    const land = ringsToPath(w.land, true);
    const [x, y] = [180 * w.scale, 90 * w.scale];
    paths = {
      land,
      sea: `M${-x} ${-y}H${x}V${y}H${-x}Z${land}`,
      borders: ringsToPath(w.borders, false),
      rivers: ringsToPath(w.rivers, false),
      lakes: ringsToPath(w.lakes, true),
    };
  }
  return paths;
}

/**
 * The map without names or pins: land, its colours, the sea, lakes, rivers and borders.
 * The land colours are a picture, so the sea is drawn over it as a shape with the land cut out,
 * which keeps the coast sharp at every zoom. The world is repeated on both sides, so panning
 * across the date line has no edge.
 */
export function baseLayers(w: WorldData, opts: { copies?: boolean; borders?: boolean } = {}): string {
  const { copies = true, borders = true } = opts;
  const p = buildPaths(w);
  const S = w.scale;
  const layer = `<path class="map-land" d="${p.land}"/>
    <image href="${publicUrl('map-terrain.webp')}" x="${-180 * S}" y="${-90 * S}" width="${360 * S}" height="${180 * S}" preserveAspectRatio="none"/>
    <path class="map-sea" fill-rule="evenodd" d="${p.sea}"/>
    <path class="map-coast" d="${p.land}"/>
    <path class="map-river" d="${p.rivers}"/>
    <path class="map-lake" d="${p.lakes}"/>
    ${borders ? `<path class="map-border-edge" d="${p.borders}"/><path class="map-border" d="${p.borders}"/>` : ''}`;
  return (copies ? [0, -360, 360] : [0]).map((d) => `<g class="map-copy" transform="translate(${d * S} 0)">${layer}</g>`).join('');
}

/** Hides the repeats of the world that are out of view, and the plain land once its picture is there, so panning has less to draw. */
export function trimLayers(svg: SVGSVGElement, worldW: number): (cx: number, vw: number) => void {
  const copies = [...svg.querySelectorAll<SVGGElement>('.map-copy')];
  svg.querySelector('image')?.addEventListener('load', () => svg.classList.add('has-terrain'), { once: true });
  return (cx, vw) => {
    for (const [i, shift] of [0, -worldW, worldW].entries()) {
      copies[i].style.display = Math.abs(cx - shift) < (worldW + vw) / 2 ? '' : 'none';
    }
  };
}

/** Zoomed far out, borders and rivers are drawn finer so they don't crowd the map. */
export const isFar = (degPerPx: number): boolean => degPerPx > 0.16;

export interface MapOptions {
  lat: number;
  lon: number;
  label: string;
  /** Initial width of the view in degrees of longitude. */
  spanDeg?: number;
}

export function createMap(opts: MapOptions): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'map';
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', `Map showing ${opts.label}`);
  wrap.innerHTML = `<div class="skeleton" style="position:absolute;inset:0;height:auto;border-radius:0"></div>`;

  const controls = document.createElement('div');
  controls.className = 'map-controls';
  controls.innerHTML = `
    <button type="button" data-z="in" aria-label="Zoom in">${icon('plus', 14)}</button>
    <button type="button" data-z="out" aria-label="Zoom out">${icon('minus', 14)}</button>`;

  void loadWorld().then((world) => {
    if (!world) {
      wrap.innerHTML = '';
      wrap.style.display = 'none';
      return;
    }
    mount(wrap, controls, world, opts);
  });
  return wrap;
}

interface PlacedLabel {
  x: number;
  y: number;
  html: string;
}

function mount(wrap: HTMLElement, controls: HTMLElement, world: WorldData, opts: MapOptions) {
  const S = world.scale;
  const k = Math.max(0.35, Math.cos((opts.lat * Math.PI) / 180));
  const px = opts.lon * S * k;
  const py = -opts.lat * S;
  const worldW = 360 * S * k;
  // View in projected units (x already multiplied by k)
  let vw = (opts.spanDeg ?? 38) * S * k;
  let cx = px;
  let cy = py;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.innerHTML = `<g transform="scale(${k} 1)">${baseLayers(world)}</g><g class="map-labels"></g><g class="map-pin"></g>`;
  wrap.innerHTML = '';
  wrap.append(svg, controls);
  const labels = svg.querySelector('.map-labels') as SVGGElement;
  const pin = svg.querySelector('.map-pin') as SVGGElement;
  const trim = trimLayers(svg, worldW);

  const size = () => {
    const r = wrap.getBoundingClientRect();
    return { w: Math.max(1, r.width), h: Math.max(1, r.height), left: r.left, top: r.top };
  };

  const minW = 2 * S * k;
  const maxW = worldW;

  /** Names that fit at this zoom without touching each other: the pin's own, then countries, cities and seas. */
  let placed: PlacedLabel[] = [];
  const layOut = (w: number) => {
    const u = vw / w; // projected units per screen pixel
    const span = vw / (S * k);
    // The same scale web maps count their zoom in, which is what the names' first zooms refer to.
    const zoomLevel = Math.log2((360 * w) / (256 * span));
    const boxes: Array<[number, number, number, number]> = [];
    placed = [];
    /** Claims a box, in pixels from the point (x, y). False when something is already there, unless forced. */
    const claim = (x: number, y: number, x0: number, y0: number, x1: number, y1: number, force = false): boolean => {
      const box: [number, number, number, number] = [x + x0 * u, y + y0 * u, x + x1 * u, y + y1 * u];
      const gap = 6 * u;
      if (!force && boxes.some((b) => box[0] < b[2] + gap && box[2] > b[0] - gap && box[1] < b[3] + gap && box[3] > b[1] - gap)) return false;
      boxes.push(box);
      return true;
    };

    // The pin and its name, which goes left or above when the right side has no room.
    const labelW = opts.label.length * 9.2;
    claim(px, py, -16, -42, 16, 6, true);
    const side = labelW + 26 < w / 2 ? 'start' : 'middle';
    if (side === 'start') claim(px, py, 18, -36, 22 + labelW, -10, true);
    else claim(px, py, -labelW / 2, -68, labelW / 2, -44, true);
    const [lx, ly] = side === 'start' ? [px + 19 * u, py - 17 * u] : [px, py - 50 * u];
    pin.innerHTML = `<ellipse class="map-pin-shadow" cx="${px}" cy="${py}" rx="${6 * u}" ry="${2.5 * u}"/>
      <g transform="translate(${px} ${py}) scale(${u})"><path class="map-pin-drop" d="M0 0C-2-9-13-14-13-25a13 13 0 0 1 26 0C13-14 2-9 0 0Z"/><circle cy="-25" r="4.6" fill="#fff"/></g>
      <text class="map-pin-label" x="${lx}" y="${ly}" text-anchor="${side}" style="font-size:${17 * u}px;stroke-width:${4 * u}px">${escapeHtml(opts.label)}</text>`;

    const name = (cls: string, text: string, x: number, y: number, px: number, anchor = 'middle') =>
      `<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}" style="font-size:${px * u}px;stroke-width:${3 * u}px">${escapeHtml(text)}</text>`;
    for (const [text, lon, lat, from] of world.countries ?? []) {
      if (from > zoomLevel + 0.6) continue;
      const x = lon * S * k;
      const y = -lat * S;
      const half = text.length * 4.2;
      if (claim(x, y, -half, -10, half, 8)) placed.push({ x, y, html: name('map-country-label', text, x, y + 5 * u, 15) });
    }
    const maxRank = span > 120 ? 0 : span > 50 ? 2 : span > 20 ? 3 : 4;
    for (const [text, lon, lat, rank] of [...world.cities].sort((a, b) => a[3] - b[3])) {
      if (rank > maxRank) continue;
      const x = lon * S * k;
      const y = -lat * S;
      // The place on the pin is often a city itself; its name is already there.
      if (text === opts.label) continue;
      if (!claim(x, y, -5, -9, 10 + text.length * 7.4, 9)) continue;
      placed.push({
        x,
        y,
        html: `<circle class="map-city" cx="${x}" cy="${y}" r="${3 * u}" stroke-width="${1.5 * u}"/>${name('map-city-label', text, x + 7 * u, y + 5 * u, 14, 'start')}`,
      });
    }
    for (const [text, lon, lat, from] of world.seas ?? []) {
      if (from > zoomLevel) continue;
      const x = lon * S * k;
      const y = -lat * S;
      const half = text.length * 3.8;
      if (claim(x, y, -half, -10, half, 8)) placed.push({ x, y, html: name('map-sea-label', text, x, y + 5 * u, 14) });
    }
  };

  // Panning only moves the view. Names are laid out again when the zoom changes, and written
  // again when the view gets near the edge of what was last written.
  let laidOut = '';
  let written: [number, number] | null = null;
  const draw = () => {
    const { w, h } = size();
    const vh = (vw * h) / w;
    const roomY = Math.max(0, 90 * S - vh / 2);
    cy = Math.max(-roomY, Math.min(roomY, cy));
    // Stay on the copy of the world that has the pin.
    if (cx > px + worldW / 2) cx -= worldW;
    else if (cx < px - worldW / 2) cx += worldW;
    svg.setAttribute('viewBox', `${cx - vw / 2} ${cy - vh / 2} ${vw} ${vh}`);
    trim(cx, vw);
    const key = `${vw} ${w}`;
    if (key !== laidOut) {
      laidOut = key;
      written = null;
      layOut(w);
      svg.classList.toggle('is-far', isFar(vw / (S * k) / w));
    }
    if (written && Math.abs(cx - written[0]) < vw / 2 && Math.abs(cy - written[1]) < vh / 2) return;
    written = [cx, cy];
    labels.innerHTML = [0, -worldW, worldW]
      .map((dx) => {
        const near = placed.filter((l) => Math.abs(l.x + dx - cx) < vw * 1.3 && Math.abs(l.y - cy) < vh * 1.3);
        return near.length ? `<g transform="translate(${dx} 0)">${near.map((l) => l.html).join('')}</g>` : '';
      })
      .join('');
  };

  /** Sets the width of the view, keeping the spot at a screen point (or the middle) where it is. */
  const zoomTo = (next: number, at?: { x: number; y: number }) => {
    const { w, h, left, top } = size();
    const before = vw;
    vw = Math.max(minW, Math.min(maxW, next));
    if (at) {
      const moved = (before - vw) / w;
      cx += (at.x - left - w / 2) * moved;
      cy += (at.y - top - h / 2) * moved;
    }
    draw();
  };

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0;
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  /** Runs a step every frame until it returns false. */
  const animate = (step: (ms: number) => boolean) => {
    stop();
    const t0 = performance.now();
    const tick = (t: number) => {
      raf = wrap.isConnected && step(Math.max(0, t - t0)) ? requestAnimationFrame(tick) : 0;
    };
    raf = requestAnimationFrame(tick);
  };
  let goal = vw;
  const zoomBy = (f: number, at?: { x: number; y: number }) => {
    // Pressing again while it is still zooming goes on from where it was heading.
    const from = vw;
    goal = Math.max(minW, Math.min(maxW, (raf ? goal : vw) * f));
    if (calm.matches) return zoomTo(goal, at);
    const to = goal;
    animate((ms) => {
      const t = Math.min(1, ms / 220);
      zoomTo(from * (to / from) ** (1 - (1 - t) ** 3), at);
      return t < 1;
    });
  };
  controls.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-z]') as HTMLElement | null;
    if (!b) return;
    zoomBy(b.dataset.z === 'in' ? 0.6 : 1.6);
  });
  wrap.addEventListener('dblclick', (e) => {
    if ((e.target as HTMLElement).closest('.map-controls')) return;
    zoomBy(0.5, { x: e.clientX, y: e.clientY });
  });

  const pointers = new Map<number, { x: number; y: number }>();
  let last: { x: number; y: number; t: number } | null = null;
  /** Speed of the drag in pixels per millisecond, so the map can glide on when let go. */
  let speed = { x: 0, y: 0 };
  let pinch: { d: number; vw: number; x: number; y: number } | null = null;
  const pinchNow = () => {
    const [a, b] = [...pointers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  const panBy = (dx: number, dy: number) => {
    const u = vw / size().w;
    cx -= dx * u;
    cy -= dy * u;
  };
  wrap.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('.map-controls') || e.button > 0) return;
    stop();
    wrap.setPointerCapture(e.pointerId);
    wrap.classList.add('is-dragging');
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinch = pointers.size === 2 ? { ...pinchNow(), vw } : null;
    last = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    speed = { x: 0, y: 0 };
  });
  wrap.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size >= 2) {
      const now = pinchNow();
      if (pinch && pinch.d > 10) {
        panBy(now.x - pinch.x, now.y - pinch.y);
        [pinch.x, pinch.y] = [now.x, now.y];
        zoomTo((pinch.vw * pinch.d) / Math.max(10, now.d), now);
      }
      return;
    }
    if (!last) return;
    const [dx, dy] = [e.clientX - last.x, e.clientY - last.y];
    const dt = Math.max(1, e.timeStamp - last.t);
    speed = { x: speed.x * 0.6 + (dx / dt) * 0.4, y: speed.y * 0.6 + (dy / dt) * 0.4 };
    last = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    panBy(dx, dy);
    draw();
  });
  const up = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    pinch = null;
    if (pointers.size > 0) {
      last = { ...[...pointers.values()][0], t: e.timeStamp };
      speed = { x: 0, y: 0 };
      return;
    }
    wrap.classList.remove('is-dragging');
    // Glide on after a flick, but not when the pointer had come to rest before letting go.
    const rested = !last || e.timeStamp - last.t > 60;
    last = null;
    if (e.type !== 'pointerup' || rested || calm.matches || Math.hypot(speed.x, speed.y) < 0.15) return;
    const v = { ...speed };
    let before = 0;
    animate((ms) => {
      const fade = Math.exp(-ms / 180);
      panBy(v.x * fade * (ms - before), v.y * fade * (ms - before));
      before = ms;
      draw();
      return fade > 0.03;
    });
  };
  wrap.addEventListener('pointerup', up);
  wrap.addEventListener('pointercancel', up);
  wrap.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      stop();
      zoomTo(vw * Math.exp(e.deltaY * 0.004), { x: e.clientX, y: e.clientY });
    },
    { passive: false }
  );
  const ro = new ResizeObserver(() => (wrap.isConnected ? draw() : ro.disconnect()));
  ro.observe(wrap);
  draw();
}
