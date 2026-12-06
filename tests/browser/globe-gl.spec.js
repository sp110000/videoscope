import { test, expect } from '@playwright/test';
import { crc32, deflateSync } from 'node:zlib';
import { auditView } from '../helpers/a11y.js';
import { centrePixel, globeSurface, openGeoDrawer, surfacePixel } from '../helpers/geo.js';

// MapLibre engine of the Globe and the Map 2D (0.32.0; main engine through «Automático» since 0.33.0). The records
// marked [PRUEBA] are synthetic and exist only in this test; the borders and the relief are the real Natural Earth data.
const T = '2026-12-01T10:00:00Z';
const SEED = { format: 'videoscope-workspace', version: 1, exportedAt: T, records: [
  { id: 'prueba-cafe', type: 'research', title: '[PRUEBA] Café de origen', status: 'abierta', terms: [], examples: [], channels: [], evidence: [],
    places: [{ key: 'geo:country:CO', relation: 'tema', note: '[PRUEBA] Trata del café de Colombia', at: T, by: 'usuario' }], createdAt: T, updatedAt: T }
] };
// Two places in the dossier (a connection between them) and two places only mentioned in a text (signals).
const SEED2 = { format: 'videoscope-workspace', version: 1, exportedAt: T, records: [
  { id: 'prueba-cafe', type: 'research', title: '[PRUEBA] Café de origen', status: 'abierta', terms: [], examples: [], channels: [], evidence: [],
    places: [{ key: 'geo:country:CO', relation: 'tema', note: '[PRUEBA] Café de Colombia', at: T, by: 'usuario' }, { key: 'geo:country:BR', relation: 'tema', note: '[PRUEBA] Café de Brasil', at: T, by: 'usuario' }], createdAt: T, updatedAt: T },
  { id: 'prueba-andina', type: 'research', title: '[PRUEBA] Cocina andina', status: 'abierta', terms: [], examples: [], channels: [], evidence: [],
    opportunity: '[PRUEBA] Comparar recetas de Perú y Bolivia.', createdAt: T, updatedAt: T }
] };
const near = (px, [r, g, b], tol = 18) => Math.abs(px[0] - r) <= tol && Math.abs(px[1] - g) <= tol && Math.abs(px[2] - b) <= tol;
const withEngine = (page, engine) => page.addInitScript(e => localStorage.setItem('videoscope:globe-engine', e), engine);

/** Pixels of the globe or map within `tol` of a colour, counted on a screenshot of the MapLibre canvas. */
async function countColour(page, [r, g, b], tol = 12) {
  const png = await page.locator('#geo-gl canvas.maplibregl-canvas').screenshot();
  return page.evaluate(async ([b64, rgb, t]) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - rgb[0]) <= t && Math.abs(d[i + 1] - rgb[1]) <= t && Math.abs(d[i + 2] - rgb[2]) <= t) n += 1;
    return n;
  }, [png.toString('base64'), [r, g, b], tol]);
}

