// Riconosci la nota: una nota sul pentagramma, tocchi il suo nome (o, con diesis e
// bemolli in gioco, il suo tasto su un'ottava di tastiera).
// Serie di 20 note; le sbagliate tornano più avanti nella stessa serie.

import {
  pentagrammaSVG, nomeNota, nomiNote, posizione, midiDi, daSigla, CHIAVI, MISURE,
} from '../../comune/pentagramma.js?v=bfa1973f26';
import {
  impostazioni, salvaImpostazioni, scegliPesato, segna, secondi, noteDi, conAlterazioni, scegliScala,
  montaSceltaNote,
} from '../../comune/lettura.js?v=bfa1973f26';
import { createStore } from '../../comune/memoria.js?v=bfa1973f26';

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
const classeDi = (m) => ((m % 12) + 12) % 12;
const pcDi = (voce) => classeDi(midiDi(voce.g, voce.alt));

// ---------- Note in gioco ----------

function voci(scala) {
  const chiavi = dati.modo === 'miste' ? ['violino', 'basso'] : [dati.modo];
  return chiavi.flatMap((chiave) => noteDi(chiave, imp, scala));
}

// ---------- Serie ----------

let serie = null;
let nota = null; // { voce, scala, t0, risposta }
let attesa = null;
let dodici = false; // risposta su un'ottava di tastiera (con diesis e bemolli)

function nuovaSerie() {
  clearTimeout(attesa);
  serie = { n: 0, giuste: 0, tempi: [], errori: {}, ritorni: [], prec: null, scala: null };
  if (imp.fonte === 'scale') serie.scala = scegliScala(imp, null);
  creaTasti();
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
  // mai lo stesso tasto due volte di fila
  const stessa = (v) => prec && midiDi(v.g, v.alt) === midiDi(prec.voce.g, prec.voce.alt);

  // la scala di questa nota: cambia a ogni nota, o resta per tutta la serie
  let scala = null;
  if (imp.fonte === 'scale') scala = imp.ruota ? scegliScala(imp, prec && prec.scala) : serie.scala;

  // prima le note sbagliate che devono tornare (se sono ancora in gioco)
  const inGioco = (r) => (imp.fonte === 'scale'
    ? Boolean(r.scala) && imp.scale.includes(r.scala.id)
    : !r.scala && voci(null).some((v) => v.id === r.voce.id));
  const i = serie.ritorni.findIndex((r) => r.da <= serie.n && !stessa(r.voce) && inGioco(r));
  const scelta = i >= 0
    ? serie.ritorni.splice(i, 1)[0]
    : { voce: scegliPesato(voci(scala), dati.stats, stessa), scala };
  serie.prec = scelta;
  nota = { voce: scelta.voce, scala: scelta.scala, t0: performance.now(), risposta: null };
  disegna(true);
  els.messaggio.textContent = '';
  els.messaggio.className = 'message';
  aggiornaTasti();
  aggiornaStato();
}

function rispondi(pc) {
  if (!nota || nota.risposta != null) return;
  const giusta = pc === pcDi(nota.voce);
  nota.risposta = pc;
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
    if (da > serie.n) serie.ritorni.push({ voce: nota.voce, scala: nota.scala, da });
    const { g, alt, chiave } = nota.voce;
    els.messaggio.className = 'message is-wrong';
    els.messaggio.innerHTML = `Era <b>${nomeNota(g, imp.nomi, alt)}</b>, ${posizione(g, chiave)}`;
  }
  disegna(false);
  aggiornaTasti();
  aggiornaStato();
  attesa = setTimeout(prossima, giusta ? PAUSA_GIUSTA : PAUSA_SBAGLIATA);
}

// ---------- Disegno ----------

function disegna(nuova) {
  const { voce, risposta, scala } = nota;
  let classe = nuova ? 'is-new' : '';
  let etichetta = '';
  if (risposta != null) {
    const giusta = risposta === pcDi(voce);
    classe = giusta ? 'is-ok' : 'is-wrong';
    if (!giusta) etichetta = nomeNota(voce.g, imp.nomi, voce.alt);
  }
  els.foglio.innerHTML = pentagrammaSVG({
    chiavi: [voce.chiave],
    note: [{ g: voce.g, alt: voce.alt, chiave: voce.chiave, classe, etichetta }],
    armatura: scala ? scala.armatura : 0,
    larghezza: 13,
    titolo: `Una nota in ${CHIAVI[voce.chiave].nome}`,
    margine: MISURE[imp.estensione].margine,
  });
}

