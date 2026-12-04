import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeStudioCsv, comparePeriods, detectPeriodFromFileName, fingerprint, parseCsv, parseNumber, periodValue } from '../docs/js/analytics.js';

// Synthetic fixtures for tests only. They imitate the documented Studio "Table data.csv" layout.
const EN = `Content,Video title,Video publish time,Duration,Views,Watch time (hours),Impressions,Impressions click-through rate (%),Average view duration
Total,,,,1500,50.5,20000,5.5,0:02:01
vid_A,"Título, con coma",2026-01-03,600,1000,40,10000,8,0:02:24
vid_B,Otro,2026-01-10,300,500,10.5,10000,3,0:01:15
`;

test('parseCsv soporta comillas, BOM y punto y coma', () => {
  assert.deepEqual(parseCsv('﻿a,"b ""x"", c"\n1,2\n').rows, [['a', 'b "x", c'], ['1', '2']]);
  assert.equal(parseCsv('a;b\n1,5;2\n').delimiter, ';');
  assert.throws(() => parseCsv('a,"b\n'), /comillas/);
});

test('ausente no es cero', () => {
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber('—'), null);
  assert.equal(parseNumber('0'), 0);
  assert.equal(parseNumber('1,234'), 1234);
  assert.equal(parseNumber('1.234,5', true), 1234.5);
  assert.equal(parseNumber('abc'), null);
});

test('separa la fila Total de los videos y reconoce columnas', () => {
  const result = analyzeStudioCsv(EN);
  assert.equal(result.videos.length, 2);
  assert.equal(result.totals.views, 1500);
  assert.equal(result.videos[0].title, 'Título, con coma');
  assert.equal(result.videos[0].metrics.avgViewDuration, 144);
  assert.deepEqual(result.unknown, []);
  assert.ok(result.metrics.includes('ctr'));
});

test('encabezados en español y punto y coma', () => {
  const es = 'Contenido;Título del video;Vistas;Tiempo de reproducción (horas);Columna rara\nTotal;;10;1,5;x\nv1;Uno;10;1,5;y\n';
  const result = analyzeStudioCsv(es);
  assert.equal(result.videos[0].metrics.watchHours, 1.5);
  assert.deepEqual(result.unknown, ['Columna rara']);
});

test('rechaza archivos sin ID o sin métricas', () => {
  assert.throws(() => analyzeStudioCsv('Views\n1\n'), /Content\/Contenido/);
  assert.throws(() => analyzeStudioCsv('Content,Video title\nv1,x\n'), /ninguna métrica/);
});

test('IDs repetidos y filas sin ID se reportan', () => {
  const r = analyzeStudioCsv('Content,Views\nv1,1\nv1,2\n,3\n');
  assert.equal(r.videos.length, 1);
  assert.equal(r.issues.length, 2);
});

test('agregación: usa Total oficial; si falta, suma o pondera sólo con denominador', () => {
  const withTotal = { ...analyzeStudioCsv(EN) };
  assert.match(periodValue(withTotal, 'views').method, /Total/);
  const noTotal = { ...withTotal, totals: null };
  assert.equal(periodValue(noTotal, 'views').value, 1500);
  // CTR ponderado por impresiones: (8*10000 + 3*10000) / 20000 = 5.5, no promedio simple de porcentajes.
  assert.equal(periodValue(noTotal, 'ctr').value, 5.5);
  const missingDen = { ...noTotal, videos: noTotal.videos.map((v, i) => i ? { ...v, metrics: { ...v.metrics, impressions: null } } : v) };
  assert.equal(periodValue(missingDen, 'ctr').value, null);
  const missingViews = { ...noTotal, videos: noTotal.videos.map((v, i) => i ? { ...v, metrics: { ...v.metrics, views: null } } : v) };
  assert.equal(periodValue(missingViews, 'views').value, null, 'suma incompleta no se presenta');
});

