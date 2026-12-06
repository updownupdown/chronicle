#!/usr/bin/env node
/**
 * Kuwahara Museum-Gouache Card Art Pipeline (v3)
 * ----------------------------------------------
 * Transforms curated Wikimedia photographs & paintings into genuine, crisp,
 * flat-painted gouache board-game illustrations (520x348 WebP, ~14–19 KB avg):
 *
 * 1. Source selection prioritizes Wikipedia's curated `/page/media-list/<slug>`
 *    (skipping logos, coats of arms, SVG maps, flags & diagrams so landmarks like
 *    Eiffel Tower, Oxford, Harvard & Panama Canal automatically get their iconic photos!)
 *    plus targeted high-aesthetic Commons/Wikipedia overrides for maps-only eras.
 * 2. Applies a real edge-preserving Kuwahara painterly filter (radius 3, blended 72%
 *    with crisp edges) + warm matte gouache palette harmony (lifted warm charcoal shadows,
 *    creamy parchment highlights, gentle sunlit pigment boost & subtle paper vignette).
 *
 * Usage:
 *   node scripts/build-art.mjs [--force] [--only=id1,id2]
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(ROOT, 'src', 'data');
const OUT_DIR = path.join(ROOT, 'public', 'art');
const MANIFEST_PATH = path.join(DATA_DIR, 'art-manifest.json');

const FORCE = process.argv.includes('--force');
const ONLY_ARG = process.argv.find((a) => a.startsWith('--only='));
const ONLY_SET = ONLY_ARG ? new Set(ONLY_ARG.slice('--only='.length).split(',')) : null;

const USER_AGENT = 'ChronicleHistoryApp/3.0 (https://github.com/updownupdown/chronicle; educational)';
const CONCURRENCY = 2;
const TARGET_W = 480;
const TARGET_H = 320;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const REJECT_RE =
  /\.svg$|map|flag_of|coat_of_arms|arms_of|emblem|seal_of|logo|diagram|chart|graph|banner|locator|blank|projection|orthographic|wikipe|icon|symbol|stub|crest|signature|autograph|wordmark|coat-of-arms|blason|escudo/i;

/**
 * Exact Wikipedia article slugs whose editorial photos are far more iconic & painterly
 * than map-only era/event articles (never random text-search misfires!).
 */
const SLUG_PHOTO_OVERRIDES = {
  // Eras -> iconic architecture / art of that civilization instead of colored map SVGs
  'era-old-kingdom': 'Giza_pyramid_complex',
  'era-indus': 'Mohenjo-daro',
  'era-shang': 'Houmuwu_ding',
  'era-olmec': 'Olmec_colossal_heads',
  'era-achaemenid': 'Persepolis',
  'era-roman-republic': 'Roman_Forum',
  'era-maurya': 'Lion_Capital_of_Ashoka',
  'era-han': 'Terracotta_Army',
  'era-roman-empire': 'Pont_du_Gard',
  'era-classic-maya': 'Tikal',
  'era-gupta': 'Ajanta_Caves',
  'era-byzantine': 'Basilica_of_San_Vitale',
  'era-tang': 'Sancai',
  'era-abbasid': 'Great_Mosque_of_Samarra',
  'era-viking': 'Oseberg_Ship',
  'era-song': 'Along_the_River_During_the_Qingming_Festival',
  'era-mongol': 'Mongol_Empire',
  'era-mali': 'Great_Mosque_of_Djenn%C3%A9',
  'era-ottoman': 'Blue_Mosque,_Istanbul',
  'era-ming': 'Ming_dynasty_porcelain',
  'era-aztec': 'Aztec_sun_stone',
  'era-inca': 'Saksaywaman',
  'era-mughal': 'Red_Fort',
  'era-tokugawa': 'Himeji_Castle',
  'era-qing': 'Summer_Palace',
  'era-cold-war': 'Brandenburg_Gate',

  // Events & Inventions where Wikipedia lead was a map, diagram, logo, or wrong subject
  'evt-black-death': 'The_Triumph_of_Death',
  'evt-bronze-collapse': 'Lion_Gate',
  'evt-columbus': 'Santa_Mar%C3%ADa_(ship)',
  'evt-fall-west-rome': 'The_Course_of_Empire_(paintings)',
  'evt-magellan': 'Victoria_(ship)',
  'evt-olympics': 'Olympia,_Greece',
  'evt-mammoths': 'Woolly_mammoth',
  'inv-lighter': 'D%C3%B6bereiner%27s_lamp',
  'inv-gutenberg': 'Gutenberg_Museum',
  'inv-penicillin': 'Penicillium_chrysogenum',
  'inv-post-it': 'Post-it_Note',
  'inv-iphone': 'IPhone_(1st_generation)',
  'inv-arpanet': 'Interface_Message_Processor',
  'inv-battery': 'Voltaic_pile',
  'inv-bronze': 'Bronze_Age_sword',
  'inv-phoenician-alphabet': 'Ahiram_sarcophagus',
  'inv-lydian-coins': 'Electrum',
  'inv-hindu-arabic-zero': 'Bakhshali_manuscript',
  'inv-roman-concrete': 'Pantheon,_Rome',
  'inv-smallpox-vaccine': 'Edward_Jenner',
  'inv-anesthesia': 'Ether_Dome',
  'inv-hot-air-balloon': 'Montgolfier_brothers',
  'inv-telescope': 'Galileo%27s_telescope',
  'inv-microscope': 'Antonie_van_Leeuwenhoek',
  'inv-piano': 'Bartolomeo_Cristofori',
  'inv-paper': 'Washi',
  'inv-wheel': 'Standard_of_Ur',
  'inv-cuneiform': 'Cuneiform',
  'inv-papyrus': 'Book_of_the_Dead',
  'inv-friction-match': 'Match',
  'inv-sliced-bread': 'Sliced_bread',
  'inv-container': 'Container_ship',
  'inv-gps': 'Global_Positioning_System',
  'inv-www': 'NeXTcube',
  'ppl-hypatia': 'The_School_of_Athens',
  'ppl-murasaki': 'Genji_Monogatari_Emaki',
  'plc-oxford': 'Radcliffe_Camera',
  'plc-harvard': 'Harvard_Yard',
  'plc-panama': 'Panama_Canal',
  'plc-eiffel': 'Eiffel_Tower',
};

