// Piccolo sintetizzatore "da pianoforte" con Web Audio, niente file audio.

let ctx = null;
let master = null;
let enabled = true;

export function setSoundEnabled(value) {
  enabled = !!value;
}

function getCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(comp);
    comp.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Da chiamare dentro un tocco: su iPhone l'audio parte solo così.
export function unlockAudio() {
  if (enabled) getCtx();
}

const freq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

const PARTIALS = [
  [1, 1, 'triangle'],
  [2, 0.32, 'sine'],
  [3, 0.12, 'sine'],
  [4.01, 0.05, 'sine'],
];

// Restituisce { rilascia() } per smorzare la nota prima della fine (tasto lasciato).
export function playNote(midi, { when = 0, velocity = 0.8, duration = 1.6 } = {}) {
  const muta = { rilascia() {} };
  if (!enabled) return muta;
  const c = getCtx();
  if (!c) return muta;
  const t = c.currentTime + 0.01 + when;
  const f = freq(midi);

  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(Math.min(f * 9, 9000), t);
  filter.frequency.exponentialRampToValueAtTime(Math.max(f * 2, 500), t + duration * 0.7);

  const out = c.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(velocity * 0.5, t + 0.006);
  out.gain.exponentialRampToValueAtTime(velocity * 0.16, t + 0.3);
  out.gain.exponentialRampToValueAtTime(0.0001, t + duration);

  filter.connect(out);
  out.connect(master);

  const oscillatori = [];
  for (const [mult, gain, type] of PARTIALS) {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = f * mult;
    const g = c.createGain();
    g.gain.value = gain;
    o.connect(g);
    g.connect(filter);
    o.start(t);
    o.stop(t + duration + 0.05);
    oscillatori.push(o);
  }

  return {
    rilascia() {
      const ora = Math.max(c.currentTime, t + 0.02);
      out.gain.cancelScheduledValues(ora);
      out.gain.setValueAtTime(Math.max(out.gain.value, 0.0001), ora);
      out.gain.exponentialRampToValueAtTime(0.0001, ora + 0.15);
      for (const o of oscillatori) {
        try {
          o.stop(ora + 0.2);
        } catch { /* già fermo */ }
      }
    },
  };
}

// Suona una sequenza e chiama onStep(i) in sincrono, anche a suono spento,
// così le animazioni restano a tempo.
export function playSequence(midis, { gap = 0.2, onStep, onEnd } = {}) {
  const timers = [];
  midis.forEach((m, i) => {
    playNote(m, { when: i * gap, velocity: i === midis.length - 1 ? 0.9 : 0.7 });
    if (onStep) timers.push(setTimeout(() => onStep(i), i * gap * 1000));
  });
  if (onEnd) timers.push(setTimeout(onEnd, midis.length * gap * 1000 + 200));
  return () => timers.forEach(clearTimeout);
}
