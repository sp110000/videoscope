import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decodeCities, citiesShown, citiesOf, iso2OfKey, popLabel } from '../docs/js/cities.js';
import { validPin } from '../docs/js/geo-model.js';
import { pinsOf, pinsGeoJSON, citiesGeoJSON } from '../docs/js/globe-gl.js';

const json = JSON.parse(await readFile(new URL('../docs/data/cities.json', import.meta.url), 'utf8'));

test('ciudades de Natural Earth: datos del sitio válidos, con fuente y huella', () => {
  const cities = decodeCities(json);
  assert.equal(cities.length, json.rows.length);
  assert.match(json.source, /Natural Earth/); assert.match(json.sha256, /^[0-9a-f]{64}$/);
  const bogota = cities.find(c => c.name === 'Bogotá');
  assert.equal(bogota.iso2, 'CO'); assert.equal(bogota.capital, 2);
});
test('filas dañadas se descartan', () => {
  assert.deepEqual(decodeCities({ rows: [[1, '', 0, 0], ['x', 'A', 0, 0], [2, 'A', 200, 0], [3, 'Ok', 1, 2, 3, 'zz', 9, -1]] }).map(c => [c.id, c.iso2, c.capital, c.pop]), [[3, '', 0, 0]]);
  assert.deepEqual(decodeCities(null), []);
});
test('al acercar aparecen más ciudades; las del país elegido, antes', () => {
  const cities = decodeCities(json);
  const far = citiesShown(cities, 1, { limit: 1e9 }).length, near = citiesShown(cities, 5, { limit: 1e9 }).length;
  assert.ok(far > 0 && near > far);
  assert.ok(citiesShown(cities, 1, { limit: 1e9, iso2: 'CO' }).some(c => c.name === 'Medellín'));
  assert.ok(!citiesShown(cities, 1, { limit: 1e9 }).some(c => c.name === 'Medellín'));
  assert.equal(citiesShown(cities, 8, { limit: 5 }).length, 5);
  assert.equal(citiesOf(cities, 'CO')[0].name, 'Bogotá');
});
test('claves, población y GeoJSON', () => {
  assert.equal(iso2OfKey('geo:country:CO'), 'CO'); assert.equal(iso2OfKey('geo:area:CYN'), '');
  assert.equal(popLabel(0), ''); assert.match(popLabel(7772000), /7,8 millones/);
  assert.equal(citiesGeoJSON(decodeCities(json).slice(0, 3)).features.length, 3);
});
test('un pin sólo se muestra con ciudad, coordenadas, justificación y fuente; varios objetos comparten punto', () => {
  const pin = { city: 1, name: 'Medellín', lon: -75.5, lat: 6.2, note: 'Rodado allí según el guion', source: 'https://example.org/x', at: '2026-12-06T00:00:00Z' };
  assert.ok(validPin(pin));
  assert.equal(validPin({ ...pin, source: '' }), null);
  assert.equal(validPin({ ...pin, note: 'x' }), null);
  assert.equal(validPin({ ...pin, lat: 99 }), null);
  const rels = [{ place: 'geo:country:CO', pin: validPin(pin) }, { place: 'geo:country:CO', pin: validPin(pin) }, { place: 'geo:country:CO' }];
  assert.equal(pinsOf(rels).length, 1); assert.equal(pinsOf(rels)[0].relations.length, 2);
  assert.equal(pinsGeoJSON(rels).features[0].properties.n, 2);
});

test('búsqueda de ciudades sin conexión: acentos, prefijos, población y «ciudad, país»', async () => {
  const { searchCities } = await import('../docs/js/cities.js');
  const cities = decodeCities(json);
  assert.equal(searchCities('medellin', cities)[0].city.name, 'Medellín');
  assert.equal(searchCities('medellin', cities)[0].score, 0);
  assert.equal(searchCities('bogo', cities)[0].city.name, 'Bogotá');
  const names = { CO: ['Colombia'], ES: ['España'] };
  const cart = searchCities('Cartagena, España', cities, { countryNames: i => names[i] || [] });
  assert.ok(cart.length && cart.every(h => h.city.iso2 === 'ES'));
  assert.ok(searchCities('Cartagena, Colombia', cities, { countryNames: i => names[i] || [] }).every(h => h.city.iso2 === 'CO'));
  assert.deepEqual(searchCities('', cities), []);
  assert.deepEqual(searchCities('zzzzqqq', cities), []);
  assert.equal(searchCities('san', cities, { limit: 3 }).length, 3);
});
