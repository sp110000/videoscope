// Pure parts of the MapLibre engine of the Globe 3D and the Map 2D (geo-gl.js): the saved engine choice, our own
// map style built from the Natural Earth data this site already serves, the reprojection of the relief image, and the
// connections, points and place bubbles drawn over the countries.
// No tiles, fonts, sprites or requests to anyone: the style only references data passed in memory.
import { greatCircle } from './geo.js';

export const ENGINE_KEY = 'videoscope:globe-engine';
// «auto» (default since 0.33.0): MapLibre when the browser draws WebGL with acceleration, otherwise the classic engine.
export const ENGINES = { auto: 'Automático (recomendado)', gl: 'MapLibre (WebGL)', classic: 'Clásico (sin WebGL)' };
export const DEFAULT_ENGINE = 'auto';

export function readEngine(storage = globalThis.localStorage) {
  try { const v = storage?.getItem(ENGINE_KEY); return Object.hasOwn(ENGINES, v) ? v : DEFAULT_ENGINE; } catch { return DEFAULT_ENGINE; }
}
export function writeEngine(value, storage = globalThis.localStorage) {
  const v = Object.hasOwn(ENGINES, value) ? value : DEFAULT_ENGINE;
  try { storage?.setItem(ENGINE_KEY, v); } catch { /* blocked storage: the choice lasts this session only */ }
  return v;
}

/** Web Mercator stops at this latitude (the square world of every web map). */
export const MERCATOR_MAX_LAT = 85.0511287798066;

const closed = ring => {
  const [a, b] = [ring[0], ring[ring.length - 1]];
  return a && b && (a[0] !== b[0] || a[1] !== b[1]) ? [...ring, a] : ring;
};

/** Countries as GeoJSON; each feature carries its place key (used as its id for feature-state) and name. */
export function countriesGeoJSON(countries) {
  return {
    type: 'FeatureCollection',
    features: countries.map(c => ({
      type: 'Feature',
      properties: { key: c.key, name: c.name },
      geometry: { type: 'MultiPolygon', coordinates: c.polygons.map(poly => poly.map(closed)) }
    }))
  };
}

export const linesGeoJSON = lines => ({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lines } });

/**
 * Row of the equirectangular relief (height srcHeight, 90° N at the top) that lands on row y of a Web Mercator image
 * of the given height (85.05° N to 85.05° S). Fractional: the caller samples between rows.
 */
export function mercatorSourceRow(y, height, srcHeight) {
  const t = (y + 0.5) / height;
  const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * t))) * (180 / Math.PI);
  return Math.min(srcHeight - 1, Math.max(0, ((90 - lat) / 180) * srcHeight - 0.5));
}

/**
 * MapLibre zoom at which its globe, seen in perspective from MapLibre's camera, shows a disc of `radius` px in a view
 * `viewHeight` px tall, centred at latitude `lat`. MapLibre's globe has a circumference of 512 × 2^zoom px divided by
 * cos(lat) (it keeps the scale of the centre as in Web Mercator), and its camera is 0.5 / tan(fov / 2) × height away
 * from the centre of the view.
 */
export function globeZoom(radius, viewHeight, lat = 0, fovDeg = 36.87) {
  const d = (0.5 / Math.tan((fovDeg * Math.PI) / 360)) * viewHeight;
  // Sphere radius R whose silhouette, seen from d + R away, has that radius: d·R / √(d² + 2dR) = radius.
  const r = (radius * radius + radius * Math.sqrt(radius * radius + d * d)) / d;
  return Math.log2((r * 2 * Math.PI * Math.cos((lat * Math.PI) / 180)) / 512);
}

export const MERCATOR_CORNERS = [[-180, MERCATOR_MAX_LAT], [180, MERCATOR_MAX_LAT], [180, -MERCATOR_MAX_LAT], [-180, -MERCATOR_MAX_LAT]];

/**
 * Our base style: ocean, graticule, countries (colour, opacity and night from feature-state, set by geo-gl.js with the
 * same rules as the classic canvas), borders, hover and selection outlines, then connections, points and place bubbles
 * (their data is set by geo-gl.js). Text labels are HTML (geo-gl.js), so no glyphs are needed. `colors` is COLORS.
 */
