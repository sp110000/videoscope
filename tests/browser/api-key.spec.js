import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Optional "remember this key on this device". Keys here are fictitious; the YouTube API is simulated.
const KEY = 'FAKE-e2e-remember-key-00000000000';
const OTHER = 'FAKE-e2e-other-key-111111111111111';
const ITEM = 'videoscope.youtubeApiKey.v1';
const show = (page, view) => page.evaluate(v => { location.hash = v; }, view);
const stored = page => page.evaluate(item => { try { return localStorage.getItem(item); } catch { return 'unreadable'; } }, ITEM);

function mockYouTube(page, seen, { fail = false } = {}) {
  return page.route('https://www.googleapis.com/youtube/v3/**', route => {
    const request = route.request();
    seen.push({ url: request.url(), key: request.headers()['x-goog-api-key'] || '' });
    if (fail) return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: { errors: [{ reason: 'keyInvalid' }] } }) });
    const url = new URL(request.url());
    if (url.pathname.endsWith('/search')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [{ id: { videoId: 'keytest0001' } }] }) });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [{ id: 'keytest0001', snippet: { title: 'Video de prueba', channelTitle: 'Canal', channelId: 'UC' + 'k'.repeat(22), publishedAt: '2026-10-01T00:00:00Z', thumbnails: {} }, statistics: { viewCount: '10' }, contentDetails: { duration: 'PT5M' } }] }) });
  });
}

async function search(page, query = 'historia') {
  await page.fill('#query', query);
  await page.click('#search');
}

test('recordar la clave: sesión, guardado, bloqueo, búsqueda, desmarcar y borrar', async ({ page }) => {
  const seen = [], logs = [];
  page.on('console', m => logs.push(m.text()));
  page.on('pageerror', e => logs.push(e.message));
  await mockYouTube(page, seen);
  await page.goto('/#discover');
  await expect(page.locator('#key-remember')).not.toBeChecked();
  await expect(page.locator('#key-warning')).toHaveText('Recordar la clave facilita su uso, pero cualquier persona con acceso a este navegador podría utilizarla. No actives esta opción en dispositivos compartidos.');

  // 1. Without the checkbox the key works for the session only.
  await page.fill('#key', KEY);
  await page.check('#consent');
  await search(page);
  await expect(page.locator('#results .result-card')).toHaveCount(1);
  expect(seen.at(-1).key).toBe(KEY);
  expect(await stored(page)).toBeNull();
  // 2. Reload: nothing was kept.
  await page.reload();
  await expect(page.locator('#key')).toHaveValue('');
  await expect(page.locator('#key')).toBeEditable();

  // E. An empty or invalid field is never saved (the box unticks itself).
  await page.click('#key-remember');
  await expect(page.locator('#key-remember')).not.toBeChecked();
  await expect(page.locator('#key-state')).toContainText('Escribe primero una clave válida');
  expect(await stored(page)).toBeNull();

  // 3. Remember: saved, masked, locked.
  await page.fill('#key', KEY);
  await page.check('#key-remember');
  await expect(page.locator('#key-state')).toContainText('Clave guardada en este dispositivo');
  await expect(page.locator('#key')).toHaveAttribute('type', 'password');
  await expect(page.locator('#key')).not.toBeEditable();
  expect(JSON.parse(await stored(page)).key).toBe(KEY);

  // 4. Reload: still there, locked, checkbox still checked, labels updated.
  await page.reload();
  await expect(page.locator('#key')).toHaveValue(KEY);
  await expect(page.locator('#key')).not.toBeEditable();
  await expect(page.locator('#key-remember')).toBeChecked();
  await expect(page.locator('[data-key-label]').first()).toHaveText('Clave guardada en este dispositivo');
  // Typing into the locked field changes nothing.
  await page.locator('#key').focus();
  await page.keyboard.type('xyz');
  await expect(page.locator('#key')).toHaveValue(KEY);

  // Consent is still asked for every session, even with a remembered key: no request is made without it.
  const before = seen.length;
  await search(page);
  await expect(page.locator('#status')).toContainText('acepta la política de privacidad');
  expect(seen.length).toBe(before);
  // 5. Search with the remembered key.
  await page.check('#consent');
  await search(page, 'cocina');
  await expect(page.locator('#results .result-card')).toHaveCount(1);
  expect(seen.at(-1).key).toBe(KEY);
  // «Limpiar» never deletes a remembered key.
  await page.click('#clear');
  await expect(page.locator('#status')).toContainText('La clave guardada en este dispositivo se mantiene');
  await expect(page.locator('#key')).toHaveValue(KEY);

  // 6. Uncheck: the stored copy is deleted at once; the field unlocks and keeps the key for this session.
  await page.uncheck('#key-remember');
  expect(await stored(page)).toBeNull();
  await expect(page.locator('#key')).toBeEditable();
  await expect(page.locator('#key')).toHaveValue(KEY);
  await expect(page.locator('#key-state')).toContainText('Sigue disponible en esta sesión');
  // 7. Reload: it does not come back.
  await page.reload();
  await expect(page.locator('#key')).toHaveValue('');

  // 8–9. Save again, then «Borrar clave»: empty, editable, unchecked, nothing stored, searches need a key again.
  await page.fill('#key', OTHER);
  await page.check('#key-remember');
  expect(JSON.parse(await stored(page)).key).toBe(OTHER);
  await page.click('#key-clear');
  await expect(page.locator('#key')).toHaveValue('');
  await expect(page.locator('#key')).toBeEditable();
  await expect(page.locator('#key-remember')).not.toBeChecked();
  await expect(page.locator('#key-state')).toContainText('Clave borrada');
  expect(await stored(page)).toBeNull();
  await page.check('#consent');
  await search(page);
  await expect(page.locator('#status')).toContainText('Introduce una consulta y una clave API.');

  // 11. The key never travels in a URL and never appears in logs or on screen.
  for (const r of seen) { expect(r.url).not.toContain(KEY); expect(r.url).not.toContain(OTHER); }
  for (const line of logs) { expect(line).not.toContain(KEY); expect(line).not.toContain(OTHER); }
  expect(page.url()).not.toContain(KEY);
});

