// Funciona sem internet. O domínio github.io é dividido com outros apps:
// este arquivo só mexe em caches que começam com "mykeys-".
const PREFIX = 'mykeys-';
const VERSION = PREFIX + 'v2';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'assets/css/app.css',
  ...['app', 'store', 'smart', 'parser', 'art', 'icons', 'md'].map((f) => `assets/js/${f}.js`),
  'assets/fonts/jost.woff2', 'assets/fonts/jost-italic.woff2', 'icons/icon.svg', 'icons/icon-192.png', 'data/items.json', 'data/reels.json'];

const put = async (req, res) => { if (res.ok) { const c = await caches.open(VERSION); await c.put(req, res); } };
const hit = async (req) => (await caches.open(VERSION)).match(req, { ignoreSearch: true });

self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

// Guarda as imagens aos poucos. Também refaz o cache se outro app do domínio o tiver apagado.
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'images') return;
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    for (const u of [...SHELL, ...e.data.list]) if (!(await c.match(u))) { try { await c.add(u); } catch {} }
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url); const scope = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (/\/(images|icons|assets\/fonts)\//.test(url.pathname)) { // imagens: cache primeiro
    e.respondWith(hit(e.request).then((r) => r || fetch(e.request).then((res) => { e.waitUntil(put(e.request, res.clone())); return res; })));
    return;
  }
  // código e dados: rede primeiro, com reserva se falhar ou demorar
  const key = url.pathname.endsWith('/user.json') ? new Request(url.origin + url.pathname) : e.request;
  const net = fetch(e.request).then((res) => { e.waitUntil(put(key, res.clone())); return res; });
  net.catch(() => {});
  e.respondWith((async () => {
    const slow = new Promise((ok) => setTimeout(async () => { const r = await hit(key); if (r) ok(r); }, 4000));
    try { return await Promise.race([net, slow]); } catch { return (await hit(key)) || (e.request.mode === 'navigate' && (await hit('index.html'))) || Response.error(); }
  })());
});
