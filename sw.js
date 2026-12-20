// Pivo na stůl! – service worker pro instalaci jako aplikace. Autor: KSWDZA_AI
// Vždy jde nejdřív na síť (nová verze hry se projeví hned), uložené soubory jen jako záloha bez signálu.
'use strict';
const CACHE = 'pivo-na-stul';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET' || u.origin !== location.origin) return;   // PeerJS, písma a knihovny jdou mimo
  e.respondWith(fetch(q).then((r) => {
    if (r.ok) {
      const copy = r.clone();
      caches.open(CACHE).then(async (c) => {
        for (const k of await c.keys()) if (new URL(k.url).pathname === u.pathname && k.url !== q.url) c.delete(k);   // starší verze téhož souboru
        await c.put(q, copy);
      }).catch(() => {});
    }
    return r;
  }).catch(() => caches.match(q, { ignoreSearch: true }).then((r) => r || Response.error())));
});
