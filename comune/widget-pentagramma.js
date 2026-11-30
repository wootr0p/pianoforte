// Un pentagramma disegnato nel testo della teoria:
// <div data-widget="pentagramma" data-chiavi="violino" data-note="G4@violino" data-guida="1"></div>
// data-note: note separate da spazi (nota@chiave, +n per spostarla a destra di n spazi).
// È a parte da widgets.js perché serve anche alle sezioni libere.

import { pentagrammaSVG, grado, nomeNota } from './pentagramma.js';
import { impostazioni } from './lettura.js';

export function pentagramma(el) {
  const chiavi = (el.dataset.chiavi || 'violino').split(/\s+/);
  const lingua = impostazioni().nomi;
  const note = (el.dataset.note || '').split(/\s+/).filter(Boolean).map((t) => {
    const [, sig, chiave, dx] = /^([A-G]\d)@(\w+)(?:\+(-?[\d.]+))?$/.exec(t);
    const g = grado(sig);
    return { g, chiave, dx: dx ? Number(dx) : 0, etichetta: el.dataset.etichette ? nomeNota(g, lingua) : '', classe: 'is-reveal' };
  });
  const evidenzia = el.dataset.guida ? note.map(({ g, chiave }) => ({ g, chiave })) : [];
  el.classList.add('carta', 'pg-figura');
  el.innerHTML = pentagrammaSVG({ chiavi, note, evidenzia, larghezza: Number(el.dataset.larghezza) || 10 });
}

export function montaPentagrammi(root) {
  root.querySelectorAll('[data-widget="pentagramma"]').forEach(pentagramma);
}
