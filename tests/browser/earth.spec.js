import { test, expect, devices } from '@playwright/test';
import { openCountrySections } from '../helpers/geo.js';
import { openGeoDrawer, globeEngine, globeSurface, centrePixel } from '../helpers/geo.js';
import { auditView } from '../helpers/a11y.js';

// Owner's vision: the app revolves around the Earth, without removing any view.
const VIEWS = ['globe', 'map', 'overview', 'graph', 'discover', 'channels', 'research', 'growth', 'analytics', 'content', 'decisions', 'analyst', 'workspace'];

test('la Tierra es la vista de inicio y ocupa casi toda la pantalla; ninguna vista desaparece', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
  await expect(page.locator('#view-title')).toHaveText('Globo 3D');
  const links = page.locator('.sidebar nav a');
  // The menu keeps the Earth (globe and map); every other screen opens from the globe's panel buttons.
  expect(await links.evaluateAll(as => as.map(a => a.getAttribute('href')))).toEqual(['#globe', '#map', '#streets']);
  await expect(links.first()).toHaveAttribute('href', '#globe');
  const surface = await globeSurface(page);
  await expect.poll(async () => (await surface.boundingBox())?.height || 0).toBeGreaterThan(900 * 0.55);
  // Every existing view still opens, and an unknown anchor falls back to the Earth.
  for (const v of VIEWS) { await page.goto(`/#${v}`); await expect(page.locator('body')).toHaveAttribute('data-view', v); }
  await page.goto('/#no-existe');
  await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
});

