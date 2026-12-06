// VideoScope Geo core (pure, no DOM): country geometry, projections, hit-testing and place search.
// Geometry: Natural Earth 1:110m Admin 0 (public domain, de facto boundaries), see docs/data/countries-110m.json.
// Nothing here knows about the user's location: VideoScope never asks for it.
import { isPlaceKey } from './ontology.js';

export { isPlaceKey };

export const GEO_DATA_URL = './data/countries-110m.json';
const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

export const REGIONS_ES = { Africa: 'África', Americas: 'América', Asia: 'Asia', Europe: 'Europa', Oceania: 'Oceanía', Antarctica: 'Antártida', 'Seven seas (open ocean)': 'Islas oceánicas' };
export const SUBREGIONS_ES = {
  'South America': 'América del Sur', 'Central America': 'Centroamérica', Caribbean: 'Caribe', 'Northern America': 'América del Norte',
  'Northern Europe': 'Europa del Norte', 'Western Europe': 'Europa Occidental', 'Eastern Europe': 'Europa del Este', 'Southern Europe': 'Europa del Sur',
  'Northern Africa': 'África del Norte', 'Western Africa': 'África Occidental', 'Middle Africa': 'África Central', 'Eastern Africa': 'África Oriental', 'Southern Africa': 'África Austral',
  'Western Asia': 'Asia Occidental', 'Central Asia': 'Asia Central', 'Southern Asia': 'Asia del Sur', 'Eastern Asia': 'Asia Oriental', 'South-Eastern Asia': 'Sudeste Asiático',
  'Australia and New Zealand': 'Australia y Nueva Zelanda', Melanesia: 'Melanesia', Antarctica: 'Antártida', 'Seven seas (open ocean)': 'Islas oceánicas'
};

// Common Spanish aliases (search and mentions). Kept short on purpose: every alias is a possible false positive.
export const ALIASES = { US: ['EE. UU.', 'EE.UU.', 'EEUU', 'Estados Unidos de América'], NL: ['Holanda'], GB: ['Gran Bretaña'], CD: ['RD Congo'], CZ: ['República Checa', 'Chequia'], MM: ['Myanmar', 'Birmania'] };

export function parsePlaceKey(key) {
  const m = /^geo:(country|area):([A-Z0-9]{2,3})$/.exec(String(key || ''));
  return m && isPlaceKey(key) ? { kind: m[1], code: m[2] } : null;
}
export const placeKeyOf = c => (c.code ? `geo:country:${c.code}` : `geo:area:${c.a3}`);

/** Decodes a delta-encoded ring of integers (hundredths of a degree for the countries, thousandths for the regions). */
export function decodeRing(encoded, scale = 100) {
  const ring = [];
  let x = 0, y = 0;
  for (let i = 0; i + 1 < encoded.length; i += 2) {
    x = i === 0 ? encoded[0] : x + encoded[i];
    y = i === 0 ? encoded[1] : y + encoded[i + 1];
    ring.push([x / scale, y / scale]);
  }
  return ring;
}

/** [west, south, east, north] of the outer rings. */
function bboxOf(polygons) {
  let minX = 180, minY = 90, maxX = -180, maxY = -90;
  for (const poly of polygons) for (const [x, y] of poly[0]) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  return [minX, minY, maxX, maxY];
}

/**
 * Decodes one file of docs/data/regions: the first-level divisions of a country (departments, states, provinces…) from
 * Natural Earth 1:10m Admin 1 (public domain), with their names as Natural Earth gives them.
 */
export function decodeDivisions(json) {
  if (json?.format !== 'videoscope-regions' || !Array.isArray(json.regions) || !(json.scale > 0)) throw new Error('Los datos de las divisiones no tienen el formato esperado.');
  const numbers = ring => Array.isArray(ring) && ring.length >= 6 && ring.every(Number.isFinite);
  const valid = r => Array.isArray(r?.polygons) && r.polygons.length && r.polygons.every(poly => Array.isArray(poly) && poly.length && poly.every(numbers));
  return json.regions.filter(valid).map(r => {
    const polygons = r.polygons.map(poly => poly.map(ring => decodeRing(ring, json.scale)));
    const bbox = bboxOf(polygons);
    const [lon, lat] = Array.isArray(r.label) ? r.label : [];
    const label = Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90 ? [lon, lat] : [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2];
    return { code: typeof r.code === 'string' ? r.code : null, name: String(r.name || ''), label, polygons, bbox };
  });
}

