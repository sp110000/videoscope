import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { tiltFor, arcsGeoJSON, baseStyle, bubbleRadius, countriesGeoJSON, DEFAULT_ENGINE, DEM_CREDIT, DEM_HOST, demBefore, demLayers, demSource, divisionsGeoJSON, RELIEF_COLORS, reliefOpacity, globeZoom, linesGeoJSON, MERCATOR_MAX_LAT, mercatorSourceRow, placeLabels, placesGeoJSON, pointsGeoJSON, providerStyle, readEngine, sameLook, skyStyle, streetsPaint, TERRAIN_EXAGGERATION, TERRAIN_SOURCE, terrainSource, terrainSpec, TILT, MAX_PITCH, unwrap, writeEngine } from '../docs/js/globe-gl.js';
import { decodeCountries, decodeDivisions, labelFits, pointInCountry, withoutOverlap } from '../docs/js/geo.js';

const root = path.resolve(import.meta.dirname, '..');
const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const COLORS = { sphere: '#0b1a2e', land: '#1b2a3c', border: 'rgba(150,190,230,0.28)', grid: 'rgba(120,160,210,0.13)', arcDossier: '#e9c46a', arcChannel: '#e76f51', point: '#ffb703', text: '#e8f1ff', division: 'rgba(232,241,255,0.55)' };
const countries = async () => decodeCountries(JSON.parse(await readFile(path.join(root, 'docs/data/countries-110m.json'), 'utf8')));

test('motor del globo: «Automático» por defecto; la elección se guarda validada y tolera almacenamiento bloqueado', () => {
  const s = memory();
  assert.equal(DEFAULT_ENGINE, 'auto');
  assert.equal(readEngine(s), 'auto');
  for (const v of ['gl', 'classic', 'auto']) { assert.equal(writeEngine(v, s), v); assert.equal(readEngine(s), v); }
  // Whoever chose the classic engine in 0.32.0 keeps it.
  s.setItem('videoscope:globe-engine', 'classic');
  assert.equal(readEngine(s), 'classic');
  s.setItem('videoscope:globe-engine', 'https://evil.example');
  assert.equal(readEngine(s), 'auto');
  assert.equal(writeEngine('<b>', s), 'auto');
  const blocked = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); } };
  assert.equal(readEngine(blocked), 'auto');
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
  assert.deepEqual(Object.keys(style.sources).sort(), ['arcs', 'cities', 'countries', 'divisions', 'graticule', 'pins', 'places', 'points']);
  for (const s of Object.values(style.sources)) { assert.equal(s.type, 'geojson'); assert.equal(typeof s.data, 'object'); }
  assert.equal(style.sources.countries.promoteId, 'key');
  assert.equal(style.glyphs, undefined);
  assert.equal(style.sprite, undefined);
  assert.doesNotMatch(JSON.stringify(style), /https?:|blob:|data:/);
  // Same order as the classic canvas: countries, then connections, points and place bubbles on top.
  assert.deepEqual(style.layers.map(l => l.id), ['ocean', 'graticule', 'countries-fill', 'countries-night', 'borders', 'divisions-line', 'hover-line', 'selected-line', 'arcs-dossier', 'arcs-channel', 'cities', 'points', 'places', 'pins']);
  // Dashes of the channel connections in pixels, as on the canvas (MapLibre counts them in line widths).
  const dashed = style.layers.find(l => l.id === 'arcs-channel').paint;
  assert.deepEqual(dashed['line-dasharray'].map(d => d * dashed['line-width']), [5, 4]);
  assert.equal(style.layers.find(l => l.id === 'arcs-dossier').paint['line-dasharray'], undefined);
  const divisions = style.layers.find(l => l.id === 'divisions-line').paint;
  assert.deepEqual(divisions['line-dasharray'].map(d => Math.round(d * divisions['line-width'] * 1000) / 1000), [3, 2]);
  assert.equal(style.layers.some(l => l.type === 'symbol'), false, 'sin textos de MapLibre: no hacen falta glifos');
  assert.equal(baseStyle({ countries: [], graticule: [], colors: COLORS }).projection.type, 'globe');
});

test('motor del globo: sólo se actualiza el estado de un país cuando su aspecto cambia', () => {
  const a = { fill: '#1b2a3c', alpha: 1, dim: 1, night: false };
  assert.equal(sameLook(a, { ...a }), true);
  assert.equal(sameLook(a, { ...a, night: true }), false);
  assert.equal(sameLook(a, { ...a, fill: '#f4a261' }), false);
  assert.equal(sameLook(undefined, a), false);
});

