import { test, expect } from '@playwright/test';

// Seeds a database exactly as VideoScope v1 created it, then opens the current app and checks
// that the v1→v2 migration keeps every record and backfills the ontology link index.
test('migración IndexedDB v1 → v2 conserva los datos y rellena el índice de enlaces', async ({ page }) => {
  await page.goto('/privacy.html');
  await page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('videoscope-local', 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore('records', { keyPath: 'id' });
      store.createIndex('type', 'type', { unique: false });
      store.createIndex('updatedAt', 'updatedAt', { unique: false });
      store.put({ id: 'r1', type: 'research', title: 'Tema v1', examples: [{ videoId: 'abcdefghijk', stance: 'favor', note: '' }], channels: [], evidence: [], terms: [], status: 'abierta', updatedAt: '2026-01-01T00:00:00.000Z' });
      store.put({ id: 'd1', type: 'decision', title: 'Decisión v1', status: 'decidida', researchId: 'r1', evidenceRefs: [], updatedAt: '2026-01-02T00:00:00.000Z' });
      store.put({ id: 'p1', type: 'project', title: 'Proyecto v1', body: '', updatedAt: '2026-01-03T00:00:00.000Z' });
    };
    req.onsuccess = () => { req.result.close(); resolve(); };
    req.onerror = () => reject(req.error);
  }));
  await page.goto('/');
  await expect(page.locator('#decisions')).toContainText('Decisión v1');
  const state = await page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('videoscope-local');
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('records', 'readonly');
      const store = tx.objectStore('records');
      const out = { version: db.version, indexes: [...store.indexNames] };
      const all = store.getAll();
      const byRef = store.index('refs').getAll('r1');
      const byVideo = store.index('refs').getAll('yt:video:abcdefghijk');
      tx.oncomplete = () => { db.close(); resolve({ ...out, records: all.result, byRef: byRef.result.map(r => r.id), byVideo: byVideo.result.map(r => r.id) }); };
    };
    req.onerror = () => reject(req.error);
  }));
  expect(state.version).toBe(2);
  expect(state.indexes).toEqual(expect.arrayContaining(['type', 'updatedAt', 'refs']));
  expect(state.records.map(r => r.id).sort()).toEqual(['d1', 'p1', 'r1']);
  expect(state.records.find(r => r.id === 'd1').updatedAt).toBe('2026-01-02T00:00:00.000Z');
  expect(state.byRef).toEqual(['d1']);
  expect(state.byVideo).toEqual(['r1']);
});
