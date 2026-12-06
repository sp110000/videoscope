import { test, expect, devices } from '@playwright/test';
import { openCountrySections } from '../helpers/geo.js';
import { openGeoDrawer, globeSurface } from '../helpers/geo.js';
import { auditView } from '../helpers/a11y.js';

// Geospatial journey (globe → country → dossier → research → evidence → hypothesis → decision → project).
// Records marked [PRUEBA] are synthetic and exist only in this test. The geometry is real (Natural Earth 1:110m,
// public domain) and the EL PAÍS Colombia directory entry is the app's real pilot source, whose country is
// declared in VideoScope's own directory (not inferred).
const show = (page, view) => page.evaluate(v => { location.hash = v; }, view);
const T = '2026-11-20T10:00:00Z';
const SEED = { format: 'videoscope-workspace', version: 1, exportedAt: T, records: [
  { id: 'prueba-cafe', type: 'research', title: '[PRUEBA] Café de origen en la cordillera', status: 'abierta', terms: [{ text: 'café de origen', origin: 'manual' }], examples: [], channels: [],
    evidence: [
      { id: 'ev1', text: '[PRUEBA] Los videos revisados no explican la cosecha manual', stance: 'favor', ref: 'Revisión manual sintética' },
      { id: 'ev2', text: '[PRUEBA] Un canal grande ya cubre la exportación de café', stance: 'contra', ref: 'Canal sintético' }],
    opportunity: '[PRUEBA] Explicar la cosecha manual con mapas de altitud.',
    places: [{ key: 'geo:country:CO', relation: 'tema', note: '[PRUEBA] La investigación trata del café cultivado en Colombia', at: T, by: 'usuario' }], createdAt: T, updatedAt: T },
  { id: 'prueba-andina', type: 'research', title: '[PRUEBA] Cocina andina', status: 'abierta', terms: [], examples: [], channels: [], evidence: [],
    opportunity: '[PRUEBA] Comparar recetas de Perú y Bolivia.', createdAt: T, updatedAt: T },
  { id: 'prueba-audio', type: 'research', title: '[PRUEBA] Edición de audio para entrevistas', status: 'abierta', terms: [], examples: [], channels: [], evidence: [], createdAt: T, updatedAt: T }
] };

