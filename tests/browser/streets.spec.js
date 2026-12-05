import { test, expect } from '@playwright/test';
import { auditView } from '../helpers/a11y.js';
import { centrePixel, globeEngine, globeSurface, openGeoDrawer, streetsMap } from '../helpers/geo.js';

// «Calles» with synthetic providers: a minimal style (background and an empty vector source) answered by the test.
// No request reaches OpenFreeMap or VersaTiles. With the classic engine (project «clasico») «Calles» draws its own map;
// with MapLibre (project «maplibre») the streets go on the engine's map (0.34.0): the same checks hold for both.
const style = (host, color) => ({
  version: 8,
  sources: { calles: { type: 'vector', tiles: [`${host}/prueba/{z}/{x}/{y}.pbf`], maxzoom: 14 } },
  layers: [{ id: 'fondo', type: 'background', paint: { 'background-color': color } }, { id: 'agua', type: 'fill', source: 'calles', 'source-layer': 'water', paint: { 'fill-color': '#9ec7f3' } }]
});

async function provider(page, host, { fail = false, color = '#f8f4f0' } = {}) {
  const calls = [];
  await page.route(`${host}/**`, route => {
    const url = route.request().url(); calls.push(url);
    if (url.endsWith('.pbf')) return route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: Buffer.alloc(0) });
    if (fail) return route.fulfill({ status: 503, body: 'no disponible' });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(style(host, color)) });
  });
  return calls;
}

const near = (px, [r, g, b], tol = 18) => Math.abs(px[0] - r) <= tol && Math.abs(px[1] - g) <= tol && Math.abs(px[2] - b) <= tol;
async function openLayers(page) {
  await expect(page.locator('#geo-drawer-toggle')).toBeVisible(); // the geographic module loads on demand
  await openGeoDrawer(page);
  const filters = page.locator('#geo-drawer details.geo-filters');
  if (await filters.getAttribute('open') === null) await filters.locator('> summary').click();
}

async function chooseCountry(page, query, name) {
  await page.fill('#geo-search', query);
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-panel h3').first()).toHaveText(name);
}

test('calles: aviso antes de cargar, mapa sincronizado con el país elegido, créditos y vuelta al Mapa 2D', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const ofm = await provider(page, 'https://tiles.openfreemap.org');
  const external = [];
  page.on('request', r => { const u = new URL(r.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname)) external.push(u.host); });
  await page.goto('/#streets');
  await expect(page.locator('body')).toHaveAttribute('data-view', 'map');
  await expect(page.locator('body')).toHaveAttribute('data-basemap', 'streets');
  await expect(page.locator('#view-title')).toHaveText('Calles');
  await expect(page.locator('.sidebar nav a[href="#streets"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('[data-geo-mode="streets"]')).toHaveAttribute('aria-current', 'true');
  // Nothing is requested from the provider (nor MapLibre loaded) until the user asks.
  const notice = page.locator('#geo-streets-notice');
  await expect(notice).toContainText('ese servicio recibe tu dirección IP y la zona que miras');
  await chooseCountry(page, 'colombia', 'Colombia');
  expect(ofm).toEqual([]);
  expect(external).toEqual([]);
  // (With the classic engine MapLibre is not even loaded; the MapLibre engine already uses it, from this site.)
  if (await globeEngine(page) === 'classic') expect(await page.evaluate(() => !!document.getElementById('maplibre-css'))).toBe(false);

  await page.click('#geo-streets-load');
  await expect(page.locator('#geo-status')).toContainText('Mapa de calles de OpenFreeMap', { timeout: 20000 });
  const map = await streetsMap(page);
  await expect(map.box).toHaveAttribute('data-focus', 'geo:country:CO');
  await expect(map.canvas).toHaveAttribute('aria-label', /Mapa de calles de OpenStreetMap \(OpenFreeMap\)/);
  expect(ofm[0]).toBe('https://tiles.openfreemap.org/styles/liberty');
  expect(new Set(external)).toEqual(new Set(['tiles.openfreemap.org']));
  const credits = page.locator('#geo-stage .geo-attribution');
  await expect(credits).toContainText('Datos © colaboradores de OpenStreetMap');
  await expect(credits.getByRole('link', { name: 'Reportar un error del mapa' })).toHaveAttribute('href', 'https://www.openstreetmap.org/fixthemap');
  await expect(page.locator('#geo-canvas')).toHaveCSS('visibility', 'hidden');

  // The selection is the same everywhere: choosing another country moves the street map.
  await chooseCountry(page, 'chile', 'Chile');
  await expect(map.box).toHaveAttribute('data-focus', 'geo:country:CL');
  // The country panel's buttons keep working over the street map.
  await page.getByRole('button', { name: 'Ver en el grafo' }).click();
  await expect(page.locator('#geo-graph-toggle')).toHaveAttribute('aria-expanded', 'true');
  await page.locator('#geo-graph-toggle').click();
  expect(await auditView(page)).toEqual([]);

  // «Mapa 2D»: the Natural Earth canvas and its credits come back; «Calles» again reuses the loaded map.
  await page.click('[data-geo-mode="map"]');
  await expect(page.locator('#geo-streets')).toBeHidden();
  await expect(await globeSurface(page)).toBeVisible();
  await expect(credits).toContainText('Natural Earth 1:110m');
  const styleCalls = ofm.filter(u => u.includes('/styles/')).length;
  await page.click('[data-geo-mode="streets"]');
  await expect(map.canvas).toBeVisible();
  await expect(page.locator('#geo-streets-notice')).toHaveCount(0);
  expect(ofm.filter(u => u.includes('/styles/')).length).toBe(styleCalls);
});

