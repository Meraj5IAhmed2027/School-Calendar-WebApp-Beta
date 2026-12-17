const CACHE = 'schoolcal-runtime-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('schoolcal-') && key !== CACHE).map(key => caches.delete(key)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const risposta = await fetch(event.request);
      if (risposta.ok) await cache.put(event.request, risposta.clone());
      return risposta;
    } catch (errore) {
      const memorizzata = await cache.match(event.request);
      if (memorizzata) return memorizzata;
      if (event.request.mode === 'navigate') {
        const index = await cache.match(new URL('./', self.registration.scope).href);
        if (index) return index;
      }
      throw errore;
    }
  })());
});