async function seed(page) {
  page.on('dialog', d => d.accept());
  await page.goto('/#workspace');
  await page.setInputFiles('#backup-file', { name: 'prueba.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(SEED)) });
  await page.check('#backup-replace-confirm');
  await page.click('#backup-import');
  await expect(page.locator('#backup-status')).toContainText('Respaldo restaurado');
}

test('recorrido geoespacial: del globo a un proyecto de contenido', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await seed(page);
  // Real source from the app's pilot list: its country is declared in the directory.
  await page.click('#add-elpais-feed');
  await expect(page.locator('#source-directory')).toContainText('EL PAÍS Colombia');

  // 1. Abrir el globo.
  await show(page, 'globe');
  await expect(page.locator('#geo-status')).toContainText('Listo: 177 países y territorios');
  await expect(await globeSurface(page)).toBeVisible();
  await expect(page.locator('#view-title')).toHaveText('Globo 3D');

  // Nothing is placed without evidence: the audio research has no place and no place names.
  await openGeoDrawer(page);
  await expect(page.locator('#geo-list')).not.toContainText('Edición de audio');
  // A plain mention is a low-certainty signal, never part of the dossier.
  await page.locator('#geo-list').getByRole('button', { name: 'Perú' }).click();
  await expect(page.locator('#geo-panel')).toContainText('Expediente: objetos asociados por ti (0)');
  await expect(page.locator('#geo-panel')).toContainText('Lugar mencionado en un texto (1)');
  await expect(page.locator('#geo-panel')).toContainText('Certeza: Baja (mención en un texto) · En memoria, no se guarda');

  // 2. Seleccionar un país (búsqueda por nombre y después clic en el centro del globo).
  await page.fill('#geo-search', 'colombia');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Colombia');
  await openCountrySections(page);
  await page.waitForTimeout(800); // focus animation (650 ms)
  const box = await (await globeSurface(page)).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Colombia');
  await openCountrySections(page);
  await expect(page.locator('#geo-status')).toContainText('Seleccionado: Colombia');

  // 3. Investigaciones y fuentes realmente relacionadas, con fuente, tipo, fecha y certeza.
  const panel = page.locator('#geo-panel');
  await expect(panel).toContainText('Expediente: objetos asociados por ti (1)');
  await expect(panel).toContainText('[PRUEBA] Café de origen en la cordillera');
  await expect(panel).toContainText('Justificación: [PRUEBA] La investigación trata del café cultivado en Colombia');
  await expect(panel).toContainText('País declarado de una fuente');
  await expect(panel).toContainText('EL PAÍS Colombia');
  await expect(panel).toContainText('Fuente: Directorio de fuentes (campo país)');
  for (const part of await panel.locator('.geo-dossier, .geo-signal-group').allTextContents()) expect(part).not.toContain('Cocina andina');

  // 4–5. Examinar la evidencia y las relaciones; abrir la investigación completa.
  await panel.getByRole('button', { name: 'Examinar evidencia y relaciones' }).click();
  await expect(panel).toContainText('Evidencias (2)');
  await expect(panel).toContainText('A favor: [PRUEBA] Los videos revisados no explican la cosecha manual');
  await expect(panel).toContainText('En contra: [PRUEBA] Un canal grande ya cubre la exportación de café');
  await expect(panel).toContainText('se refiere al lugar → Lugar: Colombia');
  await panel.getByRole('button', { name: 'Abrir la investigación completa' }).click();
  // On the globe it opens as a panel without leaving the Earth.
  await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
  await expect(page.locator('#research')).toBeVisible();
  await expect(page.locator('#research-active')).toHaveValue('prueba-cafe');
  await expect(page.locator('#research-detail')).toContainText('Los videos revisados no explican la cosecha manual');
  await page.click('#geo-research-close');
  await expect(page.locator('#research')).toBeHidden();
  await expect(panel.locator('h3').first()).toHaveText('Colombia');
  await openCountrySections(page);

  // 6. Crear una hipótesis editorial desde la investigación.
  await panel.getByRole('button', { name: 'Crear hipótesis desde esta investigación' }).click();
  await expect(page.locator('#geo-h-research')).toHaveValue('prueba-cafe');
  await page.fill('#geo-h-statement', '[PRUEBA] Un video sobre la cosecha manual retendrá más que los de exportación');
  await page.fill('#geo-h-rationale', '[PRUEBA] Ninguno de los videos revisados lo explica');
  await page.fill('#geo-h-falsifier', 'Retención media por debajo de la mediana del canal a 28 días');
  // Without the place justification the browser refuses the form and nothing is stored.
  await page.click('#geo-hypothesis-form button[type=submit]');
  expect(await page.locator('#geo-h-note').evaluate(n => n.validity.valueMissing)).toBe(true);
  await expect(panel).toContainText('Expediente: objetos asociados por ti (1)');
  await page.fill('#geo-h-note', '[PRUEBA] La hipótesis es sobre productores colombianos');
  await page.click('#geo-hypothesis-form button[type=submit]');
  await expect(page.locator('#geo-status')).toContainText('Hipótesis creada');
  await expect(panel).toContainText('Expediente: objetos asociados por ti (2)');
  await expect(panel).toContainText('Hipótesis (abierta). Se refutaría si: Retención media por debajo');

  // 7. Registrar una decisión sobre la hipótesis.
  const decision = panel.locator('form[aria-label^="Registrar decisión sobre la hipótesis"]');
  await decision.locator('[id^="geo-d-chosen-"]').selectOption('a');
  await decision.locator('[id^="geo-d-reason-"]').fill('[PRUEBA] Es el hueco más claro de la muestra revisada');
  await decision.locator('[id^="geo-d-owner-"]').fill('Equipo de prueba');
  await decision.getByRole('button', { name: 'Registrar decisión' }).click();
  await expect(page.locator('#geo-status')).toContainText('Decisión registrada y confirmada.');
  await expect(panel).toContainText('Expediente: objetos asociados por ti (3)');
  await expect(panel).toContainText('Estado: decidida · Elegida: Producir el contenido');

  // 8. Convertirla en un proyecto de contenido.
  await panel.getByRole('button', { name: 'Convertir en proyecto con tareas' }).click();
  await expect(page.locator('#geo-status')).toContainText('Proyecto de contenido creado con 4 tareas.');
  await expect(panel).toContainText('Proyecto de contenido:');
  await expect(panel).toContainText('· 4 tareas');

  // Same objects and actions in the other views.
  // On the globe they open as panels over it, without leaving the Earth.
  await panel.getByRole('button', { name: 'Ver en el grafo' }).first().click();
  await expect(page.locator('#graph')).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
  await expect(page.locator('#graph-detail h3')).toHaveText('Colombia');
  await expect(page.locator('#graph-detail')).toContainText('Objetos que se refieren a este lugar (3)');
  await expect(page.locator('#graph-detail')).toContainText('Hipótesis editorial: [PRUEBA] Un video sobre la cosecha manual');
  await page.locator('#graph-detail').getByRole('button', { name: 'Ver en el centro de mando' }).click();
  await expect(page.locator('#panel-overview')).toBeVisible();
  await expect(page.locator('#graph')).toBeHidden();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
  await expect(page.locator('#command-selection')).toContainText('Colombia');
  await expect(page.locator('#command-decisions')).toContainText('[PRUEBA] Un video sobre la cosecha manual');
  await expect(page.locator('#command-ops')).toContainText('Proyecto con 4 tareas creado');
  await expect(page.locator('#command-ops')).toContainText('Hipótesis');
  await show(page, 'map');
  await expect(page.locator('#view-title')).toHaveText('Mapa 2D');
  await expect(panel.locator('h3').first()).toHaveText('Colombia');
  await openCountrySections(page);
  await expect(panel).toContainText('Ver en el globo 3D');
  expect(errors).toEqual([]);
  // Accessibility of the geographic views with a selected place, its dossier and the project (tests/helpers/a11y.js).
  for (const view of ['map', 'globe', 'overview', 'research', 'decisions', 'workspace']) {
    await show(page, view);
    await expect(page.locator('body')).toHaveAttribute('data-view', view);
    expect(await auditView(page), view).toEqual([]);
  }
});

test('señales de YouTube: ubicación declarada, mención y restricción regional no se confunden (API simulada)', async ({ page }) => {
  // Synthetic API responses ([PRUEBA]); ids are fake. Recorded coordinates point to Madrid; the title mentions Colombia.
  const CH = 'UC' + 'p'.repeat(22);
  await page.route('https://www.googleapis.com/youtube/v3/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/search')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [{ id: { videoId: 'prueba00001' } }, { id: { videoId: 'prueba00002' } }] }) });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [
      { id: 'prueba00001', snippet: { title: '[PRUEBA] Viaje por Colombia', channelId: CH, channelTitle: '[PRUEBA] Canal', publishedAt: '2026-10-01T00:00:00Z', thumbnails: {} }, statistics: { viewCount: '10' },
        contentDetails: { duration: 'PT5M', regionRestriction: { blocked: ['DE'] } }, recordingDetails: { location: { latitude: 40.4168, longitude: -3.7038, altitude: 0 } } },
      { id: 'prueba00002', snippet: { title: '[PRUEBA] Sin ubicación', channelId: CH, channelTitle: '[PRUEBA] Canal', publishedAt: '2026-10-02T00:00:00Z', thumbnails: {} }, statistics: { viewCount: '5' },
        contentDetails: { duration: 'PT5M' }, recordingDetails: { location: { latitude: 0, longitude: 0 } } }] }) });
  });
  await page.goto('/#discover');
  await page.fill('#key', 'clave-sintetica'); await page.check('#consent');
  await page.fill('#query', 'viaje');
  await page.click('#search');
  await expect(page.locator('#results .result-card')).toHaveCount(2);
  await show(page, 'globe');
  await expect(page.locator('#geo-status')).toContainText('Listo: 177');
  const panel = page.locator('#geo-panel');
  await openGeoDrawer(page);
  await page.locator('#geo-list').getByRole('button', { name: 'España' }).click();
  await expect(panel).toContainText('Ubicación declarada del video (1)');
  await expect(panel).toContainText('Coordenadas declaradas 40.417, -3.704');
  await expect(panel).toContainText('no prueban dónde se grabó');
  await expect(panel).toContainText('Expediente: objetos asociados por ti (0)');
  await page.locator('#geo-list').getByRole('button', { name: 'Colombia' }).click();
  await expect(panel).toContainText('Lugar mencionado en un texto (1)');
  await expect(panel).not.toContainText('Ubicación declarada del video');
  await page.locator('#geo-list').getByRole('button', { name: 'Alemania' }).click();
  await expect(panel).toContainText('Bloqueado en DE');
  // The 0,0 legacy coordinates are discarded: nothing is placed in the Gulf of Guinea.
  await expect(page.locator('#geo-unresolved')).not.toContainText('0.000, 0.000');
  // Data from the API lives in memory only: a reload leaves no YouTube signal.
  await page.reload();
  await show(page, 'globe');
  await expect(page.locator('#geo-status')).toContainText('Listo: 177 países y territorios. 0 con relaciones.');
});

