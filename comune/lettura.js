// Pezzi comuni ai giochi di lettura delle note: impostazioni condivise (nomi delle
// note, estensione, note in gioco), la scelta delle note sul pentagramma e
// la scelta pesata.

import { createStore } from './memoria.js';
import {
  noteInGioco, sigla, nomeNota, posizione, pentagrammaSVG, CHIAVI, MISURE, ESTENSIONI_NOME,
} from './pentagramma.js';

const store = createStore('lettura/v1', { nomi: 'it', estensione: null, tagli: false, escluse: null });

export const MINIMO = 2; // note accese per chiave, almeno

export function impostazioni() {
  const s = store.load();
  if (!['it', 'en'].includes(s.nomi)) s.nomi = 'it';
  // prima c'era solo l'interruttore "Tagli addizionali"
  if (!ESTENSIONI_NOME.includes(s.estensione)) s.estensione = s.tagli ? 'tagli' : 'base';
  delete s.tagli;
  if (!Array.isArray(s.escluse)) {
    // prima la scelta stava solo in Riconosci la nota: la porto qui
    const vecchie = createStore('riconosci-la-nota/v1', {}).load().escluse;
    s.escluse = Array.isArray(vecchie) ? vecchie : [];
  }
  return s;
}

export function salvaImpostazioni(s) {
  store.save({ nomi: s.nomi, estensione: s.estensione, escluse: s.escluse });
}

export const idNota = (chiave, g) => `${chiave}:${sigla(g)}`;
const spenta = (imp, chiave, g) => imp.escluse.includes(idNota(chiave, g));

// Le note accese di una chiave; se ne restano meno di MINIMO, tutte.
export function noteAccese(chiave, imp) {
  const tutte = noteInGioco(chiave, imp.estensione);
  const accese = tutte.filter((g) => !spenta(imp, chiave, g));
  return accese.length >= MINIMO ? accese : tutte;
}

// ---------- Note in gioco: un pentagramma per chiave, una nota per colonna ----------

const PASSO = 2.6; // spazi fra una nota e l'altra
const NOMI_CHIAVE = { violino: 'Chiave di violino', basso: 'Chiave di basso' };
const suRiga = (chiave, g) => (g - CHIAVI[chiave].riga) % 2 === 0;

/**
 * Disegna nel box la scelta delle note: si toccano per spegnerle o riaccenderle.
 * La scelta vale per tutti i giochi di lettura. onCambia() dopo ogni modifica.
 */
export function montaSceltaNote({ box, avviso, imp, onCambia = () => {} }) {
  function disegna(fuoco) {
    box.innerHTML = ['violino', 'basso'].map((chiave) => {
      const note = noteInGioco(chiave, imp.estensione);
      // al massimo 9 note per pentagramma, perché restino facili da toccare
      const righe = Math.ceil(note.length / 9);
      const perRiga = Math.ceil(note.length / righe);
      const gruppi = Array.from({ length: righe }, (_, r) => note.slice(r * perRiga, (r + 1) * perRiga));
      const pentagrammi = gruppi.map((gruppo) => {
        const disegnate = gruppo.map((g, i) => {
          const id = idNota(chiave, g);
          const accesa = !spenta(imp, chiave, g);
          return {
            g,
            chiave,
            dx: -1.6 + i * PASSO,
            classe: accesa ? '' : 'is-off',
            tocco: { id, attiva: accesa, passo: PASSO, etichetta: `${nomeNota(g, imp.nomi)}, ${posizione(g, chiave)}` },
          };
        });
        return `<div class="carta scelta-pg">${pentagrammaSVG({
          chiavi: [chiave], note: disegnate, larghezza: 6.2 + gruppo.length * PASSO, titolo: `Note in ${CHIAVI[chiave].nome}`,
          margine: MISURE[imp.estensione].margine,
        })}</div>`;
      }).join('');
      const accese = note.filter((g) => !spenta(imp, chiave, g)).length;
      return `
        <div class="scelta-chiave" data-chiave="${chiave}">
          <div class="scelta-testa">
            <h4>${NOMI_CHIAVE[chiave]}</h4>
            <div class="scelta-rapide">
              <button type="button" data-fai="tutte">Tutte</button>
              <button type="button" data-fai="righe">Righe</button>
              <button type="button" data-fai="spazi">Spazi</button>
            </div>
          </div>
          ${pentagrammi}
          <p class="scelta-conta">${accese < MINIMO ? `Meno di ${MINIMO} note accese: escono tutte.` : `${accese} note su ${note.length}`}</p>
        </div>`;
    }).join('');
    if (fuoco) box.querySelector(`[data-id="${fuoco}"]`)?.focus();
  }

  function salvaECambia(fuoco) {
    salvaImpostazioni(imp);
    disegna(fuoco);
    onCambia();
  }

  function cambia(id) {
    const chiave = id.split(':')[0];
    const accese = noteInGioco(chiave, imp.estensione).filter((g) => !spenta(imp, chiave, g)).length;
    const eraSpenta = imp.escluse.includes(id);
    if (!eraSpenta && accese <= MINIMO) {
      avviso.textContent = `Lascia accese almeno ${MINIMO} note per chiave.`;
      return;
    }
    avviso.textContent = '';
    imp.escluse = eraSpenta ? imp.escluse.filter((x) => x !== id) : [...imp.escluse, id];
    salvaECambia(id);
  }

  function rapida(chiave, fai) {
    const via = new Set();
    for (const g of noteInGioco(chiave, 'tastiera')) {
      const tieni = fai === 'tutte' || (fai === 'righe' ? suRiga(chiave, g) : !suRiga(chiave, g));
      if (!tieni) via.add(idNota(chiave, g));
    }
    imp.escluse = [...imp.escluse.filter((id) => !id.startsWith(`${chiave}:`)), ...via];
    avviso.textContent = '';
    salvaECambia();
  }

  box.addEventListener('click', (e) => {
    const tocco = e.target.closest('.pg-tocco');
    if (tocco) {
      cambia(tocco.dataset.id);
      return;
    }
    const bottone = e.target.closest('[data-fai]');
    if (bottone) rapida(bottone.closest('.scelta-chiave').dataset.chiave, bottone.dataset.fai);
  });

  box.addEventListener('keydown', (e) => {
    const tocco = e.target.closest && e.target.closest('.pg-tocco');
    if (tocco && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      cambia(tocco.dataset.id);
    }
  });

  return { disegna };
}

// Le note sbagliate di recente, o mai viste, escono più spesso.
export function scegliPesato(voci, stats, escludi = () => false) {
  const pool = voci.filter((v) => !escludi(v));
  const lista = pool.length ? pool : voci;
  const pesi = lista.map((v) => {
    const s = stats[v.id];
    if (!s || !s.viste) return 2.5;
    return 1 + (s.sbagliate / s.viste) * 4 + (s.ultima === 'sbagliata' ? 2 : 0);
  });
  let r = Math.random() * pesi.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lista.length; i++) {
    r -= pesi[i];
    if (r <= 0) return lista[i];
  }
  return lista[lista.length - 1];
}

export function segna(stats, id, giusta) {
  const s = stats[id] || (stats[id] = { viste: 0, sbagliate: 0, ultima: null });
  s.viste++;
  if (!giusta) s.sbagliate++;
  s.ultima = giusta ? 'giusta' : 'sbagliata';
}

const fmt1 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
export const secondi = (ms) => `${fmt1.format(ms / 1000)} s`;
