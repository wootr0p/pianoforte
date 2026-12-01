// Pagina di una sezione: ?s=<id>. Giochi in alto, teoria pratica sotto.
// Le sezioni dell'area riservata si vedono solo dopo la password (vedi catalogo.js).

import { catalogo } from './catalogo.js?v=bfa1973f26';
import { montaPentagrammi } from '../comune/widget-pentagramma.js?v=bfa1973f26';

const $ = (id) => document.getElementById(id);
const { SECTIONS, BY_ID, sbloccato } = await catalogo();
const id = new URLSearchParams(location.search).get('s');
const sec = id ? BY_ID[id] : SECTIONS[0];

if (!sec) {
  // una sezione dell'area riservata, vista senza password
  document.title = 'Area riservata – Giochi per pianoforte';
  $('num').textContent = 'Area riservata';
  $('title').textContent = 'Serve la password';
  $('summary').innerHTML = 'Questa sezione è nell’area riservata. <a href="../#area-riservata">Entra dalla pagina iniziale</a> con la password che ti hanno dato.';
  $('games').hidden = true;
} else {
  mostra(sec);
}

async function mostra(sec) {
  document.title = `${sec.title} – Giochi per pianoforte`;
  if (sec.chapters) $('num').textContent = `Sezione ${sec.n} di ${SECTIONS.length}, capitolo ${sec.chapters} dell’Handbook`;
  else if (sbloccato) $('num').textContent = `Sezione ${sec.n} di ${SECTIONS.length}, fuori dall’Handbook`;
  else $('num').textContent = 'Leggere lo spartito';
  $('title').textContent = sec.title;
  $('summary').textContent = sec.summary;

  const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>';
  $('games').innerHTML = sec.games.map((g) => `
    <li><a class="game-card" href="${g.href}">
      <span class="play">${PLAY}</span>
      <span><b>${g.title}</b><span class="desc">${g.desc}</span></span>
    </a></li>`).join('');
  $('games').hidden = !sec.games.length;

  $('theory').innerHTML = sec.theory;
  montaPentagrammi($('theory'));
  if (sec.chapters) {
    // le sezioni riservate usano la tastiera, le alterazioni e gli altri strumenti
    const [{ ensureAccidentalDefs }, { mountWidgets, upgradeNotes }] = await Promise.all([
      import('../comune/notazione.js'),
      import('../comune/widgets.js'),
    ]);
    ensureAccidentalDefs();
    upgradeNotes($('theory'));
    upgradeNotes($('games'));
    mountWidgets($('theory'));
  }

  const i = sec.n - 1;
  const prev = SECTIONS[i - 1];
  const next = SECTIONS[i + 1];
  $('nav').innerHTML = `
    ${prev ? `<a class="prev" href="?s=${prev.id}"><small>← Sezione ${i}</small><b>${prev.title}</b></a>` : ''}
    ${next ? `<a class="next" href="?s=${next.id}"><small>Sezione ${i + 2} →</small><b>${next.title}</b></a>` : ''}`;

  // ancora (#quanti-quali) dopo che la teoria è stata disegnata
  if (location.hash) requestAnimationFrame(() => document.querySelector(location.hash)?.scrollIntoView());
}

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('../sw.js').catch(() => {});
}
