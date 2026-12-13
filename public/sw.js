// Network first for pages and metadata, so new versions appear right away;
// cache first for hashed assets and pictures, with a cap on cached pictures.
const CACHE_NAME = 'chronicle-v13';
const ART_CACHE = 'chronicle-art-v1';
const MAX_ART_ENTRIES = 200;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(['./', './manifest.webmanifest', './icon.svg', './world.json']))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== ART_CACHE).map((k) => caches.delete(k)))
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

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The update check must always ask the site, and its answers are not worth keeping.
  if (url.pathname.endsWith('/version.json')) return;

  if (url.pathname.includes('/art/')) {
    event.respondWith(
      caches.open(ART_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((res) => {
            if (res && res.ok) {
              event.waitUntil(cache.put(request, res.clone()).then(trimArtCache).catch(() => {}));
            }
            return res;
          });
        })
      )
    );
    return;
  }

  const immutable = url.pathname.includes('/assets/') || url.pathname.endsWith('world.json');
  if (immutable) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((res) => put(CACHE_NAME, request, res)))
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
      .catch(() => caches.match(isPage ? './' : request).then((cached) => cached || caches.match('./')))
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
    const hit = (await cache.match(url)) || (await fetch(url).then((r) => put(CACHE_NAME, url, r)).catch(() => null));
    if (hit && hit.ok) text += await hit.clone().text();
  }
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    if (!path.includes('/assets/')) continue;
    const file = path.slice(path.lastIndexOf('/') + 1);
    if (!text.includes(file)) await cache.delete(req);
  }
}
