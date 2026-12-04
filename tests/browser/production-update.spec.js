import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Post-deploy check: the domain serves this commit's shell and local IndexedDB data survives an SW update cycle.
test('dominio sirve el shell de este commit y conserva IndexedDB tras actualizar el service worker', async ({ page }) => {
  const sw = await readFile(new URL('../../docs/sw.js', import.meta.url), 'utf8');
  const expectedCache = /const CACHE = '([^']+)'/.exec(sw)[1];
  await page.goto('/');
  await page.evaluate(() => { window.__firstVisit = true; });
  await page.waitForFunction(() => navigator.serviceWorker?.controller);
  // When the first worker claims the page it must not reload it (in-memory key, results and selection would be lost).
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__firstVisit === true), 'la primera visita no debe recargar la página').toBe(true);
  for (const path of ['js/analytics.js', 'js/own-analytics.js', 'js/references.js', 'js/provenance.js', 'js/youtube-analytics.js', 'js/oauth-ui.js', 'js/research-ui.js', 'js/decisions.js', 'js/title-lab.js', 'js/charts.js', 'js/ontology.js', 'js/actions.js', 'js/growth.js', 'js/growth-ui.js', 'js/graph-ui.js', 'js/views.js', 'js/script-review.js', 'js/analyst.js', 'js/analyst-ui.js', 'js/ai-providers.js', 'js/action-runner.js']) {
    const response = await page.request.get(path);
    expect(response.ok(), path).toBeTruthy();
  }
  await expect.poll(() => page.evaluate(() => caches.keys()), { timeout: 30_000 }).toContain(expectedCache);
  const marker = `smoke-${Date.now()}`;
  await page.evaluate(id => new Promise((resolve, reject) => {
    const req = indexedDB.open('videoscope-local');
    req.onsuccess = () => { const tx = req.result.transaction('records', 'readwrite');
      tx.objectStore('records').put({ id, type: 'editorial-note', title: 'smoke', body: 'persistencia', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); };
    req.onerror = () => reject(req.error);
  }), marker);
  await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r?.update(); });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker?.controller);
  const found = await page.evaluate(id => new Promise(resolve => {
    const req = indexedDB.open('videoscope-local');
    req.onsuccess = () => { const get = req.result.transaction('records').objectStore('records').get(id); get.onsuccess = () => resolve(Boolean(get.result)); };
  }), marker);
  expect(found).toBe(true);
  const version = await page.evaluate(() => new Promise(resolve => { const req = indexedDB.open('videoscope-local'); req.onsuccess = () => { resolve(req.result.version); req.result.close(); }; }));
  expect(version).toBe(2);
  await page.goto('/#analytics');
  await expect(page.locator('#own-analytics')).toBeVisible();
  await page.goto('/#channels');
  await expect(page.locator('#reference-channels')).toBeVisible();
  await page.goto('/#growth');
  await expect(page.locator('#advisor-list')).toBeVisible();
});
