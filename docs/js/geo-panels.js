// Every screen of the menu from the globe and the map: the SAME sections shown as a panel on demand, with all their
// functions. Nothing is duplicated. One panel at a time (the YouTube access card can open over it). The menu views
// keep working as before.
import { $ } from './geo-state.js';
import { resize } from './geo-render.js';

export const PANELS = [
  ['overview', 'Centro de mando', 'panel-overview'], ['graph', 'Grafo', 'graph'], ['discover', 'Descubrir', 'discover-panel'],
  ['channels', 'Canales', 'reference-channels'], ['research', 'Investigación', 'research'], ['growth', 'Crecimiento', 'growth'],
  ['analytics', 'Analítica', 'own-analytics'], ['content', 'Laboratorio', 'title-lab'], ['decisions', 'Decisiones', 'decisions'],
  ['analyst', 'Analista IA', 'local-ai'], ['workspace', 'Espacio de trabajo', 'panel-workspace']
].map(([key, label, section]) => ({ key, label, section, toggle: `geo-${key}-toggle`, close: `geo-${key}-close` }));
const onEarth = () => ['globe', 'map'].includes(document.body.dataset.view);

function setOpen(panel, open) {
  const current = document.body.dataset.geoPanel;
  for (const p of PANELS) {
    const on = open && p === panel;
    $(p.section)?.classList.toggle('geo-open', on);
    $(p.toggle)?.setAttribute('aria-expanded', String(on));
  }
  if (open) document.body.dataset.geoPanel = panel.key;
  else if (current === panel.key) delete document.body.dataset.geoPanel;
  if (open) {
    $(panel.section)?.focus({ preventScroll: true });
    // Screens that draw only when shown (Centro de mando, Grafo) draw now.
    window.dispatchEvent(new CustomEvent('videoscope:panel-opened', { detail: { view: panel.key } }));
  }
}

/** Opens a screen as a panel over the globe or the map (used by the country panel: «Ver en el grafo», …). */
export function openPanel(key) {
  const panel = PANELS.find(p => p.key === key);
  if (panel && document.body.dataset.geoPanel !== key) setOpen(panel, true);
}

export function initPanels() {
  const bar = $('geo-panel-buttons');
  if (!bar || bar.childElementCount) return;
  for (const panel of PANELS) {
    const section = $(panel.section);
    if (!section) continue;
    section.classList.add('geo-view-panel');
    if (!section.hasAttribute('tabindex')) section.tabIndex = -1;
    const toggle = document.createElement('button');
    Object.assign(toggle, { id: panel.toggle, type: 'button', className: 'button secondary', textContent: panel.label });
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', panel.section);
    toggle.addEventListener('click', () => setOpen(panel, document.body.dataset.geoPanel !== panel.key));
    bar.append(toggle);
    const close = document.createElement('button');
    Object.assign(close, { id: panel.close, type: 'button', className: 'button tertiary geo-screen-close', textContent: `Cerrar ${panel.label}` });
    close.addEventListener('click', () => { setOpen(panel, false); toggle.focus(); });
    section.prepend(close);
    section.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || document.body.dataset.geoPanel !== panel.key || !onEarth()) return;
      e.stopPropagation(); setOpen(panel, false); toggle.focus();
    });
  }
  window.addEventListener('videoscope:view-changed', () => { if (!onEarth()) for (const p of PANELS) setOpen(p, false); });
  // The toolbar grows to two or three rows with these buttons (and when the window narrows): panels and the country
  // panel are placed below it, so its height is followed, not only measured once.
  const toolbar = document.querySelector('#geo .geo-toolbar');
  if (toolbar && 'ResizeObserver' in window) new ResizeObserver(() => resize()).observe(toolbar);
  resize();
}

/** Whether a screen is visible now: as its own view or as a panel over the globe or the map. */
export const isShowing = view => document.body.dataset.view === view || (onEarth() && document.body.dataset.geoPanel === view);