test('comparación exige periodos, rechaza solapes y avisa duraciones distintas', () => {
  const base = analyzeStudioCsv(EN);
  const a = { ...base, id: 'a', periodStart: '2026-01-01', periodEnd: '2026-01-31' };
  const b = { ...base, id: 'b', periodStart: '2026-02-01', periodEnd: '2026-02-28', totals: { ...base.totals, views: 3000, ctr: 6.5 } };
  assert.equal(comparePeriods({ ...a, periodStart: '' }, b).comparable, false);
  assert.match(comparePeriods(a, { ...b, periodStart: '2026-01-15' }).problems[0], /solapan/);
  const cmp = comparePeriods(b, a);
  assert.equal(cmp.early.id, 'a');
  const views = cmp.rows.find(r => r.key === 'views');
  assert.equal(views.change, 1500);
  assert.equal(views.relative, 1);
  const ctr = cmp.rows.find(r => r.key === 'ctr');
  assert.equal(ctr.change, 1);
  assert.equal(ctr.unit, 'puntos porcentuales');
  assert.match(cmp.notes.join(' '), /distinta duración/);
});

test('periodo desde nombre de archivo y huella estable', async () => {
  assert.deepEqual(detectPeriodFromFileName('Content 2026-01-01_2026-01-31 Canal.zip'), { start: '2026-01-01', end: '2026-01-31' });
  assert.equal(detectPeriodFromFileName('Table data.csv'), null);
  assert.equal(await fingerprint('a\r\nb\n'), await fingerprint('a\nb'));
});

import { createBackup, validateBackup } from '../docs/js/backup.js';
test('respaldo de importaciones de analítica: ida y vuelta y rechazo de datos manipulados', async () => {
  const a = analyzeStudioCsv(EN);
  const record = { id: 'i1', type: 'analytics-import', title: 'Table data.csv', fileName: 'Table data.csv', fingerprint: 'a'.repeat(64),
    importedAt: '2026-12-04T00:00:00Z', periodStart: '2026-01-01', periodEnd: '2026-01-31', recognized: a.recognized, metrics: a.metrics,
    videos: a.videos, totals: a.totals, createdAt: '2026-12-04T00:00:00Z', updatedAt: '2026-12-04T00:00:00Z' };
  const restored = validateBackup(JSON.parse(await createBackup([record], '2026-12-04T00:00:00Z')));
  assert.equal(restored[0].videos.length, 2);
  const bad = JSON.parse(await createBackup([record], '2026-12-04T00:00:00Z'));
  bad.records[0].videos[0].metrics.views = '<script>';
  assert.throws(() => validateBackup(bad), /analítica/);
});

test('duración media: pondera por visualizaciones interesadas, no por vistas', () => {
  const ds = { totals: null, metrics: ['views', 'engagedViews', 'avgViewDuration'], videos: [
    { videoId: 'A', metrics: { views: 1000, engagedViews: 100, avgViewDuration: 60 } },
    { videoId: 'B', metrics: { views: 1000, engagedViews: 900, avgViewDuration: 10 } }] };
  assert.equal(periodValue(ds, 'avgViewDuration').value, 15);
  const noEngaged = { totals: null, metrics: ['views', 'avgViewDuration'], videos: ds.videos.map(v => ({ ...v, metrics: { views: v.metrics.views, avgViewDuration: v.metrics.avgViewDuration } })) };
  const r = periodValue(noEngaged, 'avgViewDuration');
  assert.equal(r.value, null);
  assert.match(r.reason, /No agregable con las columnas disponibles/);
  assert.equal(periodValue({ ...noEngaged, totals: { avgViewDuration: 20 } }, 'avgViewDuration').value, 20, 'la fila Total tiene prioridad');
});