const state = (name, fallback) => ['coalesce', ['feature-state', name], fallback];

/**
 * Paint of our layers that changes when the street map is under them: plain countries become transparent and the
 * others a tint that fades as you zoom in, so the streets show; the 1:110m borders fade out before street level.
 */
export function streetsPaint(on) {
  const alpha = ['to-number', state('alpha', 1)], plain = ['to-boolean', state('plain', false)];
  const tint = k => ['case', plain, 0, ['*', alpha, k]];
  const dim = ['to-number', state('dim', 1)];
  return {
    'countries-fill': { 'fill-opacity': on ? ['interpolate', ['linear'], ['zoom'], 3, tint(0.85), 6, tint(0.4), 9, tint(0.15)] : alpha },
    borders: { 'line-opacity': on ? ['interpolate', ['linear'], ['zoom'], 4, dim, 7, 0] : dim },
    'selected-line': { 'line-opacity': on ? ['interpolate', ['linear'], ['zoom'], 6, 1, 9, 0.45] : 1 },
    'divisions-line': { 'line-opacity': on ? ['interpolate', ['linear'], ['zoom'], 7, 1, 10, 0.3] : 1 }
  };
}

/**
 * The parts of a street provider's style (OpenFreeMap or VersaTiles, streets.js) that geo-gl.js adds under our layers.
 * Sources and layers get the prefix «osm:» so they never clash with ours. Only sources, glyphs and sprites served from
 * the provider's own host are kept (the page's CSP allows nothing else anyway). Throws if the style is not usable.
 */
export function providerStyle(style, host) {
  if (style?.version !== 8 || !style.sources || typeof style.sources !== 'object' || !Array.isArray(style.layers)) throw new Error('El estilo del proveedor no tiene el formato esperado.');
  const onHost = u => typeof u === 'string' && u.startsWith(`${host}/`);
  const sources = {};
  for (const [id, src] of Object.entries(style.sources)) {
    if (!src || !['vector', 'raster', 'raster-dem'].includes(src.type)) continue;
    const urls = [src.url, ...(Array.isArray(src.tiles) ? src.tiles : [])].filter(Boolean);
    if (urls.length && urls.every(onHost)) sources[`osm:${id}`] = { ...src };
  }
  const layers = style.layers.filter(l => l && typeof l.id === 'string' && (l.type === 'background' || (l.source && sources[`osm:${l.source}`])))
    .map(l => ({ ...l, id: `osm:${l.id}`, ...(l.source ? { source: `osm:${l.source}` } : {}) }));
  if (!layers.length) throw new Error('El estilo del proveedor no tiene capas que se puedan usar.');
  const sprite = typeof style.sprite === 'string' ? (onHost(style.sprite) ? style.sprite : null)
    : Array.isArray(style.sprite) ? style.sprite.filter(x => x && typeof x.id === 'string' && onHost(x.url)) : null;
  return { sources, layers, glyphs: onHost(style.glyphs) ? style.glyphs : null, sprite };
}

// ---------- detailed relief: heights from Mapterhorn, coloured and shaded by MapLibre in the browser ----------
/**
 * Mapterhorn (https://mapterhorn.com): open-source project (BSD-3) serving open terrain data (30 m worldwide, finer in
 * some countries; sources CC-BY-like or freer), free, without key or rate limit. Terrarium-encoded WebP tiles of 512 px,
 * zoom 0–12 everywhere (13–17 only in some countries, so MapLibre over-zooms 12). Its sea is at 0 m.
 */
export const DEM_HOST = 'https://tiles.mapterhorn.com';
export const DEM_CREDIT = ['Relieve detallado: Mapterhorn (fuentes de las alturas)', 'https://mapterhorn.com/attribution'];
export const demSource = () => ({ type: 'raster-dem', tiles: [`${DEM_HOST}/{z}/{x}/{y}.webp`], tileSize: 512, encoding: 'terrarium', maxzoom: 12 });