test('inicio en Pixel 5: el globo cabe sin desbordes ni objetivos pequeños', async ({ browser }) => {
  // With the engine of this project (the classic one chosen, or the default «Automático» for the «maplibre» project).
  const context = await browser.newContext({ ...devices['Pixel 5'], storageState: test.info().project.use.storageState });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
  // The canvas is sized after the countries load; measure once the globe reports it is ready.
  await expect(page.locator('#geo-status')).toContainText('Listo');
  const surface = await globeSurface(page);
  await expect.poll(async () => (await surface.boundingBox()).height).toBeGreaterThanOrEqual(300);
  const box = await surface.boundingBox();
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
  // Every section starts closed when a country is opened (owner's request); they open on demand.
  for (const id of ['audience', 'seen', 'press', 'competition', 'knowledge', 'plan']) await expect(panel.locator(`#geo-sec-${id}`)).not.toHaveAttribute('open', '');
  await openCountrySections(page);
  for (const id of ['audience', 'seen', 'press', 'competition', 'knowledge', 'plan']) await expect(panel.locator(`#geo-sec-${id}`)).toHaveAttribute('open', '');
  await expect(panel.locator('#geo-sec-audience')).toContainText('Sin informe de audiencia por país');
  await expect(panel.locator('#geo-sec-competition')).toContainText('Es el país del canal, no el de su audiencia.');

  await panel.getByRole('button', { name: 'Ver lo más popular en Colombia' }).click();
  // Without access the same «Acceso a YouTube» card opens over the globe, with the focus on what is missing.
  await expect(page.locator('#geo-status')).toContainText('falta tu clave de API');
  await expect(page.locator('#youtube-access')).toBeVisible();
  await expect(page.locator('#key')).toBeFocused();
  await expect(page.locator('#geo-access-toggle')).toHaveText('YouTube: sin clave');
  expect(calls).toHaveLength(0);
  await page.fill('#key', 'FAKE-earth-test-key-000000');
  await expect(page.locator('#geo-access-toggle')).toHaveText('YouTube: falta consentimiento');
  expect(calls).toHaveLength(0);
  // Accepting completes access: the card closes and the query continues by itself.
  await page.check('#consent');
  await expect(page.locator('#youtube-access')).toBeHidden();
  await expect(page.locator('#geo-access-toggle')).toHaveText('YouTube: listo · clave sólo en esta sesión');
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

test('colorear por audiencia u oportunidades sólo colorea países con evidencia y lo explica', async ({ page }) => {
  const now = new Date().toISOString();
  const recs = [
    { id: 'rep', type: 'analytics-import', source: 'youtube-analytics-api', reportType: 'country', title: 'Audiencia por país', channelLabel: 'Canal', periodStart: '2026-11-01', periodEnd: '2026-11-30', importedAt: now,
      metrics: ['views'], countries: [{ country: 'CO', metrics: { views: 700 } }, { country: 'MX', metrics: { views: 300 } }], videos: [], days: [], createdAt: now, updatedAt: now },
    { id: 'hyp', type: 'hypothesis', statement: 'Un explicador sobre café llega a espectadores de Colombia', rationale: 'r', falsifier: 'f', status: 'abierta',
      places: [{ key: 'geo:country:CO', relation: 'tema', note: 'Tema del explicador', at: now, by: 'usuario' }], createdAt: now, updatedAt: now }];
  await page.goto('/#overview');
  await page.evaluate(rs => new Promise(resolve => {
    const req = indexedDB.open('videoscope-local');
    req.onsuccess = () => { const tx = req.result.transaction('records', 'readwrite'); for (const r of rs) tx.objectStore('records').put(r); tx.oncomplete = resolve; };
  }), recs);
  await page.goto('/#globe');
  await page.reload();
  await expect(page.locator('#geo-status')).toContainText('Listo');
  await openGeoDrawer(page);
  const legend = page.locator('#geo-legend');
  await page.selectOption('#geo-color', 'audiencia');
  await expect(legend).toContainText('2 país(es) con datos');
  await page.selectOption('#geo-color', 'oportunidades');
  await expect(legend).toContainText('(1 país(es)). Es tu juicio con evidencia, no una medición.');
  await page.selectOption('#geo-color', 'relaciones');
  await expect(legend).not.toContainText('Es tu juicio con evidencia');
});

test('del informe a la acción: el fundamento de la hipótesis se rellena sólo con lo observado y con su fuente', async ({ page }) => {
  const now = new Date().toISOString();
  await page.goto('/#overview');
  await page.evaluate(r => new Promise(resolve => {
    const req = indexedDB.open('videoscope-local');
    req.onsuccess = () => { const tx = req.result.transaction('records', 'readwrite'); tx.objectStore('records').put(r); tx.oncomplete = resolve; };
  }), { id: 'rep', type: 'analytics-import', source: 'youtube-analytics-api', reportType: 'country', title: 'Audiencia por país', channelLabel: 'Canal', periodStart: '2026-11-01', periodEnd: '2026-11-30', importedAt: now,
    metrics: ['views'], countries: [{ country: 'CO', metrics: { views: 700 } }, { country: 'MX', metrics: { views: 300 } }], videos: [], days: [], createdAt: now, updatedAt: now });
  await page.goto('/#globe');
  await page.reload();
  await expect(page.locator('#geo-status')).toContainText('Listo');
  await page.fill('#geo-search', 'méxico');
  await page.press('#geo-search', 'Enter');
  await page.fill('#geo-search', 'colombia');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Colombia');
  await openCountrySections(page);
  await page.click('#geo-h-use-evidence');
  await expect(page.locator('#geo-h-rationale')).toHaveValue('Tu audiencia en Colombia: 700 visualizaciones del 2026-11-01 al 2026-11-30 (70 % de las identificadas). Fuente: informe de país de tu canal.');
  await page.fill('#geo-h-statement', 'Un explicador sobre café en español llegará a más espectadores en Colombia');
  await page.fill('#geo-h-falsifier', 'Menos visualizaciones en Colombia que la mediana de mis videos en el mismo informe');
  await page.fill('#geo-h-note', 'Es el país de mi mayor audiencia');
  await page.click('#geo-hypothesis-form button[type=submit]');
  await expect(page.locator('#geo-status')).toContainText('Hipótesis creada');
  await expect(page.locator('#geo-panel')).toContainText('Expediente: objetos asociados por ti (1)');
});

test('sin datos observados el botón del fundamento está desactivado y dice qué falta', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#geo-status')).toContainText('Listo');
  await page.fill('#geo-search', 'perú');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-h-use-evidence')).toBeDisabled();
  await expect(page.locator('#geo-panel')).toContainText('Aún no hay datos observados de la región');
});

test('noche y día aproximados: opcionales, explicados en la leyenda y sin datos externos', async ({ page }) => {
  const external = [];
  page.on('request', r => { if (!r.url().startsWith('http://127.0.0.1')) external.push(r.url()); });
  await page.goto('/');
  await expect(page.locator('#geo-status')).toContainText('Listo');
  await openGeoDrawer(page);
  await expect(page.locator('#geo-daynight')).not.toBeChecked();
  await page.check('#geo-daynight');
  await expect(page.locator('#geo-legend')).toContainText('Noche ahora, aproximada');
  await expect(page.locator('#geo-legend')).toContainText('Orienta, no mide nada.');
  expect(external).toEqual([]);
});

test('relieve de Natural Earth: opcional, se carga sólo al pedirlo, desde el propio sitio, y pinta el globo', async ({ page }) => {
  const requests = [];
  page.on('request', r => requests.push(r.url()));
  await page.goto('/');
  await expect(page.locator('#geo-status')).toContainText('Listo');
  await openGeoDrawer(page);
  await expect(page.locator('#geo-relief')).not.toBeChecked();
  expect(requests.some(u => u.includes('relief-'))).toBe(false);
  const centre = () => centrePixel(page);
  const before = await centre();
  await page.check('#geo-relief');
  await expect(page.locator('#geo-status')).toContainText('Relieve cargado');
  await expect(page.locator('#geo-legend')).toContainText('no una imagen de satélite');
  await page.waitForTimeout(400);
  expect(await centre()).not.toEqual(before);
  expect(requests.filter(u => u.includes('relief-')).every(u => u.startsWith('http://127.0.0.1'))).toBe(true);
  expect(requests.filter(u => !u.startsWith('http://127.0.0.1'))).toEqual([]);
  // Classic engine: painted off the main thread by the module worker, served from this site. MapLibre engine: the image
  // is reprojected once and drawn by MapLibre, whose worker is also served from this site.
  if ((await globeEngine(page)) === 'classic') expect(requests.some(u => u.endsWith('/js/relief-worker.js'))).toBe(true);
  else expect(requests.some(u => u === 'http://127.0.0.1:4173/vendor/maplibre/maplibre-gl-worker.js')).toBe(true);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const turned = await centre();
  await (await globeSurface(page)).focus();
  for (let i = 0; i < 6; i += 1) await page.keyboard.press('ArrowRight');
  await expect.poll(centre).not.toEqual(turned);
  expect(errors).toEqual([]);
  await page.click('a[data-geo-mode="map"]');
  await expect(page.locator('#geo-relief')).toBeChecked();
});

test('pantalla ancha: el globo ocupa la pantalla, el menú está a la derecha y los paneles aparecen al pedirlos', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('#geo-status')).toContainText('Listo');
  const nav = await page.locator('.sidebar').boundingBox();
  expect(nav.x).toBeGreaterThan(900);
  const surface = await globeSurface(page);
  await expect.poll(async () => (await surface.boundingBox()).height).toBeGreaterThan(760);
  // Controls float over the globe; the drawer and the place panel stay closed until asked for.
  await expect(page.locator('#geo-drawer')).toBeHidden();
  await expect(page.locator('#geo-panel')).toBeHidden();
  await page.click('#geo-drawer-toggle');
  await expect(page.locator('#geo-drawer-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#geo-relief')).toBeVisible();
  await page.locator('#geo-relief').focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('#geo-drawer')).toBeHidden();
  await expect(page.locator('#geo-drawer-toggle')).toBeFocused();
  await page.fill('#geo-search', 'colombia');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-panel')).toBeVisible();
  await expect(page.locator('#geo-panel')).toContainText('Colombia');
  await page.click('.geo-panel-close');
  await expect(page.locator('#geo-panel')).toBeHidden();
  // Other views keep the usual layout (menu on the left).
  await page.evaluate(h => { location.hash = h; }, '#discover');
  await expect.poll(async () => (await page.locator('.sidebar').boundingBox()).x).toBe(0);
  expect(await auditView(page, { targets: true })).toEqual([]);
});


