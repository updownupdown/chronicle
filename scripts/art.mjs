#!/usr/bin/env node
/**
 * Card pictures from Wikimedia Commons.
 *
 *   node scripts/art.mjs candidates [--only=id1,id2]
 *     Collects up to 8 candidate pictures per card (the current one first, then the
 *     article's own pictures and any hints) and draws numbered contact sheets in
 *     art-review/ so a person can choose. Writes art-review/candidates.json.
 *
 *   node scripts/art.mjs build [--only=id1,id2]
 *     Builds public/art/<id>.webp for every card in scripts/art-picks.json, records the
 *     author and licence in src/data/art-manifest.json, and draws art-review/final-*.jpg
 *     so the crops can be checked.
 *
 * Only files hosted on Wikimedia Commons are used, so every picture is freely licensed.
 * Runs in GitHub Actions (.github/workflows/art.yml), where Wikimedia is reachable.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { readExtra } from './extra-cards.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA = path.join(ROOT, 'src', 'data');
const OUT = path.join(ROOT, 'public', 'art');
const REVIEW = path.join(ROOT, 'art-review');
const MANIFEST = path.join(DATA, 'art-manifest.json');
const ART_META = path.join(ROOT, 'public', 'art-meta.json');
const HINTS = path.join(ROOT, 'scripts', 'art-hints.json');
const PICKS = path.join(ROOT, 'scripts', 'art-picks.json');
const AUTO = path.join(ROOT, 'scripts', 'art-picks-auto.json');
const MISSING = process.argv.includes('--missing');

const UA = 'ChronicleHistoryGame/4.0 (https://github.com/updownupdown/chronicle; educational art build)';
const W = 720;
const H = 480;
const MODE = process.argv[2];
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) ?? '').slice(7).split(',').filter(Boolean);

const REJECT = /\.svg$|\.gif$|\.tiff?$|\.ogg$|\.ogv$|\.webm$|\.mp3$|\.wav$|map|flag|coat.of.arms|arms.of|emblem|seal.of|logo|diagram|chart|graph|banner|locator|blank|projection|orthographic|wikipe|icon|symbol|stub|crest|signature|autograph|wordmark|blason|escudo|disambig|commons-|question_book|edit-clear|ambox|padlock|speaker/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, as = 'json') {
  for (let i = 0; i < 5; i++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA } });
    if (res.ok) return as === 'json' ? res.json() : Buffer.from(await res.arrayBuffer());
    if (res.status === 404) return null;
    await sleep(1500 * (i + 1));
  }
  console.warn('failed', url);
  return null;
}

/** Cards from the data files: id, title, year, category, wikiSlug. */
async function readCards() {
  const cards = [];
  for (const f of ['inventions', 'events', 'people', 'places', 'eras', 'more', 'world']) {
    const text = await fs.readFile(path.join(DATA, `${f}.ts`), 'utf8');
    for (const block of text.split(/\n  \{\n/).slice(1)) {
      const field = (k) => block.match(new RegExp(`\\b${k}:\\s*'((?:[^'\\\\]|\\\\.)*)'`))?.[1]?.replace(/\\'/g, "'");
      const id = field('id');
      if (!id) continue;
      cards.push({
        id,
        title: field('title'),
        category: field('category'),
        slug: decodeURIComponent(field('wikiSlug') ?? ''),
        year: Number(block.match(/\byear:\s*(-?\d+)/)?.[1]),
      });
    }
  }
  for (const c of await readExtra()) cards.push({ id: c.id, title: c.title, category: c.category, slug: c.slug, year: c.year });
  return cards.filter((c) => ONLY.length === 0 || ONLY.includes(c.id));
}

const fileFromUrl = (url) => {
  if (!url) return null;
  const m = url.match(/\/commons\/thumb\/[0-9a-f]\/[0-9a-f]{2}\/([^/]+)\//) || url.match(/\/commons\/[0-9a-f]\/[0-9a-f]{2}\/([^/?]+)/);
  return m ? `File:${decodeURIComponent(m[1])}` : null;
};

/** Commons image info for many File: titles at once. Missing files are left out. */
async function imageInfo(titles, width) {
  const out = new Map();
  const unique = [...new Set(titles)];
  for (let i = 0; i < unique.length; i += 40) {
    const batch = unique.slice(i, i + 40);
    const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=${width}&iiextmetadatafilter=Artist|LicenseShortName|Credit&titles=${encodeURIComponent(batch.join('|'))}`;
    const json = await get(url);
    const pages = json?.query?.pages ?? [];
    const back = new Map();
    for (const n of json?.query?.normalized ?? []) back.set(n.to, n.from);
    for (const r of json?.query?.redirects ?? []) back.set(r.to, back.get(r.from) ?? r.from);
    for (const p of pages) {
      const ii = p.imageinfo?.[0];
      if (p.missing || !ii || !/^image\/(jpeg|png|webp)$/.test(ii.mime)) continue;
      const strip = (s) => (s ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      const info = {
        file: p.title,
        width: ii.width,
        height: ii.height,
        thumb: ii.thumburl,
        page: ii.descriptionurl,
        artist: strip(ii.extmetadata?.Artist?.value).slice(0, 80),
        license: strip(ii.extmetadata?.LicenseShortName?.value),
      };
      out.set(p.title, info);
      if (back.has(p.title)) out.set(back.get(p.title), info);
    }
    await sleep(300);
  }
  return out;
}

async function mediaList(slug) {
  if (!slug) return [];
  const json = await get(`https://en.wikipedia.org/api/rest_v1/page/media-list/${encodeURIComponent(slug.replace(/ /g, '_'))}`);
  return (json?.items ?? [])
    .filter((m) => m.type === 'image' && m.title && !REJECT.test(m.title))
    .map((m) => m.title.replace(/^File:/, 'File:'));
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function wrap(text, n) {
  const words = String(text).split(/\s+/);
  const lines = [''];
  for (const w of words) {
    if ((lines[lines.length - 1] + ' ' + w).trim().length > n) lines.push(w);
    else lines[lines.length - 1] = (lines[lines.length - 1] + ' ' + w).trim();
  }
  return lines.slice(0, 4);
}

/** Rows of [label, ...pictures] drawn into numbered contact sheets. */
async function drawSheets(rows, prefix, tileW, tileH, perSheet) {
  const LABEL = 300;
  const GAP = 8;
  const cols = Math.max(...rows.map((r) => r.tiles.length), 1);
  const sheetW = LABEL + cols * (tileW + GAP) + GAP;
  const rowH = tileH + 34;
  for (let s = 0; s * perSheet < rows.length; s++) {
    const chunk = rows.slice(s * perSheet, (s + 1) * perSheet);
    const layers = [];
    for (const [r, row] of chunk.entries()) {
      const y = r * rowH + GAP;
      const lines = wrap(row.label, 26);
      layers.push({
        input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${LABEL}" height="${rowH}"><text x="10" y="26" font-family="DejaVu Sans" font-size="17" font-weight="bold" fill="#f4eee3">${esc(row.id)}</text>${lines
          .map((l, i) => `<text x="10" y="${54 + i * 22}" font-family="DejaVu Sans" font-size="17" fill="#c2b5a1">${esc(l)}</text>`)
          .join('')}</svg>`),
        left: 0,
        top: y,
      });
      for (const [c, tile] of row.tiles.entries()) {
        const x = LABEL + c * (tileW + GAP);
        if (tile.buffer) {
          const img = await sharp(tile.buffer).resize(tileW, tileH, { fit: tile.fit ?? 'contain', background: '#0e0b09' }).toBuffer().catch(() => null);
          if (img) layers.push({ input: img, left: x, top: y });
        }
        layers.push({
          input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tileW}" height="34"><text x="4" y="22" font-family="DejaVu Sans" font-size="16" font-weight="bold" fill="#d9a756">${esc(tile.caption)}</text></svg>`),
          left: x,
          top: y + tileH,
        });
      }
    }
    const file = path.join(REVIEW, `${prefix}-${String(s + 1).padStart(2, '0')}.jpg`);
    await sharp({ create: { width: sheetW, height: chunk.length * rowH + GAP, channels: 3, background: '#181410' } })
      .composite(layers)
      .jpeg({ quality: 78 })
      .toFile(file);
    console.log('sheet', file);
  }
}

async function candidates() {
  const cards = await readCards();
  const artMeta = JSON.parse(await fs.readFile(ART_META, 'utf8').catch(() => '{}'));
  const hints = JSON.parse(await fs.readFile(HINTS, 'utf8').catch(() => '{}'));
  await fs.mkdir(REVIEW, { recursive: true });

  const lists = new Map();
  for (const card of cards) {
    const current = fileFromUrl(artMeta[card.id]?.originalUrl);
    const extra = [];
    for (const h of hints[card.id] ?? []) {
      if (h.startsWith('File:')) extra.push(h);
      else extra.push(...(await mediaList(h)).slice(0, 3));
    }
    const own = await mediaList(card.slug);
    const list = [...new Set([current, ...extra, ...own].filter(Boolean))].slice(0, 8);
    lists.set(card.id, { current, list });
    await sleep(120);
  }
  const info = await imageInfo([...lists.values()].flatMap((l) => l.list), 250);

  const result = {};
  const rows = [];
  for (const card of cards) {
    const { current, list } = lists.get(card.id);
    const found = list.map((f) => info.get(f)).filter(Boolean);
    result[card.id] = found.map((f, i) => ({ n: i, current: f.file === current, ...f }));
    const tiles = [];
    for (const [i, f] of found.entries()) {
      tiles.push({ buffer: await get(f.thumb, 'buffer'), caption: `${i}${f.file === current ? ' (now)' : ''}` });
      await sleep(60);
    }
    rows.push({ id: card.id, label: `${card.title} (${card.year})`, tiles });
  }
  await fs.writeFile(path.join(REVIEW, 'candidates.json'), JSON.stringify(result, null, 1));
  await drawSheets(rows, 'cand', 250, 180, 9);
}

async function build() {
  const cards = await readCards();
  const auto = JSON.parse(await fs.readFile(AUTO, 'utf8').catch(() => '{}'));
  const picks = { ...auto, ...JSON.parse(await fs.readFile(PICKS, 'utf8')) };
  const manifest = JSON.parse(await fs.readFile(MANIFEST, 'utf8'));
  const artMeta = JSON.parse(await fs.readFile(ART_META, 'utf8').catch(() => '{}'));
  await fs.mkdir(REVIEW, { recursive: true });
  await fs.mkdir(OUT, { recursive: true });

  // --missing builds only cards that have a pick but no picture yet.
  const chosen = cards.filter((c) => picks[c.id] && (!MISSING || !manifest[c.id]));
  console.log('building', chosen.length);
  const spec = (id) => (typeof picks[id] === 'string' ? { file: picks[id] } : picks[id]);
  const info = await imageInfo(chosen.map((c) => spec(c.id).file), 1280);

  const rows = [];
  for (const card of chosen) {
    const s = spec(card.id);
    const f = info.get(s.file);
    if (!f) {
      console.warn('not on Commons:', card.id, s.file);
      continue;
    }
    const src = await get(f.thumb, 'buffer');
    if (!src) continue;
    const portrait = f.height > f.width * 1.05;
    const position = s.pos ?? (portrait ? 'focus' : card.category === 'Person' ? 'north' : 'attention');
    const pipeline = sharp(src).rotate();
    if (position === 'focus' && !s.trim && s.fit !== 'contain') {
      // Tall pictures (portraits, statues): keep a 3:2 band centred a third of the way down,
      // where a face usually sits, instead of the very top or the middle.
      const meta = await sharp(src).metadata();
      const boxH = Math.min(meta.height, Math.round((meta.width * H) / W));
      const centre = meta.height * (s.focus ?? 0.33);
      const top = Math.max(0, Math.min(meta.height - boxH, Math.round(centre - boxH / 2)));
      pipeline.extract({ left: 0, top, width: meta.width, height: boxH });
    }
    if (s.trim) {
      const meta = await sharp(src).metadata();
      const [l, t, r, b] = s.trim; // fractions of the image to keep: left, top, right, bottom
      pipeline.extract({
        left: Math.round(meta.width * l),
        top: Math.round(meta.height * t),
        width: Math.round(meta.width * (r - l)),
        height: Math.round(meta.height * (b - t)),
      });
    }
    // fit 'contain' keeps a tall object whole on its own background colour (sampled from the top-left corner).
    let background = { r: 255, g: 255, b: 255 };
    if (s.fit === 'contain') {
      const { data } = await sharp(src).extract({ left: 2, top: 2, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
      background = { r: data[0], g: data[1], b: data[2] };
    }
    const out = await pipeline
      .resize(W, H, s.fit === 'contain'
        ? { fit: 'contain', background }
        : { fit: 'cover', position: position === 'attention' ? sharp.strategy.attention : position === 'focus' ? 'centre' : position })
      .modulate({ saturation: 0.96 })
      .webp({ quality: 74, effort: 5 })
      .toBuffer();
    await fs.writeFile(path.join(OUT, `${card.id}.webp`), out);
    const prev = manifest[card.id] ?? {};
    manifest[card.id] = {
      file: `art/${card.id}.webp`,
      v: 4,
      ...(typeof prev.fy === 'number' ? { fy: prev.fy } : {}),
      ...(prev.pf ? { pf: prev.pf } : {}),
    };
    artMeta[card.id] = {
      originalUrl: f.thumb,
      sourcePage: f.page,
      credit: [f.artist, f.license].filter(Boolean).join(' · ').slice(0, 140),
    };
    rows.push({ id: card.id, label: `${card.title} — ${f.license}`, tiles: [{ buffer: out, caption: s.file.slice(5, 40), fit: 'cover' }] });
    console.log('built', card.id, f.license);
    await sleep(120);
  }
  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
  const sortedMeta = Object.fromEntries(Object.entries(artMeta).sort(([a], [b]) => a.localeCompare(b)));
  await fs.writeFile(MANIFEST, JSON.stringify(sorted) + '\n');
  await fs.writeFile(ART_META, JSON.stringify(sortedMeta) + '\n');
  // Four pictures per row keeps the review sheets readable.
  const grid = [];
  for (let i = 0; i < rows.length; i += 4) {
    const group = rows.slice(i, i + 4);
    grid.push({ id: group.map((r) => r.id).join('  '), label: '', tiles: group.map((r) => ({ ...r.tiles[0], caption: r.id })) });
  }
  await drawSheets(grid.slice(0, 120), 'final', 360, 240, 6);
}

/**
 * Whole-face portraits for people. Card pictures are 3:2 bands, which cut the top of
 * the head off tall portraits. For every person whose source picture is tall or square,
 * this keeps a 4:5 crop that holds nearly the whole picture, so the app can show the
 * face whole in any frame. Writes public/art/<id>-p.webp and `pf` in the manifest.
 */
async function portraits() {
  const PW = 480;
  const PH = 600;
  const cards = (await readCards()).filter((c) => c.category === 'Person');
  const auto = JSON.parse(await fs.readFile(AUTO, 'utf8').catch(() => '{}'));
  const picks = { ...auto, ...JSON.parse(await fs.readFile(PICKS, 'utf8')) };
  const manifest = JSON.parse(await fs.readFile(MANIFEST, 'utf8'));
  await fs.mkdir(REVIEW, { recursive: true });
  const spec = (id) => (typeof picks[id] === 'string' ? { file: picks[id] } : picks[id]);
  const chosen = cards.filter((c) => picks[c.id] && manifest[c.id] && !spec(c.id).trim && spec(c.id).fit !== 'contain');
  console.log('portraits for', chosen.length);
  const info = await imageInfo(chosen.map((c) => spec(c.id).file), 1280);
  const rows = [];
  for (const card of chosen) {
    const s = spec(card.id);
    const f = info.get(s.file);
    if (!f || f.height < f.width * 0.9) continue;
    const src = await get(f.thumb, 'buffer');
    if (!src) continue;
    const upright = await sharp(src).rotate().toBuffer();
    const meta = await sharp(upright).metadata();
    const w = meta.width;
    const h = meta.height;
    const boxH = Math.min(h, Math.round(w * 1.25));
    const boxW = Math.min(w, Math.round(boxH * 0.8));
    // Keep the top of the head: start near the top unless the face sits low.
    const centre = h * Math.max(0.3, s.focus ?? 0.33);
    const top = Math.max(0, Math.min(h - boxH, Math.round(centre - boxH * 0.42)));
    const left = Math.max(0, Math.round((w - boxW) / 2));
    const out = await sharp(upright)
      .extract({ left, top, width: boxW, height: boxH })
      .resize(PW, PH, { fit: 'cover', position: 'north' })
      .modulate({ saturation: 0.96 })
      .webp({ quality: 74, effort: 5 })
      .toBuffer();
    await fs.writeFile(path.join(OUT, `${card.id}-p.webp`), out);
    manifest[card.id].pf = `art/${card.id}-p.webp`;
    rows.push({ id: card.id, buffer: out });
    console.log('portrait', card.id);
    await sleep(120);
  }
  await fs.writeFile(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  const grid = [];
  for (let i = 0; i < rows.length; i += 6) {
    const group = rows.slice(i, i + 6);
    grid.push({ id: group[0].id, label: '', tiles: group.map((r) => ({ buffer: r.buffer, caption: r.id.slice(0, 18), fit: 'cover' })) });
  }
  await drawSheets(grid, 'portrait', 160, 200, 8);
}

if (MODE === 'candidates') await candidates();
else if (MODE === 'build') await build();
else if (MODE === 'portraits') await portraits();
else {
  console.error('usage: node scripts/art.mjs candidates|build [--only=ids]');
  process.exit(1);
}
