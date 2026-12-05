import { test, expect } from '@playwright/test';
import { auditView } from '../helpers/a11y.js';
import { centrePixel, globeSurface, openGeoDrawer, surfacePixel } from '../helpers/geo.js';

// MapLibre engine of the Globe and the Map 2D (0.32.0). The research marked [PRUEBA] is synthetic and exists only in
// this test; the borders and the relief are the real Natural Earth data of this site.
const T = '2026-12-01T10:00:00Z';
const SEED = { format: 'videoscope-workspace', version: 1, exportedAt: T, records: [
  { id: 'prueba-cafe', type: 'research', title: '[PRUEBA] Café de origen', status: 'abierta', terms: [], examples: [], channels: [], evidence: [],
    places: [{ key: 'geo:country:CO', relation: 'tema', note: '[PRUEBA] Trata del café de Colombia', at: T, by: 'usuario' }], createdAt: T, updatedAt: T }
] };
const near = (px, [r, g, b], tol = 18) => Math.abs(px[0] - r) <= tol && Math.abs(px[1] - g) <= tol && Math.abs(px[2] - b) <= tol;

async function seed(page) {
  page.on('dialog', d => d.accept());
  await page.goto('/#workspace');
  await page.setInputFiles('#backup-file', { name: 'prueba.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(SEED)) });
  await page.check('#backup-replace-confirm');
  await page.click('#backup-import');
  await expect(page.locator('#backup-status')).toContainText('Respaldo restaurado');
}

test('motor MapLibre: se elige en «Vista», se recuerda y dibuja nuestra base sin pedir nada fuera del sitio', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => requests.push(r.url()));
  await seed(page);
  await page.goto('/#globe');
  await expect(page.locator('#geo-status')).toContainText('Listo');
  // Default: the classic engine, and MapLibre is not even downloaded.
  await openGeoDrawer(page);
  await expect(page.locator('#geo-engine')).toHaveValue('classic');
  await expect(page.locator('#geo-engine-note')).toContainText('sin WebGL');
  expect(requests.some(u => u.includes('/vendor/maplibre/'))).toBe(false);

  await page.selectOption('#geo-engine', 'gl');
  await expect(page.locator('#geo-engine-note')).toContainText('Aún no dibuja las conexiones, los puntos ni las burbujas');
  const surface = await globeSurface(page);
  await expect(surface).toBeVisible();
  await expect(page.locator('#geo')).toHaveAttribute('data-engine', 'gl');
  await expect(page.locator('#geo-gl')).toHaveAttribute('data-projection', 'globe');
  await expect(page.locator('#geo-canvas')).toHaveCSS('visibility', 'hidden');
  await expect(surface).toHaveAttribute('aria-label', /Globo de lugares \(motor MapLibre\).*Intro: seleccionar el país del centro/);
  // Only this site: MapLibre, its worker and our data; no tiles, fonts or third-party services.
  expect(requests.filter(u => !u.startsWith('http://127.0.0.1:4173/'))).toEqual([]);
  expect(requests).toContain('http://127.0.0.1:4173/vendor/maplibre/maplibre-gl-worker.js');

  // Same selection as everywhere: the search selects and centres the country, drawn in the selection colour.
  await page.click('#geo-drawer-toggle');
  await page.fill('#geo-search', 'colombia');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Colombia');
  await expect(page.locator('#geo-gl')).toHaveAttribute('data-focus', 'geo:country:CO');
  await expect.poll(async () => near(await centrePixel(page), [244, 162, 97])).toBe(true);
  // Without the selection, Colombia keeps the dossier colour (the research associated with it).
  await page.locator('#geo-panel').getByRole('button', { name: /Cerrar/ }).click();
  await surface.focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Elige un lugar');
  await expect.poll(async () => near(await centrePixel(page), [42, 157, 143])).toBe(true);

  // A click on the country selects it; a click outside the globe clears the selection, as on the classic globe.
  const box = await surface.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('#geo-hover')).toHaveText('Colombia · 1 en expediente · 0 señales');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('#geo-status')).toContainText('Seleccionado: Colombia · 1 en el expediente');
  await page.locator('#geo-panel').getByRole('button', { name: /Cerrar/ }).click();
  await page.click('#geo-reset');
  await page.mouse.click(box.x + 30, box.y + box.height - 60);
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Elige un lugar');

  // Relief: the same Natural Earth image of this site, under the countries.
  const before = await centrePixel(page);
  await openGeoDrawer(page);
  await page.check('#geo-relief');
  await expect(page.locator('#geo-status')).toContainText('Relieve cargado');
  await expect.poll(async () => JSON.stringify(await centrePixel(page))).not.toBe(JSON.stringify(before));
  await page.check('#geo-daynight');
  await expect(page.locator('#geo-legend')).toContainText('Noche ahora, aproximada');

  // Map 2D: the same engine in Mercator, with the selection kept.
  await page.fill('#geo-search', 'chile');
  await page.press('#geo-search', 'Enter');
  await page.click('[data-geo-mode="map"]');
  await expect(page.locator('#geo-gl')).toHaveAttribute('data-projection', 'mercator');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Chile');
  await expect(surface).toHaveAttribute('aria-label', /Mapa de lugares \(motor MapLibre\)/);
  expect(requests.filter(u => !u.startsWith('http://127.0.0.1:4173/'))).toEqual([]);

  // Remembered on this device; back to the classic engine, which draws again.
  await page.reload();
  await expect(await globeSurface(page)).toBeVisible();
  await openGeoDrawer(page);
  await expect(page.locator('#geo-engine')).toHaveValue('gl');
  await page.selectOption('#geo-engine', 'classic');
  await expect(page.locator('#geo-gl')).toBeHidden();
  await expect(page.locator('#geo-canvas')).toHaveCSS('visibility', 'visible');
  expect(await page.evaluate(() => localStorage.getItem('videoscope:globe-engine'))).toBe('classic');
  expect(errors).toEqual([]);
});

