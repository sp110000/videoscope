import { test, expect } from '@playwright/test';

// Audience-by-country layer (task 7). Reports are imported "now": API reports older than 30 days are deleted on load. Synthetic country reports written to IndexedDB; no real channel data.
const report = (id, start, end, co) => ({ id, type: 'analytics-import', source: 'youtube-analytics-api', reportType: 'country', title: `Audiencia por país ${start} a ${end}`,
  channelLabel: 'Canal de prueba', periodStart: start, periodEnd: end, importedAt: new Date().toISOString(), metrics: ['views'],
  countries: [{ country: 'CO', metrics: { views: co } }, { country: 'MX', metrics: { views: 1000 - co } }], videos: [], days: [], createdAt: `${end}T12:00:00.000Z`, updatedAt: `${end}T12:00:00.000Z` });

async function seed(page, records) {
  await page.goto('/#overview');
  await page.evaluate(rs => new Promise((resolve, reject) => {
    const req = indexedDB.open('videoscope-local');
    req.onsuccess = () => { const tx = req.result.transaction('records', 'readwrite'); for (const r of rs) tx.objectStore('records').put(r); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); };
  }), records);
}

async function openColombia(page) {
  await page.goto('/#globe');
  await page.reload();
  // The globe loads on demand: search only once it is ready, or Enter can arrive before its handler.
  await expect(page.locator('#geo-status')).toContainText('Listo');
  await page.fill('#geo-search', 'colombia');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Colombia');
}

test('sin informe de país no aparece ningún dato de audiencia', async ({ page }) => {
  await openColombia(page);
  await expect(page.locator('#geo-audience')).toHaveCount(0);
});

test('con un solo informe muestra la audiencia y explica por qué no compara; con dos válidos, el cambio', async ({ page }) => {
  await seed(page, [report('nov', '2026-11-01', '2026-11-30', 600)]);
  await openColombia(page);
  const box = page.locator('#geo-audience');
  await expect(box).toContainText('600 visualizaciones del 2026-11-01 al 2026-11-30 (30 días): 60 % de las visualizaciones con país identificado.');
  await expect(box).toContainText('Sin comparación: Sólo hay un informe de país');
  await expect(box).toContainText('Es la audiencia de tu canal, no la de YouTube en el país.');

  await seed(page, [report('oct', '2026-10-02', '2026-10-31', 400)]);
  await openColombia(page);
  await expect(box).toContainText('Periodo anterior comparable (2026-10-02 a 2026-10-31, mismos días): 400. Cambio: +200 (+50 %).');
});

test('leyenda de audiencia con cifras y modo «Cambio»: sólo con informes reales y comparables', async ({ page }) => {
  await seed(page, [report('nov', '2026-11-01', '2026-11-30', 600)]);
  await openColombia(page);
  const toggle = page.locator('#geo-drawer-toggle');
  if (await toggle.isVisible() && (await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await page.selectOption('#geo-color', 'audiencia');
  const legend = page.locator('#geo-audience-legend');
  await expect(legend).toContainText('del 2026-11-01 al 2026-11-30 (30 días), 1.000 visualizaciones con país identificado en 2 país(es)');
  await expect(legend).toContainText('Colombia: 600 (60 %)');
  await expect(legend).toContainText('México: 400 (40 %)');
  await page.selectOption('#geo-color', 'cambio');
  await expect(legend).toContainText('Sin comparación: Sólo hay un informe de país');
  await seed(page, [report('oct', '2026-10-02', '2026-10-31', 400)]);
  await openColombia(page);
  if (await toggle.isVisible() && (await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await page.selectOption('#geo-color', 'cambio');
  await expect(legend).toContainText('Frente al 2026-10-02 – 2026-10-31');
  await expect(legend).toContainText('Colombia: +200 (+50 %)');
  await expect(legend).toContainText('México: −200 (−33,3 %)');
});