test('el modo geográfico se carga sólo al abrirlo y su fallo no bloquea el resto', async ({ page }) => {
  const requested = [];
  page.on('request', r => requested.push(new URL(r.url()).pathname));
  await page.route('**/data/countries-110m.json', route => route.abort());
  await page.goto('/#overview');
  await expect(page.locator('#command-decisions')).toBeVisible();
  expect(requested.some(p => p.endsWith('/geo-ui.js') || p.endsWith('/countries-110m.json'))).toBe(false);
  await show(page, 'globe');
  await expect(page.locator('#geo-status')).toContainText('El resto de VideoScope funciona');
  expect(requested.some(p => p.endsWith('/geo-ui.js'))).toBe(true);
  await show(page, 'research');
  await page.fill('#research-topic', '[PRUEBA] tema sin mapa');
  await page.click('#research-form button[type=submit]');
  await expect(page.locator('#research-active')).not.toHaveValue('');
});

test.describe('móvil', () => {
  const { defaultBrowserType, ...pixel } = devices['Pixel 5'];
  test.use(pixel);
  test('navegación sin mapa con teclado y lista accesible, sin desbordes', async ({ page }) => {
    await seed(page);
    await show(page, 'globe');
    await expect(page.locator('#geo-status')).toContainText('Listo: 177');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await openGeoDrawer(page);
    await page.check('#geo-nomap');
    await expect(page.locator('#geo-stage')).toBeHidden();
    const row = page.locator('#geo-list').getByRole('button', { name: 'Colombia' });
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(row).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#geo-panel h3').first()).toHaveText('Colombia');
    await openCountrySections(page);
    await expect(page.locator('#geo-panel')).toContainText('[PRUEBA] Café de origen en la cordillera');
    await page.uncheck('#geo-nomap');
    const surface = await globeSurface(page);
    await expect(surface).toBeVisible();
    // Keyboard on the canvas: arrows rotate, Enter selects the country at the centre.
    await surface.focus();
    // Home restores the initial view, centred on 66° O, 8° N (Venezuela).
    await page.keyboard.press('Home');
    await page.waitForTimeout(800);
    await page.keyboard.press('Enter');
    await expect(page.locator('#geo-status')).toContainText('Seleccionado: Venezuela');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Escape');
    await expect(page.locator('#geo-panel h3').first()).toHaveText('Elige un lugar');
    // At rest the canvas uses the device pixel ratio (capped at 2); while moving it drops to 1×.
    await expect.poll(() => surface.evaluate(c => Math.round((c.width / c.clientWidth) * 10) / 10)).toBe(2);
  });
});

