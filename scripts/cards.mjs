#!/usr/bin/env node
/**
 * Fact check for the plain-text cards in src/data/extra/*.txt.
 *
 *   node scripts/cards.mjs verify [--only=file1.txt,file2.txt]
 *
 * For every card it looks up the Wikipedia page (does it exist, where does it redirect,
 * its short description) and the matching Wikidata entry (dates and coordinates), then
 * writes art-review/verify.txt listing every card whose year, end year or map point
 * disagrees with Wikidata, and art-review/verify.json with all the values.
 * It also picks a freely licensed lead picture from Wikimedia Commons for each card that
 * has none yet and records it in scripts/art-picks-auto.json for `art.mjs build`.
 * Runs in GitHub Actions, where Wikimedia is reachable.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { readExtra } from './extra-cards.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const REVIEW = path.join(ROOT, 'art-review');
const PICKS = path.join(ROOT, 'scripts', 'art-picks.json');
const AUTO = path.join(ROOT, 'scripts', 'art-picks-auto.json');
const UA = 'ChronicleHistoryGame/4.0 (https://github.com/updownupdown/chronicle; educational fact check)';
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) ?? '').slice(7).split(',').filter(Boolean);
const REJECT = /\.svg$|\.gif$|\.tiff?$|\.ogg$|\.ogv$|\.webm$|\.mp3$|\.wav$|\.pdf$|\.djvu$|map|flag|coat.of.arms|arms.of|emblem|seal.of|logo|diagram|chart|graph|banner|locator|blank|projection|orthographic|wikipe|icon|symbol|stub|crest|signature|autograph|wordmark|blason|escudo|disambig|commons-|question_book|edit-clear|ambox|padlock|speaker|plan\b|schema/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, init = {}) {
  for (let i = 0; i < 6; i++) {
    const res = await fetch(url, { ...init, headers: { 'User-Agent': UA, 'Api-User-Agent': UA, Accept: 'application/json', ...(init.headers ?? {}) } }).catch(() => null);
    if (res?.ok) return res.json();
    if (res?.status === 404) return null;
    await sleep(2000 * (i + 1));
  }
  console.warn('failed', url.slice(0, 160));
  return null;
}

const wpApi = (params) => get(`https://en.wikipedia.org/w/api.php?format=json&formatversion=2&${params}`);

/** Wikipedia page facts for many titles: resolved title, description, Wikidata id, lead picture. */
async function pages(slugs) {
  const out = new Map();
  const unique = [...new Set(slugs)];
  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i + 50);
    const json = await wpApi(`action=query&redirects=1&prop=pageprops|pageimages|description&piprop=name&ppprop=wikibase_item|disambiguation&titles=${encodeURIComponent(batch.join('|'))}`);
    const back = new Map();
    for (const n of json?.query?.normalized ?? []) back.set(n.to, n.from);
    for (const r of json?.query?.redirects ?? []) back.set(r.to, back.get(r.from) ?? r.from);
    for (const p of json?.query?.pages ?? []) {
      const from = back.get(p.title) ?? p.title;
      const info = {
        resolved: p.title,
        missing: !!p.missing,
        disambiguation: p.pageprops?.disambiguation !== undefined,
        qid: p.pageprops?.wikibase_item ?? null,
        desc: p.description ?? '',
        image: p.pageimage ? `File:${p.pageimage}` : null,
      };
      out.set(from, info);
      out.set(p.title, info);
      // The query may also have walked several redirects; keep every name that led here.
      for (const [to, f] of back) if (to === p.title) out.set(f, info);
    }
    await sleep(250);
  }
  return out;
}

const yearOf = (v) => {
  if (!v) return null;
  const m = String(v).match(/^(-?)(\d+)-/);
  if (!m) return null;
  const y = Number(m[2]);
  return m[1] ? -y - 1 : y; // the query service counts 1 BC as year 0
};
const coordOf = (v) => {
  const m = v && String(v).match(/Point\(([-\d.]+) ([-\d.]+)\)/);
  return m ? [Number(m[2]), Number(m[1])] : null;
};

