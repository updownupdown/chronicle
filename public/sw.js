// Network first for pages and metadata, so new versions appear right away;
// cache first for hashed assets and pictures, with a cap on cached full-size pictures.
const CACHE_NAME = 'chronicle-v19';
const ART_CACHE = 'chronicle-art-v2';
const MAX_ART_ENTRIES = 400;
/** Small copies of pictures: kept as they are seen, or all at once from Settings (lib/offline.ts). Never trimmed. */
const SMALL_CACHE = 'chronicle-small-v1';
/** Pictures the app has asked to keep for good. Never trimmed. */
const KEEP_CACHE = 'chronicle-keep-v1';
const KEPT = new Set([CACHE_NAME, ART_CACHE, SMALL_CACHE, KEEP_CACHE]);

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(['./', './manifest.webmanifest', './icon.svg', './world.json', './map-terrain.webp']);
      // The page that installs this loaded its own code before this could store it, so fetch the lot now.
      const files = await fetch('./offline.json', { cache: 'no-store' }).then((r) => r.json());
      await Promise.all(files.map((f) => cache.add(f)));
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => !KEPT.has(k)).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

function put(cacheName, request, res) {
  if (res && res.ok) {
    const copy = res.clone();
    caches
      .open(cacheName)
      .then((c) => c.put(request, copy))
      .catch(() => {});
  }
  return res;
}

async function trimArtCache() {
  try {
    const cache = await caches.open(ART_CACHE);
    const keys = await cache.keys();
    if (keys.length <= MAX_ART_ENTRIES) return;
    const drop = keys.slice(0, keys.length - MAX_ART_ENTRIES);
    await Promise.all(drop.map((k) => cache.delete(k)));
  } catch {
    /* ignore quota or storage errors */
  }
}

const matchIn = (name, request, options) => caches.open(name).then((c) => c.match(request, { ignoreVary: true, ...options }));

/** A full-size picture: one we have, else the network, else the small copy of the same picture. */
async function fullPicture(event, request) {
  const have = (await matchIn(KEEP_CACHE, request)) || (await matchIn(ART_CACHE, request));
  if (have) return have;
  let res = null;
  try {
    res = await fetch(request);
  } catch {
    /* offline */
  }
  if (res && res.ok) {
    const copy = res.clone();
    event.waitUntil(caches.open(ART_CACHE).then((c) => c.put(request, copy)).then(trimArtCache).catch(() => {}));
    return res;
  }
  const small = await matchIn(SMALL_CACHE, request.url.replace('/art/', '/art-s/'), { ignoreSearch: true });
  return small || res || Response.error();
}

async function smallPicture(event, request) {
  const have = await matchIn(SMALL_CACHE, request);
  if (have) return have;
  const res = await fetch(request);
  if (res.ok) {
    const copy = res.clone();
    event.waitUntil(caches.open(SMALL_CACHE).then((c) => c.put(request, copy)).catch(() => {}));
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The update check must always ask the site, and its answers are not worth keeping.
  if (url.pathname.endsWith('/version.json')) return;

  // The list of pictures to download changes with each version, so it always comes from the site.
  if (url.pathname.endsWith('/art-s/pack.json')) return;
  if (url.pathname.includes('/art-s/')) {
    event.respondWith(smallPicture(event, request));
    return;
  }
  if (url.pathname.includes('/art/')) {
    event.respondWith(fullPicture(event, request));
    return;
  }

  const immutable = url.pathname.includes('/assets/') || /\/(world\.json|map-terrain\.webp)$/.test(url.pathname);
  if (immutable) {
    event.respondWith(
      caches.match(request, { ignoreVary: true }).then((cached) => cached || fetch(request).then((res) => put(CACHE_NAME, request, res)))
    );
    return;
  }

  const isPage = request.mode === 'navigate';
  event.respondWith(
    fetch(request)
      .then((res) => {
        if (isPage && res.ok) event.waitUntil(pruneAssets(res.clone()));
        return put(CACHE_NAME, isPage ? './' : request, res);
      })
      .catch(() => caches.match(isPage ? './' : request, { ignoreVary: true }).then((cached) => cached || Response.error()))
  );
});

async function pruneAssets(res) {
  const html = await res.text();
  const named = (html.match(/assets\/[^"' )]+/g) || []).map((p) => p.split('?')[0]);
  if (!named.length) return;
  const cache = await caches.open(CACHE_NAME);
  let text = html;
  for (const p of named) {
    if (!/\.(css|js)$/.test(p)) continue;
    const url = new URL(p, self.registration.scope).href;
    const hit = (await cache.match(url, { ignoreVary: true })) || (await fetch(url).then((r) => put(CACHE_NAME, url, r)).catch(() => null));
    if (hit && hit.ok) text += await hit.clone().text();
  }
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    if (!path.includes('/assets/')) continue;
    const file = path.slice(path.lastIndexOf('/') + 1);
    if (!text.includes(file)) await cache.delete(req);
  }
}
