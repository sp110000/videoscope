import { test, expect } from '@playwright/test';

// Synthetic CSVs for tests only.
const csv = (views, ctr) => `Content,Video title,Views,Impressions,Impressions click-through rate (%)\nTotal,,${views},10000,${ctr}\nv1,Uno,${views},10000,${ctr}\nv2,Dos,,,\n`;
const file = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
// Views: each workspace area is shown by its hash (see docs/js/views.js).
const show = (page, view) => page.evaluate(v => { location.hash = v; }, view);


test('importa CSV de Studio con vista previa, evita duplicados, compara periodos y borra', async ({ page }) => {
  let network = 0;
  page.on('request', req => { if (!req.url().startsWith('http://127.0.0.1')) network += 1; });
  await page.goto('/#analytics');
  await page.setInputFiles('#oa-file', file('Content 2026-01-01_2026-01-31 Canal.csv', csv(100, 4)));
  await page.click('#oa-form button[type=submit]');
  await expect(page.locator('#oa-preview')).toContainText('sin comprobar con un archivo real');
  await expect(page.locator('#oa-preview')).toContainText('fila «Total» detectada');
  await expect(page.locator('#oa-start')).toHaveValue('2026-01-01');
  await page.click('#oa-save');
  await expect(page.locator('#oa-imports .record-item')).toHaveCount(1);

  await page.setInputFiles('#oa-file', file('Content 2026-01-01_2026-01-31 Canal.csv', csv(100, 4)));
  await page.click('#oa-form button[type=submit]');
  await page.click('#oa-save');
  await expect(page.locator('#oa-status')).toContainText('No se duplicó');

  await page.fill('#oa-start', ''); await page.fill('#oa-end', '');
  await page.setInputFiles('#oa-file', file('Table data.csv', csv(250, 5)));
  await page.click('#oa-form button[type=submit]');
  await expect(page.locator('#oa-status')).toContainText('Indica el periodo');
  await page.fill('#oa-start', '2026-02-01'); await page.fill('#oa-end', '2026-02-28');
  await page.click('#oa-save');
  await expect(page.locator('#oa-imports .record-item')).toHaveCount(2);

  const ids = await page.locator('#oa-a option').evaluateAll(opts => opts.map(o => o.value).filter(Boolean));
  await page.selectOption('#oa-view', ids[0]);
  await expect(page.locator('#oa-detail')).toContainText('Sin dato');
  await page.selectOption('#oa-a', ids[0]);
  await page.selectOption('#oa-b', ids[1]);
  await expect(page.locator('#oa-compare-result')).toContainText('+150');
  await expect(page.locator('#oa-compare-result')).toContainText('+1 puntos porcentuales');
  await expect(page.locator('#oa-compare-result')).toContainText('distinta duración');

  await page.locator('#oa-imports .record-item').first().getByRole('button', { name: 'Borrar' }).click();
  await expect(page.locator('#oa-imports .record-item')).toHaveCount(1);
  expect(network).toBe(0);
});

test('restaurar respaldo refresca la analítica importada sin recargar', async ({ page }) => {
  await page.goto('/#analytics');
  await page.setInputFiles('#oa-file', file('Content 2026-01-01_2026-01-31 A.csv', csv(1, 1)));
  await page.click('#oa-form button[type=submit]');
  await page.click('#oa-save');
  await expect(page.locator('#oa-imports .record-item')).toHaveCount(1);
  page.on('dialog', d => d.accept());
  await show(page, 'workspace');
  const backup = { format: 'videoscope-workspace', version: 1, exportedAt: '2026-12-04T00:00:00Z', records: [] };
  await page.setInputFiles('#backup-file', { name: 'r.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.check('#backup-replace-confirm');
  await page.click('#backup-import');
  await expect(page.locator('#backup-status')).toContainText('Respaldo restaurado');
  await show(page, 'analytics');
  await expect(page.locator('#oa-imports .record-item')).toHaveCount(0);
});

test('al cambiar de archivo no se guarda el periodo detectado del archivo anterior', async ({ page }) => {
  await page.goto('/#analytics');
  await page.setInputFiles('#oa-file', file('Content 2026-01-01_2026-01-31 A.csv', csv(1, 1)));
  await page.click('#oa-form button[type=submit]');
  await expect(page.locator('#oa-start')).toHaveValue('2026-01-01');
  await page.setInputFiles('#oa-file', file('Content 2026-02-01_2026-02-28 B.csv', csv(2, 2)));
  await expect(page.locator('#oa-save')).toBeHidden();
  await page.click('#oa-form button[type=submit]');
  await expect(page.locator('#oa-start')).toHaveValue('2026-02-01');
  await expect(page.locator('#oa-status')).toContainText('2026-02-01 a 2026-02-28');
  await page.setInputFiles('#oa-file', file('Table data.csv', csv(3, 3)));
  await page.click('#oa-form button[type=submit]');
  await expect(page.locator('#oa-start')).toHaveValue('');
  await expect(page.locator('#oa-status')).toContainText('Indica el periodo');
});

test('serie diaria: mapeo manual de una columna no reconocida, gráfico y periodo deducido', async ({ page }) => {
  await page.goto('/#analytics');
  const daily = 'Fecha;Vistas;Visualizaciones X\n01/03/2026;10;4\n02/03/2026;;5\n03/03/2026;0;6\n';
  await page.setInputFiles('#oa-file', file('Chart data.csv', daily));
  await page.click('#oa-form button[type=submit]');
  await expect(page.locator('#oa-preview')).toContainText('Serie diaria: 3 días');
  await expect(page.locator('#oa-start')).toHaveValue('2026-03-01');
  await expect(page.locator('#oa-status')).toContainText('de las fechas del archivo');
  await page.getByLabel('Interpretación de la columna Visualizaciones X').selectOption('engagedViews');
  await expect(page.locator('#oa-mapping')).toContainText('Valores válidos');
  await page.getByLabel('Interpretación de la columna Visualizaciones X').selectOption('ctr');
  await page.getByLabel('Interpretación de la columna Vistas').selectOption('ignore');
  await page.getByLabel('Interpretación de la columna Visualizaciones X').selectOption('engagedViews');
  await page.getByLabel('Interpretación de la columna Vistas').selectOption('views');
  await page.fill('#oa-channel', 'Canal de prueba');
  await page.click('#oa-save');
  await expect(page.locator('#oa-imports')).toContainText('Canal de prueba');
  const id = await page.locator('#oa-view option').nth(1).getAttribute('value');
  await page.selectOption('#oa-view', id);
  await expect(page.locator('#oa-detail svg.line-chart')).toBeVisible();
  await expect(page.locator('#oa-detail')).toContainText('Visualizaciones interesadas');
});
