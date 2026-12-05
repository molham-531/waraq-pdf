const CACHE_NAME = 'waraaq-pdf-shell-v4';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css?v=20261205-pdf-layout',
  './app.js?v=20261205-responsive',
  './manifest.webmanifest',
  './waraq-app.svg',
  './waraq-app-192.png',
  './waraq-app-512.png',
  './waraq-app-maskable-512.png',
  './waraq-app-180.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(
    names.filter((name) => name.startsWith('waraaq-pdf-') && name !== CACHE_NAME).map((name) => caches.delete(name))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const requestUrl = new URL(request.url);
  const appUrl = new URL('./', self.registration.scope);
  if (requestUrl.origin !== appUrl.origin || !requestUrl.pathname.startsWith(appUrl.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith(caches.open(CACHE_NAME).then(async (cache) => {
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put('./index.html', response.clone());
        return response;
      } catch {
        return (await cache.match('./index.html')) || Response.error();
      }
    }));
    return;
  }

  event.respondWith(caches.open(CACHE_NAME).then(async (cache) => {
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  }));
});
