import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { decodeEntities, loadLatestBatch, mentionsOf, parseGkg, parseLastUpdate, previousBatchUrl, resetBatch, unzipSingle } from '../docs/js/news-batch.js';
import { collectRelations, relationProblems } from '../docs/js/geo-model.js';

// Synthetic GKG rows and ZIP files only: no request reaches GDELT.
function zip(name, text) {
  const data = Buffer.from(text, 'utf8'), comp = deflateRawSync(data), n = Buffer.from(name);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(comp.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(n.length, 28); cd.writeUInt32LE(0, 42);
  const cdOffset = local.length + n.length + comp.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(cd.length + n.length, 12); end.writeUInt32LE(cdOffset, 16);
  const all = Buffer.concat([local, n, comp, cd, n, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.byteLength);
}
const row = ({ id = 1, url = `https://medio-ficticio.example/n-${id}`, title = `Titular ficticio ${id} &amp; m&#xE1;s`, locs = '1#Colombia#CO#CO#4#-72#CO', lang = 'srclc:spa;eng:GT-SPA 1.0', domain = 'medio-ficticio.example' } = {}) => {
  const f = Array(27).fill('');
  Object.assign(f, { 0: `20261205054500-${id}`, 1: '20261205054500', 2: '1', 3: domain, 4: url, 9: locs, 25: lang, 26: title === null ? '' : `<PAGE_AUTHORS>x</PAGE_AUTHORS><PAGE_TITLE>${title}</PAGE_TITLE>` });
  return f.join('\t');
};

test('lote: lista de archivos, lote anterior y entidades HTML', () => {
  const list = '25611 aaa http://data.gdeltproject.org/gdeltv2/20261205054500.translation.export.CSV.zip\n4853535 bbb http://data.gdeltproject.org/gdeltv2/20261205054500.translation.gkg.csv.zip\n';
  assert.deepEqual(parseLastUpdate(list), { url: 'https://data.gdeltproject.org/gdeltv2/20261205054500.translation.gkg.csv.zip', size: 4853535, at: '20261205054500' });
  assert.equal(parseLastUpdate('1 x http://evil.example/../x.gkg.csv.zip'), null);
  assert.equal(parseLastUpdate('nada'), null);
  assert.equal(previousBatchUrl('https://data.gdeltproject.org/gdeltv2/20261205000000.gkg.csv.zip'), 'https://data.gdeltproject.org/gdeltv2/20261204234500.gkg.csv.zip');
  assert.equal(decodeEntities('a &amp; b &quot;c&quot; &#x4E38; &#39;d&#39; &raro;'), 'a & b "c" 丸 \'d\' &raro;');
});

test('lote: ZIP real descomprimido y filas GKG con titular, idioma y lugares', async () => {
  const text = [row({ id: 1 }), row({ id: 2, title: null }), row({ id: 3, url: 'javascript:alert(1)' }), row({ id: 4, locs: '' }),
    row({ id: 5, locs: '4#Bogotá, Bogotá, Colombia#CO#CO34#4.6#-74#1;1#Venezuela#VE#VE#8#-66#VE;4#Cali, Colombia#CO#CO29#3#-76#2', lang: '' })].join('\n');
  const parsed = parseGkg(await unzipSingle(zip('20261205054500.gkg.csv', text)), { stream: 'english' });
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].title, 'Titular ficticio 1 & más');
  assert.equal(parsed[0].language, 'spa');
  assert.equal(parsed[0].seenAt, '2026-12-05T05:45:00Z');
  assert.equal(parsed[1].language, 'eng');
  assert.deepEqual(parsed[1].places.map(p => p.fips), ['CO', 'VE'], 'un lugar por país, el primero que se nombra');
  assert.deepEqual(mentionsOf({ articles: parsed }, 'CO').map(a => a.placeNames), [['Colombia'], ['Bogotá, Bogotá, Colombia']]);
  assert.equal(mentionsOf({ articles: parsed }, 'VE').length, 1);
  assert.equal(mentionsOf({ articles: parsed }, 'MX').length, 0);
  await assert.rejects(unzipSingle(new ArrayBuffer(40)), /no es un ZIP válido/);
});

test('lote: descarga ambos flujos, usa el lote anterior si el último aún no existe y guarda 15 minutos', async () => {
  resetBatch();
  const files = {
    'https://data.gdeltproject.org/gdeltv2/lastupdate.txt': '1 a http://data.gdeltproject.org/gdeltv2/20261205054500.gkg.csv.zip',
    'https://data.gdeltproject.org/gdeltv2/lastupdate-translation.txt': '1 a http://data.gdeltproject.org/gdeltv2/20261205054500.translation.gkg.csv.zip',
    'https://data.gdeltproject.org/gdeltv2/20261205054500.gkg.csv.zip': zip('a.csv', row({ id: 1 })),
    'https://data.gdeltproject.org/gdeltv2/20261205053000.translation.gkg.csv.zip': zip('b.csv', [row({ id: 1 }), row({ id: 2 })].join('\n'))
  };
  const calls = [];
  const fetchImpl = async url => { calls.push(url); const body = files[url];
    if (body === undefined) return { ok: false, status: 404, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, status: 200, text: async () => body, arrayBuffer: async () => body }; };
  let t = Date.parse('2026-12-05T06:00:00Z'); const now = () => t;
  const batch = await loadLatestBatch({ fetchImpl, now });
  assert.equal(batch.articles.length, 2, 'sin duplicados entre flujos');
  assert.deepEqual(batch.streams.map(s => [s.stream, s.at, s.count]), [['english', '2026-12-05T05:45:00Z', 1], ['translation', '2026-12-05T05:30:00Z', 2]]);
  assert.ok(calls.includes('https://data.gdeltproject.org/gdeltv2/20261205053000.translation.gkg.csv.zip'));
  const n = calls.length;
  assert.equal((await loadLatestBatch({ fetchImpl, now })).cached, true);
  t += 16 * 60 * 1000;
  await loadLatestBatch({ fetchImpl, now });
  assert.ok(calls.length > n, 'pasados 15 minutos se descarga de nuevo');
  resetBatch();
  await assert.rejects(loadLatestBatch({ fetchImpl: async () => { throw new TypeError('x'); }, now }), /No se pudo descargar/);
});

test('lote: cada noticia es una señal «prensa-menciona» de certeza baja, distinta del país del medio', () => {
  const news = [{ regionCode: 'CO', topic: '', kind: 'mencion', fetchedAt: '2026-12-05T06:00:00Z',
    items: [{ url: 'https://medio-ficticio.example/n-1', title: 'Titular ficticio', domain: 'medio-ficticio.example', language: 'spa', seenAt: '2026-12-05T05:45:00Z', placeNames: ['Bogotá, Bogotá, Colombia'] }] }];
  const { relations, rejected } = collectRelations({ records: [], observations: { news }, gazetteer: null, countries: [] });
  assert.equal(rejected.length, 0);
  assert.equal(relations[0].relation, 'prensa-menciona');
  assert.equal(relations[0].certainty, 'baja');
  assert.match(relations[0].evidence, /Bogotá, Bogotá, Colombia/);
  assert.deepEqual(relationProblems(relations[0]), []);
});