import { decidePeriod } from '../docs/js/own-analytics.js';
test('periodo: un periodo detectado del archivo anterior no se arrastra al nuevo', () => {
  const jan = { start: '2026-01-01', end: '2026-01-31' }, feb = { start: '2026-02-01', end: '2026-02-28' };
  const d1 = decidePeriod(jan, 'detected', feb);
  assert.deepEqual([d1.start, d1.end, d1.source], ['2026-02-01', '2026-02-28', 'detected']);
  const d2 = decidePeriod(jan, 'detected', null);
  assert.deepEqual([d2.start, d2.end], ['', ''], 'sin periodo en el nuevo nombre, se vacía y se pide');
  const d3 = decidePeriod(jan, 'manual', feb);
  assert.equal(d3.conflict, true);
  assert.equal(d3.start, '2026-01-01');
  assert.doesNotMatch(d3.message, /^Periodo tomado del nombre/);
  assert.equal(decidePeriod(jan, 'manual', null).start, '2026-01-01');
});

test('serie diaria: periodo deducido de los datos, fila Total y fechas d/m/a', () => {
  const daily = 'Fecha;Vistas;Tiempo de reproducción (horas)\nTotal;30;3,5\n02/01/2026;10;1,5\n01/01/2026;20;2\n31/01/2026;;\n';
  const r = analyzeStudioCsv(daily);
  assert.equal(r.reportType, 'daily');
  assert.equal(r.dateFormat, 'dmy');
  assert.equal(r.decimal, ',');
  assert.deepEqual(r.dataPeriod, { start: '2026-01-01', end: '2026-01-31', count: 3 });
  assert.equal(r.days[0].date, '2026-01-01');
  assert.equal(r.days[2].metrics.views, null, 'celda vacía = sin dato');
  assert.equal(r.totals.watchHours, 3.5);
});

test('mapeo manual: una columna no reconocida se asigna y se valida su contenido', () => {
  const csv = 'Content,Engaged views,Average view duration,Mystery\nv1,100,60,abc\nv2,900,10,def\n';
  const auto = analyzeStudioCsv(csv);
  assert.ok(auto.unknown.includes('Engaged views'));
  const mapped = analyzeStudioCsv(csv, { mapping: ['content', 'engagedViews', 'avgViewDuration', 'ignore'] });
  assert.equal(periodValue({ ...mapped, totals: null }, 'avgViewDuration').value, 15);
  const wrong = analyzeStudioCsv(csv, { mapping: ['content', 'engagedViews', 'avgViewDuration', 'views'] });
  assert.equal(wrong.blocking, true);
  assert.match(wrong.issues[0], /no numéricos/);
  assert.throws(() => analyzeStudioCsv(csv, { mapping: ['content', 'views', 'views', 'ignore'] }), /una sola vez/);
});

test('opciones de separador, decimales y unidades', () => {
  const tsv = 'Content\tAverage view duration\tWatch time (hours)\nv1\t2,5\t90\n';
  const r = analyzeStudioCsv(tsv, { decimal: ',', durationUnit: 'minutes', watchUnit: 'minutes' });
  assert.equal(r.delimiter, '\t');
  assert.equal(r.videos[0].metrics.avgViewDuration, 150);
  assert.equal(r.videos[0].metrics.watchHours, 1.5);
});

test('porcentaje fuera de rango se marca como advertencia', () => {
  const r = analyzeStudioCsv('Content,Impressions click-through rate (%)\nv1,150\nv2,5\n');
  assert.equal(r.columnChecks.find(c => c.key === 'ctr').verdict, 'warning');
});

