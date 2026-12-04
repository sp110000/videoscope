import { test, expect } from '@playwright/test';

// Synthetic API responses for tests only; never shipped in the product.
const CH = 'UCylJe5QnD00InD88Alpy31A';
// Views: each workspace area is shown by its hash (see docs/js/views.js).
const show = (page, view) => page.evaluate(v => { location.hash = v; }, view);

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
  await page.goto('/#discover');
  await page.fill('#query', 'historia');
  await page.fill('#key', 'clave-de-prueba');
  // YouTube-side filters start folded; opening them is one click.
  await expect(page.locator('#date-from')).toBeHidden();
  await page.click('#api-filters-box > summary');
  await page.fill('#date-from', '2026-01-01');
  await page.selectOption('#duration', 'medium');
  await page.selectOption('#api-order', 'date');
  await page.check('#consent');
  await page.click('#search');
  await expect(page.locator('#results .result-card')).toHaveCount(1);
  expect(searches[0].searchParams.get('publishedAfter')).toBe('2026-01-01T05:00:00Z');
  expect(searches[0].searchParams.get('videoDuration')).toBe('medium');
  await expect(page.locator('#result-meta')).toContainText('No equivale a búsquedas realizadas por usuarios');
  await expect(page.locator('#result-meta')).toContainText('1 llamada a search.list');
  await expect(page.locator('#result-meta')).toContainText('ni la cuota restante');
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
  await page.goto('/#channels');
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

test('resolver un @handle sin consentimiento no hace ninguna solicitud de red', async ({ page }) => {
  let calls = 0;
  await page.route('https://www.googleapis.com/**', route => { calls += 1; return route.abort(); });
  await page.goto('/#channels');
  await page.fill('#key', 'clave-de-prueba');
  await page.fill('#reference-input', '@CanalPrueba');
  await page.click('#reference-form button[type=submit]');
  await expect(page.locator('#reference-status')).toContainText('acepta antes');
  expect(calls).toBe(0);
  // Un ID válido se guarda localmente, sin red ni consentimiento.
  await page.fill('#reference-input', CH);
  await page.click('#reference-form button[type=submit]');
  await expect(page.locator('.reference-table tbody tr')).toHaveCount(1);
  expect(calls).toBe(0);
});

test('página sin detalles mantiene la paginación y lo explica', async ({ page }) => {
  await page.route('https://www.googleapis.com/youtube/v3/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/search')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [{ id: { videoId: 'gone' } }], nextPageToken: 'P2' }) });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [] }) });
  });
  await page.goto('/#discover');
  await page.fill('#query', 'q'); await page.fill('#key', 'k'); await page.check('#consent');
  await page.click('#search');
  await expect(page.locator('#results')).toContainText('no devolvió sus detalles');
  await expect(page.locator('#pagination')).toBeVisible();
  await expect(page.locator('#next-page')).toBeEnabled();
  await page.click('#next-page');
  await expect(page.locator('#page-label')).toHaveText('Página 2');
  await expect(page.locator('#previous-page')).toBeEnabled();
});

test('restaurar un respaldo actualiza canales de referencia y grupos sin recargar', async ({ page }) => {
  await page.goto('/#channels');
  await page.fill('#reference-input', CH);
  await page.fill('#reference-group', 'Antiguo');
  await page.click('#reference-form button[type=submit]');
  await expect(page.locator('.reference-table')).toContainText('Antiguo');
  const other = 'UC' + 'b'.repeat(22);
  const backup = { format: 'videoscope-workspace', version: 1, exportedAt: '2026-12-04T00:00:00Z', records: [
    { id: 'r1', type: 'reference-channel', channelId: other, title: '', group: 'Restaurado', notes: 'nota', createdAt: '2026-12-04T00:00:00Z', updatedAt: '2026-12-04T00:00:00Z' }] };
  page.on('dialog', dialog => dialog.accept());
  await show(page, 'workspace');
  await page.setInputFiles('#backup-file', { name: 'r.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.check('#backup-replace-confirm');
  await page.click('#backup-import');
  await expect(page.locator('#backup-status')).toContainText('Respaldo restaurado');
  await show(page, 'channels');
  await expect(page.locator('.reference-table tbody tr')).toHaveCount(1);
  await expect(page.locator('.reference-table')).toContainText('Restaurado');
  await expect(page.locator('.reference-table')).not.toContainText('Antiguo');
  await expect(page.locator('#reference-filter option')).toHaveText(['Todos los grupos', 'Restaurado']);
});
