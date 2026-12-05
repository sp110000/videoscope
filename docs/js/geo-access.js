// YouTube access (API key and consent) from the globe and the map. It is the SAME «Acceso a YouTube» card used in
// Discover, Channels and Analytics (#youtube-access), shown here as a panel on demand; nothing is duplicated.
// A status button in the floating toolbar says whether queries can run; an action that needs access opens the
// card, focuses what is missing and continues once the key and the consent are there.
import { isKeyRemembered } from './key-ui.js';
import { $, status } from './geo-state.js';

let pending = null;

const hasKey = () => Boolean($('key')?.value.trim());
const hasConsent = () => Boolean($('consent')?.checked);
export const accessReady = () => hasKey() && hasConsent();

function setOpen(open) {
  const toggle = $('geo-access-toggle');
  document.body.toggleAttribute('data-geo-access-open', open);
  toggle?.setAttribute('aria-expanded', String(open));
  if (!open) pending = null;
}

export function renderAccessStatus() {
  const toggle = $('geo-access-toggle');
  if (!toggle) return;
  const [state, text] = !hasKey() ? ['none', 'YouTube: sin clave'] : !hasConsent() ? ['consent', 'YouTube: falta consentimiento']
    : ['ready', `YouTube: listo · ${isKeyRemembered() ? 'clave recordada' : 'clave sólo en esta sesión'}`];
  toggle.dataset.state = state;
  toggle.textContent = text;
}

/** True when queries can run. Otherwise opens the card, focuses what is missing and runs `retry` once access is complete. */
export function requireAccess(retry) {
  if (accessReady()) return true;
  pending = retry || null;
  setOpen(true);
  (hasKey() ? $('consent') : $('key'))?.focus();
  status(`Para consultar YouTube falta ${hasKey() ? 'aceptar la política y los términos' : 'tu clave de API'} en «Acceso a YouTube» (abierto a la izquierda). La consulta seguirá al completarlo.`, true);
  return false;
}

function onChange() {
  renderAccessStatus();
  if (pending && accessReady()) { const run = pending; pending = null; setOpen(false); run(); }
}

export function initAccess() {
  const toggle = $('geo-access-toggle');
  if (!toggle) return;
  toggle.addEventListener('click', () => setOpen(!document.body.hasAttribute('data-geo-access-open')));
  for (const id of ['key', 'consent', 'key-remember']) for (const ev of ['input', 'change']) $(id)?.addEventListener(ev, onChange);
  $('key-clear')?.addEventListener('click', () => setTimeout(renderAccessStatus));
  $('youtube-access')?.addEventListener('keydown', e => {
    if (e.key === 'Escape' && document.body.hasAttribute('data-geo-access-open')) { e.stopPropagation(); setOpen(false); toggle.focus(); }
  });
  window.addEventListener('videoscope:view-changed', () => { if (!['globe', 'map'].includes(document.body.dataset.view)) setOpen(false); });
  renderAccessStatus();
  setTimeout(renderAccessStatus, 300); // the remembered key is restored asynchronously
}
