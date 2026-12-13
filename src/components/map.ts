import { escapeHtml } from '../lib/dom';
import { icon } from './icons';

/**
 * Offline vector map (Natural Earth 1:50m, bundled as public/world.json).
 * Equirectangular, with the horizontal scale corrected for the pin's latitude
 * so shapes look right near the place being shown. Drag to pan, pinch, wheel
 * or the buttons to zoom.
 */

export interface WorldData {
  scale: number;
  land: number[][];
  borders: number[][];
  rivers: number[][];
  lakes: number[][];
  cities: Array<[string, number, number, number]>;
}

let worldPromise: Promise<WorldData | null> | null = null;
let paths: { land: string; borders: string; rivers: string; lakes: string } | null = null;

export function loadWorld(): Promise<WorldData | null> {
  if (!worldPromise) {
    const base = import.meta.env.BASE_URL || './';
    worldPromise = fetch(`${base.endsWith('/') ? base : base + '/'}world.json`)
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
    paths = {
      land: ringsToPath(w.land, true),
      borders: ringsToPath(w.borders, false),
      rivers: ringsToPath(w.rivers, false),
      lakes: ringsToPath(w.lakes, true),
    };
  }
  return paths;
}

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
    <button type="button" data-z="in" aria-label="Zoom in">${icon('plus', 17)}</button><i aria-hidden="true"></i>
    <button type="button" data-z="out" aria-label="Zoom out">${icon('minus', 17)}</button>`;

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

function mount(wrap: HTMLElement, controls: HTMLElement, world: WorldData, opts: MapOptions) {
  const S = world.scale;
  const p = buildPaths(world);
  const k = Math.max(0.35, Math.cos((opts.lat * Math.PI) / 180));
  const px = opts.lon * S * k;
  const py = -opts.lat * S;
  // View in projected units (x already multiplied by k)
  let vw = (opts.spanDeg ?? 38) * S * k;
  let cx = px;
  let cy = py;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.innerHTML = `
    <g transform="scale(${k} 1)">
      <path class="map-land" d="${p.land}"/>
      <path class="map-lake" d="${p.lakes}"/>
      <path class="map-river" d="${p.rivers}"/>
      <path class="map-border" d="${p.borders}"/>
    </g>
    <g class="map-labels"></g>`;
  wrap.innerHTML = '';
  wrap.append(svg, controls);
  const labels = svg.querySelector('.map-labels') as SVGGElement;

  const size = () => {
    const r = wrap.getBoundingClientRect();
    return { w: Math.max(1, r.width), h: Math.max(1, r.height) };
  };

  const minW = 2 * S * k;
  const maxW = 360 * S * k;

  const draw = () => {
    const { w, h } = size();
    const vh = (vw * h) / w;
    svg.setAttribute('viewBox', `${cx - vw / 2} ${cy - vh / 2} ${vw} ${vh}`);
    const u = vw / w; // projected units per screen pixel
    const parts: string[] = [];
    // Reference cities: a few of the biggest that are in view and not crowding the pin.
    const shown: Array<[number, number]> = [[px, py]];
    const maxRank = vw / (S * k) > 120 ? 1 : vw / (S * k) > 50 ? 2 : vw / (S * k) > 20 ? 4 : 6;
    let count = 0;
    for (const [name, lon, lat, rank] of world.cities) {
      if (rank > maxRank) continue;
      const x = lon * S * k;
      const y = -lat * S;
      if (Math.abs(x - cx) > vw / 2 - 20 * u || Math.abs(y - cy) > vh / 2 - 14 * u) continue;
      const tooClose = shown.some(([sx, sy]) => Math.abs(sx - x) < 120 * u && Math.abs(sy - y) < 34 * u);
      if (tooClose) continue;
      shown.push([x, y]);
      parts.push(
        `<circle class="map-city" cx="${x}" cy="${y}" r="${3 * u}"/><text class="map-city-label" x="${x + 7 * u}" y="${y + 5 * u}" style="font-size:${16 * u}px;stroke-width:${4 * u}px">${escapeHtml(name)}</text>`
      );
      if (++count >= 7) break;
    }
    // The pin: an accent drop with a white edge, and the place name.
    const r = 9 * u;
    parts.push(
      `<circle cx="${px}" cy="${py}" r="${r * 2.4}" fill="rgba(217,72,43,0.16)"/>`,
      `<path d="M${px} ${py} l${-r} ${-r * 1.5} a${r} ${r} 0 1 1 ${2 * r} 0 z" fill="#3E5C76" stroke="#ffffff" stroke-width="${2 * u}"/>`,
      `<circle cx="${px}" cy="${py - r * 1.75}" r="${r * 0.38}" fill="#ffffff"/>`
    );
    const labelW = opts.label.length * 9.5 * u;
    const fitsRight = px + 14 * u + labelW < cx + vw / 2 - 6 * u;
    const fitsLeft = px - 14 * u - labelW > cx - vw / 2 + 6 * u;
    const [lx, ly, anchor] = fitsRight
      ? [px + 14 * u, py - 8 * u, 'start']
      : fitsLeft
        ? [px - 14 * u, py - 8 * u, 'end']
        : [Math.max(cx - vw / 2 + labelW / 2 + 6 * u, Math.min(cx + vw / 2 - labelW / 2 - 6 * u, px)), py - r * 3.4, 'middle'];
    parts.push(
      `<text class="map-pin-label" x="${lx}" y="${ly}" text-anchor="${anchor}" style="font-size:${17 * u}px;stroke-width:${5 * u}px">${escapeHtml(opts.label)}</text>`
    );
    labels.innerHTML = parts.join('');
  };

  const zoom = (f: number) => {
    vw = Math.max(minW, Math.min(maxW, vw * f));
    draw();
  };
  controls.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-z]') as HTMLElement | null;
    if (!b) return;
    zoom(b.dataset.z === 'in' ? 0.6 : 1.6);
  });

  const pointers = new Map<number, { x: number; y: number }>();
  let last: { x: number; y: number } | null = null;
  let pinch0 = 0;
  let vw0 = vw;
  wrap.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('.map-controls')) return;
    wrap.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch0 = Math.hypot(a.x - b.x, a.y - b.y);
      vw0 = vw;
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
    const u = vw / size().w;
    cx -= (e.clientX - last.x) * u;
    cy -= (e.clientY - last.y) * u;
    last = { x: e.clientX, y: e.clientY };
    draw();
  });
  const up = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) last = null;
    else last = [...pointers.values()][0];
  };
  wrap.addEventListener('pointerup', up);
  wrap.addEventListener('pointercancel', up);
  wrap.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoom(Math.exp(e.deltaY * 0.004));
    },
    { passive: false }
  );
  const ro = new ResizeObserver(() => (wrap.isConnected ? draw() : ro.disconnect()));
  ro.observe(wrap);
  draw();
}
