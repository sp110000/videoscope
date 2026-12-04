import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { channelReference, searchYouTube } from '../docs/js/youtube.js';
import { generateLocalText, localAiProvider } from '../docs/js/local-ai.js';
import { ADVANCED_YOUTUBE_ANALYTICS_ENABLED, YOUTUBE_ANALYTICS_OWN_CHANNELS_ENABLED, ownChannelAnalyticsStatus } from '../docs/js/advanced.js';
import { loadFeedFile, loadFeedFromUrl, parseFeed } from '../docs/js/rss.js';
import { AUTHORIZED_FEEDS, authorizedFeed } from '../docs/js/feed-sources.js';
import { createOpml, parseOpml } from '../docs/js/opml.js';
import { BACKUP_FORMAT, BACKUP_VERSION, createBackup, decryptBackup, encryptBackup, MAX_BACKUP_FILE_BYTES, parseBackupFile, passphraseProblem, PBKDF2_ITERATIONS, readBackupFile, validateBackup } from '../docs/js/backup.js';
import { csvCell, deduplicateNews } from '../docs/js/workspace.js';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('resuelve referencias exactas de canal', () => {
  assert.deepEqual(channelReference('@TeleTreinta'), { forHandle: '@TeleTreinta' });
  assert.deepEqual(channelReference('UCylJe5QnD00InD88Alpy31A'), { id: 'UCylJe5QnD00InD88Alpy31A' });
  assert.deepEqual(channelReference('https://www.youtube.com/@TeleTreinta/videos'), { forHandle: '@TeleTreinta' });
  assert.deepEqual(channelReference('youtube.com/channel/UCylJe5QnD00InD88Alpy31A'), { id: 'UCylJe5QnD00InD88Alpy31A' });
  assert.deepEqual(channelReference('https://www.youtube.com/user/TeleTreinta'), { forUsername: 'TeleTreinta' });
});

test('rechaza URL que no pertenece a YouTube', () => {
  assert.throws(() => channelReference('https://example.com/@tele'), /youtube\.com/);
});

test('canal exacto evita búsqueda aproximada', async () => {
  const originalFetch = globalThis.fetch;
  let called;
  globalThis.fetch = async (url, options) => {
    called = new URL(url);
    assert.equal(options.headers['X-Goog-Api-Key'], 'test-secret');
    return { ok: true, json: async () => ({ items: [{ id: 'channel-id' }] }) };
  };
  try {
    const result = await searchYouTube({ mode: 'channel', query: '@TeleTreinta', key: 'test-secret', signal: new AbortController().signal });
    assert.equal(called.pathname, '/youtube/v3/channels');
    assert.equal(called.searchParams.get('forHandle'), '@TeleTreinta');
    assert.equal(called.searchParams.has('key'), false);
    assert.deepEqual(result.items, [{ id: 'channel-id' }]);
  } finally { globalThis.fetch = originalFetch; }
});

// Persistence of the key is opt-in and lives only in key-store.js (see tests/key-store.test.js); app.js never stores it.
test('app.js no escribe la clave API en almacenamiento persistente', async () => {
  const source = await (await import('node:fs/promises')).readFile(new URL('../docs/js/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /localStorage\.(?:setItem|getItem)\([^)]*(?:key|api)/i);
  assert.doesNotMatch(source, /indexedDB.*(?:key|api)/is);
});

test('traduce errores de cuota de forma entendible', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 403, json: async () => ({ error: { errors: [{ reason: 'quotaExceeded' }] } }) });
  try {
    await assert.rejects(searchYouTube({ mode: 'video', query: 'historia', key: 'test', signal: new AbortController().signal }), /cuota diaria/);
  } finally { globalThis.fetch = originalFetch; }
});

