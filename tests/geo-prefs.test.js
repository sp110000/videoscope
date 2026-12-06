import test from 'node:test';
import assert from 'node:assert/strict';
import { readLayerPrefs, writeLayerPrefs, forgetLayerPrefs, LAYER_PREFS_KEY } from '../docs/js/geo-prefs.js';

const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const KNOWN = ['expediente', 'conexiones', 'divisiones'];

test('sin preferencia guardada no se recuerda nada', () => {
  assert.equal(readLayerPrefs(KNOWN, mem()), null);
});
test('guarda y lee sólo interruptores y capas conocidos, en orden de restauración', () => {
  const s = mem();
  writeLayerPrefs({ on: ['geo-terrain', 'geo-relief', 'evil'], layers: ['divisiones', 'x'] }, KNOWN, s);
  assert.deepEqual(readLayerPrefs(KNOWN, s), { on: ['geo-relief', 'geo-terrain'], layers: ['divisiones'] });
});
test('datos corruptos o de otra versión se ignoran', () => {
  const s = mem();
  s.setItem(LAYER_PREFS_KEY, '{nope'); assert.equal(readLayerPrefs(KNOWN, s), null);
  s.setItem(LAYER_PREFS_KEY, '{"v":2,"on":["geo-relief"]}'); assert.equal(readLayerPrefs(KNOWN, s), null);
  s.setItem(LAYER_PREFS_KEY, '{"v":1,"on":"geo-relief"}'); assert.deepEqual(readLayerPrefs(KNOWN, s), { on: [], layers: KNOWN });
});
test('olvidar borra la preferencia', () => {
  const s = mem(); writeLayerPrefs({ on: ['geo-relief'] }, KNOWN, s); forgetLayerPrefs(s);
  assert.equal(readLayerPrefs(KNOWN, s), null);
});
