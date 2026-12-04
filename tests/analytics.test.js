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
