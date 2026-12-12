// Network first for pages, so a new version shows up on the next visit;
// cache first for hashed assets and pictures, which never change under the same name.
const CACHE_NAME = 'chronicle-v4';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(['./', './manifest.webmanifest', './icon.svg', './world.json'])));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

function put(request, res) {
  if (res && res.ok) {
    const copy = res.clone();
    caches.open(CACHE_NAME).then((c) => c.put(request, copy));
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const immutable = url.pathname.includes('/assets/') || url.pathname.includes('/art/') || url.pathname.endsWith('world.json');
  if (immutable) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((res) => put(request, res))));
    return;
  }
  const isPage = request.mode === 'navigate';
  event.respondWith(
    fetch(request)
      .then((res) => {
        if (isPage && res.ok) event.waitUntil(pruneAssets(res.clone()));
        return put(isPage ? './' : request, res);
      })
      .catch(() => caches.match(isPage ? './' : request).then((cached) => cached || caches.match('./')))
  );
});

// Each deploy brings new hashed scripts and styles. Once a fresh page is in, drop the
// old ones it no longer names, so the cache doesn't grow with every release.
async function pruneAssets(res) {
  const html = await res.text();
  const keep = new Set((html.match(/assets\/[^"' )]+/g) || []).map((p) => p.split('?')[0]));
  if (!keep.size) return;
  const cache = await caches.open(CACHE_NAME);
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    const i = path.indexOf('/assets/');
    if (i >= 0 && !keep.has(path.slice(i + 1))) await cache.delete(req);
  }
}
