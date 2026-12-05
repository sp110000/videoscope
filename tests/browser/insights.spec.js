import { test, expect } from '@playwright/test';

// Outliers, audience questions, observed demand, view rate and chapters. Synthetic API responses and a fake key only.
const CH = 'UC' + 'o'.repeat(22);
const SEARCH = ['dem00000001', 'dem00000002', 'dem00000003'];
const UPLOADS = Array.from({ length: 6 }, (_, i) => `out0000000${i}`);
const ago = d => new Date(Date.now() - d * 864e5).toISOString();

function mock(page, state) {
  return page.route('https://www.googleapis.com/youtube/v3/**', route => {
    const url = new URL(route.request().url());
    const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    const path = url.pathname.split('/').pop();
    state.calls.push(path);
    if (path === 'search') return json({ items: SEARCH.map(id => ({ id: { videoId: id } })) });
    if (path === 'channels') return json({ items: [{ id: CH, snippet: { title: 'Canal Pan' }, contentDetails: { relatedPlaylists: { uploads: 'UU' + 'o'.repeat(22) } } }] });
    if (path === 'playlistItems') return json({ items: UPLOADS.map(videoId => ({ contentDetails: { videoId } })) });
    if (path === 'commentThreads') return json({ items: [
      { snippet: { totalReplyCount: 0, topLevelComment: { snippet: { textOriginal: '¿Qué harina uso para la masa madre?', likeCount: 7 } } } },
      { snippet: { totalReplyCount: 0, topLevelComment: { snippet: { textOriginal: 'Me encantó', likeCount: 40 } } } }] });
    const ids = url.searchParams.get('id').split(',');
    if (url.searchParams.get('part') === 'statistics') { state.views += 500; return json({ items: ids.map(id => ({ id, statistics: { viewCount: String(state.views) } })) }); }
    if (ids[0].startsWith('out')) return json({ items: ids.map((id, i) => ({ id, snippet: { title: i === 5 ? 'Pan que destaca' : `Pan ${i}`, publishedAt: ago(30 + i) }, contentDetails: { duration: 'PT9M' }, statistics: { viewCount: String(i === 5 ? 9000 : 1000) } })) });
    return json({ items: ids.map((id, i) => ({ id, snippet: { title: `Masa madre ${i}`, channelId: CH, channelTitle: 'Canal Pan', publishedAt: ago([10, 100, 400][i]), thumbnails: {} }, contentDetails: { duration: 'PT8M' }, statistics: { viewCount: String([1000, 5000, 40000][i]) } })) });
  });
}

test('mejoras frente a vidIQ: demanda observada, ritmo de vistas, outliers, preguntas y capítulos', async ({ page }) => {
  const state = { calls: [], views: 1000 };
  await mock(page, state);
  await page.goto('/#discover');
  await page.fill('#key', 'FAKE-insights-test-key-000000');
  await page.check('#consent');
  await page.fill('#query', 'masa madre');
  await page.click('#search');
  await expect(page.locator('#results .result-card')).toHaveCount(3);

  // Demand: observation of this page, never «volume».
  const demand = page.locator('#result-demand');
  await expect(demand).toContainText('no es volumen de búsquedas');
  await expect(demand).toContainText('mediana de 5.000 vistas');
  await expect(demand).toContainText('1 publicados en los últimos 30 días y 2 en el último año');

  // View rate: two measurements the user asks for, saved through the action layer.
  await page.locator('#results .result-card').first().getByRole('button', { name: 'Nueva investigación con este video' }).click();
  await page.goto('/#research');
  await expect(page.locator('.view-rate')).toHaveText('Sin mediciones de vistas.');
  await page.getByRole('button', { name: 'Medir vistas ahora' }).click();
  await expect(page.locator('.view-rate')).toContainText('1.500 vistas');
  await expect(page.locator('.view-rate')).toContainText('Mide otra vez');
  await page.getByRole('button', { name: 'Medir vistas ahora' }).click();
  await expect(page.locator('.view-rate')).toContainText('2.000 vistas');
  await expect(page.locator('.view-rate')).toContainText('Entre tus dos últimas mediciones: +500');

  // Outliers of the reference channels, and from one of them to the questions in its comments.
  await page.goto('/#channels');
  await page.fill('#reference-input', CH);
  await page.click('#reference-form button[type=submit]');
  await expect(page.locator('#reference-status')).toContainText('Canal guardado');
  await page.click('#outliers-analyze');
  const out = page.locator('#outliers-result');
  await expect(out).toContainText('Mediana de 1.000 vistas en 6 subidas comparables. 1 destacan ×3 o más');
  await expect(out).toContainText('Pan que destaca · ×9 la mediana');
  await page.selectOption('#outliers-factor', '10');
  await expect(out).toContainText('Ninguna llega a ×10');
  await page.selectOption('#outliers-factor', '3');
  await out.getByRole('button', { name: 'Preguntas en comentarios' }).click();
  await expect(page.locator('#questions-video')).toHaveValue(UPLOADS[5]);
  await expect(page.locator('#questions-result')).toContainText('1 de 2 comentarios leídos son preguntas');
  await expect(page.locator('#questions-result')).toContainText('¿Qué harina uso para la masa madre?');
  await expect(page.locator('#questions-result')).not.toContainText('Me encantó');

  // Chapters and description from the script: local, estimated times.
  await page.goto('/#content');
  await page.fill('#lab-title', 'Episodio masa madre');
  await page.click('#lab-form button[type=submit]');
  await expect(page.locator('#lab-detail')).toBeVisible();
  const w = n => Array(n).fill('palabra').join(' ');
  await page.fill('#lab-promise', 'Tu primera masa madre en 7 días.');
  await page.fill('#lab-script', `${w(75)}\n# Ingredientes\n${w(150)}\n# Proceso\n${w(300)}\nFuente: https://example.org/receta`);
  await page.click('#lab-chapters-make');
  const draft = page.getByRole('textbox', { name: 'Borrador de descripción' });
  await expect(draft).toHaveValue(/^Tu primera masa madre en 7 días\./);
  await expect(draft).toHaveValue(/00:00 Introducción\n00:30 Ingredientes\n01:30 Proceso/);
  await expect(draft).toHaveValue(/Fuentes:\nhttps:\/\/example\.org\/receta/);
  expect(state.calls.filter(c => c === 'commentThreads')).toHaveLength(1);
});

