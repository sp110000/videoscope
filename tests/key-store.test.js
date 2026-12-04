import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { forgetKey, isRememberableKey, KEY_ITEM, KEY_STORE_MESSAGES, readRememberedKey, rememberKey } from '../docs/js/key-store.js';

// Fictitious keys only. None of them is a real Google API key.
const FAKE = 'FAKE-videoscope-test-key-000000000';

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}
const domError = (name, code) => Object.assign(new Error('storage error'), { name, code });
class FullStorage extends MemoryStorage { setItem() { throw domError('QuotaExceededError', 22); } }
class BlockedStorage { getItem() { throw domError('SecurityError', 18); } setItem() { throw domError('SecurityError', 18); } removeItem() { throw domError('SecurityError', 18); } }
class LossyStorage extends MemoryStorage { setItem() { /* accepts and drops the write */ } }

test('formato: acepta claves de tipo token y rechaza lo que no puede ser una clave', () => {
  assert.equal(isRememberableKey(FAKE), true);
  for (const bad of ['', 'corta', 'con espacio dentro de la clave', 'a'.repeat(201), 'clave\ncon-salto-0000', 'clave<script>0000', null, undefined, 42]) assert.equal(isRememberableKey(bad), false, String(bad));
});

test('recordar, leer y olvidar con un almacenamiento normal', () => {
  const s = new MemoryStorage();
  assert.deepEqual(readRememberedKey(s), { key: null, error: null });
  assert.deepEqual(rememberKey(FAKE, s, '2026-12-04T10:00:00Z'), { ok: true });
  assert.deepEqual(JSON.parse(s.getItem(KEY_ITEM)), { version: 1, key: FAKE, savedAt: '2026-12-04T10:00:00Z' });
  assert.equal(readRememberedKey(s).key, FAKE);
  assert.deepEqual(forgetKey(s), { ok: true });
  assert.equal(s.getItem(KEY_ITEM), null);
  assert.equal(readRememberedKey(s).key, null);
});

test('no guarda una clave vacía o inválida y no toca lo ya guardado', () => {
  const s = new MemoryStorage();
  rememberKey(FAKE, s);
  for (const bad of ['', '   ', 'x']) assert.deepEqual(rememberKey(bad, s), { ok: false, reason: 'invalid' });
  assert.equal(readRememberedKey(s).key, FAKE);
});

test('almacenamiento lleno, bloqueado, inexistente o que descarta escrituras: no se afirma haber guardado', () => {
  assert.deepEqual(rememberKey(FAKE, new FullStorage()), { ok: false, reason: 'quota' });
  assert.deepEqual(rememberKey(FAKE, new BlockedStorage()), { ok: false, reason: 'blocked' });
  assert.deepEqual(rememberKey(FAKE, null), { ok: false, reason: 'unavailable' });
  const lossy = new LossyStorage();
  assert.deepEqual(rememberKey(FAKE, lossy), { ok: false, reason: 'unavailable' });
  assert.deepEqual(readRememberedKey(new BlockedStorage()), { key: null, error: 'blocked' });
  assert.deepEqual(readRememberedKey(null), { key: null, error: 'unavailable' });
  assert.deepEqual(forgetKey(new BlockedStorage()), { ok: false, reason: 'remove-failed' });
  assert.deepEqual(forgetKey(null), { ok: true });
  for (const reason of ['invalid', 'quota', 'blocked', 'unavailable', 'remove-failed']) assert.ok(KEY_STORE_MESSAGES[reason]);
});

test('si el propio acceso a localStorage lanza SecurityError, se informa como bloqueado', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw domError('SecurityError', 18); } });
  try {
    assert.deepEqual(rememberKey(FAKE), { ok: false, reason: 'blocked' });
    assert.deepEqual(readRememberedKey(), { key: null, error: 'blocked' });
    assert.deepEqual(forgetKey(), { ok: true });
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor); else delete globalThis.localStorage;
  }
});

test('un valor dañado o ajeno nunca se usa como clave y se descarta', () => {
  for (const raw of ['no-json', JSON.stringify({ version: 2, key: FAKE }), JSON.stringify({ version: 1, key: 'con espacios no vale' }), JSON.stringify(FAKE)]) {
    const s = new MemoryStorage();
    s.setItem(KEY_ITEM, raw);
    assert.deepEqual(readRememberedKey(s), { key: null, error: 'corrupt' });
    assert.equal(s.getItem(KEY_ITEM), null);
  }
});

test('los mensajes de error nunca contienen la clave', () => {
  const results = [rememberKey(FAKE, new FullStorage()), rememberKey(FAKE, new BlockedStorage()), rememberKey(FAKE, null), forgetKey(new BlockedStorage())];
  for (const r of results) {
    assert.equal(JSON.stringify(r).includes(FAKE), false);
    assert.equal(KEY_STORE_MESSAGES[r.reason].includes(FAKE), false);
  }
});

test('sólo key-store.js lee o escribe la clave persistida, y no registra nada en consola', async () => {
  const dir = new URL('../docs/js/', import.meta.url);
  const files = (await readdir(dir)).filter(f => f.endsWith('.js'));
  for (const file of files) {
    const source = await readFile(new URL(file, dir), 'utf8');
    if (file === 'key-store.js') {
      assert.doesNotMatch(source, /console\./, 'key-store.js no debe escribir en consola');
      continue;
    }
    assert.doesNotMatch(source, /youtubeApiKey/, `${file} no debe acceder al elemento de almacenamiento de la clave`);
    assert.doesNotMatch(source, /localStorage\.(?:setItem|getItem)\([^)]*(?:apikey|api-key|api_key|youtubekey)/i, `${file} no debe guardar la clave por su cuenta`);
  }
  const ui = await readFile(new URL('key-ui.js', dir), 'utf8');
  assert.doesNotMatch(ui, /console\./, 'key-ui.js no debe escribir en consola');
  // The key is only written from the explicit checkbox handler.
  assert.equal((ui.match(/rememberKey\(/g) || []).length, 1);
});

test('el respaldo nunca incluye almacenamiento del navegador: sólo registros de IndexedDB', async () => {
  const { createBackup } = await import('../docs/js/backup.js');
  const json = await createBackup([{ id: 'n1', type: 'editorial-note', title: 'Nota', body: 'texto', createdAt: '2026-12-04T00:00:00Z', updatedAt: '2026-12-04T00:00:00Z' }], '2026-12-04T00:00:00Z');
  assert.equal(json.includes(FAKE), false);
  assert.equal(json.includes(KEY_ITEM), false);
  const backupSource = await readFile(new URL('../docs/js/backup.js', import.meta.url), 'utf8');
  assert.doesNotMatch(backupSource, /localStorage|sessionStorage/);
});