test('motor del globo: conexiones como círculos máximos continuos, también a través del antimeridiano', () => {
  assert.deepEqual(unwrap([[170, 0], [179, 1], [-179, 2], [-170, 3]]), [[170, 0], [179, 1], [181, 2], [190, 3]]);
  assert.deepEqual(unwrap([[-170, 0], [175, 1]]), [[-170, 0], [-185, 1]]);
  const places = { 'geo:country:JP': { label: [138, 36] }, 'geo:country:US': { label: [-98, 39] }, 'geo:country:CO': { label: [-73, 4] } };
  const fc = arcsGeoJSON([{ from: 'geo:country:JP', to: 'geo:country:US', kind: 'expediente' }, { from: 'geo:country:CO', to: 'geo:country:XX', kind: 'canal' },
    { from: 'geo:country:CO', to: 'geo:country:US', kind: 'canal' }], k => places[k]);
  assert.equal(fc.features.length, 2, 'una conexión con un lugar desconocido no se dibuja');
  const [pacific, americas] = fc.features;
  assert.equal(pacific.properties.kind, 'expediente');
  assert.equal(americas.properties.kind, 'canal');
  const line = pacific.geometry.coordinates;
  assert.equal(line.length, 49);
  assert.deepEqual(line[0], [138, 36]);
  // Japan → United States crosses the Pacific: no jump of 360° between consecutive points, and it ends at 262° (= 98° W).
  for (let i = 1; i < line.length; i += 1) assert.ok(Math.abs(line[i][0] - line[i - 1][0]) < 10);
  assert.ok(Math.abs(line.at(-1)[0] - 262) < 1e-6 && Math.abs(line.at(-1)[1] - 39) < 1e-6);
});

test('motor del globo: puntos de ubicación declarada sólo con coordenadas válidas', () => {
  const fc = pointsGeoJSON([
    { relation: 'ubicacion-declarada', value: { longitude: -74.1, latitude: 4.6 } },
    { relation: 'ubicacion-declarada', value: { longitude: Number.NaN, latitude: 4 } },
    { relation: 'ubicacion-declarada', value: null },
    { relation: 'mencion', value: { longitude: 2, latitude: 48 } }
  ]);
  assert.deepEqual(fc.features.map(f => f.geometry.coordinates), [[-74.1, 4.6]]);
});

test('motor del globo: burbujas y etiquetas de lugares como en el globo clásico', () => {
  const countries = { 'geo:country:CO': { name: 'Colombia', label: [-73, 4] }, 'geo:country:PE': { name: 'Perú', label: [-75, -10] }, 'geo:country:CL': { name: 'Chile', label: [-71, -35] } };
  const countryOf = k => countries[k];
  const places = new Map([['geo:country:CO', { relations: [1, 2, 3, 4], dossier: 2 }], ['geo:country:PE', { relations: [1], dossier: 0 }], ['geo:area:XXX', { relations: [1], dossier: 0 }]]);
  assert.equal(bubbleRadius(1), 6);
  assert.equal(bubbleRadius(4), 8);
  assert.equal(bubbleRadius(100), 14);
  const fc = placesGeoJSON(places, countryOf);
  assert.deepEqual(fc.features.map(f => f.properties), [{ key: 'geo:country:CO', n: 4, r: 8, dossier: true }, { key: 'geo:country:PE', n: 1, r: 6, dossier: false }]);
  assert.deepEqual(fc.features[0].geometry.coordinates, [-73, 4]);
  // Home view: only the selected place has a label, with its name.
  assert.deepEqual(placeLabels({ places, selected: 'geo:country:PE', zoomFactor: 1, countryOf }), [{ key: 'geo:country:PE', text: 'Perú · 1', at: [-75, -10], offset: 9 }]);
  // From 1.4× the home view, every bubble has its number.
  assert.deepEqual(placeLabels({ places, selected: '', zoomFactor: 1.4, countryOf }).map(l => l.text), ['4', '1']);
  assert.deepEqual(placeLabels({ places, selected: '', zoomFactor: 1.39, countryOf }), []);
  // A selected country without relations shows its name next to its label point.
  assert.deepEqual(placeLabels({ places, selected: 'geo:country:CL', zoomFactor: 1, countryOf }), [{ key: 'geo:country:CL', text: 'Chile', at: [-71, -35], offset: 6 }]);
});

