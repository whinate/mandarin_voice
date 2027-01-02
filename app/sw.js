// Network first for the app itself, so a new version shows up the next time it is opened online.
// The grading model and its runtime (about 31 MB) are kept and served from the cache, and are only
// downloaded again when scorer.js or models/meta.json change.
const CACHE = 'mandarin-practice';
const MODEL_CACHE = 'mandarin-practice-model';
const isModelFile = (u) => /\/scoring-model\/(models|ort)\//.test(u.pathname) && !u.pathname.endsWith('/meta.json');
const isModelMarker = (u) => /\/scoring-model\/(scorer\.js|models\/meta\.json)$/.test(u.pathname);

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function networkFirst(req, url) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok && url.origin === location.origin && req.method === 'GET') {
      if (isModelMarker(url)) {
        const old = await cache.match(req);
        if (old && (await old.text()) !== (await res.clone().text())) await caches.delete(MODEL_CACHE);
      }
      await cache.put(req, res.clone());
    }
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(MODEL_CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  e.respondWith(isModelFile(url) ? cacheFirst(e.request) : networkFirst(e.request, url));
});
