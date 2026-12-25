// MapLibre engine of the Globe 3D and the Map 2D: the main engine since 0.33.0 («Automático»), with the classic canvas
// (geo-render.js) as fallback and as an option. Same data, selection, panels, colour rules, connections, points, place
// bubbles and buttons as the classic canvas; MapLibre GL JS (BSD-3, served from this site) draws them with WebGL.
// The style is ours (globe-gl.js): Natural Earth borders and relief from this site, no tiles, no third-party requests;
// text labels are HTML, so no glyphs are needed.
// «Automático» uses MapLibre only when the browser draws WebGL with acceleration; any failure falls back to the classic.
// While this engine shows, it sets S.gl, and geo-render's requestDraw / focusPlace and geo-ui's buttons go through it.
// Streets (0.34.0): the OpenStreetMap map of the provider chosen in streets.js can go under our layers, from the layer
// «Calles de OpenStreetMap» in «☰ Capas» (globe or map) or from the «Calles» view (geo-streets.js asks first). Nothing is
// requested from the provider until one of them is turned on.
import { $, el, S, COLORS, status, reduceMotion, countryOf, nameOf, reliefOn, INITIAL } from './geo-state.js';
import { countryAt, isNightAt, subsolarPoint, labelFits, withoutOverlap, bubbleBox } from './geo.js';
import { currentDivisions, divisionAt, wantDivisions } from './geo-divisions.js';
import { countryLook, hoverTip, selectPlace, GRATICULE, requestDraw, clampPan } from './geo-render.js';
import { library, stylesheet, startError, setMapCredits } from './maplibre-loader.js';
import { citiesShown, iso2OfKey } from './cities.js';
import { STREET_PROVIDERS, STREET_STYLES, FIX_THE_MAP, readPrefs, styleUrl } from './streets.js';
import { ENGINES, readEngine, writeEngine, baseStyle, sameLook, mercatorSourceRow, MERCATOR_CORNERS, globeZoom, arcsGeoJSON, pointsGeoJSON, placesGeoJSON, placeLabels, divisionsGeoJSON, providerStyle, streetsPaint, bubbleRadius, DEM_CREDIT, demSource, demLayers, demBefore, reliefOpacity, citiesGeoJSON, pinsGeoJSON, pinsOf, polarCapsGeoJSON, polarCapsLayers, POLAR_CAP_LAYERS, averageColor, TERRAIN_SOURCE, terrainSource, terrainSpec, skyStyle, tiltFor, MAX_PITCH } from './globe-gl.js';

const LOAD_TIMEOUT_MS = 20000;
const MAX_ZOOM = 6;
const TITLE = {
  globe: 'Globo de lugares (motor MapLibre). Arrastra o usa las flechas para girarlo; + y −: acercar o alejar; Inicio: vista inicial; Intro: seleccionar el país del centro; Escape: quitar la selección. La lista de lugares ofrece lo mismo sin mapa.',
  map: 'Mapa de lugares (motor MapLibre). Arrastra o usa las flechas para desplazarte; + y −: acercar o alejar; Inicio: vista inicial; Intro: seleccionar el país del centro; Escape: quitar la selección. La lista de lugares ofrece lo mismo sin mapa.'
};
const ROLE = { globe: 'globo interactivo', map: 'mapa interactivo' };
const NOTE = {
  auto: 'MapLibre (WebGL) si el navegador lo dibuja con aceleración; si no, o si falla, el clásico. Los dos muestran lo mismo, con los datos de este sitio y sin servicios externos. Con MapLibre, el Mapa 2D usa la proyección de Mercator, como «Calles».',
  gl: 'MapLibre (WebGL) siempre que el navegador tenga WebGL, aunque lo dibuje sin aceleración (puede ir lento). Si falla, se muestra el clásico. El Mapa 2D usa la proyección de Mercator, como «Calles».',
  classic: 'El de siempre: VideoScope lo dibuja en un lienzo, sin WebGL. Es más ligero; su Mapa 2D usa la proyección equirrectangular.'
};
const G = { engine: readEngine(), lib: null, map: null, ready: false, loading: false, failed: '', looks: new Map(), selected: null, hover: null, projection: '', frame: 0, spin: 0, lastT: 0, pausedUntil: 0, relief: null, timer: 0,
  data: {}, labels: new Map(), divisionLabels: new Map(), handover: false };

const wanted = () => G.engine !== 'classic' && !G.failed;
const strict = () => G.engine === 'auto'; // «Automático» refuses WebGL drawn by software
// (Also in «Calles», which is the Mapa 2D with streets when this engine is in use.)
const shown = () => wanted() && ['globe', 'map'].includes(document.body.dataset.view) && !S.noMap;
/** This engine is chosen and has not failed: it can draw the Globe, the Mapa 2D and their streets. */
export const glUsable = wanted;
const engineChanged = () => window.dispatchEvent(new CustomEvent('videoscope:globe-engine'));

function box() {
  let b = $('geo-gl');
  if (!b) {
    b = el('div', undefined, 'geo-gl'); b.id = 'geo-gl'; b.hidden = true;
    $('geo-canvas').after(b);
    // Same size as the hidden canvas, which keeps sizing the stage.
    const fit = () => { b.style.height = `${S.canvas?.offsetHeight || $('geo-canvas').offsetHeight}px`; };
    if ('ResizeObserver' in window) new ResizeObserver(fit).observe($('geo-canvas')); else window.addEventListener('resize', fit);
    fit();
  }
  return b;
}

/**
 * MapLibre zoom matching the classic engine's zoom `factor` around latitude `lat`. At factor 1 (home), the globe is a
 * disc of 0.44 × the shorter side, as on the classic globe, and the map is as wide as the view. Each step of the classic
 * zoom (× factor) is the same step here. (In MapLibre's perspective the centre of the globe looks about a third bigger
 * than on the classic orthographic globe with the same outline; matching both is not possible.)
 */
