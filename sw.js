// Guarda o app no aparelho para abrir mesmo sem sinal na obra.
// Ao mudar qualquer arquivo do app, aumente a VERSAO para os aparelhos baixarem a nova.
const VERSAO = 'minha-obra-v3';
const ARQUIVOS = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/dados.js', './js/calculos.js', './js/interpretador.js', './js/app.js',
  './vendor/chart.umd.min.js', './vendor/xlsx.full.min.js', './vendor/fflate.min.js',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Rede primeiro (para pegar atualizações), mas sem esperar mais de 3 s: sem sinal, usa o que está guardado.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSAO);
    const guardado = await cache.match(req, {ignoreSearch: true});
    const daRede = fetch(req).then(r => { if (r.ok) cache.put(req, r.clone()); return r; });
    if (!guardado) return daRede.catch(() => cache.match('./index.html'));
    const limite = new Promise(r => setTimeout(() => r(guardado), 3000));
    return Promise.race([daRede.catch(() => guardado), limite]);
  })());
});
