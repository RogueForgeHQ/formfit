// Offline cache: stale-while-revalidate for everything on this origin.
const CACHE = 'formfit-v1';
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'icon.svg', 'css/style.css',
  'js/app.js', 'js/imaging.js', 'js/jpeg.js', 'js/pdf.js', 'js/search.js', 'js/presets.js',
  'presets/index.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    try {
      const idx = await (await fetch('presets/index.json', { cache: 'no-store' })).json();
      await cache.addAll(idx.presets.map((id) => `presets/${id}.json`));
    } catch { /* presets will be cached on first use */ }
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });
    const network = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    return cached || (await network) || new Response('Offline', { status: 503 });
  })());
});
