// Lettura live: due note sul pentagramma doppio, una per chiave; si suonano insieme
// sul pianoforte, collegato via MIDI o ascoltato col microfono. Tempo limite per
// esercizio secondo la difficoltà, serie di 20.

import {
  pentagrammaSVG, noteInGioco, nomeNota, posizione, grado, midiDi, gradoDaMidi, CHIAVI,
} from '../../comune/pentagramma.js';
import {
  impostazioni, salvaImpostazioni, segna, secondi, idNota, noteAccese, montaSceltaNote,
} from '../../comune/lettura.js';
import { createStore } from '../../comune/memoria.js';
import { apriMidi, midiSupportato } from './midi.js';
import {
  apriMicrofono, microfonoSupportato, creaRumore, verifica, livello, coppiaAmbigua, SOGLIA_SUONO,
} from './ascolto.js';

const ESERCIZI = 20;
const DURATE = { facile: 10000, medio: 6000, difficile: 3000 };
const INSIEME = 150; // ms fra i due note-on (MIDI)
const TENUTE = 200; // ms con entrambe le note sopra soglia (microfono)
const CALIBRAZIONE = 2000;
const SILENZIO = 5000;
const PAUSA_GIUSTO = 700;
const PAUSA_SCADUTO = 1300;

const store = createStore('lettura-live/v1', {
  ingresso: midiSupportato() ? 'midi' : 'microfono',
  difficolta: 'facile',
  stats: {},
});
const dati = store.load();
if (!['midi', 'microfono'].includes(dati.ingresso)) dati.ingresso = 'midi';
if (!DURATE[dati.difficolta]) dati.difficolta = 'facile';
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

