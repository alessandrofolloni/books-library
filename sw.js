// Service worker: rende l'app apribile offline.
// - File dell'app: serviti dalla cache e aggiornati in background (nuova versione all'apertura successiva).
// - SDK Firebase (URL versionato e immutabile): cache-first.
// - Tutto il resto (Auth, Firestore) va in rete: l'offline dei dati lo gestisce Firestore.

const CACHE = 'libreria-v1';
const SDK_PREFIX = 'https://www.gstatic.com/firebasejs/10.12.2/';

const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/app.js',
  'js/books.js',
  'js/search.js',
  'js/firebase.js',
  'js/firebase-config.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];
const SDK = ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map((f) => SDK_PREFIX + f);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    // L'SDK viene comunque messo in cache al primo utilizzo, se il precache fallisce.
    await Promise.allSettled(SDK.map((url) => cache.add(url)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(event));
  } else if (url.href.startsWith(SDK_PREFIX)) {
    event.respondWith(cacheFirst(request));
  }
});

async function staleWhileRevalidate(event) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request, { ignoreSearch: true })
    ?? (request.mode === 'navigate' ? await cache.match('./') : undefined);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached ?? Response.error());
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  return network;
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}
