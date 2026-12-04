import { test, expect } from '@playwright/test';
import { auditView } from '../helpers/a11y.js';

// Synthetic API responses and files for tests only.
const VID = 'abcdefghijk';
const CH = 'UCylJe5QnD00InD88Alpy31A';
// Views: each workspace area is shown by its hash (see docs/js/views.js).
const show = (page, view) => page.evaluate(v => { location.hash = v; }, view);
const video = (id, title) => ({ id, snippet: { title, channelTitle: 'Canal', channelId: CH, publishedAt: '2026-10-01T00:00:00Z', thumbnails: {} }, statistics: { viewCount: '100' }, contentDetails: { duration: 'PT8M' } });

test('recorrido: tema → ejemplos y términos → evidencias → decisión → estudio → publicación → informe propio → revisión', async ({ page }) => {
  page.on('dialog', d => d.accept());
  await page.route('https://www.googleapis.com/youtube/v3/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/search')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [{ id: { videoId: VID } }, { id: { videoId: 'bbbbbbbbbbb' } }] }) });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [video(VID, 'Bogotá colonial explicada'), video('bbbbbbbbbbb', 'Bogotá colonial en mapas')] }) });
  });
  await page.goto('/#discover');
  await page.fill('#key', 'k'); await page.check('#consent');
  await show(page, 'research');
  await page.fill('#research-topic', 'historia de Bogotá');
  await page.click('#research-form button[type=submit]');
  await expect(page.locator('#research-detail')).toContainText('Aún no hay base suficiente');
  await page.click('#research-detail >> text=Buscar «historia de Bogotá» en el explorador');
  await expect(page.locator('#results .result-card')).toHaveCount(2);
  await expect(page.locator('#result-terms')).toContainText('no mide búsquedas');
  await page.locator('#result-terms .term-chip', { hasText: 'bogotá colonial' }).click();
  await page.locator('#results .result-card').first().getByRole('button', { name: 'Añadir a investigación' }).click();
  await show(page, 'research');
  await expect(page.locator('#research-detail')).toContainText(VID);
  await expect(page.locator('#research-detail')).toContainText('frecuente en títulos de una muestra');
  await page.getByLabel('Texto de la evidencia').fill('Pocos videos explican el periodo colonial con mapas');
  await page.getByLabel('Fuente de la evidencia').fill('Revisión manual de 2 resultados');
  await page.click('#research-detail >> text=Registrar evidencia');
  await expect(page.locator('#research-detail')).toContainText('A favor: Pocos videos');
  await page.getByLabel('Título de trabajo').fill('Bogotá colonial en 10 mapas');
  await page.getByLabel('Título de trabajo').blur();
  await page.click('#research-detail >> text=Registrar decisión con esta evidencia');
  const card = page.locator('.decision-card').first();
  await expect(card).toContainText('Bogotá colonial en 10 mapas');
  await expect(card).toContainText('Evidencias referenciadas');
  // Born proposed: without a reason neither confirming nor converting to a project goes through.
  await expect(card).toContainText('Estado: propuesta');
  await card.getByRole('button', { name: 'Convertir en proyecto con tareas' }).click();
  await expect(page.locator('#decision-status')).toContainText('Confirma la decisión');
  await page.locator('.decision-card').first().getByRole('button', { name: 'Confirmar decisión' }).click();
  await expect(page.locator('#decision-status')).toContainText('la razón');
  await page.locator('.decision-card').first().getByLabel('Razón de la elección').fill('La muestra muestra un hueco cartográfico');
  await page.locator('.decision-card').first().getByLabel('Razón de la elección').blur();
  await page.locator('.decision-card').first().getByRole('button', { name: 'Confirmar decisión' }).click();
  await expect(page.locator('.decision-card').first()).toContainText('Estado: decidida');
  await page.locator('.decision-card').first().getByRole('button', { name: 'Convertir en proyecto con tareas' }).click();
  await show(page, 'workspace');
  await expect(page.locator('#work-list')).toContainText('Grabar: Bogotá colonial en 10 mapas');
  await show(page, 'decisions');
  await page.locator('.decision-card').first().getByLabel('Video publicado').fill(VID);
  await page.locator('.decision-card').first().getByRole('button', { name: 'Marcar como publicada' }).click();
  await expect(page.locator('.decision-card').first()).toContainText('Estado: publicada');
  await expect(page.locator('.decision-card').first()).toContainText('aún no aparece en ningún informe');
  await show(page, 'analytics');
  await page.setInputFiles('#oa-file', { name: 'Content 2026-11-01_2026-11-30 X.csv', mimeType: 'text/csv', buffer: Buffer.from(`Content,Video title,Views\nTotal,,500\n${VID},Bogotá colonial,500\n`) });
  await page.click('#oa-form button[type=submit]');
  await page.click('#oa-save');
  await show(page, 'decisions');
  await expect(page.locator('.decision-card').first()).toContainText('Vistas: 500');
  await page.locator('.decision-card').first().getByLabel('Veredicto de la revisión').selectOption('confirmada');
  await page.locator('.decision-card').first().locator('textarea').last().fill('Superó lo esperado según el CSV de noviembre');
  await page.locator('.decision-card').first().getByRole('button', { name: 'Registrar revisión' }).click();
  await expect(page.locator('.decision-card').first()).toContainText('Estado: revisada');
  await page.reload();
  await expect(page.locator('.decision-card').first()).toContainText('Estado: revisada');
});

test('títulos y miniaturas: variantes evaluadas, hipótesis, imagen propia, legibilidad, alternativa guardada', async ({ page }) => {
  await page.goto('/#content');
  await page.fill('#lab-title', 'Episodio 1');
  await page.click('#lab-form button[type=submit]');
  await page.fill('#lab-keyterm', 'Bogotá'); await page.locator('#lab-keyterm').blur();
  await page.fill('#lab-variant', 'NO CREERÁS LO QUE PASÓ EN BOGOTÁ!!!');
  await page.click('#lab-variant-form button');
  await expect(page.locator('#lab-variants')).toContainText('Mayúsculas');
  await expect(page.locator('#lab-variants')).toContainText('Promesa');
  await page.fill('#lab-hypothesis', 'Un título con fecha atrae a quien busca contexto');
  await page.click('#lab-hypothesis-form button');
  await expect(page.locator('#lab-hypotheses')).toContainText('sin resultado aún');
  const png = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 36; const x = c.getContext('2d'); x.fillStyle = '#336'; x.fillRect(0, 0, 64, 36); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await page.setInputFiles('#thumb-file', { name: 'mia.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('#lab-status')).toContainText('Imagen cargada');
  await page.fill('#thumb-text', 'Bogotá 1948 la ciudad que ardió aquel día');
  await expect(page.locator('#thumb-checks')).toContainText('Cantidad de texto');
  await expect(page.locator('#thumb-previews img')).toHaveCount(2);
  await page.click('#thumb-save');
  await expect(page.locator('#lab-thumbs img')).toHaveCount(1);
  await expect(page.locator('#title-lab')).toContainText('no es una prueba A/B');
  // Accessibility of the content lab with variants, checks and previews (tests/helpers/a11y.js).
  expect(await auditView(page)).toEqual([]);
});
