/*
 * Service worker of the installed app. The build fills in the two constants and writes /sw.js
 * (see serviceWorker() in vite.config.ts). It only looks after the app's own files, so the app
 * opens fast and without internet. It never touches /backend: your money data is not cached here.
 */
const BUILD = '__BUILD__';
const PRECACHE = __PRECACHE__;
const CACHE = `hisab-app-${BUILD}`;
const FONTS = 'hisab-fonts';
const SHELL = '/app.html';

/** Free hosts can answer any address with their own HTML check page: never store that. */
async function good(res, url) {
  if (!res || !res.ok) return false;
  const html = (res.headers.get('content-type') || '').includes('text/html');
  if (url === SHELL) return html && (await res.clone().text()).includes('id="root"');
  return !html;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // All or nothing: if one file is wrong, the previous version stays in charge.
    await Promise.all(PRECACHE.map(async (url) => {
      const res = await fetch(url, { cache: 'reload' });
      if (!(await good(res, url))) throw new Error(`Not cached: ${url}`);
      await cache.put(url, res);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('hisab-app-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Pages: the server first (so updates show at once), the saved app if it's slow or unreachable. */
async function page(request) {
  const network = fetch(request);
  const saved = await caches.match(SHELL, { cacheName: CACHE });
  if (!saved) return network;
  // A reload is asked for on purpose (e.g. to get an update): give the server longer.
  const patience = request.cache === 'default' ? 4000 : 15000;
  const first = await Promise.race([network.catch(() => null), wait(patience).then(() => null)]);
  return first || saved;
}

async function cacheFirst(request, name, check) {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (await check(res)) cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(request, FONTS, (res) => res.ok || res.type === 'opaque'));
    return;
  }
  if (url.origin !== self.location.origin || url.pathname.startsWith('/backend')) return;

  if (request.mode === 'navigate') {
    if (!/\.[a-z0-9]+$/i.test(url.pathname) || url.pathname === SHELL) event.respondWith(page(request));
    return;
  }
  // File names in /assets/ change with their content, so a saved copy is always the right one.
  if (url.pathname.startsWith('/assets/') || PRECACHE.includes(url.pathname)) {
    event.respondWith(cacheFirst(request, CACHE, (res) => good(res, url.pathname)));
  }
});
