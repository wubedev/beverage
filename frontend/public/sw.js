/**
 * BeveraFlow — Service Worker v4
 * Smarter Beverage Distribution: handles static asset caching, image caching, and network-first offline public product browsing.
 */

const STATIC_CACHE = 'static-v5';
const IMAGES_CACHE = 'images-v5';
const API_CACHE    = 'api-v5';

const STATIC_ASSETS = [
  '/',
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

// Install: pre-cache core app shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

// Activate: purge any deprecated caches
self.addEventListener('activate', (event) => {
  const currentCaches = [STATIC_CACHE, IMAGES_CACHE, API_CACHE];
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => !currentCaches.includes(k)).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Fetch dispatcher
self.addEventListener('fetch', (event) => {
  const req  = event.request;
  const url  = new URL(req.url);

  // 1. NEVER intercept non-GET requests — let them go straight to the network
  if (req.method !== 'GET') {
    return; // no event.respondWith → browser handles normally
  }

  // 2. Skip cross-origin and Vite dev module requests
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.pathname.startsWith('/node_modules/')
  ) {
    return;
  }

  // 3. Authenticated & mutating API routes — always network, never cache
  if (url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/products')) {
    return;
  }

  // 4. Public product API — network-first, cache fallback for offline
  if (url.pathname.startsWith('/api/products')) {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(req);
          if (response && response.ok) {
            // Clone BEFORE any async operation that might consume the body
            const responseToCache = response.clone();
            const cache = await caches.open(API_CACHE);
            cache.put(req, responseToCache); // No await needed - fire and forget
          }
          return response;
        } catch (err) {
          const cached = await caches.match(req);
          return cached || new Response(JSON.stringify({ success: false, offline: true, data: [] }), {
            headers: { 'Content-Type': 'application/json' },
          });
        }
      })()
    );
    return;
  }

  // 5. Images & Media — cache-first
  if (
    url.pathname.startsWith('/assets/images') ||
    url.pathname.startsWith('/assets/videos') ||
    url.pathname.startsWith('/icons') ||
    req.destination === 'image' ||
    req.destination === 'video'
  ) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(req);
        if (cached) return cached;

        try {
          const response = await fetch(req);
          if (response && response.ok) {
            const responseToCache = response.clone();
            const cache = await caches.open(IMAGES_CACHE);
            cache.put(req, responseToCache);
          }
          return response;
        } catch (err) {
          return new Response('', { status: 404 });
        }
      })()
    );
    return;
  }

  // 6. HTML navigation — network-first, fallback to /offline.html
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(req);
          if (response && response.ok) {
            const responseToCache = response.clone();
            const cache = await caches.open(STATIC_CACHE);
            cache.put(req, responseToCache);
          }
          return response;
        } catch (err) {
          const cached = await caches.match(req);
          if (cached) return cached;
          const root = await caches.match('/');
          if (root) return root;
          const offline = await caches.match('/offline.html');
          return offline || new Response('Offline', { status: 503 });
        }
      })()
    );
    return;
  }

  // 7. Static JS / CSS / fonts — stale-while-revalidate
  event.respondWith(
    (async () => {
      const cached = await caches.match(req);
      
      // Fire network request in background
      const networkPromise = fetch(req)
        .then(async (response) => {
          if (response && response.ok) {
            const responseToCache = response.clone();
            const cache = await caches.open(STATIC_CACHE);
            cache.put(req, responseToCache);
          }
          return response;
        })
        .catch(() => null);

      // Return cached immediately if available, else wait for network
      return cached || networkPromise.then((r) => r || new Response('', { status: 503 }));
    })()
  );
});
