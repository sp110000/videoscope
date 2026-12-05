import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildNewsQuery, cleanTopic, fetchCountryNews, fipsFor, newsUrl, parseArticles, resetNewsClient } from '../docs/js/news.js';
import { collectRelations, relationProblems } from '../docs/js/geo-model.js';

// Synthetic responses only: no request reaches GDELT.
const ARTICLE = (n, extra = {}) => ({ url: `https://medio-ficticio.example/nota-${n}`, title: `Titular ficticio ${n} , con espacio`, domain: 'medio-ficticio.example', language: 'Spanish', sourcecountry: 'Colombia', seendate: '20261205T101500Z', ...extra });
const okResponse = body => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });
const clock = () => { let t = Date.parse('2026-12-05T12:00:00Z'); return () => (t += 10000); };

test('noticias: cada país del globo con código ISO tiene código GDELT, salvo los que GDELT no reconoce', async () => {
  const { countries } = JSON.parse(await readFile(new URL('../docs/data/countries-110m.json', import.meta.url), 'utf8'));
  const missing = countries.filter(c => c.code && !fipsFor(c.code)).map(c => c.code);
  assert.deepEqual(missing, []);
  // FIPS differs from ISO: spot checks against GDELT's lookup.
  assert.equal(fipsFor('DE'), 'GM'); assert.equal(fipsFor('ES'), 'SP'); assert.equal(fipsFor('GB'), 'UK'); assert.equal(fipsFor('CL'), 'CI'); assert.equal(fipsFor('CO'), 'CO');
  assert.equal(fipsFor('ZZ'), '');
});

test('noticias: la consulta usa el país del medio y un tema sin operadores', () => {
  assert.equal(buildNewsQuery('DE'), 'sourcecountry:GM');
  assert.equal(buildNewsQuery('PS'), '(sourcecountry:GZ OR sourcecountry:WE)');
  assert.equal(buildNewsQuery('CO', 'café'), 'café sourcecountry:CO');
  assert.equal(buildNewsQuery('CO', 'precio del café'), '"precio del café" sourcecountry:CO');
  assert.equal(cleanTopic('domain:x.com) OR (sourcecountry:US'), 'domain x com OR sourcecountry US');
  assert.equal(buildNewsQuery('ZZ', 'x'), '');
  const u = new URL(newsUrl('CO', { timespan: '3d', max: 500 }));
  assert.equal(u.origin + u.pathname, 'https://api.gdeltproject.org/api/v2/doc/doc');
  assert.equal(u.searchParams.get('timespan'), '3d');
  assert.equal(u.searchParams.get('maxrecords'), '250');
  assert.equal(new URL(newsUrl('CO')).searchParams.get('maxrecords'), '250', 'por defecto se piden 250');
  assert.equal(buildNewsQuery('CO', '', { scope: 'sobre', name: 'Colombia' }), '"Colombia"');
  assert.equal(buildNewsQuery('US', 'precio del café', { scope: 'sobre', name: 'United States' }), '"United States" "precio del café"');
  assert.equal(buildNewsQuery('CO', '', { scope: 'sobre', name: '' }), '');
  assert.equal(u.searchParams.get('sort'), 'datedesc');
  assert.equal(new URL(newsUrl('CO', { timespan: '1y' })).searchParams.get('timespan'), '24h');
});

test('noticias: sólo enlaces http(s) con titular, sin duplicados, fecha en ISO', () => {
  const items = parseArticles({ articles: [ARTICLE(1), ARTICLE(1), ARTICLE(2, { url: 'javascript:alert(1)' }), ARTICLE(3, { title: '' }), ARTICLE(4, { seendate: 'raro' })] });
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'Titular ficticio 1, con espacio');
  assert.equal(items[0].seenAt, '2026-12-05T10:15:00Z');
  assert.equal(items[1].seenAt, '');
  assert.deepEqual(parseArticles({}), []);
});

test('noticias: caché de 15 minutos, un reintento si GDELT limita y errores claros', async () => {
  resetNewsClient();
  const calls = [];
  const limited = { ok: true, status: 200, text: async () => 'Please limit requests to one every 5 seconds' };
  let answers = [limited, okResponse({ articles: [ARTICLE(1)] })];
  const fetchImpl = async url => { calls.push(url); return answers.shift(); };
  const now = clock();
  const first = await fetchCountryNews('CO', { fetchImpl, now });
  assert.equal(calls.length, 2, 'un reintento tras el límite');
  assert.equal(first.items.length, 1);
  assert.equal(first.cached, false);
  const again = await fetchCountryNews('CO', { fetchImpl, now });
  assert.equal(again.cached, true);
  assert.equal(calls.length, 2, 'la caché evita otra consulta');

  answers = [limited, limited];
  await assert.rejects(fetchCountryNews('MX', { fetchImpl, now }), /una cada 5 segundos/);
  const failing = async url => { calls.push(url); throw new TypeError('Failed to fetch'); };
  const before = calls.length;
  await assert.rejects(fetchCountryNews('BR', { fetchImpl: failing, now }), /limitado tu conexión/);
  assert.equal(calls.length - before, 2, 'un reintento también si el navegador ve un fallo de red (429 sin CORS)');
  answers = [{ ok: false, status: 500, text: async () => 'error' }];
  await assert.rejects(fetchCountryNews('PE', { fetchImpl, now }), /error 500/);
  answers = [{ ok: true, status: 200, text: async () => '<html>' }];
  await assert.rejects(fetchCountryNews('EC', { fetchImpl, now }), /no es JSON/);
  answers = [{ ok: true, status: 200, text: async () => '{}' }];
  assert.deepEqual((await fetchCountryNews('AR', { fetchImpl, now })).items, []);
  await assert.rejects(fetchCountryNews('XX', { fetchImpl, now }), /no tiene un código/);
});

test('noticias: cada titular es una señal «prensa-pais» válida con fuente, fecha y certeza', () => {
  const news = [{ regionCode: 'CO', topic: '|24h', fetchedAt: '2026-12-05T12:00:00Z', items: parseArticles({ articles: [ARTICLE(1), ARTICLE(2, { seendate: '' })] }) }];
  const { relations, rejected } = collectRelations({ records: [], observations: { news }, gazetteer: null, countries: [] });
  assert.equal(rejected.length, 0);
  assert.equal(relations.length, 2);
  for (const r of relations) {
    assert.equal(r.relation, 'prensa-pais');
    assert.equal(r.place, 'geo:country:CO');
    assert.equal(r.certainty, 'atribuida');
    assert.equal(r.persisted, false);
    assert.deepEqual(relationProblems(r), []);
  }
  assert.equal(relations[1].at, '2026-12-05T12:00:00Z', 'sin fecha del artículo se usa la de la consulta');
});
