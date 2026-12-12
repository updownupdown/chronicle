// Network first for pages, so a new version shows up on the next visit;
// cache first for hashed assets and pictures, which never change under the same name.
const CACHE_NAME = 'chronicle-v3';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(['./', './manifest.webmanifest', './icon.svg'])));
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
  event.respondWith(
    fetch(request)
      .then((res) => put(request, res))
      .catch(() => caches.match(request).then((cached) => cached || caches.match('./')))
  );
});
