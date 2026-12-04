import test from 'node:test';
import assert from 'node:assert/strict';
import { channelReference, fetchChannels, isExactChannelReference, searchApiFilters, searchYouTube, YouTubeApiError } from '../docs/js/youtube.js';
import { describeResultMeta, describeQuota, formatDate, summarizeResultMeta } from '../docs/js/provenance.js';
import { zonedDateToUtc } from '../docs/js/youtube.js';
import { createBackup, validateBackup } from '../docs/js/backup.js';

const CH = 'UCylJe5QnD00InD88Alpy31A';
function mockFetch(handler) {
  const calls = [];
  globalThis.fetch = async url => { const u = new URL(url); calls.push(u); return handler(u); };
  return calls;
}
const ok = body => ({ ok: true, status: 200, json: async () => body });
const fail = (status, reason) => ({ ok: false, status, json: async () => ({ error: { errors: [{ reason }] } }) });
const signal = new AbortController().signal;

test('texto sin @ ni URL no se trata como canal exacto y da un mensaje claro', () => {
  assert.equal(isExactChannelReference('MrHistoria'), false);
  assert.throws(() => channelReference('MrHistoria'), /@handle/);
  assert.throws(() => channelReference('https://www.youtube.com/c/Algo'), /\/c\//);
  assert.equal(isExactChannelReference('@Canal'), true);
});

test('los filtros del conjunto se envían a search.list y se conservan al paginar', async () => {
  const calls = mockFetch(u => u.pathname.endsWith('/search')
    ? ok({ items: [{ id: { videoId: 'b' } }, { id: { videoId: 'a' } }], nextPageToken: 'P2', pageInfo: { totalResults: 1000000 } })
    : ok({ items: [{ id: 'a', snippet: {} }, { id: 'b', snippet: {} }] }));
  const filters = { from: '2026-01-01', to: '2026-02-01', duration: 'long', order: 'date', regionCode: 'CO', language: 'es' };
  const result = await searchYouTube({ mode: 'video', query: 'historia', key: 'k', signal, pageToken: 'P2', filters });
  const search = calls[0];
  // Calendar dates are interpreted in America/Bogota (UTC-5).
  assert.equal(search.searchParams.get('publishedAfter'), '2026-01-01T05:00:00Z');
  assert.equal(search.searchParams.get('publishedBefore'), '2026-02-02T04:59:59Z');
  assert.equal(search.searchParams.get('videoDuration'), 'long');
  assert.equal(search.searchParams.get('order'), 'date');
  assert.equal(search.searchParams.get('regionCode'), 'CO');
  assert.equal(search.searchParams.get('relevanceLanguage'), 'es');
  assert.equal(search.searchParams.get('pageToken'), 'P2');
  assert.deepEqual(result.items.map(i => i.id), ['b', 'a'], 'se respeta el orden devuelto por search.list');
  assert.deepEqual(result.meta.quota, { search: 1, general: 1 });
  assert.equal(result.meta.totalResults, 1000000);
});

test('filtros inválidos no se envían', () => {
  assert.deepEqual(searchApiFilters({ from: '01/02/2026', duration: 'x', order: 'viral', regionCode: 'col', language: 'español' }), {});
});

test('videos sin detalles (privados o eliminados) se cuentan como no disponibles', async () => {
  mockFetch(u => u.pathname.endsWith('/search') ? ok({ items: [{ id: { videoId: 'a' } }, { id: { videoId: 'gone' } }] }) : ok({ items: [{ id: 'a' }] }));
  const result = await searchYouTube({ mode: 'video', query: 'q', key: 'k', signal });
  assert.equal(result.items.length, 1);
  assert.equal(result.meta.unavailable, 1);
});

test('errores de cuota y de clave se clasifican', async () => {
  mockFetch(() => fail(403, 'quotaExceeded'));
  await assert.rejects(searchYouTube({ mode: 'video', query: 'q', key: 'k', signal }), e => e instanceof YouTubeApiError && e.category === 'quota');
  mockFetch(() => fail(400, 'keyInvalid'));
  await assert.rejects(searchYouTube({ mode: 'video', query: 'q', key: 'k', signal }), e => e.category === 'auth');
  mockFetch(() => fail(404, 'playlistNotFound'));
  await assert.rejects(searchYouTube({ mode: 'uploads', query: CH, key: 'k', signal }), e => e.category === 'not-found');
});

test('canal exacto inexistente se marca como no encontrado', async () => {
  mockFetch(() => ok({}));
  const result = await searchYouTube({ mode: 'channel', query: '@noexiste', key: 'k', signal });
  assert.equal(result.meta.notFound, true);
  assert.equal(result.items.length, 0);
});

test('fetchChannels agrupa por 50 IDs y reporta faltantes', async () => {
  const ids = Array.from({ length: 51 }, (_, i) => `UC${String(i).padStart(22, '0')}`);
  const calls = mockFetch(u => ok({ items: u.searchParams.get('id').split(',').filter(id => id !== ids[3]).map(id => ({ id })) }));
  const result = await fetchChannels([...ids, 'no-valido'], 'k', signal);
  assert.equal(calls.length, 2);
  assert.equal(result.items.length, 50);
  assert.deepEqual(result.missing, [ids[3]]);
  assert.deepEqual(result.meta.quota, { search: 0, general: 2 });
});

test('la procedencia no presenta totalResults como demanda ni acumulados como crecimiento', () => {
  const lines = describeResultMeta({ source: 'search.list + videos.list', scope: 'search', fetchedAt: '2026-12-04T10:00:00Z', quota: { search: 1, general: 1 }, totalResults: 5000, apiFilters: { order: 'date' }, unavailable: 0 }, { pageIndex: 1, pageSize: 25 }).join('\n');
  assert.match(lines, /No equivale a búsquedas realizadas por usuarios/);
  assert.match(lines, /no indican crecimiento reciente/);
  assert.match(lines, /página 2/);
  assert.match(lines, /No es una muestra completa/);
  assert.match(lines, /orden por fecha/);
  assert.doesNotMatch(lines, /viral|CTR|ingresos|volumen de búsqueda/i);
});

test('resumen plegado de procedencia: alcance correcto en una línea y sin cifras que parezcan demanda', () => {
  const base = { fetchedAt: '2026-12-04T15:00:00Z', quota: { search: 1, general: 1 }, totalResults: 5000, apiFilters: {} };
  assert.equal(summarizeResultMeta(null), '');
  const videos = summarizeResultMeta({ ...base, source: 'search.list + videos.list', scope: 'search' }, { pageIndex: 1, pageSize: 25 });
  assert.match(videos, /^Datos oficiales de YouTube · videos por tema · consultados .+ · página 2 · 25 elemento\(s\)$/);
  assert.match(summarizeResultMeta({ ...base, source: 'search.list + channels.list', scope: 'search' }), /búsqueda de canales/);
  assert.match(summarizeResultMeta({ ...base, source: 'playlistItems.list + videos.list', scope: 'uploads' }), /subidas de un canal/);
  assert.match(summarizeResultMeta({ ...base, source: 'channels.list', scope: 'exact' }), /canal exacto/);
  // The summary never shows totalResults or quota: those need the context given in the full detail.
  assert.doesNotMatch(videos, /5000|5\.000|cuota|search\.list/);
});

test('respaldo conserva canales de referencia y rechaza IDs inválidos', async () => {
  const record = { id: 'r1', type: 'reference-channel', channelId: CH, title: '', group: 'Historia', notes: 'Formato largo', createdAt: '2026-12-04T00:00:00Z', updatedAt: '2026-12-04T00:00:00Z' };
  const restored = validateBackup(JSON.parse(await createBackup([record], '2026-12-04T00:00:00Z')));
  assert.equal(restored.find(r => r.type === 'reference-channel').channelId, CH);
  const bad = JSON.parse(await createBackup([{ ...record, channelId: 'x' }], '2026-12-04T00:00:00Z'));
  assert.throws(() => validateBackup(bad), /ID no válido/);
});

test('cuota: separa el cupo de search.list del general y no muestra cuota restante', () => {
  const text = describeQuota({ search: 1, general: 1 });
  assert.match(text, /1 llamada a search\.list/);
  assert.match(text, /1 unidad del cupo general/);
  assert.match(text, /No es el consumo efectivo del proyecto ni la cuota restante/);
  assert.doesNotMatch(text, /quedan|restantes:/i);
});

test('zona horaria America/Bogota: límites y presentación coherentes cerca de medianoche', () => {
  assert.equal(zonedDateToUtc('2026-03-10', '00:00:00', 'America/Bogota'), '2026-03-10T05:00:00Z');
  assert.equal(zonedDateToUtc('2026-03-10', '23:59:59', 'America/Bogota'), '2026-03-11T04:59:59Z');
  // 23:30 Bogotá del 10 de marzo = 04:30 UTC del 11: dentro del filtro "hasta 2026-03-10" y mostrado como 10 de marzo.
  const lateNight = '2026-03-11T04:30:00Z';
  assert.ok(lateNight <= zonedDateToUtc('2026-03-10', '23:59:59', 'America/Bogota'));
  assert.match(formatDate(lateNight), /10/);
  // 00:30 Bogotá del 11 = 05:30 UTC del 11: fuera del filtro y mostrado como 11 de marzo.
  const afterMidnight = '2026-03-11T05:30:00Z';
  assert.ok(afterMidnight > zonedDateToUtc('2026-03-10', '23:59:59', 'America/Bogota'));
  assert.match(formatDate(afterMidnight), /11/);
});

test('página donde videos.list omite todos los detalles conserva el token siguiente', async () => {
  mockFetch(u => u.pathname.endsWith('/search') ? ok({ items: [{ id: { videoId: 'x' } }], nextPageToken: 'P3' }) : ok({ items: [] }));
  const result = await searchYouTube({ mode: 'video', query: 'q', key: 'k', signal });
  assert.equal(result.items.length, 0);
  assert.equal(result.nextPageToken, 'P3');
  assert.equal(result.meta.unavailable, 1);
});
