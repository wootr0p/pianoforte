// Pezzi comuni ai giochi di lettura delle note: impostazioni condivise (nomi delle
// note, estensione, note in gioco), la scelta delle note e la scelta pesata.
//
// Le note in gioco si scelgono in due modi:
//  - "note": si accendono una per una sul pentagramma: le naturali (almeno due per
//    chiave) e i diesis e bemolli che si conoscono già;
//  - "scale": si scelgono le scale maggiori; le note escono dalla scala, con l'armatura
//    in chiave. La scala può cambiare a ogni esercizio, e in Lettura live le due mani
//    possono avere la stessa scala o scale diverse.

import { createStore } from './memoria.js?v=bfa1973f26';
import {
  noteInGioco, sigla, nomeNota, posizione, pentagrammaSVG, lettera, altInArmatura,
  CHIAVI, MISURE, ESTENSIONI_NOME, SCALE, SCALA_PER_ID, nomeScala, segniScala,
} from './pentagramma.js?v=bfa1973f26';

const store = createStore('lettura/v1', {
  nomi: 'it',
  estensione: null,
  tagli: false,
  escluse: null,
  alterate: [],
  fonte: 'note',
  scale: ['C'],
  ruota: true,
  mani: 'stessa',
});

export const MINIMO = 2; // note naturali accese per chiave, almeno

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
  if (!Array.isArray(s.alterate)) s.alterate = [];
  if (!['note', 'scale'].includes(s.fonte)) s.fonte = 'note';
  s.scale = (Array.isArray(s.scale) ? s.scale : []).filter((id) => SCALA_PER_ID[id]);
  if (!s.scale.length) s.scale = ['C'];
  s.ruota = s.ruota !== false;
  if (!['stessa', 'diverse'].includes(s.mani)) s.mani = 'stessa';
  return s;
}

export function salvaImpostazioni(s) {
  store.save({
    nomi: s.nomi,
    estensione: s.estensione,
    escluse: s.escluse,
    alterate: s.alterate,
    fonte: s.fonte,
    scale: s.scale,
    ruota: s.ruota,
    mani: s.mani,
  });
}

export const idNota = (chiave, g, alt = 0) => `${chiave}:${sigla(g, alt)}`;
const nota = (chiave, g, alt = 0) => ({ chiave, g, alt, id: idNota(chiave, g, alt) });
const spenta = (imp, chiave, g) => imp.escluse.includes(idNota(chiave, g));

// Diesis solo dove c'è un tasto nero sopra (non Mi e Si), bemolli dove ce n'è uno sotto (non Do e Fa).
const CON_DIESIS = [0, 1, 3, 4, 5];
const CON_BEMOLLE = [1, 2, 4, 5, 6];
const alterabili = (chiave, estensione, alt) => noteInGioco(chiave, estensione)
  .filter((g) => (alt === 1 ? CON_DIESIS : CON_BEMOLLE).includes(lettera(g)));

// Modo "note": le naturali accese (se ne restano meno di MINIMO, tutte) e le alterate accese.
export function noteAccese(chiave, imp) {
  const tutte = noteInGioco(chiave, imp.estensione);
  const naturali = tutte.filter((g) => !spenta(imp, chiave, g));
  const alterate = [1, -1].flatMap((alt) => alterabili(chiave, imp.estensione, alt)
    .filter((g) => imp.alterate.includes(idNota(chiave, g, alt)))
    .map((g) => nota(chiave, g, alt)));
  return [...(naturali.length >= MINIMO ? naturali : tutte).map((g) => nota(chiave, g)), ...alterate]
    .sort((a, b) => a.g - b.g || a.alt - b.alt);
}

// Modo "scale": tutte le note della scala nell'estensione scelta.
export function noteDellaScala(chiave, scala, imp) {
  return noteInGioco(chiave, imp.estensione).map((g) => nota(chiave, g, altInArmatura(scala.armatura, lettera(g))));
}

// Le note di una chiave secondo il modo scelto (scala serve solo nel modo "scale").
export const noteDi = (chiave, imp, scala) => (imp.fonte === 'scale' ? noteDellaScala(chiave, scala, imp) : noteAccese(chiave, imp));

// Ci sono diesis o bemolli in gioco?
export function conAlterazioni(imp) {
  if (imp.fonte === 'scale') return imp.scale.some((id) => SCALA_PER_ID[id].armatura !== 0);
  return ['violino', 'basso'].some((c) => noteAccese(c, imp).some((x) => x.alt !== 0));
}

// Una delle scale scelte, se si può diversa da quella di prima.
export function scegliScala(imp, prima) {
  const scelte = imp.scale.map((id) => SCALA_PER_ID[id]);
  const altre = scelte.filter((sc) => sc !== prima);
  const lista = altre.length ? altre : scelte;
  return lista[Math.floor(Math.random() * lista.length)];
}

// ---------- Note in gioco: la scelta nelle impostazioni ----------

