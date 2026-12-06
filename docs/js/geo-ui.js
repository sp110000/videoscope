// Geographic interface: Globe 3D and Map 2D over the same objects, actions and selection as the rest of
// VideoScope. Loaded on demand (dynamic import) when one of those views opens; nothing else depends on it.
// Rendering: Canvas 2D (orthographic and equirectangular projections), no WebGL, no tiles, no third-party
// requests. Optional, chosen by the user: the MapLibre engine (geo-gl.js), WebGL with the same data and our own style,
// and the «Calles» view (geo-streets.js), a street map of OpenStreetMap loaded only when asked.
// See GEO.md for the technology evaluation and the data-integrity rules.
// Split into geo-state.js (state and helpers), geo-render.js (canvas) and geo-panel.js (panel and list).
import { listAllRecords } from './db.js';
import { buildGraph, isPlaceKey } from './ontology.js';
import { decodeCountries, GEO_DATA_URL, normalizeText, searchPlaces, subsolarPoint, REGIONS_ES } from './geo.js';
import { aggregateByPlace, audienceSummary, buildGazetteer, CERTAINTY, collectRelations, connections, filterRelations, GEO_RELATIONS, PROVENANCE_GROUPS, subjectLabel } from './geo-model.js';
import { geoObservations } from './geo-observations.js';
import { currentSelection } from './selection.js';
import { $, el, reduceMotion, LAYERS_EXTRA, COLORS, S, reliefOn, status, visible, countryOf, inRegion } from './geo-state.js';
import { shading, loadRelief, requestDraw, resize, focusPlace, focusPoint, selectPlace, bindCanvas, setZoom, resetView } from './geo-render.js';
import { renderList, renderPanel } from './geo-panel.js';
import { initAccess } from './geo-access.js';
import { initPanels } from './geo-panels.js';
import { initStreets, setStreets, streetsActive, streetsReset, streetsView, streetsZoom } from './geo-streets.js';
import { glProblem, initGl, syncGl } from './geo-gl.js';
import { loadCities, searchCities, popLabel } from './cities.js';
import { pinsOf } from './globe-gl.js';
import { readLayerPrefs, writeLayerPrefs, forgetLayerPrefs, VIEW_TOGGLES } from './geo-prefs.js';


// ---------- data ----------
export async function refreshData() {
  S.records = await listAllRecords();
  S.graph = buildGraph(S.records);
  S.all = collectRelations({ records: S.records, observations: geoObservations(), gazetteer: S.gazetteer, countries: S.countries });
  applyFilters();
}

export function applyFilters() {
  const layers = [...S.layers].filter(l => GEO_RELATIONS[l]);
  S.filtered = filterRelations(S.all.relations, { ...S.filters, layers }).filter(r => !S.region || (countryOf(r.place) && inRegion(countryOf(r.place))));
  S.places = aggregateByPlace(S.filtered);
  S.arcs = S.layers.has('conexiones') ? connections(S.filtered, geoObservations()).filter(a => countryOf(a.from) && countryOf(a.to)) : [];
  S.shade = shading();
  if (S.layers.has('ciudades') && !S.cities) {
    status('Cargando ciudades (Natural Earth, 160 KB comprimidos, desde este mismo sitio)…');
    loadCities().then(c => { S.cities = c; status(`Ciudades: ${c.length} de Natural Earth (dominio público). Se muestran más al acercar.`); renderLegend(); requestDraw(); window.dispatchEvent(new Event('videoscope:geo-cities')); })
      .catch(() => status('No se pudieron cargar las ciudades.', true));
  }
  renderList();
  renderPanel();
  if (S.canvas) renderLegend(); // cities and pins come and go with the layers and the data
  requestDraw();
}

