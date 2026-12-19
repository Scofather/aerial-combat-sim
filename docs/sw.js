// Offline app shell for the installed phone app. Cache-first. CACHE is a hash of the SHELL files,
// set by `node scripts/bundle-offline.mjs`, so a release renames it and phones pick up new code;
// old caches are deleted when the new worker activates.
const CACHE = 'flight-sandbox-27c246de54';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/math3d.js',
  './js/physics.js',
  './js/meshes.js',
  './js/renderer.js',
  './js/audio.js',
  './js/ai.js',
  './js/hud.js',
  './js/scoring.js',
  './js/approach.js',
  './js/input.js',
  './js/challenges.js',
  './js/ghost.js',
  './js/touch.js',
  './js/game.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy));
      }
      return res;
    }).catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
  );
});