test('calles: si el proveedor falla se explica, se ofrece el otro y el resto de la app sigue', async ({ page }) => {
  await provider(page, 'https://tiles.openfreemap.org', { fail: true });
  const vt = await provider(page, 'https://tiles.versatiles.org', { color: '#282725' });
  await page.goto('/#streets');
  await page.click('#geo-streets-load');
  const message = page.locator('#geo-streets-message');
  await expect(message).toContainText('No se pudo cargar el mapa de calles de OpenFreeMap (error 503)', { timeout: 20000 });
  await expect(page.locator('#geo-streets-notice').getByRole('link', { name: 'Volver al Mapa 2D' })).toHaveAttribute('href', '#map');
  await page.click('#geo-streets-other');
  await expect(page.locator('#geo-status')).toContainText('Mapa de calles de VersaTiles', { timeout: 20000 });
  expect(vt[0]).toBe('https://tiles.versatiles.org/assets/styles/colorful/style.json');
  await expect(page.locator('#geo-stage .geo-attribution')).toContainText('Mapa: VersaTiles');
  // The choice is remembered, and the globe is untouched.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('videoscope:streets')).provider)).toBe('versatiles');
  await page.click('[data-geo-mode="globe"]');
  await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
  await expect(await globeSurface(page)).toBeVisible();
});

test('calles: «Cargar sin preguntar» y cambio de estilo desde «Capas, vista y lugares»', async ({ page }) => {
  const ofm = await provider(page, 'https://tiles.openfreemap.org');
  await page.goto('/#streets');
  await page.check('#geo-streets-auto');
  await page.reload();
  // Loads by itself after the reload, without the notice's button.
  await expect(page.locator('#geo-status')).toContainText('Mapa de calles de OpenFreeMap', { timeout: 20000 });
  await page.click('#geo-drawer-toggle');
  await expect(page.locator('#geo-streets-options')).toBeVisible();
  await page.selectOption('#geo-streets-style', 'oscuro');
  await expect(page.locator('#geo-status')).toContainText('estilo «Oscuro»', { timeout: 20000 });
  expect(ofm.filter(u => u.includes('/styles/'))).toEqual(['https://tiles.openfreemap.org/styles/liberty', 'https://tiles.openfreemap.org/styles/dark']);
  await page.uncheck('#geo-streets-auto-pref');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('videoscope:streets')))).toEqual({ provider: 'openfreemap', style: 'oscuro', auto: false });
  // The options exist only in «Calles».
  await page.click('[data-geo-mode="map"]');
  await expect(page.locator('#geo-streets-options')).toBeHidden();
});

