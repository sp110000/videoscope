import test from 'node:test';
import assert from 'node:assert/strict';
import { compareTitle, describeTitles, PATTERNS, quantile, titleFeatures, titleTerms, visibleLength } from '../docs/js/title-structure.js';
import { fetchRecentUploads, isoDurationSeconds } from '../docs/js/youtube.js';

// Synthetic titles for tests only.
const A = 'UC' + 'a'.repeat(22), B = 'UC' + 'b'.repeat(22);
const item = (channelId, title, durationSeconds = 600) => ({ channelId, channelTitle: channelId === A ? 'Canal A' : 'Canal B', videoId: 'x', title, durationSeconds });
const SAMPLE = [
  item(A, '10 lugares de Bogotá que no conoces | Historia'),
  item(A, '¿Por qué Bogotá se llama así? (Historia)'),
  item(A, 'La HISTORIA de Bogotá en 1538 🏛️', 100),
  item(B, 'Historia de Medellín: el origen'),
  item(B, 'Medellín 2024 #shorts', 30),
  item(B, 'Sin duración conocida', null)
];

test('patrones: definiciones explícitas y casos límite', () => {
  const p = title => Object.entries(titleFeatures(title).patterns).filter(([, v]) => v).map(([k]) => k).sort();
  assert.deepEqual(p('10 lugares | Historia'), ['number', 'separator', 'startsWithNumber']);
  assert.deepEqual(p('¡Mira esto!'), ['exclamation']);
  assert.deepEqual(p('Directo a las 10:30'), ['number'], 'los dos puntos de una hora no son un separador');
  assert.deepEqual(p('La ONU en 1945 (resumen) 🌎 #historia'), ['brackets', 'capsWord', 'emoji', 'hashtag', 'number', 'year']);
  assert.deepEqual(p('Antes - después'), ['separator']);
  assert.deepEqual(p('Bien-estar'), [], 'un guion dentro de una palabra no separa');
  assert.equal(PATTERNS.length, 10);
});

test('longitud en caracteres visibles y términos sin palabras vacías, una vez por título', () => {
  assert.equal(visibleLength('🏛️ab'), 3);
  assert.equal(visibleLength('Bogotá'), 6);
  assert.deepEqual(titleTerms('La historia de la HISTORIA de Bogotá en 3 minutos'), ['historia', 'bogotá', 'minutos']);
  assert.deepEqual(titleTerms('the best of 2024'), ['best'], 'cifras sin letras no son términos');
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
  assert.equal(quantile([], 0.5), null);
});

test('descripción: por canal, en conjunto, términos compartidos y avisos de muestra', () => {
  const d = describeTitles(SAMPLE);
  assert.equal(d.count, 6);
  assert.equal(d.channelCount, 2);
  assert.equal(d.smallSample, true);
  const historia = d.terms.find(t => t.term === 'historia');
  assert.deepEqual([historia.titles, historia.channels], [4, 2]);
  assert.equal(d.terms.find(t => t.term === 'bogotá').channels, 1);
  assert.ok(!d.terms.some(t => t.titles < 2), 'sólo términos repetidos');
  assert.equal(d.patterns.find(p => p.key === 'number').count, 3);
  const a = d.channels.find(c => c.channelId === A);
  assert.equal(a.count, 3);
  assert.equal(a.patterns.question, 1 / 3);
});

test('duración: hasta 3 min y más de 3 min; sin duración queda fuera de ambos', () => {
  const short = describeTitles(SAMPLE, { duration: 'short' });
  assert.deepEqual(short.count, 2);
  assert.equal(short.withoutDuration, 1);
  assert.equal(describeTitles(SAMPLE, { duration: 'long' }).count, 3);
});

test('desequilibrio entre canales se señala', () => {
  const many = [...Array.from({ length: 9 }, (_, i) => item(A, `Título ${i} de prueba`)), item(B, 'Uno solo de prueba')];
  assert.equal(describeTitles(many).unbalanced, true);
  assert.equal(describeTitles(SAMPLE).unbalanced, false);
});

test('comparar un título propio: posición y coincidencias, sin puntuación', () => {
  const d = describeTitles(SAMPLE);
  const out = compareTitle('Historia de Cali en 10 datos', d);
  const by = Object.fromEntries(out.map(o => [o.criterion, o.text]));
  assert.match(by.Longitud, /^28 caracteres: dentro de la mitad central de los 6 títulos de referencia \(23,5–37,8; mediana 31\)/);
  assert.match(compareTitle('Cali', d)[0].text, /más corto que la mitad central/);
  assert.match(compareTitle('x'.repeat(60), d)[0].text, /más largo que la mitad central/);
  assert.match(by['Contiene cifras'], /Lo usa, como el 50 %/);
  assert.match(by.Términos, /historia \(4 títulos, 2 canal\(es\)\)/);
  assert.match(by.Muestra, /Sólo 6 títulos/);
  assert.match(by.Alcance, /no garantiza resultados/);
  assert.ok(!out.some(o => /puntuación|mejor|peor|\d+\/100/.test(o.text)));
  assert.deepEqual(compareTitle('', d), []);
  assert.deepEqual(compareTitle('Algo', describeTitles([])), []);
});

test('duración ISO 8601 de YouTube', () => {
  assert.equal(isoDurationSeconds('PT1H2M3S'), 3723);
  assert.equal(isoDurationSeconds('PT45S'), 45);
  assert.equal(isoDurationSeconds('P0D'), null, 'directos sin duración');
  assert.equal(isoDurationSeconds('PT'), null);
  assert.equal(isoDurationSeconds(undefined), null);
});

test('subidas recientes: clave en cabecera, cuota observada, vídeos no disponibles fuera y canales sin subidas', async () => {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = new URL(url);
    calls.push({ endpoint: u.pathname.split('/').pop(), key: init.headers['X-Goog-Api-Key'], hasKeyParam: u.searchParams.has('key') });
    const json = body => ({ ok: true, status: 200, json: async () => body });
    if (u.pathname.endsWith('/channels')) return json({ items: [
      { id: A, snippet: { title: 'Canal A' }, contentDetails: { relatedPlaylists: { uploads: 'UUa' } } },
      { id: B, snippet: { title: 'Canal B' }, contentDetails: { relatedPlaylists: {} } }] });
    if (u.pathname.endsWith('/playlistItems')) return json({ items: [{ contentDetails: { videoId: 'v1' } }, { contentDetails: { videoId: 'gone' } }] });
    return json({ items: [{ id: 'v1', snippet: { title: 'Título uno', publishedAt: '2026-01-01T00:00:00Z' }, contentDetails: { duration: 'PT3M' }, statistics: { viewCount: '4200' } }] });
  };
  try {
    const result = await fetchRecentUploads([A, B, 'UC' + 'c'.repeat(22), 'no-es-un-id'], 'FAKE-title-test-key-000000');
    assert.deepEqual(result.items, [{ channelId: A, channelTitle: 'Canal A', videoId: 'v1', title: 'Título uno', publishedAt: '2026-01-01T00:00:00Z', durationSeconds: 180, views: 4200, description: '' }]);
    assert.deepEqual(result.withoutUploads, [B]);
    assert.deepEqual(result.missing, ['UC' + 'c'.repeat(22)]);
    assert.deepEqual(calls.map(c => c.endpoint), ['channels', 'playlistItems', 'videos']);
    assert.equal(result.meta.quota.general, 3);
    assert.ok(calls.every(c => c.key === 'FAKE-title-test-key-000000' && !c.hasKeyParam), 'la clave nunca va en la URL');
  } finally { globalThis.fetch = original; }
});
