import { test, expect, devices } from '@playwright/test';
import { auditView } from '../helpers/a11y.js';

// Owner's vision: the app revolves around the Earth, without removing any view.
const VIEWS = ['globe', 'map', 'overview', 'graph', 'discover', 'channels', 'research', 'growth', 'analytics', 'content', 'decisions', 'analyst', 'workspace'];

test('la Tierra es la vista de inicio y ocupa casi toda la pantalla; ninguna vista desaparece', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
  await expect(page.locator('#view-title')).toHaveText('Globo 3D');
  const links = page.locator('.sidebar nav a');
  expect(await links.evaluateAll(as => as.map(a => a.getAttribute('href')))).toEqual(expect.arrayContaining(VIEWS.map(v => `#${v}`)));
  await expect(links.first()).toHaveAttribute('href', '#globe');
  await expect.poll(async () => (await page.locator('#geo-canvas').boundingBox())?.height || 0).toBeGreaterThan(900 * 0.55);
  // Every existing view still opens, and an unknown anchor falls back to the Earth.
  for (const v of VIEWS) { await page.goto(`/#${v}`); await expect(page.locator('body')).toHaveAttribute('data-view', v); }
  await page.goto('/#no-existe');
  await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
});

test('inicio en Pixel 5: el globo cabe sin desbordes ni objetivos pequeños', async ({ browser }) => {
  const context = await browser.newContext({ ...devices['Pixel 5'] });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
  const box = await page.locator('#geo-canvas').boundingBox();
  expect(box.width).toBeLessThanOrEqual(page.viewportSize().width);
  expect(box.height).toBeGreaterThanOrEqual(300);
  expect(await auditView(page, { targets: true })).toEqual([]);
  await context.close();
});

test('informe de región: cinco secciones, lo más popular en memoria con su cuota y nada guardado', async ({ page }) => {
  const calls = [];
  await page.route('https://www.googleapis.com/youtube/v3/**', route => {
    const url = new URL(route.request().url());
    calls.push({ url: url.href, key: route.request().headers()['x-goog-api-key'] });
    expect(url.searchParams.get('chart')).toBe('mostPopular');
    expect(url.searchParams.get('regionCode')).toBe('CO');
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [
      { id: 'pop00000001', snippet: { title: 'Video popular uno', channelTitle: 'Canal Uno', defaultAudioLanguage: 'es-419' }, contentDetails: { duration: 'PT50S' }, statistics: { viewCount: '12345' } },
      { id: 'pop00000002', snippet: { title: 'Video popular dos', channelTitle: 'Canal Dos' }, contentDetails: { duration: 'PT12M' }, statistics: {} }] }) });
  });
  await page.goto('/');
  await expect(page.locator('#geo-status')).toContainText('Listo');
  await page.fill('#geo-search', 'colombia');
  await page.press('#geo-search', 'Enter');
  const panel = page.locator('#geo-panel');
  await expect(panel.locator('h3').first()).toHaveText('Colombia');
  for (const id of ['audience', 'seen', 'competition', 'knowledge', 'plan']) await expect(panel.locator(`#geo-sec-${id}`)).toHaveAttribute('open', '');
  await expect(panel.locator('#geo-sec-audience')).toContainText('Sin informe de audiencia por país');
  await expect(panel.locator('#geo-sec-competition')).toContainText('Es el país del canal, no el de su audiencia.');

  await panel.getByRole('button', { name: 'Ver lo más popular en Colombia' }).click();
  await expect(page.locator('#geo-status')).toContainText('Introduce tu clave');
  expect(calls).toHaveLength(0);
  await page.goto('/#discover');
  await page.fill('#key', 'FAKE-earth-test-key-000000');
  await page.check('#consent');
  await page.goto('/#globe');
  await panel.getByRole('button', { name: 'Ver lo más popular en Colombia' }).click();
  const box = panel.locator('#geo-popular');
  await expect(box).toContainText('2 videos');
  await expect(box).toContainText('1 unidad(es) del cupo general');
  await expect(box).toContainText('Idioma de audio declarado: es (1); 1 sin idioma declarado. Duración: 1 de hasta 3 min y 1 más largos.');
  await expect(box).toContainText('Video popular uno · Canal Uno · 12.345 vistas (cifra pública de YouTube)');
  expect(calls.every(c => c.key === 'FAKE-earth-test-key-000000' && !c.url.includes('FAKE'))).toBe(true);
  const stored = await page.evaluate(() => new Promise(resolve => {
    const req = indexedDB.open('videoscope-local');
    req.onsuccess = () => { const all = req.result.transaction('records').objectStore('records').getAll(); all.onsuccess = () => resolve(JSON.stringify(all.result)); };
  }));
  expect(stored).not.toContain('Video popular uno');
});
