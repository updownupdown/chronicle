#!/usr/bin/env node
/**
 * Simplified Gouache Card Art Pipeline
 * ------------------------------------
 * Reads all curated items from src/data/*.ts, fetches their Wikipedia REST API
 * thumbnail, applies a deterministic simplified-gouache filter (median smoothing +
 * warm pigment boost + flat-color posterization + crisp edges), and writes compact
 * ~6–11 KB WebP cards into public/art/<id>.webp plus src/data/art-manifest.json.
 *
 * Usage: node scripts/build-art.mjs [--force]
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(ROOT, 'src', 'data');
const OUT_DIR = path.join(ROOT, 'public', 'art');
const MANIFEST_PATH = path.join(DATA_DIR, 'art-manifest.json');
const FORCE = process.argv.includes('--force');

const USER_AGENT = 'ParallelHistoryAtlas/1.0 (https://github.com/updownupdown/timeline; educational-app)';
const CONCURRENCY = 2;
const TARGET_W = 320;
const TARGET_H = 216;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWithRetry(url, attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (res.status !== 429) return res;
    await sleep(1200 * (i + 1));
  }
  return fetch(url, { headers: { 'User-Agent': USER_AGENT } });
}

async function extractItemsFromSource() {
  const files = ['inventions.ts', 'events.ts', 'people.ts', 'places.ts', 'eras.ts'];
  const items = [];
  for (const file of files) {
    const text = await fs.readFile(path.join(DATA_DIR, file), 'utf8');
    // Match each object block's id and wikiSlug
    const re = /id:\s*'([^']+)'[\s\S]*?wikiSlug:\s*'([^']+)'/g;
    let m;
    while ((m = re.exec(text)) !== null) {
      items.push({ id: m[1], wikiSlug: m[2] });
    }
  }
  return items;
}

/**
 * Apply simplified gouache posterization on a resized RGB buffer:
 * - Warm paper undertone & slight pigment saturation lift
 * - Smooth fine photographic texture with median(5)
 * - Soft flat-color quantization (7 steps per channel) for a clean gouache look & tiny WebP size
 */
async function renderSimplifiedGouache(inputBuffer, outFile) {
  const { data, info } = await sharp(inputBuffer)
    .rotate()
    .resize(TARGET_W, TARGET_H, { fit: 'cover', position: 'attention' })
    .median(5)
    .modulate({ saturation: 1.18, brightness: 1.03 })
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Simplified gouache pigment quantization + warm linen bias
  const step = 36; // ~7 flat pigment steps per channel (compact & painterly)
  for (let i = 0; i < data.length; i += info.channels) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    // Blend 78% posterized + 22% smooth original so faces & details remain readable
    const qr = Math.min(255, Math.round(r / step) * step + 7);
    const qg = Math.min(255, Math.round(g / step) * step + 3);
    const qb = Math.max(0, Math.round(b / step) * step - 4);
    data[i] = Math.round(qr * 0.78 + r * 0.22);
    data[i + 1] = Math.round(qg * 0.78 + g * 0.22);
    data[i + 2] = Math.round(qb * 0.78 + b * 0.22);
  }

  await sharp(data, {
    raw: { width: info.width, height: info.height, channels: info.channels },
  })
    .sharpen({ sigma: 0.7, m1: 0.5, m2: 1.2 })
    .webp({ quality: 74, effort: 5 })
    .toFile(outFile);
}

async function processItem(item, manifest) {
  const outFile = path.join(OUT_DIR, `${item.id}.webp`);
  if (!FORCE && manifest[item.id]) {
    try {
      await fs.access(outFile);
      return { status: 'cached', id: item.id };
    } catch {
      // fall through and rebuild
    }
  }

  try {
    await sleep(250);
    const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${item.wikiSlug}`;
    const res = await fetchWithRetry(summaryUrl);
    if (!res.ok) return { status: 'no-summary', id: item.id, code: res.status };

    const json = await res.json();
    const thumbUrl = json?.thumbnail?.source || json?.originalimage?.source;
    if (!thumbUrl) return { status: 'no-image', id: item.id };

    await sleep(200);
    const imgRes = await fetchWithRetry(thumbUrl);
    if (!imgRes.ok) return { status: 'img-fail', id: item.id, code: imgRes.status };

    const buf = Buffer.from(await imgRes.arrayBuffer());
    await renderSimplifiedGouache(buf, outFile);

    manifest[item.id] = {
      file: `art/${item.id}.webp`,
      originalUrl: json?.originalimage?.source || thumbUrl,
      width: TARGET_W,
      height: TARGET_H,
    };
    return { status: 'ok', id: item.id };
  } catch (err) {
    return { status: 'error', id: item.id, message: err.message };
  }
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  let manifest = {};
  try {
    manifest = JSON.parse(await fs.readFile(MANIFEST_PATH, 'utf8'));
  } catch {
    manifest = {};
  }

  const items = await extractItemsFromSource();
  console.log(`Found ${items.length} catalog items. Building simplified gouache cards...`);

  let ok = 0;
  let cached = 0;
  let missed = 0;
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const idx = cursor++;
      const res = await processItem(items[idx], manifest);
      if (res.status === 'ok') ok++;
      else if (res.status === 'cached') cached++;
      else {
        missed++;
        console.log(`  [skip] ${res.id}: ${res.status} ${res.code || res.message || ''}`);
      }
      if ((ok + cached + missed) % 25 === 0) {
        console.log(`  Progress: ${ok + cached + missed}/${items.length} (ok=${ok}, cached=${cached}, skip=${missed})`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  // Sort manifest keys for clean diffs
  const sortedManifest = Object.fromEntries(
    Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b))
  );
  await fs.writeFile(MANIFEST_PATH, JSON.stringify(sortedManifest, null, 2) + '\n');

  // Compute total art folder size
  const files = await fs.readdir(OUT_DIR);
  let totalBytes = 0;
  for (const f of files) {
    const st = await fs.stat(path.join(OUT_DIR, f));
    totalBytes += st.size;
  }

  console.log(
    `\nDone! Built=${ok}, Cached=${cached}, Fallback-SVG=${missed}. ` +
    `Total art footprint: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB across ${files.length} WebP files ` +
    `(avg ${files.length ? (totalBytes / files.length / 1024).toFixed(1) : 0} KB/card).`
  );
}

main();
