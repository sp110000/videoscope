// Full screens from the globe and the map: the SAME sections (Descubrir, Canales, Investigación) shown as a panel on demand,
// with all their functions. Nothing is duplicated; one panel at a time (the access card can open over it).
import { $ } from './geo-state.js';

const PANELS = [
  { section: 'discover-panel', toggle: 'geo-discover-toggle', close: 'geo-discover-close', attr: 'data-geo-discover-open' },
  { section: 'reference-channels', toggle: 'geo-channels-toggle', close: 'geo-channels-close', attr: 'data-geo-channels-open' },
  { section: 'research', toggle: 'geo-research-toggle', close: 'geo-research-close', attr: 'data-geo-research-open' }
];
const onEarth = () => ['globe', 'map'].includes(document.body.dataset.view);

function setOpen(panel, open) {
  if (open) for (const other of PANELS) if (other !== panel) setOpen(other, false);
  document.body.toggleAttribute(panel.attr, open);
  $(panel.toggle)?.setAttribute('aria-expanded', String(open));
  if (open) $(panel.section)?.focus({ preventScroll: true });
}

export function initChannelsPanel() {
  for (const panel of PANELS) {
    const toggle = $(panel.toggle);
    if (!toggle) continue;
    toggle.addEventListener('click', () => setOpen(panel, !document.body.hasAttribute(panel.attr)));
    $(panel.close)?.addEventListener('click', () => { setOpen(panel, false); toggle.focus(); });
    $(panel.section)?.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || !document.body.hasAttribute(panel.attr) || !onEarth()) return;
      e.stopPropagation(); setOpen(panel, false); toggle.focus();
    });
  }
  window.addEventListener('videoscope:view-changed', () => { if (!onEarth()) for (const p of PANELS) setOpen(p, false); });
}