function zoomFor(factor = 1, lat = INITIAL.lat0) {
  const b = box(), w = b.clientWidth || 800, h = b.clientHeight || 600;
  const fov = G.map?.getVerticalFieldOfView?.() ?? 36.87;
  const base = S.mode === 'globe' ? globeZoom(0.44 * Math.min(w, h), h, lat, fov) : Math.log2(w / 512);
  return Math.max(0, base + Math.log2(factor));
}
/** Home view, as in the classic engine: centred on 66° W, 8° N. */
const home = () => ({ center: [INITIAL.lon0, INITIAL.lat0], zoom: zoomFor(), pitch: 0, bearing: 0 });

// ---------- what the S.gl hooks do ----------
function refresh() { if (!G.frame) G.frame = requestAnimationFrame(paint); }

function paint() {
  G.frame = 0;
  const map = G.map;
  if (!map || !G.ready || !S.gl) return;
  wantDivisions(refresh);
  setProjection();
  const sun = S.dayNight ? (S.sun = subsolarPoint(new Date())) : null;
  for (const c of S.countries) {
    const base = countryLook(c);
    const look = { ...base, night: !!sun && isNightAt(c.label, sun), plain: base.fill === COLORS.land }; // plain: clear over streets
    if (sameLook(G.looks.get(c.key), look)) continue;
    G.looks.set(c.key, look);
    map.setFeatureState({ source: 'countries', id: c.key }, look);
  }
  const sel = S.selected || '', hov = S.hover && S.hover !== S.selected ? S.hover : '';
  if (sel !== G.selected) { G.selected = sel; map.setFilter('selected-line', ['==', ['get', 'key'], sel]); }
  if (hov !== G.hover) { G.hover = hov; map.setFilter('hover-line', ['==', ['get', 'key'], hov]); }
  syncStreets();
  syncRelief();
  syncDem();
  syncTerrain();
  syncData();
  syncLabels();
  if (S.autoRotate && S.mode === 'globe') startSpin(); else stopSpin();
}

// ---------- connections, points, bubbles and labels (the same data the classic engine draws) ----------
function syncData() {
  const map = G.map, d = G.data;
  if (d.arcs !== S.arcs) { d.arcs = S.arcs; map.getSource('arcs').setData(arcsGeoJSON(S.arcs, countryOf)); }
  if (d.filtered !== S.filtered) { d.filtered = S.filtered; map.getSource('points').setData(pointsGeoJSON(S.filtered)); }
  if (d.places !== S.places) { d.places = S.places; map.getSource('places').setData(placesGeoJSON(S.places, countryOf)); }
  const divisions = currentDivisions();
  if (d.divisions !== divisions) { d.divisions = divisions; map.getSource('divisions').setData(divisionsGeoJSON(divisions)); }
  const shown = on => (on ? 'visible' : 'none');
  for (const id of ['arcs-dossier', 'arcs-channel']) map.setLayoutProperty(id, 'visibility', shown(S.layers.has('conexiones')));
  map.setLayoutProperty('points', 'visibility', shown(S.layers.has('puntos')));
  if (d.cities !== S.cities && S.cities) { d.cities = S.cities; map.getSource('cities').setData(citiesGeoJSON(S.cities)); }
  map.setLayoutProperty('cities', 'visibility', shown(S.layers.has('ciudades') && !!S.cities));
  if (d.pinned !== S.filtered) { d.pinned = S.filtered; map.getSource('pins').setData(pinsGeoJSON(S.filtered)); }
}

/** How many times bigger than the home view the globe or the map looks now (the classic engine's zoom). */
function zoomFactor() {
  const map = G.map;
  return 2 ** (map.getZoom() - zoomFor(1, map.getCenter().lat));
}

// Labels are HTML markers over the map (system font, no glyphs to host); MapLibre hides them behind the globe.
function syncLabels() {
  const map = G.map, keep = new Set();
  for (const l of placeLabels({ places: S.places, selected: S.selected, zoomFactor: zoomFactor(), countryOf })) {
    keep.add(l.key);
    let m = G.labels.get(l.key);
    if (!m) {
      const span = el('span', l.text, 'geo-gl-label');
      span.setAttribute('aria-hidden', 'true'); // the list of places and the panel say the same
      m = new G.lib.Marker({ element: span, anchor: 'left', offset: [l.offset, 0], opacityWhenCovered: '0' }).setLngLat(l.at).addTo(map);
      G.labels.set(l.key, m);
    } else {
      if (m.getElement().textContent !== l.text) m.getElement().textContent = l.text;
      m.setOffset([l.offset, 0]);
    }
  }
  for (const l of pointLabels()) {
    keep.add(l.key);
    let m = G.labels.get(l.key);
    if (!m) {
      const span = el('span', l.text, `geo-gl-label ${l.cls}`);
      span.setAttribute('aria-hidden', 'true'); // the panel and the list say the same
      m = new G.lib.Marker({ element: span, anchor: 'left', offset: [l.offset, 0], opacityWhenCovered: '0' }).setLngLat(l.at).addTo(map);
      G.labels.set(l.key, m);
    }
  }
  for (const [key, m] of G.labels) if (!keep.has(key)) { m.remove(); G.labels.delete(key); }
  syncDivisionLabels();
}

// Names of your pins (always) and of the biggest cities in view (layer «Ciudades»), at most 40 so the globe stays light.
function pointLabels() {
  const map = G.map, out = [];
  if (S.found) out.push({ key: `found:${S.found.id}`, text: `◉ ${S.found.name}`, at: [S.found.lon, S.found.lat], offset: -5, cls: 'geo-gl-pin geo-gl-found' });
  for (const p of pinsOf(S.filtered)) out.push({ key: `pin:${p.city}:${p.lon}:${p.lat}`, text: `📍 ${p.name}`, at: [p.lon, p.lat], offset: 7, cls: 'geo-gl-pin' });
  if (S.layers.has('ciudades') && S.cities) {
    const b = map.getBounds(), z = map.getZoom(), pinned = new Set(out.map(l => l.text.slice(3)));
    const inView = ([lon, lat]) => b.contains([lon, lat]) || b.contains([lon - 360, lat]) || b.contains([lon + 360, lat]);
    for (const c of citiesShown(S.cities, z, { inView, limit: 40, iso2: iso2OfKey(S.selected) })) if (!pinned.has(c.name)) out.push({ key: `city:${c.id}`, text: c.name, at: [c.lon, c.lat], offset: 5, cls: c.capital === 2 ? 'geo-gl-city geo-gl-capital' : 'geo-gl-city' });
  }
  return out;
}

