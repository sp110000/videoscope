// «Calles»: the 2D map view with an OpenStreetMap street map. Same toolbar, panels, country panel and selection as the
// Globe and the Map. Since 0.34.0 it is a shortcut: with the MapLibre engine (geo-gl.js) the streets are drawn on the
// same map as the Mapa 2D, under our countries, divisions, connections and bubbles. With the classic engine (or if
// MapLibre fails) this module draws its own street map instead, as before; the canvas comes back on «Mapa 2D».
// Either way this module asks first (notice), keeps the provider and style choices, and explains failures.
// MapLibre GL JS is loaded from this site (docs/vendor/maplibre) only when needed. The provider's style, tiles, fonts
// and icons come from the provider chosen in streets.js. If anything fails (no WebGL, no connection, provider down),
// the view says so and the Globe and the Mapa 2D keep working.
import { $, el, button, S, reduceMotion, status, countryOf, nameOf } from './geo-state.js';
import { STREET_PROVIDERS, STREET_STYLES, FIX_THE_MAP, readPrefs, writePrefs, styleUrl, cameraFor } from './streets.js';
import { library, stylesheet, stagePadding, startError, setMapCredits } from './maplibre-loader.js';
import { glUsable, glStreets, glStreetsLayer } from './geo-gl.js';

const LOAD_TIMEOUT_MS = 30000;
const T = { lib: null, map: null, ready: false, loading: false, active: false, view: false, consent: false, prefs: readPrefs(), focused: '', tileWarnAt: 0, timer: 0, gen: 0, camera: null };

/** This module's own street map is showing (classic engine): the toolbar's buttons act on it. */
export const streetsActive = () => T.active;
/** The «Calles» view is open (own map or MapLibre engine). */
export const streetsView = () => T.view;
const provider = () => STREET_PROVIDERS[T.prefs.provider];

function box() {
  let b = $('geo-streets');
  if (!b) { b = el('div', undefined, 'geo-streets'); b.id = 'geo-streets'; $('geo-canvas').after(b); }
  return b;
}

// ---------- credits (written by maplibre-loader.js, never the provider's HTML) ----------
const showCredits = on => setMapCredits('streets', on ? [...provider().credits, FIX_THE_MAP] : null);

// ---------- notice before loading (and after a failure) ----------
function notice({ error = '', busy = false } = {}) {
  const p = provider();
  const card = el('div', undefined, 'geo-streets-notice');
  card.id = 'geo-streets-notice';
  card.setAttribute('role', 'region'); card.setAttribute('aria-label', 'Mapa de calles');
  card.append(el('h3', 'Mapa de calles'),
    el('p', `Calles, edificios, ríos y lugares de OpenStreetMap, dibujados en tu navegador. Al cargarlo, el mapa se descarga de ${p.label}: ese servicio recibe tu dirección IP y la zona que miras. VideoScope no le envía nada más y no usa tu ubicación.`, 'module-help'),
    el('p', `${p.label}: ${p.note} Proveedor y estilo se cambian en «☰ Capas, vista y lugares».`, 'source-note'));
  const say = el('p', busy ? `Cargando el mapa de calles de ${p.label}…` : error, `module-status${error ? ' error' : ''}`);
  say.id = 'geo-streets-message'; say.setAttribute('role', 'status');
  const auto = Object.assign(document.createElement('input'), { type: 'checkbox', id: 'geo-streets-auto', checked: T.prefs.auto });
  auto.addEventListener('change', () => { T.prefs = writePrefs({ ...T.prefs, auto: auto.checked }); syncOptions(); });
  const autoLabel = el('label', undefined, 'check'); autoLabel.append(auto, ' Cargar sin preguntar en este dispositivo');
  const go = button(error ? 'Reintentar' : `Cargar mapa de calles (${p.label})`, () => start(), 'button primary');
  go.id = 'geo-streets-load'; go.disabled = busy;
  const actions = el('div', undefined, 'geo-streets-actions');
  actions.append(go);
  if (error) {
    const other = Object.keys(STREET_PROVIDERS).find(k => k !== T.prefs.provider);
    const alt = button(`Probar con ${STREET_PROVIDERS[other].label}`, () => { T.prefs = writePrefs({ ...T.prefs, provider: other }); syncOptions(); start(); });
    alt.id = 'geo-streets-other';
    actions.append(alt);
  }
  const back = el('a', 'Volver al Mapa 2D', 'button secondary'); back.href = '#map';
  actions.append(back);
  card.append(say, autoLabel, actions);
  box().replaceChildren(card);
}