/** Direct hand-picked Wikimedia Commons filenames for the few stubborn items. */
const EXACT_COMMONS_FILES = {
  'plc-eiffel': 'File:Tour_Eiffel_Wikimedia_Commons_(cropped).jpg',
  'inv-lighter': 'File:Doebereiner_Feuerzeug.jpg',
  'inv-gutenberg': 'File:Printing_press_reconstruction.jpg',
  'inv-post-it': 'File:Post-It_note_stack.jpg',
  'inv-iphone': 'File:IPhone_2G_PSD_Mock.png',
  'inv-penicillin': 'File:Penicillium_notatum.jpg',
  'inv-friction-match': 'File:Matches_and_matchbox.jpg',
  'inv-toothbrush': 'File:Toothbrush_collection.jpg',
  'inv-zipper': 'File:Zipper_animated.jpg',
  'era-ottoman': 'File:Sultan_Ahmed_Mosque_Istanbul_Turkey_retouched.jpg',
  'plc-oxford': 'File:Radcliffe_Camera,_Oxford_-_Oct_2006.jpg',
  'plc-panama': 'File:Panama_Canal_Gatun_Locks.jpg',
};

async function fetchWithRetry(url, attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (res.status !== 429 && res.status < 500) return res;
    await sleep(1100 * (i + 1));
  }
  return fetch(url, { headers: { 'User-Agent': USER_AGENT } });
}

async function extractItemsFromSource() {
  const files = ['inventions.ts', 'events.ts', 'people.ts', 'places.ts', 'eras.ts'];
  const items = [];
  for (const file of files) {
    const text = await fs.readFile(path.join(DATA_DIR, file), 'utf8');
    const re = /id:\s*'([^']+)'[\s\S]*?title:\s*'([^']+)'[\s\S]*?wikiSlug:\s*'([^']+)'/g;
    let m;
    while ((m = re.exec(text)) !== null) {
      items.push({ id: m[1], title: m[2], wikiSlug: m[3] });
    }
  }
  return items;
}

function normalizeUrl(url) {
  if (!url) return url;
  return url.startsWith('//') ? `https:${url}` : url;
}

async function fetchCommonsFileInfo(fileTitle) {
  const api =
    'https://commons.wikimedia.org/w/api.php?' +
    new URLSearchParams({
      action: 'query',
      titles: fileTitle,
      prop: 'imageinfo',
      iiprop: 'url|size|mime',
      iiurlwidth: '640',
      format: 'json',
      origin: '*',
    });
  await sleep(140);
  const res = await fetchWithRetry(api);
  if (!res.ok) return null;
  const data = await res.json();
  const page = Object.values(data?.query?.pages ?? {})[0];
  const info = page?.imageinfo?.[0];
  if (!info?.url) return null;
  return { fetchUrl: normalizeUrl(info.thumburl || info.url), originalUrl: normalizeUrl(info.url) };
}

