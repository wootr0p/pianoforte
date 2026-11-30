// Ingresso MIDI (Web MIDI API): note premute e rilasciate da ogni tastiera collegata.
// Su Safari (iPhone, iPad, Mac) la Web MIDI API non c'è.

export const midiSupportato = () => typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';

function errore(codice) {
  const e = new Error(codice);
  e.codice = codice;
  return e;
}

/**
 * onNota({ acceso, nota, t }): nota MIDI (60 = Do centrale), t = performance.now() del messaggio.
 * onIngressi(nomi): elenco dei dispositivi collegati, a ogni cambio.
 */
export async function apriMidi({ onNota, onIngressi }) {
  if (!midiSupportato()) throw errore('non-supportato');
  let accesso;
  try {
    accesso = await navigator.requestMIDIAccess({ sysex: false });
  } catch {
    throw errore('negato');
  }

  const messaggio = (ev) => {
    const [stato, nota, velocita] = ev.data;
    const comando = stato & 0xf0;
    const t = ev.timeStamp || performance.now();
    if (comando === 0x90 && velocita > 0) onNota({ acceso: true, nota, t });
    else if (comando === 0x80 || (comando === 0x90 && velocita === 0)) onNota({ acceso: false, nota, t });
  };

  const collegati = () => [...accesso.inputs.values()].filter((i) => i.state !== 'disconnected');

  const collega = () => {
    for (const ingresso of accesso.inputs.values()) ingresso.onmidimessage = messaggio;
    onIngressi(collegati().map((i) => i.name || 'Tastiera MIDI'));
  };

  accesso.onstatechange = collega;
  collega();

  return {
    ingressi: () => collegati().map((i) => i.name || 'Tastiera MIDI'),
    chiudi() {
      accesso.onstatechange = null;
      for (const ingresso of accesso.inputs.values()) ingresso.onmidimessage = null;
    },
  };
}
