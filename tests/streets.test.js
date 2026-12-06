import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cameraFor, DEFAULT_PREFS, readPrefs, STREET_PROVIDERS, streetHosts, styleUrl, writePrefs } from '../docs/js/streets.js';
import { viewForHash } from '../docs/js/views.js';
import { DEM_HOST } from '../docs/js/globe-gl.js';

const root = path.resolve(import.meta.dirname, '..');
const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), dump: () => Object.fromEntries(m) }; };

test('calles: URL de estilo por proveedor y estilo, con valores por defecto ante datos desconocidos', () => {
  assert.equal(styleUrl('openfreemap', 'claro'), 'https://tiles.openfreemap.org/styles/liberty');
  assert.equal(styleUrl('openfreemap', 'oscuro'), 'https://tiles.openfreemap.org/styles/dark');
  assert.equal(styleUrl('versatiles', 'oscuro'), 'https://tiles.versatiles.org/assets/styles/colorful-dark/style.json');
  assert.equal(styleUrl('otro', 'raro'), 'https://tiles.openfreemap.org/styles/liberty');
  // Every style URL stays on its provider's host.
  for (const p of Object.values(STREET_PROVIDERS)) for (const url of Object.values(p.styles)) assert.equal(new URL(url).origin, p.host);
});

test('calles: preferencias guardadas, validadas y tolerantes a almacenamiento bloqueado', () => {
  const s = memory();
  assert.deepEqual(readPrefs(s), DEFAULT_PREFS);
  assert.deepEqual(writePrefs({ provider: 'versatiles', style: 'oscuro', auto: true }, s), { provider: 'versatiles', style: 'oscuro', auto: true });
  assert.deepEqual(readPrefs(s), { provider: 'versatiles', style: 'oscuro', auto: true });
  // A tampered value falls back to the defaults; «auto» only with true.
  s.setItem('videoscope:streets', JSON.stringify({ provider: 'https://evil.example', style: '<b>', auto: 'yes' }));
  assert.deepEqual(readPrefs(s), DEFAULT_PREFS);
  s.setItem('videoscope:streets', '{no es json');
  assert.deepEqual(readPrefs(s), DEFAULT_PREFS);
  const blocked = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); } };
  assert.deepEqual(readPrefs(blocked), DEFAULT_PREFS);
  assert.deepEqual(writePrefs({ provider: 'versatiles', style: 'claro', auto: false }, blocked), { provider: 'versatiles', style: 'claro', auto: false });
});

test('calles: encuadre del país; los que cruzan el antimeridiano se centran en su punto de etiqueta', () => {
  assert.deepEqual(cameraFor({ bbox: [-79, -4.2, -66.9, 12.4], label: [-73, 4] }), { bounds: [[-79, -4.2], [-66.9, 12.4]] });
  assert.deepEqual(cameraFor({ bbox: [-180, 41, 180, 81], label: [90, 61] }), { center: [90, 61], zoom: 2.5 });
  assert.deepEqual(cameraFor({ bbox: [177, -21, -178, -12], label: [178, -17.8] }), { center: [178, -17.8], zoom: 2.5 });
  assert.equal(cameraFor(undefined), null);
  assert.equal(cameraFor({ bbox: [Number.NaN, 0, 1, 1] }), null);
});

test('calles y relieve detallado: la política de seguridad permite exactamente sus proveedores', async () => {
  const html = await readFile(path.join(root, 'docs/index.html'), 'utf8');
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const connect = csp.match(/connect-src ([^;]+)/)[1].split(/\s+/);
  for (const host of streetHosts()) assert.ok(connect.includes(host), host);
  // The detailed relief (Mapterhorn heights), and nothing broader.
  assert.ok(connect.includes(DEM_HOST), DEM_HOST);
  assert.ok(!connect.some(h => h.includes('*')), 'sin comodines');
  // No wildcard or blob: needed: MapLibre's worker is a module from this same site.
  assert.doesNotMatch(csp, /blob:/);
  assert.doesNotMatch(csp, /worker-src/);
});

test('calles: #streets es la vista del mapa 2D con el fondo de calles; las demás rutas no cambian', () => {
  assert.deepEqual(viewForHash('#streets', { getElementById: () => null }), { view: 'map', target: null, variant: 'streets' });
  assert.deepEqual(viewForHash('#map', { getElementById: () => null }), { view: 'map', target: null });
  assert.deepEqual(viewForHash('#globe', { getElementById: () => null }), { view: 'globe', target: null });
});

test('calles: MapLibre copiado sin cambios (huellas SHA-256 del README) y cacheado sólo al usarlo', async () => {
  const readme = await readFile(path.join(root, 'docs/vendor/maplibre/README.md'), 'utf8');
  const rows = [...readme.matchAll(/^\| ([\w.-]+) \| [^|]+ \| `([0-9a-f]{64})` \|$/gm)];
  assert.equal(rows.length, 4);
  for (const [, file, hash] of rows) {
    const bytes = await readFile(path.join(root, 'docs/vendor/maplibre', file));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, file);
  }
  const worker = await readFile(path.join(root, 'docs/sw.js'), 'utf8');
  const core = worker.match(/const CORE = \[([\s\S]*?)\];/)[1];
  const onDemand = worker.match(/const ON_DEMAND = \[([\s\S]*?)\];/)[1];
  assert.doesNotMatch(core, /vendor\/maplibre/, 'no se descarga al instalar');
  for (const [, asset] of onDemand.matchAll(/'\.\/([^']+)'/g)) assert.ok((await readFile(path.join(root, 'docs', asset))).length > 0, asset);
  assert.match(worker, /\[\.\.\.CORE, \.\.\.ON_DEMAND\]/);
});