// Names of the selected country's divisions, centred on their label points, only where they fit (as on the canvas).
function syncDivisionLabels() {
  const map = G.map, keep = new Set(), labels = [];
  (currentDivisions() || []).forEach((d, i) => {
    const px = Math.abs(map.project([d.bbox[2], d.label[1]]).x - map.project([d.bbox[0], d.label[1]]).x);
    if (!labelFits(px, d.name)) return;
    const { x, y } = map.project(d.label);
    labels.push({ x, y, text: d.name, px, d, id: `${S.selected}:${i}` });
  });
  // Larger divisions first; none over a place bubble or the selected country's name.
  const obstacles = [];
  for (const key of new Set([...S.places.keys(), S.selected].filter(Boolean))) {
    const c = countryOf(key), info = S.places.get(key);
    if (!c) continue;
    const { x, y } = map.project(c.label), n = info?.relations.length || 0;
    obstacles.push(bubbleBox(x, y, info ? bubbleRadius(n) : 0, key === S.selected ? `${c.name} · ${n}` : String(n)));
  }
  for (const { d, id } of withoutOverlap(labels.sort((a, b) => b.px - a.px), 4, obstacles)) {
    keep.add(id);
    if (G.divisionLabels.has(id)) continue;
    const span = el('span', d.name, 'geo-gl-division');
    span.setAttribute('aria-hidden', 'true');
    G.divisionLabels.set(id, new G.lib.Marker({ element: span, anchor: 'center', opacityWhenCovered: '0' }).setLngLat(d.label).addTo(map));
  }
  for (const [id, m] of G.divisionLabels) if (!keep.has(id)) { m.remove(); G.divisionLabels.delete(id); }
}

// ---------- handing the view over between engines, so switching does not jump ----------
function fromClassic() {
  const map = G.map, w = box().clientWidth || 800;
  if (S.mode === 'globe') { map.jumpTo({ center: [S.lon0, S.lat0], zoom: zoomFor(S.zoom, S.lat0) }); return; }
  const k = (w / 360) * S.zoom;
  map.jumpTo({ center: [-S.panX / k, Math.max(-85, Math.min(85, S.panY / k))], zoom: zoomFor(S.zoom) });
}
function toClassic() {
  const map = G.map;
  if (!map || !G.ready) return;
  const c = map.getCenter(), lon = ((c.lng + 540) % 360) - 180, f = zoomFactor();
  S.anim = null;
  if (S.mode === 'globe') { S.lon0 = lon; S.lat0 = Math.max(-85, Math.min(85, c.lat)); S.zoom = Math.max(1, Math.min(8, f)); return; }
  S.zoom = Math.max(1, Math.min(10, f));
  const k = (S.w / 360) * S.zoom;
  S.panX = -lon * k; S.panY = c.lat * k; clampPan();
}

/** Same framing as the classic engine: the country's label point in the centre, zoom from its extent. */
function focus(key) {
  const map = G.map, c = countryOf(key);
  if (!map || !c) return;
  const [w, s, e, n] = c.bbox, extent = Math.max(e - w, (n - s) * 1.3, 1);
  const factor = Math.max(1, Math.min(S.mode === 'globe' ? 2.2 : 6, (S.mode === 'globe' ? 45 : 120) / extent));
  G.pausedUntil = performance.now() + 8000;
  map.easeTo({ center: c.label, zoom: zoomFor(factor, c.label[1]), duration: reduceMotion() ? 0 : 650 });
  box().dataset.focus = key;
}

// Each step is the classic engine's (× 1.4); with streets, a whole level (× 2), to reach street level in a few clicks.
function zoom(step) { G.map?.easeTo({ zoom: G.map.getZoom() + step * (ST.applied || DEM.key ? 1 : Math.log2(1.4)), duration: reduceMotion() ? 0 : 250 }); }
function reset() { G.map?.jumpTo(home()); delete box().dataset.focus; }
function center([lon, lat]) { G.map?.easeTo({ center: [lon, Math.max(-60, Math.min(60, lat))], duration: reduceMotion() ? 0 : 650 }); }

/** A found city: as close as this map allows (6 on our globe, 12 with the detailed relief, 18 with streets), up to 8. */
function point([lon, lat]) {
  const map = G.map; if (!map) return;
  G.pausedUntil = performance.now() + 8000;
  map.easeTo({ center: [lon, lat], zoom: Math.min(8, map.getMaxZoom()), duration: reduceMotion() ? 0 : 900 });
}
const API = { refresh, focus, zoom, reset, center, point };

function labelCanvas() {
  const p = STREET_PROVIDERS[readPrefs().provider];
  const tilt = G.map.getTerrain() ? ' Con el terreno en 3D, Mayúsculas y las flechas arriba y abajo: inclinar; a los lados: girar.' : '';
  G.map.getCanvas().setAttribute('aria-label', `${ST.applied ? `Mapa de calles de OpenStreetMap (${p.label}) sobre el ${S.mode === 'globe' ? 'Globo' : 'Mapa 2D'}, con tus lugares. ${TITLE[S.mode].replace(/^[^.]*\. /, '')}` : TITLE[S.mode]}${tilt}`);
}

function setProjection() {
  if (G.projection === S.mode) return;
  G.projection = S.mode;
  G.map.setProjection({ type: S.mode === 'globe' ? 'globe' : 'mercator' });
  G.map.jumpTo(home());
  labelCanvas();
  G.map.getCanvas().setAttribute('aria-roledescription', ROLE[S.mode]);
  box().dataset.projection = S.mode === 'globe' ? 'globe' : 'mercator';
}

