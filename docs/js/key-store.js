// Optional, explicit persistence of the YouTube Data API key on this device.
//
// Risk model (also stated in the UI, privacy page and SECURITY.md): a key that JavaScript can read back automatically
// is NOT protected by this store. Any script running on this origin, a browser extension with access to the page,
// or anyone using this browser profile can read it. Encrypting it with a key that is also stored here would add no
// protection, so the value is stored as is and the safeguards are elsewhere: the feature is off by default, the user
// opts in per device, deleting is immediate, and Google Cloud restricts the key by website and API.
//
// This module is the only place that reads or writes the persisted key (enforced by tests/web.test.js). It never logs
// the key and never puts it in error messages.

export const KEY_ITEM = 'videoscope.youtubeApiKey.v1';
const FORMAT_VERSION = 1;
// Google API keys are URL-safe tokens (today "AIza" + 35 characters). The check stays tolerant on purpose: it only
// refuses values that cannot be a key (spaces, control or other characters, too short or too long).
const KEY_FORMAT = /^[A-Za-z0-9._-]{10,200}$/;

export const KEY_STORE_MESSAGES = {
  invalid: 'Escribe primero una clave válida (sin espacios, entre 10 y 200 caracteres). No se guardó nada.',
  quota: 'El almacenamiento de este navegador está lleno: la clave no se guardó. Sigue funcionando en esta sesión.',
  blocked: 'Este navegador bloquea el almacenamiento local (por ejemplo, por su configuración de privacidad): la clave no se guardó. Sigue funcionando en esta sesión.',
  unavailable: 'El almacenamiento local no está disponible en este navegador: la clave no se guardó. Sigue funcionando en esta sesión.',
  'remove-failed': 'No se pudo eliminar la copia guardada porque el almacenamiento no responde. Vuelve a intentarlo o borra los datos del sitio desde el navegador.'
};

export function isRememberableKey(value) {
  return typeof value === 'string' && KEY_FORMAT.test(value);
}

// Reading window.localStorage itself throws SecurityError when the browser blocks site data: callers classify it.
function resolveStorage(storage) {
  return storage !== undefined ? storage : globalThis.localStorage ?? null;
}

function reasonOf(error) {
  const name = error?.name || '';
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || error?.code === 22) return 'quota';
  if (name === 'SecurityError') return 'blocked';
  return 'unavailable';
}

/** Reads the remembered key. Returns { key, error } where error is null, 'unavailable', 'blocked' or 'corrupt'. */
export function readRememberedKey(storage) {
  let store;
  try { store = resolveStorage(storage); } catch (error) { return { key: null, error: reasonOf(error) }; }
  if (!store) return { key: null, error: 'unavailable' };
  try {
    const raw = store.getItem(KEY_ITEM);
    if (raw === null || raw === undefined) return { key: null, error: null };
    let data = null;
    try { data = JSON.parse(raw); } catch { data = null; }
    if (data?.version === FORMAT_VERSION && isRememberableKey(data.key)) return { key: data.key, savedAt: data.savedAt || '', error: null };
    // Something else wrote this item or it is damaged: never use it as a key, and do not keep it.
    try { store.removeItem(KEY_ITEM); } catch { /* reported as corrupt anyway */ }
    return { key: null, error: 'corrupt' };
  } catch (error) {
    return { key: null, error: reasonOf(error) };
  }
}

/** Persists the key after an explicit user choice. Returns { ok: true } or { ok: false, reason }. */
export function rememberKey(key, storage, now = new Date().toISOString()) {
  if (!isRememberableKey(key)) return { ok: false, reason: 'invalid' };
  let store;
  try { store = resolveStorage(storage); } catch (error) { return { ok: false, reason: reasonOf(error) }; }
  if (!store) return { ok: false, reason: 'unavailable' };
  try {
    store.setItem(KEY_ITEM, JSON.stringify({ version: FORMAT_VERSION, key, savedAt: now }));
    // Some environments accept the write and drop it; only report success if it can be read back.
    if (readRememberedKey(store).key !== key) {
      try { store.removeItem(KEY_ITEM); } catch { /* nothing more to do */ }
      return { ok: false, reason: 'unavailable' };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: reasonOf(error) };
  }
}

/** Deletes every persisted copy managed by VideoScope. Returns { ok: true } or { ok: false, reason: 'remove-failed' }. */
export function forgetKey(storage) {
  let store;
  try { store = resolveStorage(storage); } catch { return { ok: true }; } // nothing reachable was stored
  if (!store) return { ok: true };
  try {
    store.removeItem(KEY_ITEM);
    return store.getItem(KEY_ITEM) === null ? { ok: true } : { ok: false, reason: 'remove-failed' };
  } catch {
    return { ok: false, reason: 'remove-failed' };
  }
}
