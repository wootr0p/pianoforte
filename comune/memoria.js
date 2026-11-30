// Salvataggio locale (localStorage) con fallback in memoria:
// in navigazione privata o in alcune webview può non essere disponibile.

export function createStore(namespace, defaults) {
  const keyName = `giochi-pianoforte/${namespace}`;
  let memory = null;

  const clone = (v) => JSON.parse(JSON.stringify(v));

  function merge(base, saved) {
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return saved ?? base;
    const out = Array.isArray(base) ? [] : { ...base };
    for (const k of Object.keys(saved)) {
      const b = base ? base[k] : undefined;
      out[k] = b && typeof b === 'object' && !Array.isArray(b) ? merge(b, saved[k]) : saved[k];
    }
    return out;
  }

  return {
    load() {
      let saved = null;
      try {
        const raw = localStorage.getItem(keyName);
        if (raw) saved = JSON.parse(raw);
      } catch {
        saved = memory;
      }
      return merge(clone(defaults), saved);
    },
    save(data) {
      memory = clone(data);
      try {
        localStorage.setItem(keyName, JSON.stringify(data));
      } catch {
        /* resta in memoria per questa sessione */
      }
    },
    reset() {
      memory = null;
      try {
        localStorage.removeItem(keyName);
      } catch {
        /* niente da fare */
      }
      return clone(defaults);
    },
  };
}
