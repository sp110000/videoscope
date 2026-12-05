// Pure parts of the MapLibre engine of the Globe 3D and the Map 2D (geo-gl.js): the saved engine choice, our own
// map style built from the Natural Earth data this site already serves, and the reprojection of the relief image.
// No tiles, fonts, sprites or requests to anyone: the style only references data passed in memory.

export const ENGINE_KEY = 'videoscope:globe-engine';
export const ENGINES = { classic: 'Clásico (propio, sin WebGL)', gl: 'MapLibre (WebGL, en pruebas)' };
export const DEFAULT_ENGINE = 'classic';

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
 * same rules as the classic canvas), borders, hover and selection outlines. `colors` is COLORS from geo-state.js.
 */
export function baseStyle({ countries, graticule, colors, projection = 'globe' }) {
  const state = (name, fallback) => ['coalesce', ['feature-state', name], fallback];
  const none = ['==', ['get', 'key'], ''];
  return {
    version: 8,
    name: 'VideoScope · Natural Earth',
    projection: { type: projection },
    // A soft atmosphere around the globe, like the classic halo; it fades out when zooming in.
    sky: { 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0] },
    sources: {
      countries: { type: 'geojson', data: countriesGeoJSON(countries), promoteId: 'key' },
      graticule: { type: 'geojson', data: linesGeoJSON(graticule) }
    },
    layers: [
      { id: 'ocean', type: 'background', paint: { 'background-color': colors.sphere } },
      { id: 'graticule', type: 'line', source: 'graticule', paint: { 'line-color': colors.grid, 'line-width': 1 } },
      { id: 'countries-fill', type: 'fill', source: 'countries',
        paint: { 'fill-color': ['to-color', state('fill', colors.land)], 'fill-opacity': ['to-number', state('alpha', 1)], 'fill-antialias': false } },
      { id: 'countries-night', type: 'fill', source: 'countries',
        paint: { 'fill-color': 'rgba(2,6,20,0.5)', 'fill-opacity': ['case', ['to-boolean', state('night', false)], 1, 0], 'fill-antialias': false } },
      { id: 'borders', type: 'line', source: 'countries', paint: { 'line-color': colors.border, 'line-width': 0.6, 'line-opacity': ['to-number', state('dim', 1)] } },
      { id: 'hover-line', type: 'line', source: 'countries', filter: none, paint: { 'line-color': '#ffffff', 'line-width': 1.5 } },
      { id: 'selected-line', type: 'line', source: 'countries', filter: none, paint: { 'line-color': '#ffd166', 'line-width': 2 } }
    ]
  };
}

/** Same fill, opacity and night flag as before: lets geo-gl.js skip setFeatureState calls that would change nothing. */
export const sameLook = (a, b) => !!a && !!b && a.fill === b.fill && a.alpha === b.alpha && a.dim === b.dim && a.night === b.night;