const divisionsOf = async file => decodeDivisions(JSON.parse(await readFile(path.join(root, `docs/data/regions/${file}.json`), 'utf8')));

test('divisiones: Natural Earth 1:10m para los 177 países, con procedencia, y un archivo pequeño por país', async () => {
  const index = JSON.parse(await readFile(path.join(root, 'docs/data/regions/index.json'), 'utf8'));
  assert.equal(index.format, 'videoscope-regions-index');
  assert.match(index.source.name, /Natural Earth 1:10m .*Admin 1/);
  assert.match(index.source.sha256, /^[0-9a-f]{64}$/);
  assert.match(index.source.license, /Dominio público/);
  const all = await countries();
  assert.deepEqual(Object.keys(index.countries).sort(), all.map(c => c.code || c.a3).sort());
  const { stat } = await import('node:fs/promises');
  for (const file of Object.keys(index.countries)) assert.ok((await stat(path.join(root, `docs/data/regions/${file}.json`))).size < 400_000, file);
});

test('divisiones: se decodifican con su nombre y contienen sus ciudades (Medellín en Antioquia, Múnich en Baviera)', async () => {
  const co = await divisionsOf('CO');
  assert.ok(co.length >= 33);
  const at = (list, point) => list.filter(d => pointInCountry(point, d)).map(d => d.name);
  assert.deepEqual(at(co, [-75.57, 6.25]), ['Antioquia']);
  assert.deepEqual(at(co, [-76.53, 3.42]), ['Valle del Cauca']);
  assert.deepEqual(at(await divisionsOf('DE'), [11.58, 48.14]), ['Bayern']);
  assert.deepEqual(at(await divisionsOf('US'), [-118.24, 34.05]), ['California']);
  const antioquia = co.find(d => d.name === 'Antioquia');
  assert.equal(antioquia.code, 'CO-ANT');
  assert.ok(pointInCountry(antioquia.label, antioquia));
  assert.throws(() => decodeDivisions({ format: 'otro' }), /formato/);
  // Damaged entries are left out, and a bad label point falls back to the middle of the shape.
  const square = [0, 0, 1000, 0, 0, 1000, -1000, 0];
  const odd = decodeDivisions({ format: 'videoscope-regions', scale: 1000, regions: [
    { name: 'Buena', label: [null, null], polygons: [[square]] },
    { name: 'Texto', label: [0.5, 0.5], polygons: [[[0, 0, 'x', 0, 0, 1000]]] },
    { name: 'Corta', label: [0, 0], polygons: [[[0, 0, 1000]]] },
    { name: 'Vacía', polygons: [] }
  ] });
  assert.deepEqual(odd.map(d => [d.name, d.label]), [['Buena', [0.5, 0.5]]]);
  // As GeoJSON for MapLibre: closed rings.
  const fc = divisionsGeoJSON([antioquia]);
  const ring = fc.features[0].geometry.coordinates[0][0];
  assert.deepEqual(ring[0], ring.at(-1));
  assert.equal(fc.features[0].properties.name, 'Antioquia');
  assert.deepEqual(divisionsGeoJSON(null).features, []);
});

test('divisiones: un nombre sólo se escribe si cabe en su forma', () => {
  assert.equal(labelFits(100, 'Antioquia'), true);
  assert.equal(labelFits(60, 'Antioquia'), false);
  assert.equal(labelFits(200, 'Mecklenburg-Vorpommern'), true);
  // Names that would overlap one already written are left out (the first ones win).
  const kept = withoutOverlap([{ x: 100, y: 100, text: 'Casanare' }, { x: 110, y: 104, text: 'Boyacá' }, { x: 100, y: 130, text: 'Meta' }]);
  assert.deepEqual(kept.map(l => l.text), ['Casanare', 'Meta']);
});

