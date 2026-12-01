// Pentagramma in SVG: chiave di violino, di basso, o doppio con la graffa.
//
// Una nota si indica col "grado" (dove sta sul pentagramma: ottava × 7 + lettera,
// con Do = 0 … Si = 6; Do centrale, MIDI 60, = 28) e con l'alterazione alt:
// 1 diesis, -1 bemolle, 0 naturale.

import {
  chiaveViolino, chiaveBasso, semibreve, graffa, diesis, bemolle, bequadro,
} from './glifi.js?v=bfa1973f26';

const LETTERE = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NOMI = {
  it: ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'],
  en: ['C', 'D', 'E', 'F', 'G', 'A', 'B'],
};
const SEMITONI = [0, 2, 4, 5, 7, 9, 11];

const SEGNO = { 1: '♯', '-1': '♭', 0: '' };

// "G4", "F#4", "Bb3" → { g, alt }
export function daSigla(nome) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(nome);
  if (!m) throw new Error(`Nota non valida: ${nome}`);
  return { g: Number(m[3]) * 7 + LETTERE.indexOf(m[1]), alt: m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0 };
}
export const grado = (nome) => daSigla(nome).g;
export const lettera = (g) => ((g % 7) + 7) % 7;
export const ottava = (g) => Math.floor(g / 7);
export const sigla = (g, alt = 0) => LETTERE[lettera(g)] + (alt === 1 ? '#' : alt === -1 ? 'b' : '') + ottava(g);
export const midiDi = (g, alt = 0) => 12 * (ottava(g) + 1) + SEMITONI[lettera(g)] + alt;
export const nomeNota = (g, lingua = 'it', alt = 0) => (NOMI[lingua] || NOMI.it)[lettera(g)] + SEGNO[alt];
export const nomiNote = (lingua = 'it') => NOMI[lingua] || NOMI.it;

// ---------- Scale maggiori e armature ----------

const DIESIS_IN_ORDINE = [3, 0, 4, 1, 5, 2, 6]; // Fa Do Sol Re La Mi Si
const BEMOLLI_IN_ORDINE = [6, 2, 5, 1, 4, 0, 3]; // Si Mi La Re Sol Do Fa

// L'alterazione che l'armatura dà a una lettera (armatura: +n diesis, -n bemolli).
export function altInArmatura(armatura, l) {
  if (armatura > 0) return DIESIS_IN_ORDINE.slice(0, armatura).includes(l) ? 1 : 0;
  if (armatura < 0) return BEMOLLI_IN_ORDINE.slice(0, -armatura).includes(l) ? -1 : 0;
  return 0;
}

// Le 12 scale maggiori, senza doppioni enarmonici (Fa♯ = Sol♭, Do♯ = Re♭, Do♭ = Si).
export const SCALE = [
  { id: 'C', l: 0, alt: 0, armatura: 0 },
  { id: 'G', l: 4, alt: 0, armatura: 1 },
  { id: 'D', l: 1, alt: 0, armatura: 2 },
  { id: 'A', l: 5, alt: 0, armatura: 3 },
  { id: 'E', l: 2, alt: 0, armatura: 4 },
  { id: 'B', l: 6, alt: 0, armatura: 5 },
  { id: 'F', l: 3, alt: 0, armatura: -1 },
  { id: 'Bb', l: 6, alt: -1, armatura: -2 },
  { id: 'Eb', l: 2, alt: -1, armatura: -3 },
  { id: 'Ab', l: 5, alt: -1, armatura: -4 },
  { id: 'Db', l: 1, alt: -1, armatura: -5 },
  { id: 'Gb', l: 4, alt: -1, armatura: -6 },
];
export const SCALA_PER_ID = Object.fromEntries(SCALE.map((sc) => [sc.id, sc]));
export const nomeScala = (sc, lingua = 'it') => nomeNota(sc.l, lingua, sc.alt);
export const segniScala = (sc) => (sc.armatura > 0 ? `${sc.armatura}♯` : sc.armatura < 0 ? `${-sc.armatura}♭` : 'nessuna');

