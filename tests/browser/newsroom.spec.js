import { test, expect } from '@playwright/test';

const rss = '<rss version="2.0"><channel><title>Fuente local</title><item><title>Noticia de prueba local</title><link>https://example.org/noticia/1</link><description>Resumen de laboratorio.</description><pubDate>Wed, 02 Dec 2026 12:00:00 GMT</pubDate></item></channel></rss>';

test('importa RSS local, crea ficha editorial y conserva proyecto y ficha en IndexedDB', async ({ page }) => {
  await page.goto('/#workspace');
  await expect(page.getByRole('heading', { name: 'Radar de noticias' })).toBeVisible();
  await expect(page.locator('#workspace-status')).toContainText('Almacenamiento local listo');
  await page.locator('#project-title').fill('Proyecto persistente E2E');
  await page.locator('#project-form button[type=submit]').click();
  await expect(page.locator('#projects-list')).toContainText('Proyecto persistente E2E');
  await page.locator('#feed-file').setInputFiles({ name: 'pilot.rss', mimeType: 'application/rss+xml', buffer: Buffer.from(rss) });
  await page.locator('#feed-file-form button[type=submit]').click();
  await expect(page.locator('#feed-status')).toContainText('Archivo leído localmente: 1 noticias');
  const feedItem = page.locator('#feed-results .feed-item');
  await expect(feedItem).toHaveCount(1);
  await expect(feedItem.locator('a')).toHaveAttribute('href', 'https://example.org/noticia/1');
  await feedItem.getByRole('button', { name: 'Crear ficha editorial' }).click();
  await expect(page.locator('#editorial-items')).toContainText('Noticia de prueba local');
  await page.locator('#editorial-items').getByLabel('Incluir en emisión').check();
  await page.locator('#export-rundown').click();
  await expect(page.locator('#editorial-status')).toContainText('1 noticias seleccionadas');
  await page.reload();
  await expect(page.locator('#projects-list')).toContainText('Proyecto persistente E2E');
  await expect(page.locator('#editorial-items')).toContainText('Noticia de prueba local');
});

test('OPML importa referencias remotas pausadas y permite exportar', async ({ page }) => {
  await page.goto('/#workspace');
  const opml = '<?xml version="1.0"?><opml version="2.0"><body><outline text="Fuente externa" xmlUrl="https://example.org/rss.xml" type="rss"/></body></opml>';
  await page.locator('#opml-file').setInputFiles({ name: 'sources.opml', mimeType: 'text/xml', buffer: Buffer.from(opml) });
  await expect(page.locator('#feed-status')).toContainText('guardadas localmente y pausadas');
  await expect(page.locator('#source-directory')).toContainText('Fuente externa');
  await expect(page.locator('#source-directory').getByRole('button', { name: 'Leer fuente' })).toBeDisabled();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#opml-export').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('videoscope-fuentes.opml');
});

test('CSP mantiene solo el host piloto y deniega otros dominios antes de fetch', async ({ page }) => {
  await page.goto('/#workspace');
  const violations = [];
  page.on('console', message => { if (message.type() === 'error') violations.push(message.text()); });
  await page.locator('#feed-url').fill('https://news.example/rss.xml');
  await page.locator('#feed-url-form button[type=submit]').click();
  await expect(page.locator('#feed-status')).toContainText('no está autorizado');
  await expect(page.locator('#feed-status')).toContainText('importación local');
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(policy).toContain('https://feeds.elpais.com');
  expect(policy).not.toMatch(/connect-src[^;]*\shttps:(?:\s|;|$)/);
});
