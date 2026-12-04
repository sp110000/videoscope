import { test, expect } from '@playwright/test';
import { STUDIO_TABLE, STUDIO_CHART, STUDIO_TOTALS } from '../fixtures/studio-export.js';
import { auditView } from '../helpers/a11y.js';

// Synthetic CSVs for tests only.
const csv = (views, ctr) => `Content,Video title,Views,Impressions,Impressions click-through rate (%)\nTotal,,${views},10000,${ctr}\nv1,Uno,${views},10000,${ctr}\nv2,Dos,,,\n`;
const file = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
// Views: each workspace area is shown by its hash (see docs/js/views.js).
const show = (page, view) => page.evaluate(v => { location.hash = v; }, view);


test('importa CSV de Studio con vista previa, evita duplicados, compara periodos y borra', async ({ page }) => {
  let network = 0;
  page.on('request', req => { if (!req.url().startsWith('http://127.0.0.1')) network += 1; });
  await page.goto('/#analytics');
  await page.setInputFiles('#oa-file', file('Content 2026-01-01_2026-02-01 Canal.csv', csv(100, 4)));
  await page.click('#oa-form button[type=submit]');
  await expect(page.locator('#oa-preview')).toContainText('valores aún sin contrastar');
  await expect(page.locator('#oa-preview')).toContainText('fila «Total» detectada');
  await expect(page.locator('#oa-start')).toHaveValue('2026-01-01');
  await page.click('#oa-save');
  await expect(page.locator('#oa-imports .record-item')).toHaveCount(1);

  await page.setInputFiles('#oa-file', file('Content 2026-01-01_2026-02-01 Canal.csv', csv(100, 4)));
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

  // Deleting asks for confirmation (sensitive action); cancelling keeps the report.
  page.once('dialog', dialog => dialog.dismiss());
  await page.locator('#oa-imports .record-item').first().getByRole('button', { name: 'Borrar' }).click();
  await expect(page.locator('#oa-imports .record-item')).toHaveCount(2);
  const confirmed = new Promise(resolve => page.once('dialog', async dialog => { resolve(dialog.message()); await dialog.accept(); }));
  await page.locator('#oa-imports .record-item').first().getByRole('button', { name: 'Borrar' }).click();
  expect(await confirmed).toContain('¿Borrar el informe');
  await expect(page.locator('#oa-imports .record-item')).toHaveCount(1);
  await expect(page.locator('#oa-status')).toContainText('registro de acciones');
  expect(network).toBe(0);
});

