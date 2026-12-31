const CACHE = 'nute';

const PRECACHE_URLS = [
  '/',
  '/manifest.json',
  '/css/app.css',
  '/js/desk.js',
  '/js/prose.js',
  '/js/app.js',
  '/js/paper.js',
  '/js/wall.js',
  '/fonts/paper.woff2',
  '/sounds/key.ogg',
  '/images/favicon.png',
  '/images/512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(
        PRECACHE_URLS.map((url) => cache.add(url).catch(() => {}))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then(async (cache) => {
        const requests = await cache.keys();
        await Promise.all(requests
          .filter((request) => !PRECACHE_URLS.includes(new URL(request.url).pathname))
          .map((request) => cache.delete(request)));
      })
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;

  if (request.method !== 'GET') return;
  if (request.headers.has('range')) return;
  if (new URL(request.url).origin !== self.location.origin) return;
  if (new URL(request.url).pathname.startsWith('/api/')) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });

      const network = fetch(request).then((response) => {
        if (response.status === 200 && response.type === 'basic') {
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      }).catch(() => cached || Response.error());

      return cached || network;
    })
  );
});