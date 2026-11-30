// Riconosci la nota: una nota sul pentagramma, tocchi il suo nome.
// Serie di 20 note; le sbagliate tornano più avanti nella stessa serie.

import {
  pentagrammaSVG, nomeNota, nomiNote, posizione, lettera, grado, CHIAVI, MISURE,
} from '../../comune/pentagramma.js';
import {
  impostazioni, salvaImpostazioni, scegliPesato, segna, secondi, idNota, noteAccese, montaSceltaNote,
} from '../../comune/lettura.js';
import { createStore } from '../../comune/memoria.js';

const NOTE_PER_SERIE = 20;
const PAUSA_GIUSTA = 500;
const PAUSA_SBAGLIATA = 1600;

const store = createStore('riconosci-la-nota/v1', { modo: 'violino', stats: {} });
const dati = store.load();
if (!['violino', 'basso', 'miste'].includes(dati.modo)) dati.modo = 'violino';
const imp = impostazioni();

const $ = (id) => document.getElementById(id);
const els = {
  gioco: $('gioco'),
  fine: $('fine'),
  foglio: $('foglio'),
  messaggio: $('messaggio'),
  risposte: $('risposte'),
  contatore: $('contatore'),
  punti: $('punti'),
  sheet: $('sheet-impostazioni'),
};

const salva = () => store.save(dati);

// ---------- Note in gioco ----------

function voci() {
  const chiavi = dati.modo === 'miste' ? ['violino', 'basso'] : [dati.modo];
  return chiavi.flatMap((chiave) => noteAccese(chiave, imp).map((g) => ({ id: idNota(chiave, g), chiave, g })));
}

// ---------- Serie ----------

let serie = null;
let nota = null; // { voce, t0, risposta }
let attesa = null;

function nuovaSerie() {
  clearTimeout(attesa);
  serie = { n: 0, giuste: 0, tempi: [], errori: {}, ritorni: [], prec: null };
  els.fine.hidden = true;
  els.gioco.hidden = false;
  prossima();
}

function prossima() {
  if (serie.n >= NOTE_PER_SERIE) {
    fine();
    return;
  }
  serie.n++;
  const prec = serie.prec;
  const stessa = (v) => prec && v.g === prec.g; // mai la stessa nota due volte di fila
  let voce = null;
  const inGioco = new Set(voci().map((v) => v.id));
  const i = serie.ritorni.findIndex((r) => r.da <= serie.n && !stessa(r.voce) && inGioco.has(r.voce.id));
  if (i >= 0) {
    voce = serie.ritorni.splice(i, 1)[0].voce;
  } else {
    voce = scegliPesato(voci(), dati.stats, stessa);
  }
  serie.prec = voce;
  nota = { voce, t0: performance.now(), risposta: null };
  disegna(true);
  els.messaggio.textContent = '';
  els.messaggio.className = 'message';
  aggiornaTasti();
  aggiornaStato();
}

function rispondi(l) {
  if (!nota || nota.risposta != null) return;
  const giusta = l === lettera(nota.voce.g);
  nota.risposta = l;
  serie.tempi.push(performance.now() - nota.t0);
  segna(dati.stats, nota.voce.id, giusta);
  salva();

  if (giusta) {
    serie.giuste++;
    els.messaggio.className = 'message is-ok';
    els.messaggio.textContent = 'Giusto';
  } else {
    serie.errori[nota.voce.id] = (serie.errori[nota.voce.id] || 0) + 1;
    // torna fra 3–5 note, se la serie è ancora lunga abbastanza
    const da = Math.min(serie.n + 3 + Math.floor(Math.random() * 3), NOTE_PER_SERIE);
    if (da > serie.n) serie.ritorni.push({ voce: nota.voce, da });
    els.messaggio.className = 'message is-wrong';
    els.messaggio.innerHTML = `Era <b>${nomeNota(nota.voce.g, imp.nomi)}</b>, ${posizione(nota.voce.g, nota.voce.chiave)}`;
  }
  disegna(false);
  aggiornaTasti();
  aggiornaStato();
  attesa = setTimeout(prossima, giusta ? PAUSA_GIUSTA : PAUSA_SBAGLIATA);
}

// ---------- Disegno ----------

function disegna(nuova) {
  const { voce, risposta } = nota;
  let classe = nuova ? 'is-new' : '';
  let etichetta = '';
  if (risposta != null) {
    const giusta = risposta === lettera(voce.g);
    classe = giusta ? 'is-ok' : 'is-wrong';
    if (!giusta) etichetta = nomeNota(voce.g, imp.nomi);
  }
  els.foglio.innerHTML = pentagrammaSVG({
    chiavi: [voce.chiave],
    note: [{ g: voce.g, chiave: voce.chiave, classe, etichetta }],
    larghezza: 13,
    titolo: `Una nota in ${CHIAVI[voce.chiave].nome}`,
    margine: MISURE[imp.estensione].margine,
  });
}

function creaTasti() {
  els.risposte.innerHTML = nomiNote(imp.nomi)
    .map((nome, l) => `<button class="tasto" type="button" data-l="${l}">${nome}</button>`)
    .join('');
}

