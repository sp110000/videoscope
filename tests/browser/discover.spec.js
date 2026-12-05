import { test, expect, devices } from '@playwright/test';

// Discover: from a search to a research file and from there to a decision. Synthetic API responses only.
const CH = 'UC' + 'd'.repeat(22);
const OTHER_CH = 'UC' + 'e'.repeat(22);
const IDS = ['disc0000001', 'disc0000002', 'disc0000003'];
const video = (id, i, channelId = CH) => ({ id, snippet: { title: `Bogotá colonial ${i}`, description: `Línea uno del video ${i}.\nLínea dos.\nLínea tres.`, channelTitle: channelId === CH ? 'Canal Historia' : 'Otro canal', channelId, publishedAt: '2026-06-01T00:00:00Z', thumbnails: {} }, statistics: { viewCount: String(1000 * (i + 1)), likeCount: '10', commentCount: '2' }, contentDetails: { duration: i === 0 ? 'PT12M' : 'PT8M30S' } });
const UPLOADS = Array.from({ length: 10 }, (_, i) => `upl${String(i).padStart(8, '0')}`);

function mockYouTube(page, calls = []) {
  return page.route('https://www.googleapis.com/youtube/v3/**', route => {
    const url = new URL(route.request().url());
    calls.push(url.pathname.split('/').pop());
    const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/search')) return json({ items: IDS.map(id => ({ id: { videoId: id } })), pageInfo: { totalResults: 1000 } });
    if (url.pathname.endsWith('/channels')) return json({ items: [{ id: CH, snippet: { title: 'Canal Historia' }, contentDetails: { relatedPlaylists: { uploads: 'UU' + 'd'.repeat(22) } } }] });
    if (url.pathname.endsWith('/playlistItems')) return json({ items: [IDS[0], ...UPLOADS].map(videoId => ({ contentDetails: { videoId } })) });
    const ids = url.searchParams.get('id').split(',');
    if (ids[0] === IDS[0] && ids.length > 3) return json({ items: ids.map((id, i) => ({ ...video(id, i), snippet: { ...video(id, i).snippet, publishedAt: '2026-01-01T00:00:00Z' } })) });
    return json({ items: ids.map((id, i) => video(id, i, i === 2 ? OTHER_CH : CH)) });
  });
}

async function search(page, query = 'historia de Bogotá') {
  await page.fill('#key', 'FAKE-discover-test-key-000000');
  await page.check('#consent');
  await page.fill('#query', query);
  await page.click('#search');
  await expect(page.locator('#results .result-card')).toHaveCount(3);
}

