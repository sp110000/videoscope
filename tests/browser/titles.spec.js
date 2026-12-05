import { test, expect, devices } from '@playwright/test';
import { auditView } from '../helpers/a11y.js';

// Title structure of reference channels. Synthetic API responses and a fake key only.
const A = 'UC' + 'f'.repeat(22), B = 'UC' + 'g'.repeat(22);
const TITLES = {
  [A]: ['10 lugares de Bogotá que no conoces | Historia', '¿Por qué Bogotá se llama así? (Historia)', 'La HISTORIA de Bogotá en 1538 🏛️', 'Bogotá en 5 datos: historia rápida', 'Historia del tranvía de Bogotá', 'Mapa histórico de Bogotá 1910'],
  [B]: ['Historia de Medellín: el origen', 'Medellín 2024 #shorts', 'Medellín antes y después | Historia', 'El metro de Medellín en 3 minutos', 'Historia de Medellín (parte 2)', 'Barrios de Medellín']
};

function mockYouTube(page, calls) {
  return page.route('https://www.googleapis.com/youtube/v3/**', route => {
    const url = new URL(route.request().url());
    calls.push({ endpoint: url.pathname.split('/').pop(), key: route.request().headers()['x-goog-api-key'], url: url.href });
    const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/channels')) return json({ items: [A, B].map(id => ({ id, snippet: { title: id === A ? 'Historia Bogotá' : 'Medellín Hoy' }, contentDetails: { relatedPlaylists: { uploads: `UU${id.slice(2)}` } } })) });
    if (url.pathname.endsWith('/playlistItems')) {
      const owner = url.searchParams.get('playlistId') === `UU${A.slice(2)}` ? A : B;
      return json({ items: TITLES[owner].map((_, i) => ({ contentDetails: { videoId: `${owner.slice(-1)}vid${String(i).padStart(7, '0')}` } })) });
    }
    const ids = url.searchParams.get('id').split(',');
    const owner = ids[0].startsWith('f') ? A : B;
    return json({ items: ids.map((id, i) => ({ id, snippet: { title: TITLES[owner][i], publishedAt: '2026-06-01T00:00:00Z' }, contentDetails: { duration: i === 1 ? 'PT45S' : 'PT9M' } })) });
  });
}

async function addReferences(page) {
  await page.goto('/#channels');
  for (const [i, id] of [A, B].entries()) {
    await page.fill('#reference-input', id);
    await page.fill('#reference-group', 'Ciudades');
    await page.click('#reference-form button[type=submit]');
    await expect(page.locator('#reference-list .reference-table tbody tr')).toHaveCount(i + 1);
  }
}

test('estructura de títulos: método visible, por canal, términos, título propio y laboratorio; nada se guarda', async ({ page }) => {
  const calls = [];
  await mockYouTube(page, calls);
  await addReferences(page);
  await page.click('#titles-analyze');
  await expect(page.locator('#titles-status')).toContainText('Introduce la clave API');
  expect(calls).toHaveLength(0);

  await page.fill('#key', 'FAKE-titles-test-key-000000');
  await page.check('#consent');
  await page.click('#titles-analyze');
  await expect(page.locator('#titles-status')).toHaveText('Análisis listo.');
  await expect(page.locator('#titles-result .source-note')).toContainText('· 5 unidad(es) del cupo general observadas');
  expect(calls.map(c => c.endpoint)).toEqual(['channels', 'playlistItems', 'videos', 'playlistItems', 'videos']);
  expect(calls.every(c => c.key === 'FAKE-titles-test-key-000000' && !c.url.includes('FAKE'))).toBe(true);

  const result = page.locator('#titles-result');
  await expect(result).toContainText('12 títulos de 2 canal(es)');
  await expect(result.locator('table').first()).toContainText('Historia Bogotá');
  await expect(result.locator('table').nth(1)).toContainText('Dos partes separadas');
  await expect(result.locator('table').nth(2)).toContainText('historia');
  await expect(result.locator('details summary')).toHaveText('Método');
  await result.locator('details summary').click();
  await expect(result.locator('details')).toContainText('No usa vistas ni indica qué títulos funcionan mejor');

  await page.selectOption('#titles-duration', 'short');
  await expect(result).toContainText('2 títulos de 2 canal(es)');
  await expect(result).toContainText('Sólo 2 títulos');
  await page.selectOption('#titles-duration', 'all');

  await page.fill('#titles-candidate', 'Historia de Cali en 10 datos');
  await expect(page.locator('#titles-compare')).toContainText('Longitud: 28 caracteres');
  await expect(page.locator('#titles-compare')).toContainText('historia (');
  await expect(page.locator('#titles-compare')).toContainText('no garantiza resultados');
  expect(await auditView(page)).toEqual([]);

  // The content lab shows the same comparison under each title variant while the analysis is in memory.
  await page.evaluate(() => { location.hash = 'content'; });
  await page.fill('#lab-title', 'Episodio de prueba');
  await page.click('#lab-form button[type=submit]');
  await page.fill('#lab-variant', 'Historia de Cali en 10 datos');
  await page.click('#lab-variant-form button');
  const vs = page.locator('#lab-variants .title-vs-references');
  await expect(vs.locator('summary')).toHaveText('Frente a tus referencias (12 títulos)');
  await vs.locator('summary').click();
  await expect(vs).toContainText('Comparte con las referencias: historia');

  // Nothing from YouTube is stored: only the two reference records (ID, group) and the lab record.
  const stored = await page.evaluate(() => new Promise(resolve => {
    const req = indexedDB.open('videoscope-local');
    req.onsuccess = () => { const all = req.result.transaction('records').objectStore('records').getAll(); all.onsuccess = () => resolve(JSON.stringify(all.result)); };
  }));
  expect(stored).not.toContain('Barrios de Medellín');
  expect(stored).not.toContain('Medellín Hoy');

  // After a reload the analysis is gone: it must be consulted again.
  await page.reload();
  await page.evaluate(() => { location.hash = 'channels'; });
  await expect(page.locator('#titles-result')).toBeEmpty();
  await page.fill('#titles-candidate', 'Otro título');
  await expect(page.locator('#titles-compare')).toContainText('Analiza antes los títulos');
});

test('estructura de títulos en móvil: tablas desplazables sin desbordar la página', async ({ browser }) => {
  const context = await browser.newContext({ ...devices['Pixel 5'], storageState: test.info().project.use.storageState }); // engine of this project
  const page = await context.newPage();
  await mockYouTube(page, []);
  await addReferences(page);
  await page.fill('#key', 'FAKE-titles-test-key-000000');
  await page.check('#consent');
  await page.click('#titles-analyze');
  await expect(page.locator('#titles-result')).toContainText('12 títulos');
  expect(await auditView(page, { targets: true })).toEqual([]);
  await context.close();
});