/** Whether a name fits inside a shape `px` pixels wide (12 px system font, with a margin): labels that would not fit are left out. */
export const labelFits = (px, name) => px >= String(name).length * 6.5 + 10;

/** Box of a place bubble of radius r at (x, y) with its text (if any) to its right, as both engines draw them. */
export const bubbleBox = (x, y, r, text = '') => [x - r - 2, y - r - 2, x + r + 5 + String(text).length * 6.5, y + r + 2];

/**
 * Keeps the labels that do not overlap a label kept before them, in the given order (put the most important first).
 * Each label is { x, y, text }, centred on (x, y) in pixels, in the 12 px system font. `obstacles` are boxes
 * [x0, y0, x1, y1] the labels must not cover either (place bubbles and their texts).
 */
export function withoutOverlap(labels, pad = 4, obstacles = []) {
  const placed = [...obstacles];
  return labels.filter(l => {
    const w = String(l.text).length * 6.5 + pad, h = 14 + pad;
    const box = [l.x - w / 2, l.y - h / 2, l.x + w / 2, l.y + h / 2];
    if (placed.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) return false;
    placed.push(box);
    return true;
  });
}

let regionNames = null;
function intlRegionName(code) {
  try {
    regionNames ||= new Intl.DisplayNames(['es'], { type: 'region' });
    const name = regionNames.of(code);
    return name && name !== code ? name : null;
  } catch { return null; }
}

/** Decodes the compact dataset into countries with lon/lat rings, bbox and display names. */
export function decodeCountries(json) {
  if (json?.format !== 'videoscope-geo' || !Array.isArray(json.countries)) throw new Error('Los datos geográficos no tienen el formato esperado.');
  return json.countries.map(c => {
    const polygons = c.polygons.map(poly => poly.map(ring => decodeRing(ring)));
    const [minX, minY, maxX, maxY] = bboxOf(polygons);
    const display = (c.code && intlRegionName(c.code)) || c.name;
    const alt = [...new Set([...(c.alt || []), ...(ALIASES[c.code] || [])])];
    return { code: c.code, a3: c.a3, key: placeKeyOf(c), name: display, neName: c.name, en: c.en, alt, continent: c.continent, region: c.region, subregion: c.subregion,
      regionEs: REGIONS_ES[c.region] || c.region, subregionEs: SUBREGIONS_ES[c.subregion] || c.subregion, label: c.label, polygons, bbox: [minX, minY, maxX, maxY] };
  });
}

export const normalizeText = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Place search over Spanish/English names and codes; returns countries ordered by match quality. */
export function searchPlaces(query, countries, limit = 8) {
  const q = normalizeText(query);
  if (!q) return [];
  const scored = [];
  for (const c of countries) {
    const names = [c.name, c.neName, c.en, ...c.alt].map(normalizeText);
    const codes = [c.code, c.a3].filter(Boolean).map(x => x.toLowerCase());
    let score = Infinity;
    if (codes.includes(q) || names.includes(q)) score = 0;
    else if (names.some(n => n.startsWith(q))) score = 1;
    else if (names.some(n => n.split(' ').some(w => w.startsWith(q)))) score = 2;
    else if (q.length >= 3 && names.some(n => n.includes(q))) score = 3;
    if (score < Infinity) scored.push([score, c]);
  }
  return scored.sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name, 'es')).slice(0, limit).map(([, c]) => c);
}