test('motor MapLibre sin WebGL: vuelve solo al globo clásico, lo explica y todo sigue funcionando', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('videoscope:globe-engine', 'gl');
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl/i.test(type) ? null : original.call(this, type, ...rest); };
  });
  await page.goto('/#globe');
  await expect(page.locator('#geo-status')).toContainText('WebGL');
  await expect(page.locator('#geo-status')).toContainText('Se muestra el motor clásico');
  await expect(page.locator('#geo-canvas')).toBeVisible();
  await expect(page.locator('#geo-canvas')).toHaveCSS('visibility', 'visible');
  await expect(page.locator('#geo-gl')).toBeHidden();
  await openGeoDrawer(page);
  await expect(page.locator('#geo-engine-note')).toContainText('No se pudo usar MapLibre');
  // The choice is kept (another browser of this device may have WebGL); the globe works with the classic engine.
  expect(await page.evaluate(() => localStorage.getItem('videoscope:globe-engine'))).toBe('gl');
  await page.fill('#geo-search', 'colombia');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Colombia');
});

test('motor MapLibre: si su programa no se puede descargar, el globo clásico sigue', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('videoscope:globe-engine', 'gl'));
  await page.route('**/vendor/maplibre/maplibre-gl.js', route => route.fulfill({ status: 404, body: 'no' }));
  await page.goto('/#map');
  await expect(page.locator('#geo-status')).toContainText('No se pudo cargar MapLibre desde este sitio');
  await expect(page.locator('#geo-canvas')).toBeVisible();
  await expect(page.locator('#geo-gl')).toBeHidden();
});

test('motor MapLibre en móvil: cabe, se maneja con los botones y pasa la auditoría de accesibilidad', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('videoscope:globe-engine', 'gl'));
  await page.goto('/#globe');
  const surface = await globeSurface(page);
  const box = await surface.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  // A corner of the view is space around the globe; zooming in twice brings the globe there.
  const corner = () => surfacePixel(page, 0.03, 0.03);
  const before = await corner();
  await page.click('#geo-zoom-in');
  await page.click('#geo-zoom-in');
  await expect.poll(async () => JSON.stringify(await corner())).not.toBe(JSON.stringify(before));
  await page.click('#geo-reset');
  expect(await auditView(page)).toEqual([]);
  await page.click('[data-geo-mode="map"]');
  await expect(page.locator('#geo-gl')).toHaveAttribute('data-projection', 'mercator');
  expect(await auditView(page)).toEqual([]);
});