/** Natural Earth relief (the same image as the classic engine), reprojected once to Web Mercator for MapLibre. */
function reliefCanvas() {
  const img = S.relief.img, w = img.naturalWidth, h = w; // the Web Mercator world is square
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const x = c.getContext('2d');
  for (let y = 0; y < h; y += 1) x.drawImage(img, 0, mercatorSourceRow(y, h, img.naturalHeight), w, 1, 0, y, w, 1);
  return c;
}
function syncRelief() {
  const map = G.map, on = reliefOn() && !ST.applied; // the street map has its own ground
  if (on && !map.getSource('relief')) {
    G.relief ||= reliefCanvas();
    map.addSource('relief', { type: 'canvas', canvas: G.relief, coordinates: MERCATOR_CORNERS, animate: false });
    map.addLayer({ id: 'relief', type: 'raster', source: 'relief', paint: { 'raster-fade-duration': 0 } }, 'graticule');
    // The poles beyond 85° continue the relief's own colour there (see polarCapsGeoJSON).
    const x = G.relief.getContext('2d'), w = G.relief.width, h = G.relief.height, rows = Math.max(1, Math.round(h / 256));
    G.caps = { north: averageColor(x.getImageData(0, 0, w, rows).data) || COLORS.sphere, south: averageColor(x.getImageData(0, h - rows, w, rows).data) || COLORS.sphere };
    map.addSource('polar-caps', { type: 'geojson', data: polarCapsGeoJSON(G.caps.north, G.caps.south), maxzoom: 4 });
    for (const layer of polarCapsLayers(G.caps, DEM.key === 'globe')) map.addLayer(layer, 'graticule');
  }
  for (const id of ['relief', ...POLAR_CAP_LAYERS]) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
}

// ---------- detailed relief (Mapterhorn heights): off on every visit; turning it on is what asks Mapterhorn ----------
const DEM = { on: false, key: '', opacity: '', warnAt: 0, hinted: false, offline: false };
const DEM_MAX_ZOOM = 12;
function syncDem() {
  const map = G.map, online = navigator.onLine !== false;
  const key = DEM.on && reliefOn() && online ? (ST.applied ? 'streets' : 'globe') : '';
  if (key !== DEM.key) {
    for (const id of ['dem-color', 'dem-shade']) if (map.getLayer(id)) map.removeLayer(id);
    if (key) {
      if (!map.getSource('dem')) map.addSource('dem', demSource());
      // On our globe, over the Natural Earth image and under everything of ours; over a street map, under its roads.
      // Under the polar band, which closes the poles with one colour (see polarCapsGeoJSON).
      const before = key === 'streets' ? demBefore(map.getStyle().layers) : map.getLayer(POLAR_CAP_LAYERS[0]) ? POLAR_CAP_LAYERS[0] : 'graticule';
      for (const layer of demLayers({ streets: key === 'streets' })) map.addLayer(layer, before);
    }
    // On our globe, the detailed relief lets one zoom in further (its heights go to zoom 12); the 1:110m borders fade
    // out as with the street map. The street map sets its own look and zoom.
    if (!ST.applied) {
      for (const [id, props] of Object.entries(streetsPaint(key === 'globe'))) for (const [prop, value] of Object.entries(props)) map.setPaintProperty(id, prop, value);
      map.setMaxZoom(key === 'globe' ? DEM_MAX_ZOOM : MAX_ZOOM);
    }
    DEM.key = key;
    if (G.caps && map.getLayer(POLAR_CAP_LAYERS[0])) for (const l of polarCapsLayers(G.caps, key === 'globe')) map.setPaintProperty(l.id, 'fill-color', l.paint['fill-color']);
    setMapCredits('dem', key ? [NE_CREDIT, DEM_CREDIT] : null);
  }
  const opacity = key === 'globe' ? 'fade' : 'full';
  if (map.getLayer('relief') && opacity !== DEM.opacity) { map.setPaintProperty('relief', 'raster-opacity', reliefOpacity(key === 'globe')); DEM.opacity = opacity; }
  if (DEM.on && reliefOn() && !online && !DEM.offline) status('Sin conexión: el relieve detallado necesita internet. Se ve el relieve básico de este sitio.', true);
  DEM.offline = DEM.on && !online;
  // The basic relief is a small world image: past zoom 5 it blurs. Say once where the sharp one is.
  if (reliefOn() && !DEM.on && !ST.applied && wanted() && !DEM.hinted && map.getZoom() >= 5) {
    DEM.hinted = true;
    status('De cerca, el relieve básico se ve borroso: para verlo nítido, activa «Relieve detallado al acercar» en «☰ Capas, vista y lugares» › Vista.');
  }
}
function glDem(on) {
  DEM.on = on;
  if (!on && T3.on) { T3.on = false; T3.tiltOnce = false; syncTerrainOption(); } // the terrain needs these heights
  const relief = $('geo-relief');
  if (on && relief && !relief.checked) { relief.checked = true; relief.dispatchEvent(new Event('change')); } // loads the basic one too
  if (on) status(navigator.onLine === false ? 'Sin conexión: el relieve detallado necesita internet. Se ve el relieve básico de este sitio.' : 'Relieve detallado: las alturas se descargan de Mapterhorn mientras miras y se dibujan en tu navegador.', navigator.onLine === false);
  syncDemOption();
  refresh();
}