test('«Recordar mis capas»: apagado por defecto; activado, vuelve a poner capas y vista al recargar, y se puede olvidar', async ({ page }) => {
  await page.goto('/#globe');
  await expect(page.locator('#geo-status')).toContainText('Listo', { timeout: 30_000 });
  await openGeoDrawer(page);
  const remember = page.locator('#geo-remember');
  await expect(remember).not.toBeChecked();
  await page.check('#geo-daynight');
  await page.locator('#geo-drawer details.geo-filters > summary').click();
  await page.uncheck('#geo-layers input[value="conexiones"]');
  await page.reload();
  await expect(page.locator('#geo-status')).toContainText('Listo', { timeout: 30_000 });
  await expect(page.locator('#geo-daynight')).not.toBeChecked(); // sin pedirlo, nada se recuerda
  await openGeoDrawer(page);
  await page.check('#geo-daynight');
  await page.locator('#geo-drawer details.geo-filters > summary').click();
  await page.uncheck('#geo-layers input[value="conexiones"]');
  await page.check('#geo-remember');
  await page.reload();
  await expect(page.locator('#geo-status')).toContainText('Listo', { timeout: 30_000 });
  await expect(page.locator('#geo-remember')).toBeChecked();
  await expect(page.locator('#geo-daynight')).toBeChecked();
  await expect(page.locator('#geo-layers input[value="conexiones"]')).not.toBeChecked();
  await expect(page.locator('#geo-layers input[value="puntos"]')).toBeChecked();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('videoscope:geo-layers')))).toMatchObject({ v: 1, on: ['geo-daynight'] });
  await openGeoDrawer(page);
  await page.uncheck('#geo-remember');
  expect(await page.evaluate(() => localStorage.getItem('videoscope:geo-layers'))).toBeNull();
});

