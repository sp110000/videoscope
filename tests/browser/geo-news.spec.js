import { test, expect } from '@playwright/test';
import { auditView } from '../helpers/a11y.js';

// «Qué se cuenta allí» with a synthetic GDELT response: no request leaves the browser.
const article = n => ({ url: `https://medio-ficticio.example/nota-${n}`, title: `[PRUEBA] Titular ficticio ${n}`, domain: 'medio-ficticio.example', language: 'Spanish', sourcecountry: 'Colombia', seendate: '20261205T101500Z' });
const research = { id: 'r-news', type: 'research', title: '[PRUEBA] Café de origen', terms: [], examples: [], channels: [], evidence: [], opportunity: '', proposal: {}, status: 'abierta', createdAt: '2026-12-01T12:00:00.000Z' };

async function openColombia(page) {
  await page.goto('/#globe');
  await page.reload();
  await expect(page.locator('#geo-status')).toContainText('Listo');
  await page.fill('#geo-search', 'colombia');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Colombia');
}

test('noticias del país: consulta a GDELT al pulsar, señales en memoria y titular como evidencia', async ({ page }) => {
  const queries = [];
  await page.route('https://api.gdeltproject.org/**', route => { queries.push(new URL(route.request().url())); return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ articles: [article(1), article(2)] }) }); });
  await page.goto('/#overview');
  await page.evaluate(r => new Promise((resolve, reject) => { const req = indexedDB.open('videoscope-local'); req.onsuccess = () => { const tx = req.result.transaction('records', 'readwrite'); tx.objectStore('records').put(r); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }; }), research);
  await openColombia(page);

  const box = page.locator('#geo-news');
  // Nothing is sent until the user asks (automatic loading is off by default).
  await expect(box.getByRole('button', { name: 'Ver noticias de Colombia' })).toBeVisible();
  expect(queries).toHaveLength(0);
  await page.fill('#geo-news-topic', 'café');
  await box.getByRole('button', { name: 'Ver noticias de Colombia' }).click();
  await expect(box.getByRole('link', { name: '[PRUEBA] Titular ficticio 1' })).toHaveAttribute('href', 'https://medio-ficticio.example/nota-1');
  await expect(box).toContainText('2 titular(es)');
  await expect(box).toContainText('GDELT Project');
  expect(queries).toHaveLength(1);
  expect(queries[0].searchParams.get('query')).toBe('café sourcecountry:CO');

  // The headlines are country signals of type «prensa-pais» (memory only).
  await page.locator('#geo-drawer-toggle').click();
  await expect(page.locator('#geo-layers')).toContainText('Noticia de un medio del país');
  await page.keyboard.press('Escape');

  // Headline → evidence of a research, through the action layer.
  await expect(page.locator('#geo-news-target')).toHaveValue('r-news');
  await page.selectOption('#geo-news-stance', 'favor');
  await box.getByRole('button', { name: 'Usar como evidencia' }).first().click();
  await expect(box.getByRole('button', { name: 'Guardada como evidencia' })).toBeVisible();
  const saved = await page.evaluate(() => new Promise(resolve => { const req = indexedDB.open('videoscope-local'); req.onsuccess = () => { const g = req.result.transaction('records').objectStore('records').get('r-news'); g.onsuccess = () => resolve(g.result); }; }));
  expect(saved.evidence).toHaveLength(1);
  expect(saved.evidence[0]).toMatchObject({ stance: 'favor', ref: 'https://medio-ficticio.example/nota-1' });
  expect(saved.evidence[0].text).toContain('[PRUEBA] Titular ficticio 1');

  // Automatic loading, once chosen, queries on selection; the cache avoids repeating the same query.
  await page.locator('#geo-news-auto').check();
  expect(await auditView(page)).toEqual([]);
});

test('noticias del país: si GDELT limita (429; la versión real llega sin CORS y se prueba en la unitaria), lo explica y no muestra datos', async ({ page }) => {
  let calls = 0;
  await page.route('https://api.gdeltproject.org/**', route => { calls += 1; return route.fulfill({ status: 429, contentType: 'text/plain', body: 'Please limit requests to one every 5 seconds' }); });
  await openColombia(page);
  await page.locator('#geo-news').getByRole('button', { name: 'Ver noticias de Colombia' }).click();
  await expect(page.locator('#geo-news .module-status')).toContainText(/GDELT (limitó|no entregó)/, { timeout: 20000 });
  expect(calls).toBe(2);
  await expect(page.locator('#geo-news ol')).toHaveCount(0);
});