test('acceso a YouTube desde el globo: el botón de estado abre la misma tarjeta que Descubrir y Escape la cierra', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('#geo-status')).toContainText('Listo');
  await expect(page.locator('#youtube-access')).toBeHidden();
  await page.click('#geo-access-toggle');
  await expect(page.locator('#youtube-access')).toBeVisible();
  await expect(page.locator('#geo-access-toggle')).toHaveAttribute('aria-expanded', 'true');
  await page.fill('#key', 'FAKE-globe-access-key-0000');
  await page.locator('#key').press('Escape');
  await expect(page.locator('#youtube-access')).toBeHidden();
  await expect(page.locator('#geo-access-toggle')).toBeFocused();
  // Same element: what was typed on the globe is there in Discover.
  await page.evaluate(h => { location.hash = h; }, '#discover');
  await expect(page.locator('#youtube-access')).toBeVisible();
  await expect(page.locator('#key')).toHaveValue('FAKE-globe-access-key-0000');
  expect(await auditView(page, { targets: true })).toEqual([]);
});

test('canales desde el globo: el botón abre la misma pantalla Canales como panel, con sus funciones, y Escape la cierra', async ({ page }) => {
  const CH = 'UC' + 'g'.repeat(22);
  await page.route('https://www.googleapis.com/youtube/v3/**', route => {
    const path = new URL(route.request().url()).pathname.split('/').pop();
    const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (path === 'channels') return json({ items: [{ id: CH, snippet: { title: 'Canal Globo' }, contentDetails: { relatedPlaylists: { uploads: 'UU' + 'g'.repeat(22) } } }] });
    if (path === 'playlistItems') return json({ items: Array.from({ length: 6 }, (_, i) => ({ contentDetails: { videoId: `glo0000000${i}` } })) });
    return json({ items: Array.from({ length: 6 }, (_, i) => ({ id: `glo0000000${i}`, snippet: { title: `Video ${i}`, publishedAt: new Date(Date.now() - (20 + i) * 864e5).toISOString() }, contentDetails: { duration: 'PT5M' }, statistics: { viewCount: String(i === 0 ? 8000 : 1000) } })) });
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('#geo-status')).toContainText('Listo');
  const panel = page.locator('#reference-channels');
  await expect(panel).toBeHidden();
  await page.click('#geo-channels-toggle');
  await expect(panel).toBeVisible();
  await expect(page.locator('#geo-channels-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#outliers-analyze')).toBeVisible();
  // Its functions work from the globe; the access card opens over it.
  await page.click('#geo-access-toggle');
  await page.fill('#key', 'FAKE-globe-channels-key-000');
  await page.check('#consent');
  await page.click('#geo-access-toggle');
  await expect(panel).toBeVisible();
  await page.fill('#reference-input', CH);
  await page.click('#reference-form button[type=submit]');
  await expect(page.locator('#reference-status')).toContainText('Canal guardado');
  await page.click('#outliers-analyze');
  await expect(page.locator('#outliers-result')).toContainText('Video 0 · ×8 la mediana');
  await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
  await page.locator('#reference-input').press('Escape');
  await expect(panel).toBeHidden();
  await expect(page.locator('#geo-channels-toggle')).toBeFocused();
  await page.click('#geo-channels-toggle');
  await page.click('#geo-channels-close');
  await expect(panel).toBeHidden();
  // The Canales view is unchanged and keeps what was done on the globe; the close button is only for the globe.
  await page.evaluate(h => { location.hash = h; }, '#channels');
  await expect(panel).toBeVisible();
  await expect(page.locator('#geo-channels-close')).toBeHidden();
  await expect(page.locator('#outliers-result')).toContainText('Video 0');
  expect(await auditView(page, { targets: true })).toEqual([]);
});

test('investigación desde el globo: el botón abre la misma pantalla como panel, sólo un panel a la vez, y Escape la cierra', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('#geo-status')).toContainText('Listo');
  const research = page.locator('#research'), channels = page.locator('#reference-channels');
  await expect(research).toBeHidden();
  await page.click('#geo-research-toggle');
  await expect(research).toBeVisible();
  await page.fill('#research-topic', 'Café de Colombia');
  await page.click('#research-form button[type=submit]');
  await expect(page.locator('#research-status')).toContainText('Investigación creada y activa');
  await expect(page.locator('#research-detail')).toContainText('Café de Colombia');
  // One panel at a time.
  await page.click('#geo-channels-toggle');
  await expect(channels).toBeVisible();
  await expect(research).toBeHidden();
  await expect(page.locator('#geo-research-toggle')).toHaveAttribute('aria-expanded', 'false');
  await page.click('#geo-research-toggle');
  await expect(channels).toBeHidden();
  await page.locator('#research-topic').press('Escape');
  await expect(research).toBeHidden();
  await expect(page.locator('#geo-research-toggle')).toBeFocused();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
  // The Investigación view keeps working and shows the same file.
  await page.evaluate(h => { location.hash = h; }, '#research');
  await expect(research).toBeVisible();
  await expect(page.locator('#geo-research-close')).toBeHidden();
  await expect(page.locator('#research-detail')).toContainText('Café de Colombia');
  expect(await auditView(page, { targets: true })).toEqual([]);
});

