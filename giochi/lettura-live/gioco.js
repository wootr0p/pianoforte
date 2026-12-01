// Lettura live: due note sul pentagramma doppio, una per chiave; si suonano insieme
// sul pianoforte, collegato via MIDI o ascoltato col microfono. Tempo limite per
// esercizio secondo la difficoltà, serie di 20.

import {
  pentagrammaSVG, noteInGioco, nomeNota, posizione, daSigla, grado, midiDi, gradoDaMidi, CHIAVI, MISURE, SCALA_PER_ID,
} from '../../comune/pentagramma.js?v=bfa1973f26';
import {
  impostazioni, salvaImpostazioni, segna, secondi, idNota, noteDi, scegliScala, montaSceltaNote,
} from '../../comune/lettura.js?v=bfa1973f26';
import { createStore } from '../../comune/memoria.js?v=bfa1973f26';
import { playNote, unlockAudio } from '../../comune/suono.js?v=bfa1973f26';
import { apriMidi, midiSupportato } from './midi.js?v=bfa1973f26';
import {
  apriMicrofono, microfonoSupportato, creaRumore, verifica, livello, coppiaAmbigua, SOGLIA_SUONO, forzaNota,
} from './ascolto.js?v=bfa1973f26';

const ESERCIZI = 20;
const DURATE = { facile: 10000, medio: 6000, difficile: 3000 };
const INSIEME = 150; // ms fra il primo e l'ultimo note-on con due note (MIDI)
const insieme = (quante) => INSIEME + 50 * Math.max(0, quante - 2); // con gli accordi un po' di più
const TENUTE = 200; // ms con entrambe le note sopra soglia (microfono)
const CALIBRAZIONE = 2000;
const SILENZIO = 5000;
const PAUSA_GIUSTO = 700;
const PAUSA_SCADUTO = 1300;

const store = createStore('lettura-live/v1', {
  ingresso: midiSupportato() ? 'midi' : 'microfono',
  difficolta: 'facile',
  perMano: 1,
  suono: true,
  stats: {},
});
const dati = store.load();
if (!['midi', 'microfono'].includes(dati.ingresso)) dati.ingresso = 'midi';
if (!DURATE[dati.difficolta]) dati.difficolta = 'facile';
if (![1, 2, 3].includes(dati.perMano)) dati.perMano = 1;
dati.suono = dati.suono !== false;
// col microfono una nota per mano: tante note insieme non si distinguono bene
const notePerMano = () => (dati.ingresso === 'microfono' ? 1 : dati.perMano);
const imp = impostazioni();
const salva = () => store.save(dati);

const $ = (id) => document.getElementById(id);
const els = {
  pronto: $('pronto'),
  gioco: $('gioco'),
  fine: $('fine'),
  foglio: $('foglio'),
  messaggio: $('messaggio'),
  contatore: $('contatore'),
  punti: $('punti'),
  tempo: $('tempo'),
  barraTempo: $('tempo').firstElementChild,
  ascolto: $('ascolto'),
  ascoltoTesto: $('ascolto-testo'),
  livello: $('livello').firstElementChild,
  velo: $('velo'),
  avviso: $('avviso'),
  btnInizia: $('btn-inizia'),
  btnAlternativa: $('btn-alternativa'),
  sheet: $('sheet-impostazioni'),
};

// ---------- Nomi ----------

function nomeMidi(m, conBemolli = false) {
  const g = gradoDaMidi(m);
  if (g != null) return nomeNota(g, imp.nomi);
  return conBemolli ? nomeNota(gradoDaMidi(m + 1), imp.nomi, -1) : nomeNota(gradoDaMidi(m - 1), imp.nomi, 1);
}

// La chiave di una nota suonata, e se la sua armatura ha bemolli (per scrivere i tasti neri).
const chiaveDi = (m) => (m >= 60 ? 'violino' : 'basso');
function bemolliIn(chiave) {
  if (!es || !es.scale) return false;
  const sc = chiave === 'violino' ? es.scale.destra : es.scale.sinistra;
  return Boolean(sc && sc.armatura < 0);
}

// ---------- Schermate ----------

function vedi(quale) {
  els.pronto.hidden = quale !== 'pronto';
  els.gioco.hidden = quale !== 'gioco';
  els.fine.hidden = quale !== 'fine';
}