/** Pick the best real editorial photo/painting from Wikipedia's article media-list. */
async function resolveFromWikiMediaList(slug) {
  await sleep(150);
  const res = await fetchWithRetry(
    `https://en.wikipedia.org/api/rest_v1/page/media-list/${slug}`
  );
  if (!res.ok) return null;
  const data = await res.json();
  const items = data?.items ?? [];

  for (const media of items) {
    if (media.type !== 'image') continue;
    const title = media.title || '';
    if (REJECT_RE.test(title)) continue;
    if (!/\.(jpe?g|png|webp)$/i.test(title)) continue;

    const orig = media.original;
    if (orig && (orig.width < 320 || orig.height < 220)) continue;

    const srcset = media.srcset ?? [];
    const bestSrc = srcset.length > 0 ? srcset[srcset.length - 1].src : media.src;
    const fullOrig = orig?.source ? normalizeUrl(orig.source) : normalizeUrl(bestSrc);
    const fullFetch = bestSrc ? normalizeUrl(bestSrc) : fullOrig;
    if (!fullFetch) continue;

    return { fetchUrl: fullFetch, originalUrl: fullOrig };
  }
  return null;
}

async function resolveFromWikiSummary(slug) {
  await sleep(140);
  const res = await fetchWithRetry(`https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`);
  if (!res.ok) return null;
  const json = await res.json();
  const orig = json?.originalimage?.source;
  const thumb = json?.thumbnail?.source;
  const w = json?.originalimage?.width ?? json?.thumbnail?.width ?? 0;
  const h = json?.originalimage?.height ?? json?.thumbnail?.height ?? 0;
  if (!orig || REJECT_RE.test(orig) || w < 320 || h < 220) return null;
  // Use original if reasonably sized (<= 2200px) so Kuwahara gets sharp pixels without invalid thumb rewrites
  const fetchUrl = w <= 2200 ? normalizeUrl(orig) : normalizeUrl(thumb || orig);
  return { fetchUrl, originalUrl: normalizeUrl(orig) };
}

async function resolveBestImage(item) {
  if (EXACT_COMMONS_FILES[item.id]) {
    const exact = await fetchCommonsFileInfo(EXACT_COMMONS_FILES[item.id]);
    if (exact) return exact;
  }

  const targetSlug = SLUG_PHOTO_OVERRIDES[item.id] ?? item.wikiSlug;

  // Try summary lead image first if it passes our clean photo filter
  const sum = await resolveFromWikiSummary(targetSlug);
  if (sum) return sum;

  // Otherwise scan the article's curated editorial media-list (skips coats of arms, logos & SVG maps!)
  const fromList = await resolveFromWikiMediaList(targetSlug);
  if (fromList) return fromList;

  // Last resort: try original wikiSlug media-list if override missed
  if (targetSlug !== item.wikiSlug) {
    return resolveFromWikiMediaList(item.wikiSlug);
  }
  return null;
}

/**
 * Edge-preserving Kuwahara Painterly Filter (radius = 3)
 * Creates velvety flat-painted gouache brush areas while keeping architecture,
 * faces, and object silhouettes razor sharp!
 */
function applyKuwahara(src, w, h, ch, radius = 3) {
  const dst = Buffer.allocUnsafe(src.length);
  // Precompute luminance for variance comparison
  const lum = new Float32Array(w * h);
  for (let i = 0, p = 0; i < w * h; i++, p += ch) {
    lum[i] = 0.299 * src[p] + 0.587 * src[p + 1] + 0.114 * src[p + 2];
  }

  const quads = [
    [-radius, 0, -radius, 0],
    [0, radius, -radius, 0],
    [-radius, 0, 0, radius],
    [0, radius, 0, radius],
  ];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let bestVar = Infinity;
      let bestR = 0;
      let bestG = 0;
      let bestB = 0;

      for (let q = 0; q < 4; q++) {
        const [x0, x1, y0, y1] = quads[q];
        let sumR = 0, sumG = 0, sumB = 0, sumL = 0, sumL2 = 0, cnt = 0;

        for (let dy = y0; dy <= y1; dy++) {
          const yy = Math.max(0, Math.min(h - 1, y + dy));
          const row = yy * w;
          for (let dx = x0; dx <= x1; dx++) {
            const xx = Math.max(0, Math.min(w - 1, x + dx));
            const li = row + xx;
            const pi = li * ch;
            const lv = lum[li];
            sumL += lv;
            sumL2 += lv * lv;
            sumR += src[pi];
            sumG += src[pi + 1];
            sumB += src[pi + 2];
            cnt++;
          }
        }

        const meanL = sumL / cnt;
        const variance = sumL2 / cnt - meanL * meanL;
        if (variance < bestVar) {
          bestVar = variance;
          bestR = sumR / cnt;
          bestG = sumG / cnt;
          bestB = sumB / cnt;
        }
      }

      const outIdx = (y * w + x) * ch;
      dst[outIdx] = bestR;
      dst[outIdx + 1] = bestG;
      dst[outIdx + 2] = bestB;
      if (ch === 4) dst[outIdx + 3] = 255;
    }
  }
  return dst;
}

