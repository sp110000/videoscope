import test from 'node:test';
import assert from 'node:assert/strict';
import { countryWords, currentEventsPage, fetchBluesky, hashtagOf, parseBluesky, resetSources } from '../docs/js/news-sources.js';

// Synthetic responses only. Mastodon and Wikipedia parsing needs DOMParser: covered in tests/browser/geo-news.spec.js.
const post = (n, extra = {}) => ({ uri: `at://did:plc:abc${n}/app.bsky.feed.post/3kpost${n}`, author: { handle: `autor${n}.bsky.social`, displayName: `Autor ficticio ${n}` },
  record: { text: `Texto ficticio ${n} sobre Colombia`, createdAt: `2026-12-05T1${n}:00:00Z`, langs: ['es'] }, indexedAt: '2026-12-05T12:00:00Z', ...extra });

test('bluesky: enlace público a la publicación, autor, idioma, fecha y enlace compartido; URIs raras descartadas', () => {
  const items = parseBluesky({ posts: [post(1, { embed: { external: { uri: 'https://medio-ficticio.example/n', title: 'Nota ficticia' } } }), post(2), { uri: 'https://evil.example', record: {} }, post(3, { author: { handle: '<script>' } })] });
  assert.equal(items.length, 3);
  assert.equal(items[0].url, 'https://bsky.app/profile/autor1.bsky.social/post/3kpost1');
  assert.equal(items[0].domain, '@autor1.bsky.social');
  assert.equal(items[0].link, 'https://medio-ficticio.example/n');
  assert.equal(items[0].language, 'es');
  assert.equal(items[0].seenAt, '2026-12-05T11:00:00.000Z');
  assert.equal(items[2].url, 'https://bsky.app/profile/did%3Aplc%3Aabc3/post/3kpost3', 'sin handle válido se usa el DID');
  assert.deepEqual(parseBluesky({}), []);
});

test('bluesky: busca el nombre en español y en inglés, sin duplicados, más recientes primero, con caché', async () => {
  resetSources();
  const urls = [];
  const fetchImpl = async url => { urls.push(new URL(url)); return { ok: true, status: 200, json: async () => ({ posts: [post(1), post(2)] }) }; };
  let t = 0; const now = () => (t += 1000);
  const res = await fetchBluesky({ name: 'Alemania', en: 'Germany' }, { fetchImpl, now });
  assert.deepEqual(urls.map(u => u.searchParams.get('q')), ['Alemania', 'Germany']);
  assert.equal(urls[0].origin + urls[0].pathname, 'https://api.bsky.app/xrpc/app.bsky.feed.searchPosts');
  assert.equal(urls[0].searchParams.get('sort'), 'latest');
  assert.equal(res.items.length, 2);
  assert.equal(res.items[0].url, 'https://bsky.app/profile/autor2.bsky.social/post/3kpost2');
  assert.equal((await fetchBluesky({ name: 'Alemania', en: 'Germany' }, { fetchImpl, now })).cached, true);
  resetSources();
  await assert.rejects(fetchBluesky({ name: 'Perú', en: 'Peru' }, { fetchImpl: async () => ({ ok: false, status: 429 }), now }), /pide esperar/);
  await assert.rejects(fetchBluesky({ name: 'Perú', en: 'Peru' }, { fetchImpl: async () => { throw new TypeError('x'); }, now }), /No se pudo conectar con Bluesky/);
});

test('mastodon y wikipedia: etiqueta del país y página del día', () => {
  assert.equal(hashtagOf('Perú'), 'peru');
  assert.equal(hashtagOf('Estados Unidos'), 'estadosunidos');
  assert.equal(hashtagOf("Côte d'Ivoire"), 'cotedivoire');
  assert.equal(currentEventsPage(new Date('2026-12-05T03:00:00Z')), 'Portal:Current events/2026 December 5');
  const w = countryWords(['Colombia', 'Ukraine', 'Mexico', 'Pakistan']);
  for (const x of ['Colombia', 'Colombian', 'Colombians', 'Ukrainian', 'Mexican', 'Pakistani']) assert.ok(w.includes(x), x);
  assert.ok(!w.includes('Colombiana'));
});
