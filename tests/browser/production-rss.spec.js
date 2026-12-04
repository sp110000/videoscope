import { test, expect } from '@playwright/test';

test('dominio productivo instala el shell PWA y lee el piloto CORS real de EL PAÍS', async ({ page }) => {
  const violations = [];
  page.on('console', message => { if (message.type() === 'error') violations.push(message.text()); });
  await page.goto('/#workspace');
  await expect(page.locator('#workspace-status')).toContainText('Almacenamiento local listo');
  const manifestHref = await page.locator('link[rel=manifest]').getAttribute('href');
  const manifest = await page.evaluate(async href => (await (await fetch(href)).json()), manifestHref);
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.some(icon => icon.sizes.includes('192x192'))).toBeTruthy();
  expect(manifest.icons.some(icon => icon.sizes.includes('512x512'))).toBeTruthy();
  await page.waitForFunction(() => navigator.serviceWorker?.controller);
  const swState = await page.evaluate(async () => {
    const registrations = await navigator.serviceWorker.getRegistrations();
    const keys = await caches.keys();
    return { count: registrations.length, keys };
  });
  expect(swState.count).toBeGreaterThan(0);
  expect(swState.keys.some(key => key.startsWith('videoscope-shell-v'))).toBeTruthy();
  await page.locator('#feed-url').fill('https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/america-colombia/portada');
  await page.locator('#feed-url-form button[type=submit]').click();
  await expect(page.locator('#feed-status')).toContainText(/noticias recibidas|CORS|no está disponible/, { timeout: 30_000 });
  const status = await page.locator('#feed-status').textContent();
  expect(status).not.toContain('no está autorizado');
  if (status.includes('no está disponible') || status.includes('CORS')) throw new Error(`Falló lectura CORS real de EL PAÍS: ${status}`);
  await expect(page.locator('#feed-results .feed-item').first()).toBeVisible();
  expect(violations.filter(message => /feeds\.elpais\.com/.test(message))).toEqual([]);
  await page.locator('#feed-url').fill('https://news.example.invalid/rss.xml');
  await page.locator('#feed-url-form button[type=submit]').click();
  await expect(page.locator('#feed-status')).toContainText('no está autorizado');
});