const PASSO = 2.6; // spazi fra una nota e l'altra
const NOMI_CHIAVE = { violino: 'Chiave di violino', basso: 'Chiave di basso' };
const suRiga = (chiave, g) => (g - CHIAVI[chiave].riga) % 2 === 0;
const LIVELLI = [
  { id: 'naturali', alt: 0, nome: 'Naturali' },
  { id: 'diesis', alt: 1, nome: 'Diesis ♯' },
  { id: 'bemolli', alt: -1, nome: 'Bemolli ♭' },
];

/**
 * Disegna nel box la scelta delle note in gioco. La scelta vale per tutti i giochi
 * di lettura. mani: mostra anche "stessa scala / scale diverse" (Lettura live).
 * onCambia() dopo ogni modifica.
 */
export function montaSceltaNote({ box, avviso, imp, onCambia = () => {}, mani = false }) {
  let livello = 'naturali';

  const accesa = (chiave, g, alt) => (alt === 0 ? !spenta(imp, chiave, g) : imp.alterate.includes(idNota(chiave, g, alt)));

  function pentagrammiDi(chiave, alt) {
    const note = alt === 0 ? noteInGioco(chiave, imp.estensione) : alterabili(chiave, imp.estensione, alt);
    // al massimo 9 note per pentagramma, perché restino facili da toccare
    const righe = Math.ceil(note.length / 9);
    const perRiga = Math.ceil(note.length / righe);
    const gruppi = Array.from({ length: righe }, (_, r) => note.slice(r * perRiga, (r + 1) * perRiga));
    return gruppi.map((gruppo) => {
      const disegnate = gruppo.map((g, i) => {
        const on = accesa(chiave, g, alt);
        return {
          g,
          alt,
          chiave,
          dx: -1.6 + i * PASSO,
          classe: on ? '' : 'is-off',
          tocco: { id: idNota(chiave, g, alt), attiva: on, passo: PASSO, etichetta: `${nomeNota(g, imp.nomi, alt)}, ${posizione(g, chiave)}` },
        };
      });
      return `<div class="carta scelta-pg">${pentagrammaSVG({
        chiavi: [chiave], note: disegnate, larghezza: 6.2 + gruppo.length * PASSO + (alt ? 1 : 0),
        titolo: `Note in ${CHIAVI[chiave].nome}`, margine: MISURE[imp.estensione].margine,
      })}</div>`;
    }).join('');
  }

  function sezioneNote() {
    const lv = LIVELLI.find((l) => l.id === livello);
    const schede = `
      <div class="segmented segmented-wide scelta-livello" role="radiogroup" aria-label="Quali note mostrare">
        ${LIVELLI.map((l) => `<label><input type="radio" name="scelta-livello" value="${l.id}" ${l.id === livello ? 'checked' : ''}><span>${l.nome}</span></label>`).join('')}
      </div>`;
    const chiavi = ['violino', 'basso'].map((chiave) => {
      const rapide = lv.alt === 0
        ? '<button type="button" data-fai="tutte">Tutte</button><button type="button" data-fai="righe">Righe</button><button type="button" data-fai="spazi">Spazi</button>'
        : '<button type="button" data-fai="tutte">Tutti</button><button type="button" data-fai="nessuna">Nessuno</button>';
      const note = lv.alt === 0 ? noteInGioco(chiave, imp.estensione) : alterabili(chiave, imp.estensione, lv.alt);
      const on = note.filter((g) => accesa(chiave, g, lv.alt)).length;
      let conta = `${on} note su ${note.length}`;
      if (lv.alt === 0 && on < MINIMO) conta = `Meno di ${MINIMO} note accese: escono tutte.`;
      if (lv.alt !== 0) conta = on ? `${on} ${lv.alt === 1 ? 'diesis' : 'bemolli'} su ${note.length}` : `Nessun ${lv.alt === 1 ? 'diesis' : 'bemolle'}: tocca quelli che conosci.`;
      return `
        <div class="scelta-chiave" data-chiave="${chiave}">
          <div class="scelta-testa">
            <h4>${NOMI_CHIAVE[chiave]}</h4>
            <div class="scelta-rapide">${rapide}</div>
          </div>
          ${pentagrammiDi(chiave, lv.alt)}
          <p class="scelta-conta">${conta}</p>
        </div>`;
    }).join('');
    return schede + chiavi;
  }

  function sezioneScale() {
    const chip = SCALE.map((sc) => {
      const su = imp.scale.includes(sc.id);
      return `<button type="button" class="scala-chip" data-scala="${sc.id}" aria-pressed="${su}">
        <b>${nomeScala(sc, imp.nomi)}</b><small>${segniScala(sc)}</small></button>`;
    }).join('');
    return `
      <p class="scelta-spiega">Le note escono dalle scale maggiori che scegli, con l’armatura in chiave.</p>
      <div class="scale-chip" role="group" aria-label="Scale">${chip}</div>
      <label class="setting">
        <span class="setting-text"><span>Cambia scala a ogni esercizio</span><small>Spento: una scala per tutta la serie</small></span>
        <input type="checkbox" class="switch" role="switch" name="scelta-ruota" ${imp.ruota ? 'checked' : ''}>
      </label>
      ${mani ? `
      <div class="setting setting-stacked">
        <span class="setting-text"><span id="lbl-mani">Le due mani</span></span>
        <div class="segmented segmented-wide" role="radiogroup" aria-labelledby="lbl-mani">
          <label><input type="radio" name="scelta-mani" value="stessa" ${imp.mani === 'stessa' ? 'checked' : ''}><span>Stessa scala</span></label>
          <label><input type="radio" name="scelta-mani" value="diverse" ${imp.mani === 'diverse' ? 'checked' : ''}><span>Scale diverse</span></label>
        </div>
      </div>` : ''}`;
  }

  function disegna(fuoco) {
    box.innerHTML = `
      <div class="segmented segmented-wide scelta-fonte" role="radiogroup" aria-label="Come scegliere le note">
        <label><input type="radio" name="scelta-fonte" value="note" ${imp.fonte === 'note' ? 'checked' : ''}><span>Note scelte</span></label>
        <label><input type="radio" name="scelta-fonte" value="scale" ${imp.fonte === 'scale' ? 'checked' : ''}><span>Scale</span></label>
      </div>
      ${imp.fonte === 'scale' ? sezioneScale() : sezioneNote()}`;
    if (fuoco) box.querySelector(`[data-id="${fuoco}"], [data-scala="${fuoco}"]`)?.focus();
  }

  function salvaECambia(fuoco) {
    salvaImpostazioni(imp);
    disegna(fuoco);
    onCambia();
  }

  function cambia(id) {
    const [chiave, sig] = id.split(':');
    const alterata = /[#b]/.test(sig);
    if (alterata) {
      imp.alterate = imp.alterate.includes(id) ? imp.alterate.filter((x) => x !== id) : [...imp.alterate, id];
    } else {
      const accese = noteInGioco(chiave, imp.estensione).filter((g) => !spenta(imp, chiave, g)).length;
      const eraSpenta = imp.escluse.includes(id);
      if (!eraSpenta && accese <= MINIMO) {
        avviso.textContent = `Lascia accese almeno ${MINIMO} note naturali per chiave.`;
        return;
      }
      imp.escluse = eraSpenta ? imp.escluse.filter((x) => x !== id) : [...imp.escluse, id];
    }
    avviso.textContent = '';
    salvaECambia(id);
  }

  function rapida(chiave, fai) {
    const lv = LIVELLI.find((l) => l.id === livello);
    if (lv.alt === 0) {
      const via = new Set();
      for (const g of noteInGioco(chiave, 'tastiera')) {
        const tieni = fai === 'tutte' || (fai === 'righe' ? suRiga(chiave, g) : !suRiga(chiave, g));
        if (!tieni) via.add(idNota(chiave, g));
      }
      imp.escluse = [...imp.escluse.filter((id) => !id.startsWith(`${chiave}:`)), ...via];
    } else {
      const stesse = alterabili(chiave, 'tastiera', lv.alt).map((g) => idNota(chiave, g, lv.alt));
      const altre = imp.alterate.filter((id) => !stesse.includes(id));
      imp.alterate = fai === 'tutte' ? [...altre, ...stesse] : altre;
    }
    avviso.textContent = '';
    salvaECambia();
  }

  function cambiaScala(id) {
    if (imp.scale.includes(id)) {
      if (imp.scale.length === 1) {
        avviso.textContent = 'Lascia almeno una scala.';
        return;
      }
      imp.scale = imp.scale.filter((x) => x !== id);
    } else {
      imp.scale = SCALE.map((sc) => sc.id).filter((x) => x === id || imp.scale.includes(x));
    }
    avviso.textContent = '';
    salvaECambia(id);
  }

  box.addEventListener('click', (e) => {
    const tocco = e.target.closest('.pg-tocco');
    if (tocco) {
      cambia(tocco.dataset.id);
      return;
    }
    const scala = e.target.closest('[data-scala]');
    if (scala) {
      cambiaScala(scala.dataset.scala);
      return;
    }
    const bottone = e.target.closest('[data-fai]');
    if (bottone) rapida(bottone.closest('.scelta-chiave').dataset.chiave, bottone.dataset.fai);
  });

  box.addEventListener('change', (e) => {
    const { name, value, checked } = e.target;
    if (name === 'scelta-fonte') {
      imp.fonte = value;
      avviso.textContent = '';
      salvaECambia();
    } else if (name === 'scelta-livello') {
      livello = value;
      avviso.textContent = '';
      disegna();
    } else if (name === 'scelta-ruota') {
      imp.ruota = checked;
      salvaImpostazioni(imp);
      onCambia();
    } else if (name === 'scelta-mani') {
      imp.mani = value;
      salvaImpostazioni(imp);
      onCambia();
    }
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
