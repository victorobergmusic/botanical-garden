// Lets the garden open offline. Always fetches fresh files first when there is a network.
const CACHE = 'botanical-garden-11';
const FILES = ['./', 'index.html', 'style.css', 'js/engine.js', 'js/garden.js', 'js/sampler.js', 'js/recorder.js', 'js/overlay.js', 'js/app.js', 'manifest.webmanifest', 'fonts/departure-latin.woff2', 'fonts/departure-extra.woff2', 'fonts/spline-400.woff2', 'fonts/spline-600.woff2', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(CACHE).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