/** Orthographic (globe) projection centred on lon0/lat0 with radius r pixels. */
export function orthographic({ lon0 = 0, lat0 = 0, r = 200, cx = 0, cy = 0 } = {}) {
  const sp0 = Math.sin(lat0 * RAD), cp0 = Math.cos(lat0 * RAD);
  return {
    kind: 'globe', lon0, lat0, r, cx, cy,
    /** Returns [x, y, cosc]; cosc < 0 means the point is on the far side of the globe. */
    project(lon, lat) {
      const l = (lon - lon0) * RAD, p = lat * RAD;
      const cp = Math.cos(p), sp = Math.sin(p), cl = Math.cos(l);
      return [cx + r * cp * Math.sin(l), cy - r * (cp0 * sp - sp0 * cp * cl), sp0 * sp + cp0 * cp * cl];
    },
    invert(x, y) {
      const px = (x - cx) / r, py = -(y - cy) / r;
      const rho = Math.hypot(px, py);
      if (rho > 1) return null;
      if (rho === 0) return [lon0, lat0];
      const c = Math.asin(rho), sc = Math.sin(c), cc = Math.cos(c);
      const lat = Math.asin(cc * sp0 + (py * sc * cp0) / rho) * DEG;
      let lon = lon0 + Math.atan2(px * sc, rho * cp0 * cc - py * sp0 * sc) * DEG;
      lon = ((lon + 540) % 360) - 180;
      return [lon, lat];
    }
  };
}

/** Equirectangular (2D map) projection: k pixels per degree, (cx, cy) is where lon 0 / lat 0 lands. */
export function equirectangular({ k = 2, cx = 0, cy = 0 } = {}) {
  return {
    kind: 'map', k, cx, cy,
    project: (lon, lat) => [cx + lon * k, cy - lat * k, 1],
    invert(x, y) {
      const lon = (x - cx) / k, lat = (cy - y) / k;
      return Math.abs(lon) <= 180 && Math.abs(lat) <= 90 ? [lon, lat] : null;
    }
  };
}

/**
 * Projects a ring for drawing. On the globe, points on the far side are pushed onto the horizon along their
 * azimuth, which keeps fills closed; a ring entirely on the far side returns null.
 */
export function projectRing(ring, proj) {
  const out = new Array(ring.length);
  let visible = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [x, y, c] = proj.project(ring[i][0], ring[i][1]);
    if (proj.kind === 'globe' && c < 0) {
      const dx = x - proj.cx, dy = y - proj.cy, d = Math.hypot(dx, dy) || 1;
      out[i] = [proj.cx + (dx / d) * proj.r, proj.cy + (dy / d) * proj.r];
    } else { out[i] = [x, y]; visible += 1; }
  }
  return visible ? out : null;
}

export function pointInRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pointInCountry(point, country) {
  const [x, y] = point, [a, b, c, d] = country.bbox;
  if (x < a || x > c || y < b || y > d) return false;
  return country.polygons.some(poly => pointInRing(point, poly[0]) && !poly.slice(1).some(hole => pointInRing(point, hole)));
}

/** Country containing a lon/lat point at 1:110m resolution, or null (sea, small islands, border slivers). */
export function countryAt(point, countries) {
  if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null;
  return countries.find(c => pointInCountry(point, c)) || null;
}

const toVec = ([lon, lat]) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
const toLonLat = ([x, y, z]) => [Math.atan2(y, x) * DEG, Math.atan2(z, Math.hypot(x, y)) * DEG];

/** Great-circle path between two lon/lat points (used for connection arcs). */
export function greatCircle(a, b, steps = 32) {
  const va = toVec(a), vb = toVec(b);
  const dot = Math.min(1, Math.max(-1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]));
  const omega = Math.acos(dot);
  if (omega < 1e-9) return [a];
  const s = Math.sin(omega), out = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps, k1 = Math.sin((1 - t) * omega) / s, k2 = Math.sin(t * omega) / s;
    out.push(toLonLat([k1 * va[0] + k2 * vb[0], k1 * va[1] + k2 * vb[1], k1 * va[2] + k2 * vb[2]]));
  }
  return out;
}

/** Angular distance in degrees between two lon/lat points. */
export function angularDistance(a, b) {
  const va = toVec(a), vb = toVec(b);
  return Math.acos(Math.min(1, Math.max(-1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]))) * DEG;
}

