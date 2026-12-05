import { test, expect } from '@playwright/test';
import { openCountrySections } from '../helpers/geo.js';
import { deflateRawSync } from 'node:zlib';
import { auditView } from '../helpers/a11y.js';

// «Qué se cuenta allí» with a synthetic GDELT response: no request leaves the browser.
const article = n => ({ url: `https://medio-ficticio.example/nota-${n}`, title: `[PRUEBA] Titular ficticio ${n}`, domain: 'medio-ficticio.example', language: 'Spanish', sourcecountry: 'Colombia', seendate: '20261205T101500Z' });
const research = { id: 'r-news', type: 'research', title: '[PRUEBA] Café de origen', terms: [], examples: [], channels: [], evidence: [], opportunity: '', proposal: {}, status: 'abierta', createdAt: '2026-12-01T12:00:00.000Z' };

async function openColombia(page) {
  await page.goto('/#globe');
  await page.reload();
  await expect(page.locator('#geo-status')).toContainText('Listo');
  await page.fill('#geo-search', 'colombia');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Colombia');
  await openCountrySections(page);
}

test('noticias del país: consulta a GDELT al pulsar, señales en memoria y titular como evidencia', async ({ page }) => {
  const queries = [];
  await page.route('https://api.gdeltproject.org/**', route => { queries.push(new URL(route.request().url())); return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ articles: [article(1), article(2)] }) }); });
  await page.goto('/#overview');
  await page.evaluate(r => new Promise((resolve, reject) => { const req = indexedDB.open('videoscope-local'); req.onsuccess = () => { const tx = req.result.transaction('records', 'readwrite'); tx.objectStore('records').put(r); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }; }), research);
  await openColombia(page);

  const box = page.locator('#geo-news-pais');
  // Nothing is sent until the user asks (automatic loading is off by default).
  await expect(box.getByRole('button', { name: 'Consultar Prensa del país (GDELT) para Colombia' })).toBeVisible();
  expect(queries).toHaveLength(0);
  await page.fill('#geo-news-topic', 'café');
  await page.press('#geo-news-topic', 'Tab');
  await page.locator('#geo-news-load-pais').click();
  await expect(box.getByRole('link', { name: '[PRUEBA] Titular ficticio 1' })).toHaveAttribute('href', 'https://medio-ficticio.example/nota-1');
  await expect(box).toContainText('2 resultado(s)');
  await expect(box).toContainText('GDELT Project');
  expect(queries).toHaveLength(1);
  expect(queries[0].searchParams.get('query')).toBe('café sourcecountry:CO');
  expect(queries[0].searchParams.get('maxrecords')).toBe('250');

  // The headlines are country signals of type «prensa-pais» (memory only).
  await page.locator('#geo-drawer-toggle').click();
  await expect(page.locator('#geo-layers')).toContainText('Noticia de un medio del país');
  await page.keyboard.press('Escape');

  // Headline → evidence of a research, through the action layer.
  await expect(page.locator('#geo-news-target')).toHaveValue('r-news');
  await page.selectOption('#geo-news-stance', 'favor');
  await box.getByRole('button', { name: 'Usar como evidencia' }).first().click();
  await expect(box.getByRole('button', { name: 'Guardada como evidencia' })).toBeVisible();
  const saved = await page.evaluate(() => new Promise(resolve => { const req = indexedDB.open('videoscope-local'); req.onsuccess = () => { const g = req.result.transaction('records').objectStore('records').get('r-news'); g.onsuccess = () => resolve(g.result); }; }));
  expect(saved.evidence).toHaveLength(1);
  expect(saved.evidence[0]).toMatchObject({ stance: 'favor', ref: 'https://medio-ficticio.example/nota-1' });
  expect(saved.evidence[0].text).toContain('[PRUEBA] Titular ficticio 1');

  // «Sobre el país»: any medium of the world naming the country.
  await page.selectOption('#geo-news-scope', 'sobre');
  await page.locator('#geo-news-load-sobre').click();
  // GDELT asks for 5 s between queries: the second one waits its turn.
  await expect(page.locator('#geo-news-sobre').getByRole('link', { name: '[PRUEBA] Titular ficticio 2' })).toBeVisible({ timeout: 15000 });
  expect(queries[1].searchParams.get('query')).toBe('"Colombia" café');
  expect(await auditView(page)).toEqual([]);
});

