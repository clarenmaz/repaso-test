// Service Worker: guarda la aplicación en el teléfono para que abra sin conexión.
// Las preguntas de Google Sheets no pasan por aquí: app.js guarda su propia copia.
const CACHE = 'repaso-test-v1';
const ARCHIVOS = [
  './', 'index.html', 'styles.css', 'app.js', 'manifest.json', 'preguntas_ejemplo.csv',
  'katex.min.js', 'katex.min.css', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  // En usuario.github.io la caché se comparte entre repositorios: solo se borran las de esta app.
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('repaso-test-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Responde con la copia guardada y la renueva por detrás:
// los cambios que subas a GitHub se ven la segunda vez que abras la app.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const guardada = await cache.match(e.request, { ignoreSearch: true });
    const red = fetch(e.request.url, { cache: 'no-cache' }).then(async r => {
      if (r.ok) await cache.put(url.origin + url.pathname, r.clone());
      return r;
    });
    if (guardada) {
      e.waitUntil(red.catch(() => {}));
      return guardada;
    }
    return red;
  })());
});