const NERI = { 1: 0, 3: 1, 6: 3, 8: 4, 10: 5 }; // tasto nero → lettera sotto
function nomeMidi(m) {
  const g = gradoDaMidi(m);
  if (g != null) return nomeNota(g, imp.nomi);
  return `${nomeNota(NERI[((m % 12) + 12) % 12], imp.nomi)}♯`;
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

async function preparaIngresso() {
  if (dati.ingresso === 'midi') {
    if (!midi) midi = await apriMidi({ onNota, onIngressi });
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

// Tutte le coppie possibili: una nota per chiave, quella del violino più alta.
// Col microfono niente coppie ambigue e niente note dell'esercizio prima.
function coppie(bassi, alti, conPrec) {
  const microfono = dati.ingresso === 'microfono';
  const prec = conPrec ? serie && serie.prec : null;
  const out = [];
  for (const b of bassi) {
    for (const t of alti) {
      const mb = midiDi(b);
      const mt = midiDi(t);
      if (mt <= mb) continue;
      if (microfono && coppiaAmbigua(mb, mt)) continue;
      if (prec) {
        if (b === prec.b && t === prec.t) continue;
        // col microfono le note di prima suonano ancora: niente note in comune
        if (microfono && [mb, mt].some((m) => m === prec.mb || m === prec.mt)) continue;
      }
      out.push({ b, t, mb, mt });
    }
  }
  return out;
}

// Con le note scelte; se non bastano, prima rinuncio a cambiare rispetto
// all'esercizio di prima, poi (solo col microfono) uso tutte le note.
function coppieInGioco() {
  const bassi = noteAccese('basso', imp);
  const alti = noteAccese('violino', imp);
  let lista = coppie(bassi, alti, true);
  if (!lista.length) lista = coppie(bassi, alti, false);
  if (!lista.length) lista = coppie(noteInGioco('basso', imp.tagli), noteInGioco('violino', imp.tagli), false);
  return lista;
}

function scegliCoppia() {
  const lista = coppieInGioco().map((c) => ({ ...c, peso: pesoNota(idNota('basso', c.b)) + pesoNota(idNota('violino', c.t)) }));
  let r = Math.random() * lista.reduce((a, c) => a + c.peso, 0);
  for (const c of lista) {
    r -= c.peso;
    if (r <= 0) return c;
  }
  return lista[lista.length - 1];
}

function nuovaSerie() {
  clearTimeout(attesa);
  serie = { n: 0, giusti: 0, tempi: [], errori: {}, prec: null };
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
  els.foglio.innerHTML = pentagrammaSVG({ chiavi: ['violino', 'basso'], larghezza: 17 });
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
  const c = scegliCoppia();
  serie.prec = c;
  es = {
    ...c,
    durata: DURATE[dati.difficolta],
    rimasto: DURATE[dati.difficolta],
    t0: performance.now(),
    esito: null, // 'giusto' | 'scaduto' | 'saltato'
    sentite: [false, false], // [basso, violino]
    armate: [false, false],
    daQuando: null,
    premute: new Set(),
    sbagliate: [], // note MIDI sbagliate da mostrare: { m, fino }
    insieme: false,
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
  es.armate = [false, false];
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
    const nomi = `<b>${nomeNota(es.b, imp.nomi)}</b> e <b>${nomeNota(es.t, imp.nomi)}</b>`;
    dici(esito === 'scaduto' ? `Tempo scaduto: erano ${nomi}` : `Erano ${nomi}`, 'is-wrong');
  }
  // statistiche per nota: sbagliata se non l'hai suonata (o sentita) in tempo
  const prese = dati.ingresso === 'midi'
    ? [es.premute.has(es.mb), es.premute.has(es.mt)]
    : es.sentite;
  [['basso', es.b], ['violino', es.t]].forEach(([chiave, g], i) => {
    const ok = giusto || prese[i];
    segna(dati.stats, idNota(chiave, g), ok);
    if (!ok) contaErrore(chiave, g);
  });
  salva();
  disegna(false);
  aggiornaStato();
  attesa = setTimeout(prossimo, giusto ? PAUSA_GIUSTO : PAUSA_SCADUTO);
}

function contaErrore(chiave, g) {
  const id = idNota(chiave, g);
  serie.errori[id] = (serie.errori[id] || 0) + 1;
}

// ---------- MIDI ----------

function onNota({ acceso, nota, t }) {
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
  const attese = [es.mb, es.mt];
  if (attese.includes(nota)) {
    if (t >= es.t0 - 50) es.premute.add(nota);
    const tb = tenute.get(es.mb);
    const tt = tenute.get(es.mt);
    if (tb != null && tt != null && tb >= es.t0 - 50 && tt >= es.t0 - 50) {
      if (Math.abs(tb - tt) <= INSIEME) {
        chiudiEsercizio('giusto');
        return;
      }
      dici('Suonale insieme, nello stesso momento');
    }
  } else {
    es.sbagliate = es.sbagliate.filter((s) => s.m !== nota);
    es.sbagliate.push({ m: nota, fino: Infinity });
    // conta come errore sulla nota attesa della stessa chiave
    if (nota >= 60) contaErrore('violino', es.t);
    else contaErrore('basso', es.b);
    dici(`Hai suonato <b>${nomeMidi(nota)}</b>: riprova`, 'is-wrong');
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
  const presenti = verifica(spettro, fondo, mic.hzPerBin, [es.mb, es.mt]);
  let cambiate = false;
  presenti.forEach((p, i) => {
    if (!p) es.armate[i] = true; // conta solo una nota che arriva dopo l'inizio dell'esercizio
    const sentita = es.armate[i] && p;
    if (sentita !== es.sentite[i]) cambiate = true;
    es.sentite[i] = sentita;
  });
  if (es.sentite[0] && es.sentite[1]) {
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
  const nomi = es.esito && es.esito !== 'giusto';
  [['basso', es.b, es.mb], ['violino', es.t, es.mt]].forEach(([chiave, g, m], i) => {
    let classe = nuovo ? 'is-new' : '';
    if (es.esito === 'giusto') classe = 'is-ok';
    else if (es.esito) classe = 'is-reveal';
    else if (dati.ingresso === 'midi' ? tenute.has(m) && es.premute.has(m) : es.sentite[i]) classe = 'is-heard';
    note.push({ g, chiave, classe, etichetta: nomi ? nomeNota(g, imp.nomi) : '' });
  });
  for (const s of es.sbagliate) {
    const chiave = s.m >= 60 ? 'violino' : 'basso';
    const nero = gradoDaMidi(s.m) == null;
    const g = gradoDaMidi(nero ? s.m - 1 : s.m);
    const d = g - CHIAVI[chiave].riga;
    if (d < -7 || d > 15) continue; // troppo lontana dal pentagramma: basta il messaggio
    note.push({ g, chiave, classe: 'is-wrong', dx: 3.4, diesis: nero });
  }
  els.foglio.innerHTML = pentagrammaSVG({ chiavi: ['violino', 'basso'], note, larghezza: 17 });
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
    ? `Tempo medio per suonarle: ${secondi(media)}`
    : 'Nessun esercizio finito in tempo.';
  const sbagliate = Object.entries(serie.errori).sort((a, b) => b[1] - a[1]).slice(0, 3);
  $('fine-sbagliate-titolo').hidden = !sbagliate.length;
  $('fine-sbagliate').innerHTML = sbagliate.length
    ? sbagliate.map(([id, volte]) => {
      const [chiave, sig] = id.split(':');
      const g = grado(sig);
      return `
        <li>
          <div class="carta">${pentagrammaSVG({ chiavi: [chiave], note: [{ g, chiave, classe: 'is-reveal' }], larghezza: 10 })}</div>
          <div><b>${nomeNota(g, imp.nomi)}</b><span>${posizione(g, chiave)} in ${CHIAVI[chiave].nome}${volte > 1 ? `, ${volte} volte` : ''}</span></div>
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

function scegliIngresso(valore) {
  dati.ingresso = valore;
  salva();
  document.querySelectorAll('input[name="ingresso"]').forEach((r) => { r.checked = r.value === valore; });
  notaIngresso();
  avviso(null);
  if (valore === 'microfono') fondo = null; // nuova calibrazione alla prossima partenza
}

async function inizia() {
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
const scelta = montaSceltaNote({ box: $('scelta-note'), avviso: $('scelta-avviso'), imp, onCambia: avvisoMicrofono });

// Col microfono alcune coppie non si distinguono: se con le note scelte non ne resta nessuna, lo dico.
function avvisoMicrofono() {
  if (dati.ingresso !== 'microfono') return;
  if (!coppie(noteAccese('basso', imp), noteAccese('violino', imp), false).length) {
    $('scelta-avviso').textContent = 'Col microfono queste note non bastano per fare coppie distinguibili: finché non ne accendi altre uso tutte le note.';
  }
}

const firmaNote = () => `${imp.tagli} ${noteAccese('basso', imp).join()} ${noteAccese('violino', imp).join()}`;
let primaDelleImpostazioni = '';

$('btn-impostazioni').addEventListener('click', () => {
  form.nomi.value = imp.nomi;
  form.tagli.checked = imp.tagli;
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
  } else if (e.target.name === 'tagli') {
    imp.tagli = e.target.checked;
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