async function seed(page, data = SEED) {
  page.on('dialog', d => d.accept());
  await page.goto('/#workspace');
  await page.setInputFiles('#backup-file', { name: 'prueba.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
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
  // With the classic engine chosen (this project), MapLibre is not even downloaded.
  await openGeoDrawer(page);
  await expect(page.locator('#geo-engine')).toHaveValue('classic');
  await expect(page.locator('#geo-engine-note')).toContainText('sin WebGL');
  expect(requests.some(u => u.includes('/vendor/maplibre/'))).toBe(false);

  await page.selectOption('#geo-engine', 'gl');
  await expect(page.locator('#geo-engine-note')).toContainText('MapLibre (WebGL) siempre que el navegador tenga WebGL');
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
  // (Left of the centre: the centre is Colombia's bubble.)
  const width = (await surface.boundingBox()).width;
  await expect.poll(async () => near(await surfacePixel(page, 0.5 - 30 / width, 0.5), [244, 162, 97])).toBe(true);
  await expect(page.locator('.geo-gl-label')).toHaveText(['Colombia · 1']);
  // Without the selection, Colombia keeps the dossier colour (the research associated with it).
  await page.locator('#geo-panel').getByRole('button', { name: /Cerrar/ }).click();
  await surface.focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Elige un lugar');
  // Dossier colour, for the country and for its bubble.
  await expect.poll(async () => near(await centrePixel(page), [42, 157, 143])).toBe(true);
  await expect.poll(async () => near(await surfacePixel(page, 0.5 - 30 / width, 0.5), [42, 157, 143])).toBe(true);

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

test('motor MapLibre: conexiones, burbujas y números como en el globo clásico, y las capas los quitan', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEngine(page, 'gl');
  await seed(page, SEED2);
  await page.goto('/#globe');
  const surface = await globeSurface(page);
  await expect(page.locator('#geo-status')).toContainText('Listo: 177 países y territorios. 4 con relaciones.');
  // Home view: no numbers yet (as on the classic globe, they appear from 1.4×); the Colombia–Brazil connection is drawn.
  await expect(page.locator('.geo-gl-label')).toHaveCount(0);
  await expect.poll(() => countColour(page, [233, 196, 106])).toBeGreaterThan(30);
  // Layers: without «Conexiones entre lugares» the connection disappears; it comes back with it.
  await openGeoDrawer(page);
  await page.locator('#geo-drawer details.geo-filters > summary').click();
  await page.locator('#geo-layers').getByLabel('Conexiones entre lugares').uncheck();
  await page.locator('#geo-drawer-toggle').click();
  await expect.poll(() => countColour(page, [233, 196, 106])).toBe(0);
  await openGeoDrawer(page);
  await page.locator('#geo-layers').getByLabel('Conexiones entre lugares').check();
  await expect.poll(() => countColour(page, [233, 196, 106])).toBeGreaterThan(30);
  await page.locator('#geo-drawer-toggle').click();
  // Zoomed in: the number of relations next to each bubble.
  await page.click('#geo-zoom-in');
  await expect(page.locator('.geo-gl-label')).toHaveText(['1', '1', '1', '1']);
  // The bubble of a place with signals only, at its label point, over the selected country.
  await page.fill('#geo-search', 'peru');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-gl')).toHaveAttribute('data-focus', 'geo:country:PE');
  const label = page.locator('.geo-gl-label', { hasText: 'Perú · 1' });
  await expect(label).toHaveCount(1);
  await page.waitForTimeout(900); // focus animation (650 ms)
  const [l, s] = [await label.boundingBox(), await surface.boundingBox()];
  // The label starts 3 px right of a bubble of radius 6 (one relation): its centre is 9 px to the left.
  await expect.poll(async () => near(await surfacePixel(page, (l.x - 9 - s.x) / s.width, (l.y + l.height / 2 - s.y) / s.height), [123, 129, 190])).toBe(true);
});

test('motor «Automático» (predeterminado): MapLibre si el navegador dibuja WebGL con aceleración', async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } }); // no saved choice
  const page = await context.newPage();
  const requests = [];
  page.on('request', r => requests.push(r.url()));
  await page.goto('/#globe');
  await expect(await globeSurface(page)).toBeVisible();
  await openGeoDrawer(page);
  await expect(page.locator('#geo-engine')).toHaveValue('auto');
  await expect(page.locator('#geo-engine-note')).toContainText('Ahora: MapLibre.');
  expect(await page.evaluate(() => localStorage.getItem('videoscope:globe-engine'))).toBeNull();
  expect(requests.filter(u => !u.startsWith('http://127.0.0.1:4173/'))).toEqual([]);
  await context.close();
});