// ---------- 3D terrain: the detailed relief's heights lift the ground; tilting and turning come with it ----------
// Off on every visit, as the detailed relief it needs. Only while it shows can the view be tilted or turned (mouse:
// right button or Ctrl + drag; touch: two fingers; keyboard: Shift + arrows; or the «3D» button).
const T3 = { on: false, tiltOnce: false };
function syncTerrain() {
  const map = G.map, want = T3.on && !!DEM.key, has = !!map.getTerrain();
  if (want !== has) {
    if (want) {
      if (!map.getSource(TERRAIN_SOURCE)) map.addSource(TERRAIN_SOURCE, terrainSource());
      map.setTerrain(terrainSpec());
    } else {
      map.setTerrain(null);
      if (map.getSource(TERRAIN_SOURCE)) map.removeSource(TERRAIN_SOURCE);
      if (isTilted()) map.easeTo({ pitch: 0, bearing: 0, duration: reduceMotion() ? 0 : 400 }); // back to looking down, north up
    }
    map.setSky(skyStyle(want));
    tilting(want);
    labelCanvas();
  }
  // Turning it on tilts the view once, so the change shows.
  if (want && T3.tiltOnce) { T3.tiltOnce = false; if (!isTilted()) map.easeTo({ pitch: tiltFor(map.getZoom(), S.mode === 'globe'), duration: reduceMotion() ? 0 : 900 }); }
  syncTiltButton();
}
function tilting(on) {
  const map = G.map;
  map.dragRotate[on ? 'enable' : 'disable']();
  map.touchPitch[on ? 'enable' : 'disable']();
  map.keyboard[on ? 'enableRotation' : 'disableRotation']();
  map.touchZoomRotate[on ? 'enableRotation' : 'disableRotation']();
}
const isTilted = () => !!G.map && (G.map.getPitch() > 0.5 || Math.abs(G.map.getBearing()) > 0.5);
/** The «3D» button under + − ⟲: tilts the view, or brings it back to looking down with the north up. */
function tiltButton() {
  let b = $('geo-tilt');
  if (b) return b;
  const buttons = document.querySelector('#geo-stage .geo-zoom');
  if (!buttons) return null;
  b = el('button', '3D', 'geo-tilt'); b.id = 'geo-tilt'; b.type = 'button'; b.hidden = true;
  b.setAttribute('aria-label', 'Vista inclinada del terreno en 3D');
  b.addEventListener('click', () => {
    const map = G.map;
    if (!map?.getTerrain()) return;
    G.pausedUntil = performance.now() + 8000;
    const tilt = !isTilted();
    // Pressed (or not) at once, as asked; when the move ends, 'moveend' sets it from the view again. (On a slow
    // machine, the animation can take a few seconds to finish.)
    b.setAttribute('aria-pressed', String(tilt));
    map.easeTo(tilt ? { pitch: tiltFor(map.getZoom(), S.mode === 'globe'), duration: reduceMotion() ? 0 : 600 } : { pitch: 0, bearing: 0, duration: reduceMotion() ? 0 : 600 });
  });
  buttons.append(b);
  return b;
}
function syncTiltButton() {
  const b = tiltButton();
  if (!b) return;
  const on = !!S.gl && !!G.map?.getTerrain(), tilted = on && isTilted();
  b.hidden = !on;
  b.setAttribute('aria-pressed', String(tilted));
  b.title = tilted ? 'Volver a mirar desde arriba, con el norte arriba' : 'Inclinar la vista para ver el terreno en 3D';
}
function glTerrain(on) {
  T3.on = on; T3.tiltOnce = on;
  if (on && !DEM.on) glDem(true); // its heights (and the relief, which glDem checks)
  if (on) status(navigator.onLine === false
    ? 'Sin conexión: el terreno en 3D necesita internet (las alturas de Mapterhorn).'
    : 'Terreno en 3D: acerca la vista para ver las montañas. Para inclinar o girar, arrastra con el botón derecho (o Ctrl y arrastrar), con dos dedos, con Mayúsculas y las flechas, o usa el botón «3D».', navigator.onLine === false);
  syncTerrainOption();
  refresh();
}

// Automatic rotation, as in the classic globe: 6° per second, paused for 8 s after the user moves the globe.
function startSpin() { if (!G.spin) { G.lastT = 0; G.spin = requestAnimationFrame(spin); } }
function stopSpin() { cancelAnimationFrame(G.spin); G.spin = 0; }
function spin(t) {
  G.spin = 0;
  const map = G.map;
  if (!map || !S.gl || !S.autoRotate || S.mode !== 'globe') return;
  const dt = G.lastT ? Math.min(64, t - G.lastT) : 16;
  G.lastT = t;
  // Off screen (scrolled away) the globe does not turn: no frame is drawn for nobody.
  if (t > G.pausedUntil && !G.offscreen && !map.isMoving()) { const c = map.getCenter(); map.jumpTo({ center: [((c.lng + (dt * 6) / 1000 + 540) % 360) - 180, c.lat] }); }
  G.spin = requestAnimationFrame(spin);
}

// ---------- streets: the provider's map under our layers ----------
const STREETS_MAX_ZOOM = 18;
const ST = { layer: false, view: false, applied: '', loading: '', gen: 0, ids: [], sources: [], styles: new Map(), warnAt: 0 };
const NE_CREDIT = ['Fronteras, divisiones y relieve: Natural Earth (dominio público)', 'https://www.naturalearthdata.com/'];

/** The layer «Calles de OpenStreetMap» of «☰ Capas» is on. */
export const glStreetsLayer = () => ST.layer;
/** Asks for the streets from the «Calles» view (kind 'view') or from the layer (kind 'layer'). */
export function glStreets(kind, on) {
  if (ST[kind] === on) return;
  ST[kind] = on;
  if (kind === 'layer') { syncStreetsOption(); window.dispatchEvent(new CustomEvent('videoscope:streets-layer')); }
  refresh();
}

function syncStreets() {
  const prefs = readPrefs(), url = ST.layer || ST.view ? styleUrl(prefs.provider, prefs.style) : '';
  if (url === ST.applied || (url && url === ST.loading)) return;
  if (!url) { ST.gen += 1; ST.loading = ''; removeStreets(); return; }
  loadStreets(url, prefs);
}