test('descubrir: tarjetas legibles, procedencia plegada y de la búsqueda a la investigación y a la decisión', async ({ page }) => {
  const calls = [];
  await mockYouTube(page, calls);
  await page.goto('/#discover');
  await expect(page.locator('#discover-research')).toContainText('Sin investigación activa');
  await search(page);

  // Provenance: one summary line; the full detail (scope, quota, limits) is one click away and still in the page.
  const meta = page.locator('#result-meta details');
  await expect(meta.locator('summary')).toContainText('Datos oficiales de YouTube · videos por tema');
  await expect(meta).not.toHaveAttribute('open', '');
  await expect(meta.locator('p').first()).toBeHidden();
  await meta.locator('summary').click();
  await expect(meta).toContainText('No equivale a búsquedas realizadas por usuarios');
  await expect(meta.locator('p').first()).toBeVisible();

  // Cards: fixed thumbnail frame with duration even without a thumbnail, one meta line, folded per-card provenance.
  const first = page.locator('#results .result-card').first();
  await expect(first.locator('.card-thumb .duration-badge')).toHaveText('12:00');
  await expect(first.locator('.card-meta')).toHaveText('Canal Historia · publicado 31/05/2026 · duración 12:00');
  await expect(first.locator('.card-provenance p').first()).toBeHidden();
  await expect(first.locator('.card-provenance')).toContainText('Valores oficiales de YouTube');

  // No active research: each card offers to start one with this search; «Añadir» is not shown.
  await expect(first.getByRole('button', { name: 'Añadir a investigación' })).toBeHidden();
  await first.getByRole('button', { name: 'Nueva investigación con este video' }).click();
  await expect(page.locator('#status')).toContainText('Investigación «historia de Bogotá» creada y activa');
  await expect(page.locator('#discover-research-select')).toHaveValue(/.+/);
  await expect(page.locator('#discover-research')).toContainText('1 ejemplo(s)');
  await expect(page.locator('#discover-research')).toContainText('Falta: menos de 3 ejemplos');
  // From now on the cards add to the active research.
  const second = page.locator('#results .result-card').nth(1);
  await expect(second.getByRole('button', { name: 'Nueva investigación con este video' })).toBeHidden();
  await second.getByRole('button', { name: 'Añadir a investigación' }).click();
  await expect(page.locator('#discover-research')).toContainText('2 ejemplo(s)');
  // Results already in the research say so instead of offering a duplicate.
  for (const card of [first, second]) await expect(card.locator('.research-add')).toHaveText('Ya en la investigación');
  await expect(second.locator('.research-add')).toBeDisabled();
  await expect(page.locator('#results .result-card').nth(2).locator('.research-add')).toBeEnabled();

  // Save the channel of a video as a reference (only its ID is stored).
  await page.locator('#results .result-card').nth(2).getByRole('button', { name: 'Guardar canal como referencia' }).click();
  await expect(page.locator('#status')).toContainText('Canal guardado en referencias: Otro canal');

  // Compare: opens the channel's uploads, highlights the video and shows the own within-channel comparison.
  await first.getByRole('button', { name: 'Comparar en su canal' }).click();
  await expect(page.locator('#status')).toContainText('El video que querías comparar está resaltado');
  await expect(page.locator('#results .result-card.is-focus')).toHaveCount(1);
  await expect(page.locator('#results .result-card.is-focus')).toHaveAttribute('data-id', IDS[0]);
  await expect(page.locator('#mode')).toHaveValue('uploads');
  await expect(page.locator('#results .result-card.is-focus .derived-chip')).toContainText('cálculo propio');
  await expect(page.locator('#results .result-card.is-focus .card-provenance')).toContainText('cálculo propio de VideoScope');
  // Already inside the channel: no «Comparar en su canal» there.
  await expect(page.locator('#results .result-card.is-focus').getByRole('button', { name: 'Comparar en su canal' })).toHaveCount(0);
  expect(calls).toEqual(['search', 'videos', 'channels', 'playlistItems', 'videos']);

  // The research and the decision are one click away from Discover.
  await page.locator('#discover-research').getByRole('button', { name: 'Abrir investigación' }).click();
  await expect(page).toHaveURL(/#research$/);
  await expect(page.locator('#research-detail')).toContainText(IDS[1]);
  await page.evaluate(() => { location.hash = 'discover'; });
  await page.locator('#discover-research').getByRole('button', { name: 'Registrar decisión' }).click();
  await expect(page).toHaveURL(/#decisions$/);
  await expect(page.locator('.decision-card').first()).toContainText('historia de Bogotá');
  await expect(page.locator('.decision-card').first()).toContainText('Aún no hay base suficiente');
});

test('descubrir: si el video a comparar no está en la primera página de subidas, se dice cómo seguir y cuánto cuesta', async ({ page }) => {
  await mockYouTube(page);
  // Page 1 of the uploads does not contain the video; page 2 does.
  await page.route('https://www.googleapis.com/youtube/v3/playlistItems**', route => {
    const second = new URL(route.request().url()).searchParams.get('pageToken') === 'U2';
    const ids = second ? [IDS[0], ...UPLOADS] : UPLOADS;
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: ids.map(videoId => ({ contentDetails: { videoId } })), ...(second ? {} : { nextPageToken: 'U2' }) }) });
  });
  await page.goto('/#discover');
  await search(page);
  await page.locator('#results .result-card').first().getByRole('button', { name: 'Comparar en su canal' }).click();
  await expect(page.locator('#status')).toContainText('no está en esta página de subidas; pulsa «Siguiente →»');
  await expect(page.locator('#status')).toContainText('esta página consumió 3 unidad(es) del cupo general');
  await expect(page.locator('#results .result-card.is-focus')).toHaveCount(0);
  await page.click('#next-page');
  await expect(page.locator('#page-label')).toHaveText('Página 2');
  await expect(page.locator('#status')).toContainText('está resaltado');
  await expect(page.locator('#results .result-card.is-focus')).toHaveAttribute('data-id', IDS[0]);
});