test('restaurar respaldo refresca la analítica importada sin recargar', async ({ page }) => {
  await page.goto('/#analytics');
  await page.setInputFiles('#oa-file', file('Content 2026-01-01_2026-02-01 A.csv', csv(1, 1)));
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
  await page.setInputFiles('#oa-file', file('Content 2026-01-01_2026-02-01 A.csv', csv(1, 1)));
  await page.click('#oa-form button[type=submit]');
  await expect(page.locator('#oa-start')).toHaveValue('2026-01-01');
  await page.setInputFiles('#oa-file', file('Content 2026-02-01_2026-03-01 B.csv', csv(2, 2)));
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
  await expect(page.locator('#oa-preview')).toContainText('Serie diaria del canal: 3 días');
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

test('exportación completa de Studio: tres archivos a la vez, periodo de las series, comprobación cruzada y alcance', async ({ page }) => {
  let network = 0;
  page.on('request', req => { if (!req.url().startsWith('http://127.0.0.1')) network += 1; });
  await page.goto('/#analytics');
  const exportFiles = (totals = STUDIO_TOTALS) => [file('Table data.csv', STUDIO_TABLE), file('Chart data.csv', STUDIO_CHART), file('Totals.csv', totals)];
  await page.setInputFiles('#oa-file', exportFiles());
  await page.click('#oa-form button[type=submit]');
  const preview = page.locator('#oa-preview');
  await expect(preview).toContainText('Tabla por video: 2 publicaciones');
  await expect(preview).toContainText('Serie por contenido y día: 2 contenido(s), 3 días');
  await expect(preview).toContainText('Serie diaria del canal: 3 días');
  await expect(preview).toContainText('Vistas, 1.100 en las filas y 1.300 en Total');
  await expect(preview.locator('li strong', { hasText: 'Coincide' })).toHaveCount(3);
  await expect(preview).toContainText('no prueba que sean una exportación original');
  await expect(page.locator('#oa-start')).toHaveValue('2025-03-17');
  await expect(page.locator('#oa-end')).toHaveValue('2025-03-19');
  await expect(page.locator('#oa-status')).toContainText('de las fechas de las series de la exportación');
  await expect(page.locator('#oa-mapping')).toBeEmpty();
  expect(await auditView(page)).toEqual([]);
  await page.click('#oa-save');
  await expect(page.locator('#oa-status')).toContainText('Guardadas 3 importaciones');
  await expect(page.locator('#oa-imports .record-item')).toHaveCount(3);
  await expect(page.locator('#oa-imports')).toContainText('2 contenido(s), no el canal');

  const option = name => page.locator('#oa-view option', { hasText: name }).first().getAttribute('value');
  await page.selectOption('#oa-view', await option('Table data.csv'));
  await expect(page.locator('#oa-detail')).toContainText('Filas frente a la fila «Total»');
  await expect(page.locator('#oa-detail')).toContainText('Fila «Total» del archivo');
  await expect(page.locator('#oa-detail')).toContainText('2025-03-18');
  await page.selectOption('#oa-view', await option('Chart data.csv'));
  await expect(page.locator('#oa-detail')).toContainText('incluye sólo los 2 contenido(s)');
  await expect(page.locator('#oa-detail')).toContainText('Contenidos de la serie');
  await expect(page.locator('#oa-detail')).toContainText('Suma de los 2 contenidos del archivo, no del canal');
  await page.selectOption('#oa-a', await option('Chart data.csv'));
  await page.selectOption('#oa-b', await option('Totals.csv'));
  await expect(page.locator('#oa-compare-result')).toContainText('se solapan');

  // The same files again: nothing is duplicated. A discrepancy is shown; files of two exports are not saved together.
  await page.setInputFiles('#oa-file', exportFiles());
  await page.click('#oa-form button[type=submit]');
  await page.click('#oa-save');
  await expect(page.locator('#oa-status')).toContainText('ya están importados');
  await page.emulateMedia({ reducedMotion: 'reduce' }); // no colour transition while auditing
  await page.selectOption('#theme', 'dark');
  await page.setInputFiles('#oa-file', exportFiles(STUDIO_TOTALS.replace('2025-03-19,600', '2025-03-19,601')));
  await page.click('#oa-form button[type=submit]');
  await expect(preview.locator('li strong', { hasText: 'Discrepancia' })).toHaveCount(1);
  await expect(preview).toContainText('(1.301) no coincide');
  expect(await auditView(page)).toEqual([]);
  await page.setInputFiles('#oa-file', [file('Table data.csv', STUDIO_TABLE), file('Totals.csv', STUDIO_TOTALS + '2025-03-20,0\n'), file('Chart data.csv', STUDIO_CHART)]);
  await page.click('#oa-form button[type=submit]');
  await expect(preview).toContainText('periodos distintos');
  await expect(page.locator('#oa-save')).toBeHidden();
  expect(await auditView(page)).toEqual([]);
  expect(network).toBe(0);
});

test('importa «Ubicación geográfica» de Studio y el globo muestra la audiencia de ese país', async ({ page }) => {
  // Headers of the owner's original export (es); rows are synthetic test data.
  const geo = 'Área geográfica,Visualizaciones,Tiempo de visualización (horas),Duración media de las visualizaciones\nTotal,40,2,0:03:00\nCO,30,1.5,0:03:00\nMéxico,10,0.5,0:03:00\n';
  await page.goto('/#analytics');
  await page.setInputFiles('#oa-file', file('Datos de la tabla.csv', geo));
  await page.click('#oa-form button[type=submit]');
  await expect(page.locator('#oa-preview')).toContainText('2 país(es)');
  await page.fill('#oa-start', '2026-11-06'); await page.fill('#oa-end', '2026-12-03');
  await page.click('#oa-save');
  await expect(page.locator('#oa-imports .record-item')).toHaveCount(1);
  await page.goto('/#globe');
  await expect(page.locator('#geo-status')).toContainText('Listo');
  await page.fill('#geo-search', 'colombia');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-audience')).toContainText('75');
});
