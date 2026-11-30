// Ingresso dal microfono: non riconosce le note da zero, controlla che nel suono
// ci siano le due note attese, ottava compresa.
//
// Per ogni nota attesa (frequenza f) guardo i picchi dello spettro:
//  - la fondamentale f deve esserci; per le note gravi (sotto i 140 Hz), che dal
//    microfono del telefono si sentono poco, bastano la 2ª e la 3ª armonica insieme;
//  - l'ottava sotto non deve esserci: se suoni la nota un'ottava più in basso compaiono
//    anche 1,5·f e 2,5·f (la sua 3ª e 5ª armonica), che la nota giusta non ha.
// Un picco che è un'armonica dell'altra nota attesa non conta né a favore né contro.
// Le coppie in cui una nota è un'armonica dell'altra non si possono distinguere: il
// gioco non le propone (vedi coppiaAmbigua).

export const microfonoSupportato = () => Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

const SOGLIA = 16; // dB sopra il rumore di fondo
const SOGLIA_OTTAVA_SOTTO = 12; // basta meno per dire che c'è l'ottava sotto
const RILIEVO = 10; // dB sopra lo spettro intorno al picco
export const SOGLIA_SUONO = 6; // dB di energia in più rispetto al silenzio: "c'è un suono"
const CENT = 45; // tolleranza di intonazione

export const frequenza = (m) => 440 * 2 ** ((m - 69) / 12);
const cent = (a, b) => 1200 * Math.log2(a / b);

function errore(codice) {
  const e = new Error(codice);
  e.codice = codice;
  return e;
}

// Intervalli (in semitoni) da evitare col microfono: la nota alta coincide con
// un'armonica di quella bassa, o lo fa la stessa nota un'ottava sotto.
const ARMONICHE = [12, 19, 24, 28, 31, 34, 36];
const VIETATI = new Set([0, ...ARMONICHE, ...ARMONICHE.map((i) => i + 12)]);

export function coppiaAmbigua(bassa, alta) {
  const i = alta - bassa;
  if (VIETATI.has(i)) return true;
  // quinta sopra una nota grave: la 2ª armonica dell'alta copre la 3ª della bassa
  return i === 7 && frequenza(bassa) < 140;
}

export async function apriMicrofono() {
  if (!microfonoSupportato()) throw errore('non-supportato');
  let flusso;
  try {
    flusso = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (e) {
    throw errore(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'negato' : 'nessuno');
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
  const sorgente = ctx.createMediaStreamSource(flusso);
  const analisi = ctx.createAnalyser();
  analisi.fftSize = 16384;
  analisi.smoothingTimeConstant = 0.2;
  analisi.minDecibels = -130;
  analisi.maxDecibels = 0;
  sorgente.connect(analisi);
  // collegato a un volume zero, così il browser lo fa lavorare anche senza uscita
  const muto = ctx.createGain();
  muto.gain.value = 0;
  analisi.connect(muto).connect(ctx.destination);

  const spettro = new Float32Array(analisi.frequencyBinCount);
  return {
    hzPerBin: ctx.sampleRate / analisi.fftSize,
    spettro,
    leggi() {
      analisi.getFloatFrequencyData(spettro);
      return spettro;
    },
    async riprendi() {
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
    },
    chiudi() {
      flusso.getTracks().forEach((t) => t.stop());
      ctx.close().catch(() => {});
    },
  };
}

// Rumore di fondo: media dello spettro su qualche secondo di silenzio.
export function creaRumore(n) {
  const somma = new Float64Array(n);
  let quanti = 0;
  return {
    aggiungi(spettro) {
      for (let k = 0; k < n; k++) somma[k] += Math.max(spettro[k], -130);
      quanti++;
    },
    fondo() {
      const out = new Float32Array(n);
      for (let k = 0; k < n; k++) out[k] = quanti ? somma[k] / quanti : -130;
      return out;
    },
  };
}

// Il picco vicino a f (entro CENT): quanti dB sopra il rumore, o -Infinity se non c'è.
export function picco(spettro, fondo, hzPerBin, f) {
  const k0 = f / hzPerBin;
  const da = Math.max(1, Math.floor(k0 * 2 ** (-CENT / 1200)) - 1);
  const a = Math.min(spettro.length - 2, Math.ceil(k0 * 2 ** (CENT / 1200)) + 1);
  if (da >= a) return -Infinity;
  let kMax = da;
  for (let k = da + 1; k <= a; k++) if (spettro[k] > spettro[kMax]) kMax = k;
  const [s0, s1, s2] = [spettro[kMax - 1], spettro[kMax], spettro[kMax + 1]];
  if (s1 < s0 || s1 < s2) return -Infinity; // non è un picco: sale verso una nota vicina
  const d = s0 - 2 * s1 + s2;
  const p = d < 0 ? (0.5 * (s0 - s2)) / d : 0;
  if (Math.abs(cent((kMax + p) * hzPerBin, f)) > CENT) return -Infinity;
  // deve spiccare sullo spettro intorno (fuori dal lobo del picco), non solo sul rumore di fondo
  let somma = 0;
  let quanti = 0;
  for (let d = 5; d <= 14; d++) {
    for (const k of [kMax - d, kMax + d]) {
      if (k > 0 && k < spettro.length) {
        somma += spettro[k];
        quanti++;
      }
    }
  }
  if (quanti && s1 - somma / quanti < RILIEVO) return -Infinity;
  return s1 - fondo[kMax];
}

// Quanta energia c'è fra 55 e 2500 Hz rispetto al silenzio misurato, in dB.
export function livello(spettro, fondo, hzPerBin) {
  let suono = 0;
  let silenzio = 0;
  const a = Math.min(spettro.length - 1, Math.ceil(2500 / hzPerBin));
  for (let k = Math.floor(55 / hzPerBin); k <= a; k++) {
    suono += 10 ** (spettro[k] / 10);
    silenzio += 10 ** (fondo[k] / 10);
  }
  return 10 * Math.log10(suono / silenzio);
}

// Quanto si sente una nota (dB sopra il rumore): la fondamentale, o per le note gravi
// la più debole fra 2ª e 3ª armonica. 0 se non si sente.
export function forzaNota(spettro, fondo, hzPerBin, m) {
  const f = frequenza(m);
  const db = (x) => picco(spettro, fondo, hzPerBin, x);
  const v = Math.max(db(f), f < 140 ? Math.min(db(2 * f), db(3 * f)) : -Infinity);
  return Number.isFinite(v) ? Math.max(0, v) : 0;
}

// Per ogni nota attesa (MIDI): c'è, nell'ottava giusta?
export function verifica(spettro, fondo, hzPerBin, attese) {
  const db = (f) => picco(spettro, fondo, hzPerBin, f);
  return attese.map((m, i) => {
    const f = frequenza(m);
    const altre = attese.filter((_, j) => j !== i).map(frequenza);
    const spiegata = (x) => altre.some((fo) => {
      for (let k = 1; k <= 8; k++) if (Math.abs(cent(x, k * fo)) < CENT) return true;
      return false;
    });
    const e1 = db(f);
    const fondamentale = e1 >= SOGLIA;
    const armoniche = f < 140 && !spiegata(2 * f) && !spiegata(3 * f)
      && db(2 * f) >= SOGLIA && db(3 * f) >= SOGLIA - 2;
    if (!fondamentale && !armoniche) return false;
    for (const x of [1.5 * f, 2.5 * f]) {
      if (!spiegata(x) && db(x) >= SOGLIA_OTTAVA_SOTTO) return false; // c'è l'ottava sotto
    }
    return true;
  });
}