test('motor «Automático» sin WebGL acelerado: el clásico, sin alarma ni descargas, y MapLibre se puede forzar', async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  // This browser answers as one that would draw WebGL by software.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, opts, ...rest) { return /webgl/i.test(type) && opts?.failIfMajorPerformanceCaveat ? null : original.call(this, type, opts, ...rest); };
  });
  const requests = [];
  page.on('request', r => requests.push(r.url()));
  await page.goto('/#globe');
  await expect(page.locator('#geo-status')).toContainText('Listo: 177 países y territorios');
  await expect(page.locator('#geo-status')).not.toHaveClass(/error/);
  await expect(page.locator('#geo-canvas')).toHaveCSS('visibility', 'visible');
  await expect(page.locator('#geo-gl')).toBeHidden();
  expect(requests.some(u => u.includes('/vendor/maplibre/'))).toBe(false);
  await openGeoDrawer(page);
  await expect(page.locator('#geo-engine-note')).toContainText('Automático: se usa el clásico. Este navegador no dibuja WebGL con aceleración');
  await expect(page.locator('#geo-engine-note')).not.toHaveClass(/error/);
  // Chosen explicitly, MapLibre works even without acceleration.
  await page.selectOption('#geo-engine', 'gl');
  await expect(page.locator('#geo-gl')).toHaveAttribute('data-ready', '', { timeout: 20000 });
  await expect(page.locator('#geo')).toHaveAttribute('data-engine', 'gl');
  await context.close();
});

test('cambiar de motor conserva la vista: el país del centro sigue siendo el mismo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEngine(page, 'gl');
  await page.goto('/#globe');
  const gl = await globeSurface(page);
  await page.fill('#geo-search', 'japon');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-gl')).toHaveAttribute('data-focus', 'geo:country:JP');
  await page.waitForTimeout(900);
  await gl.focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Elige un lugar');
  // To the classic engine: Intro selects the country at the centre, Japan.
  await openGeoDrawer(page);
  await page.selectOption('#geo-engine', 'classic');
  await expect(page.locator('#geo-canvas')).toHaveCSS('visibility', 'visible');
  await page.locator('#geo-canvas').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#geo-status')).toContainText('Seleccionado: Japón');
  await page.keyboard.press('Escape');
  // And back to MapLibre, from the classic view.
  await openGeoDrawer(page);
  await page.selectOption('#geo-engine', 'gl');
  await expect(page.locator('#geo')).toHaveAttribute('data-engine', 'gl');
  await gl.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#geo-status')).toContainText('Seleccionado: Japón');
  // Announced like the classic canvas.
  await expect(gl).toHaveAttribute('role', 'application');
  await expect(gl).toHaveAttribute('aria-roledescription', 'globo interactivo');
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

// Departments, states and provinces (Natural Earth 1:10m Admin 1, served by this site): the same in both engines.
for (const engine of ['classic', 'gl']) {
  test(`departamentos, estados y provincias del país elegido (motor ${engine === 'gl' ? 'MapLibre' : 'clásico'}): de este sitio y sólo al elegir un país`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await withEngine(page, engine);
    const requests = [];
    page.on('request', r => requests.push(new URL(r.url())));
    await page.goto('/#globe');
    const surface = await globeSurface(page);
    await expect(page.locator('#geo-status')).toContainText('Listo');
    expect(requests.some(u => u.pathname.includes('/data/regions/'))).toBe(false);
    await page.fill('#geo-search', 'colombia');
    await page.press('#geo-search', 'Enter');
    await expect.poll(() => requests.filter(u => u.pathname.includes('/data/regions/')).map(u => u.pathname.split('/').pop())).toEqual(['index.json', 'CO.json']);
    expect(requests.every(u => u.hostname === '127.0.0.1')).toBe(true);
    await page.waitForTimeout(900); // focus animation
    // Colombia's label point, now in the centre, is in Meta.
    const box = await surface.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('#geo-hover')).toHaveText('Colombia · sin relaciones con los filtros actuales · división: Meta');
    if (engine === 'gl') await expect(page.locator('.geo-gl-division').first()).toBeVisible();
    // The country panel does not cover the zoom buttons (needed to get down to the streets).
    const panel = await page.locator('#geo-panel').boundingBox(), zoom = await page.locator('.geo-zoom').boundingBox();
    expect(zoom.x + zoom.width).toBeLessThanOrEqual(panel.x);
    // The layer can be turned off in «☰ Capas».
    await openGeoDrawer(page);
    await page.locator('#geo-drawer details.geo-filters > summary').click();
    await page.locator('#geo-layers').getByLabel('Departamentos, estados y provincias del país elegido').uncheck();
    await page.locator('#geo-drawer-toggle').click();
    await page.mouse.move(box.x + box.width / 2 + 3, box.y + box.height / 2 + 3);
    await expect(page.locator('#geo-hover')).toHaveText('Colombia · sin relaciones con los filtros actuales');
    if (engine === 'gl') await expect(page.locator('.geo-gl-division')).toHaveCount(0);
    expect(await auditView(page)).toEqual([]);
  });
}