// ---------- the map ----------
function focus(key) {
  if (!T.map || !T.ready) return;
  const cam = cameraFor(countryOf(key));
  if (!cam) return;
  const duration = reduceMotion() ? 0 : 900;
  if (cam.bounds) T.map.fitBounds(cam.bounds, { padding: stagePadding(), duration, maxZoom: 9 });
  else T.map.easeTo({ center: cam.center, zoom: cam.zoom, padding: stagePadding(), duration });
  T.focused = key;
  box().dataset.focus = key;
}

function fail(message) {
  clearTimeout(T.timer);
  T.gen += 1; // a load still in flight must not replace this message
  if (T.map) { try { T.map.remove(); } catch { /* already gone */ } }
  T.map = null; T.ready = false; T.loading = false;
  delete box().dataset.focus;
  notice({ error: message });
  status(message, true);
}

/** (Re)loads the street map with the current provider and style. A newer call wins over one still loading. */
export async function start() {
  // With the MapLibre engine the streets go on its map: the notice's button is the consent.
  if (T.view && glUsable()) { T.consent = true; box().replaceChildren(); box().hidden = true; glStreets('view', true); return; }
  T.consent = true;
  const gen = ++T.gen;
  const p = provider();
  clearTimeout(T.timer);
  showCredits(T.active); // credits always match the provider being loaded
  // Keep where the user was when the provider or style changes.
  // (Kept until a map finishes loading: two quick changes in a row must not lose it.)
  if (T.map && T.ready) T.camera = { center: T.map.getCenter().toArray(), zoom: T.map.getZoom() };
  const camera = T.camera;
  if (T.map) { try { T.map.remove(); } catch { /* already gone */ } T.map = null; }
  T.ready = false;
  if (navigator.onLine === false) { fail('Sin conexión: el mapa de calles necesita internet. El Globo 3D y el Mapa 2D funcionan sin conexión.'); return; }
  T.loading = true;
  notice({ busy: true });
  let lib;
  try { stylesheet(); lib = await library(); }
  catch { if (gen === T.gen) fail('No se pudo cargar el programa del mapa de calles desde este sitio. Recarga la página e inténtalo de nuevo.'); return; }
  if (gen !== T.gen) return;
  if (!T.active) { T.loading = false; notice(); return; }
  const host = el('div', undefined, 'geo-streets-map'); host.id = 'geo-streets-map';
  box().replaceChildren(host);
  let map;
  try {
    map = T.map = new lib.Map({
      container: host, style: styleUrl(T.prefs.provider, T.prefs.style), center: camera?.center || [-66, 8], zoom: camera?.zoom ?? 2, attributionControl: false,
      fadeDuration: reduceMotion() ? 0 : 300,
      locale: { 'Map.Title': `Mapa de calles de OpenStreetMap (${p.label}). Arrastra o usa las flechas para desplazarte; + y − para acercar o alejar.` }
    });
  } catch (err) {
    fail(`No se pudo dibujar el mapa de calles. ${startError(err)} El Globo 3D y el Mapa 2D siguen funcionando.`);
    return;
  }
  T.timer = setTimeout(() => { if (T.map === map && !T.ready) fail(`${p.label} no respondió en 30 segundos. Prueba de nuevo o con el otro proveedor.`); }, LOAD_TIMEOUT_MS);
  // «Calles» is a flat map: a provider style that asks for the globe projection (VersaTiles) is shown flat too.
  map.on('style.load', () => { if (T.map === map && map.getProjection?.()?.type !== 'mercator') map.setProjection({ type: 'mercator' }); });
  map.on('error', e => {
    if (T.map !== map) return;
    const code = e?.error?.status ? ` (error ${e.error.status})` : '';
    if (!T.ready) { fail(`No se pudo cargar el mapa de calles de ${p.label}${code}. Prueba de nuevo, con el otro proveedor o vuelve al Mapa 2D.`); return; }
    // Once shown, a missing tile leaves a gap: say it, at most every 30 seconds.
    if (Date.now() - T.tileWarnAt > 30000) { T.tileWarnAt = Date.now(); status(`Algunas partes del mapa de calles no se pudieron descargar de ${p.label}${code}.`, true); }
  });
  map.on('load', () => {
    if (T.map !== map) return;
    clearTimeout(T.timer);
    T.ready = true; T.loading = false;
    status(`Mapa de calles de ${p.label}, estilo «${STREET_STYLES[T.prefs.style]}». Datos de OpenStreetMap.${S.selected ? ` Seleccionado: ${nameOf(S.selected)}.` : ''}`);
    T.camera = null;
    if (camera) { T.focused = S.selected; if (S.selected) box().dataset.focus = S.selected; } else if (S.selected) focus(S.selected);
  });
}

