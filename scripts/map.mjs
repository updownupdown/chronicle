/**
 * Builds what the maps draw on top of the outlines in public/world.json:
 *
 *   public/map-terrain.webp   soft land colours (woods, dry land, ice) with light hill shading
 *   names in world.json       country and sea names, with where to write them and from which zoom
 *
 * Usage: node scripts/map.mjs <folder>, where the folder holds
 *   ne_50m_admin_0_countries.geojson, ne_50m_geography_marine_polys.geojson,
 *   ne_50m_glaciated_areas.geojson    Natural Earth, public domain (github.com/nvkelso/natural-earth-vector)
 *   earth-blue-marble.jpg, earth-topology.png    NASA Visible Earth, public domain
 *     (copies are in the npm package three-globe, under example/img)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const dir = process.argv[2];
if (!dir) throw new Error('Usage: node scripts/map.mjs <folder with the source files>');
const worldFile = new URL('../public/world.json', import.meta.url);
const world = JSON.parse(readFileSync(worldFile, 'utf8'));
const features = (name) => JSON.parse(readFileSync(join(dir, `${name}.geojson`), 'utf8')).features;
const polygons = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

// ------------------------------------------------------------------ names

const SHORT = {
  'S. Sudan': 'South Sudan',
  'W. Sahara': 'Western Sahara',
  'Eq. Guinea': 'Equatorial Guinea',
  'Dominican Rep.': 'Dominican Republic',
  'N. Cyprus': 'Northern Cyprus',
  'Dem. Rep. Congo': 'DR Congo',
  'Central African Rep.': 'Central African Republic',
  'Bosnia and Herz.': 'Bosnia and Herzegovina',
  'Antigua and Barb.': 'Antigua and Barbuda',
  'St. Vin. and Gren.': 'Saint Vincent and the Grenadines',
  'St. Kitts and Nevis': 'Saint Kitts and Nevis',
  'United States of America': 'United States',
  'Fr. Polynesia': 'French Polynesia',
  'Faeroe Is.': 'Faroe Islands',
  eSwatini: 'Eswatini',
  Vatican: 'Vatican City',
};
const round = (n) => Math.round(n * 100) / 100;
const countries = features('ne_50m_admin_0_countries')
  .map(({ properties: p }) => [SHORT[p.NAME] ?? p.NAME.replace(/ Is\.$/, ' Islands'), round(p.LABEL_X), round(p.LABEL_Y), p.MIN_LABEL])
  // Whatever is still abbreviated is a speck of land nobody will miss.
  // Two states that hardly any other country recognises are left to their borders.
  .filter(([name]) => !/\./.test(name) && name !== 'Somaliland' && name !== 'Northern Cyprus')
  .sort((a, b) => a[3] - b[3]);

const SEAS = { 'SOUTHERN OCEAN': 'Southern Ocean', 'INDIAN OCEAN': 'Indian Ocean', 'Golfo de California': 'Gulf of California', 'Bahía de Campeche': 'Bay of Campeche' };

/** The point of a shape that is furthest from its edges, where a name has the most room. */
function middle(geometry) {
  const rings = polygons(geometry).flat();
  const xs = rings.flat().map((q) => q[0]);
  const ys = rings.flat().map((q) => q[1]);
  const [x0, x1, y0, y1] = [xs, ys].flatMap((v) => [v.reduce((a, b) => Math.min(a, b)), v.reduce((a, b) => Math.max(a, b))]);
  const room = (x, y) => {
    let inside = false;
    let near = Infinity;
    for (const r of rings) {
      for (let i = 1; i < r.length; i++) {
        const [ax, ay] = r[i - 1];
        const [bx, by] = r[i];
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
        near = Math.min(near, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
      }
    }
    return inside ? near : -1;
  };
  let best = [0, 0, -1];
  const N = 36;
  for (let i = 1; i < N; i++) {
    for (let j = 1; j < N; j++) {
      const x = x0 + ((x1 - x0) * i) / N;
      const y = y0 + ((y1 - y0) * j) / N;
      const r = room(x, y);
      if (r > best[2]) best = [x, y, r];
    }
  }
  return best;
}
const seas = features('ne_50m_geography_marine_polys')
  .filter(({ properties: p }) => p.name && p.min_label <= 5 && p.name !== 'The North Western Passages')
  .map(({ properties: p, geometry }) => {
    const [x, y, room] = middle(geometry);
    return room > 0 ? [SEAS[p.name] ?? p.name, round(x), round(y), p.min_label] : null;
  })
  .filter(Boolean)
  .sort((a, b) => a[3] - b[3]);

writeFileSync(worldFile, JSON.stringify({ ...world, countries, seas }));

// ------------------------------------------------------------------ land colours

const W = 2048;
const H = 1024;
/** Rings as an SVG path in picture pixels. */
const toPath = (rings) => rings.map((r) => `M${r.map(([x, y]) => `${(((x + 180) * W) / 360).toFixed(1)} ${(((90 - y) * H) / 180).toFixed(1)}`).join('L')}Z`).join('');
const paint = (d) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%"/><path d="${d}" fill="#fff" fill-rule="evenodd"/></svg>`))
    .extractChannel(0)
    .raw()
    .toBuffer();

const landRings = world.land.map((r) => {
  let x = 0;
  let y = 0;
  const out = [];
  for (let i = 0; i < r.length; i += 2) out.push([(x += r[i]) / world.scale, (y += r[i + 1]) / world.scale]);
  return out;
});
const land = await paint(toPath(landRings));
const ice = await paint(toPath(features('ne_50m_glaciated_areas').flatMap((f) => polygons(f.geometry).flat())));
const photo = await sharp(join(dir, 'earth-blue-marble.jpg')).resize(W, H).removeAlpha().raw().toBuffer();
const height = await sharp(join(dir, 'earth-topology.png')).resize(W, H).extractChannel(0).blur(0.8).raw().toBuffer();

const step = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const WOODS = [190, 224, 190];
const GRASS = [221, 236, 208];
const SAND = [246, 238, 220];
const TUNDRA = [234, 236, 225];
const ICE = [250, 252, 253];

// Colour times weight, and the weight on its own, so that blurring spreads land colours over the
// coast without pulling any sea into them.
const sums = Buffer.alloc(W * H * 3);
const weight = Buffer.alloc(W * H);
for (let y = 0; y < H; y++) {
  const lat = Math.abs(90 - (y * 180) / H);
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (land[i] < 200) continue;
    const [r, g, b] = [photo[i * 3], photo[i * 3 + 1], photo[i * 3 + 2]];
    // Sea and lakes in the photo.
    if (b > r + 12 && !ice[i]) continue;
    const light = 0.3 * r + 0.59 * g + 0.11 * b;
    const dry = step(38, 165, light + Math.max(0, r - g - 8));
    let c = dry < 0.5 ? mix(WOODS, GRASS, dry * 2) : mix(GRASS, SAND, dry * 2 - 1);
    // The photo is from January: snow without a glacier under it is northern forest or tundra.
    const snow = lat > 40 ? step(12, 40, b - r + 45) * step(110, 170, light) : 0;
    c = mix(c, mix(mix(WOODS, GRASS, 0.55), TUNDRA, step(60, 70, lat)), snow);
    if (lat > 62) c = mix(c, TUNDRA, 0.7 * step(62, 72, lat));
    if (ice[i] > 127 || y > H * 0.85) c = ICE;
    for (let k = 0; k < 3; k++) sums[i * 3 + k] = c[k];
    weight[i] = 255;
  }
}
const blurOf = (buf, channels, sigma) => sharp(buf, { raw: { width: W, height: H, channels } }).blur(sigma).raw().toBuffer();
const fine = [await blurOf(sums, 3, 2.2), await blurOf(weight, 1, 2.2)];
const wide = [await blurOf(sums, 3, 7), await blurOf(weight, 1, 7)];
// How far past the coast the picture reaches; the sea is drawn over that, and beyond it is clear.
const reach = await blurOf(land, 1, 5);
const span = fine[1].length / (W * H);

const out = Buffer.alloc(W * H * 4);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const [s, w] = fine[1][i * span] > 40 ? fine : wide;
    const n = w[i * span];
    const at = (dx, dy) => height[Math.max(0, Math.min(H - 1, y + dy)) * W + ((x + dx + W) % W)];
    // Light from the north-west, as on printed maps.
    const slope = at(1, 0) - at(-1, 0) + at(0, 1) - at(0, -1);
    const shade = 1 - Math.max(-0.035, Math.min(0.13, -slope * 0.0045));
    for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.max(0, Math.min(255, n > 3 ? ((s[i * 3 + k] * 255) / n) * shade : GRASS[k]));
    out[i * 4 + 3] = land[i] || reach[i * (reach.length / (W * H))] > 2 ? 255 : 0;
  }
}
const file = new URL('../public/map-terrain.webp', import.meta.url);
const info = await sharp(out, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 72, alphaQuality: 60, effort: 6 }).toFile(file.pathname);
console.log(`${countries.length} countries, ${seas.length} seas, terrain ${Math.round(info.size / 1024)} KB`);