test('la clave no aparece en errores de la API ni en el respaldo (10, 11)', async ({ page }) => {
  const seen = [], logs = [];
  page.on('console', m => logs.push(m.text()));
  await mockYouTube(page, seen, { fail: true });
  await page.goto('/#discover');
  await page.fill('#key', KEY);
  await page.check('#key-remember');
  await page.check('#consent');
  await search(page);
  await expect(page.locator('#status')).toContainText('La clave no es válida');
  expect(await page.locator('body').innerText()).not.toContain(KEY);
  for (const line of logs) expect(line).not.toContain(KEY);
  for (const r of seen) expect(r.url).not.toContain(KEY);

  await show(page, 'workspace');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#backup-export')]);
  const backup = await readFile(await download.path(), 'utf8');
  expect(JSON.parse(backup).format).toBe('videoscope-workspace');
  expect(backup).not.toContain(KEY);
  expect(backup).not.toContain(ITEM);
});

test('almacenamiento lleno: no se guarda, se explica y la clave sigue funcionando en la sesión (12)', async ({ page }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (String(k).startsWith('videoscope.youtubeApiKey')) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return original.call(this, k, v);
    };
  });
  const seen = [];
  await mockYouTube(page, seen);
  await page.goto('/#discover');
  await page.fill('#key', KEY);
  await page.click('#key-remember');
  await expect(page.locator('#key-remember')).not.toBeChecked();
  await expect(page.locator('#key-state')).toContainText('está lleno');
  await expect(page.locator('#key')).toBeEditable();
  await page.check('#consent');
  await search(page);
  await expect(page.locator('#results .result-card')).toHaveCount(1);
  expect(seen.at(-1).key).toBe(KEY);
});

test('almacenamiento bloqueado o inexistente: la aplicación arranca y la clave funciona sólo en la sesión (12)', async ({ page }) => {
  for (const mode of ['blocked', 'missing']) {
    const p = await page.context().newPage();
    await p.addInitScript(m => {
      Object.defineProperty(window, 'localStorage', { configurable: true, get() { if (m === 'blocked') throw new DOMException('The operation is insecure.', 'SecurityError'); return undefined; } });
    }, mode);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    const seen = [];
    await mockYouTube(p, seen);
    await p.goto('/#discover');
    await expect(p.locator('#key-state')).toContainText('sólo en esta sesión');
    await p.fill('#key', KEY);
    await p.click('#key-remember');
    await expect(p.locator('#key-remember')).not.toBeChecked();
    await expect(p.locator('#key-state')).toContainText(mode === 'blocked' ? 'bloquea el almacenamiento local' : 'no está disponible');
    await p.check('#consent');
    await search(p);
    await expect(p.locator('#results .result-card')).toHaveCount(1);
    expect(seen.at(-1).key).toBe(KEY);
    // The theme selector keeps working for the session.
    await p.selectOption('#theme', 'dark');
    await expect(p.locator('body')).toHaveAttribute('data-theme', 'dark');
    expect(errors).toEqual([]);
    await p.close();
  }
});

test('otra pestaña que borra la clave desbloquea el campo en esta', async ({ context }) => {
  const a = await context.newPage();
  await a.goto('/#discover');
  await a.fill('#key', KEY);
  await a.check('#key-remember');
  const b = await context.newPage();
  await b.goto('/#discover');
  await expect(b.locator('#key')).toHaveValue(KEY);
  await b.click('#key-clear');
  await expect(a.locator('#key-remember')).not.toBeChecked();
  await expect(a.locator('#key')).toBeEditable();
  await expect(a.locator('#key-state')).toContainText('otra pestaña');
});