test('noticias del país: si GDELT limita (429; la versión real llega sin CORS y se prueba en la unitaria), lo explica y no muestra datos', async ({ page }) => {
  let calls = 0;
  await page.route('https://api.gdeltproject.org/**', route => { calls += 1; return route.fulfill({ status: 429, contentType: 'text/plain', body: 'Please limit requests to one every 5 seconds' }); });
  await openColombia(page);
  await page.locator('#geo-news-load-pais').click();
  await expect(page.locator('#geo-news-status-pais')).toContainText(/GDELT (limitó|no entregó)/, { timeout: 20000 });
  expect(calls).toBe(2);
  await expect(page.locator('#geo-news-pais')).toContainText('usa entonces el respaldo sin límite');
  await expect(page.locator('#geo-news-pais ol')).toHaveCount(0);
  // The failure offers the 15-minute files instead, downloaded only on that click.
  await page.route('https://data.gdeltproject.org/**', route => {
    const url = route.request().url();
    if (url.endsWith('.txt')) return route.fulfill({ body: `9 a http://data.gdeltproject.org/gdeltv2/20261205054500.${url.includes('translation') ? 'translation.' : ''}gkg.csv.zip` });
    return route.fulfill({ contentType: 'application/zip', body: zip(gkg(7, '4#Cali, Valle del Cauca, Colombia#CO#CO29#3.4#-76.5#1')) });
  });
  await page.locator('#geo-news-fallback-pais').click();
  await expect(page.locator('#geo-news-batch')).toHaveAttribute('open', '');
  await expect(page.locator('#geo-news-batch').getByRole('link', { name: '[PRUEBA] Mención 7' })).toBeVisible();
  expect(await auditView(page)).toEqual([]);
});