/** Dates and coordinates from Wikidata, for many items at once. */
async function wikidata(qids) {
  const out = new Map();
  const unique = [...new Set(qids.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 150) {
    const batch = unique.slice(i, i + 150);
    const query = `SELECT ?item (SAMPLE(?c) AS ?coord) (SAMPLE(?bc) AS ?bpCoord) (SAMPLE(?lc) AS ?locCoord)
      (MIN(?b) AS ?birth) (MIN(?d) AS ?death) (MIN(?inc) AS ?inception) (MIN(?dis) AS ?disc)
      (MIN(?s) AS ?start) (MIN(?e) AS ?end) (MIN(?pt) AS ?point) (MIN(?pub) AS ?pubdate) WHERE {
      VALUES ?item { ${batch.map((q) => `wd:${q}`).join(' ')} }
      OPTIONAL { ?item wdt:P625 ?c }
      OPTIONAL { ?item wdt:P19/wdt:P625 ?bc }
      OPTIONAL { ?item wdt:P276/wdt:P625 ?lc }
      OPTIONAL { ?item wdt:P569 ?b } OPTIONAL { ?item wdt:P570 ?d }
      OPTIONAL { ?item wdt:P571 ?inc } OPTIONAL { ?item wdt:P575 ?dis }
      OPTIONAL { ?item wdt:P580 ?s } OPTIONAL { ?item wdt:P582 ?e }
      OPTIONAL { ?item wdt:P585 ?pt } OPTIONAL { ?item wdt:P577 ?pub }
    } GROUP BY ?item`;
    const json = await get('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json' },
      body: `query=${encodeURIComponent(query)}`,
    });
    for (const b of json?.results?.bindings ?? []) {
      const qid = b.item.value.split('/').pop();
      const v = (k) => b[k]?.value;
      out.set(qid, {
        coord: coordOf(v('coord')),
        bpCoord: coordOf(v('bpCoord')),
        locCoord: coordOf(v('locCoord')),
        birth: yearOf(v('birth')),
        death: yearOf(v('death')),
        inception: yearOf(v('inception')),
        disc: yearOf(v('disc')),
        start: yearOf(v('start')),
        end: yearOf(v('end')),
        point: yearOf(v('point')),
        pub: yearOf(v('pubdate')),
      });
    }
    await sleep(1500);
  }
  return out;
}

