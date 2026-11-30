// Il modulo della password dell'area riservata: lo usano la pagina iniziale e la
// pagina 404 (chi apre direttamente una pagina riservata). Richiede apri.js.
(function (root) {
  'use strict';

  const supportato = () => 'serviceWorker' in navigator && root.isSecureContext && 'caches' in root
    && 'indexedDB' in root && 'DecompressionStream' in root && root.crypto && root.crypto.subtle
    && typeof BigInt === 'function' && Boolean(root.GP);

  function attendiControllo() {
    if (navigator.serviceWorker.controller) return Promise.resolve();
    return new Promise((ok) => {
      navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true });
      setTimeout(ok, 4000);
    });
  }

  // Dopo la password: il service worker deve controllare la pagina, poi si ricarica.
  async function ricarica(base) {
    await navigator.serviceWorker.register(base + 'sw.js', { scope: base });
    await navigator.serviceWorker.ready;
    await attendiControllo();
    if (navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage('rileggi');
    location.reload();
  }

  // box contiene: form, .campo, input[name=password], .mostra, .entra, .messaggio
  function collega(box, base) {
    const q = (sel) => box.querySelector(sel);
    const modulo = q('form');
    const campo = q('.campo');
    const password = q('input[name="password"]');
    const mostra = q('.mostra');
    const entra = q('.entra');
    const messaggio = q('.messaggio');

    if (!supportato()) {
      messaggio.textContent = 'Questo browser non riesce ad aprire l’area riservata. Usa Safari o Chrome aggiornati, fuori dalla navigazione anonima di Firefox.';
      modulo.querySelectorAll('input, button').forEach((el) => { el.disabled = true; });
      return false;
    }
    navigator.serviceWorker.register(base + 'sw.js', { scope: base }).catch(() => {});

    mostra.addEventListener('click', () => {
      const visibile = password.type === 'password';
      password.type = visibile ? 'text' : 'password';
      mostra.textContent = visibile ? 'Nascondi' : 'Mostra';
      mostra.setAttribute('aria-pressed', String(visibile));
      password.focus();
    });

    password.addEventListener('input', () => {
      messaggio.textContent = '';
      campo.removeAttribute('data-errore');
      password.removeAttribute('aria-invalid');
    });

    const errore = (testo) => {
      messaggio.textContent = testo;
      campo.setAttribute('data-errore', '');
      password.setAttribute('aria-invalid', 'true');
      entra.disabled = false;
      entra.textContent = 'Entra';
      password.focus();
      password.select();
    };

    modulo.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!password.value.trim()) {
        errore('Scrivi la password.');
        return;
      }
      entra.disabled = true;
      entra.textContent = 'Apro…';
      messaggio.textContent = '';
      try {
        await root.GP.entra(password.value, base);
      } catch (e) {
        errore(e.codice === 'password'
          ? 'Password sbagliata. Riprova.'
          : 'Non riesco a scaricare l’area riservata. Controlla la connessione e riprova.');
        return;
      }
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      ricarica(base);
    });
    return true;
  }

  root.GPAccesso = { collega, ricarica, supportato };
})(self);