test('calles sobre el globo: del estilo del proveedor sólo entra lo servido por su propio host, con prefijo «osm:»', () => {
  const host = 'https://tiles.example.test';
  const style = {
    version: 8,
    glyphs: `${host}/fonts/{fontstack}/{range}.pbf`,
    sprite: [{ id: 'base', url: `${host}/sprites/base` }, { id: 'ajeno', url: 'https://otro.example.test/sprite' }],
    sources: {
      calles: { type: 'vector', url: `${host}/planet` },
      sombra: { type: 'raster', tiles: [`${host}/ne2/{z}/{x}/{y}.png`] },
      mezcla: { type: 'raster', tiles: [`${host}/a/{z}/{x}/{y}.png`, 'https://otro.example.test/b/{z}/{x}/{y}.png'] },
      imitador: { type: 'vector', url: 'https://tiles.example.test.otro.example.test/planet' },
      datos: { type: 'geojson', data: `${host}/x.geojson` },
      vacia: { type: 'vector' }
    },
    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': '#f8f4f0' } },
      { id: 'vias', type: 'line', source: 'calles', 'source-layer': 'transportation' },
      { id: 'relieve', type: 'raster', source: 'sombra' },
      { id: 'mal', type: 'raster', source: 'mezcla' },
      { id: 'falso', type: 'line', source: 'imitador', 'source-layer': 'x' },
      { id: 'geo', type: 'fill', source: 'datos' },
      { type: 'line', source: 'calles' }
    ]
  };
  const out = providerStyle(style, host);
  assert.deepEqual(Object.keys(out.sources), ['osm:calles', 'osm:sombra']);
  assert.deepEqual(out.layers.map(l => [l.id, l.source]), [['osm:fondo', undefined], ['osm:vias', 'osm:calles'], ['osm:relieve', 'osm:sombra']]);
  assert.equal(out.layers[1]['source-layer'], 'transportation');
  assert.equal(out.glyphs, style.glyphs);
  assert.deepEqual(out.sprite, [style.sprite[0]]);
  assert.equal(providerStyle({ ...style, sprite: 'https://otro.example.test/sprite', glyphs: 'https://otro.example.test/{fontstack}/{range}.pbf' }, host).sprite, null);
  assert.equal(providerStyle({ ...style, glyphs: 'https://otro.example.test/{fontstack}/{range}.pbf' }, host).glyphs, null);
  assert.equal(style.layers[1].id, 'vias', 'el estilo recibido no se modifica');
  for (const bad of [null, {}, { version: 7, sources: {}, layers: [] }, { version: 8, sources: {}, layers: 'x' }]) assert.throws(() => providerStyle(bad, host), /formato esperado/);
  assert.throws(() => providerStyle({ version: 8, sources: { x: { type: 'vector', url: 'https://otro.example.test/x' } }, layers: [{ id: 'a', type: 'line', source: 'x' }] }, host), /capas/);
});

test('calles sobre el globo: los países se aclaran y las fronteras 1:110m se desvanecen al acercar; sin la capa, nada cambia', () => {
  const off = streetsPaint(false), on = streetsPaint(true);
  assert.deepEqual(Object.keys(on), ['countries-fill', 'borders', 'selected-line', 'divisions-line']);
  assert.equal(off['selected-line']['line-opacity'], 1);
  assert.equal(off['divisions-line']['line-opacity'], 1);
  const stops = e => e.slice(3).filter((_, i) => i % 2 === 0);
  for (const [layer, prop] of [['countries-fill', 'fill-opacity'], ['borders', 'line-opacity'], ['selected-line', 'line-opacity'], ['divisions-line', 'line-opacity']]) {
    const e = on[layer][prop];
    assert.deepEqual(e.slice(0, 3), ['interpolate', ['linear'], ['zoom']], `${layer}: el zoom manda`);
    const z = stops(e);
    assert.deepEqual(z, [...z].sort((a, b) => a - b), `${layer}: paradas en orden`);
  }
  assert.deepEqual(stops(on['countries-fill']['fill-opacity']), [3, 6, 9]);
  assert.equal(on.borders['line-opacity'].at(-1), 0, 'las fronteras 1:110m desaparecen a nivel de calle');
  assert.equal(on['selected-line']['line-opacity'].at(-1), 0.45, 'el país elegido sigue marcado');
  assert.deepEqual(baseStyle({ countries: [], graticule: [], colors: COLORS }).layers.find(l => l.id === 'countries-fill').paint['fill-opacity'], off['countries-fill']['fill-opacity']);
});

