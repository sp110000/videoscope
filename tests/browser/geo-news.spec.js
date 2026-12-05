import { test, expect } from '@playwright/test';
import { deflateRawSync } from 'node:zlib';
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
  await expect(page.locator('#geo-news-status')).toContainText(/GDELT (limitó|no entregó)/, { timeout: 20000 });
  expect(calls).toBe(2);
  await expect(page.locator('#geo-news')).toContainText('usa el respaldo de abajo');
  await expect(page.locator('#geo-news ol')).toHaveCount(0);
});

// Synthetic 15-minute batch (GKG 2.1 rows in a ZIP), served for both streams.
function zip(text) {
  const data = Buffer.from(text, 'utf8'), comp = deflateRawSync(data), n = Buffer.from('lote.csv');
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(comp.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(n.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(cd.length + n.length, 12); end.writeUInt32LE(local.length + n.length + comp.length, 16);
  return Buffer.concat([local, n, comp, cd, n, end]);
}
const gkg = (id, locs) => { const f = Array(27).fill(''); Object.assign(f, { 1: '20261205054500', 3: 'medio-ficticio.example', 4: `https://medio-ficticio.example/lote-${id}`, 9: locs, 25: 'srclc:spa', 26: `<PAGE_TITLE>[PRUEBA] Mención ${id}</PAGE_TITLE>` }); return f.join('\t'); };

test('noticias del país: respaldo con el lote de 15 minutos (menciones), sin límite y como evidencia', async ({ page }) => {
  const body = zip([gkg(1, '4#Medellín, Antioquia, Colombia#CO#CO02#6.2#-75.5#1'), gkg(2, '1#Venezuela#VE#VE#8#-66#VE')].join('\n'));
  const requested = [];
  await page.route('https://data.gdeltproject.org/**', route => {
    const url = route.request().url(); requested.push(url);
    if (url.endsWith('lastupdate.txt')) return route.fulfill({ body: '9 a http://data.gdeltproject.org/gdeltv2/20261205054500.gkg.csv.zip' });
    if (url.endsWith('lastupdate-translation.txt')) return route.fulfill({ body: '9 a http://data.gdeltproject.org/gdeltv2/20261205054500.translation.gkg.csv.zip' });
    return route.fulfill({ contentType: 'application/zip', body });
  });
  await page.goto('/#overview');
  await page.evaluate(r => new Promise((resolve, reject) => { const req = indexedDB.open('videoscope-local'); req.onsuccess = () => { const tx = req.result.transaction('records', 'readwrite'); tx.objectStore('records').put(r); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }; }), research);
  await openColombia(page);
  const box = page.locator('#geo-news-batch');
  await box.getByRole('button', { name: /Ver noticias que mencionan el país/ }).click();
  await expect(box.getByRole('link', { name: '[PRUEBA] Mención 1' })).toBeVisible();
  await expect(box).toContainText('lugar detectado: Medellín, Antioquia, Colombia');
  await expect(box.getByRole('link', { name: '[PRUEBA] Mención 2' })).toHaveCount(0);
  await expect(box).toContainText('1 noticia(s) que mencionan Colombia');
  expect(requested.filter(u => u.endsWith('.zip'))).toHaveLength(2);
  await box.getByRole('button', { name: 'Usar como evidencia' }).click();
  await expect(box.getByRole('button', { name: 'Guardada como evidencia' })).toBeVisible();
  // One download serves every country: Venezuela is shown without downloading again.
  await page.fill('#geo-search', 'venezuela');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-news-batch').getByRole('link', { name: '[PRUEBA] Mención 2' })).toBeVisible();
  expect(requested.filter(u => u.endsWith('.zip'))).toHaveLength(2);
  expect(await auditView(page)).toEqual([]);
});
