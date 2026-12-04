// YouTube API key field: session-only by default, optionally remembered on this device (see key-store.js).
// Every consumer keeps reading the key from #key, so remembering it needs no change elsewhere.
import { forgetKey, isRememberableKey, KEY_ITEM, KEY_STORE_MESSAGES, readRememberedKey, rememberKey } from './key-store.js';

const $ = id => document.getElementById(id);
const LABEL_SESSION = 'Tu clave permanece en esta sesión';
const LABEL_SAVED = 'Clave guardada en este dispositivo';
const HELP = {
  session: 'La clave se usa sólo en esta sesión y desaparece al recargar. Nunca se incluye en respaldos.',
  saved: 'Clave guardada en este dispositivo. El campo está bloqueado: para cambiarla, desmarca «Recordar» o pulsa «Borrar clave».'
};
let remembered = false;
let initialized = false;

export const isKeyRemembered = () => remembered;

function render(message = '', isError = false) {
  const input = $('key'), box = $('key-remember');
  input.readOnly = remembered;
  input.setAttribute('aria-readonly', String(remembered));
  input.classList.toggle('key-locked', remembered);
  box.checked = remembered;
  $('key-clear').disabled = !remembered && !input.value;
  for (const label of document.querySelectorAll('[data-key-label]')) label.textContent = remembered ? LABEL_SAVED : LABEL_SESSION;
  const state = $('key-state');
  state.textContent = message || (remembered ? HELP.saved : HELP.session);
  state.classList.toggle('error', isError);
  state.classList.toggle('key-saved', remembered && !isError);
}

function onRememberChange() {
  const input = $('key');
  if ($('key-remember').checked) {
    const key = input.value.trim();
    const result = isRememberableKey(key) ? rememberKey(key) : { ok: false, reason: 'invalid' };
    if (!result.ok) { remembered = false; render(KEY_STORE_MESSAGES[result.reason], true); if (result.reason === 'invalid') input.focus(); return; }
    input.value = key;
    remembered = true;
    render();
    return;
  }
  const result = forgetKey();
  remembered = false;
  render(result.ok ? 'La clave ya no está guardada en este dispositivo. Sigue disponible en esta sesión hasta que recargues o la borres.' : KEY_STORE_MESSAGES[result.reason], !result.ok);
}

function onClear() {
  const result = forgetKey();
  remembered = false;
  $('key').value = '';
  render(result.ok ? 'Clave borrada de este dispositivo y de esta sesión. Introduce otra para consultar YouTube.' : KEY_STORE_MESSAGES[result.reason], !result.ok);
  $('key').focus();
}

// Another tab changed the remembered key: follow it without ever writing anything back.
function onStorage(event) {
  if (event.key !== KEY_ITEM && event.key !== null) return;
  const { key } = readRememberedKey();
  if (key) { $('key').value = key; remembered = true; render(); return; }
  if (remembered) { remembered = false; render('La clave dejó de estar guardada (cambio hecho en otra pestaña). Sigue disponible en esta sesión.'); }
}

export function initApiKey() {
  if (initialized || !$('key') || !$('key-remember')) return;
  initialized = true;
  const { key, error } = readRememberedKey();
  if (key) { $('key').value = key; remembered = true; }
  render(error === 'corrupt' ? 'Se descartó una clave guardada con un formato no válido. Introduce la clave de nuevo.' : '', error === 'corrupt');
  $('key-remember').addEventListener('change', onRememberChange);
  $('key-clear').addEventListener('click', onClear);
  $('key').addEventListener('input', () => { if (!remembered) render(); });
  window.addEventListener('storage', onStorage);
}

/** For the explorer's «Limpiar»: clears a session key but never a remembered one. Returns true if the key was cleared. */
export function clearSessionKey() {
  if (remembered) return false;
  $('key').value = '';
  render();
  return true;
}
