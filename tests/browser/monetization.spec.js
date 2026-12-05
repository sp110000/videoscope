import { test, expect, devices } from '@playwright/test';
import { auditView } from '../helpers/a11y.js';

// Monetization signals of reference channels. Synthetic API responses and a fake key only.
const A = 'UC' + 'm'.repeat(22), B = 'UC' + 'n'.repeat(22);
const DESCRIPTIONS = {
  [A]: ['Apóyame en https://www.patreon.com/historia', 'Video patrocinado por Mapas SA. Código BOGOTA con 10% de descuento.', 'Fuentes: https://es.wikipedia.org/wiki/Bogotá'],
  [B]: ['Sin enlaces', 'Tampoco aquí']
};

function mockYouTube(page, calls) {
  return page.route('https://www.googleapis.com/youtube/v3/**', route => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname.split('/').pop();
    calls.push({ endpoint, key: route.request().headers()['x-goog-api-key'], url: url.href });
    const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    const vid = (owner, i) => `${owner.slice(-1)}vid${String(i).padStart(7, '0')}`;
    if (endpoint === 'channels') return json({ items: [A, B].map(id => ({ id, snippet: { title: id === A ? 'Historia Bogotá' : 'Medellín Hoy' }, contentDetails: { relatedPlaylists: { uploads: `UU${id.slice(2)}` } } })) });
    if (endpoint === 'playlistItems') {
      const owner = url.searchParams.get('playlistId') === `UU${A.slice(2)}` ? A : B;
      return json({ items: DESCRIPTIONS[owner].map((_, i) => ({ contentDetails: { videoId: vid(owner, i) } })) });
    }
    if (endpoint === 'search') {
      expect(url.searchParams.get('videoPaidProductPlacement')).toBe('true');
      const owner = url.searchParams.get('channelId');
      return json({ items: owner === A ? [{ id: { videoId: vid(A, 1) } }, { id: { videoId: 'mvidOLD0001' } }] : [] });
    }
    const ids = url.searchParams.get('id').split(',');
    const owner = ids[0].startsWith('m') ? A : B;
    return json({ items: ids.map((id, i) => ({ id, snippet: { title: `Video ${i + 1} de ${owner === A ? 'A' : 'B'}`, description: DESCRIPTIONS[owner][i], publishedAt: '2026-06-01T00:00:00Z' }, contentDetails: { duration: 'PT9M' } })) });
  });
}

async function setup(page, calls) {
  await mockYouTube(page, calls);
  await page.goto('/#channels');
  for (const [i, id] of [A, B].entries()) {
    await page.fill('#reference-input', id);
    await page.click('#reference-form button[type=submit]');
    await expect(page.locator('#reference-list .reference-table tbody tr')).toHaveCount(i + 1);
  }
}

test('señales de monetización: lo que se puede y no se puede saber, cada señal con su video, búsqueda declarada opcional y nada guardado', async ({ page }) => {
  const calls = [];
  await setup(page, calls);
  await expect(page.locator('#money-unknowns')).toContainText('Programa de Socios');
  await page.click('#money-analyze');
  await expect(page.locator('#money-status')).toContainText('Introduce la clave API');
  expect(calls).toHaveLength(0);

  await page.fill('#key', 'FAKE-money-test-key-000000');
  await page.check('#consent');
  await page.click('#money-analyze');
  await expect(page.locator('#money-status')).toHaveText('Señales listas.');
  expect(calls.map(c => c.endpoint)).toEqual(['channels', 'playlistItems', 'videos', 'playlistItems', 'videos', 'search', 'search']);
  expect(calls.every(c => c.key === 'FAKE-money-test-key-000000' && !c.url.includes('FAKE'))).toBe(true);

  const result = page.locator('#money-result');
  await expect(result.locator('.source-note')).toContainText('5 unidad(es) del cupo general y 2 búsqueda(s) observadas');
  const a = result.locator('article').filter({ hasText: 'Historia Bogotá' });
  await expect(a).toContainText('Promoción pagada declarada por el creador: 2 video(s); 1 de ellos entre las 3 subidas analizadas.');
  await expect(a).toContainText('Donaciones o mecenazgo: 1 de 3 descripciones. Ej.: Video 1 de A (patreon.com)');
  await expect(a).toContainText('Patrocinio mencionado: 1 de 3');
  await expect(a).toContainText('Código de descuento: 1 de 3');
  await expect(a.getByRole('link', { name: 'Video 1 de A' })).toHaveAttribute('href', `https://www.youtube.com/watch?v=mvid0000000`);
  const b = result.locator('article').filter({ hasText: 'Medellín Hoy' });
  await expect(b).toContainText('Ningún video declarado como promoción pagada (un patrocinio sin declarar no aparece aquí).');
  await expect(b).toContainText('Sin enlaces ni menciones reconocidos en las 2 descripciones analizadas.');
  for (const card of await result.locator('article').all()) await expect(card).not.toContainText(/puntuaci|ingresos|\$/i);
  await result.locator('details summary').click();
  await expect(result.locator('details')).toContainText('no que gane dinero con ello');

  // Without the declared-promotion search, no search call is made and nothing is claimed about declarations.
  calls.length = 0;
  await page.uncheck('#money-declared');
  await page.click('#money-analyze');
  await expect(page.locator('#money-status')).toHaveText('Señales listas.');
  expect(calls.some(c => c.endpoint === 'search')).toBe(false);
  await expect(a).toContainText('Promoción pagada declarada: no consultada.');

  const stored = await page.evaluate(() => new Promise(resolve => {
    const req = indexedDB.open('videoscope-local');
    req.onsuccess = () => { const all = req.result.transaction('records').objectStore('records').getAll(); all.onsuccess = () => resolve(JSON.stringify(all.result)); };
  }));
  expect(stored).not.toContain('patreon');
  expect(stored).not.toContain('Video 1 de A');
  expect(await auditView(page)).toEqual([]);
});

test('señales de monetización en Pixel 5 sin desbordes ni objetivos pequeños', async ({ browser }) => {
  const context = await browser.newContext({ ...devices['Pixel 5'], storageState: test.info().project.use.storageState }); // engine of this project
  const page = await context.newPage();
  const calls = [];
  await setup(page, calls);
  await page.fill('#key', 'FAKE-money-test-key-000000');
  await page.check('#consent');
  await page.click('#money-analyze');
  await expect(page.locator('#money-status')).toHaveText('Señales listas.');
  expect(await auditView(page, { targets: true })).toEqual([]);
  await context.close();
});
