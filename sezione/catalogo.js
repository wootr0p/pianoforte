// Tutte le sezioni che questo dispositivo può vedere: le libere sempre, quelle
// dell'area riservata solo se sezioni.js si carica (sul sito pubblicato arriva
// decifrato dal service worker, dopo la password).

import * as libere from './sezioni-libere.js?v=bfa1973f26';

export async function catalogo() {
  let riservate = null;
  try {
    riservate = await import('./sezioni.js');
  } catch {
    riservate = null;
  }
  const PARTS = [...(riservate ? riservate.PARTS : []), ...libere.PARTS];
  const SECTIONS = [...(riservate ? riservate.SECTIONS : []), ...libere.SECTIONS].map((s, i) => ({ ...s, n: i + 1 }));
  return {
    PARTS,
    SECTIONS,
    BY_ID: Object.fromEntries(SECTIONS.map((s) => [s.id, s])),
    sbloccato: Boolean(riservate),
    INTRO: riservate ? riservate.INTRO : libere.INTRO,
    CREDITO: riservate ? riservate.CREDITO : '',
  };
}
