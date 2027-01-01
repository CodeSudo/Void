// Vite inserts the revision and complete shell asset list (including lazy player chunks).
const shell = 'void-shell-' + revision;
const scope = self.registration.scope;
const index = new URL('index.html', scope).href;
const files = new Set(assets.map((path) => new URL(path, scope).href));
const covers = 'void-covers-v1';
const limit = 80;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(shell);
      await cache.addAll([...files].map((url) => new Request(url, { cache: 'reload' })));
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((key) => key.startsWith('void-shell-') && key !== shell);
      await Promise.all(old.map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

function isCover(url) {
  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    /(^|\.)(saavncdn\.com|jiosaavn\.com|ytimg\.com|ggpht\.com|googleusercontent\.com)$/.test(url.hostname) &&
    /\.(?:jpe?g|webp|png|avif)$|\/(?:vi|vi_webp|ytc|a|a-|w\d+|i)\//i.test(url.pathname)
  );
}

// Only the browser's image requests can enter the public artwork cache.
// Do not persist any audio, API responses, account data or arbitrary remote URLs.
let writes = Promise.resolve();
async function image(request, store) {
  const hit = await caches.match(request, { cacheName: covers }).catch(() => undefined);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.type === 'opaque' || (response.ok && response.headers.get('Content-Type')?.startsWith('image/'))) {
    const copy = response.clone();
    writes = writes
      .then(async () => {
        const cache = await caches.open(covers);
        const keys = await cache.keys();
        for (const key of keys.slice(0, Math.max(0, keys.length - limit + 1))) await cache.delete(key);
        await cache.put(request, copy);
      })
      .catch(() => {});
    store(writes);
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('Range') || request.headers.has('Authorization')) return;
  const url = new URL(request.url);
  if (
    request.mode === 'navigate' &&
    (url.pathname === new URL(scope).pathname || url.pathname === new URL(index).pathname) &&
    url.origin === self.location.origin
  ) {
    event.respondWith(caches.match(index, { cacheName: shell }).then((hit) => hit || fetch(request)));
  } else if (files.has(url.href)) {
    event.respondWith(caches.match(request, { cacheName: shell }).then((hit) => hit || fetch(request)));
  } else if (request.destination === 'image' && isCover(url)) {
    let write;
    const response = image(request, (promise) => {
      write = promise;
    });
    event.respondWith(response);
    event.waitUntil(
      response.then(
        () => write,
        () => {},
      ),
    );
  }
});
