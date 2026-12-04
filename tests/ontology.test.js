import test from 'node:test';
import assert from 'node:assert/strict';
import { OBJECT_TYPES, PROVENANCE, linksOf, refsOf, buildGraph, typeOfRecord, provenanceOf, videoKey, channelKey, parseExternalKey, describeObject } from '../docs/js/ontology.js';

const CH = 'UC' + 'a'.repeat(22);

test('cada tipo de objeto declara almacenamiento, procedencia válida y persistencia', () => {
  const storages = new Set();
  for (const [name, def] of Object.entries(OBJECT_TYPES)) {
    assert.ok(def.storage && !storages.has(def.storage), `${name} storage único`);
    storages.add(def.storage);
    assert.ok(def.persistence, `${name} persistencia`);
    assert.ok(Array.isArray(def.properties));
    if (typeof def.provenance === 'string') assert.ok(PROVENANCE[def.provenance], `${name} procedencia conocida`);
  }
});

test('claves externas: sólo IDs válidos de YouTube', () => {
  assert.equal(videoKey('abcdefghijk'), 'yt:video:abcdefghijk');
  assert.equal(videoKey('../etc'), null);
  assert.equal(channelKey(CH), `yt:channel:${CH}`);
  assert.equal(channelKey('UCshort'), null);
  assert.deepEqual(parseExternalKey(`yt:channel:${CH}`), { kind: 'channel', id: CH });
  assert.equal(parseExternalKey('otra'), null);
});

test('enlaces de una decisión: investigación, objetivo, recomendación, tarea, video publicado y evidencia', () => {
  const d = { id: 'd1', type: 'decision', researchId: 'r1', goalId: 'g1', recommendationId: 'rec1', workItemId: 'w1', publishedVideoId: 'abcdefghijk',
    evidenceRefs: [{ kind: 'video', ref: 'bbbbbbbbbbb' }, { kind: 'fuente', ref: 'https://x' }, { kind: 'objeto', objectId: 'r1' }] };
  const links = linksOf(d);
  assert.deepEqual([...new Set(links.map(l => l.type))].sort(), ['basedOn', 'cites', 'executedBy', 'published', 'respondsTo', 'serves']);
  assert.equal(links.filter(l => l.type === 'cites').length, 2, 'cita el video y el objeto; la fuente URL queda como texto');
  assert.deepEqual(refsOf(d).sort(), ['abcdefghijk', 'bbbbbbbbbbb'].map(videoKey).concat(['g1', 'r1', 'rec1', 'w1']).sort());
});

test('registros sin tipo de ontología o con enlaces vacíos no generan enlaces', () => {
  assert.deepEqual(linksOf({ id: 'x', type: 'desconocido', researchId: 'r' }), []);
  assert.deepEqual(linksOf({ id: 'd', type: 'decision', researchId: '', evidenceRefs: [] }), []);
  assert.deepEqual(linksOf({ id: 'd', type: 'decision', researchId: 'd' }), [], 'sin autoenlaces');
  assert.equal(typeOfRecord({ type: 'news-source' }), null);
});

test('la procedencia del informe distingue CSV importado de OAuth autorizado', () => {
  assert.equal(provenanceOf({ type: 'analytics-import', source: 'studio-csv' }), 'imported');
  assert.equal(provenanceOf({ type: 'analytics-import', source: 'youtube-analytics-api' }), 'authorized');
  assert.equal(describeObject({ id: 'p', type: 'channel-profile', title: 'Mi canal' }).provenanceLabel, PROVENANCE.plan);
});

test('grafo: enlaces entrantes, salientes y vecindario para explicar una decisión', () => {
  const records = [
    { id: 'p1', type: 'channel-profile', title: 'Canal', channelId: CH },
    { id: 'g1', type: 'growth-goal', title: 'Meta', profileId: 'p1' },
    { id: 'r1', type: 'research', title: 'Tema', goalId: 'g1', examples: [{ videoId: 'abcdefghijk' }], channels: [{ channelId: CH }] },
    { id: 'd1', type: 'decision', title: 'Decisión', researchId: 'r1', goalId: 'g1' },
    { id: 'l1', type: 'title-lab', title: 'Ficha', decisionId: 'd1' }
  ];
  const g = buildGraph(records);
  assert.deepEqual(g.incoming('g1').map(l => l.source).sort(), ['d1', 'r1']);
  assert.deepEqual(g.incoming(`yt:channel:${CH}`).map(l => l.source).sort(), ['p1', 'r1']);
  assert.ok(g.neighbourhood('l1', 3).includes('p1'), 'de la ficha al perfil en 3 saltos');
  assert.ok(!g.neighbourhood('l1', 1).includes('p1'));
});

test('exclusive(): las ediciones concurrentes se serializan y no se pierden', async () => {
  const { exclusive } = await import('../docs/js/db.js');
  let stored = { evidence: [] };
  const read = async () => { await new Promise(r => setTimeout(r, 5)); return structuredClone(stored); };
  const write = async v => { await new Promise(r => setTimeout(r, 5)); stored = v; };
  const edit = text => exclusive(async () => { const r = await read(); r.evidence.push(text); await write(r); });
  await Promise.all([edit('a'), edit('b'), exclusive(async () => { throw new Error('falla'); }).catch(() => {}), edit('c')]);
  assert.deepEqual(stored.evidence, ['a', 'b', 'c']);
});
