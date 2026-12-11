/* ذِكري – ساعتي وذكري — Service Worker (hand-written, no Workbox)
 *
 * Strategy:
 * - App shell precached on install (index, manifest, favicon + hashed
 *   JS/CSS discovered from index.html), so the app opens offline after
 *   the first online load.
 * - Navigations: network-first, fallback to cached index.html.
 * - Same-origin assets (hashed, immutable): cache-first.
 * - Google Fonts: stale-while-revalidate.
 * - Audio (elmqal.com / everyayah.com): cache-first in 'dhikri-audio';
 *   only files the user actually plays get cached (first play needs
 *   internet, replays work offline).
 */

const VERSION = 'dhikri-v5';
const AUDIO_CACHE = 'dhikri-audio';
const FONT_CACHE = 'dhikri-fonts';
const KEEP_CACHES = [VERSION, AUDIO_CACHE, FONT_CACHE];

const SHELL = ['./', './index.html', './manifest.json', './favicon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION);
      await cache.addAll(SHELL);
      // Discover and precache the hashed JS/CSS assets referenced by
      // index.html so a first install is fully offline-capable.
      try {
        const res = await fetch('./index.html', { cache: 'no-cache' });
        if (res.ok) {
          const html = await res.text();
          const assets = new Set();
          const re = /(?:src|href)="([^"]*assets\/[^"]+\.(?:js|css))"/g;
          let m;
          while ((m = re.exec(html)) !== null) assets.add(m[1]);
          await Promise.all(
            [...assets].map((url) => cache.add(url).catch(() => undefined)),
          );
        }
      } catch {
        // Shell is cached; hashed assets will runtime-cache on next load.
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => !KEEP_CACHES.includes(k)).map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

function isAudioRequest(url) {
  return (
    url.hostname === 'elmqal.com' ||
    url.hostname.endsWith('.elmqal.com') ||
    url.hostname === 'everyayah.com' ||
    url.hostname.endsWith('.everyayah.com') ||
    url.pathname.endsWith('.mp3')
  );
}

function isFontRequest(url) {
  return url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
}

async function handleNavigation(request) {
  const cache = await caches.open(VERSION);
  try {
    const response = await fetch(request);
    if (response.ok) {
      // Keep the offline fallback fresh.
      cache.put('./index.html', response.clone()).catch(() => undefined);
    }
    return response;
  } catch {
    const cached =
      (await cache.match('./index.html')) || (await cache.match('./'));
    if (cached) return cached;
    throw new Error('offline and no cached shell');
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  // Cache full 200s and opaque (no-cors) responses; never partial 206s
  // or error responses.
  if (response.ok || response.type === 'opaque') {
    cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

async function handleAudio(request) {
  const cache = await caches.open(AUDIO_CACHE);
  const cached = await cache.match(request.url);
  if (cached) return cached;
  // Fetch the full file without a Range header (no-cors: these hosts may
  // not send CORS headers) so the response is a cacheable 200/opaque
  // instead of a 206 partial that Cache Storage rejects.
  const response = await fetch(request.url, { mode: 'no-cors' });
  if (response.ok || response.type === 'opaque') {
    cache.put(request.url, response.clone()).catch(() => undefined);
  }
  return response;
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok || response.type === 'opaque') {
        cache.put(request, response.clone()).catch(() => undefined);
      }
      return response;
    })
    .catch(() => cached);
  return cached || network;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
  } else if (isAudioRequest(url)) {
    event.respondWith(handleAudio(request));
  } else if (isFontRequest(url)) {
    event.respondWith(staleWhileRevalidate(request, FONT_CACHE));
  } else {
    // Same-origin hashed assets and other static files (e.g. icons):
    // cache-first, then network + cache.
    event.respondWith(cacheFirst(request, VERSION));
  }
});

// Tapping a reminder notification focuses/opens the app.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of clients) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('./');
      return undefined;
    })(),
  );
});