test('calles en móvil: el aviso y el mapa caben sin desbordes y pasan la auditoría de accesibilidad', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await provider(page, 'https://tiles.openfreemap.org');
  await page.goto('/#streets');
  const notice = page.locator('#geo-streets-notice');
  await expect(notice).toBeVisible();
  const box = await notice.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await auditView(page)).toEqual([]);
  await page.click('#geo-streets-load');
  await expect(page.locator('#geo-status')).toContainText('Mapa de calles de OpenFreeMap', { timeout: 20000 });
  await expect((await streetsMap(page)).canvas).toBeVisible();
  expect(await auditView(page)).toEqual([]);
});

test('capa «Calles de OpenStreetMap» en el globo: sólo con MapLibre, nada se pide hasta activarla, créditos, y «Calles» ya no pregunta', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const ofm = await provider(page, 'https://tiles.openfreemap.org', { color: '#123456' });
  await page.goto('/#globe');
  const surface = await globeSurface(page);
  await openLayers(page);
  const layer = page.locator('#geo-streets-layer');
  if (await globeEngine(page) === 'classic') {
    // The classic canvas cannot draw the provider's map: the layer says where to find the streets.
    await expect(layer).toBeDisabled();
    await expect(page.locator('#geo-streets-layer-note')).toContainText('Necesita el motor MapLibre (WebGL). Con el motor clásico, usa la vista «Calles».');
    expect(ofm).toEqual([]);
    return;
  }
  await expect(layer).not.toBeChecked();
  await expect(page.locator('#geo-streets-layer-note')).toContainText('se descargan de OpenFreeMap, que recibe tu IP y la zona que miras');
  expect(ofm).toEqual([]);
  await layer.check();
  await expect(page.locator('#geo-status')).toContainText('Mapa de calles de OpenFreeMap', { timeout: 20000 });
  expect(ofm[0]).toBe('https://tiles.openfreemap.org/styles/liberty');
  const credits = page.locator('#geo-stage .geo-attribution');
  await expect(credits).toContainText('Datos © colaboradores de OpenStreetMap');
  await expect(credits.getByRole('link', { name: 'Reportar un error del mapa' })).toHaveAttribute('href', 'https://www.openstreetmap.org/fixthemap');
  await expect(surface).toHaveAttribute('aria-label', /^Mapa de calles de OpenStreetMap \(OpenFreeMap\) sobre el Globo/);
  await page.locator('#geo-drawer-toggle').click();
  // The provider's ground (the synthetic style's background) shows through the countries without relations.
  await expect.poll(async () => near(await centrePixel(page), [0x12, 0x34, 0x56])).toBe(true);
  // «Calles» is the same map: already accepted, it does not ask again nor download the style again.
  await page.click('[data-geo-mode="streets"]');
  await expect(page.locator('#geo-streets-notice')).toHaveCount(0);
  await expect(surface).toHaveAttribute('aria-label', /sobre el Mapa 2D/);
  await expect(page.locator('[data-geo-mode="streets"]')).toHaveAttribute('aria-current', 'true');
  expect(ofm.filter(u => u.includes('/styles/'))).toHaveLength(1);
  // Off: the globe as before, with its own credits.
  await page.click('[data-geo-mode="globe"]');
  await openLayers(page);
  await layer.uncheck();
  await page.locator('#geo-drawer-toggle').click();
  await expect(credits).toContainText('Natural Earth 1:110m');
  await expect(surface).toHaveAttribute('aria-label', /^Globo de lugares \(motor MapLibre\)/);
  await expect.poll(async () => near(await centrePixel(page), [0x12, 0x34, 0x56])).toBe(false);
  expect(await auditView(page)).toEqual([]);
});