test('ciudades y pines: capa de Natural Earth sólo al pedirla; fijar una asociación en una ciudad exige justificación y fuente', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const cityRequests = []; page.on('request', r => { if (r.url().includes('cities.json')) cityRequests.push(r.url()); });
  await seed(page);
  await show(page, 'globe');
  await expect(page.locator('#geo-status')).toContainText('Listo', { timeout: 30_000 });
  expect(cityRequests).toEqual([]); // off by default: nothing downloaded
  await openGeoDrawer(page);
  await page.locator('#geo-drawer details.geo-filters > summary').click();
  const layer = page.locator('#geo-layers input[value="ciudades"]');
  await expect(layer).not.toBeChecked();
  await layer.check();
  await expect(page.locator('#geo-status')).toContainText('Ciudades: 7342 de Natural Earth');
  await expect(page.locator('#geo-legend')).toContainText('Natural Earth 1:10m Populated Places');
  expect(cityRequests.every(u => new URL(u).origin === new URL(page.url()).origin)).toBe(true);

  await page.fill('#geo-search', 'colombia');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Colombia');
  await openCountrySections(page);
  const item = page.locator('#geo-panel .geo-dossier-item').filter({ hasText: 'Café de origen' }).first();
  await item.getByRole('button', { name: '📍 Fijar en una ciudad' }).click();
  await expect(page.locator('#geo-pin-city option', { hasText: 'Medellín' })).toHaveCount(1);
  await page.locator('#geo-pin-city').selectOption({ label: await page.locator('#geo-pin-city option', { hasText: 'Medellín' }).textContent() });
  await page.getByRole('button', { name: 'Fijar', exact: true }).click();
  await expect(page.locator('#geo-status')).toContainText('sin justificación no se fija');
  await page.fill('#geo-pin-note', '[PRUEBA] El café se cultiva cerca de Medellín');
  await page.getByRole('button', { name: 'Fijar', exact: true }).click();
  await expect(page.locator('#geo-status')).toContainText('fuente');
  await page.fill('#geo-pin-source', '[PRUEBA] Referencia sintética');
  await page.getByRole('button', { name: 'Fijar', exact: true }).click();
  await expect(page.locator('#geo-status')).toContainText('Fijado en Medellín');
  await openCountrySections(page);
  await expect(page.locator('#geo-panel')).toContainText('📍 Medellín · Justificación: [PRUEBA] El café se cultiva cerca de Medellín · Fuente: [PRUEBA] Referencia sintética');
  await expect(page.locator('#geo-legend')).toContainText('Tus pines');
  await page.locator('#geo-panel .geo-dossier-item').filter({ hasText: 'Café de origen' }).first().getByRole('button', { name: 'Quitar la ciudad' }).click();
  await expect(page.locator('#geo-status')).toContainText('la asociación queda en el país');
  await openCountrySections(page);
  await expect(page.locator('#geo-panel')).not.toContainText('📍 Medellín');
  await expect(page.locator('#geo-panel')).toContainText('Café de origen');
  expect(errors).toEqual([]);
});

test('buscar ciudades sin conexión: «Medellín» elige Colombia y acerca la ciudad; los países siguen ganando con su nombre exacto', async ({ page, context }) => {
  test.setTimeout(90_000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/#globe');
  await expect(page.locator('#geo-status')).toContainText('Listo', { timeout: 30_000 });
  await page.fill('#geo-search', 'medel');
  await expect(page.locator('#geo-places option[value="Medellín, Colombia"]')).toHaveCount(1);
  await page.fill('#geo-search', 'medellin');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-status')).toContainText('Ciudad: Medellín, Colombia');
  await expect(page.locator('#geo-status')).toContainText('estimación de Natural Earth');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Colombia');
  await page.fill('#geo-search', 'Perú');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Perú');
  // Offline: the cities were already downloaded from this site. (Without the divisions layer, whose files for a country
  // not yet visited cannot come offline and would say so in the same status line.)
  await openGeoDrawer(page);
  await page.locator('#geo-drawer details.geo-filters > summary').click();
  await page.uncheck('#geo-layers input[value="divisiones"]');
  await context.setOffline(true);
  await page.fill('#geo-search', 'Cartagena, España');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-status')).toContainText('Ciudad: Cartagena, España');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('España');
  await page.fill('#geo-search', 'qqqzzz');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-status')).toContainText('No se encontró «qqqzzz» entre países ni ciudades');
  await context.setOffline(false);
  expect(errors).toEqual([]);
});
