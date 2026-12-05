import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { baseStyle, countriesGeoJSON, DEFAULT_ENGINE, globeZoom, linesGeoJSON, MERCATOR_MAX_LAT, mercatorSourceRow, readEngine, sameLook, writeEngine } from '../docs/js/globe-gl.js';
import { decodeCountries } from '../docs/js/geo.js';

const root = path.resolve(import.meta.dirname, '..');
const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const COLORS = { sphere: '#0b1a2e', land: '#1b2a3c', border: 'rgba(150,190,230,0.28)', grid: 'rgba(120,160,210,0.13)' };
const countries = async () => decodeCountries(JSON.parse(await readFile(path.join(root, 'docs/data/countries-110m.json'), 'utf8')));

test('motor del globo: el clásico por defecto; la elección se guarda validada y tolera almacenamiento bloqueado', () => {
  const s = memory();
  assert.equal(DEFAULT_ENGINE, 'classic');
  assert.equal(readEngine(s), 'classic');
  assert.equal(writeEngine('gl', s), 'gl');
  assert.equal(readEngine(s), 'gl');
  s.setItem('videoscope:globe-engine', 'https://evil.example');
  assert.equal(readEngine(s), 'classic');
  assert.equal(writeEngine('<b>', s), 'classic');
  const blocked = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); } };
  assert.equal(readEngine(blocked), 'classic');
  assert.equal(writeEngine('gl', blocked), 'gl');
});

test('motor del globo: los 177 países de Natural Earth como GeoJSON válido, con su clave de lugar y anillos cerrados', async () => {
  const list = await countries();
  const fc = countriesGeoJSON(list);
  assert.equal(fc.features.length, 177);
  const keys = fc.features.map(f => f.properties.key);
  assert.equal(new Set(keys).size, keys.length, 'claves únicas: son el id de feature-state');
  const co = fc.features.find(f => f.properties.key === 'geo:country:CO');
  assert.equal(co.properties.name, 'Colombia');
  for (const f of fc.features) {
    assert.equal(f.geometry.type, 'MultiPolygon');
    for (const poly of f.geometry.coordinates) for (const ring of poly) {
      assert.ok(ring.length >= 4, f.properties.key);
      assert.deepEqual(ring[0], ring.at(-1), `anillo cerrado en ${f.properties.key}`);
      for (const [lon, lat] of ring) assert.ok(Math.abs(lon) <= 180 && Math.abs(lat) <= 90);
    }
  }
  // The source data is not modified.
  assert.notEqual(list[0].polygons[0][0], fc.features[0].geometry.coordinates[0][0]);
  assert.equal(linesGeoJSON([[[0, 0], [1, 1]]]).geometry.type, 'MultiLineString');
});

test('motor del globo: el relieve equirectangular se reproyecta fila a fila a Web Mercator', () => {
  const H = 2048, src = 1024;
  // The equator lands on the middle row of both images.
  assert.ok(Math.abs(mercatorSourceRow(H / 2 - 0.5, H, src) - (src / 2 - 0.5)) < 0.01);
  // The first row is 85.05° N (a few source rows from the top), never outside the image.
  const top = mercatorSourceRow(0, H, src);
  assert.ok(top > 0 && top < ((90 - 84.9) / 180) * src, String(top));
  // Rows far outside the Mercator image tend to the poles and stay inside the source image.
  assert.equal(mercatorSourceRow(-1e6, H, src), 0);
  assert.equal(mercatorSourceRow(H + 1e6, H, src), src - 1);
  // North to south without going back, and symmetric around the equator.
  let prev = -1;
  for (let y = 0; y < H; y += 1) { const r = mercatorSourceRow(y, H, src); assert.ok(r >= prev); prev = r; }
  assert.ok(Math.abs(mercatorSourceRow(100, H, src) + mercatorSourceRow(H - 101, H, src) - (src - 1)) < 1e-6);
  // Mercator stretches the high latitudes: 60° N is much nearer the middle in the source than in the Mercator image.
  const y60 = H / 2 - (H / (2 * Math.PI)) * Math.log(Math.tan(Math.PI / 4 + (60 * Math.PI) / 360));
  assert.ok(Math.abs(mercatorSourceRow(y60 - 0.5, H, src) - (((90 - 60) / 180) * src - 0.5)) < 0.05);
  assert.ok(MERCATOR_MAX_LAT > 85 && MERCATOR_MAX_LAT < 85.1);
});

test('motor del globo: el zoom de MapLibre que muestra el globo del tamaño del clásico (cámara en perspectiva)', () => {
  // Silhouette radius seen from MapLibre's camera for a given zoom, the inverse of globeZoom.
  const silhouette = (zoom, h, lat, fov = 36.87) => {
    const d = (0.5 / Math.tan((fov * Math.PI) / 360)) * h;
    const r = (512 * 2 ** zoom) / (2 * Math.PI * Math.cos((lat * Math.PI) / 180));
    return (d * r) / Math.sqrt(d * d + 2 * d * r);
  };
  for (const [radius, h, lat] of [[395, 898, 8], [180, 600, 0], [900, 898, 61], [120, 300, -30]]) {
    assert.ok(Math.abs(silhouette(globeZoom(radius, h, lat), h, lat) - radius) < 1e-6, `${radius} ${h} ${lat}`);
  }
  // Without perspective the zoom would be smaller (the disc in perspective looks smaller than the sphere).
  assert.ok(globeZoom(395, 898, 8) > Math.log2((395 * 2 * Math.PI * Math.cos((8 * Math.PI) / 180)) / 512));
});

test('motor del globo: nuestro estilo sólo usa datos en memoria (sin teselas, fuentes, iconos ni servicios de terceros)', async () => {
  const style = baseStyle({ countries: await countries(), graticule: [[[0, -90], [0, 90]]], colors: COLORS, projection: 'mercator' });
  assert.equal(style.projection.type, 'mercator');
  assert.deepEqual(Object.keys(style.sources).sort(), ['countries', 'graticule']);
  for (const s of Object.values(style.sources)) { assert.equal(s.type, 'geojson'); assert.equal(typeof s.data, 'object'); }
  assert.equal(style.sources.countries.promoteId, 'key');
  assert.equal(style.glyphs, undefined);
  assert.equal(style.sprite, undefined);
  assert.doesNotMatch(JSON.stringify(style), /https?:|blob:|data:/);
  assert.deepEqual(style.layers.map(l => l.id), ['ocean', 'graticule', 'countries-fill', 'countries-night', 'borders', 'hover-line', 'selected-line']);
  assert.equal(baseStyle({ countries: [], graticule: [], colors: COLORS }).projection.type, 'globe');
});

test('motor del globo: sólo se actualiza el estado de un país cuando su aspecto cambia', () => {
  const a = { fill: '#1b2a3c', alpha: 1, dim: 1, night: false };
  assert.equal(sameLook(a, { ...a }), true);
  assert.equal(sameLook(a, { ...a, night: true }), false);
  assert.equal(sameLook(a, { ...a, fill: '#f4a261' }), false);
  assert.equal(sameLook(undefined, a), false);
});
