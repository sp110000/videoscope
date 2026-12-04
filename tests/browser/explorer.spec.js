import { test, expect } from '@playwright/test';

// Synthetic API responses for tests only; never shipped in the product.
const CH = 'UCylJe5QnD00InD88Alpy31A';
const video = id => ({ id, snippet: { title: `Video ${id}`, channelTitle: 'Canal', publishedAt: '2026-11-01T00:00:00Z', thumbnails: {} }, statistics: { viewCount: '100' }, contentDetails: { duration: 'PT5M' } });

test('explorador: filtros a la API, procedencia, paginación fallida sin desajuste', async ({ page }) => {
  const searches = [];
  let failNext = false;
  await page.route('https://www.googleapis.com/youtube/v3/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/search')) {
      searches.push(url);
      if (failNext) return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { errors: [{ reason: 'quotaExceeded' }] } }) });
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [{ id: { videoId: 'v1' } }], nextPageToken: 'P2', pageInfo: { totalResults: 999 } }) });
    }
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [video('v1')] }) });
  });
  await page.goto('/');
  await page.fill('#query', 'historia');
  await page.fill('#key', 'clave-de-prueba');
  await page.fill('#date-from', '2026-01-01');
  await page.selectOption('#duration', 'medium');
  await page.selectOption('#api-order', 'date');
  await page.check('#consent');
  await page.click('#search');
  await expect(page.locator('#results .result-card')).toHaveCount(1);
  expect(searches[0].searchParams.get('publishedAfter')).toBe('2026-01-01T00:00:00Z');
  expect(searches[0].searchParams.get('videoDuration')).toBe('medium');
  await expect(page.locator('#result-meta')).toContainText('No equivale a búsquedas realizadas por usuarios');
  await expect(page.locator('#result-meta')).toContainText('101 unidades');
  // Changing form inputs after the search must not alter the filters used for the next page.
  await page.selectOption('#duration', 'long');
  failNext = true;
  await page.click('#next-page');
  await expect(page.locator('#status')).toContainText('cuota');
  await expect(page.locator('#page-label')).toHaveText('Página 1');
  expect(searches[1].searchParams.get('videoDuration')).toBe('medium');
  expect(searches[1].searchParams.get('pageToken')).toBe('P2');
});

test('canales de referencia guardan solo ID y notas y se actualizan bajo demanda', async ({ page }) => {
  let channelCalls = 0;
  await page.route('https://www.googleapis.com/youtube/v3/**', route => {
    channelCalls += 1;
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [{ id: CH, snippet: { title: 'Canal Referente' }, statistics: { subscriberCount: '1200', viewCount: '50000', videoCount: '40' } }] }) });
  });
  await page.goto('/');
  await page.fill('#reference-input', CH);
  await page.fill('#reference-group', 'Historia');
  await page.fill('#reference-note', 'Observar formatos largos');
  await page.click('#reference-form button[type=submit]');
  await expect(page.locator('.reference-table tbody tr')).toHaveCount(1);
  await expect(page.locator('.reference-table')).toContainText('Sin consultar');
  expect(channelCalls).toBe(0);
  await page.fill('#key', 'clave-de-prueba');
  await page.check('#consent');
  await page.click('#reference-refresh');
  await expect(page.locator('.reference-table')).toContainText('Canal Referente');
  await expect(page.locator('#reference-list .source-note')).toContainText('consultados');
  const stored = await page.evaluate(() => new Promise(resolve => {
    const req = indexedDB.open('videoscope-local');
    req.onsuccess = () => { const all = req.result.transaction('records').objectStore('records').getAll(); all.onsuccess = () => resolve(all.result.filter(r => r.type === 'reference-channel')); };
  }));
  expect(stored).toHaveLength(1);
  expect(JSON.stringify(stored[0])).not.toContain('Canal Referente');
  expect(JSON.stringify(stored[0])).not.toContain('50000');
  await page.reload();
  await expect(page.locator('.reference-table tbody tr')).toHaveCount(1);
});
