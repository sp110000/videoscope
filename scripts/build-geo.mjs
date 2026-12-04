// Development-only: builds docs/data/countries-110m.json from Natural Earth 1:110m Admin 0 – Countries (public domain).
// Usage: node scripts/build-geo.mjs <ne_110m_admin_0_countries.geojson> <sha256> <version>
// Output: integer-quantized (1/100°), delta-encoded rings; ISO 3166-1 alpha-2 codes (ISO_A2_EH), Spanish names, UN regions, label points.
import { readFileSync, writeFileSync } from 'node:fs';

const [input, sha256, version] = process.argv.slice(2);
if (!input || !/^[0-9a-f]{64}$/.test(sha256 || '') || !version) {
  console.error('Usage: node scripts/build-geo.mjs <geojson> <sha256> <version>');
  process.exit(2);
}
const data = JSON.parse(readFileSync(input, 'utf8'));
const q = v => Math.round(v * 100);

function encodeRing(ring) {
  const pts = [];
  for (const [x, y] of ring) {
    const p = [q(x), q(y)];
    const last = pts[pts.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
  }
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (pts.length < 3) return null;
  const out = [pts[0][0], pts[0][1]];
  for (let i = 1; i < pts.length; i += 1) out.push(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return out;
}

const countries = data.features.map(f => {
  const p = f.properties;
  const iso = /^[A-Z]{2}$/.test(p.ISO_A2_EH) ? p.ISO_A2_EH : null;
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  return {
    code: iso, a3: p.ADM0_A3, name: p.NAME_ES || p.NAME, en: p.NAME_EN || p.NAME, alt: [...new Set([p.NAME, p.NAME_LONG, p.NAME_EN].filter(Boolean))].filter(n => n !== (p.NAME_EN || p.NAME)),
    continent: p.CONTINENT, region: p.REGION_UN, subregion: p.SUBREGION, label: [Math.round(p.LABEL_X * 100) / 100, Math.round(p.LABEL_Y * 100) / 100],
    polygons: polys.map(poly => poly.map(encodeRing).filter(Boolean)).filter(poly => poly.length)
  };
}).sort((a, b) => a.name.localeCompare(b.name, 'es'));

const out = {
  format: 'videoscope-geo', version: 1,
  source: { name: 'Natural Earth 1:110m Cultural Vectors, Admin 0 – Countries', url: 'https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-countries/',
    file: 'https://github.com/nvkelso/natural-earth-vector (geojson/ne_110m_admin_0_countries.geojson)', version, sha256,
    license: 'Dominio público (Natural Earth, terms of use). Made with Natural Earth.', boundaries: 'De facto (quién controla el territorio), no de jure. No expresa una posición política de VideoScope.' },
  encoding: 'Anillos [x0,y0,dx1,dy1,…] en centésimas de grado, codificados en diferencias.',
  countries
};
writeFileSync(new URL('../docs/data/countries-110m.json', import.meta.url), JSON.stringify(out));
console.log(`${countries.length} unidades; ${countries.filter(c => !c.code).length} sin código ISO`);