// «Colorear por»: relations (default), your audience (share in the latest country report) or opportunities
// (open hypotheses you associated with the place). Each mode shades only places with evidence for it.
export function buildControls() {
  const layers = $('geo-layers');
  layers.replaceChildren(el('legend', 'Capas'));
  for (const [id, label] of [...Object.entries(GEO_RELATIONS).map(([k, d]) => [k, d.label]), ...Object.entries(LAYERS_EXTRA)]) {
    const l = el('label', undefined, 'check'); const i = document.createElement('input');
    i.type = 'checkbox'; i.checked = S.layers.has(id); i.value = id;
    i.addEventListener('change', () => { if (i.checked) S.layers.add(id); else S.layers.delete(id); applyFilters(); });
    l.append(i, ` ${label}`); layers.append(l);
  }
  const dayNight = $('geo-daynight');
  if (dayNight) dayNight.addEventListener('change', () => { S.dayNight = dayNight.checked; S.sun = subsolarPoint(new Date()); renderLegend(); requestDraw(); });
  const relief = $('geo-relief');
  if (relief) relief.addEventListener('change', async () => {
    S.relief.on = relief.checked;
    if (S.relief.on && !S.relief.src) {
      const loading = 'Cargando el relieve (250 KB, desde este mismo sitio)…';
      status(loading);
      // «Cargado» only if nothing else was said meanwhile (the detailed relief or the 3D terrain, which turn it on).
      try { await loadRelief(); if ($('geo-status')?.textContent === loading) status('Relieve cargado: Natural Earth 1:50m, dominio público.'); }
      catch { S.relief.on = relief.checked = false; status('No se pudo cargar el relieve.', true); }
    }
    renderLegend(); requestDraw();
  });
  const colorBy = $('geo-color');
  if (colorBy) colorBy.addEventListener('change', () => { S.colorBy = colorBy.value; applyFilters(); renderLegend(); });
  const groups = $('geo-groups');
  groups.replaceChildren(el('legend', 'Tipo de fuente'));
  for (const [id, g] of Object.entries(PROVENANCE_GROUPS)) {
    const l = el('label', undefined, 'check'); const i = document.createElement('input');
    i.type = 'checkbox'; i.checked = true; i.value = id;
    i.addEventListener('change', () => { S.filters.groups = [...groups.querySelectorAll('input:checked')].map(x => x.value); applyFilters(); });
    l.append(i, ` ${g.label}`); groups.append(l);
  }
  for (const [id, prop] of [['geo-topic', 'topic'], ['geo-from', 'from'], ['geo-to', 'to'], ['geo-coverage', 'coverage']]) $(id).addEventListener(id === 'geo-topic' ? 'input' : 'change', () => { S.filters[prop] = $(id).value; applyFilters(); });
  const region = $('geo-region');
  region.replaceChildren(new Option('Todas las regiones', ''));
  for (const [reg, label] of Object.entries(REGIONS_ES)) {
    const subs = [...new Set(S.countries.filter(c => c.region === reg).map(c => c.subregion))];
    if (!subs.length) continue;
    const group = document.createElement('optgroup'); group.label = label;
    group.append(new Option(`${label} (toda la región)`, `reg:${reg}`), ...subs.map(s => new Option(S.countries.find(c => c.subregion === s).subregionEs, `sub:${s}`)));
    region.append(group);
  }
  region.addEventListener('change', () => {
    S.region = region.value;
    const members = S.countries.filter(inRegion);
    if (S.region && members.length) {
      const lon = members.reduce((s, c) => s + c.label[0], 0) / members.length, lat = members.reduce((s, c) => s + c.label[1], 0) / members.length;
      if (S.gl) S.gl.center([lon, lat]);
      else if (S.mode === 'globe') S.anim = reduceMotion() ? null : { start: performance.now(), duration: 650, props: { lon0: [S.lon0, S.lon0 + (((lon - S.lon0 + 540) % 360) - 180)], lat0: [S.lat0, Math.max(-60, Math.min(60, lat))] } };
      if (reduceMotion() && S.mode === 'globe' && !S.gl) { S.lon0 = lon; S.lat0 = lat; }
      status(`Región: ${region.selectedOptions[0].textContent} · ${members.length} países.`);
    }
    applyFilters();
  });
  const names = $('geo-places');
  names.replaceChildren(...S.countries.map(c => new Option(c.name)));
  const search = $('geo-search');
  // Enter and leaving the field both fire: a place already selected is not selected again (that rewrote the panel and its status).
  // An exact country name wins; then an exact city name; then the best country; then the best city (Natural Earth,
  // offline, from this site). «Ciudad, País» always looks for a city.
  const goCountry = c => { S.found = null; if (c.key !== S.selected) selectPlace(c.key); else requestDraw(); };
  const go = async () => {
    const value = search.value.trim();
    if (!value) return;
    const country = searchPlaces(value, S.countries)[0], comma = value.includes(',');
    const q = normalizeText(value);
    if (country && !comma && [country.name, country.neName, country.en, ...(country.alt || []), country.code, country.a3].filter(Boolean).map(normalizeText).includes(q)) { goCountry(country); return; }
    const city = await bestCity(value);
    if (city && (comma || city.score === 0 || !country)) { if (S.found?.id !== city.city.id) goCity(city.city); return; }
    if (country) { goCountry(country); return; }
    status(`No se encontró «${value}» entre países ni ciudades.`, true);
  };
  search.addEventListener('change', go);
  // Suggestions: countries, and (from two letters) the cities that match, as «Ciudad, País».
  let typed = 0;
  search.addEventListener('input', () => {
    const value = search.value, mine = ++typed;
    if (normalizeText(value).length < 2 || value.includes(',')) { if (names.dataset.cities) { names.replaceChildren(...S.countries.map(c => new Option(c.name))); delete names.dataset.cities; } return; }
    loadCities().then(cities => {
      if (mine !== typed) return;
      const hits = searchCities(value, cities, { limit: 8 }).map(h => new Option(cityLabel(h.city), cityLabel(h.city)));
      names.replaceChildren(...hits, ...S.countries.map(c => new Option(c.name)));
      names.dataset.cities = '1';
    }).catch(() => {});
  });
  search.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  // In «Calles» with the classic engine the same buttons act on its own street map; with the MapLibre engine, on its
  // globe or map (with or without streets).
  $('geo-zoom-in').addEventListener('click', () => (streetsActive() ? streetsZoom(1) : S.gl ? S.gl.zoom(1) : setZoom(S.zoom * 1.4)));
  $('geo-zoom-out').addEventListener('click', () => (streetsActive() ? streetsZoom(-1) : S.gl ? S.gl.zoom(-1) : setZoom(S.zoom / 1.4)));
  $('geo-reset').addEventListener('click', () => (streetsActive() ? streetsReset() : S.gl ? S.gl.reset() : resetView()));
  const rotate = $('geo-rotate');
  S.autoRotate = rotate.checked = !reduceMotion() && rotate.checked;
  rotate.addEventListener('change', () => { S.autoRotate = rotate.checked; requestDraw(); });
  $('geo-nomap').addEventListener('change', e => { S.noMap = e.target.checked; $('geo-stage').hidden = S.noMap; setImmersive(); syncGl(); if (!S.noMap) { resize(); requestDraw(); } });
  // Drawer with view options, layers, filters, legend and the list of places (left side over the globe on wide screens).
  const toggle = $('geo-drawer-toggle'), drawer = $('geo-drawer');
  const setDrawer = open => { toggle.setAttribute('aria-expanded', String(open)); drawer.classList.toggle('open', open); };
  toggle.addEventListener('click', () => setDrawer(toggle.getAttribute('aria-expanded') !== 'true'));
  drawer.addEventListener('keydown', e => { if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') { e.stopPropagation(); setDrawer(false); toggle.focus(); } });
  setImmersive();
  renderLegend();
}

export function renderLegend() {
  const root = $('geo-legend');
  root.replaceChildren(el('summary', 'Cómo leer el globo y el mapa'));
  const swatch = (color, text) => { const p = el('p', undefined, 'geo-swatch'); const s = el('span'); s.style.background = color; p.append(s, ` ${text}`); return p; };
  if (reliefOn()) root.append(el('p', 'Fondo: relieve sombreado e hipsometría de Natural Earth 1:50m (NE1_50M_SR_W, dominio público), alojado en este sitio y reducido a 2048×1024. Es una ilustración del terreno, no una imagen de satélite ni de una fecha concreta.', 'module-help'));
  if (S.layers.has('ciudades')) root.append(swatch(COLORS.city, 'Ciudades y pueblos: Natural Earth 1:10m Populated Places (dominio público), alojado en este sitio. Aparecen más al acercar; las capitales, más grandes. Sólo ubican ciudades: no dicen nada de tu audiencia.'));
  if (pinsOf(S.filtered).length) root.append(swatch(COLORS.pin, 'Tus pines: asociaciones con un país que fijaste en una ciudad, cada una con su justificación y su fuente.'));
  if (S.dayNight) root.append(swatch('rgba(2,6,20,0.9)', `Noche ahora, aproximada (Sol bajo el horizonte en el punto central de cada país, según la hora de este dispositivo; punto subsolar ${S.sun ? `${S.sun.lat.toFixed(1)}°, ${S.sun.lon.toFixed(1)}°` : ''}). Orienta, no mide nada.`));
  if (S.shade?.mode === 'audiencia') root.append(swatch('rgba(244,162,97,1)', `Más intenso: mayor porcentaje de las visualizaciones de tu canal (último informe de país; ${S.shade.map.size} país(es) con datos). Sin informe no se colorea nada.`));
  if (['audiencia', 'cambio'].includes(S.shade?.mode)) root.append(audienceLegend(S.shade.mode));
  if (S.shade?.mode === 'oportunidades') root.append(swatch('rgba(233,196,106,1)', `Más intenso: más hipótesis abiertas que asociaste al país (${S.shade.map.size} país(es)). Es tu juicio con evidencia, no una medición.`));
  root.append(swatch(COLORS.dossier, 'País con objetos que asociaste tú (expediente)'), swatch(COLORS.signal, 'País sólo con señales (menciones, fuentes, datos de YouTube)'),
    swatch(COLORS.selected, 'País seleccionado'), swatch(COLORS.arcDossier, 'Conexión: un mismo objeto asociado a ambos lugares'), swatch(COLORS.arcChannel, 'Conexión: país declarado del canal → ubicación declarada de su video'),
    swatch(COLORS.point, 'Punto: coordenadas declaradas de un video (campo obsoleto de YouTube, puede faltar)'));
  const dl = el('dl', undefined, 'geo-defs');
  for (const def of Object.values(GEO_RELATIONS)) dl.append(el('dt', `${def.label} · certeza ${CERTAINTY[def.certainty].toLowerCase()}`), el('dd', def.note));
  root.append(dl, el('p', 'VideoScope no solicita ni usa tu ubicación. Un video sobre un lugar no se presenta como grabado allí. Ningún dato sin fuente, fecha y evidencia se dibuja.', 'module-help'));
}

export function renderUnresolved() {
  const root = $('geo-unresolved');
  if (!root) return;
  root.replaceChildren(el('summary', `Datos sin ubicación asignada (${S.all.unresolved.length + S.all.rejected.length})`));
  if (!S.all.unresolved.length && !S.all.rejected.length) root.append(el('p', 'Ninguno.', 'notes-empty'));
  for (const u of S.all.unresolved) root.append(el('p', `${subjectLabel(u.subject.type)} «${u.subject.title}»: «${u.text}». ${u.reason}`, 'source-note'));
  for (const r of S.all.rejected) root.append(el('p', `Relación descartada (${r.problems.join(', ')}): ${r.relation.subject?.title || ''}`, 'source-note'));
}

// ---------- lifecycle ----------
/** Globe/map fill the screen (menu on the right, controls over the globe) unless «Ver sin mapa» is on; CSS applies it on wide screens. */
export function setImmersive() { document.body.classList.toggle('geo-immersive', !S.noMap); }

export function onView(view) {
  setStreets(view === 'map' && document.body.dataset.basemap === 'streets');
  if (!['globe', 'map'].includes(view)) { syncGl(); return; }
  if (S.mode !== view) { S.mode = view; S.zoom = 1; S.panX = 0; S.panY = 0; }
  syncGl();
  $('geo-canvas').setAttribute('aria-roledescription', view === 'globe' ? 'globo interactivo' : 'mapa interactivo');
  const mode = streetsView() ? 'streets' : view;
  for (const a of document.querySelectorAll('[data-geo-mode]')) a.setAttribute('aria-current', String(a.dataset.geoMode === mode));
  resize();
  if (S.selected) focusPlace(S.selected);
  renderPanel();
  requestDraw();
}

export function onExternalSelection({ key, origin }) {
  if (origin === 'geo') return;
  if (isPlaceKey(key)) { S.recordContext = ''; selectPlace(key, { origin, focus: visible() }); return; }
  const rec = S.graph?.nodes.get(key);
  S.recordContext = rec ? key : '';
  const places = (rec?.places || []).filter(p => isPlaceKey(p.key));
  S.selected = places[0]?.key || '';
  if (S.selected && visible()) focusPlace(S.selected);
  renderList(); renderPanel(); requestDraw();
}

export async function initGeo() {
  if (S.initialized || !$('geo-canvas')) return;
  S.initialized = true;
  initAccess();
  initPanels();
  status('Cargando fronteras (Natural Earth)…');
  try {
    const response = await fetch(GEO_DATA_URL);
    if (!response.ok) throw new Error(`No se pudieron cargar los datos geográficos (HTTP ${response.status}).`);
    S.countries = decodeCountries(await response.json());
  } catch (error) {
    S.initialized = false; // allow a later retry (opening the view again)
    throw error;
  }
  S.byKey = new Map(S.countries.map(c => [c.key, c]));
  S.gazetteer = buildGazetteer(S.countries);
  S.canvas = $('geo-canvas');
  S.ctx = S.canvas.getContext('2d');
  buildControls();
  bindCanvas();
  if ('ResizeObserver' in window) new ResizeObserver(() => resize()).observe($('geo-stage')); else window.addEventListener('resize', resize);
  for (const event of ['videoscope:objects-changed', 'videoscope:records-replaced', 'videoscope:geo-observations']) window.addEventListener(event, () => refreshData().then(renderUnresolved).catch(console.error));
  window.addEventListener('videoscope:view-changed', e => onView(e.detail.view));
  window.addEventListener('videoscope:selection-changed', e => onExternalSelection(e.detail));
  initStreets();
  initGl();
  initLayerMemory();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) requestDraw(); });
  await refreshData();
  renderUnresolved();
  const sel = currentSelection();
  if (sel.key) onExternalSelection({ ...sel, origin: sel.origin === 'geo' ? 'restore' : sel.origin });
  onView(document.body.dataset.view);
  status(`Listo: ${S.countries.length} países y territorios. ${S.places.size} con relaciones.${glProblem() ? ` ${glProblem()}` : ''}`, !!glProblem());
}


