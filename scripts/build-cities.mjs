// Development-only: builds docs/data/cities.json from Natural Earth 1:10m Populated Places (public domain).
// Usage: node scripts/build-cities.mjs <ne_10m_populated_places.geojson> <sha256> <version>
// Keeps, per place: Natural Earth id, Spanish name (NAME_ES, else NAME), longitude and latitude (1/1000°), the zoom
// from which Natural Earth suggests showing it (MIN_ZOOM), ISO 3166-1 alpha-2 of its country, capital kind
// (2 national, 1 first-order division, 0 other) and the maximum population estimate (POP_MAX, as published).
import { readFileSync, writeFileSync } from 'node:fs';

const [input, sha256, version] = process.argv.slice(2);
if (!input || !/^[0-9a-f]{64}$/.test(sha256 || '') || !version) {
  console.error('Usage: node scripts/build-cities.mjs <geojson> <sha256> <version>');
  process.exit(2);
}
const data = JSON.parse(readFileSync(input, 'utf8'));
const r3 = x => Math.round(x * 1000) / 1000;
const rows = [];
for (const f of data.features) {
  const p = f.properties || {}, [lon, lat] = f.geometry?.coordinates || [];
  const name = String(p.NAME_ES || p.NAME || '').trim();
  if (!name || !Number.isFinite(lon) || !Number.isFinite(lat) || !Number.isFinite(p.NE_ID)) continue;
  const a2 = /^[A-Z]{2}$/.test(p.ISO_A2 || '') ? p.ISO_A2 : '';
  const cap = p.ADM0CAP ? 2 : /Admin-1 capital/.test(p.FEATURECLA || '') ? 1 : 0;
  rows.push([p.NE_ID, name, r3(lon), r3(lat), Math.round((p.MIN_ZOOM ?? 10) * 10) / 10, a2, cap, Math.max(0, Math.round(p.POP_MAX || 0))]);
}
rows.sort((a, b) => a[4] - b[4] || b[7] - a[7]);
const out = {
  source: 'Natural Earth 1:10m Populated Places (ne_10m_populated_places), dominio público', url: 'https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/',
  version, sha256, fields: ['id', 'name', 'lon', 'lat', 'minZoom', 'iso2', 'capital', 'popMax'], rows
};
writeFileSync(new URL('../docs/data/cities.json', import.meta.url), JSON.stringify(out));
console.log(`${rows.length} places`);