test('pasa el token de paginación a YouTube y conserva solo el token siguiente', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async url => {
    const parsed = new URL(url);
    calls.push(parsed);
    if (parsed.pathname.endsWith('/search')) {
      return { ok: true, json: async () => ({ items: [{ id: { videoId: 'v1' } }], nextPageToken: 'page-2' }) };
    }
    return { ok: true, json: async () => ({ items: [{ id: 'v1', snippet: { title: 'Video' } }] }) };
  };
  try {
    const result = await searchYouTube({ mode: 'video', query: 'historia', key: 'test', pageToken: 'page-1', signal: new AbortController().signal });
    assert.equal(calls[0].searchParams.get('pageToken'), 'page-1');
    assert.equal(result.nextPageToken, 'page-2');
    assert.equal(result.items[0].id, 'v1');
  } finally { globalThis.fetch = originalFetch; }
});

test('el adaptador de IA solo admite loopback y el texto enviado es explícito', async () => {
  assert.equal(localAiProvider('ollama').defaultUrl, 'http://localhost:11434/api/generate');
  await assert.rejects(generateLocalText({ provider: 'ollama', endpoint: 'https://remote.example/api', model: 'model', prompt: 'idea' }), /solo permite un modelo en este dispositivo/);
  await assert.rejects(generateLocalText({ provider: 'ollama', endpoint: 'http://localhost:11434/api/generate?token=secret', model: 'model', prompt: 'idea' }), /solo permite un modelo en este dispositivo/);
  await assert.rejects(generateLocalText({ provider: 'ollama', endpoint: 'http://localhost:11434/admin', model: 'model', prompt: 'idea' }), /solo permite un modelo en este dispositivo/);
  await assert.rejects(generateLocalText({ provider: 'ollama', endpoint: 'http://localhost:9999/api/generate', model: 'model', prompt: 'idea' }), /solo permite un modelo en este dispositivo/);
  const originalFetch = globalThis.fetch;
  let sent;
  globalThis.fetch = async (_url, options) => {
    sent = JSON.parse(options.body);
    return { ok: true, json: async () => ({ response: 'Una idea original.' }) };
  };
  try {
    const output = await generateLocalText({ provider: 'ollama', endpoint: 'http://localhost:11434/api/generate', model: 'local-model', prompt: 'Propón una estructura narrativa.' });
    assert.equal(output, 'Una idea original.');
    assert.equal(sent.prompt, 'Propón una estructura narrativa.');
    assert.equal(Object.hasOwn(sent, 'key'), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('el nivel avanzado de YouTube está desactivado por defecto', () => {
  assert.equal(ADVANCED_YOUTUBE_ANALYTICS_ENABLED, false);
  assert.equal(YOUTUBE_ANALYTICS_OWN_CHANNELS_ENABLED, true);
  assert.match(ownChannelAnalyticsStatus().reason, /verificación de la app/);
});

test('respaldo JSON conserva datos propios y documentos sin incluir campos ajenos', async () => {
  const date = '2026-12-03T12:00:00.000Z';
  const records = [
    { id: 'p1', type: 'project', title: 'Archivo', body: 'Historia', createdAt: date, updatedAt: date },
    { id: 'w1', type: 'work-item', kind: 'script', title: 'Episodio', body: 'Guion', status: 'Guion', projectId: 'p1', projectName: 'Archivo', createdAt: date, updatedAt: date, viewCount: 999 },
    { id: 'd1', type: 'document', title: 'Fuente', fileName: 'fuente.txt', mimeType: 'text/plain', blob: new Blob(['documento local']), projectId: 'p1', projectName: 'Archivo', createdAt: date, updatedAt: date }
  ];
  const json = await createBackup(records, date);
  assert.doesNotMatch(json, /viewCount|999/);
  const restored = validateBackup(JSON.parse(json));
  assert.equal(restored.length, 3);
  assert.equal(await restored[2].blob.text(), 'documento local');
  const file = new Blob([json], { type: 'application/json' });
  assert.equal((await parseBackupFile(file)).length, 3);
});

test('respaldo cifrado Web Crypto roundtrip y frase incorrecta no reemplaza registros', async () => {
  const json = await createBackup([{ id: 'project-1', type: 'project', title: 'Proyecto privado' }], '2026-12-03T00:00:00Z');
  const encrypted = await encryptBackup(json, 'correct horse battery staple');
  const records = await decryptBackup(JSON.parse(encrypted), 'correct horse battery staple');
  assert.equal(records[0].title, 'Proyecto privado');
  await assert.rejects(decryptBackup(JSON.parse(encrypted), 'incorrect horse battery staple'), /descifrar/);
});

test('respaldo cifrado: lectura desde archivo, frase pedida, archivo alterado y contenido validado igual que sin cifrar', async () => {
  const pass = 'FAKE frase de prueba larga';
  const json = await createBackup([{ id: 'project-1', type: 'project', title: 'Proyecto privado' }], '2026-12-03T00:00:00Z');
  const encrypted = await encryptBackup(json, pass);
  const envelope = JSON.parse(encrypted);
  assert.equal(envelope.iterations, PBKDF2_ITERATIONS);
  assert.equal(PBKDF2_ITERATIONS, 600_000);
  assert.doesNotMatch(encrypted, /Proyecto privado/);
  const file = new Blob([encrypted], { type: 'application/json' });
  await assert.rejects(readBackupFile(file), error => error.code === 'passphrase-required' && /cifrado/.test(error.message));
  await assert.rejects(parseBackupFile(file), /cifrado/);
  await assert.rejects(readBackupFile(file, 'FAKE otra frase distinta'), /frase no es correcta/);
  const { records, encrypted: wasEncrypted } = await readBackupFile(file, pass);
  assert.equal(wasEncrypted, true);
  assert.equal(records[0].title, 'Proyecto privado');
  assert.equal((await readBackupFile(new Blob([json]), pass)).encrypted, false, 'un respaldo sin cifrar se lee aunque se escriba una frase');

  // One changed byte of ciphertext fails the GCM tag, exactly like a wrong passphrase.
  const bytes = Buffer.from(envelope.ciphertext, 'base64');
  bytes[0] ^= 1;
  await assert.rejects(decryptBackup({ ...envelope, ciphertext: bytes.toString('base64') }, pass), /se modificó o está incompleto/);
  // Other parameters than the ones this version writes are refused before any decryption.
  await assert.rejects(decryptBackup({ ...envelope, iterations: 310_000 }, pass), /formato admitido/);
  await assert.rejects(decryptBackup({ ...envelope, extra: 1 }, pass), /formato admitido/);
  // Decrypted content goes through the same validation as an unencrypted backup, with its own message.
  const invalid = await encryptBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 2, exportedAt: '2026-12-03T00:00:00Z', records: [] }), pass);
  await assert.rejects(decryptBackup(JSON.parse(invalid), pass), /versión/);
  await assert.rejects(decryptBackup(JSON.parse(await encryptBackup('no es JSON', pass)), pass), /no contiene JSON válido/);
  await assert.rejects(encryptBackup(json, 'corta'), /12 caracteres/);
});

test('respaldo cifrado: puede superar 32 MB por la codificación; uno sin cifrar no', async () => {
  const pass = 'FAKE frase de prueba larga';
  const encrypted = await encryptBackup(await createBackup([{ id: 'p', type: 'project', title: 'P' }], '2026-12-03T00:00:00Z'), pass);
  // A File-like object that reports the size of a large file without allocating it.
  const sized = (text, size) => ({ size, text: async () => text, slice: (a, b) => new Blob([text.slice(a, b)]) });
  assert.equal((await readBackupFile(sized(encrypted, MAX_BACKUP_FILE_BYTES + 4096), pass)).records.length, 1);
  await assert.rejects(readBackupFile(sized(JSON.stringify({ format: BACKUP_FORMAT }), MAX_BACKUP_FILE_BYTES + 4096)), /32 MB/);
  await assert.rejects(readBackupFile(sized(encrypted, MAX_BACKUP_FILE_BYTES * 2)), /32 MB/);
});

test('frase de un respaldo cifrado: longitud mínima y repetición exacta', () => {
  assert.match(passphraseProblem('corta', 'corta'), /al menos 12/);
  assert.match(passphraseProblem('FAKE frase larga 1', 'FAKE frase larga 2'), /no coinciden/);
  assert.equal(passphraseProblem('FAKE frase larga 1', 'FAKE frase larga 1'), null);
});

test('respaldo rechaza tipo, campos, referencias y versiones no permitidos', () => {
  const exportedAt = '2026-12-03T12:00:00.000Z';
  const bundle = { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt, records: [{ id: 'p1', type: 'project', title: 'Proyecto' }] };
  assert.throws(() => validateBackup({ ...bundle, version: 2 }), /versión/);
  assert.throws(() => validateBackup({ ...bundle, records: [{ id: 'api', type: 'youtube', title: 'dato' }] }), /tipo de registro/);
  assert.throws(() => validateBackup({ ...bundle, records: [{ ...bundle.records[0], statistics: { views: 3 } }] }), /campos no admitidos/);
  assert.throws(() => validateBackup({ ...bundle, records: [{ id: 'item', type: 'source', title: 'Fuente', projectId: 'missing' }] }), /referencia un proyecto/);
  assert.throws(() => validateBackup({ ...bundle, records: [{ id: 'source', type: 'source', title: 'Referencia', url: 'http://example.org/article' }] }), /HTTPS/);
  assert.equal(validateBackup({ ...bundle, records: [{ id: 'source', type: 'source', title: 'Referencia', url: 'https://example.org/article?edition=co' }] }).length, 1);
  assert.throws(() => validateBackup({ ...bundle, records: [{ id: 'source', type: 'source', subtype: 'news', title: 'Feed', url: 'https://example.org/feed?api=secret' }] }), /fuentes RSS/i);
  assert.equal(validateBackup({ ...bundle, records: [{ id: 'card', type: 'editorial-item', title: 'Artículo', canonicalUrl: 'https://example.org/story?id=42#section', readState: 'unread' }] }).length, 1);
});

test('valida el tamaño del archivo JSON antes de reemplazar registros', async () => {
  const oversized = new Blob([' '.repeat(32 * 1024 * 1024 + 1)], { type: 'application/json' });
  Object.defineProperty(oversized, 'name', { value: 'oversized.json' });
  await assert.rejects(parseBackupFile(oversized), /32 MB/);
});

test('deduplica titulares por acentos y neutraliza fórmulas CSV', () => {
  const news = deduplicateNews([{ title: 'Última hora: café' }, { title: 'ULTIMA HORA cafe' }, { title: 'Otra noticia' }]);
  assert.equal(news.length, 2);
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell('titular normal'), '"titular normal"');
});