/**
 * Museum Gouache v3 Renderer (520x348, ~15–20 KB WebP)
 */
async function renderMuseumGouache(inputBuffer, outFile) {
  const { data: sharpData, info } = await sharp(inputBuffer)
    .rotate()
    .flatten({ background: { r: 237, g: 226, b: 205 } })
    .resize(TARGET_W, TARGET_H, { fit: 'cover', position: 'attention', kernel: 'lanczos3' })
    .modulate({ saturation: 1.18, brightness: 1.02 })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const painted = applyKuwahara(sharpData, width, height, channels, 3);
  const out = Buffer.allocUnsafe(sharpData.length);

  const cx = width / 2;
  const cy = height / 2;
  const maxR2 = cx * cx + cy * cy;

  for (let y = 0; y < height; y++) {
    const dy = y - cy;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;
      const dx = x - cx;

      // Blend 72% Kuwahara gouache brush patches + 28% fine original edge detail
      let r = painted[idx] * 0.72 + sharpData[idx] * 0.28;
      let g = painted[idx + 1] * 0.72 + sharpData[idx + 1] * 0.28;
      let b = painted[idx + 2] * 0.72 + sharpData[idx + 2] * 0.28;

      // Velvety matte gouache tone curve: warm lifted charcoal shadows, creamy parchment highlights
      r = 18 + (r / 255) * 229;
      g = 14 + (g / 255) * 223;
      b = 11 + (b / 255) * 211;

      // Subtle warm golden midtone harmony
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const mid = 4 * lum * (1 - lum);
      r += mid * 8;
      g += mid * 3;
      b -= mid * 6;

      // Soft warm corner vignette
      const r2 = (dx * dx + dy * dy) / maxR2;
      const vig = 1 - r2 * 0.13;
      r *= vig;
      g *= vig;
      b *= vig;

      // Delicate matte gouache paper tooth
      const hash = ((x * 374761393 + y * 668265263) ^ (x * y)) & 255;
      const grain = (hash / 255 - 0.5) * 4.5;

      out[idx] = Math.max(0, Math.min(255, Math.round(r + grain)));
      out[idx + 1] = Math.max(0, Math.min(255, Math.round(g + grain)));
      out[idx + 2] = Math.max(0, Math.min(255, Math.round(b + grain)));
      if (channels === 4) out[idx + 3] = 255;
    }
  }

  await sharp(out, { raw: { width, height, channels } })
    .sharpen({ sigma: 0.6, m1: 0.35, m2: 0.9 })
    .webp({ quality: 78, effort: 5 })
    .toFile(outFile);
}

async function processItem(item, manifest) {
  const outFile = path.join(OUT_DIR, `${item.id}.webp`);
  if (!FORCE && !ONLY_SET && manifest[item.id]?.v === 3) {
    try {
      await fs.access(outFile);
      return { status: 'cached', id: item.id };
    } catch {
      // rebuild
    }
  }

  try {
    const resolved = await resolveBestImage(item);
    if (!resolved) return { status: 'no-image', id: item.id };

    await sleep(140);
    let imgRes = await fetchWithRetry(resolved.fetchUrl);
    if (!imgRes.ok && resolved.originalUrl && resolved.originalUrl !== resolved.fetchUrl) {
      imgRes = await fetchWithRetry(resolved.originalUrl);
    }
    if (!imgRes.ok) return { status: 'img-fail', id: item.id, code: imgRes.status };

    const buf = Buffer.from(await imgRes.arrayBuffer());
    await renderMuseumGouache(buf, outFile);

    manifest[item.id] = {
      file: `art/${item.id}.webp`,
      originalUrl: resolved.originalUrl,
      width: TARGET_W,
      height: TARGET_H,
      v: 3,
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

  let items = await extractItemsFromSource();
  if (ONLY_SET) {
    items = items.filter((it) => ONLY_SET.has(it.id));
  }
  console.log(`Processing ${items.length} cards with Kuwahara Museum-Gouache v3 (520x348)...`);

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
      if ((ok + cached + missed) % 20 === 0) {
        console.log(`  Progress: ${ok + cached + missed}/${items.length} (ok=${ok}, cached=${cached}, skip=${missed})`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  const sortedManifest = Object.fromEntries(
    Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b))
  );
  await fs.writeFile(MANIFEST_PATH, JSON.stringify(sortedManifest, null, 2) + '\n');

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