test('relieve detallado: alturas de Mapterhorn (Terrarium, 512 px, hasta el zoom 12) pedidas sólo a su host', () => {
  assert.equal(DEM_HOST, 'https://tiles.mapterhorn.com');
  const src = demSource();
  assert.deepEqual({ type: src.type, encoding: src.encoding, tileSize: src.tileSize, maxzoom: src.maxzoom }, { type: 'raster-dem', encoding: 'terrarium', tileSize: 512, maxzoom: 12 });
  assert.deepEqual(src.tiles, ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp']);
  assert.equal(src.url, undefined, 'sin TileJSON: nada más que las teselas');
  assert.deepEqual(DEM_CREDIT, ['Relieve detallado: Mapterhorn (fuentes de las alturas)', 'https://mapterhorn.com/attribution']);
});

test('relieve detallado: color por altura (el mar, a 0 m, transparente) y sombreado; sobre las calles, sólo el sombreado', () => {
  const [color, shade] = demLayers();
  assert.deepEqual([color.id, color.type, color.source, shade.id, shade.type, shade.source], ['dem-color', 'color-relief', 'dem', 'dem-shade', 'hillshade', 'dem']);
  const ramp = color.paint['color-relief-color'];
  assert.deepEqual(ramp.slice(0, 3), ['interpolate', ['linear'], ['elevation']]);
  const stops = ramp.slice(3).filter((_, i) => i % 2 === 0);
  assert.deepEqual(stops, [...stops].sort((a, b) => a - b), 'alturas en orden');
  assert.deepEqual(stops, RELIEF_COLORS.map(([h]) => h));
  // Mapterhorn puts the sea at 0 m: our ocean must show, also where the GPU reads the heights (and the stops of the
  // ramp) as 16-bit floats, as many phones and tablets do: there 0 m reads as -0.5 m.
  const half = v => { if (!v) return 0; const step = 2 ** (Math.floor(Math.log2(v)) - 10); return Math.round(v / step) * step; };
  const read = m => { const v = Math.round((m + 32768) * 256); return [v >> 16, (v >> 8) & 255, v & 255].reduce((sum, b, i) => sum + half(b / 255) * 255 * [256, 1, 1 / 256][i], -32768); };
  assert.equal(read(0), -0.5);
  for (const [height, stop] of [[h => h, h => h], [read, h => h], [read, read]]) {
    const sea = height(0), at = RELIEF_COLORS.map(([h]) => stop(h)), i = at.findLastIndex(h => h <= sea);
    assert.ok(at.every((h, k) => !k || h > at[k - 1]), 'la escala sigue ordenada');
    for (const k of [i, i + 1]) assert.equal(RELIEF_COLORS[k][1], 'rgba(0,0,0,0)', 'el mar es transparente');
  }
  for (const h of [-2.5, 1]) assert.match(RELIEF_COLORS.find(([x]) => x === h)[1], /^#[0-9a-f]{6}$/, 'la tierra junto al mar es opaca');
  assert.equal(RELIEF_COLORS.at(-1)[1], '#f4f4f2', 'nieve en lo más alto');
  const streets = demLayers({ streets: true });
  assert.deepEqual(streets.map(l => l.type), ['hillshade'], 'el mapa de calles ya tiene sus colores');
  assert.ok(streets[0].paint['hillshade-exaggeration'] < shade.paint['hillshade-exaggeration'], 'sombra más suave bajo las calles');
});

test('relieve detallado: sobre el mapa de calles va encima del suelo y el agua y debajo de carreteras, edificios y nombres', () => {
  // Synthetic layer lists with the order and schemas of OpenFreeMap (OpenMapTiles) and VersaTiles (Shortbread).
  const omt = [['background', 'background'], ['natural_earth', 'raster'], ['park', 'fill', 'park'], ['park_outline', 'line', 'park'], ['landcover_wood', 'fill', 'landcover'],
    ['waterway_river', 'line', 'waterway'], ['water', 'fill', 'water'], ['aeroway_fill', 'fill', 'aeroway'], ['road_minor', 'line', 'transportation'], ['place_city', 'symbol', 'place']];
  const shortbread = [['background', 'background'], ['landcover-land-forest', 'fill', 'landcover'], ['water-river', 'line', 'water_lines'], ['water-area', 'fill', 'water_polygons'],
    ['airport-area', 'fill', 'street_polygons'], ['building', 'fill', 'buildings'], ['street-minor', 'line', 'streets']];
  const list = rows => [{ id: 'ocean', type: 'background' }, ...rows.map(([id, type, layer]) => ({ id: `osm:${id}`, type, ...(layer ? { 'source-layer': layer } : {}) })), { id: 'graticule', type: 'line' }];
  assert.equal(demBefore(list(omt)), 'osm:aeroway_fill');
  assert.equal(demBefore(list(shortbread)), 'osm:airport-area');
  assert.equal(demBefore(list([['fondo', 'background'], ['nombres', 'symbol', 'place']])), 'osm:nombres');
  assert.equal(demBefore(list([])), 'graticule');
  assert.equal(demBefore(undefined), 'graticule');
});

test('relieve detallado: la imagen de Natural Earth le cede el sitio al acercar; sin él, no cambia', () => {
  assert.equal(reliefOpacity(false), 1);
  const e = reliefOpacity(true);
  assert.deepEqual(e.slice(0, 3), ['interpolate', ['linear'], ['zoom']]);
  assert.equal(e[4], 1);
  assert.equal(e.at(-1), 0);
});

test('terreno en 3D: una segunda fuente con las mismas teselas de Mapterhorn, sólo para la malla del terreno', () => {
  const src = terrainSource();
  assert.deepEqual(src, demSource(), 'las mismas URL: el navegador reutiliza lo ya descargado');
  assert.notEqual(src, demSource(), 'un objeto propio por fuente');
  assert.equal(TERRAIN_SOURCE, 'dem-terrain');
  assert.notEqual(TERRAIN_SOURCE, demLayers()[0].source, 'MapLibre pide fuentes distintas para el sombreado y el terreno');
  assert.deepEqual(terrainSpec(), { source: 'dem-terrain', exaggeration: TERRAIN_EXAGGERATION });
  assert.ok(TERRAIN_EXAGGERATION >= 1 && TERRAIN_EXAGGERATION <= 2, 'algo exagerado, pero sin deformar las montañas');
  assert.ok(TILT > 0 && TILT <= MAX_PITCH && MAX_PITCH <= 85, 'MapLibre no inclina más de 85°');
});

test('terreno en 3D: el cielo cambia sólo con el terreno y vuelve exactamente al de antes', () => {
  const flat = skyStyle(false), terrain = skyStyle(true);
  assert.deepEqual(Object.keys(terrain).sort(), Object.keys(flat).sort(), 'al apagarlo se reponen todas las propiedades');
  // Without the terrain: MapLibre's default colours and our atmosphere, the same as before 0.36.0.
  assert.deepEqual(flat, { 'sky-color': '#88C6FC', 'horizon-color': '#ffffff', 'fog-color': '#ffffff', 'fog-ground-blend': 0.5, 'horizon-fog-blend': 0.8, 'sky-horizon-blend': 0.8,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0] });
  assert.deepEqual(baseStyle({ countries: [], graticule: [], colors: COLORS }).sky, flat);
  assert.deepEqual(terrain['atmosphere-blend'], ['interpolate', ['linear'], ['zoom'], 0, 0.25, 5, 0.25, 7, 0], 'más tenue: inclinada, quemaba el globo en blanco');
  assert.ok(tiltFor(1.5) <= 25 && tiltFor(5) === TILT && tiltFor(1.5, false) === TILT, 'con el globo entero, inclinación suave');
  for (const k of ['sky-color', 'horizon-color', 'fog-color']) assert.match(terrain[k], /^#[0-9a-f]{6}$/);
  assert.notEqual(terrain['fog-color'], flat['fog-color'], 'la bruma lejana no es blanca');
});

test('casquetes polares: dos bandas hasta el borde Mercator y colores constantes por capa', async () => {
  const { polarCapsGeoJSON, polarCapsLayers, averageColor, POLAR_EDGE } = await import('../docs/js/globe-gl.js');
  const fc = polarCapsGeoJSON('rgb(1, 2, 3)', 'rgb(4, 5, 6)');
  assert.equal(fc.features.length, 2);
  const lats = fc.features.flatMap(f => f.geometry.coordinates[0].map(p => p[1]));
  assert.equal(Math.max(...lats), POLAR_EDGE); assert.equal(Math.min(...lats), -POLAR_EDGE);
  const plain = polarCapsLayers({ north: 'red', south: 'blue' });
  assert.deepEqual(plain.map(l => l.paint['fill-color']), ['red', 'blue']);
  const detailed = polarCapsLayers({ north: 'red', south: 'blue' }, true);
  assert.equal(detailed[0].paint['fill-color'][0], 'interpolate');
  assert.equal(typeof detailed[1].paint['fill-color'], 'string');
  assert.equal(averageColor(new Uint8ClampedArray([10, 20, 30, 255, 30, 40, 50, 255, 0, 0, 0, 0])), 'rgb(20, 30, 40)');
  assert.equal(averageColor(new Uint8ClampedArray([0, 0, 0, 0])), '');
});