test('descubrir desde el globo: búsqueda y resultados en el panel, «Buscar en el explorador» y «Comparar en su canal» no salen del globo', async ({ page }) => {
  const CH = 'UC' + 'h'.repeat(22);
  await page.route('https://www.googleapis.com/youtube/v3/**', route => {
    const url = new URL(route.request().url()), path = url.pathname.split('/').pop();
    const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (path === 'search') return json({ items: ['dis00000001', 'dis00000002'].map(videoId => ({ id: { videoId } })) });
    if (path === 'channels') return json({ items: [{ id: CH, snippet: { title: 'Canal Café' }, contentDetails: { relatedPlaylists: { uploads: 'UU' + 'h'.repeat(22) } } }] });
    if (path === 'playlistItems') return json({ items: [{ contentDetails: { videoId: 'dis00000001' } }] });
    const ids = url.searchParams.get('id').split(',');
    return json({ items: ids.map((id, i) => ({ id, snippet: { title: `Café ${i}`, channelId: CH, channelTitle: 'Canal Café', publishedAt: '2026-10-01T00:00:00Z', thumbnails: {} }, contentDetails: { duration: 'PT6M' }, statistics: { viewCount: '1200' } })) });
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('#geo-status')).toContainText('Listo');
  const panel = page.locator('#discover-panel');
  await expect(panel).toBeHidden();
  await page.click('#geo-discover-toggle');
  await expect(panel).toBeVisible();
  await page.click('#geo-access-toggle');
  await page.fill('#key', 'FAKE-globe-discover-key-00');
  await page.check('#consent');
  await page.click('#geo-access-toggle');
  await page.fill('#query', 'café de Colombia');
  await page.click('#search');
  await expect(page.locator('#results .result-card')).toHaveCount(2);
  await expect(page.locator('#result-demand')).toContainText('Demanda observada');
  await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
  // From a card to a research file, and from the Investigación panel back to Discover with its topic.
  await page.locator('#results .result-card').first().getByRole('button', { name: 'Nueva investigación con este video' }).click();
  await page.click('#geo-research-toggle');
  await expect(panel).toBeHidden();
  await page.getByRole('button', { name: 'Buscar «café de Colombia» en el explorador' }).click();
  await expect(panel).toBeVisible();
  await expect(page.locator('#research')).toBeHidden();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
  await expect(page.locator('#results .result-card')).toHaveCount(2);
  // Escape closes; the Descubrir view keeps the same results.
  await page.locator('#query').press('Escape');
  await expect(panel).toBeHidden();
  await expect(page.locator('#geo-discover-toggle')).toBeFocused();
  await page.evaluate(h => { location.hash = h; }, '#discover');
  await expect(panel).toBeVisible();
  await expect(page.locator('#geo-discover-close')).toBeHidden();
  await expect(page.locator('#results .result-card')).toHaveCount(2);
  expect(await auditView(page, { targets: true })).toEqual([]);
});

test('todas las pantallas del menú desde el globo: un botón por pantalla abre la misma sección como panel y Escape la cierra', async ({ page }) => {
  const PANELS = [['overview', 'panel-overview', 'Centro de mando'], ['graph', 'graph', 'Grafo de inteligencia'], ['discover', 'discover-panel', 'Nueva investigación'],
    ['channels', 'reference-channels', 'Canales de referencia'], ['research', 'research', 'Investigación de temas'], ['growth', 'growth', 'Crecimiento'],
    ['analytics', 'own-analytics', 'Analítica'], ['content', 'title-lab', 'Laboratorio de contenido'], ['decisions', 'decisions', 'Decisiones'],
    ['analyst', 'local-ai', 'IA'], ['workspace', 'panel-workspace', 'Estudio audiovisual']];
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('#geo-status')).toContainText('Listo');
  await expect(page.locator('#geo-panel-buttons button')).toHaveCount(PANELS.length);
  for (const [key, id, text] of PANELS) {
    const panel = page.locator(`#${id}`);
    await expect(panel).toBeHidden();
    await page.click(`#geo-${key}-toggle`);
    await expect(panel).toBeVisible();
    await expect(panel).toContainText(text);
    await expect(page.locator('.geo-view-panel.geo-open')).toHaveCount(1);
    await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
    await panel.press('Escape');
    await expect(panel).toBeHidden();
    await expect(page.locator(`#geo-${key}-toggle`)).toBeFocused();
  }
  // Screens drawn on demand are drawn in the panel too.
  await page.click('#geo-graph-toggle');
  await expect(page.locator('#graph-list')).not.toBeEmpty();
  await page.click('#geo-overview-toggle');
  await expect(page.locator('#graph')).toBeHidden();
  await expect(page.locator('#command-selection')).not.toBeEmpty();
  // The menu only has the Earth; the other screens are still reachable by their address.
  await expect(page.locator('#nav-explore')).toHaveCount(0);
  for (const href of ['#discover', '#channels', '#research', '#workspace']) await expect(page.locator(`.sidebar nav a[href="${href}"]`)).toHaveCount(0);
  await page.evaluate(h => { location.hash = h; }, '#workspace');
  await expect(page.locator('#panel-workspace')).toBeVisible();
  await expect(page.locator('#geo-workspace-close')).toBeHidden();
  expect(await auditView(page, { targets: true })).toEqual([]);
});