test('descubrir: subidas de un canal con un video recién publicado y otro sin duración muestran la comparación sin fallar', async ({ page }) => {
  await mockYouTube(page);
  // The uploads mix old videos, one published today (too recent to compare) and one without duration (no data).
  await page.route('https://www.googleapis.com/youtube/v3/videos**', route => {
    const ids = new URL(route.request().url()).searchParams.get('id').split(',');
    const items = ids.map((id, i) => { const v = video(id, i); v.snippet.publishedAt = i === 0 ? new Date().toISOString() : '2026-01-01T00:00:00Z'; if (i === 1) delete v.contentDetails; return v; });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items }) });
  });
  await page.goto('/#discover');
  await page.fill('#key', 'FAKE-discover-test-key-000000');
  await page.check('#consent');
  await page.selectOption('#mode', 'uploads');
  await page.fill('#query', CH);
  await page.click('#search');
  await expect(page.locator('#results .result-card')).toHaveCount(11);
  await expect(page.locator('#results .result-card').nth(0).locator('.derived-chip')).toContainText('Muy reciente para comparar');
  await expect(page.locator('#results .result-card').nth(1).locator('.derived-chip')).toContainText('Sin datos para comparar');
  await expect(page.locator('#results .result-card').nth(2).locator('.derived-chip')).toContainText('× la mediana del canal');
  await expect(page.locator('#status')).not.toContainText('toLocaleString');
});

test('descubrir: filtros de YouTube plegados con recuento y sólo para videos por tema; crear investigación desde la barra', async ({ page }) => {
  await mockYouTube(page);
  await page.goto('/#discover');
  await expect(page.locator('#api-filters-box')).not.toHaveAttribute('open', '');
  await expect(page.locator('#api-filters-count')).toHaveText('ninguno activo');
  await page.click('#api-filters-box > summary');
  await page.selectOption('#duration', 'long');
  await page.fill('#region', 'co');
  await page.locator('#region').blur();
  await expect(page.locator('#api-filters-count')).toHaveText('2 activo(s)');
  await page.selectOption('#mode', 'channel');
  await expect(page.locator('#api-filters-box')).toBeHidden();
  await page.selectOption('#mode', 'video');
  await expect(page.locator('#api-filters-box')).toBeVisible();

  // The bar needs a topic; then it creates and activates the research with it.
  await page.click('#discover-research-create');
  await expect(page.locator('#status')).toContainText('Escribe primero un tema');
  await page.fill('#query', 'cocina andina');
  await page.click('#discover-research-create');
  await expect(page.locator('#discover-research')).toContainText('0 ejemplo(s)');
  await expect(page.locator('#discover-research-select option:checked')).toHaveText('cocina andina');
  // Choosing «Ninguna» in the bar deactivates it everywhere.
  await page.selectOption('#discover-research-select', '');
  await expect(page.locator('#research-active')).toHaveValue('');
  await expect(page.locator('#discover-research')).toContainText('Sin investigación activa');
});

test('descubrir: una tarjeta de canal sin imagen conserva el marco del avatar y su contenido no se estrecha', async ({ page }) => {
  await page.route('https://www.googleapis.com/youtube/v3/**', route => {
    const url = new URL(route.request().url());
    const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/search')) return json({ items: [{ id: { channelId: CH } }] });
    return json({ items: [{ id: CH, snippet: { title: 'éxodo andino', description: 'Canal de prueba', thumbnails: {} }, statistics: { subscriberCount: '10', videoCount: '2', viewCount: '30' } }] });
  });
  await page.goto('/#discover');
  await page.fill('#key', 'FAKE-discover-test-key-000000');
  await page.check('#consent');
  await page.selectOption('#mode', 'channel');
  await page.fill('#query', 'historia');
  await page.click('#search');
  const card = page.locator('#results .result-card.channel-card');
  await expect(card.locator('.channel-avatar')).toHaveText('É');
  await expect(card.locator('.channel-avatar')).toHaveAttribute('aria-hidden', 'true');
  const avatar = await card.locator('.channel-avatar').boundingBox();
  const title = await card.locator('h3').boundingBox();
  expect(title.x).toBeGreaterThan(avatar.x + avatar.width);
  expect(title.width).toBeGreaterThan(300);
  await expect(card.getByRole('button', { name: 'Nueva investigación con este canal' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Ver subidas recientes' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Guardar como referencia' })).toBeVisible();
});

const { defaultBrowserType, ...pixel } = devices['Pixel 5'];
test.describe('móvil', () => {
  test.use(pixel);
  test('descubrir en móvil: sin desbordes, miniatura junto al título y acciones fáciles de pulsar', async ({ page }) => {
    await mockYouTube(page);
    await page.goto('/#discover');
    await search(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const card = page.locator('#results .result-card').first();
    const thumb = await card.locator('.card-thumb').boundingBox();
    const title = await card.locator('h3').boundingBox();
    expect(Math.abs(thumb.y - title.y)).toBeLessThan(4);
    expect(title.x).toBeGreaterThan(thumb.x + thumb.width);
    for (const b of await card.locator('.result-actions .button:visible').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(40);
    const cardBox = await card.boundingBox();
    expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(pixel.viewport.width);
  });
});