async function loadStreets(url, prefs) {
  const gen = ++ST.gen, p = STREET_PROVIDERS[prefs.provider];
  ST.loading = url;
  try {
    if (navigator.onLine === false) throw new Error('Sin conexión: el mapa de calles necesita internet. El Globo 3D y el Mapa 2D funcionan sin conexión.');
    let style = ST.styles.get(url); // kept for this visit: going back to «Calles» asks nothing again
    if (!style) {
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 30000);
      let r;
      try { r = await fetch(url, { signal: stop.signal, credentials: 'omit' }); }
      catch { throw new Error(`${p.label} no respondió. Prueba de nuevo o con el otro proveedor.`); }
      finally { clearTimeout(timer); }
      if (!r.ok) throw new Error(`No se pudo cargar el mapa de calles de ${p.label} (error ${r.status}). Prueba de nuevo, con el otro proveedor o vuelve al Mapa 2D.`);
      style = providerStyle(await r.json(), p.host);
      ST.styles.set(url, style);
    }
    if (gen !== ST.gen || !G.map || !G.ready) return;
    removeStreets();
    addStreets(style);
    ST.applied = url;
    labelCanvas();
    syncDem(); // the detailed relief moves under the streets' roads
    if (S.gl) setMapCredits('gl', [...p.credits, FIX_THE_MAP, NE_CREDIT]);
    status(`Mapa de calles de ${p.label}, estilo «${STREET_STYLES[prefs.style]}». Datos de OpenStreetMap.${S.selected ? ` Seleccionado: ${nameOf(S.selected)}.` : ''}`);
  } catch (err) {
    if (gen !== ST.gen) return;
    const message = /^(Sin conexión|No se pudo|.* no respondió)/.test(err.message) ? err.message : `No se pudo usar el mapa de calles de ${p.label}: ${err.message}`;
    ST.layer = false; ST.view = false;
    status(message, true);
    syncStreetsOption();
    window.dispatchEvent(new CustomEvent('videoscope:streets-layer'));
    window.dispatchEvent(new CustomEvent('videoscope:streets-failed', { detail: { message } }));
  } finally {
    if (gen === ST.gen) ST.loading = '';
  }
}

function addStreets(style) {
  const map = G.map;
  if (style.glyphs) map.setGlyphs(style.glyphs);
  if (typeof style.sprite === 'string') map.setSprite(style.sprite);
  else for (const s of style.sprite || []) if (!(map.getSprite() || []).some(x => x.id === s.id)) map.addSprite(s.id, s.url);
  for (const [id, src] of Object.entries(style.sources)) { map.addSource(id, src); ST.sources.push(id); }
  // The provider's ground, water and roads under our countries; its names over them, under our outlines and bubbles.
  for (const l of style.layers) { map.addLayer(l, l.type === 'symbol' ? 'hover-line' : 'graticule'); ST.ids.push(l.id); }
  streetsLook(true);
  map.setMaxZoom(STREETS_MAX_ZOOM);
}

function removeStreets() {
  const map = G.map;
  if (map) {
    for (const id of ST.ids) if (map.getLayer(id)) map.removeLayer(id);
    for (const id of ST.sources) if (map.getSource(id)) map.removeSource(id);
  }
  ST.ids = []; ST.sources = [];
  if (!ST.applied) return;
  ST.applied = '';
  setMapCredits('gl', null);
  if (map && G.ready) { streetsLook(false); map.setMaxZoom(MAX_ZOOM); labelCanvas(); }
}

function streetsLook(on) {
  const map = G.map;
  for (const id of ['ocean', 'graticule']) map.setLayoutProperty(id, 'visibility', on ? 'none' : 'visible');
  for (const [id, props] of Object.entries(streetsPaint(on))) for (const [prop, value] of Object.entries(props)) map.setPaintProperty(id, prop, value);
}