// Dove vanno i diesis e i bemolli dell'armatura, in ordine.
const POSIZIONI_ARMATURA = {
  violino: { diesis: ['F5', 'C5', 'G5', 'D5', 'A4', 'E5', 'B4'], bemolli: ['B4', 'E5', 'A4', 'D5', 'G4', 'C5', 'F4'] },
  basso: { diesis: ['F3', 'C3', 'G3', 'D3', 'A2', 'E3', 'B2'], bemolli: ['B2', 'E3', 'A2', 'D3', 'G2', 'C3', 'F2'] },
};

// Da MIDI a grado, solo per i tasti bianchi (null sui neri).
export function gradoDaMidi(m) {
  const i = SEMITONI.indexOf(((m % 12) + 12) % 12);
  return i < 0 ? null : (Math.floor(m / 12) - 1) * 7 + i;
}

// riga = grado della 1ª riga dal basso; origine = la riga su cui poggia il glifo della chiave.
export const CHIAVI = {
  violino: { nome: 'chiave di violino', riga: grado('E4'), origine: grado('G4'), glifo: chiaveViolino },
  basso: { nome: 'chiave di basso', riga: grado('G2'), origine: grado('F3'), glifo: chiaveBasso },
};

// Le note in gioco, secondo l'estensione scelta:
//  base     sul pentagramma (e appena fuori, senza tagli) più il Do centrale
//  tagli    fino a 2 tagli sopra e sotto
//  tastiera tutta una tastiera a 49 tasti, dal Do2 al Do6: ogni chiave copre tre
//           ottave, fino a 4 tagli (violino Do3–Do6, basso Do2–Do5)
export const ESTENSIONI_NOME = ['base', 'tagli', 'tastiera'];
const ESTENSIONI = {
  violino: { base: ['C4', 'G5'], tagli: ['A3', 'C6'], tastiera: ['C3', 'C6'] },
  basso: { base: ['F2', 'C4'], tagli: ['C2', 'E4'], tastiera: ['C2', 'C5'] },
};

// Quanto spazio lasciare sopra e sotto i pentagrammi (e fra i due del doppio), in spazi.
export const MISURE = {
  base: { margine: 3.4, gap: 6 },
  tagli: { margine: 3.4, gap: 6 },
  tastiera: { margine: 5.4, gap: 8 },
};

const estensioneDa = (e) => (e === true ? 'tagli' : ESTENSIONI_NOME.includes(e) ? e : 'base');

export function noteInGioco(chiave, estensione = 'base') {
  const [da, a] = ESTENSIONI[chiave][estensioneDa(estensione)].map(grado);
  const out = [];
  for (let g = da; g <= a; g++) out.push(g);
  return out;
}

// Dove sta la nota, a parole: "2ª riga", "3° spazio", "1° taglio sotto"…
export function posizione(g, chiave) {
  const d = g - CHIAVI[chiave].riga;
  if (d >= 0 && d <= 8) return d % 2 === 0 ? `${d / 2 + 1}ª riga` : `${(d + 1) / 2}° spazio`;
  if (d === -1) return 'sotto la 1ª riga';
  if (d === 9) return 'sopra la 5ª riga';
  if (d < 0) {
    const t = Math.floor(-d / 2);
    return d % 2 === 0 ? `${t}° taglio sotto` : `sotto il ${t}° taglio`;
  }
  const t = Math.floor((d - 8) / 2);
  return d % 2 === 0 ? `${t}° taglio sopra` : `sopra il ${t}° taglio`;
}

// ---------- Disegno ----------

const SP = 10; // uno spazio del pentagramma, in unità del viewBox
const S = SP / 250; // il font Bravura misura 250 unità per spazio
const TESTA = (422 / 250) * SP; // larghezza della semibreve
const GAP = 6; // spazi fra i due pentagrammi del doppio (di base)
const SOPRA = 3.4; // margine sopra e sotto, in spazi: 2 tagli e mezza testa (di base)
const ATTR = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n = (v) => Math.round(v * 100) / 100;