function km(a, b) {
  const R = 6371;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/** Commons files that exist and are ordinary photos or scans. */
async function commonsOk(files) {
  const ok = new Map();
  const unique = [...new Set(files.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 40) {
    const batch = unique.slice(i, i + 40);
    const json = await get(`https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=imageinfo&iiprop=size|mime&titles=${encodeURIComponent(batch.join('|'))}`);
    const back = new Map();
    for (const n of json?.query?.normalized ?? []) back.set(n.to, n.from);
    for (const r of json?.query?.redirects ?? []) back.set(r.to, back.get(r.from) ?? r.from);
    for (const p of json?.query?.pages ?? []) {
      const ii = p.imageinfo?.[0];
      const good = !p.missing && ii && /^image\/(jpeg|png|webp)$/.test(ii.mime) && ii.width >= 360 && ii.height >= 240;
      ok.set(back.get(p.title) ?? p.title, !!good);
      ok.set(p.title, !!good);
    }
    await sleep(250);
  }
  return ok;
}

async function mediaList(slug) {
  const json = await get(`https://en.wikipedia.org/api/rest_v1/page/media-list/${encodeURIComponent(slug.replace(/ /g, '_'))}`);
  return (json?.items ?? []).filter((m) => m.type === 'image' && m.title && !REJECT.test(m.title)).map((m) => m.title).slice(0, 5);
}

async function verify() {
  let cards = await readExtra();
  if (ONLY.length) cards = cards.filter((c) => ONLY.includes(c.file));
  await fs.mkdir(REVIEW, { recursive: true });
  console.log('cards', cards.length);

  const pg = await pages(cards.map((c) => c.slug));
  const wd = await wikidata(cards.map((c) => pg.get(c.slug)?.qid));

  const lines = [];
  const all = {};
  const seen = new Map();
  for (const c of cards) {
    const p = pg.get(c.slug) ?? { missing: true };
    const w = (p.qid && wd.get(p.qid)) || {};
    const flags = [];
    if (seen.has(c.id)) flags.push(`DUPLICATE of ${seen.get(c.id)}`);
    seen.set(c.id, `${c.file}:${c.line}`);
    if (p.missing) flags.push('NO PAGE');
    if (p.disambiguation) flags.push('DISAMBIGUATION');
    const diff = (label, mine, theirs, tol) => {
      if (mine == null || theirs == null || !Number.isFinite(mine)) return;
      if (Math.abs(mine - theirs) > tol) flags.push(`${label} ${mine} vs ${theirs}`);
    };
    if (c.kind === 'P') {
      if (w.birth == null) flags.push('no birth on Wikidata');
      diff('born', c.year, w.birth, c.year < 0 ? 2 : 1);
      diff('died', c.end, w.death, c.end < 0 ? 2 : 1);
      const at = w.bpCoord;
      if (at) {
        const d = km(c.coords, at);
        if (d > 120) flags.push(`birthplace ${d} km off (${at[0].toFixed(2)}, ${at[1].toFixed(2)})`);
      }
    } else {
      const when = c.kind === 'E' ? w.point ?? w.start ?? w.inception : c.kind === 'I' ? w.disc ?? w.inception ?? w.point ?? w.pub : w.inception ?? w.start;
      const tol = c.kind === 'E' ? (c.year < 0 ? 3 : 1) : c.kind === 'I' ? 4 : 40;
      diff('year', c.year, when, tol);
      if (c.kind === 'E') diff('ended', c.end, w.end, 1);
      const at = w.coord ?? w.locCoord;
      if (at) {
        const d = km(c.coords, at);
        const limit = c.kind === 'L' ? 60 : 300;
        if (d > limit) flags.push(`map ${d} km off (${at[0].toFixed(2)}, ${at[1].toFixed(2)})`);
      }
    }
    all[c.id] = { at: `${c.file}:${c.line}`, title: c.title, slug: c.slug, ...p, wd: w, flags };
    if (flags.length || (p.resolved && p.resolved !== c.slug.replace(/_/g, ' '))) {
      lines.push(`${c.file}:${c.line} ${c.id} | ${c.title} | ${c.slug}${p.resolved && p.resolved !== c.slug.replace(/_/g, ' ') ? ` -> ${p.resolved}` : ''} | ${p.desc ?? ''} | ${flags.join('; ')}`);
    }
  }

  // Pictures: the page's own lead picture when it is a free Commons file, otherwise the
  // first usable picture in the article.
  const picks = JSON.parse(await fs.readFile(PICKS, 'utf8').catch(() => '{}'));
  const auto = JSON.parse(await fs.readFile(AUTO, 'utf8').catch(() => '{}'));
  const need = cards.filter((c) => !picks[c.id] && !auto[c.id] && !all[c.id].missing);
  const lead = await commonsOk(need.map((c) => all[c.id].image).filter((f) => f && !REJECT.test(f)));
  let picked = 0;
  const noPic = [];
  for (const c of need) {
    const img = all[c.id].image;
    if (img && !REJECT.test(img) && lead.get(img)) {
      auto[c.id] = img;
      picked++;
      continue;
    }
    const list = await mediaList(all[c.id].resolved ?? c.slug);
    const ok = await commonsOk(list);
    const first = list.find((f) => ok.get(f));
    if (first) {
      auto[c.id] = first;
      picked++;
    } else noPic.push(c.id);
    await sleep(150);
  }
  const sorted = Object.fromEntries(Object.entries(auto).sort(([a], [b]) => a.localeCompare(b)));
  await fs.writeFile(AUTO, JSON.stringify(sorted, null, 1) + '\n');

  const head = [
    `${cards.length} cards checked, ${lines.length} listed below.`,
    `${picked} new pictures picked; no usable picture for ${noPic.length}: ${noPic.join(', ')}`,
    '',
  ];
  await fs.writeFile(path.join(REVIEW, 'verify.txt'), head.concat(lines).join('\n') + '\n');
  await fs.writeFile(path.join(REVIEW, 'verify.json'), JSON.stringify(all, null, 1));
  console.log(head.join('\n'));
}

if (process.argv[2] === 'verify') await verify();
else {
  console.error('usage: node scripts/cards.mjs verify [--only=files]');
  process.exit(1);
}
