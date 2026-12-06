// Shared loading of MapLibre GL JS (BSD-3, copied into docs/vendor/maplibre) for «Calles» and the MapLibre globe.
// Imported only when one of them is used; the worker is a module of this same site (no blob:, no extra CSP).
import { $ } from './geo-state.js';

const VENDOR = new URL('../vendor/maplibre/', import.meta.url);
let lib = null;

export function library() {
  if (!lib) {
    lib = import(new URL('maplibre-gl.js', VENDOR).href).then(m => { m.setWorkerUrl(new URL('maplibre-gl-worker.js', VENDOR).href); return m; });
    lib.catch(() => { lib = null; });
  }
  return lib;
}

export function stylesheet() {
  if (document.getElementById('maplibre-css')) return;
  const l = document.createElement('link');
  l.id = 'maplibre-css'; l.rel = 'stylesheet'; l.href = new URL('maplibre-gl.css', VENDOR).href;
  document.head.append(l);
}

/** Room left by the floating toolbar, the drawer and the country panel, so a fitted country is not hidden behind them. */
export function stagePadding() {
  const stage = $('geo-stage');
  const w = stage?.clientWidth || 800, h = stage?.clientHeight || 600;
  const top = Number.parseFloat(getComputedStyle($('geo')).getPropertyValue('--geo-top')) || 24;
  const panel = $('geo-panel'), drawer = $('geo-drawer');
  const right = panel && panel.offsetParent && $('geo').hasAttribute('data-panel-open') ? panel.offsetWidth + 24 : 24;
  const left = drawer?.classList.contains('open') ? drawer.offsetWidth + 24 : 24;
  // Never ask for more padding than the map has (small screens): MapLibre would not fit the country.
  const k = Math.min(1, (w * 0.6) / (left + right), (h * 0.6) / (top + 40));
  return { top: top * k, right: right * k, bottom: 40 * k, left: left * k };
}

// Credits of third-party map data in the stage's attribution line, written here (never the provider's HTML). Owners: the
// «Calles» view's own map (geo-streets.js), and the street map and the detailed relief of the MapLibre engine (geo-gl.js).
const credits = { original: null, by: new Map() };
const link = (text, href) => { const a = document.createElement('a'); a.textContent = text; a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
/** Shows `parts` ([[text, url], …]) for `owner`, or removes them (null); with none left, the original line comes back. */
export function setMapCredits(owner, parts) {
  const p = document.querySelector('#geo-stage .geo-attribution');
  if (!p) return;
  if (credits.original === null) credits.original = p.textContent;
  if (parts) credits.by.set(owner, parts); else credits.by.delete(owner);
  // Every owner's credits (streets, detailed relief…), each one once.
  const seen = new Set(), shown = [...credits.by.values()].flat().filter(([t, h]) => !seen.has(`${t}\n${h}`) && seen.add(`${t}\n${h}`));
  if (!shown.length) { p.textContent = credits.original; return; }
  const links = shown.map(([t, h]) => link(t, h));
  p.replaceChildren(...links.flatMap((a, i) => (i ? [' · ', a] : [a])));
}

/** Message for a MapLibre start-up error. */
export const startError = err => (/webgl/i.test(String(err?.message))
  ? 'Este navegador no puede usar WebGL (no está disponible o está desactivado).'
  : `No se pudo iniciar MapLibre: ${String(err?.message || err).slice(0, 160)}`);