test('paneles sobre el globo: empiezan bajo la barra, su final se ve entero y «Ver en el grafo / centro de mando» abren su panel', async ({ page }) => {
  for (const [width, height] of [[1280, 800], [1024, 700]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.locator('#geo-status')).toContainText('Listo');
    const bar = await page.locator('#geo .geo-toolbar').boundingBox();
    for (const key of ['overview', 'discover', 'workspace']) {
      await page.click(`#geo-${key}-toggle`);
      const panel = page.locator('.geo-view-panel.geo-open');
      const box = await panel.boundingBox();
      expect(box.y, `${key} @${width}: empieza bajo la barra`).toBeGreaterThanOrEqual(bar.y + bar.height);
      expect(box.y + box.height, `${key} @${width}: cabe en la ventana`).toBeLessThanOrEqual(height);
      // Its last element can be reached by scrolling inside the panel.
      await panel.evaluate(p => { p.scrollTop = p.scrollHeight; });
      const last = await panel.evaluate(p => { const r = [...p.querySelectorAll('*')].filter(e => e.offsetParent && e.getBoundingClientRect().height).at(-1).getBoundingClientRect(); return r.bottom; });
      expect(last).toBeLessThanOrEqual(box.y + box.height + 1);
    }
  }
  // Country panel: «Ver en el grafo» and «Ver en el centro de mando» open their panel, without leaving the globe.
  await page.fill('#geo-search', 'colombia');
  await page.press('#geo-search', 'Enter');
  const country = page.locator('#geo-panel');
  await expect(country.locator('h3').first()).toHaveText('Colombia');
  await country.getByRole('button', { name: 'Ver en el grafo' }).click();
  await expect(page.locator('#graph')).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'globe');
  await expect(country).toBeVisible();
  const g = await page.locator('#graph').boundingBox(), c = await country.boundingBox();
  expect(g.x + g.width, 'el panel no tapa el del país').toBeLessThanOrEqual(c.x + 1);
  await country.getByRole('button', { name: 'Ver en el centro de mando' }).click();
  await expect(page.locator('#panel-overview')).toBeVisible();
  await expect(page.locator('#graph')).toBeHidden();
  await expect(page.locator('#command-selection')).toContainText('Colombia');
});