import { coverage } from '../docs/js/analytics.js';
test('cobertura de serie diaria y aviso en la comparación', () => {
  const a = { ...analyzeStudioCsv('Date,Views\n2026-01-01,1\n2026-01-02,1\n'), id: 'a', title: 'A', periodStart: '2026-01-01', periodEnd: '2026-01-03' };
  assert.deepEqual(coverage(a), { expectedDays: 3, present: 2, missingDays: 1 });
  const b = { ...analyzeStudioCsv('Date,Views\n2026-02-01,1\n2026-02-02,1\n2026-02-03,1\n'), id: 'b', title: 'B', periodStart: '2026-02-01', periodEnd: '2026-02-03' };
  const cmp = comparePeriods(a, b);
  assert.match(cmp.notes.join(' '), /faltan 1 de 3 días/);
  assert.equal(cmp.rows.find(r => r.key === 'views').before.value, 2);
});

test('serie diaria por video y día se agrega por fecha sólo para recuentos', () => {
  const r = analyzeStudioCsv('Date,Content,Views,Impressions click-through rate (%)\n2026-01-01,a,10,5\n2026-01-01,b,5,3\n2026-01-02,a,,2\n2026-01-02,b,4,1\n');
  assert.equal(r.longFormat, true);
  assert.equal(r.days.length, 2);
  assert.equal(r.days[0].metrics.views, 15);
  assert.equal(r.days[1].metrics.views, null, 'un valor ausente impide la suma del día');
  assert.equal(r.days[0].metrics.ctr, null);
  assert.match(r.issues.join(' '), /No agregables por día/);
});

// ---------------------------------------------------------------------------------------------------------------
// Regression tests for the structure of a Studio export; fixtures and their evidence: tests/fixtures/studio-export.js.
import { crossCheckExport, parseDay, rowsVersusTotal } from '../docs/js/analytics.js';
import { STUDIO_TABLE as TABLE, STUDIO_CHART as CHART, STUDIO_TOTALS as TOTALS } from './fixtures/studio-export.js';
const exportParts = (table = TABLE, chart = CHART, totals = TOTALS) => [['Table data.csv', table], ['Chart data.csv', chart], ['Totals.csv', totals]]
  .map(([fileName, text]) => ({ fileName, analysis: analyzeStudioCsv(text) }));

test('exportación de Studio: tipo de archivo por columnas, ID con espacio de escape y fechas «Mar 18, 2025»', () => {
  const [table, chart, totals] = exportParts().map(p => p.analysis);
  assert.deepEqual([table.layout, chart.layout, totals.layout], ['table', 'content-daily', 'channel-daily']);
  assert.equal(table.videos[0].videoId, '-AAAAAAAAAA', 'el espacio que evita fórmulas se quita; el guion se conserva');
  assert.equal(table.videos[0].videoId.length, 11);
  assert.equal(table.dateFormat, 'text');
  assert.deepEqual(table.videos.map(v => v.publishedAt), ['2025-03-18', '2025-04-05'], 'con y sin coma tras el día');
  assert.equal(table.totals.views, 1300);
  assert.equal(table.videos[0].metrics.duration, 46);
  // Daily files: the day column is ISO, the publish column keeps its own format.
  assert.equal(chart.dateFormat, 'iso');
  assert.deepEqual(chart.contents.map(c => [c.videoId, c.publishedAt, c.metrics.views, c.metrics.duration]),
    [['-AAAAAAAAAA', '2025-03-18', 700, 46], ['BBBBBBBBBBB', '2025-04-05', 400, 19]]);
  assert.equal(chart.days[0].metrics.views, 0, 'antes de publicarse el día vale 0, no «sin dato»');
  assert.doesNotMatch(chart.issues.join(' '), /Duración/, 'la duración no es una métrica diaria que falte');
  assert.match(chart.issues.join(' '), /no es el total del canal/);
  assert.deepEqual(totals.dataPeriod, { start: '2025-03-17', end: '2025-03-19', count: 3 });
});

test('totales del periodo: método explícito según el tipo de archivo', () => {
  const [table, chart, totals] = exportParts().map(p => p.analysis);
  assert.match(periodValue(table, 'views').method, /Total/);
  assert.equal(periodValue(totals, 'views').value, 1300);
  assert.equal(periodValue(totals, 'views').method, 'Suma de días (cálculo propio)');
  assert.equal(periodValue(chart, 'views').value, 1100);
  assert.match(periodValue(chart, 'views').method, /2 contenidos del archivo, no del canal/);
  assert.match(periodValue(table, 'duration').reason, /duración de cada video/);
});

