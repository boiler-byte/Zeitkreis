const CACHE = 'zeitkreis-v5';
const ASSETS = ['./','./index.html','./style.css?v=5','./app.js?v=5','./timer-core.js?v=5','./manifest.webmanifest','./icon-192.png','./icon-512.png','./icon-maskable.png'];
self.addEventListener('install', event => {event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));});
self.addEventListener('activate', event => { event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('zeitkreis-') && key !== CACHE).map(key => caches.delete(key)))).then(()=>self.clients.claim())); });
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('./index.html')));
    return;
  }
  if (!ASSETS.some(asset => new URL(asset,self.location).href === request.url)) return;
  event.respondWith(caches.match(request).then(cached=>cached || fetch(request)));
});
