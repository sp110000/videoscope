// «Canales» from the globe and the map: the SAME Canales section (#reference-channels) shown as a panel on demand,
// with all its functions (references, comparison, titles, outliers, questions, monetization). Nothing is duplicated.
import { $ } from './geo-state.js';

function setOpen(open) {
  document.body.toggleAttribute('data-geo-channels-open', open);
  $('geo-channels-toggle')?.setAttribute('aria-expanded', String(open));
  if (open) $('reference-channels')?.focus({ preventScroll: true });
}

export function initChannelsPanel() {
  const toggle = $('geo-channels-toggle');
  if (!toggle) return;
  toggle.addEventListener('click', () => setOpen(!document.body.hasAttribute('data-geo-channels-open')));
  $('geo-channels-close')?.addEventListener('click', () => { setOpen(false); toggle.focus(); });
  $('reference-channels')?.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !document.body.hasAttribute('data-geo-channels-open') || !['globe', 'map'].includes(document.body.dataset.view)) return;
    e.stopPropagation(); setOpen(false); toggle.focus();
  });
  window.addEventListener('videoscope:view-changed', () => { if (!['globe', 'map'].includes(document.body.dataset.view)) setOpen(false); });
}