test('filas frente a la fila Total: la diferencia se muestra, no se corrige', () => {
  const table = analyzeStudioCsv(TABLE);
  const gaps = Object.fromEntries(rowsVersusTotal(table).map(g => [g.key, g]));
  assert.deepEqual([gaps.views.rows, gaps.views.total, gaps.views.difference], [1100, 1300, 200]);
  assert.equal(gaps.subscribers.difference, -1, 'suscriptores netos: las filas pueden superar al Total');
  assert.equal(gaps.watchHours.rows, 30.375, 'sin ruido de coma flotante');
  assert.equal(gaps.ctr, undefined, 'los porcentajes no se suman');
  assert.deepEqual(rowsVersusTotal({ ...table, totals: null }), []);
});

test('comprobación cruzada de una exportación: periodo deducido y coincidencias', () => {
  const cross = crossCheckExport(exportParts());
  assert.deepEqual(cross.period, { start: '2025-03-17', end: '2025-03-19' });
  assert.deepEqual(cross.problems, []);
  assert.equal(cross.checks.length, 3);
  assert.ok(cross.checks.every(c => c.ok === true), JSON.stringify(cross.checks));
  assert.match(cross.checks[0].text, /Totals\.csv \(1\.300\) coincide con la fila Total de Table data\.csv \(1\.300\)/);
  assert.match(cross.checks[2].text, /suman 1\.100, el 84,6 % del canal/);
});

test('comprobación cruzada: discrepancias, periodos distintos y archivos repetidos', () => {
  const off = crossCheckExport(exportParts(TABLE, CHART, TOTALS.replace('2025-03-19,600', '2025-03-19,601')));
  assert.equal(off.checks[0].ok, false);
  assert.match(off.checks[0].text, /no coincide/);
  const otherChart = CHART.replace('2025-03-19,BBBBBBBBBBB,Clip sintético dos,"Apr 5, 2025",19,400', '2025-03-19,BBBBBBBBBBB,Clip sintético dos,"Apr 5, 2025",19,399');
  assert.match(crossCheckExport(exportParts(TABLE, otherChart)).checks[1].text, /1 suman lo mismo .*, 1 no/);
  const shifted = crossCheckExport(exportParts(TABLE, CHART, TOTALS + '2025-03-20,0\n'));
  assert.equal(shifted.period, null);
  assert.match(shifted.problems[0], /periodos distintos/);
  const twice = crossCheckExport([...exportParts(), { fileName: 'Copia.csv', analysis: analyzeStudioCsv(TABLE) }]);
  assert.match(twice.problems[0], /mismo tipo/);
  const holes = crossCheckExport(exportParts(TABLE, CHART, 'Date,Views\n2025-03-17,50\n2025-03-18,\n2025-03-19,600\n'));
  assert.equal(holes.checks[0].ok, null, 'un día sin dato impide la suma; no se da por buena');
});

test('comparar periodos: una serie por contenido no se compara con el canal ni con otros contenidos', () => {
  const chart = { ...analyzeStudioCsv(CHART), id: 'c', periodStart: '2025-03-17', periodEnd: '2025-03-19' };
  const totals = { ...analyzeStudioCsv(TOTALS.replaceAll('2025-03', '2025-04')), id: 't', periodStart: '2025-04-17', periodEnd: '2025-04-19' };
  assert.match(comparePeriods(chart, totals).problems.join(' '), /no son comparables/);
  const later = { ...analyzeStudioCsv(CHART.replaceAll('2025-03-1', '2025-04-1')), id: 'l', periodStart: '2025-04-17', periodEnd: '2025-04-19' };
  assert.equal(comparePeriods(chart, later).comparable, true, 'mismos contenidos, periodos distintos');
  const fewer = { ...later, contents: later.contents.slice(0, 1) };
  assert.match(comparePeriods(chart, fewer).problems.join(' '), /contenidos distintos/);
});