// ---------- detailed relief (0.35.0): Mapterhorn heights answered by the test, never the real service ----------
/** A 512 px Terrarium PNG (what MapLibre decodes; Mapterhorn serves WebP) with the height `metres(x, y)`. */
function terrarium(metres) {
  const w = 512, row = w * 3 + 1, raw = Buffer.alloc(row * w);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const v = Math.round((metres(x, y) + 32768) * 256);
    raw.set([(v >> 16) & 255, (v >> 8) & 255, v & 255], y * row + 1 + x * 3);
  }
  const chunk = (type, data) => {
    const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, 'latin1');
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(w, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
async function mapterhorn(page, metres) {
  const calls = [], body = terrarium(metres);
  await page.route('https://tiles.mapterhorn.com/**', route => { calls.push(route.request().url()); return route.fulfill({ contentType: 'image/png', body }); });
  return calls;
}
async function openVista(page) {
  await expect(page.locator('#geo-drawer-toggle')).toBeVisible();
  await openGeoDrawer(page);
}

test('relieve detallado (MapLibre): nada se pide a Mapterhorn hasta activarlo; color por altura, créditos y vuelta al relieve básico', async ({ page }) => {
  test.setTimeout(120_000); // (software WebGL in the CI)
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEngine(page, 'gl');
  const csp = [];
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  const calls = await mapterhorn(page, () => 3000); // flat, at 3000 m: only the colour of that height, no shade
  await page.goto('/#globe');
  const surface = await globeSurface(page);
  await expect(page.locator('#geo-status')).toContainText('Listo');
  await openVista(page);
  const detail = page.locator('#geo-relief-detail');
  await expect(detail).not.toBeChecked();
  await expect(detail).toBeEnabled();
  await expect(page.locator('#geo-relief-detail-note')).toContainText('se descargan de Mapterhorn (gratis, sin clave, de código abierto), que recibe tu IP y la zona que miras');
  expect(calls).toEqual([]);
  await detail.check();
  await expect(page.locator('#geo-relief')).toBeChecked(); // the basic relief comes with it (and stays under it)
  await page.locator('#geo-drawer-toggle').click();
  await expect.poll(() => calls.length).toBeGreaterThan(0);
  for (const url of calls) {
    const m = url.match(/^https:\/\/tiles\.mapterhorn\.com\/(\d+)\/\d+\/\d+\.webp$/);
    expect(m, url).toBeTruthy();
    expect(Number(m[1])).toBeLessThanOrEqual(12);
  }
  const credits = page.locator('#geo-stage .geo-attribution');
  await expect(credits.getByRole('link', { name: 'Relieve detallado: Mapterhorn (fuentes de las alturas)' })).toHaveAttribute('href', 'https://mapterhorn.com/attribution');
  await expect(credits).toContainText('Natural Earth');
  // 3000 m is between #a58a72 (2800 m) and #bdb3aa (3800 m): about rgb(170, 146, 125). (Off the centre: no grid line.)
  // (Up to 30 s: the CI's software WebGL can be slow to draw the heights.)
  await expect.poll(async () => near(await surfacePixel(page, 0.53, 0.46), [170, 146, 125], 20), { timeout: 30_000 }).toBe(true);
  // Turning the relief off turns the detailed one off too: the globe as before, with its own credits.
  await openVista(page);
  await page.locator('#geo-relief').uncheck();
  await expect(detail).not.toBeChecked();
  await page.locator('#geo-drawer-toggle').click();
  await expect(credits).toContainText('Natural Earth 1:110m');
  await expect.poll(async () => near(await surfacePixel(page, 0.53, 0.46), [170, 146, 125], 20), { timeout: 30_000 }).toBe(false);
  expect(csp).toEqual([]);
  await expect(surface).toBeVisible();
  expect(await auditView(page)).toEqual([]);
});

test('relieve detallado sobre el mapa de calles: sombrea las laderas por encima del suelo del proveedor', async ({ page }) => {
  test.setTimeout(120_000); // (software WebGL in the CI: streets and heights are slow to draw)
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEngine(page, 'gl');
  // A synthetic street map whose ground is #123456, and a slope (heights growing east): its shade must show over it.
  await page.route('https://tiles.openfreemap.org/**', route => (route.request().url().endsWith('.pbf')
    ? route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: Buffer.alloc(0) })
    : route.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 8, sources: { calles: { type: 'vector', tiles: ['https://tiles.openfreemap.org/prueba/{z}/{x}/{y}.pbf'], maxzoom: 14 } },
      layers: [{ id: 'fondo', type: 'background', paint: { 'background-color': '#123456' } }, { id: 'vias', type: 'line', source: 'calles', 'source-layer': 'transportation' }] }) })));
  const calls = await mapterhorn(page, x => x * 40);
  await page.goto('/#globe');
  await globeSurface(page);
  // The detailed relief first, then closer (each + is one zoom level with it: a slope of 40 m per height pixel is steep)…
  await openVista(page);
  await page.locator('#geo-relief-detail').check();
  await page.locator('#geo-drawer-toggle').click();
  await expect.poll(() => calls.length).toBeGreaterThan(0);
  await page.locator('#geo-gl canvas.maplibregl-canvas').focus();
  for (let i = 0; i < 7; i += 1) await page.keyboard.press('+');
  // …then the streets: the shade moves over their ground (it stayed under the street map, unseen, before this fix).
  await openVista(page);
  await page.locator('#geo-drawer details.geo-filters > summary').click();
  await page.locator('#geo-streets-layer').check();
  await expect(page.locator('#geo-status')).toContainText('Mapa de calles de OpenFreeMap', { timeout: 20000 });
  await page.locator('#geo-drawer-toggle').click();
  await page.waitForTimeout(1500);
  const px = await centrePixel(page);
  expect(near(px, [0x12, 0x34, 0x56], 6), `centro ${px}`).toBe(false);
  // Without the detailed relief, the plain ground of the street map.
  await openVista(page);
  await page.locator('#geo-relief-detail').uncheck();
  await page.locator('#geo-drawer-toggle').click();
  await expect.poll(async () => near(await centrePixel(page), [0x12, 0x34, 0x56], 6), { timeout: 30_000 }).toBe(true);
});