// Synthetic 15-minute batch (GKG 2.1 rows in a ZIP), served for both streams.
function zip(text) {
  const data = Buffer.from(text, 'utf8'), comp = deflateRawSync(data), n = Buffer.from('lote.csv');
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(comp.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(n.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(cd.length + n.length, 12); end.writeUInt32LE(local.length + n.length + comp.length, 16);
  return Buffer.concat([local, n, comp, cd, n, end]);
}
const gkg = (id, locs) => { const f = Array(27).fill(''); Object.assign(f, { 1: '20261205054500', 3: 'medio-ficticio.example', 4: `https://medio-ficticio.example/lote-${id}`, 9: locs, 25: 'srclc:spa', 26: `<PAGE_TITLE>[PRUEBA] Mención ${id}</PAGE_TITLE>` }); return f.join('\t'); };

test('noticias del país: respaldo con el lote de 15 minutos (menciones), sin límite y como evidencia', async ({ page }) => {
  const body = zip([gkg(1, '4#Medellín, Antioquia, Colombia#CO#CO02#6.2#-75.5#1'), gkg(2, '1#Venezuela#VE#VE#8#-66#VE')].join('\n'));
  const requested = [];
  await page.route('https://data.gdeltproject.org/**', route => {
    const url = route.request().url(); requested.push(url);
    if (url.endsWith('lastupdate.txt')) return route.fulfill({ body: '9 a http://data.gdeltproject.org/gdeltv2/20261205054500.gkg.csv.zip' });
    if (url.endsWith('lastupdate-translation.txt')) return route.fulfill({ body: '9 a http://data.gdeltproject.org/gdeltv2/20261205054500.translation.gkg.csv.zip' });
    return route.fulfill({ contentType: 'application/zip', body });
  });
  await page.goto('/#overview');
  await page.evaluate(r => new Promise((resolve, reject) => { const req = indexedDB.open('videoscope-local'); req.onsuccess = () => { const tx = req.result.transaction('records', 'readwrite'); tx.objectStore('records').put(r); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }; }), research);
  await openColombia(page);
  const box = page.locator('#geo-news-batch');
  await box.getByRole('button', { name: 'Descargar y ver noticias que nombran el país' }).click();
  await expect(box.getByRole('link', { name: '[PRUEBA] Mención 1' })).toBeVisible();
  await expect(box).toContainText('lugar detectado: Medellín, Antioquia, Colombia');
  await expect(box.getByRole('link', { name: '[PRUEBA] Mención 2' })).toHaveCount(0);
  await expect(box).toContainText('1 noticia(s) que nombran Colombia');
  expect(requested.filter(u => u.endsWith('.zip'))).toHaveLength(2);
  await box.getByRole('button', { name: 'Usar como evidencia' }).click();
  await expect(box.getByRole('button', { name: 'Guardada como evidencia' })).toBeVisible();
  // One download serves every country: Venezuela is shown without downloading again.
  await page.fill('#geo-search', 'venezuela');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Venezuela');
  // Another country opens with its sections closed.
  await expect(page.locator('#geo-sec-press')).not.toHaveAttribute('open', '');
  await openCountrySections(page);
  await expect(page.locator('#geo-news-batch').getByRole('link', { name: '[PRUEBA] Mención 2' })).toBeVisible();
  expect(requested.filter(u => u.endsWith('.zip'))).toHaveLength(2);
  expect(await auditView(page)).toEqual([]);
});

// Bluesky, Mastodon and Wikipedia with synthetic responses; also the grouping by outlet and «Mostrar más».
test('noticias del país: Bluesky, Mastodon y Wikipedia, agrupadas por fuente y como señales', async ({ page }) => {
  const many = Array.from({ length: 60 }, (_, i) => ({ ...article(i + 1), domain: i < 50 ? 'medio-a.example' : 'medio-b.example' }));
  await page.route('https://api.gdeltproject.org/**', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ articles: many }) }));
  await page.route('https://api.bsky.app/**', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ posts: [{ uri: 'at://did:plc:abc/app.bsky.feed.post/3kx1', author: { handle: 'autor.bsky.social', displayName: 'Autor ficticio' },
    record: { text: '[PRUEBA] Publicación ficticia sobre Colombia', createdAt: '2026-12-05T10:00:00Z', langs: ['es'] }, embed: { external: { uri: 'https://medio-ficticio.example/enlace', title: 'Nota enlazada ficticia' } } }] }) }));
  await page.route('https://mastodon.social/**', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify([{ url: 'https://mastodon.social/@ficticio/1', visibility: 'public', created_at: '2026-12-05T09:00:00Z', language: 'es',
    content: '<p>[PRUEBA] Toot <strong>ficticio</strong> <a href="https://mastodon.social/tags/colombia">#colombia</a><script>alert(1)</script></p>', account: { acct: 'ficticio', display_name: 'Cuenta ficticia' } }]) }));
  const day = (id, body) => `<div role="region" aria-label="d" id="${id}" class="current-events-main vevent"><div class="current-events-content">${body}</div></div>`;
  const wiki = day('2026_December_4', '<ul><li><a href="/wiki/Armed_conflicts">Armed conflicts and attacks</a><ul><li>[PRUEBA] Hecho ficticio en Colombia. <a rel="nofollow" class="external text" href="https://fuente-ficticia.example/a">(Fuente)</a></li><li>Otro hecho en Perú.</li></ul></li></ul>')
    + day('2026_December_3', '<ul><li>[PRUEBA] The Colombian government announces a fictitious measure.</li><li>[PRUEBA] Colombiana no es un gentilicio en inglés.</li></ul>');
  const wikiCalls = [];
  await page.route('https://en.wikipedia.org/**', route => { const u = new URL(route.request().url()); wikiCalls.push(u.searchParams.get('page'));
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ parse: { text: wiki } }) }); });
  await openColombia(page);

  await page.locator('#geo-news-load-pais').click();
  const gdelt = page.locator('#geo-news-pais');
  await expect(gdelt).toContainText('60 elemento(s) de 2 fuentes distintas');
  await expect(gdelt.locator('ol li')).toHaveCount(50);
  await gdelt.getByRole('button', { name: 'Mostrar 10 más (quedan 10)' }).click();
  await expect(gdelt.locator('ol li')).toHaveCount(60);
  await page.selectOption('#geo-news-outlet-pais', 'medio-b.example');
  await expect(gdelt.locator('ol li')).toHaveCount(10);

  await page.locator('#geo-news-load-bluesky').click();
  const bsky = page.locator('#geo-news-bluesky');
  await expect(bsky.getByRole('link', { name: '[PRUEBA] Publicación ficticia sobre Colombia' })).toHaveAttribute('href', 'https://bsky.app/profile/autor.bsky.social/post/3kx1');
  await expect(bsky.getByRole('link', { name: 'Nota enlazada ficticia' })).toHaveAttribute('href', 'https://medio-ficticio.example/enlace');

  await page.locator('#geo-news-load-mastodon').click();
  const masto = page.locator('#geo-news-mastodon');
  await expect(masto.getByRole('link', { name: /\[PRUEBA\] Toot ficticio #colombia/ })).toHaveAttribute('href', 'https://mastodon.social/@ficticio/1');
  await expect(masto.locator('script')).toHaveCount(0);

  await page.locator('#geo-news-load-wikipedia').click();
  const wk = page.locator('#geo-news-wikipedia');
  await expect(wk.getByRole('link', { name: '[PRUEBA] Hecho ficticio en Colombia.' })).toHaveAttribute('href', 'https://fuente-ficticia.example/a');
  await expect(wk).toContainText('Armed conflicts and attacks');
  await expect(wk).not.toContainText('Otro hecho en Perú');
  await expect(wk).toContainText('The Colombian government announces a fictitious measure');
  await expect(wk).not.toContainText('Colombiana no es');
  await expect(wk).toContainText('2 resultado(s)');
  expect(wikiCalls).toEqual(['Portal:Current events']);
  // A country absent from the week says how many events were read.
  await page.fill('#geo-search', 'chile');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Chile');
  await openCountrySections(page);
  await page.locator('#geo-news-load-wikipedia').click();
  await expect(page.locator('#geo-news-wikipedia')).toContainText('Ninguno de los 4 acontecimientos de los últimos 2 días nombra Chile');
  await page.fill('#geo-search', 'colombia');
  await page.press('#geo-search', 'Enter');
  await expect(page.locator('#geo-panel h3').first()).toHaveText('Colombia');
  await openCountrySections(page);

  // All of them are signals of the country in the globe's layers.
  await page.locator('#geo-drawer-toggle').click();
  await expect(page.locator('#geo-layers')).toContainText('Publicación que nombra el país');
  await expect(page.locator('#geo-layers')).toContainText('Acontecimiento de Wikipedia que nombra el país');
  await page.keyboard.press('Escape');
  expect(await auditView(page)).toEqual([]);
});
