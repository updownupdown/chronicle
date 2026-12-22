#!/usr/bin/env node
/**
 * Runs after `vite build`: writes a small copy of every picture the app shows into dist/art-s,
 * for lists and thumbnails, and dist/art-s/pack.json, the list Settings uses to download
 * them all for offline play.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
/** Enough for a 70 px thumbnail on a sharp phone screen, and passable full size when offline. */
const SHORT_SIDE = 200;

const manifest = JSON.parse(await fs.readFile(path.join(ROOT, 'src', 'data', 'art-manifest.json'), 'utf8'));
const version = Object.fromEntries(Object.values(manifest).map((e) => [e.pf ?? e.file, e.v]));
// A person with a whole-face portrait is always shown by it; everything else by its card picture.
const files = [...new Set(Object.values(manifest).map((e) => e.pf ?? e.file))].sort();

let bytes = 0;
const queue = [...files];
async function worker() {
  for (let f = queue.pop(); f; f = queue.pop()) {
    const out = path.join(DIST, f.replace(/^art\//, 'art-s/'));
    await fs.mkdir(path.dirname(out), { recursive: true });
    const buf = await sharp(path.join(ROOT, 'public', f)).resize(SHORT_SIDE, SHORT_SIDE, { fit: 'outside', withoutEnlargement: true }).webp({ quality: 68, effort: 4 }).toBuffer();
    bytes += buf.length;
    await fs.writeFile(out, buf);
  }
}
await Promise.all(Array.from({ length: Math.max(2, os.cpus().length) }, worker));
// Offline cards still name who made each picture.
const credits = (await fs.readdir(path.join(DIST, 'credits'))).map((f) => `credits/${f}`);
let creditBytes = 0;
for (const f of credits) creditBytes += (await fs.stat(path.join(DIST, f))).size;
await fs.writeFile(path.join(DIST, 'art-s', 'pack.json'), JSON.stringify({ bytes: bytes + creditBytes, files: [...credits, ...files.map((f) => f.replace(/^art\//, 'art-s/') + (version[f] ? `?v=${version[f]}` : ''))] }));
console.log(`thumbs: ${files.length} pictures, ${(bytes / 1e6).toFixed(1)} MB`);