test('fechas de publicación en texto: formato explícito, sin depender de Date.parse', () => {
  assert.equal(parseDay('Mar 18, 2025', 'text'), '2025-03-18');
  assert.equal(parseDay('September 3, 2024', 'text'), '2024-09-03');
  assert.equal(parseDay('Sept. 3, 2024', 'text'), '2024-09-03');
  assert.equal(parseDay('Feb 30, 2025', 'text'), null, 'fecha inexistente');
  assert.equal(parseDay('Foo 3, 2024', 'text'), null);
  assert.equal(parseDay('18 Mar 2025', 'text'), null, 'otro orden: sin evidencia, se pide elegir el formato');
});

test('encabezados en español documentados por un importador de terceros (licencia MIT)', () => {
  const es = 'Contenido,Título del vídeo,Hora de publicación del vídeo,Duración,Visualizaciones,Tiempo de visualización (horas),Suscriptores,Impresiones,Porcentaje de clics de las impresiones (%)\n'
    + 'Total,,,,10,1.5,1,100,10\n -CCCCCCCCCC,Uno,"Dec 11, 2020",533,10,1.5,1,100,10\n';
  const r = analyzeStudioCsv(es);
  assert.deepEqual(r.unknown, []);
  assert.deepEqual(r.mapping, ['content', 'title', 'publishedAt', 'duration', 'views', 'watchHours', 'subscribers', 'impressions', 'ctr']);
  assert.equal(r.decimal, '.', 'con coma como separador, decimales con punto aunque los encabezados estén en español');
  assert.deepEqual([r.videos[0].videoId, r.videos[0].publishedAt], ['-CCCCCCCCCC', '2020-12-11']);
  const daily = analyzeStudioCsv('Fecha,Contenido,Visualizaciones\n2025-03-17,X1,3\n');
  assert.equal(daily.layout, 'content-daily');
});

test('respaldo: tipo de archivo y contenidos de la serie; valores manipulados se rechazan', async () => {
  const a = analyzeStudioCsv(CHART);
  const record = { id: 'c1', type: 'analytics-import', title: 'Chart data.csv', fileName: 'Chart data.csv', fingerprint: 'b'.repeat(64), reportType: 'daily', layout: a.layout,
    importedAt: '2026-12-04T00:00:00Z', periodStart: '2025-03-17', periodEnd: '2025-03-19', recognized: a.recognized, metrics: a.metrics,
    videos: [], days: a.days, contents: a.contents, totals: null, createdAt: '2026-12-04T00:00:00Z', updatedAt: '2026-12-04T00:00:00Z' };
  const restored = validateBackup(JSON.parse(await createBackup([record], '2026-12-04T00:00:00Z')));
  assert.equal(restored[0].contents.length, 2);
  assert.equal(restored[0].layout, 'content-daily');
  for (const tamper of [r => { r.layout = 'otro'; }, r => { r.contents[0].metrics.views = 'x'; }, r => { r.contents = Array(501).fill(r.contents[0]); }]) {
    const bad = JSON.parse(await createBackup([record], '2026-12-04T00:00:00Z'));
    tamper(bad.records[0]);
    assert.throws(() => validateBackup(bad), /analítica/);
  }
});