function velo(titolo, testo, azioni = [], barra = 0) {
  if (!titolo) {
    els.velo.hidden = true;
    return;
  }
  $('velo-titolo').textContent = titolo;
  $('velo-testo').innerHTML = testo + (barra ? `<span class="barra" style="--durata:${barra}ms"><i></i></span>` : '');
  const box = $('velo-azioni');
  box.innerHTML = '';
  for (const a of azioni) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn ${a.primario ? 'btn-primary' : 'btn-quiet'}`;
    b.textContent = a.testo;
    b.addEventListener('click', a.fai);
    box.append(b);
  }
  els.velo.hidden = false;
  box.querySelector('.btn-primary')?.focus();
}

// ---------- Ingressi ----------

let midi = null;
let ingressiMidi = [];
const tenute = new Map(); // nota MIDI → istante del note-on

let mic = null;
let fondo = null;
let calibrazione = null; // { rumore, fine }
let ultimoSuono = 0;

// Suono dei tasti premuti (MIDI), col pedale di risonanza.
const voci = new Map(); // nota → { rilascia }
const sostenute = new Set();
let pedale = false;

function suonaTasto(nota, forza) {
  if (!dati.suono) return;
  voci.get(nota)?.rilascia();
  sostenute.delete(nota);
  voci.set(nota, playNote(nota, { velocity: 0.25 + 0.75 * forza, duration: 5 }));
}

function lasciaTasto(nota) {
  if (pedale) {
    sostenute.add(nota);
    return;
  }
  voci.get(nota)?.rilascia();
  voci.delete(nota);
}

function onPedale(giu) {
  pedale = giu;
  if (giu) return;
  for (const nota of sostenute) {
    if (!tenute.has(nota)) {
      voci.get(nota)?.rilascia();
      voci.delete(nota);
    }
  }
  sostenute.clear();
}

async function preparaIngresso() {
  if (dati.ingresso === 'midi') {
    if (!midi) midi = await apriMidi({ onNota, onIngressi, onPedale });
    ingressiMidi = midi.ingressi();
  } else {
    if (!mic) mic = await apriMicrofono();
    await mic.riprendi();
  }
}

function onIngressi(nomi) {
  ingressiMidi = nomi;
  aggiornaAscolto();
  if (stato === 'gioco' || stato === 'manca-midi') controllaMidiCollegato();
}

function controllaMidiCollegato() {
  if (dati.ingresso !== 'midi') return;
  if (!ingressiMidi.length && stato === 'gioco') {
    stato = 'manca-midi';
    velo('Collega il pianoforte', 'Non vedo nessuna tastiera MIDI. Collega il cavo USB e accendi il pianoforte: riparto da solo.', [
      { testo: 'Ferma', fai: ferma },
    ]);
  } else if (ingressiMidi.length && stato === 'manca-midi') {
    velo(null);
    stato = 'gioco';
    ricominciaEsercizio();
  }
}

function aggiornaAscolto() {
  const m = dati.ingresso === 'microfono';
  els.ascolto.classList.toggle('is-microfono', m);
  els.ascolto.classList.toggle('is-collegato', !m && ingressiMidi.length > 0);
  els.ascoltoTesto.textContent = m
    ? 'Ti ascolto'
    : ingressiMidi.length ? ingressiMidi.join(', ') : 'Nessun pianoforte collegato';
}

// ---------- Serie ed esercizi ----------

let stato = 'pronto'; // pronto | calibrazione | gioco | esito | sordo | manca-midi | fine
let serie = null;
let es = null;
let attesa = null;

function pesoNota(id) {
  const s = dati.stats[id];
  if (!s || !s.viste) return 2.5;
  return 1 + (s.sbagliate / s.viste) * 4 + (s.ultima === 'sbagliata' ? 2 : 0);
}

// Tutte le coppie possibili: una nota per chiave (oggetti { g, alt, id }), quella del
// violino più alta. Col microfono niente coppie ambigue e niente note dell'esercizio prima.
function coppie(bassi, alti, conPrec) {
  const microfono = dati.ingresso === 'microfono';
  const prec = conPrec ? serie && serie.prec : null;
  const out = [];
  for (const b of bassi) {
    for (const t of alti) {
      const mb = midiDi(b.g, b.alt);
      const mt = midiDi(t.g, t.alt);
      if (mt <= mb) continue;
      if (microfono && coppiaAmbigua(mb, mt)) continue;
      if (prec) {
        if (mb === prec.mb && mt === prec.mt) continue;
        // col microfono le note di prima suonano ancora: niente note in comune
        if (microfono && [mb, mt].some((m) => m === prec.mb || m === prec.mt)) continue;
      }
      out.push({ b, t, mb, mt });
    }
  }
  return out;
}

const naturaliDi = (chiave) => noteInGioco(chiave, imp.estensione).map((g) => ({ g, alt: 0, id: idNota(chiave, g) }));

// Con le note in gioco; se non bastano, prima rinuncio a cambiare rispetto
// all'esercizio di prima, poi (solo col microfono) uso le naturali.
function coppieInGioco(scale) {
  const bassi = noteDi('basso', imp, scale.sinistra);
  const alti = noteDi('violino', imp, scale.destra);
  let lista = coppie(bassi, alti, true);
  if (!lista.length) lista = coppie(bassi, alti, false);
  if (!lista.length) lista = coppie(naturaliDi('basso'), naturaliDi('violino'), false);
  return lista;
}

function scegliPesata(lista, peso) {
  const pesi = lista.map(peso);
  let r = Math.random() * pesi.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lista.length; i++) {
    r -= pesi[i];
    if (r <= 0) return lista[i];
  }
  return lista[lista.length - 1];
}

function scegliCoppia(scale) {
  return scegliPesata(coppieInGioco(scale), (c) => pesoNota(c.b.id) + pesoNota(c.t.id));
}

// Accordi di una mano (note { g, alt, id } in ordine): k note su righe e spazi diversi,
// niente seconde (sul pentagramma le teste si toccherebbero), tutte entro un'ottava.
function accordiMano(note, k) {
  const out = [];
  const scelte = [];
  (function prova(da) {
    if (scelte.length === k) {
      out.push([...scelte]);
      return;
    }
    for (let i = da; i < note.length; i++) {
      const { g } = note[i];
      if (scelte.length && g - scelte[scelte.length - 1].g < 2) continue;
      if (scelte.length && g - scelte[0].g > 7) break;
      scelte.push(note[i]);
      prova(i + 1);
      scelte.pop();
    }
  })(0);
  return out;
}

const pesoAccordo = (accordo) => accordo.reduce((a, x) => a + pesoNota(x.id), 0);
const firma = (sinistra, destra) => [...sinistra, ...destra].map((x) => x.id).join(',');
const midiDiNota = (x) => midiDi(x.g, x.alt);

// Un accordo per mano, la destra tutta sopra la sinistra. Con le note scelte; se non
// bastano, prima rinuncio a cambiare rispetto all'esercizio di prima, poi uso tutte le note.
function scegliAccordi(k, scale) {
  const bassi = noteDi('basso', imp, scale.sinistra);
  const alti = noteDi('violino', imp, scale.destra);
  const tentativi = [
    [bassi, alti, true],
    [bassi, alti, false],
    [naturaliDi('basso'), naturaliDi('violino'), false],
  ];
  for (const [bassi, alti, conPrec] of tentativi) {
    const sinistre = accordiMano(bassi, k);
    let destre = accordiMano(alti, k);
    for (let volta = 0; volta < 40 && destre.length; volta++) {
      const destra = scegliPesata(destre, pesoAccordo);
      const sotto = Math.min(...destra.map(midiDiNota));
      const adatte = sinistre.filter((a) => Math.max(...a.map(midiDiNota)) < sotto
        && !(conPrec && serie.prec && serie.prec.firma === firma(a, destra)));
      if (adatte.length) return { sinistra: scegliPesata(adatte, pesoAccordo), destra };
      destre = destre.filter((a) => a !== destra);
    }
  }
  return null;
}

// Le scale dell'esercizio (modo "scale"): stessa per le due mani o diverse; cambiano a
// ogni esercizio o restano per tutta la serie.
function scegliScale(prima) {
  if (imp.fonte !== 'scale') return { sinistra: null, destra: null };
  const destra = scegliScala(imp, prima && prima.destra);
  const sinistra = imp.mani === 'diverse' ? scegliScala(imp, destra) : destra;
  return { sinistra, destra };
}

function nuovaSerie() {
  clearTimeout(attesa);
  serie = { n: 0, giusti: 0, tempi: [], errori: {}, prec: null, scale: null };
  serie.scale = scegliScale(null);
  vedi('gioco');
  aggiornaAscolto();
  if (dati.ingresso === 'microfono' && !fondo) {
    calibra();
    return;
  }
  stato = 'gioco';
  prossimo();
  controllaMidiCollegato();
}

function calibra() {
  stato = 'calibrazione';
  els.foglio.innerHTML = pentagrammaSVG({ chiavi: ['violino', 'basso'], larghezza: 17, ...MISURE[imp.estensione] });
  els.messaggio.textContent = '';
  calibrazione = { rumore: creaRumore(mic.spettro.length), fine: performance.now() + CALIBRAZIONE };
  velo('Silenzio, per favore', 'Due secondi per sentire il rumore della stanza.', [], CALIBRAZIONE);
}

function fineCalibrazione() {
  fondo = calibrazione.rumore.fondo();
  calibrazione = null;
  velo(null);
  stato = 'gioco';
  ultimoSuono = performance.now();
  prossimo();
}

function prossimo() {
  if (serie.n >= ESERCIZI) {
    fine();
    return;
  }
  serie.n++;
  const k = notePerMano();
  const scale = imp.fonte === 'scale' && imp.ruota ? scegliScale(serie.prec && serie.prec.scale) : serie.scale;
  let sinistra;
  let destra;
  const accordi = k > 1 ? scegliAccordi(k, scale) : null;
  if (accordi) {
    ({ sinistra, destra } = accordi);
  } else {
    const c = scegliCoppia(scale);
    sinistra = [c.b];
    destra = [c.t];
  }
  const note = [
    ...sinistra.map((x) => ({ chiave: 'basso', g: x.g, alt: x.alt, id: idNota('basso', x.g, x.alt), m: midiDiNota(x) })),
    ...destra.map((x) => ({ chiave: 'violino', g: x.g, alt: x.alt, id: idNota('violino', x.g, x.alt), m: midiDiNota(x) })),
  ];
  // b, t, mb, mt: la nota più bassa di ogni mano (servono a coppie() e ai test)
  const prec = {
    b: sinistra[0].g, t: destra[0].g, mb: midiDiNota(sinistra[0]), mt: midiDiNota(destra[0]), firma: firma(sinistra, destra), scale,
  };
  serie.prec = prec;
  es = {
    ...prec,
    note,
    sinistra,
    destra,
    durata: DURATE[dati.difficolta],
    rimasto: DURATE[dati.difficolta],
    t0: performance.now(),
    esito: null, // 'giusto' | 'scaduto' | 'saltato'
    sentite: note.map(() => false), // col microfono
    armate: note.map(() => false),
    minimi: note.map(() => Infinity),
    daQuando: null,
    premute: new Set(),
    sbagliate: [], // note MIDI sbagliate da mostrare: { m, fino }
  };
  stato = 'gioco';
  disegna(true);
  dici('');
  aggiornaStato();
}

function ricominciaEsercizio() {
  if (!es) return;
  es.rimasto = es.durata;
  es.t0 = performance.now();
  es.armate = es.note.map(() => false);
  es.minimi = es.note.map(() => Infinity);
  es.daQuando = null;
  ultimoSuono = performance.now();
}

function chiudiEsercizio(esito) {
  if (es.esito) return;
  es.esito = esito;
  stato = 'esito';
  const giusto = esito === 'giusto';
  const tempo = es.durata - es.rimasto;
  if (giusto) {
    serie.giusti++;
    serie.tempi.push(tempo);
    dici('Giusto', 'is-ok');
  } else {
    const nomiDi = (mano) => mano.map((x) => nomeNota(x.g, imp.nomi, x.alt)).join(' ');
    const nomi = es.note.length === 2
      ? `<b>${nomiDi(es.sinistra)}</b> e <b>${nomiDi(es.destra)}</b>`
      : `<b>${nomiDi(es.sinistra)}</b> a sinistra e <b>${nomiDi(es.destra)}</b> a destra`;
    dici(esito === 'scaduto' ? `Tempo scaduto: erano ${nomi}` : `Erano ${nomi}`, 'is-wrong');
  }
  // statistiche per nota: sbagliata se non l'hai suonata (o sentita) in tempo
  es.note.forEach(({ id, m }, i) => {
    const ok = giusto || (dati.ingresso === 'midi' ? es.premute.has(m) : es.sentite[i]);
    segna(dati.stats, id, ok);
    if (!ok) contaErrore(id);
  });
  salva();
  disegna(false);
  aggiornaStato();
  attesa = setTimeout(prossimo, giusto ? PAUSA_GIUSTO : PAUSA_SCADUTO);
}

function contaErrore(id) {
  serie.errori[id] = (serie.errori[id] || 0) + 1;
}

// ---------- MIDI ----------

function onNota({ acceso, nota, t, forza = 0.7 }) {
  if (acceso) suonaTasto(nota, forza);
  else lasciaTasto(nota);
  if (!acceso) {
    tenute.delete(nota);
    if (es) {
      for (const s of es.sbagliate) if (s.m === nota) s.fino = performance.now() + 600;
      if (stato === 'gioco') disegna(false);
    }
    return;
  }
  tenute.set(nota, t);
  if (stato !== 'gioco' || !es || dati.ingresso !== 'midi') return;
  const attese = es.note.map((x) => x.m);
  if (attese.includes(nota)) {
    if (t >= es.t0 - 50) es.premute.add(nota);
    const tempi = attese.map((m) => tenute.get(m));
    if (tempi.every((x) => x != null && x >= es.t0 - 50)) {
      if (Math.max(...tempi) - Math.min(...tempi) <= insieme(attese.length)) {
        chiudiEsercizio('giusto');
        return;
      }
      dici(attese.length > 2 ? 'Suona tutte le note insieme, nello stesso momento' : 'Suonale insieme, nello stesso momento');
    }
  } else {
    es.sbagliate = es.sbagliate.filter((s) => s.m !== nota);
    es.sbagliate.push({ m: nota, fino: Infinity });
    // conta come errore sulla nota attesa più vicina, nella stessa chiave
    const chiave = nota >= 60 ? 'violino' : 'basso';
    const stesse = es.note.filter((x) => x.chiave === chiave);
    const vicina = (stesse.length ? stesse : es.note).reduce((a, x) => (Math.abs(x.m - nota) < Math.abs(a.m - nota) ? x : a));
    contaErrore(vicina.id);
    dici(`Hai suonato <b>${nomeMidi(nota, bemolliIn(chiaveDi(nota)))}</b>: riprova`, 'is-wrong');
  }
  disegna(false);
}

// ---------- Microfono ----------

function ascolta(ora) {
  const spettro = mic.leggi();
  if (stato === 'calibrazione') {
    calibrazione.rumore.aggiungi(spettro);
    if (ora >= calibrazione.fine) fineCalibrazione();
    return;
  }
  if (!fondo) return;
  const liv = livello(spettro, fondo, mic.hzPerBin);
  els.livello.style.transform = `scaleX(${Math.max(0, Math.min(1, liv / 30))})`;
  if (liv >= SOGLIA_SUONO) ultimoSuono = ora;
  if (stato !== 'gioco' || !es) return;

  if (ora - ultimoSuono > SILENZIO) {
    nonTiSento();
    return;
  }
  const presenti = verifica(spettro, fondo, mic.hzPerBin, es.note.map((x) => x.m));
  let cambiate = false;
  presenti.forEach((p, i) => {
    // Conta solo una nota suonata dopo l'inizio dell'esercizio: o prima non c'era, o è
    // salita di colpo (un'armonica di una nota di prima che risuona sta solo calando).
    const forza = forzaNota(spettro, fondo, mic.hzPerBin, es.note[i].m);
    es.minimi[i] = Math.min(es.minimi[i], forza);
    if (!p || forza - es.minimi[i] >= 6) es.armate[i] = true;
    const sentita = es.armate[i] && p;
    if (sentita !== es.sentite[i]) cambiate = true;
    es.sentite[i] = sentita;
  });
  if (es.sentite.every(Boolean)) {
    if (es.daQuando == null) es.daQuando = ora;
    else if (ora - es.daQuando >= TENUTE) {
      chiudiEsercizio('giusto');
      return;
    }
  } else {
    es.daQuando = null;
  }
  if (cambiate) disegna(false);
}

function nonTiSento() {
  stato = 'sordo';
  velo('Non ti sento bene', 'Avvicina il telefono al pianoforte e suona con decisione.', [
    { testo: 'Salta', fai: () => { velo(null); stato = 'gioco'; ultimoSuono = performance.now(); chiudiEsercizio('saltato'); } },
    { testo: 'Riprova', primario: true, fai: () => { velo(null); stato = 'gioco'; ricominciaEsercizio(); } },
  ]);
}

// ---------- Tempo ----------

let ultimo = performance.now();

function tick(ora) {
  const dt = Math.min(100, ora - ultimo);
  ultimo = ora;
  if (mic && dati.ingresso === 'microfono' && (stato === 'gioco' || stato === 'calibrazione' || stato === 'esito')) ascolta(ora);

  if (stato === 'gioco' && es && !es.esito && !els.sheet.open) {
    es.rimasto -= dt;
    if (es.rimasto <= 0) {
      es.rimasto = 0;
      chiudiEsercizio('scaduto');
    }
  }
  if (es) {
    const frazione = Math.max(0, es.rimasto / es.durata);
    els.barraTempo.style.transform = `scaleX(${frazione})`;
    els.tempo.classList.toggle('is-fine', es.rimasto < 1000 && !es.esito);
    // le note sbagliate spariscono un po' dopo che le hai lasciate
    if (es.sbagliate.some((s) => s.fino < ora)) {
      es.sbagliate = es.sbagliate.filter((s) => s.fino >= ora);
      disegna(false);
    }
  }
  requestAnimationFrame(tick);
}

// ---------- Disegno ----------

function disegna(nuovo) {
  if (!es) return;
  const note = [];
  // i nomi accanto alle note solo con una nota per mano: negli accordi stanno nel messaggio
  const nomi = es.esito && es.esito !== 'giusto' && es.note.length === 2;
  es.note.forEach(({ chiave, g, alt, m }, i) => {
    let classe = nuovo ? 'is-new' : '';
    if (es.esito === 'giusto') classe = 'is-ok';
    else if (es.esito) classe = 'is-reveal';
    else if (dati.ingresso === 'midi' ? tenute.has(m) && es.premute.has(m) : es.sentite[i]) classe = 'is-heard';
    note.push({ g, alt, chiave, classe, etichetta: nomi ? nomeNota(g, imp.nomi, alt) : '' });
  });
  const armatura = { violino: es.scale.destra ? es.scale.destra.armatura : 0, basso: es.scale.sinistra ? es.scale.sinistra.armatura : 0 };
  const misure = MISURE[imp.estensione];
  const fuori = Math.floor(2 * (misure.margine - 0.5)); // mezzi spazi disegnabili fuori dal pentagramma
  for (const s of es.sbagliate) {
    const chiave = s.m >= 60 ? 'violino' : 'basso';
    // un tasto nero si scrive coi bemolli se l'armatura ha bemolli, se no coi diesis
    const conBemolli = armatura[chiave] < 0;
    const nero = gradoDaMidi(s.m) == null;
    const g = nero ? gradoDaMidi(conBemolli ? s.m + 1 : s.m - 1) : gradoDaMidi(s.m);
    const alt = nero ? (conBemolli ? -1 : 1) : 0;
    const d = g - CHIAVI[chiave].riga;
    if (d < -fuori || d > 8 + fuori) continue; // troppo lontana dal pentagramma: basta il messaggio
    note.push({ g, alt, chiave, classe: 'is-wrong', dx: alt ? 4.6 : 3.4 }); // col segno, un po' più in là
  }
  els.foglio.innerHTML = pentagrammaSVG({ chiavi: ['violino', 'basso'], note, armatura, larghezza: 17, ...misure });
}

function dici(html, classe = '') {
  els.messaggio.className = `message ${classe}`;
  els.messaggio.innerHTML = html;
}

function aggiornaStato() {
  els.contatore.textContent = `Esercizio ${serie.n} di ${ESERCIZI}`;
  els.punti.textContent = `${serie.giusti} ${serie.giusti === 1 ? 'giusto' : 'giusti'}`;
}

// ---------- Fine ----------

function fine() {
  stato = 'fine';
  es = null;
  vedi('fine');
  $('fine-titolo').innerHTML = `${serie.giusti} su ${ESERCIZI}<small>${giudizio(serie.giusti)}</small>`;
  const media = serie.tempi.reduce((a, b) => a + b, 0) / Math.max(1, serie.tempi.length);
  $('fine-tempo').textContent = serie.tempi.length
    ? `Tempo medio per suonare ogni esercizio: ${secondi(media)}`
    : 'Nessun esercizio finito in tempo.';
  const sbagliate = Object.entries(serie.errori).sort((a, b) => b[1] - a[1]).slice(0, 3);
  $('fine-sbagliate-titolo').hidden = !sbagliate.length;
  $('fine-sbagliate').innerHTML = sbagliate.length
    ? sbagliate.map(([id, volte]) => {
      const [chiave, sig] = id.split(':');
      const { g, alt } = daSigla(sig);
      return `
        <li>
          <div class="carta">${pentagrammaSVG({ chiavi: [chiave], note: [{ g, alt, chiave, classe: 'is-reveal' }], larghezza: 10 })}</div>
          <div><b>${nomeNota(g, imp.nomi, alt)}</b><span>${posizione(g, chiave)} in ${CHIAVI[chiave].nome}${volte > 1 ? `, ${volte} volte` : ''}</span></div>
        </li>`;
    }).join('')
    : '<li><span class="nessuna">Nessuna nota sbagliata.</span></li>';
  $('btn-ancora').focus();
}

function giudizio(giusti) {
  if (giusti === ESERCIZI) return 'Tutti giusti.';
  if (giusti >= 17) return 'Quasi tutti giusti.';
  if (giusti >= 12) return 'Ci sei quasi.';
  return dati.difficolta === 'facile' ? 'Ripassa le note guida e riprova.' : 'Prova una difficoltà più bassa.';
}

function ferma() {
  clearTimeout(attesa);
  velo(null);
  stato = 'pronto';
  es = null;
  vedi('pronto');
}

// ---------- Prima di cominciare ----------

function avviso(testo, alternativa) {
  els.avviso.hidden = !testo;
  els.avviso.textContent = testo || '';
  els.btnAlternativa.hidden = !alternativa;
  if (alternativa) {
    els.btnAlternativa.textContent = alternativa === 'midi' ? 'Usa il MIDI' : 'Usa il microfono';
    els.btnAlternativa.dataset.ingresso = alternativa;
  }
}

function notaIngresso() {
  const testo = dati.ingresso === 'midi'
    ? (midiSupportato()
      ? 'Il pianoforte collegato col cavo USB, per esempio il P\u2011515.'
      : 'Questo browser non legge il MIDI: su iPhone e iPad non si può. Usa il microfono.')
    : 'Telefono vicino al pianoforte, in una stanza silenziosa.';
  $('nota-ingresso').textContent = testo;
}

// Note per mano e suono dei tasti valgono col MIDI; col microfono una nota per mano.
function aggiornaOpzioniMidi() {
  const microfono = dati.ingresso === 'microfono';
  document.querySelectorAll('input[name="perMano"]').forEach((r) => {
    r.checked = Number(r.value) === notePerMano();
    r.disabled = microfono && r.value !== '1';
  });
  $('nota-per-mano').textContent = microfono
    ? 'Col microfono una nota per mano: tante note insieme non le distinguo. Per gli accordi usa il MIDI.'
    : 'Con 2 o 3 note ti eserciti a leggere gli accordi.';
  $('riga-suono').hidden = microfono;
}

function scegliIngresso(valore) {
  dati.ingresso = valore;
  salva();
  document.querySelectorAll('input[name="ingresso"]').forEach((r) => { r.checked = r.value === valore; });
  notaIngresso();
  aggiornaOpzioniMidi();
  avviso(null);
  if (valore === 'microfono') fondo = null; // nuova calibrazione alla prossima partenza
}

async function inizia() {
  if (dati.ingresso === 'midi' && dati.suono) unlockAudio(); // su iPhone l'audio parte solo da un tocco
  avviso(null);
  els.btnInizia.disabled = true;
  els.btnInizia.textContent = 'Un momento…';
  try {
    await preparaIngresso();
  } catch (e) {
    mostraErrore(e.codice);
    return;
  } finally {
    els.btnInizia.disabled = false;
    els.btnInizia.textContent = 'Inizia';
  }
  if (dati.ingresso === 'microfono') fondo = null; // ogni partenza ricomincia dal silenzio
  nuovaSerie();
}

function mostraErrore(codice) {
  const midiOk = midiSupportato();
  const micOk = microfonoSupportato();
  if (dati.ingresso === 'midi') {
    if (codice === 'non-supportato') {
      avviso('Questo browser non legge il MIDI: su iPhone e iPad non si può. Su Android e sul computer usa Chrome o Edge, oppure il microfono.', micOk && 'microfono');
    } else {
      avviso('Il browser non mi ha dato accesso al MIDI. Consentilo dalle impostazioni del sito e tocca di nuovo Inizia, oppure usa il microfono.', micOk && 'microfono');
    }
  } else if (codice === 'negato') {
    avviso('Il microfono è bloccato. Riattivalo dalle impostazioni del sito (di solito il lucchetto accanto all’indirizzo) e tocca di nuovo Inizia.', midiOk && 'midi');
  } else {
    avviso('Non trovo un microfono su questo dispositivo.', midiOk && 'midi');
  }
}

document.querySelectorAll('input[name="ingresso"]').forEach((r) => {
  r.addEventListener('change', () => scegliIngresso(r.value));
});
document.querySelectorAll('input[name="perMano"]').forEach((r) => {
  r.addEventListener('change', () => {
    dati.perMano = Number(r.value);
    salva();
  });
});
const interruttoreSuono = document.querySelector('input[name="suono"]');
interruttoreSuono.checked = dati.suono;
interruttoreSuono.addEventListener('change', () => {
  dati.suono = interruttoreSuono.checked;
  salva();
  if (dati.suono) unlockAudio();
  else for (const v of voci.values()) v.rilascia();
});

document.querySelectorAll('input[name="difficolta"]').forEach((r) => {
  r.checked = r.value === dati.difficolta;
  r.addEventListener('change', () => {
    dati.difficolta = r.value;
    salva();
  });
});

els.btnInizia.addEventListener('click', inizia);
els.btnAlternativa.addEventListener('click', () => {
  scegliIngresso(els.btnAlternativa.dataset.ingresso);
  inizia();
});
$('btn-ferma').addEventListener('click', ferma);
$('btn-ancora').addEventListener('click', () => {
  stato = 'gioco';
  nuovaSerie();
});
$('btn-cambia').addEventListener('click', ferma);

// ---------- Impostazioni ----------

const form = els.sheet.querySelector('form');

// Note in gioco: la stessa scelta di Riconosci la nota.
const scelta = montaSceltaNote({ box: $('scelta-note'), avviso: $('scelta-avviso'), imp, onCambia: avvisoMicrofono, mani: true });

// Col microfono alcune coppie non si distinguono: se con le note scelte non ne resta nessuna, lo dico.
function avvisoMicrofono() {
  if (dati.ingresso !== 'microfono') return;
  const prova = imp.fonte === 'scale'
    ? imp.scale.every((id) => !coppie(noteDi('basso', imp, SCALA_PER_ID[id]), noteDi('violino', imp, SCALA_PER_ID[id]), false).length)
    : !coppie(noteDi('basso', imp), noteDi('violino', imp), false).length;
  if (prova) {
    $('scelta-avviso').textContent = 'Col microfono queste note non bastano per fare coppie distinguibili: finché non ne accendi altre uso tutte le note.';
  }
}

const firmaNote = () => JSON.stringify([imp.estensione, imp.fonte, imp.escluse, imp.alterate, imp.scale, imp.ruota, imp.mani]);
let primaDelleImpostazioni = '';

$('btn-impostazioni').addEventListener('click', () => {
  form.nomi.value = imp.nomi;
  form.estensione.value = imp.estensione;
  $('scelta-avviso').textContent = '';
  scelta.disegna();
  avvisoMicrofono();
  primaDelleImpostazioni = firmaNote();
  els.sheet.showModal();
});

// Se le note in gioco sono cambiate a metà serie, ne parte una nuova.
els.sheet.addEventListener('close', () => {
  if (firmaNote() === primaDelleImpostazioni) return;
  if (['gioco', 'esito', 'sordo'].includes(stato)) nuovaSerie();
});
els.sheet.addEventListener('click', (e) => {
  if (e.target === els.sheet) els.sheet.close();
});
form.addEventListener('change', (e) => {
  if (e.target.name === 'nomi') {
    imp.nomi = e.target.value;
    if (es) disegna(false);
  } else if (e.target.name === 'estensione') {
    imp.estensione = e.target.value;
    disegnaAnteprima();
    scelta.disegna();
    avvisoMicrofono();
  }
  salvaImpostazioni(imp);
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && mic) mic.riprendi();
});

// ---------- Via ----------

function disegnaAnteprima() {
  $('anteprima').innerHTML = pentagrammaSVG({
    chiavi: ['violino', 'basso'],
    note: [{ g: grado('C3'), chiave: 'basso' }, { g: grado('E4'), chiave: 'violino' }],
    larghezza: 13,
  });
}

scegliIngresso(dati.ingresso);
disegnaAnteprima();
vedi('pronto');
aggiornaAscolto();
requestAnimationFrame(tick);

window.__live = {
  get stato() { return stato; },
  get es() { return es; },
  get serie() { return serie; },
  get fondo() { return fondo; },
};

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('../../sw.js').catch(() => {});
}