/**
 * Approximate subsolar point (where the Sun is overhead) for a date, to shade night on the globe.
 * Simplified NOAA formulas (declination and equation of time): good to a fraction of a degree, enough for display.
 */
export function subsolarPoint(date = new Date()) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  const day = (date.getTime() - start) / 86400000; // fractional day of year from 0
  const g = (2 * Math.PI / 365) * (day - 0.5 + 1);
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g)); // minutes
  const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  let lon = -((utcMinutes + eqTime) / 4 - 180);
  lon = ((lon + 540) % 360) - 180;
  return { lon, lat: decl * 180 / Math.PI };
}

/** True when the Sun is below the horizon at [lon, lat] (degrees). */
export function isNightAt([lon, lat], sun) {
  const r = Math.PI / 180;
  return Math.sin(lat * r) * Math.sin(sun.lat * r) + Math.cos(lat * r) * Math.cos(sun.lat * r) * Math.cos((lon - sun.lon) * r) < 0;
}

/**
 * Paints an equirectangular texture (RGBA, lon -180..180 left to right, lat 90..-90 top to bottom) onto an
 * orthographic disc that fills `out` (square RGBA buffer), centred on lon0/lat0. Pixels outside the disc stay
 * transparent. Nearest-neighbour sampling; pure, so it is tested in Node.
 */
export function paintOrthographic(src, out, { lon0 = 0, lat0 = 0, r = out.width / 2, x0 = 0, y0 = 0, smooth = false } = {}) {
  // out is the part of the disc of radius r (in out's pixels) whose top-left corner is at (x0, y0) of the disc's square.
  const W = out.width, H = out.height || W, sp0 = Math.sin(lat0 * RAD), cp0 = Math.cos(lat0 * RAD);
  const sw = src.width, sh = src.height, s = src.data, o = out.data;
  o.fill(0);
  for (let y = 0; y < H; y++) {
    const py = -((y0 + y + 0.5) - r) / r;
    for (let x = 0; x < W; x++) {
      const px = ((x0 + x + 0.5) - r) / r, rho2 = px * px + py * py;
      if (rho2 > 1) continue;
      const rho = Math.sqrt(rho2), cc = Math.sqrt(1 - rho2); // sin c = rho, cos c = cc
      let lat, lon;
      if (rho === 0) { lat = lat0; lon = lon0; } else {
        lat = Math.asin(Math.max(-1, Math.min(1, cc * sp0 + py * cp0))) * DEG;
        lon = lon0 + Math.atan2(px * rho, rho * cp0 * cc - py * sp0 * rho) * DEG;
      }
      lon = ((lon + 540) % 360) - 180;
      const oi = (y * W + x) * 4;
      if (smooth) {
        // Bilinear: zoomed in, the texture's pixels blend instead of showing as blocks (wraps east–west).
        const fx = ((lon + 180) / 360) * sw - 0.5, fy = Math.max(0, Math.min(sh - 1, ((90 - lat) / 180) * sh - 0.5));
        const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
        const xa = ((ix % sw) + sw) % sw, xb = (xa + 1) % sw, ya = iy, yb = Math.min(sh - 1, iy + 1);
        const a = (ya * sw + xa) * 4, b = (ya * sw + xb) * 4, c = (yb * sw + xa) * 4, d = (yb * sw + xb) * 4;
        for (let k = 0; k < 3; k++) o[oi + k] = (s[a + k] * (1 - tx) + s[b + k] * tx) * (1 - ty) + (s[c + k] * (1 - tx) + s[d + k] * tx) * ty;
      } else {
        const sx = Math.min(sw - 1, Math.floor(((lon + 180) / 360) * sw)), sy = Math.min(sh - 1, Math.floor(((90 - lat) / 180) * sh));
        const si = (sy * sw + sx) * 4;
        o[oi] = s[si]; o[oi + 1] = s[si + 1]; o[oi + 2] = s[si + 2];
      }
      o[oi + 3] = 255;
    }
  }
  return out;
}
