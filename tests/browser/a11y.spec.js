import { test, expect, devices } from '@playwright/test';
import { auditView, focusWithoutIndicator, VIEWS } from '../helpers/a11y.js';

// Automated accessibility audit of every view (partial WCAG 2.2 AA coverage; see tests/helpers/a11y.js).
const show = (page, view) => page.evaluate(v => { location.hash = v; }, view);
const video = i => ({ id: `a11yvid000${i}`, snippet: { title: `Video de prueba ${i}`, description: 'Descripción de prueba.', channelTitle: 'Canal', channelId: 'UC' + 'a'.repeat(22), publishedAt: '2026-06-01T00:00:00Z', thumbnails: {} }, statistics: { viewCount: '10', likeCount: '1', commentCount: '0' }, contentDetails: { duration: 'PT5M' } });

async function open(page, view) {
  await show(page, view);
  await expect(page.locator('body')).toHaveAttribute('data-view', view);
  if (view === 'globe' || view === 'map') await expect(page.locator('#geo-status')).toContainText('Listo');
}

async function withResults(page) {
  await page.route('https://www.googleapis.com/youtube/v3/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/search')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [0, 1].map(i => ({ id: { videoId: video(i).id } })), nextPageToken: 'P2' }) });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [video(0), video(1)] }) });
  });
  await open(page, 'discover');
  await page.fill('#key', 'FAKE-a11y-test-key-0000000000');
  await page.check('#consent');
  await page.fill('#query', 'accesibilidad');
  await page.click('#search');
  await expect(page.locator('#results .result-card')).toHaveCount(2);
}

async function auditAll(page, options) {
  const findings = {};
  for (const view of VIEWS) {
    await open(page, view);
    const found = await auditView(page, options);
    if (found.length) findings[view] = found;
  }
  return findings;
}

for (const theme of ['light', 'dark']) {
  test(`todas las vistas, tema ${theme === 'light' ? 'claro' : 'oscuro'}: nombres, contraste, encabezados, ids y desbordes`, async ({ page }) => {
    await page.goto('/#overview');
    await page.selectOption('#theme', theme);
    await withResults(page);
    expect(await auditAll(page)).toEqual({});
  });
}

test('teclado: cada elemento alcanzado con Tab muestra el foco, en todas las vistas', async ({ page }) => {
  await page.goto('/#overview');
  await withResults(page);
  const missing = {};
  for (const view of VIEWS) {
    await open(page, view);
    const found = await focusWithoutIndicator(page, 60);
    if (found.length) missing[view] = found;
  }
  expect(missing).toEqual({});
});

test('saltar al contenido enfoca el contenido principal sin cambiar de vista', async ({ page }) => {
  await page.goto('/#discover');
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip-link')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'discover');
  await expect(page).toHaveURL(/#discover$/);
});

test('al cambiar de vista, el foco pasa al título de la nueva vista', async ({ page }) => {
  await page.goto('/#overview');
  // «Investigación» is inside the «Explorar» group: closed by default, opened with the keyboard.
  await expect(page.locator('.sidebar nav a[href="#research"]')).toBeHidden();
  await page.locator('#nav-explore > summary').focus();
  await page.keyboard.press('Enter');
  await page.locator('.sidebar nav a[href="#research"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#view-title')).toHaveText('Investigación');
  await expect(page.locator('#view-title')).toBeFocused();
  await expect(page.locator('.sidebar nav a[href="#research"]')).toHaveAttribute('aria-current', 'page');
  // The next Tab continues inside the view, not back in the menu.
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => Boolean(document.activeElement.closest('main')))).toBe(true);
});

for (const scheme of ['dark', 'light']) {
  test(`tema «Automático» sigue al sistema (${scheme})`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: scheme, serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:4173/#discover');
    await expect(page.locator('#theme')).toHaveValue('system');
    await expect(page.locator('body')).toHaveAttribute('data-theme', scheme);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe(scheme === 'dark' ? 'rgb(16, 24, 39)' : 'rgb(244, 246, 250)');
    expect(await page.evaluate(() => document.documentElement.style.colorScheme)).toBe(scheme);
    await context.close();
  });
}

const { defaultBrowserType, ...pixel } = devices['Pixel 5'];
test.describe('móvil', () => {
  test.use(pixel);
  test('todas las vistas en Pixel 5: objetivos de al menos 24 px, contraste y sin desbordes', async ({ page }) => {
    await page.goto('/#overview');
    await withResults(page);
    expect(await auditAll(page, { targets: true })).toEqual({});
  });
});
