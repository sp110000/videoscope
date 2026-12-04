import test from 'node:test';
import assert from 'node:assert/strict';
import { channelReference, searchYouTube } from '../docs/js/youtube.js';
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
  globalThis.fetch = async url => {
    called = new URL(url);
    return { ok: true, json: async () => ({ items: [{ id: 'channel-id' }] }) };
  };
  try {
    const result = await searchYouTube({ mode: 'channel', query: '@TeleTreinta', key: 'test-secret', signal: new AbortController().signal });
    assert.equal(called.pathname, '/youtube/v3/channels');
    assert.equal(called.searchParams.get('forHandle'), '@TeleTreinta');
    assert.equal(called.searchParams.get('key'), 'test-secret');
    assert.deepEqual(result.items, [{ id: 'channel-id' }]);
  } finally { globalThis.fetch = originalFetch; }
});

test('no escribe la clave API en almacenamiento persistente', async () => {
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

test('manifest y recursos de shell existen y no incluyen llamadas API', async () => {
  const manifest = JSON.parse(await readFile(path.join(root, 'docs/manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) assert.ok((await readFile(path.join(root, 'docs', icon.src))).length > 0);
  const worker = await readFile(path.join(root, 'docs/sw.js'), 'utf8');
  const core = worker.match(/const CORE = \[([\s\S]*?)\];/)[1];
  assert.doesNotMatch(core, /googleapis|youtube\.com/i);
  for (const [, asset] of core.matchAll(/'\.\/([^']+)'/g)) assert.ok((await readFile(path.join(root, 'docs', asset))).length > 0, asset);
});

test('páginas enlazan a políticas y páginas locales existentes', async () => {
  const htmlFiles = (await readdir(path.join(root, 'docs'))).filter(file => file.endsWith('.html'));
  for (const file of htmlFiles) {
    const html = await readFile(path.join(root, 'docs', file), 'utf8');
    for (const [, target] of html.matchAll(/(?:href|src)="(?!https?:|#|mailto:)([^"?]+)"/g)) {
      if (target.startsWith('data:')) continue;
      const resolved = path.join(root, 'docs', target === './' ? 'index.html' : target.replace(/^\.\//, ''));
      assert.ok((await readFile(resolved)).length > 0, `${file} -> ${target}`);
    }
  }
});