test('rechaza URL RSS inválida antes de realizar una solicitud', async () => {
  await assert.rejects(loadFeedFromUrl('javascript:alert(1)'), /HTTPS/);
});

test('la lectura RSS explica bloqueos CORS sin usar proxy', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  try {
    await assert.rejects(loadFeedFromUrl(AUTHORIZED_FEEDS[0].url), /CORS.*localmente/);
  } finally { globalThis.fetch = originalFetch; }
});

test('el registro remoto admite solo la URL piloto completa HTTPS', () => {
  assert.equal(authorizedFeed(AUTHORIZED_FEEDS[0].url).id, 'elpais-colombia');
  assert.equal(authorizedFeed('http://feeds.elpais.com/feed'), null);
  assert.equal(authorizedFeed('https://feeds.elpais.com.evil.test/feed'), null);
  assert.equal(authorizedFeed(`${AUTHORIZED_FEEDS[0].url}?key=secret`), null);
});

test('bloquea redirecciones RSS incluso dentro del origen autorizado', async () => {
  const originalFetch = globalThis.fetch;
  const feedUrl = AUTHORIZED_FEEDS[0].url;
  globalThis.fetch = async (_url, options) => {
    assert.equal(options.redirect, 'error');
    return { ok: true, status: 200, redirected: true, url: feedUrl, headers: new Headers({ 'content-type': 'application/rss+xml' }), body: new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('<rss/>')); controller.close(); } }) };
  };
  try { await assert.rejects(loadFeedFromUrl(feedUrl), /mediante redirección/); }
  finally { globalThis.fetch = originalFetch; }
});