// ---------- options in «☰ Capas, vista y lugares» ----------
function syncOptions() {
  const fs = $('geo-streets-options');
  if (!fs) return;
  T.prefs = readPrefs();
  fs.hidden = !T.view && !glStreetsLayer();
  $('geo-streets-provider').value = T.prefs.provider;
  $('geo-streets-style').value = T.prefs.style;
  $('geo-streets-auto-pref').checked = T.prefs.auto;
  const auto = $('geo-streets-auto'); if (auto) auto.checked = T.prefs.auto;
}
function buildOptions() {
  if ($('geo-streets-options')) return;
  const fs = el('fieldset', undefined, 'geo-view-options geo-streets-options'); fs.id = 'geo-streets-options';
  fs.append(el('legend', 'Mapa de calles'));
  const select = (id, label, entries, prop) => {
    const s = document.createElement('select'); s.id = id;
    for (const [v, t] of entries) s.append(new Option(t, v));
    s.addEventListener('change', () => {
      T.prefs = writePrefs({ ...T.prefs, [prop]: s.value });
      if (T.map || T.loading) start(); else if (T.active) { showCredits(true); notice(); }
      else S.gl?.refresh(); // the MapLibre engine reloads its streets with the new choice
    });
    const l = el('label', label, 'form-label'); l.append(s); return l;
  };
  const auto = Object.assign(document.createElement('input'), { type: 'checkbox', id: 'geo-streets-auto-pref' });
  auto.addEventListener('change', () => { T.prefs = writePrefs({ ...T.prefs, auto: auto.checked }); syncOptions(); });
  const autoLabel = el('label', undefined, 'check'); autoLabel.append(auto, ' Cargar sin preguntar en este dispositivo');
  fs.append(select('geo-streets-provider', 'Proveedor', Object.entries(STREET_PROVIDERS).map(([k, p]) => [k, p.label]), 'provider'),
    select('geo-streets-style', 'Estilo', Object.entries(STREET_STYLES), 'style'), autoLabel,
    el('p', 'Ambos son gratuitos, sin clave y con datos de OpenStreetMap. El proveedor elegido recibe tu IP y la zona que miras.', 'source-note'));
  const anchor = document.querySelector('#geo-drawer .geo-view-options');
  if (anchor) anchor.after(fs); else $('geo-drawer')?.prepend(fs);
}

// ---------- lifecycle ----------
/** Turns the street map on (view «Calles») or off (any other view). Called by geo-ui on every view change. */
export function setStreets(on) {
  T.view = on;
  const gl = on && glUsable();
  T.active = on && !gl;
  buildOptions(); syncOptions();
  const b = box();
  if (gl) {
    // The MapLibre engine draws the streets: this module's own map (from the classic engine) is not needed.
    if (T.map) { T.gen += 1; clearTimeout(T.timer); try { T.map.remove(); } catch { /* already gone */ } T.map = null; T.ready = false; T.loading = false; }
    showCredits(false);
    // Already accepted (here, with «Cargar sin preguntar» or by turning on the street layer): no notice.
    if (T.consent || T.prefs.auto || glStreetsLayer()) { T.consent = true; b.replaceChildren(); b.hidden = true; glStreets('view', true); } else { glStreets('view', false); b.hidden = false; notice(); }
    return;
  }
  glStreets('view', false);
  showCredits(on);
  b.hidden = !on;
  if (!on) return;
  if (T.map) { T.map.resize(); if (T.ready && S.selected && S.selected !== T.focused) focus(S.selected); return; }
  if (T.loading) return;
  if (T.prefs.auto || T.consent) start(); else notice();
}

export function streetsZoom(step) { if (T.map && T.ready) step > 0 ? T.map.zoomIn() : T.map.zoomOut(); }
export function streetsReset() {
  if (!T.map || !T.ready) return;
  if (S.selected) focus(S.selected); else T.map.jumpTo({ center: [-66, 8], zoom: 2 });
}

export function initStreets() {
  // Registered after geo-ui's own listener: S.selected is already updated when this runs.
  window.addEventListener('videoscope:selection-changed', () => { if (T.active && S.selected && S.selected !== T.focused) focus(S.selected); });
  // The MapLibre engine could not load the streets: in «Calles», explain it here and offer the other provider.
  window.addEventListener('videoscope:streets-failed', e => { if (T.view && !T.active) { box().hidden = false; notice({ error: e.detail.message }); } });
  // The engine changed (chosen, or MapLibre failed): «Calles» switches between the engine's map and its own.
  window.addEventListener('videoscope:globe-engine', () => { if (T.view) setStreets(true); });
  window.addEventListener('videoscope:streets-layer', () => { if (glStreetsLayer()) T.consent = true; syncOptions(); });
}
