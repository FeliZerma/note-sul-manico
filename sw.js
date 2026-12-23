/* Note sul manico: uso senza rete.
   Con la rete si prende sempre la versione più nuova (così gli aggiornamenti arrivano subito);
   senza rete, o se la rete è troppo lenta, si usa l'ultima copia salvata. */
'use strict';

const CACHE = 'manico-v1';
const PAGES = ['./', './index.html'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(PAGES.map(function (p) { return c.add(new Request(p, { cache: 'reload' })).catch(function () { /* si riprova alla prossima visita */ }); }));
  }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); })
      .then(function () { return self.clients.claim(); })
  );
});

function keep(req, res) {
  if (res && (res.ok || res.type === 'opaque')) {
    const copy = res.clone();
    caches.open(CACHE).then(function (c) { return c.put(req, copy); }).catch(function () { /* niente spazio: pazienza */ });
  }
  return res;
}

function saved(req) {
  return caches.match(req, { ignoreSearch: true, ignoreVary: true }).then(function (r) {
    return r || (req.mode === 'navigate' ? caches.match('./index.html', { ignoreSearch: true, ignoreVary: true }) : null);
  });
}

/* la pagina e i file del gioco: prima la rete (al massimo 4 secondi se c'è già una copia), poi la copia */
function netFirst(req) {
  return new Promise(function (resolve) {
    let over = false;
    const finish = function (r) { if (!over) { over = true; resolve(r); } };
    const timer = setTimeout(function () { saved(req).then(function (r) { if (r) finish(r); }); }, 4000);
    fetch(req, { cache: 'no-cache' }).then(function (res) {
      clearTimeout(timer);
      if (res.status >= 500) { return saved(req).then(function (r) { finish(r || res); }); }
      keep(req, res);
      finish(res);
    }).catch(function () {
      clearTimeout(timer);
      saved(req).then(function (r) { finish(r || Response.error()); });
    });
  });
}

/* i caratteri di Google Fonts: si usa la copia salvata e intanto la si aggiorna */
function fonts(req) {
  return caches.match(req).then(function (hit) {
    const net = fetch(req).then(function (res) { return keep(req, res); }).catch(function () { return null; });
    return hit || net.then(function (r) { return r || Response.error(); });
  });
}

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin === self.location.origin) e.respondWith(netFirst(req));
  else if (FONT_HOSTS.indexOf(url.hostname) >= 0) e.respondWith(fonts(req));
});
