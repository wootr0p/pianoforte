// Service worker del sito pubblicato.
//
// Le pagine libere (lettura delle note) arrivano dalla rete, e ne tengo una copia per
// usarle anche offline. Le pagine dell'area riservata, dopo la password, arrivano dalla
// copia decifrata salvata sul dispositivo. A ogni pagina aperta (al massimo una volta al
// minuto) controllo se è uscita una versione nuova dell'area riservata: se sì la scarico
// e la decifro con la chiave salvata. Se la password è cambiata, la chiave non vale più
// e l'area riservata richiede la password.

importScripts('apri.js');

const DALLA_RETE = new Set(['sito.bin', 'versione.json', 'sw.js', 'apri.js', 'accesso.js']);
const LIBERE = 'gp-libere-1';
const INTERVALLO_CONTROLLI = 60 * 1000;

let stato = null;
let ultimoControllo = 0;
let clientiVecchi = new Set(); // pagine aperte quando la password è cambiata

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  // via le cache di versioni vecchie di questo service worker (non quelle della chiave)
  const nomi = await caches.keys();
  await Promise.all(nomi.filter((n) => n.startsWith('gp-libere-') && n !== LIBERE).map((n) => caches.delete(n)));
  await self.clients.claim();
})()));
self.addEventListener('message', (event) => {
  if (event.data === 'rileggi') stato = null;
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const base = self.registration.scope;
  if (req.method !== 'GET' || !req.url.startsWith(base)) return;
  const url = new URL(req.url);
  let percorso = url.pathname.slice(new URL(base).pathname.length);
  try {
    percorso = decodeURIComponent(percorso);
  } catch { /* lascio com'è */ }
  if (DALLA_RETE.has(percorso)) return;
  event.respondWith(servi(event, req, url, percorso, base));
});

async function servi(event, req, url, percorso, base) {
  const navigazione = req.mode === 'navigate';
  if (navigazione || !stato) stato = await GP.leggi().catch(() => null);
  const aperta = stato && !stato.revocato;
  if (navigazione && aperta) event.waitUntil(controlla(base));
  if (navigazione && stato && stato.revocato) event.waitUntil(pulisciRevocata());

  // Area riservata: dalla copia decifrata. Se la password è cambiata, la copia serve
  // solo a finire di caricare le pagine già aperte, non a quelle nuove.
  const usaCopia = aperta || (stato && stato.revocato && !navigazione && clientiVecchi.has(event.clientId));
  if (usaCopia) {
    const chiave = percorso === '' || percorso.endsWith('/') ? percorso + 'index.html' : percorso;
    const salvata = await caches.match(new URL(chiave, base).href, { cacheName: stato.cache });
    if (salvata) return salvata;
    // "giochi/armature" senza barra finale: come fa GitHub Pages, rimando a "giochi/armature/"
    if (navigazione && !/\.[^/]+$/.test(percorso)
      && await caches.match(new URL(percorso + '/index.html', base).href, { cacheName: stato.cache })) {
      return Response.redirect(new URL(percorso + '/' + url.search, base).href, 302);
    }
  }

  // Pagine libere: prima la rete (chiedendo al server se sono cambiate, perché la cache
  // del browser può tenere per qualche minuto i file di prima), poi la copia.
  try {
    const risposta = navigazione
      ? await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
      : await fetch(req, { cache: 'no-cache' });
    if (risposta.ok && risposta.type === 'basic') {
      const copia = risposta.clone();
      event.waitUntil(caches.open(LIBERE).then((c) => c.put(req, copia)).catch(() => {}));
    }
    return risposta;
  } catch (e) {
    const salvata = await caches.match(req, { cacheName: LIBERE, ignoreSearch: navigazione });
    if (salvata) return salvata;
    throw e;
  }
}

async function controlla(base) {
  const ora = Date.now();
  if (ora - ultimoControllo < INTERVALLO_CONTROLLI) return;
  ultimoControllo = ora;
  try {
    if (await GP.aggiorna(base) === 'uscito') {
      clientiVecchi = new Set((await self.clients.matchAll({ includeUncontrolled: true })).map((c) => c.id));
    }
  } catch { /* offline o pubblicazione in corso: riprovo alla prossima pagina */ }
  stato = null;
}

// Password cambiata: quando le pagine aperte prima sono chiuse, cancello la copia vecchia.
async function pulisciRevocata() {
  const aperte = (await self.clients.matchAll({ includeUncontrolled: true })).map((c) => c.id);
  if (aperte.some((id) => clientiVecchi.has(id))) return;
  clientiVecchi = new Set();
  await GP.esci().catch(() => {});
  stato = null;
}
