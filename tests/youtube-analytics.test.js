import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReportUrl, expiredApiRecords, fetchOwnReports, rowsFromReport, validClientId, SCOPES, AnalyticsApiError, authorizedGet } from '../docs/js/youtube-analytics.js';
import { periodValue } from '../docs/js/analytics.js';

test('URL de reports.query con channel==MINE, dimensiones y orden', () => {
  const day = buildReportUrl({ startDate: '2026-01-01', endDate: '2026-01-31', dimension: 'day' });
  assert.equal(day.origin + day.pathname, 'https://youtubeanalytics.googleapis.com/v2/reports');
  assert.equal(day.searchParams.get('ids'), 'channel==MINE');
  assert.equal(day.searchParams.get('dimensions'), 'day');
  assert.match(day.searchParams.get('metrics'), /engagedViews/);
  const video = buildReportUrl({ startDate: '2026-01-01', endDate: '2026-01-31', dimension: 'video' });
  assert.equal(video.searchParams.get('sort'), '-views');
  assert.throws(() => buildReportUrl({ startDate: '2026-02-01', endDate: '2026-01-01' }), AnalyticsApiError);
});

test('permisos mínimos de sólo lectura', () => {
  assert.deepEqual(SCOPES, ['https://www.googleapis.com/auth/yt-analytics.readonly', 'https://www.googleapis.com/auth/youtube.readonly']);
  assert.ok(validClientId('1234-abcdef.apps.googleusercontent.com'));
  assert.ok(!validClientId('https://evil.example'));
});

test('conversión de filas: minutos a horas, celdas ausentes como null', () => {
  const rows = rowsFromReport({ columnHeaders: [{ name: 'day' }, { name: 'views' }, { name: 'estimatedMinutesWatched' }, { name: 'averageViewDuration' }], rows: [['2026-01-01', 10, 90, null]] });
  assert.deepEqual(rows[0], { date: '2026-01-01', metrics: { views: 10, watchHours: 1.5, avgViewDuration: null } });
});

test('canal sin publicaciones: informes vacíos, nunca ceros inventados', async () => {
  const getJson = async url => url.hostname === 'www.googleapis.com' ? { items: [{ id: 'UCx', snippet: { title: 'Canal nuevo' } }] }
    : { columnHeaders: [...(url.searchParams.get('dimensions') ? [{ name: url.searchParams.get('dimensions') }] : []), { name: 'views' }], rows: [] };
  const [daily, video, country] = await fetchOwnReports({ token: 't', startDate: '2026-01-01', endDate: '2026-01-31', getJson });
  assert.equal(country.reportType, 'country');
  assert.deepEqual(country.countries, []);
  assert.equal(daily.days.length, 0);
  assert.equal(video.videos.length, 0);
  assert.equal(daily.totals, null);
  assert.equal(periodValue(daily, 'views').value, null);
  assert.equal(daily.channelLabel, 'Canal nuevo (UCx)');
  assert.equal(daily.source, 'youtube-analytics-api');
});

test('totales oficiales de la consulta sin dimensiones y títulos de videos', async () => {
  const getJson = async url => {
    if (url.pathname.endsWith('/videos')) return { items: [{ id: 'v1', snippet: { title: 'Video uno', publishedAt: '2026-01-02T10:00:00Z' } }] };
    if (url.pathname.endsWith('/channels')) return { items: [] };
    const dim = url.searchParams.get('dimensions');
    if (!dim) return { columnHeaders: [{ name: 'views' }, { name: 'averageViewDuration' }], rows: [[100, 42]] };
    if (dim === 'video') return { columnHeaders: [{ name: 'video' }, { name: 'views' }], rows: [['v1', 100]] };
    if (dim === 'country') return { columnHeaders: [{ name: 'country' }, { name: 'views' }], rows: [['ES', 10], ['ZZ', 1], ['CO', 90]] };
    return { columnHeaders: [{ name: 'day' }, { name: 'views' }], rows: [['2026-01-01', 60], ['2026-01-02', 40]] };
  };
  const [daily, video] = await fetchOwnReports({ token: 't', startDate: '2026-01-01', endDate: '2026-01-02', getJson });
  assert.equal(periodValue(daily, 'avgViewDuration').value, 42);
  assert.match(periodValue(daily, 'avgViewDuration').method, /Total/);
  assert.equal(video.videos[0].title, 'Video uno');
  assert.equal(daily.days.length, 2);
  const country = (await fetchOwnReports({ token: 't', startDate: '2026-01-01', endDate: '2026-01-02', getJson }))[2];
  assert.deepEqual(country.countries.map(c => [c.country, c.metrics.views]), [['CO', 90], ['ES', 10], ['ZZ', 1]], 'ZZ (no identificado) se conserva como dato y las filas se ordenan por vistas');
});

test('si Google rechaza el informe por país, los demás informes se devuelven igualmente', async () => {
  const getJson = async url => {
    if (url.searchParams.get('dimensions') === 'country') throw Object.assign(new Error('YouTube Analytics rechazó la combinación de métricas, dimensiones o fechas.'), { category: 'invalid' });
    return url.hostname === 'www.googleapis.com' ? { items: [] } : { columnHeaders: [{ name: 'views' }], rows: [] };
  };
  const reports = await fetchOwnReports({ token: 't', startDate: '2026-01-01', endDate: '2026-01-02', getJson });
  assert.equal(reports.length, 3);
  assert.match(reports[2].unavailable, /rechazó/);
});

test('errores de autorización y permisos se clasifican', async () => {
  globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
  await assert.rejects(authorizedGet(new URL('https://youtubeanalytics.googleapis.com/v2/reports'), 't'), e => e.category === 'auth');
  globalThis.fetch = async () => ({ ok: false, status: 403, json: async () => ({ error: { status: 'PERMISSION_DENIED', message: 'insufficient scopes' } }) });
  await assert.rejects(authorizedGet(new URL('https://youtubeanalytics.googleapis.com/v2/reports'), 't'), e => e.category === 'scope');
});

test('informes de la API guardados caducan a los 30 días', () => {
  const now = Date.parse('2026-12-31T00:00:00Z');
  const recs = [{ source: 'youtube-analytics-api', importedAt: '2026-11-01T00:00:00Z' }, { source: 'youtube-analytics-api', importedAt: '2026-12-20T00:00:00Z' }, { source: 'studio-csv', importedAt: '2025-01-01T00:00:00Z' }];
  assert.equal(expiredApiRecords(recs, now).length, 1);
});
