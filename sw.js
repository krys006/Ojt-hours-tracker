// sw.js: keeps a copy of the site so it opens without internet.
// Change the number whenever you update the site.
const CACHE = 'ojt-tracker-2';
const FILES = ['./', 'index.html', 'style.css', 'store.js', 'calc.js', 'app.js', 'manifest.json', 'icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  // Other sites on the same github.io address share this storage, so delete only our own old copies.
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name.startsWith('ojt-tracker-') && name !== CACHE).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

// Try the internet first, then fall back to the saved copy.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {}));
        return response;
      })
      .catch(async () => (await caches.match(event.request, { ignoreSearch: true })) || Response.error())
  );
});