import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
test('script local de comprobación: estructura y coincidencias sin títulos ni IDs; código 1 ante discrepancias', () => {
  const root = mkdtempSync(join(tmpdir(), 'vs-studio-'));
  try {
    const dir = join(root, 'Contenido 2025-03-17_2025-03-20 Canal');
    mkdirSync(dir);
    writeFileSync(join(dir, 'Table data.csv'), TABLE); writeFileSync(join(dir, 'Chart data.csv'), CHART); writeFileSync(join(dir, 'Totals.csv'), TOTALS);
    const out = execFileSync(process.execPath, ['scripts/check-studio-export.mjs', dir], { encoding: 'utf8' });
    assert.equal(out.match(/^coincide · /gm).length, 3);
    assert.match(out, /Periodo según el nombre \(último día con datos = día anterior a la segunda fecha\): 2025-03-17 a 2025-03-19/);
    assert.match(out, /Periodo según las series: 2025-03-17 a 2025-03-19/);
    assert.match(out, /Content → content \| Video title → title/);
    assert.doesNotMatch(out, /Clip sintético|AAAAAAAAAA|BBBBBBBBBBB/, 'ni títulos ni IDs en la salida');
    writeFileSync(join(dir, 'Totals.csv'), TOTALS.replace('2025-03-19,600', '2025-03-19,601'));
    assert.throws(() => execFileSync(process.execPath, ['scripts/check-studio-export.mjs', dir], { encoding: 'utf8' }),
      error => error.status === 1 && /DISCREPANCIA/.test(error.stdout));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('Studio es (exportación original del propietario, 2026-12-04): cabeceras de miniatura, archivos vacíos y periodo del nombre', async () => {
  const { analyzeStudioCsv: analyze, isHeaderOnly, studioNamePeriod } = await import('../docs/js/analytics.js');
  // Same headers as the owner's export; values are synthetic test data.
  const table = 'Contenido,Título del vídeo,Hora de publicación del vídeo,Duración,Visualizaciones,Tiempo de visualización (horas),Suscriptores,Impresiones de la miniatura,Porcentaje de clics de las miniaturas (%)\nTotal,,,,0,0,0,0,\n';
  const a = analyze(table);
  assert.equal(a.mapping[7], 'impressions');
  assert.equal(a.mapping[8], 'ctr');
  assert.deepEqual(a.unknown, []);
  assert.equal(isHeaderOnly('Fecha,Contenido,Visualizaciones\n'), true);
  assert.equal(isHeaderOnly(table), false);
  assert.deepEqual(studioNamePeriod('Contenido 2026-11-06_2026-12-04 Canal'), { start: '2026-11-06', end: '2026-12-03' });
  assert.equal(studioNamePeriod('Datos de la tabla.csv'), null);
});

test('Studio «Ubicación geográfica» (encabezados de la exportación original del propietario): tabla por país sin adivinar', async () => {
  const { analyzeStudioCsv: analyze, countryCode } = await import('../docs/js/analytics.js');
  assert.equal(countryCode('CO'), 'CO');
  assert.equal(countryCode('México'), 'MX');
  assert.equal(countryCode('espana'), 'ES');
  assert.equal(countryCode('Atlántida'), null);
  // Headers as exported; rows are synthetic test data.
  const csv = 'Área geográfica,Visualizaciones,Tiempo de visualización (horas),Duración media de las visualizaciones\nTotal,30,1.5,0:03:00\nCO,20,1.0,0:03:00\nMéxico,9,0.4,0:02:40\nDesconocido,1,0.1,0:06:00\n';
  const a = analyze(csv);
  assert.equal(a.reportType, 'country');
  assert.deepEqual(a.unknown, []);
  assert.deepEqual(a.countries.map(c => c.country), ['CO', 'MX']);
  assert.equal(a.countries[0].metrics.views, 20);
  assert.equal(a.totals.views, 30);
  assert.ok(a.issues.some(i => i.includes('Desconocido') && i.includes('no se adivina')));
  const empty = analyze('Área geográfica,Visualizaciones,Tiempo de visualización (horas),Duración media de las visualizaciones\nTotal,0,0,0:00:00\n');
  assert.equal(empty.reportType, 'country');
  assert.deepEqual(empty.countries, []);
});
