// Development-only: builds docs/data/regions/ from Natural Earth 1:10m Admin 1 – States, Provinces (public domain).
// Usage: node scripts/build-regions.mjs <ne_10m_admin_1_states_provinces.geojson> <sha256> <version> [toleranceDegrees]
// One file per country of docs/data/countries-110m.json (matched by ADM0_A3), plus index.json with the region count of
// each, so the app downloads only the regions of the country being looked at. Rings are simplified (Douglas–Peucker,
// written here: no dependencies), integer-quantized to 1/1000° and delta-encoded, as in countries-110m.json.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';

const [input, sha256, version, tol = '0.01'] = process.argv.slice(2);
if (!input || !/^[0-9a-f]{64}$/.test(sha256 || '') || !version) {
  console.error('Usage: node scripts/build-regions.mjs <geojson> <sha256> <version> [toleranceDegrees]');
  process.exit(2);
}
const TOLERANCE = Number(tol);
const SCALE = 1000;
const data = JSON.parse(readFileSync(input, 'utf8'));
const countries = JSON.parse(readFileSync(new URL('../docs/data/countries-110m.json', import.meta.url), 'utf8')).countries;
const byA3 = new Map(countries.map(c => [c.a3, c]));

/** Douglas–Peucker on an open polyline (iterative). */
function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a], [bx, by] = points[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    let best = -1, far = 0;
    for (let i = a + 1; i < b; i += 1) {
      const [px, py] = points[i];
      const d = len ? Math.abs(dy * px - dx * py + bx * ay - by * ax) / len : Math.hypot(px - ax, py - ay);
      if (d > far) { far = d; best = i; }
    }
    if (best >= 0 && far > tolerance) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

const area = ring => { let s = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) s += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]); return Math.abs(s / 2); };

function encodeRing(ring) {
  // A closed ring is simplified as two halves, so its first point (and the shape) is kept.
  const open = ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1] ? ring.slice(0, -1) : ring;
  if (open.length < 3) return null;
  const mid = Math.floor(open.length / 2);
  const simple = [...simplify(open.slice(0, mid + 1), TOLERANCE).slice(0, -1), ...simplify([...open.slice(mid), open[0]], TOLERANCE).slice(0, -1)];
  const pts = [];
  for (const [x, y] of simple) {
    const p = [Math.round(x * SCALE), Math.round(y * SCALE)];
    const last = pts.at(-1);
    if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
  }
  if (pts.length < 3 || area(pts) < (TOLERANCE * SCALE) ** 2) return null; // dots smaller than the tolerance
  const out = [pts[0][0], pts[0][1]];
  for (let i = 1; i < pts.length; i += 1) out.push(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return out;
}

const groups = new Map();
let unmatched = 0;
for (const f of data.features) {
  const p = f.properties;
  const c = byA3.get(p.adm0_a3);
  if (!c || !f.geometry) { unmatched += 1; continue; }
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const polygons = polys.map(poly => { const outer = encodeRing(poly[0]); return outer ? [outer, ...poly.slice(1).map(encodeRing).filter(Boolean)] : null; }).filter(Boolean);
  if (!polygons.length) continue;
  const file = c.code || c.a3;
  if (!groups.has(file)) groups.set(file, []);
  groups.get(file).push({
    code: /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(p.iso_3166_2 || '') ? p.iso_3166_2 : null,
    // NAME, not NAME_ES: some Spanish names are wrong in this release (Prizren is «Municipio de Plužine», Tolima «del
    // Tolima») and the region types are outdated (Amazonas, Colombia, as «Comisaría»), so neither is used.
    name: p.name || p.name_en || p.gn_name || p.woe_name || 'Sin nombre en Natural Earth',
    label: [Math.round(p.longitude * 100) / 100, Math.round(p.latitude * 100) / 100],
    polygons
  });
}

const source = {
  name: 'Natural Earth 1:10m Cultural Vectors, Admin 1 – States, Provinces', url: 'https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/',
  file: 'https://github.com/nvkelso/natural-earth-vector (geojson/ne_10m_admin_1_states_provinces.geojson)', version, sha256,
  license: 'Dominio público (Natural Earth, terms of use). Made with Natural Earth.',
  boundaries: 'De facto, como las fronteras de los países. No expresa una posición política de VideoScope.',
  simplification: `Douglas–Peucker con tolerancia de ${TOLERANCE}° (unos ${Math.round(TOLERANCE * 111)} km) y coordenadas en milésimas de grado.`
};
const dir = new URL('../docs/data/regions/', import.meta.url);
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const index = {};
let bytes = 0;
for (const [file, regions] of [...groups].sort()) {
  regions.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const json = JSON.stringify({ format: 'videoscope-regions', version: 1, country: file, scale: SCALE, encoding: 'Anillos [x0,y0,dx1,dy1,…] en milésimas de grado, codificados en diferencias.', source, regions });
  writeFileSync(new URL(`${file}.json`, dir), json);
  bytes += json.length;
  index[file] = regions.length;
}
writeFileSync(new URL('index.json', dir), JSON.stringify({ format: 'videoscope-regions-index', version: 1, source, countries: index }));
console.log(`${Object.keys(index).length} países, ${Object.values(index).reduce((a, b) => a + b, 0)} regiones, ${(bytes / 1e6).toFixed(2)} MB; ${unmatched} sin país en 1:110m`);