// ---------- «Recordar mis capas» (opt-in, this device only) ----------
const layerIds = () => [...Object.keys(GEO_RELATIONS), ...Object.keys(LAYERS_EXTRA)];
function snapshot() {
  return { on: VIEW_TOGGLES.filter(id => $(id)?.checked), layers: [...S.layers].filter(id => layerIds().includes(id)) };
}
export function initLayerMemory() {
  const fs = document.querySelector('#geo-drawer .geo-view-options');
  if (!fs || $('geo-remember')) return;
  const box = Object.assign(document.createElement('input'), { type: 'checkbox', id: 'geo-remember' });
  const label = el('label', undefined, 'check'); label.append(box, ' Recordar mis capas en este dispositivo');
  const hint = el('p', 'Guarda qué capas y opciones de vista dejaste activadas (sólo aquí, sin cuenta) y las vuelve a activar al abrir el globo. Las que descargan de terceros (relieve detallado, terreno, calles) los contactan igual que al marcarlas a mano.', 'source-note');
  fs.append(label, hint);
  const saved = readLayerPrefs(layerIds());
  box.checked = !!saved;
  const save = () => { if (box.checked) writeLayerPrefs(snapshot(), layerIds()); };
  box.addEventListener('change', () => { if (box.checked) save(); else forgetLayerPrefs(); });
  $('geo-drawer').addEventListener('change', e => { if (e.target !== box) save(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  if (!saved) return;
  // Replays the same checkboxes, so each layer behaves exactly as when ticked by hand.
  for (const input of $('geo-layers').querySelectorAll('input[type=checkbox][value]')) {
    if (!layerIds().includes(input.value)) continue;
    const want = saved.layers.includes(input.value);
    if (input.checked !== want) { input.checked = want; input.dispatchEvent(new Event('change')); }
  }
  for (const id of VIEW_TOGGLES) {
    const input = $(id);
    if (!input || input.disabled || input.checked || !saved.on.includes(id)) continue;
    input.checked = true; input.dispatchEvent(new Event('change', { bubbles: false }));
  }
}

// ---------- city search (0.39.0) ----------
const countryNamesOf = iso2 => { const c = S.byKey.get(`geo:country:${iso2}`); return c ? [c.name, c.neName, c.en, ...(c.alt || [])].filter(Boolean) : []; };
const cityLabel = c => `${c.name}, ${countryNamesOf(c.iso2)[0] || 'sin país'}`;
/** The best city for the query ({ city, score }: 0 exact … 3 contained), or null. */
async function bestCity(value) {
  try { return searchCities(value, await loadCities(), { limit: 1, countryNames: countryNamesOf })[0] || null; } catch { return null; }
}
function goCity(city) {
  S.found = city;
  const key = `geo:country:${city.iso2}`;
  if (S.byKey.has(key)) selectPlace(key, { focus: false });
  focusPoint([city.lon, city.lat]);
  const pop = popLabel(city.pop);
  status(`Ciudad: ${cityLabel(city)}${city.capital === 2 ? ' (capital)' : ''}${pop ? ` · ${pop} (estimación de Natural Earth)` : ''}. Natural Earth, dominio público.`);
  requestDraw();
}

// ---------- audience figures in the legend (0.40.0): only authorized reports, nothing estimated ----------
const fmtN = n => n.toLocaleString('es-CO');
const fmtPct = x => `${(x * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;
const signed = n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmtN(Math.abs(n))}`;
function audienceLegend(mode) {
  const box = el('div', undefined, 'geo-audience-legend'); box.id = 'geo-audience-legend';
  const sum = audienceSummary([...S.records.filter(r => r.type === 'analytics-import'), ...(geoObservations().audience || [])]);
  if (!sum) { box.append(el('p', 'Sin informe de audiencia por país: no se colorea nada. Conéctalo en Analítica (YouTube Analytics, con tu autorización) y guarda el informe de país.', 'module-help')); return box; }
  const name = code => countryOf(`geo:country:${code}`)?.name || code;
  box.append(el('p', `Informe de tu canal${sum.current.channelLabel ? ` (${sum.current.channelLabel})` : ''}: del ${sum.current.periodStart} al ${sum.current.periodEnd} (${sum.days} días), ${fmtN(sum.total)} visualizaciones con país identificado en ${sum.countries} país(es). Fuente: ${sum.current.source === 'youtube-analytics-api' ? 'YouTube Analytics API' : 'informe importado'}.`, 'module-help'));
  if (mode === 'audiencia') {
    const scale = el('div', undefined, 'geo-scale geo-scale-audience');
    const max = sum.top[0]?.share || 0;
    scale.append(el('span', '0 %'), el('span', undefined, 'geo-scale-bar'), el('span', fmtPct(max)));
    box.append(scale);
    const list = el('ol', undefined, 'geo-audience-top');
    for (const r of sum.top) list.append(el('li', `${name(r.code)}: ${fmtN(r.views)} (${fmtPct(r.share)})`));
    box.append(el('p', 'Países con más visualizaciones:', 'module-help'), list);
  } else if (!sum.previous) {
    box.append(el('p', `Sin comparación: ${sum.reason || 'no hay un informe anterior comparable.'} No se colorea nada.`, 'module-help'));
  } else {
    const scale = el('div', undefined, 'geo-scale geo-scale-change');
    const maxAbs = S.shade?.max || 0;
    scale.append(el('span', signed(-maxAbs)), el('span', undefined, 'geo-scale-bar'), el('span', signed(maxAbs)));
    box.append(el('p', `Frente al ${sum.previous.periodStart} – ${sum.previous.periodEnd} (mismo canal y número de días, sin solaparse). Verde: más visualizaciones; rojo: menos.`, 'module-help'), scale);
    const list = (title, rows) => { if (!rows.length) return; const ul = el('ul', undefined, 'geo-audience-top'); for (const r of rows) ul.append(el('li', `${name(r.code)}: ${signed(r.change)}${r.relative !== null ? ` (${r.relative > 0 ? '+' : r.relative < 0 ? '−' : ''}${fmtPct(Math.abs(r.relative))})` : ''}`)); box.append(el('p', title, 'module-help'), ul); };
    list('Más suben:', sum.rises); list('Más bajan:', sum.falls);
    box.append(el('p', 'Un país que falta en uno de los dos informes no se compara (no se supone cero).', 'source-note'));
  }
  box.append(el('p', 'Es la audiencia de tu canal según YouTube, no la de YouTube en cada país.', 'source-note'));
  return box;
}