test('relieve detallado con el motor clásico: desactivado, y dice por qué', async ({ page }) => {
  await withEngine(page, 'classic');
  const calls = await mapterhorn(page, () => 0);
  await page.goto('/#globe');
  await openVista(page);
  await expect(page.locator('#geo-relief-detail')).toBeDisabled();
  await expect(page.locator('#geo-relief-detail-note')).toHaveText('Necesita el motor MapLibre (WebGL).');
  await page.locator('#geo-relief').check();
  await expect(page.locator('#geo-status')).toContainText('Relieve cargado');
  expect(calls).toEqual([]);
});

// ---------- 3D terrain (0.36.0): the same Mapterhorn heights (answered by the test) lift the ground ----------
test('terreno en 3D (MapLibre): nada se pide hasta activarlo; trae el relieve detallado, inclina y gira (botón y teclado) y vuelve a plano', async ({ page }) => {
  test.setTimeout(300_000);
  // Small: the tests' WebGL is drawn by software, and a tilted terrain is the slowest thing it draws.
  await page.setViewportSize({ width: 900, height: 700 });
  await withEngine(page, 'gl');
  const csp = [];
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  const calls = await mapterhorn(page, () => 3000); // flat, at 3000 m: the colour of that height everywhere
  await page.goto('/#map');
  await globeSurface(page);
  await expect(page.locator('#geo-status')).toContainText('Listo');
  const terrain = page.locator('#geo-terrain'), tilt = page.locator('#geo-tilt'), canvas = page.locator('#geo-gl canvas.maplibregl-canvas');
  await openVista(page);
  await expect(terrain).not.toBeChecked();
  await expect(terrain).toBeEnabled();
  await expect(page.locator('#geo-terrain-note')).toContainText('Levanta las montañas con las mismas alturas del relieve detallado');
  await expect(tilt).toBeHidden();
  expect(calls).toEqual([]);
  // It brings the detailed relief (and the basic one) whose heights it uses.
  await terrain.check();
  await expect(page.locator('#geo-relief-detail')).toBeChecked();
  await expect(page.locator('#geo-relief')).toBeChecked();
  await expect(page.locator('#geo-status')).toContainText('Terreno en 3D');
  await page.locator('#geo-drawer-toggle').click();
  await expect.poll(() => calls.length).toBeGreaterThan(0);
  for (const url of calls) expect(url).toMatch(/^https:\/\/tiles\.mapterhorn\.com\/([0-9]|1[0-2])\/\d+\/\d+\.webp$/);
  // Turning it on tilts the view once: the «3D» button shows it, and the canvas tells keyboard users how to tilt.
  await expect(tilt).toBeVisible();
  await expect(tilt).toHaveAttribute('aria-pressed', 'true');
  await expect(canvas).toHaveAttribute('aria-label', /Mayúsculas y las flechas arriba y abajo: inclinar/);
  // Looking straight down again (the button) and closer (from far, the flat Mercator world fills even a tilted view):
  // the ground everywhere, also in the top corner.
  await tilt.click();
  await expect(tilt).toHaveAttribute('aria-pressed', 'false');
  for (let i = 0; i < 8; i += 1) { await page.click('#geo-zoom-in'); await page.waitForTimeout(350); } // (one level each)
  const corner = async () => { // the top corner of the map, under the toolbar that floats over it
    const bar = page.locator('.geo-toolbar');
    await bar.evaluate(e => { e.style.visibility = 'hidden'; }); // (CSSOM: the page's CSP rightly refuses a <style> tag)
    try { return await surfacePixel(page, 0.97, 0.03); } finally { await bar.evaluate(e => { e.style.visibility = ''; }); }
  };
  // (Up to 30 s: the CI's software WebGL can take a while to draw the closer tiles.)
  await expect.poll(async () => near(await corner(), [170, 146, 125], 20), { timeout: 30_000 }).toBe(true);
  // Tilted to the limit with Shift + ↑: the horizon comes into view, with the sky above it.
  await canvas.focus();
  // (10° per press, up to 75°; the software WebGL of the tests can drop a press while it draws, so it presses on.)
  await expect.poll(async () => { await page.keyboard.press('Shift+ArrowUp'); await page.waitForTimeout(400); return near(await corner(), [170, 146, 125], 20); },
    { timeout: 90_000 }).toBe(false);
  await expect(tilt).toHaveAttribute('aria-pressed', 'true');
  // Turned with Shift + ←, then ⟲: the initial view, looking down with the north up.
  await page.keyboard.press('Shift+ArrowLeft');
  await page.click('#geo-reset');
  await expect(tilt).toHaveAttribute('aria-pressed', 'false');
  // The Globe 3D too: it starts looking down and tilts with the button.
  await page.click('[data-geo-mode="globe"]');
  await expect(page.locator('#geo-gl')).toHaveAttribute('data-projection', 'globe');
  await expect(tilt).toHaveAttribute('aria-pressed', 'false');
  await tilt.click();
  await expect(tilt).toHaveAttribute('aria-pressed', 'true');
  expect(await auditView(page)).toEqual([]);
  // Without the detailed relief there is no terrain: tilting goes away with it.
  await openVista(page);
  await page.locator('#geo-relief-detail').uncheck();
  await expect(terrain).not.toBeChecked();
  await page.locator('#geo-drawer-toggle').click();
  await expect(tilt).toBeHidden();
  await expect(canvas).not.toHaveAttribute('aria-label', /Mayúsculas/);
  expect(csp).toEqual([]);
});

test('terreno en 3D con el motor clásico: desactivado, sin botón «3D» y sin pedir nada', async ({ page }) => {
  await withEngine(page, 'classic');
  const calls = await mapterhorn(page, () => 0);
  await page.goto('/#globe');
  await openVista(page);
  await expect(page.locator('#geo-terrain')).toBeDisabled();
  await expect(page.locator('#geo-terrain-note')).toHaveText('Necesita el motor MapLibre (WebGL).');
  await expect(page.locator('#geo-tilt')).toBeHidden();
  expect(calls).toEqual([]);
});
