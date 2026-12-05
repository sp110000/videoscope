// Layer «Departamentos, estados y provincias»: the first-level divisions of the selected country, from Natural Earth
// 1:10m Admin 1 (public domain; docs/data/regions, built by scripts/build-regions.mjs). Served by this site, one file per
// country, downloaded only when a country is selected with the layer on, then kept in memory (and by the Service Worker
// for offline use). Both engines draw them: geo-render.js on the canvas, geo-gl.js with MapLibre.
// They are drawing and orientation only: not places of the ontology, and nothing is associated with them.
import { S, countryOf, status } from './geo-state.js';
import { decodeDivisions, pointInCountry } from './geo.js';

export const DIVISIONS_LAYER = 'divisiones';
const BASE = new URL('../data/regions/', import.meta.url);
const D = { index: null, lists: new Map(), loading: new Map(), failed: new Set() };

export const divisionsOn = () => S.layers.has(DIVISIONS_LAYER);
const fileOf = key => { const c = countryOf(key); return c ? c.code || c.a3 : null; };

/** Divisions of the selected country when the layer is on and they are loaded; otherwise null. */
export function currentDivisions() {
  return divisionsOn() && S.selected ? D.lists.get(S.selected) || null : null;
}

/** The division under a point [lon, lat] (only within the selected country), or null. */
export function divisionAt(point) {
  return currentDivisions()?.find(d => pointInCountry(point, d)) || null;
}

async function index() {
  D.index ||= fetch(new URL('index.json', BASE)).then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))).then(j => j?.countries || {});
  D.index.catch(() => { D.index = null; });
  return D.index;
}

/**
 * Starts loading the divisions of the selected country if the layer is on and they are not loaded yet; `redraw` runs
 * when they arrive. Cheap when there is nothing to do (called on every frame).
 */
export function wantDivisions(redraw) {
  const key = S.selected;
  if (!divisionsOn() || !key || D.lists.has(key) || D.loading.has(key) || D.failed.has(key)) return;
  const file = fileOf(key);
  if (!file) return;
  const job = (async () => {
    const counts = await index();
    if (!counts[file]) { D.lists.set(key, []); return; } // Natural Earth has no divisions for this country
    const r = await fetch(new URL(`${file}.json`, BASE));
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    D.lists.set(key, decodeDivisions(await r.json()));
  })();
  D.loading.set(key, job);
  job.then(() => { D.loading.delete(key); if (S.selected === key) redraw(); },
    () => {
      D.loading.delete(key); D.failed.add(key); // not retried in a loop; a reload tries again
      if (S.selected === key) status(`No se pudieron cargar los departamentos, estados o provincias de ${countryOf(key)?.name || 'este país'}${navigator.onLine === false ? ' (sin conexión y sin guardar en este dispositivo)' : ''}.`, true);
    });
}