/**
 * Colour by height (m), lowlands green to snow; the sea (0 m in Mapterhorn) is transparent, so our ocean shows.
 * Transparent from -1.5 to 0.6 m, not only at 0: a GPU that reads the height texture as 16-bit floats (usual in phones
 * and tablets) gets -0.5 m for 0 m, and with a point-wide gap that paints the whole ocean green. Land from 1 m keeps its
 * colour (the heights come in whole metres when seen from afar).
 */
export const RELIEF_COLORS = [
  [-500, '#a9c98f'], [-2.5, '#a9c98f'], [-1.5, 'rgba(0,0,0,0)'], [0.6, 'rgba(0,0,0,0)'], [1, '#a9c98f'], [200, '#c3d697'], [500, '#dcd9a0'],
  [1000, '#d7bf8a'], [1800, '#bf9f73'], [2800, '#a58a72'], [3800, '#bdb3aa'], [5000, '#f4f4f2']
];
const SHADE = { 'hillshade-method': 'igor', 'hillshade-shadow-color': '#3d3527', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#5c4f3a' };

/** The layers of the detailed relief: colour and shading on our globe; with the street map, only a lighter shading. */
export function demLayers({ streets = false } = {}) {
  const shade = { id: 'dem-shade', type: 'hillshade', source: 'dem', paint: { ...SHADE, 'hillshade-exaggeration': streets ? 0.35 : 0.6 } };
  if (streets) return [shade];
  const ramp = ['interpolate', ['linear'], ['elevation'], ...RELIEF_COLORS.flat()];
  return [{ id: 'dem-color', type: 'color-relief', source: 'dem', paint: { 'color-relief-color': ramp } }, shade];
}

// What stays above the shading on a street map: roads, buildings, borders and airports (OpenMapTiles schema of
// OpenFreeMap; Shortbread schema of VersaTiles), and every name or 3D building.
const OVER_SHADE = new Set(['transportation', 'transportation_name', 'building', 'boundary', 'aeroway', 'streets', 'street_polygons', 'street_labels', 'buildings', 'boundaries', 'bridges', 'aerialways', 'ferries']);
/** Where the shading goes over a street map: above its ground, land cover and water, under its first road, building or name. */
export function demBefore(layers) {
  return (layers || []).find(l => String(l?.id).startsWith('osm:') && (['symbol', 'fill-extrusion'].includes(l.type) || OVER_SHADE.has(l['source-layer'])))?.id || 'graticule';
}

/** Opacity of our Natural Earth relief image: with the detailed relief it gives way to it as soon as one zooms in. */
export const reliefOpacity = detailed => (detailed ? ['interpolate', ['linear'], ['zoom'], 3, 1, 5, 0] : 1);

// ---------- 3D terrain (0.36.0): the same Mapterhorn heights lift the ground, and the view can be tilted ----------
/**
 * Second source of the same tiles, for the terrain mesh: MapLibre draws better with one source for the colour and the
 * shading and another for the terrain. Same URLs: the browser reuses what it already downloaded (Mapterhorn lets its
 * tiles be cached for a week).
 */
export const TERRAIN_SOURCE = 'dem-terrain';
export const terrainSource = () => demSource();
/** Heights × 1.5: the Andes or the Alps read as mountains from a country's view; closer in they still look natural. */
export const TERRAIN_EXAGGERATION = 1.5;
export const terrainSpec = () => ({ source: TERRAIN_SOURCE, exaggeration: TERRAIN_EXAGGERATION });
/** Tilt of the «3D» button (degrees from looking straight down) and the most one can tilt by hand. */
export const TILT = 60;
export const MAX_PITCH = 75;
/**
 * Tilt that suits a zoom. The camera turns around the ground at the centre of the view, so with the whole globe in view
 * a 60° tilt drops it under the bottom edge: gentle from afar, the full tilt from zoom 5, where the mountains show.
 * The flat map has no such problem.
 */
export const tiltFor = (zoom, globe = true) => (globe ? 20 + (TILT - 20) * Math.min(1, Math.max(0, (zoom - 2.5) / 2.5)) : TILT);

/**
 * The sky. Without the terrain, MapLibre's own colours (none of them show while the view looks straight down) and the
 * soft atmosphere around the globe, like the classic halo, fading out when zooming in. With the terrain, a sky and a
 * haze in the blues of our ocean, so the far mountains fade into it instead of into white; and a fainter atmosphere, which
 * seen at a slant would burn the far side of the globe to white.
 */
export function skyStyle(terrain = false) {
  return {
    'sky-color': terrain ? '#16365a' : '#88C6FC',
    'horizon-color': terrain ? '#8fb3d6' : '#ffffff',
    'fog-color': terrain ? '#6f93b8' : '#ffffff',
    'fog-ground-blend': terrain ? 0.6 : 0.5,
    'horizon-fog-blend': 0.8,
    'sky-horizon-blend': 0.8,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, terrain ? 0.25 : 1, 5, terrain ? 0.25 : 1, 7, 0]
  };
}