// Sette tasti bianchi, o un'ottava intera coi tasti neri quando ci sono diesis e bemolli.
const BIANCHI = [0, 2, 4, 5, 7, 9, 11];
const NERI = [[1, 1], [3, 2], [6, 4], [8, 5], [10, 6]]; // [classe, dopo quanti tasti bianchi]

function creaTasti() {
  dodici = conAlterazioni(imp);
  const nomi = nomiNote(imp.nomi);
  const bianchi = BIANCHI.map((pc, l) => `<button class="tasto" type="button" data-pc="${pc}">${nomi[l]}</button>`).join('');
  const neri = dodici
    ? NERI.map(([pc, dopo]) => `<button class="tasto nero" type="button" data-pc="${pc}" style="--dopo:${dopo}" aria-label="${nomi[dopo - 1]}♯ o ${nomi[dopo]}♭"></button>`).join('')
    : '';
  els.risposte.classList.toggle('dodici', dodici);
  els.risposte.innerHTML = bianchi + neri;
}

function aggiornaTasti() {
  const fatta = nota && nota.risposta != null;
  for (const b of els.risposte.children) {
    const pc = Number(b.dataset.pc);
    b.disabled = fatta;
    b.classList.toggle('is-ok', fatta && pc === pcDi(nota.voce));
    b.classList.toggle('is-wrong', fatta && pc === nota.risposta && pc !== pcDi(nota.voce));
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
      const { g, alt } = daSigla(sig);
      return `
        <li>
          <div class="carta">${pentagrammaSVG({ chiavi: [chiave], note: [{ g, alt, chiave, classe: 'is-reveal' }], larghezza: 10 })}</div>
          <div><b>${nomeNota(g, imp.nomi, alt)}</b><span>${posizione(g, chiave)} in ${CHIAVI[chiave].nome}${volte > 1 ? `, sbagliata ${volte} volte` : ''}</span></div>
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
  if (b) rispondi(Number(b.dataset.pc));
});

// Dalla tastiera del computer: lettere o numeri per le naturali; con l'ottava intera,
// la fila centrale come una tastiera (A = Do, W = Do♯, S = Re…).
const LETTERE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11, 1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11 };
const PIANO = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11 };
document.addEventListener('keydown', (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || els.sheet.open) return;
  const k = e.key.toLowerCase();
  const mappa = dodici ? PIANO : LETTERE;
  if (k in mappa && !els.gioco.hidden) {
    e.preventDefault();
    rispondi(mappa[k]);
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

// Note in gioco: la stessa scelta vale per tutti i giochi di lettura.
const scelta = montaSceltaNote({ box: $('scelta-note'), avviso: $('scelta-avviso'), imp });

// Se alla chiusura le note in gioco sono cambiate, riparte una serie nuova.
const firmaNote = () => JSON.stringify([imp.estensione, imp.fonte, imp.escluse, imp.alterate, imp.scale, imp.ruota]);
let primaDelleImpostazioni = '';

$('btn-impostazioni').addEventListener('click', () => {
  form.nomi.value = imp.nomi;
  form.estensione.value = imp.estensione;
  $('scelta-avviso').textContent = '';
  scelta.disegna();
  primaDelleImpostazioni = firmaNote();
  els.sheet.showModal();
});

els.sheet.addEventListener('close', () => {
  if (firmaNote() !== primaDelleImpostazioni && els.fine.hidden) nuovaSerie();
});

els.sheet.addEventListener('click', (e) => {
  if (e.target === els.sheet) els.sheet.close();
});

form.addEventListener('change', (e) => {
  if (e.target.name === 'nomi') {
    imp.nomi = e.target.value;
    creaTasti();
    aggiornaTasti();
    scelta.disegna();
    if (nota) disegna(false);
  } else if (e.target.name === 'estensione') {
    imp.estensione = e.target.value;
    scelta.disegna();
  } else {
    return;
  }
  salvaImpostazioni(imp);
});

// ---------- Via ----------

nuovaSerie();

window.__lettura = { get serie() { return serie; }, get nota() { return nota; }, get dodici() { return dodici; } };

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('../../sw.js').catch(() => {});
}