test('prueba de título en YouTube Studio: preparar, anotar el inicio, registrar el resultado y verlo en lo aprendido', async ({ page }) => {
  await page.goto('/#content');
  await page.fill('#lab-title', 'Episodio prueba');
  await page.click('#lab-form button[type=submit]');
  const box = page.locator('#lab-studio-test');
  await expect(box).toContainText('Añade al menos 2 variantes');
  await expect(page.locator('#lab-studio-learned')).toContainText('Aún no hay pruebas terminadas');
  for (const t of ['Masa madre en 7 días', 'Tu primera masa madre', 'El error que arruina tu pan']) {
    await page.fill('#lab-variant', t);
    await page.click('#lab-variant-form button[type=submit]');
    await expect(page.locator('#lab-variants')).toContainText(t);
  }
  await box.getByLabel('Masa madre en 7 días').check();
  await box.getByRole('button', { name: 'Preparar prueba' }).click();
  await expect(page.locator('#lab-status')).toContainText('Elige entre 2 y 3 variantes');
  await box.getByLabel('Tu primera masa madre').check();
  await box.getByRole('button', { name: 'Preparar prueba' }).click();
  await expect(box).toContainText('Preparada: lánzala en YouTube Studio');
  await expect(box).toContainText('no por CTR');

  await box.getByLabel('Video').fill('studio00001');
  await box.getByLabel('Inicio').fill('2026-12-01');
  await box.getByRole('button', { name: 'Anotar inicio de la prueba' }).click();
  await expect(box).toContainText('En curso en YouTube Studio');
  await expect(box.getByRole('link', { name: 'Ver el video studio00001 en YouTube' })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=studio00001');

  await box.locator('select').first().selectOption('ganadora');
  await box.locator('select').nth(1).selectOption({ label: 'Tu primera masa madre' });
  await box.getByLabel('Tiempo de visualización (%) de «Masa madre en 7 días»').fill('38');
  await box.getByLabel('Tiempo de visualización (%) de «Tu primera masa madre»').fill('52');
  await box.getByRole('button', { name: 'Registrar resultado' }).click();
  await expect(page.locator('#lab-status')).toContainText('suman 90');
  await box.getByLabel('Tiempo de visualización (%) de «Tu primera masa madre»').fill('62');
  await box.getByLabel('Fin').fill('2026-12-04');
  await box.getByRole('button', { name: 'Registrar resultado' }).click();
  await expect(box).toContainText('Terminada. Resultado copiado de YouTube Studio.');
  await expect(box).toContainText('★ Tu primera masa madre · 62 % del tiempo de visualización');
  await expect(page.locator('#lab-variants')).toContainText('★ Tu primera masa madre');
  await expect(page.locator('#lab-studio-learned')).toContainText('Episodio prueba: ganó «Tu primera masa madre» (62 %) frente a «Masa madre en 7 días» (38 %)');
  await page.goto('/#growth');
  await expect(page.locator('#audit-log, body')).toContainText('resultado de YouTube Studio: ganadora');
});