/**
 * chiavi: ['violino'] | ['basso'] | ['violino', 'basso'] (doppio, con la graffa)
 * note: [{ g, chiave, alt?, classe?, etichetta?, dx?, tocco? }]  dx in spazi, per affiancare una nota
 *   alt: 1 ♯, -1 ♭, 0 naturale. Il segno si disegna solo se l'armatura non lo dice già.
 *   tocco: { id, attiva, etichetta, passo } rende la nota un interruttore (una colonna da toccare)
 * armatura: numero (+diesis, -bemolli) per tutte le chiavi, o { violino, basso }
 * evidenzia: [{ g, chiave }]  righe da colorare (le note guida)
 * larghezza: in spazi; margine e gap (in spazi) per le note lontane dal pentagramma, vedi MISURE
 */
export function pentagrammaSVG({
  chiavi = ['violino'], note = [], evidenzia = [], larghezza = 15, titolo = '', margine = SOPRA, gap = GAP,
  armatura = 0,
} = {}) {
  const doppio = chiavi.length > 1;
  const sx = (doppio ? 2.6 : 0.8) * SP; // inizio delle righe
  const armaturaDi = (chiave) => (typeof armatura === 'number' ? armatura : armatura[chiave] || 0);
  const segniArmatura = Math.max(0, ...chiavi.map((c) => Math.abs(armaturaDi(c))));

  // Le alterazioni accanto alle note: quale segno (null = nessuno) e in che colonna,
  // perché negli accordi i segni di note vicine non si sovrappongano.
  const segni = note.map((nota) => {
    const alt = nota.alt || 0;
    return alt === altInArmatura(armaturaDi(nota.chiave), lettera(nota.g)) ? null : alt;
  });
  const colonne = note.map(() => 0);
  const ordine = note.map((_, i) => i).filter((i) => segni[i] != null).sort((a, b) => note[b].g - note[a].g);
  ordine.forEach((i, k) => {
    let c = 0;
    const vicine = (j) => note[j].chiave === note[i].chiave && (note[j].dx || 0) === (note[i].dx || 0)
      && Math.abs(note[j].g - note[i].g) < 6 && colonne[j] === c;
    while (ordine.slice(0, k).some(vicine)) c++;
    colonne[i] = c;
  });
  const colonneMax = Math.max(0, ...ordine.map((i) => colonne[i]));

  const spostamento = (segniArmatura ? (segniArmatura * 1.05 + 1.15) * SP : 0) + colonneMax * 1.2 * SP;
  const W = larghezza * SP + spostamento;
  const altezzaPent = 4 * SP;
  const H = (margine * 2 + 4 * chiavi.length + (doppio ? gap : 0)) * SP;
  const cima = (i) => margine * SP + i * (4 + gap) * SP;
  const fondo = (i) => cima(i) + altezzaPent;
  const indice = (chiave) => Math.max(0, chiavi.indexOf(chiave));
  const y = (g, chiave) => fondo(indice(chiave)) - (g - CHIAVI[chiave].riga) * (SP / 2);
  const xNota = sx + 6.2 * SP + spostamento;

  const parti = [];

  // righe
  const righe = [];
  chiavi.forEach((_, i) => {
    for (let r = 0; r < 5; r++) {
      const yy = cima(i) + r * SP;
      righe.push(`<line x1="${n(sx)}" x2="${n(W - 0.4 * SP)}" y1="${n(yy)}" y2="${n(yy)}"/>`);
    }
  });
  parti.push(`<g class="pg-righe">${righe.join('')}</g>`);

  // righe evidenziate (dietro le note)
  for (const e of evidenzia) {
    const yy = y(e.g, e.chiave);
    parti.push(`<line class="pg-guida" x1="${n(sx)}" x2="${n(W - 0.4 * SP)}" y1="${n(yy)}" y2="${n(yy)}"/>`);
  }

  // stanghetta d'inizio e graffa
  if (doppio) {
    parti.push(`<line class="pg-stanghetta" x1="${n(sx)}" x2="${n(sx)}" y1="${n(cima(0))}" y2="${n(fondo(chiavi.length - 1))}"/>`);
    // la graffa di Bravura è alta 1000 unità e larga 70: la scalo intera all'altezza del sistema
    const s = (fondo(chiavi.length - 1) - cima(0)) / 1000;
    parti.push(`<path class="pg-graffa" transform="translate(${n(sx - 70 * s - 0.3 * SP)} ${n(fondo(chiavi.length - 1))}) scale(${n(s * 1e4) / 1e4} ${-n(s * 1e4) / 1e4})" d="${graffa}"/>`);
  } else {
    parti.push(`<line class="pg-stanghetta" x1="${n(sx)}" x2="${n(sx)}" y1="${n(cima(0))}" y2="${n(fondo(0))}"/>`);
  }
  parti.push(`<line class="pg-stanghetta" x1="${n(W - 0.4 * SP)}" x2="${n(W - 0.4 * SP)}" y1="${n(cima(0))}" y2="${n(fondo(chiavi.length - 1))}"/>`);

  // chiavi
  chiavi.forEach((c) => {
    const k = CHIAVI[c];
    parti.push(`<path class="pg-chiave" transform="translate(${n(sx + 0.9 * SP)} ${n(y(k.origine, c))}) scale(${S} ${-S})" d="${k.glifo}"/>`);
  });

  // armature
  chiavi.forEach((c) => {
    const a = armaturaDi(c);
    if (!a) return;
    const posizioni = POSIZIONI_ARMATURA[c][a > 0 ? 'diesis' : 'bemolli'].slice(0, Math.abs(a));
    posizioni.forEach((pos, i) => {
      const x = sx + (3.9 + i * 1.05) * SP;
      parti.push(`<path class="pg-armatura" transform="translate(${n(x)} ${n(y(grado(pos), c))}) scale(${S} ${-S})" d="${a > 0 ? diesis : bemolle}"/>`);
    });
  });

  // note, con i loro tagli
  const tocchi = [];
  note.forEach((nota, indiceNota) => {
    const k = CHIAVI[nota.chiave];
    const x = xNota + (nota.dx || 0) * SP;
    const yy = y(nota.g, nota.chiave);
    const tagli = [];
    const sotto = k.riga - 2;
    const sopra = k.riga + 10;
    for (let t = sotto; t >= nota.g; t -= 2) tagli.push(y(t, nota.chiave));
    for (let t = sopra; t <= nota.g; t += 2) tagli.push(y(t, nota.chiave));
    const linee = tagli.map((ty) => `<line x1="${n(x - 0.45 * SP)}" x2="${n(x + TESTA + 0.45 * SP)}" y1="${n(ty)}" y2="${n(ty)}"/>`).join('');
    const etichetta = nota.etichetta
      ? `<text x="${n(x + TESTA + 0.9 * SP)}" y="${n(yy + 0.6 * SP)}">${ATTR(nota.etichetta)}</text>`
      : '';
    const segno = segni[indiceNota];
    const glifo = segno === 1 ? diesis : segno === -1 ? bemolle : bequadro;
    const alterazione = segno == null
      ? ''
      : `<path transform="translate(${n(x - (1.45 + colonne[indiceNota] * 1.2) * SP)} ${n(yy)}) scale(${S} ${-S})" d="${glifo}"/>`;
    parti.push(`<g class="pg-nota ${nota.classe || ''}">${linee ? `<g class="pg-tagli">${linee}</g>` : ''}`
      + `${alterazione}<path transform="translate(${n(x)} ${n(yy)}) scale(${S} ${-S})" d="${semibreve}"/>${etichetta}</g>`);
    if (nota.tocco) {
      const passo = (nota.tocco.passo || 2.6) * SP;
      const centro = x + TESTA / 2;
      tocchi.push(`<rect class="pg-tocco" x="${n(centro - passo / 2)}" y="0" width="${n(passo)}" height="${n(H)}" rx="${SP / 2}"`
        + ` data-id="${ATTR(nota.tocco.id)}" role="checkbox" tabindex="0" aria-checked="${nota.tocco.attiva ? 'true' : 'false'}"`
        + ` aria-label="${ATTR(nota.tocco.etichetta || '')}"/>`);
    }
  });

  parti.push(...tocchi); // sopra a tutto, per prendere i tocchi
  const label = titolo || (doppio ? 'Pentagramma doppio, chiave di violino e chiave di basso' : `Pentagramma in ${CHIAVI[chiavi[0]].nome}`);
  return `<svg class="pg" viewBox="0 0 ${n(W)} ${n(H)}" role="img" aria-label="${ATTR(label)}">${parti.join('')}</svg>`;
}