export function baseStyle({ countries, graticule, colors, projection = 'globe' }) {
  const none = ['==', ['get', 'key'], ''];
  const paint = streetsPaint(false);
  return {
    version: 8,
    name: 'VideoScope · Natural Earth',
    projection: { type: projection },
    sky: skyStyle(false),
    sources: {
      // maxzoom: the 1:110m and 1:10m lines gain nothing from deeper tiles; MapLibre overzooms them (less work when close).
      countries: { type: 'geojson', data: countriesGeoJSON(countries), promoteId: 'key', maxzoom: 6 },
      graticule: { type: 'geojson', data: linesGeoJSON(graticule), maxzoom: 4 },
      arcs: { type: 'geojson', data: collection([]) },
      points: { type: 'geojson', data: collection([]) },
      places: { type: 'geojson', data: collection([]) },
      divisions: { type: 'geojson', data: collection([]), maxzoom: 10 },
      cities: { type: 'geojson', data: collection([]) },
      pins: { type: 'geojson', data: collection([]) }
    },
    layers: [
      { id: 'ocean', type: 'background', paint: { 'background-color': colors.sphere } },
      { id: 'graticule', type: 'line', source: 'graticule', paint: { 'line-color': colors.grid, 'line-width': 1 } },
      { id: 'countries-fill', type: 'fill', source: 'countries',
        paint: { 'fill-color': ['to-color', state('fill', colors.land)], ...paint['countries-fill'], 'fill-antialias': false } },
      { id: 'countries-night', type: 'fill', source: 'countries',
        paint: { 'fill-color': 'rgba(2,6,20,0.5)', 'fill-opacity': ['case', ['to-boolean', state('night', false)], 1, 0], 'fill-antialias': false } },
      { id: 'borders', type: 'line', source: 'countries', paint: { 'line-color': colors.border, 'line-width': 0.6, ...paint.borders } },
      // Departments, states or provinces of the selected country: dashed (3 px, 2 px), as on the classic canvas.
      { id: 'divisions-line', type: 'line', source: 'divisions', paint: { 'line-color': colors.division, 'line-width': 0.8, 'line-dasharray': [3 / 0.8, 2 / 0.8], ...paint['divisions-line'] } },
      { id: 'hover-line', type: 'line', source: 'countries', filter: none, paint: { 'line-color': '#ffffff', 'line-width': 1.5 } },
      { id: 'selected-line', type: 'line', source: 'countries', filter: none, paint: { 'line-color': '#ffd166', 'line-width': 2, ...paint['selected-line'] } },
      // Connections: solid for an object associated with both places, dashed (5 px, 4 px) for channel → video.
      { id: 'arcs-dossier', type: 'line', source: 'arcs', filter: ['==', ['get', 'kind'], 'expediente'], paint: { 'line-color': colors.arcDossier, 'line-width': 1.6 } },
      { id: 'arcs-channel', type: 'line', source: 'arcs', filter: ['==', ['get', 'kind'], 'canal'], paint: { 'line-color': colors.arcChannel, 'line-width': 1.6, 'line-dasharray': [5 / 1.6, 4 / 1.6] } },
      // Natural Earth cities (layer «Ciudades»): capitals a little bigger; each from the zoom Natural Earth suggests.
      { id: 'cities', type: 'circle', source: 'cities', layout: { visibility: 'none' }, filter: ['<=', ['get', 'minZoom'], ['+', ['zoom'], 1]],
        paint: { 'circle-radius': ['match', ['get', 'capital'], 2, 3.6, 1, 2.6, 2], 'circle-color': colors.city, 'circle-stroke-width': ['match', ['get', 'capital'], 2, 1.2, 0.6], 'circle-stroke-color': '#0b1a2e' } },
      { id: 'points', type: 'circle', source: 'points', paint: { 'circle-radius': 3.5, 'circle-color': colors.point, 'circle-stroke-width': 1, 'circle-stroke-color': '#000000' } },
      { id: 'places', type: 'circle', source: 'places',
        paint: { 'circle-radius': ['get', 'r'], 'circle-color': ['case', ['get', 'dossier'], 'rgba(42,157,143,0.9)', 'rgba(110,125,200,0.9)'], 'circle-stroke-width': 1.2, 'circle-stroke-color': colors.text } },
      // Your pins: an association fixed on a city, with its justification and source.
      { id: 'pins', type: 'circle', source: 'pins', paint: { 'circle-radius': 5, 'circle-color': colors.pin, 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff' } }
    ]
  };
}

/** Longitudes made continuous (no jump of about 360° at the antimeridian), so a line goes the short way round. */
export function unwrap(points) {
  const out = [];
  let prev;
  for (const [lon, lat] of points) {
    let x = lon;
    if (prev !== undefined) { while (x - prev > 180) x -= 360; while (x - prev < -180) x += 360; }
    out.push([x, lat]); prev = x;
  }
  return out;
}

const collection = features => ({ type: 'FeatureCollection', features });

/** Connections between places, as the classic engine draws them: great circles between the countries' label points. */
export function arcsGeoJSON(arcs, countryOf) {
  return collection(arcs.map(a => [a, countryOf(a.from), countryOf(a.to)]).filter(([, f, t]) => f && t).map(([a, f, t]) => ({
    type: 'Feature', properties: { kind: a.kind === 'expediente' ? 'expediente' : 'canal' },
    geometry: { type: 'LineString', coordinates: unwrap(greatCircle(f.label, t.label, 48)) }
  })));
}

/** Declared recording locations of videos (YouTube's deprecated field), only with valid coordinates. */
export function pointsGeoJSON(relations) {
  return collection(relations.filter(r => r.relation === 'ubicacion-declarada' && Number.isFinite(r.value?.longitude) && Number.isFinite(r.value?.latitude))
    .map(r => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [r.value.longitude, r.value.latitude] } })));
}

