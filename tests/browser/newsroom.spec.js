import { test, expect } from '@playwright/test';

test('radar guarda fuente y ficha editorial local y exporta escaleta', async ({ page }) => {
  page.on('pageerror', error => console.log(`PAGEERROR: ${error.message}`));
  page.on('console', message => { if (message.type() === 'error') console.log(`CONSOLE: ${message.text()}`); });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Radar de noticias' })).toBeVisible();
  await expect(page.locator('#workspace-status')).toContainText('Almacenamiento local listo');
  await page.getByLabel('Nombre de la fuente').fill('Fuente de prueba');
  await page.getByLabel('URL RSS / Atom').fill('https://news.example/feed.xml');
  console.log(`FORM_VALIDITY: ${await page.locator('#source-directory-form').evaluate(form => `${form.checkValidity()} ${[...form.elements].map(element => `${element.id}:${element.validity?.valid}`).join(',')}`)}`);
  await page.getByRole('button', { name: 'Guardar en directorio' }).click();
  await expect(page.locator('#feed-status')).toContainText('Fuente guardada localmente.');
  await expect(page.locator('#source-directory')).toContainText('Fuente de prueba');

  await page.route('https://news.example/feed.xml', route => route.fulfill({
    status: 200,
    contentType: 'application/rss+xml',
    body: '<rss version="2.0"><channel><title>Fuente de prueba</title><item><title>Noticia de prueba</title><link>https://news.example/noticia/1</link><description>Resumen simulado para pruebas.</description><pubDate>Wed, 02 Dec 2026 12:00:00 GMT</pubDate></item></channel></rss>'
  }));
  await page.getByRole('button', { name: 'Leer fuente' }).click();
  await expect(page.getByRole('link', { name: 'Noticia de prueba' })).toBeVisible();
  await page.getByRole('button', { name: 'Crear ficha editorial' }).click();
  await expect(page.locator('#editorial-items')).toContainText('Noticia de prueba');
  await page.locator('#editorial-items').getByLabel('Incluir en emisión').check();
  await page.locator('#export-rundown').click();
  await expect(page.locator('#editorial-status')).toContainText('1 noticias seleccionadas');
});
