// ─────────────────────────────────────────────────────────────────────────────
// Service worker do Endless March: instala o jogo pra funcionar offline.
// - Pré-cacheia o shell (página + manifest + ícones).
// - Navegação: rede primeiro, cache quando offline (pegar o deploy novo quando
//   houver rede evita "jogo velho" depois de um update).
// - Assets mesmos-origem: cache primeiro (nomes com hash mudam a cada build,
//   então cada URL é imutável — cache-first é seguro).
// Bumpar VERSION apaga caches antigos no activate.
// ─────────────────────────────────────────────────────────────────────────────

const VERSION = 'th-v1';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // navegação: rede primeiro, cai no shell em cache offline
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }

  // assets: cache primeiro, busca na rede e guarda a resposta
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      });
    }),
  );
});