/** Radius of a place bubble: grows with the number of relations, as on the classic globe. */
export const bubbleRadius = n => 4 + Math.min(10, Math.sqrt(n) * 2);

/** One bubble per place with relations, at its country's label point. */
export function placesGeoJSON(places, countryOf) {
  const features = [];
  for (const [key, info] of places) {
    const c = countryOf(key);
    if (!c) continue;
    const n = info.relations.length;
    features.push({ type: 'Feature', properties: { key, n, r: bubbleRadius(n), dossier: !!info.dossier }, geometry: { type: 'Point', coordinates: c.label } });
  }
  return collection(features);
}

/**
 * Text labels, as on the classic globe: the number of relations next to each bubble when zoomed in (factor ≥ 1.4), with
 * the name for the selected place; the name alone for a selected place without relations. [{ key, text, at, offset }]
 */
export function placeLabels({ places, selected, zoomFactor, countryOf }) {
  const out = [];
  for (const [key, info] of places) {
    const c = countryOf(key);
    if (!c || (zoomFactor < 1.4 - 1e-6 && key !== selected)) continue; // (tolerance for floating-point zoom)
    const n = info.relations.length;
    out.push({ key, text: `${key === selected ? `${c.name} · ` : ''}${n}`, at: c.label, offset: bubbleRadius(n) + 3 });
  }
  const c = selected && !places.has(selected) ? countryOf(selected) : null;
  if (c) out.push({ key: selected, text: c.name, at: c.label, offset: 6 });
  return out;
}

/** First-level divisions of a country (decodeDivisions in geo.js) as GeoJSON, for their outlines. */
export function divisionsGeoJSON(list) {
  return collection((list || []).map(d => ({
    type: 'Feature', properties: { name: d.name },
    geometry: { type: 'MultiPolygon', coordinates: d.polygons.map(poly => poly.map(closed)) }
  })));
}

