import { test, expect } from '@playwright/test';

// Fake Google Identity Services for tests only: emulates initTokenClient/hasGrantedAllScopes/revoke.
const FAKE_GIS = `window.__revoked = [];
window.google = { accounts: { oauth2: {
  initTokenClient: cfg => ({ requestAccessToken: () => setTimeout(() => cfg.callback({ access_token: 'fake-token', expires_in: 3600, scope: cfg.scope }), 10) }),
  hasGrantedAllScopes: (r, ...s) => s.every(x => r.scope.includes(x)),
  revoke: (t, cb) => { window.__revoked.push(t); cb && cb(); }
} } };`;

test('OAuth: conectar, consultar canal vacío, consultar con datos, guardar y desconectar revocando', async ({ page }) => {
  let withData = false;
  const auth = [];
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({ contentType: 'text/javascript', body: FAKE_GIS }));
  await page.route('https://youtubeanalytics.googleapis.com/**', route => {
    auth.push(route.request().headers().authorization);
    const url = new URL(route.request().url());
    const dim = url.searchParams.get('dimensions');
    const headers = [...(dim ? [{ name: dim }] : []), { name: 'views' }, { name: 'engagedViews' }, { name: 'averageViewDuration' }];
    let rows = [];
    if (withData) rows = !dim ? [[300, 200, 40]] : dim === 'day' ? [['2026-01-01', 100, 60, 30], ['2026-01-02', 200, 140, 44]] : dim === 'country' ? [['CO', 250, 180, 41], ['ZZ', 2, 1, 10]] : [['vid1', 300, 200, 40]];
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ columnHeaders: headers, rows }) });
  });
  await page.route('https://www.googleapis.com/youtube/v3/**', route => {
    const url = new URL(route.request().url());
    const body = url.pathname.endsWith('/channels') ? { items: [{ id: 'UCown', snippet: { title: 'TeleTreinta' } }] } : { items: [{ id: 'vid1', snippet: { title: 'Primer video', publishedAt: '2026-01-01T00:00:00Z' } }] };
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto('/#analytics');
  await page.fill('#yta-client', '1234-abc.apps.googleusercontent.com');
  await page.click('#yta-connect');
  await expect(page.locator('#yta-status')).toContainText('Acepta la política');
  await page.check('#consent');
  await page.click('#yta-connect');
  await expect(page.locator('#yta-state')).toContainText('Conectado');
  await page.fill('#yta-start', '2026-01-01'); await page.fill('#yta-end', '2026-01-02');
  await page.click('#yta-fetch');
  await expect(page.locator('#yta-status')).toContainText('informe vacío');
  expect(auth.every(h => h === 'Bearer fake-token')).toBeTruthy();
  withData = true;
  await page.click('#yta-fetch');
  await expect(page.locator('#yta-status')).toContainText('Informes recibidos');
  await expect(page.locator('#oa-imports')).toContainText('YouTube Analytics API');
  await expect(page.locator('#oa-imports')).toContainText('TeleTreinta (UCown)');
  await page.click('#yta-save');
  await expect(page.locator('#oa-imports .record-item button')).toHaveCount(3);
  await expect(page.locator('#oa-imports')).toContainText('1 país(es) + país no identificado');
  const ids = await page.locator('#oa-view option').evaluateAll(o => o.map(x => x.value).filter(Boolean));
  await page.selectOption('#oa-view', ids.find(i => true));
  await expect(page.locator('#oa-detail')).toContainText('Fila «Total»');
  await page.click('#yta-disconnect');
  await expect(page.locator('#yta-status')).toContainText('3 informe(s) de la API eliminados');
  await expect(page.locator('#oa-imports .record-item')).toHaveCount(0);
  expect(await page.evaluate(() => window.__revoked)).toEqual(['fake-token']);
  const stored = await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage));
  expect(stored).not.toContain('fake-token');
});