test('el XML local RSS se parsea sin ejecutar contenido y aplica límites/DTD', async () => {
  assert.throws(() => parseFeed('<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss/>'), /DTD|entidades/);
  assert.throws(() => parseFeed('x'.repeat(2 * 1024 * 1024 + 1)), /límite/);
  await assert.rejects(loadFeedFile(new Blob(['<rss/>'])), /navegador compatible/);
});

test('OPML valida importación, desactiva fuentes no revisadas y exporta XML escapado', () => {
  assert.throws(() => parseOpml('<!DOCTYPE opml [<!ENTITY x "y">]><opml><body/></opml>'), /declaraciones/);
  assert.throws(() => parseOpml('x'.repeat(1024 * 1024 + 1)), /límite/);
  const opml = createOpml([{ title: 'Radio & TV', url: 'https://radio.example/rss.xml', category: 'Actualidad' }], '2026-12-03T00:00:00Z');
  assert.match(opml, /Radio &amp; TV/);
  assert.match(opml, /version="2.0"/);
});

test('la hoja de estilos mantiene el diseño completo y las secciones de producto', async () => {
  const css = await readFile(path.join(root, 'docs/styles.css'), 'utf8');
  const html = await readFile(path.join(root, 'docs/index.html'), 'utf8');
  assert.ok(css.length > 10_000, 'stylesheet must not regress to a minimal placeholder');
  for (const id of ['feeds', 'studio', 'local-ai', 'analysis-filters', 'pagination', 'home-project-count', 'source-directory', 'editorial-items', 'backup-export']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
});

test('IndexedDB almacena registros propios en esquema versionado y los módulos están desacoplados', async () => {
  const db = await readFile(path.join(root, 'docs/js/db.js'), 'utf8');
  const workspace = await readFile(path.join(root, 'docs/js/workspace.js'), 'utf8');
  assert.match(db, /DB_VERSION\s*=\s*2/);
  assert.match(db, /createObjectStore\('records'/);
  assert.match(db, /createIndex\('refs', 'refs', \{ unique: false, multiEntry: true \}\)/);
  assert.match(db, /oldVersion > 0 && oldVersion < 2/, 'la migración v1→v2 rellena el índice de enlaces');
  // The studio's record types are written by the action catalog; the studio module only invokes those actions.
  const actions = await readFile(path.join(root, 'docs/js/actions.js'), 'utf8');
  for (const type of ['project', 'work-item', 'source', 'document']) assert.match(actions, new RegExp(`type: '${type}'`));
  for (const name of ['project.create', 'work-item.create', 'library-source.create', 'document.store']) {
    assert.ok(workspace.includes(`perform('${name}'`), `workspace.js usa la acción ${name}`);
  }
});

test('Service Worker limita caché al shell same-origin y excluye APIs, feeds y credenciales', async () => {
  const worker = await readFile(path.join(root, 'docs/sw.js'), 'utf8');
  assert.match(worker, /url\.origin !== self\.location\.origin/);
  assert.match(worker, /url\.search/);
  assert.match(worker, /request\.method !== 'GET'/);
  const core = worker.match(/const CORE = \[([\s\S]*?)\];/)[1];
  assert.doesNotMatch(core, /googleapis|https?:\/\//i);
});

test('CSP solo permite el origen RSS piloto y mantiene el resto restrictivo', async () => {
  const html = await readFile(path.join(root, 'docs/index.html'), 'utf8');
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(csp, /connect-src 'self' https:\/\/www\.googleapis\.com https:\/\/feeds\.elpais\.com/);
  assert.match(csp, /script-src 'self' https:\/\/accounts\.google\.com\/gsi\/client;/);
  assert.doesNotMatch(csp, /connect-src[^;]*https:\s*(?:;|$)/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /base-uri 'self'/);
});

test('los workflows limitan permisos y contienen un gate para SHA de Actions', async () => {
  const testsWorkflow = await readFile(path.join(root, '.github/workflows/tests.yml'), 'utf8');
  const pagesWorkflow = await readFile(path.join(root, '.github/workflows/pages.yml'), 'utf8');
  assert.match(testsWorkflow, /permissions:\s*contents: read/);
  assert.match(pagesWorkflow, /build:[\s\S]*?pages: write[\s\S]*?id-token: write/);
  assert.match(pagesWorkflow, /external-rss-smoke:[\s\S]*?permissions:\s*contents: read/);
  const pinChecker = await readFile(path.join(root, 'scripts/check-actions-pins.py'), 'utf8');
  assert.match(pinChecker, /0-9a-f/);
  assert.match(pinChecker, /40/);
});

test('manifest y recursos de shell existen y no incluyen llamadas API', async () => {
  const manifest = JSON.parse(await readFile(path.join(root, 'docs/manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) assert.ok((await readFile(path.join(root, 'docs', icon.src))).length > 0);
  const worker = await readFile(path.join(root, 'docs/sw.js'), 'utf8');
  const core = worker.match(/const CORE = \[([\s\S]*?)\];/)[1];
  assert.doesNotMatch(core, /googleapis|youtube\.com/i);
  for (const [, asset] of core.matchAll(/'\.\/([^']+)'/g)) assert.ok((await readFile(path.join(root, 'docs', asset))).length > 0, asset);
});

test('el Service Worker precachea todos los módulos JS (la app funciona sin conexión tras actualizar)', async () => {
  const worker = await readFile(path.join(root, 'docs/sw.js'), 'utf8');
  const core = worker.match(/const CORE = \[([\s\S]*?)\];/)[1];
  for (const file of (await readdir(path.join(root, 'docs/js'))).filter(f => f.endsWith('.js'))) assert.match(core, new RegExp(`'\\./js/${file.replace('.', '\\.')}'`), file);
});

test('páginas enlazan a políticas y páginas locales existentes', async () => {
  const htmlFiles = (await readdir(path.join(root, 'docs'))).filter(file => file.endsWith('.html'));
  for (const file of htmlFiles) {
    const html = await readFile(path.join(root, 'docs', file), 'utf8');
    for (const [, target] of html.matchAll(/(?:href|src)="(?!https?:|#|mailto:)([^"?]+)"/g)) {
      const cleanTarget = target.replace(/^\.\//, '');
      if (target.startsWith('data:') || cleanTarget.startsWith('#')) continue;
      const resolved = path.join(root, 'docs', cleanTarget === '' ? 'index.html' : cleanTarget);
      assert.ok((await readFile(resolved)).length > 0, `${file} -> ${target}`);
    }
  }
});

test('los enlaces a YouTube codifican el identificador (un respaldo manipulado no añade rutas ni parámetros)', () => {
  const files = readdirSync(new URL('../docs/js/', import.meta.url)).filter(f => f.endsWith('.js'));
  const offenders = [];
  for (const f of files) {
    const text = readFileSync(new URL(`../docs/js/${f}`, import.meta.url), 'utf8');
    for (const m of text.matchAll(/youtube\.com\/(?:watch\?v=|channel\/)\$\{([^}]+)\}/g)) if (!/^encodeURIComponent\(/.test(m[1])) offenders.push(`${f}: ${m[1]}`);
  }
  // decisions.js validates the id with /^[A-Za-z0-9_-]{11}$/ on the same line before building the link.
  assert.deepEqual(offenders.filter(o => !o.startsWith('decisions.js: e.ref')), []);
});