/** Same fill, opacity and night flag as before: lets geo-gl.js skip setFeatureState calls that would change nothing. */
export const sameLook = (a, b) => !!a && !!b && a.fill === b.fill && a.alpha === b.alpha && a.dim === b.dim && a.night === b.night && a.plain === b.plain;

// ---------- polar caps ----------
// Web Mercator stops at 85.05°: on the globe MapLibre closes each pole with the colour of the fills that reach the
// edge of the world, or with the background. Under the relief that left a dark disc (and a stretched fan with the 3D
// terrain). A thin band at each edge, coloured like the relief there, makes the cap continue the ground instead.
export const POLAR_EDGE = 85.06;
/** Two bands (north, south) from `from`° to the edge of the Mercator world, each with its colour. */
export function polarCapsGeoJSON(north, south, from = 84.9) {
  const band = (a, b, color, pole) => ({ type: 'Feature', properties: { color, pole }, geometry: { type: 'Polygon', coordinates: [[[-180, a], [180, a], [180, b], [-180, b], [-180, a]]] } });
  return { type: 'FeatureCollection', features: [band(from, POLAR_EDGE, north, 'N'), band(-POLAR_EDGE, -from, south, 'S')] };
}
const COLORS_SEA = '#0b1a2e'; // our ocean: Mapterhorn's sea (0 m) is transparent over it
const POLAR_PLATEAU = '#c3ab8b'; // the ramp near 2800 m (the Antarctic plateau at 85° S) as the shading lightens it
/** Cap colour: the relief image's own; with the detailed relief, its colours once the image has faded out (zoom 5). */
/**
 * The two cap layers (one per pole, constant colours: MapLibre closes the pole with a layer's colour, not a feature's).
 * With the detailed relief Antarctica takes the ramp's colour at every zoom; the Arctic sea is transparent there, so the
 * image's colour shows until the image fades out (zoom 3–5), then our ocean.
 */
export function polarCapsLayers({ north, south }, detailed = false) {
  const fade = (from, to) => ['interpolate', ['linear'], ['zoom'], 3, from, 5, to];
  return [
    { id: 'polar-caps-n', type: 'fill', source: 'polar-caps', filter: ['==', ['get', 'pole'], 'N'], paint: { 'fill-color': detailed ? fade(north, COLORS_SEA) : north, 'fill-antialias': false } },
    { id: 'polar-caps-s', type: 'fill', source: 'polar-caps', filter: ['==', ['get', 'pole'], 'S'], paint: { 'fill-color': detailed ? POLAR_PLATEAU : south, 'fill-antialias': false } }
  ];
}
export const POLAR_CAP_LAYERS = ['polar-caps-n', 'polar-caps-s'];
/** Average colour of RGBA pixels (as from getImageData), as a CSS colour; transparent pixels do not count. */
export function averageColor(data) {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i + 3 < data.length; i += 4) if (data[i + 3] > 0) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n += 1; }
  if (!n) return '';
  return `rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})`;
}

// ---------- cities and pins (0.38.0) ----------
/** Natural Earth cities as GeoJSON points (name, capital kind and the zoom from which to show them). */
export function citiesGeoJSON(cities) {
  return collection((cities || []).map(c => ({ type: 'Feature', properties: { id: c.id, name: c.name, capital: c.capital, minZoom: c.minZoom }, geometry: { type: 'Point', coordinates: [c.lon, c.lat] } })));
}
/** One point per pinned city among the relations shown (several objects on the same city share it). */
export function pinsOf(relations) {
  const by = new Map();
  for (const r of relations || []) {
    if (!r.pin) continue;
    const k = `${r.pin.city}|${r.pin.lon}|${r.pin.lat}`;
    if (!by.has(k)) by.set(k, { ...r.pin, place: r.place, relations: [] });
    by.get(k).relations.push(r);
  }
  return [...by.values()];
}
export function pinsGeoJSON(relations) {
  return collection(pinsOf(relations).map(p => ({ type: 'Feature', properties: { name: p.name, n: p.relations.length, place: p.place }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } })));
}