function aggiornaTasti() {
  const fatta = nota && nota.risposta != null;
  for (const b of els.risposte.children) {
    const l = Number(b.dataset.l);
    b.disabled = fatta;
    b.classList.toggle('is-ok', fatta && l === lettera(nota.voce.g));
    b.classList.toggle('is-wrong', fatta && l === nota.risposta && l !== lettera(nota.voce.g));
  }
}

function aggiornaStato() {
  els.contatore.textContent = `Nota ${serie.n} di ${NOTE_PER_SERIE}`;
  els.punti.textContent = `${serie.giuste} ${serie.giuste === 1 ? 'giusta' : 'giuste'}`;
}

// ---------- Fine della serie ----------

function fine() {
  nota = null;
  els.gioco.hidden = true;
  els.fine.hidden = false;
  const media = serie.tempi.reduce((a, b) => a + b, 0) / Math.max(1, serie.tempi.length);
  $('fine-titolo').innerHTML = `${serie.giuste} su ${NOTE_PER_SERIE}<small>${giudizio(serie.giuste)}</small>`;
  $('fine-tempo').textContent = `Tempo medio di risposta: ${secondi(media)}`;

  const sbagliate = Object.entries(serie.errori).sort((a, b) => b[1] - a[1]).slice(0, 3);
  $('fine-sbagliate-titolo').hidden = !sbagliate.length;
  $('fine-sbagliate').innerHTML = sbagliate.length
    ? sbagliate.map(([id, volte]) => {
      const [chiave, sig] = id.split(':');
      const g = grado(sig);
      return `
        <li>
          <div class="carta">${pentagrammaSVG({ chiavi: [chiave], note: [{ g, chiave, classe: 'is-reveal' }], larghezza: 10 })}</div>
          <div><b>${nomeNota(g, imp.nomi)}</b><span>${posizione(g, chiave)} in ${CHIAVI[chiave].nome}${volte > 1 ? `, sbagliata ${volte} volte` : ''}</span></div>
        </li>`;
    }).join('')
    : '<li><span class="nessuna">Nessuna nota sbagliata.</span></li>';
  $('btn-ancora').focus();
}

function giudizio(giuste) {
  if (giuste === NOTE_PER_SERIE) return 'Tutte giuste.';
  if (giuste >= 17) return 'Quasi tutte giuste.';
  if (giuste >= 12) return 'Ci sei quasi: rifai una serie.';
  return 'Ripassa le tre note guida e riprova.';
}

// ---------- Comandi ----------

els.risposte.addEventListener('click', (e) => {
  const b = e.target.closest('.tasto');
  if (b) rispondi(Number(b.dataset.l));
});

const TASTI = { c: 0, d: 1, e: 2, f: 3, g: 4, a: 5, b: 6, 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6 };
document.addEventListener('keydown', (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || els.sheet.open) return;
  const k = e.key.toLowerCase();
  if (k in TASTI && !els.gioco.hidden) {
    e.preventDefault();
    rispondi(TASTI[k]);
  } else if (k === 'enter' && !els.fine.hidden && !(e.target instanceof HTMLButtonElement)) {
    nuovaSerie();
  }
});

$('btn-ancora').addEventListener('click', nuovaSerie);

document.querySelectorAll('input[name="modo"]').forEach((r) => {
  r.checked = r.value === dati.modo;
  r.addEventListener('change', () => {
    dati.modo = r.value;
    salva();
    nuovaSerie();
  });
});

// ---------- Impostazioni ----------

const form = els.sheet.querySelector('form');

$('btn-impostazioni').addEventListener('click', () => {
  form.nomi.value = imp.nomi;
  form.estensione.value = imp.estensione;
  $('scelta-avviso').textContent = '';
  disegnaScelta();
  primaDelleImpostazioni = firmaNote();
  els.sheet.showModal();
});

// Se alla chiusura le note in gioco sono cambiate, riparte una serie nuova.
const firmaNote = () => voci().map((v) => v.id).join(' ');
let primaDelleImpostazioni = '';
els.sheet.addEventListener('close', () => {
  if (firmaNote() !== primaDelleImpostazioni && els.fine.hidden) nuovaSerie();
});

// Note in gioco: la stessa scelta vale per tutti i giochi di lettura.
const scelta = montaSceltaNote({ box: $('scelta-note'), avviso: $('scelta-avviso'), imp });
const disegnaScelta = (fuoco) => scelta.disegna(fuoco);

els.sheet.addEventListener('click', (e) => {
  if (e.target === els.sheet) els.sheet.close();
});

form.addEventListener('change', (e) => {
  if (e.target.name === 'nomi') {
    imp.nomi = e.target.value;
    creaTasti();
    aggiornaTasti();
    if (nota) disegna(false);
  } else if (e.target.name === 'estensione') {
    imp.estensione = e.target.value;
    disegnaScelta();
  }
  salvaImpostazioni(imp);
});

// ---------- Via ----------

creaTasti();
nuovaSerie();

window.__lettura = { get serie() { return serie; }, get nota() { return nota; } };

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('../../sw.js').catch(() => {});
}
