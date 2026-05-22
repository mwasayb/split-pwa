// Service worker — caches the app shell + CDN dependencies on install
// so the app works fully offline after the first load. Cache-first strategy
// because none of these assets change between deploys (the version string
// is bumped manually when you deploy an update).

const VERSION = 'split-v1';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
];

const CDN_ASSETS = [
  'https://unpkg.com/react@18.3.1/umd/react.production.min.js',
  'https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js',
  'https://unpkg.com/@babel/standalone@7.25.6/babel.min.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION);
      // App shell — required for install to succeed
      await cache.addAll(APP_SHELL);
      // CDN — best-effort. If a CDN is down at install time we don't want
      // to block the whole install, so we add them individually and swallow
      // failures.
      await Promise.all(
        CDN_ASSETS.map((url) =>
          cache.add(url).catch(() => {
            console.warn('SW: failed to pre-cache', url);
          })
        )
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Wipe any older caches from previous versions
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // Only handle GETs — anything else (POST, etc.) goes straight to the network
  if (req.method !== 'GET') return;

  event.respondWith(
    (async () => {
      const cached = await caches.match(req, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const resp = await fetch(req);
        // Cache successful responses for next time. Don't cache opaque
        // responses (status 0) — they're not useful and clutter the cache.
        if (resp && resp.status === 200) {
          const cache = await caches.open(VERSION);
          cache.put(req, resp.clone());
        }
        return resp;
      } catch (err) {
        // Network failed and we have no cache — for the document, fall back
        // to the cached index.html so the app still loads offline.
        if (req.mode === 'navigate') {
          const fallback = await caches.match('./index.html');
          if (fallback) return fallback;
        }
        throw err;
      }
    })()
  );
});