// ---------- lifecycle ----------
function webgl() {
  try {
    const opts = { failIfMajorPerformanceCaveat: strict() };
    const c = document.createElement('canvas'), gl = c.getContext('webgl2', opts) || c.getContext('webgl', opts);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch { return false; }
}

function activate() {
  S.gl = API;
  $('geo').dataset.engine = 'gl';
  if (ST.applied) setMapCredits('gl', [...STREET_PROVIDERS[readPrefs().provider].credits, FIX_THE_MAP, NE_CREDIT]);
  setProjection(); // now, not on the next frame: a focus that follows (onView) must not be undone by it
  if (G.handover) { G.handover = false; if (S.selected) focus(S.selected); else fromClassic(); }
  syncTiltButton();
  refresh();
}
function deactivate() {
  const was = !!S.gl;
  S.gl = null;
  delete $('geo').dataset.engine;
  setMapCredits('gl', null);
  stopSpin();
  hoverTip(null);
  syncTiltButton();
  if (was) requestDraw(); // the classic canvas draws again
}

function fail(message) {
  clearTimeout(G.timer);
  G.failed = message;
  if (S.gl) { try { toClassic(); } catch { /* keep the classic view as it was */ } }
  for (const m of [...G.labels.values(), ...G.divisionLabels.values()]) m.remove();
  G.labels.clear(); G.divisionLabels.clear();
  if (G.map) { try { G.map.remove(); } catch { /* already gone */ } }
  G.map = null; G.ready = false; G.loading = false;
  ST.gen += 1; ST.applied = ''; ST.loading = ''; ST.ids = []; ST.sources = [];
  DEM.on = false; DEM.key = ''; DEM.opacity = ''; setMapCredits('dem', null);
  T3.on = false; T3.tiltOnce = false;
  const b = box(); b.hidden = true; b.replaceChildren(); delete b.dataset.ready;
  deactivate();
  // «Automático» falls back quietly (the note in «Vista» says why); MapLibre chosen explicitly says it in the status.
  if (glProblem()) status(glProblem(), true);
  syncOptions();
  engineChanged(); // «Calles» falls back to its own map
}

/** Why the MapLibre engine chosen explicitly is not showing (for the «Listo» status of geo-ui), or ''. */
export const glProblem = () => (G.failed && G.engine === 'gl' ? `${G.failed} Se muestra el motor clásico, que funciona sin WebGL.` : '');

function bind(map) {
  const keyAt = point => map.queryRenderedFeatures(point, { layers: ['countries-fill'] })[0]?.properties?.key || '';
  map.keyboard.disableRotation(); map.touchZoomRotate.disableRotation();
  map.on('click', e => {
    // At street level the 1:110m borders no longer match the streets: a click there does not pick a country.
    if ((ST.applied || DEM.key) && map.getZoom() >= 7) return; // the 1:110m borders are too coarse this close
    const key = keyAt(e.point); selectPlace(key, { focus: !!key });
  });
  // At most one hit test per frame: the mouse fires faster than the screen redraws.
  let moved = null, hoverFrame = 0;
  const hoverNow = () => {
    hoverFrame = 0;
    const e = moved; moved = null;
    if (!e || G.map !== map) return;
    const key = keyAt(e.point);
    if (key !== S.hover) { S.hover = key; refresh(); }
    hoverTip(countryOf(key), e.point.x, e.point.y, map.getCanvas().clientWidth, key && key === S.selected ? divisionAt([e.lngLat.lng, e.lngLat.lat]) : null);
  };
  map.on('mousemove', e => { moved = e; if (!hoverFrame) hoverFrame = requestAnimationFrame(hoverNow); });
  map.on('mouseout', () => { moved = null; cancelAnimationFrame(hoverFrame); hoverFrame = 0; hoverTip(null); if (S.hover) { S.hover = ''; refresh(); } });
  map.on('movestart', e => { if (e.originalEvent) G.pausedUntil = performance.now() + 8000; });
  map.on('zoom', () => { if (S.gl) { syncLabels(); syncDem(); } }); // numbers appear from 1.4× the home view, as on the classic globe
  // Zooming out while tilted: back to the tilt that suits the whole globe, or it would sink under the bottom edge.
  let zoomFrom = 0;
  map.on('zoomstart', () => { zoomFrom = map.getZoom(); });
  map.on('zoomend', () => {
    const z = map.getZoom(), most = tiltFor(z);
    if (S.gl && S.mode === 'globe' && map.getTerrain() && z < zoomFrom - 0.05 && map.getPitch() > most + 0.5) map.easeTo({ pitch: most, duration: reduceMotion() ? 0 : 300 });
  });
  map.on('moveend', () => { if (S.gl) { syncTiltButton(); if (S.layers.has('ciudades')) syncLabels(); } }); // tilted or not, after any drag, key or button
  const canvas = map.getCanvas();
  // Announced like the classic canvas: an interactive globe or map that takes the arrow keys.
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-roledescription', ROLE[S.mode]);
  canvas.setAttribute('aria-describedby', 'geo-status');
  // MapLibre handles the arrows and + / −; these keys behave as on the classic globe.
  canvas.addEventListener('keydown', e => {
    const act = {
      Home: reset,
      Enter: () => { const p = map.getCenter(), c = countryAt([p.lng, p.lat], S.countries); if (c) selectPlace(c.key, { focus: false }); else status('No hay ningún país en el centro de la vista.'); },
      Escape: () => selectPlace('', { focus: false })
    }[e.key];
    if (!act) return;
    e.preventDefault(); G.pausedUntil = performance.now() + 8000;
    act();
  });
}

async function start() {
  if (G.loading || G.map) return;
  if (!webgl()) { fail(strict() ? 'Este navegador no dibuja WebGL con aceleración (o no tiene WebGL).' : startError(new Error('WebGL'))); return; }
  G.loading = true; G.handover = true;
  syncOptions();
  let lib;
  try { stylesheet(); lib = G.lib = await library(); }
  catch { fail(navigator.onLine === false ? 'Sin conexión, y MapLibre aún no está guardado en este dispositivo.' : 'No se pudo cargar MapLibre desde este sitio.'); return; }
  if (!shown()) { G.loading = false; return; } // the view changed while loading: the next syncGl starts again
  const host = el('div', undefined, 'geo-gl-map'); host.id = 'geo-gl-map';
  const b = box(); b.replaceChildren(host);
  let map;
  const mode = S.mode;
  try {
    map = G.map = new lib.Map({
      container: host, style: baseStyle({ countries: S.countries, graticule: GRATICULE, colors: COLORS, projection: mode === 'globe' ? 'globe' : 'mercator' }),
      ...home(), minZoom: 0, maxZoom: MAX_ZOOM, maxPitch: MAX_PITCH, attributionControl: false, doubleClickZoom: false, dragRotate: false, pitchWithRotate: true, touchPitch: false,
      pixelRatio: Math.min(2, window.devicePixelRatio || 1), fadeDuration: 0, locale: { 'Map.Title': TITLE[mode] },
      canvasContextAttributes: { failIfMajorPerformanceCaveat: strict() }
    });
  } catch (err) { fail(startError(err)); return; }
  G.timer = setTimeout(() => { if (G.map === map && !G.ready) fail('MapLibre no terminó de cargar en 20 segundos.'); }, LOAD_TIMEOUT_MS);
  map.on('error', e => { if (G.map === map && !G.ready) fail(startError(e?.error || e)); });
  map.on('webglcontextlost', () => { if (G.map === map) fail('El navegador retiró el contexto WebGL del mapa.'); });
  // Once shown, a missing street tile leaves a gap: say it, at most every 30 seconds.
  map.on('error', e => {
    if (G.map !== map || !G.ready || !String(e?.sourceId || '').startsWith('osm:') || Date.now() - ST.warnAt < 30000) return;
    ST.warnAt = Date.now();
    const code = e?.error?.status ? ` (error ${e.error.status})` : '';
    status(`Algunas partes del mapa de calles no se pudieron descargar de ${STREET_PROVIDERS[readPrefs().provider].label}${code}.`, true);
  });
  map.on('error', e => {
    // 404: Mapterhorn has no tile there (open sea), nothing is missing.
    if (G.map !== map || !G.ready || e?.sourceId !== 'dem' || e?.error?.status === 404 || Date.now() - DEM.warnAt < 30000) return;
    DEM.warnAt = Date.now();
    const code = e?.error?.status ? ` (error ${e.error.status})` : '';
    status(`Algunas partes del relieve detallado no se pudieron descargar de Mapterhorn${code}.`, true);
  });
  map.on('load', () => {
    if (G.map !== map) return;
    clearTimeout(G.timer);
    G.ready = true; G.loading = false; G.looks.clear(); G.selected = G.hover = null; G.data = {}; ST.applied = ''; ST.loading = ''; DEM.key = ''; DEM.opacity = '';
    G.projection = mode; // paint() switches it if the view changed while loading
    b.dataset.projection = mode === 'globe' ? 'globe' : 'mercator';
    b.dataset.ready = '';
    bind(map);
    syncOptions();
    if (shown()) activate(); // takes over the classic view (or the selected country)
  });
}

/** Shows the MapLibre engine when it is chosen and the Globe or the Map 2D is open; otherwise the classic canvas. */
export function syncGl() {
  buildOptions(); syncOptions();
  const b = box(), on = shown();
  b.hidden = !on;
  if (!on) { deactivate(); return; }
  if (G.ready) activate(); else start();
}

// ---------- engine choice in «☰ Capas, vista y lugares» › Vista ----------
function syncOptions() {
  const s = $('geo-engine'), note = $('geo-engine-note');
  if (!s) return;
  s.value = G.engine;
  const now = G.engine === 'classic' ? '' : G.failed ? ' Ahora: el clásico.' : G.ready ? ' Ahora: MapLibre.' : G.loading ? ' Ahora: el clásico, mientras se carga MapLibre.' : '';
  note.textContent = G.failed
    ? (G.engine === 'auto' ? `Automático: se usa el clásico. ${G.failed}` : `No se pudo usar MapLibre: ${G.failed} Se muestra el clásico.`)
    : `${NOTE[G.engine]}${now}`;
  note.classList.toggle('error', !!G.failed && G.engine === 'gl');
  syncStreetsOption();
  syncDemOption();
  syncTerrainOption();
}
function buildOptions() {
  if ($('geo-engine')) return;
  const fs = document.querySelector('#geo-drawer .geo-view-options');
  if (!fs) return;
  const s = document.createElement('select'); s.id = 'geo-engine';
  for (const [v, t] of Object.entries(ENGINES)) s.append(new Option(t, v));
  s.addEventListener('change', () => {
    const wasGl = !!S.gl;
    if (wasGl) toClassic(); // the classic engine continues from the same view
    G.engine = writeEngine(s.value); G.failed = '';
    if (!wasGl) G.handover = true; // and MapLibre from the classic one
    syncGl();
    syncStreetsOption();
    engineChanged();
  });
  const l = el('label', 'Motor del Globo y del Mapa 2D', 'form-label'); l.append(s);
  const note = el('p', '', 'source-note geo-engine-note'); note.id = 'geo-engine-note';
  fs.append(l, note);
  // The street layer, with the other layers. Off on every visit: turning it on is what asks the provider.
  const layers = $('geo-layers');
  if (layers) {
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', id: 'geo-streets-layer' });
    box.addEventListener('change', () => glStreets('layer', box.checked));
    const label = el('label', undefined, 'check'); label.append(box, ' ', el('span', '', 'geo-streets-layer-text'));
    const hint = el('p', '', 'source-note'); hint.id = 'geo-streets-layer-note';
    layers.append(label, hint);
  }
  // The detailed relief, right under the basic one in «Vista».
  const relief = $('geo-relief');
  if (relief) {
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', id: 'geo-relief-detail' });
    box.addEventListener('change', () => glDem(box.checked));
    const label = el('label', undefined, 'check'); label.append(box, ' Relieve detallado al acercar (Mapterhorn)');
    const hint = el('p', '', 'source-note'); hint.id = 'geo-relief-detail-note';
    // The 3D terrain, right under the detailed relief whose heights it uses.
    const t = Object.assign(document.createElement('input'), { type: 'checkbox', id: 'geo-terrain' });
    t.addEventListener('change', () => glTerrain(t.checked));
    const tLabel = el('label', undefined, 'check'); tLabel.append(t, ' Terreno en 3D: inclinar y girar (Mapterhorn)');
    const tHint = el('p', '', 'source-note'); tHint.id = 'geo-terrain-note';
    relief.closest('label').after(label, hint, tLabel, tHint);
    // Without the relief there is no detailed relief either.
    relief.addEventListener('change', () => { if (!relief.checked && DEM.on) glDem(false); });
  }
  syncStreetsOption();
  syncDemOption();
}

function syncTerrainOption() {
  const box = $('geo-terrain'), hint = $('geo-terrain-note');
  if (!box) return;
  box.checked = T3.on;
  box.disabled = !wanted();
  hint.textContent = wanted()
    ? 'Levanta las montañas con las mismas alturas del relieve detallado (lo activa). Inclina o gira con el botón «3D», arrastrando con el botón derecho o con dos dedos, o con Mayúsculas y las flechas. Exige más a la tarjeta gráfica.'
    : 'Necesita el motor MapLibre (WebGL).';
}

function syncDemOption() {
  const box = $('geo-relief-detail'), hint = $('geo-relief-detail-note');
  if (!box) return;
  box.checked = DEM.on;
  box.disabled = !wanted();
  hint.textContent = wanted()
    ? 'Color y sombra de las montañas calculados en tu navegador con alturas de 30 m: nítidos a cualquier zoom. Al activarlo se descargan de Mapterhorn (gratis, sin clave, de código abierto), que recibe tu IP y la zona que miras.'
    : 'Necesita el motor MapLibre (WebGL).';
}

function syncStreetsOption() {
  const box = $('geo-streets-layer'), hint = $('geo-streets-layer-note');
  if (!box) return;
  const p = STREET_PROVIDERS[readPrefs().provider];
  box.checked = ST.layer;
  box.disabled = !wanted();
  box.parentElement.querySelector('.geo-streets-layer-text').textContent = `Calles de OpenStreetMap (${p.label})`;
  hint.textContent = wanted()
    ? `Sobre el globo y el mapa, hasta el nivel de calle. Al activarla se descargan de ${p.label}, que recibe tu IP y la zona que miras. Gratis y sin clave.`
    : 'Necesita el motor MapLibre (WebGL). Con el motor clásico, usa la vista «Calles».';
}

export function initGl() {
  buildOptions(); syncOptions();
  if ('IntersectionObserver' in window && $('geo-stage')) new IntersectionObserver(entries => { const was = S.offscreen; S.offscreen = G.offscreen = !entries.at(-1).isIntersecting; if (was && !S.offscreen) requestDraw(); }).observe($('geo-stage'));
  window.addEventListener('online', () => { if (G.map && G.ready) refresh(); }); // the detailed relief comes back
}
