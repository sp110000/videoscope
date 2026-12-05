import { test, expect } from '@playwright/test';
import { auditView, VIEWS } from '../helpers/a11y.js';

// Main acceptance journey (directive §17) from a channel with zero publications.
// API responses and CSV files are synthetic and exist only in this test.
const show = (page, view) => page.evaluate(v => { location.hash = v; }, view);
const CH = 'UCylJe5QnD00InD88Alpy31A';
const IDS = ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc'];
const OWN = 'ownvideo001';
const video = (id, title) => ({ id, snippet: { title, channelTitle: 'Canal Referente', channelId: CH, publishedAt: '2026-09-01T00:00:00Z', thumbnails: {} }, statistics: { viewCount: '1000' }, contentDetails: { duration: 'PT12M' } });
// Dates in the browser's time zone (playwright.config.js: America/Bogota), the same «today» the app uses; in UTC the
// test failed every evening in Bogotá, when UTC is already the next day.
const isoInDays = days => { const d = new Date(Date.now() + days * 864e5); return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(d); };
const csv = rows => `Content,Video title,Views\nTotal,,${rows.reduce((a, [, v]) => a + v, 0)}\n${rows.map(([id, v]) => `${id},Video ${id},${v}`).join('\n')}\n`;

test('aceptación: de un canal sin publicaciones a la revisión de la decisión inicial', async ({ page }) => {
  test.setTimeout(120_000);
  page.on('dialog', d => d.accept());
  await page.route('https://www.googleapis.com/youtube/v3/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/search') && url.searchParams.get('type') === 'channel') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [{ id: { channelId: CH } }] }) });
    if (url.pathname.endsWith('/search')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: IDS.map(videoId => ({ id: { videoId } })) }) });
    if (url.pathname.endsWith('/channels')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [{ id: CH, snippet: { title: 'Canal Referente', description: '' }, statistics: { subscriberCount: '5000', viewCount: '90000', videoCount: '50' } }] }) });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: IDS.map((id, i) => video(id, ['Historia de Bogotá en mapas', 'Bogotá colonial explicada', 'Historia de Bogotá: el centro'][i])) }) });
  });

  // 1. Tipo de canal y objetivos (sin publicaciones).
  await page.goto('/#growth');
  await expect(page.locator('#advisor-list')).toContainText('Define el perfil del canal');
  await page.fill('#profile-title', 'Canal de prueba');
  await page.fill('#profile-niche', 'Historia de Bogotá');
  await page.fill('#profile-audience', 'Estudiantes y curiosos de la ciudad');
  await page.fill('#profile-cadence', '2');
  await page.click('#profile-form button[type=submit]');
  await expect(page.locator('#growth-status')).toHaveText('Perfil guardado.');
  await expect(page.locator('#advisor-list')).toContainText('Fija un objetivo de proceso para las primeras publicaciones');
  await expect(page.locator('#advisor-list')).toContainText('no se puede diagnosticar todavía');
  await page.fill('#goal-title', 'Publicar 2 videos investigados');
  await page.selectOption('#goal-metric', 'publicaciones');
  await page.fill('#goal-target', '2');
  await page.fill('#goal-deadline', isoInDays(60));
  await page.click('#goal-form button[type=submit]');
  await expect(page.locator('#goal-list')).toContainText('Progreso: 0 de 2');
  const refRec = page.locator('.advisor-card', { hasText: 'Identifica canales de referencia' });
  await refRec.getByRole('button', { name: 'Aceptar y crear tarea' }).click();
  await expect(page.locator('#growth-status')).toContainText('Tarea creada con revisión');
  await expect(page.locator('#action-log')).toContainText('Recomendación aceptada');

  // 2. Investigar un nicho.
  await page.goto('/#discover');
  await page.fill('#key', 'clave-sintetica'); await page.check('#consent');
  await show(page, 'research');
  await page.fill('#research-topic', 'historia de Bogotá');
  await page.click('#research-form button[type=submit]');
  await page.getByLabel('Objetivo al que sirve').selectOption({ label: 'Publicar 2 videos investigados' });
  await expect(page.getByLabel('Objetivo al que sirve')).toHaveValue(/.+/);

  // 3. Explorar videos y canales relevantes.
  await page.click('#research-detail >> text=Buscar «historia de Bogotá» en el explorador');
  await expect(page.locator('#results .result-card')).toHaveCount(3);
  for (let i = 0; i < 3; i += 1) await page.locator('#results .result-card').nth(i).getByRole('button', { name: 'Añadir a investigación' }).click();
  await page.selectOption('#mode', 'channel');
  await page.fill('#query', 'historia de Bogotá');
  await page.click('#search');
  await page.locator('#results .result-card').first().getByRole('button', { name: 'Añadir canal a investigación' }).click();
  await page.locator('#results .result-card').first().getByRole('button', { name: 'Guardar como referencia' }).click();

  // 4–6. Investigación con fuentes, observaciones e hipótesis de oportunidad.
  await show(page, 'research');
  await expect(page.locator('#research-detail')).toContainText(IDS[2]);
  await page.getByLabel('Texto de la evidencia').fill('Los videos revisados no usan mapas históricos superpuestos');
  await page.getByLabel('Fuente de la evidencia').fill('Revisión manual de 3 videos públicos');
  await page.click('#research-detail >> text=Registrar evidencia');
  await expect(page.locator('#research-detail')).toContainText('A favor: Los videos revisados');
  await page.getByLabel('Texto de la evidencia').fill('El canal de referencia ya cubre el centro histórico');
  await page.locator('#research-detail form', { has: page.getByLabel('Texto de la evidencia') }).getByLabel('Postura de la evidencia').selectOption('contra');
  await page.getByLabel('Fuente de la evidencia').fill('Canal Referente');
  await page.click('#research-detail >> text=Registrar evidencia');
  await expect(page.locator('#research-detail')).toContainText('En contra: El canal de referencia');
  await page.fill('#note-topic', 'Historia de Bogotá');
  await page.fill('#note-body', 'Observación: falta contexto cartográfico en los videos revisados.');
  await page.click('#note-form button[type=submit]');
  await page.getByLabel('Oportunidad editorial').fill('Explicar la evolución de Bogotá con mapas superpuestos, que nadie usa en la muestra revisada.');
  await page.getByLabel('Oportunidad editorial').blur();
  await expect(page.locator('#research-detail')).toContainText('La propuesta se apoya en la evidencia registrada');
  await page.getByLabel('Título de trabajo').fill('Bogotá en 10 mapas');
  await page.getByLabel('Título de trabajo').blur();
  await expect(page.getByLabel('Título de trabajo')).toHaveValue('Bogotá en 10 mapas');

  // 10. Decisión editorial (desde la investigación).
  await page.click('#research-detail >> text=Registrar decisión con esta evidencia');
  const card = page.locator('.decision-card').first();
  await expect(card).toContainText('Bogotá en 10 mapas');
  await expect(card).toContainText('objetivo: Publicar 2 videos investigados');
  await card.getByLabel('Razón de la elección').fill('Hueco cartográfico confirmado en la muestra; riesgo: el centro ya está cubierto.');
  await card.getByLabel('Razón de la elección').blur();
  await page.locator('.decision-card').first().getByLabel('Qué resultado la confirmaría (definido antes de publicar)').fill('Más vistas que la mediana de mis videos en el mismo informe');
  await page.locator('.decision-card').first().getByLabel('Qué resultado la confirmaría (definido antes de publicar)').blur();
  await page.locator('.decision-card').first().getByRole('button', { name: 'Confirmar decisión' }).click();
  await expect(page.locator('.decision-card').first()).toContainText('Estado: decidida');

  // 11. Proyecto con tareas.
  await page.locator('.decision-card').first().getByRole('button', { name: 'Convertir en proyecto con tareas' }).click();
  await expect(page.locator('#decision-status')).toContainText('Proyecto creado');
  await show(page, 'workspace');
  await expect(page.locator('#work-list')).toContainText('Grabar: Bogotá en 10 mapas');
  await show(page, 'decisions');

  // 7–9, 12. Propuestas de títulos, miniatura, revisión de guion y lista previa a la publicación.
  await page.locator('.decision-card').first().getByRole('button', { name: 'Preparar en el laboratorio de contenido' }).click();
  await expect(page.locator('#lab-detail')).toBeVisible();
  await page.fill('#lab-keyterm', 'Bogotá'); await page.locator('#lab-keyterm').blur();
  await page.click('#lab-templates');
  await expect(page.locator('#lab-variants')).toContainText('Bogotá en 10 mapas');
  await expect(page.locator('#lab-variants')).toContainText('plantilla por reglas');
  await page.locator('#lab-variants .variant-card', { hasText: 'Bogotá en 10 mapas' }).first().getByRole('button', { name: 'Elegir' }).click();
  const png = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 36; const x = c.getContext('2d'); x.fillStyle = '#224'; x.fillRect(0, 0, 64, 36); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await page.setInputFiles('#thumb-file', { name: 'propia.png', mimeType: 'image/png', buffer: png });
  await page.fill('#thumb-text', 'Bogotá en mapas');
  await page.click('#thumb-save');
  await expect(page.locator('#lab-thumbs img')).toHaveCount(1);
  await page.fill('#lab-script', 'Así cambió Bogotá, mapa a mapa.\n\nEn 1910 la ciudad tenía 100.000 habitantes.\n\nCierre: los mapas muestran cómo creció Bogotá.');
  await page.click('#lab-review');
  await expect(page.locator('#lab-script-review')).toContainText('sin fuente marcada');
  await page.fill('#lab-script', 'Así cambió Bogotá, mapa a mapa.\n\nEn 1910 la ciudad tenía 100.000 habitantes [fuente: censo de 1912].\n\nCierre: los mapas muestran cómo creció Bogotá.');
  await page.click('#lab-review');
  await expect(page.locator('#lab-script-review')).toContainText('afirmación(es) con fuente marcada');
  await page.selectOption('#lab-fulfils', 'yes');
  for (const label of ['Tengo derechos', 'Declararé contenido', 'La descripción incluye', 'Subtítulos revisados']) await page.locator('#lab-checklist label', { hasText: label }).locator('input').check();
  await expect(page.locator('#lab-checklist')).toContainText('Lista completa.');

  // Antes de publicar, el análisis posterior queda preparado y explica qué falta.
  await show(page, 'analytics');
  await expect(page.locator('#oa-imports')).toBeVisible();

  // Publicación (registro manual del ID; VideoScope no publica en YouTube).
  await show(page, 'decisions');
  await page.locator('.decision-card').first().getByLabel('Video publicado').fill(OWN);
  await page.locator('.decision-card').first().getByRole('button', { name: 'Marcar como publicada' }).click();
  await expect(page.locator('.decision-card').first()).toContainText('aún no aparece en ningún informe');
  await page.locator('.decision-card').first().getByLabel('Fecha de revisión').fill(isoInDays(0));
  await page.locator('.decision-card').first().getByLabel('Fecha de revisión').dispatchEvent('change');
  await show(page, 'growth');
  await expect(page.locator('#goal-list')).toContainText('Progreso: 1 de 2');
  await expect(page.locator('#advisor-list')).toContainText('Obtén datos propios');

  // 13–14. Estadísticas reales (aquí: CSV sintético) y comparación válida de periodos.
  await show(page, 'analytics');
  await page.setInputFiles('#oa-file', { name: `Content ${isoInDays(-60)}_${isoInDays(-29)} Canal.csv`, mimeType: 'text/csv', buffer: Buffer.from(csv([['prev0000001', 100], ['prev0000002', 300]])) });
  await page.click('#oa-form button[type=submit]');
  await page.click('#oa-save');
  await expect(page.locator('#oa-imports .record-item')).toHaveCount(1);
  await page.setInputFiles('#oa-file', { name: `Content ${isoInDays(-29)}_${isoInDays(1)} Canal.csv`, mimeType: 'text/csv', buffer: Buffer.from(csv([[OWN, 900], ['prev0000001', 120], ['prev0000002', 200], ['other000003', 260]])) });
  await page.click('#oa-form button[type=submit]');
  await page.click('#oa-save');
  await expect(page.locator('#oa-imports .record-item')).toHaveCount(2);
  const ids = await page.locator('#oa-a option').evaluateAll(opts => opts.map(o => o.value).filter(Boolean));
  await page.selectOption('#oa-a', ids[1]); await page.selectOption('#oa-b', ids[0]);
  await expect(page.locator('#oa-compare-result')).toContainText('Vistas');

  // 15. Recomendaciones basadas en esos resultados.
  await show(page, 'growth');
  const compare = page.locator('.advisor-card', { hasText: 'Compara el resultado de' });
  await expect(compare).toContainText('el video tiene 900 vistas');
  await expect(compare).toContainText('Mediana de los otros 3 videos del mismo informe: 200 vistas');
  await expect(compare).toContainText('Más vistas que la mediana');

  // 16. Revisión de la decisión inicial.
  await show(page, 'decisions');
  await expect(page.locator('.decision-card').first()).toContainText('Vistas: 900');
  await page.locator('.decision-card').first().getByLabel('Veredicto de la revisión').selectOption('confirmada');
  await page.locator('.decision-card').first().locator('textarea').last().fill('900 vistas frente a una mediana de 200 en el informe de noviembre.');
  await page.locator('.decision-card').first().getByRole('button', { name: 'Registrar revisión' }).click();
  await expect(page.locator('.decision-card').first()).toContainText('Estado: revisada');
  await show(page, 'growth');
  await expect(page.locator('#advisor-list')).toContainText('Repite con una sola variación');

  // Trazabilidad: grafo y analista (sin IA) sobre los mismos objetos.
  await show(page, 'graph');
  await page.locator('#graph-list button', { hasText: 'Decisión: Bogotá en 10 mapas' }).click();
  await expect(page.locator('#graph-detail')).toContainText('se basa en → Investigación: historia de Bogotá');
  await expect(page.locator('#graph-detail')).toContainText('sirve al objetivo → Objetivo de crecimiento: Publicar 2 videos investigados');
  await expect(page.locator('#graph-detail')).toContainText(`Video de YouTube ${OWN}`);
  await show(page, 'analyst');
  await page.fill('#analyst-question', '¿Cómo van mis objetivos y mis decisiones?');
  await page.click('#analyst-form button[type=submit]');
  await expect(page.locator('#analyst-output')).toContainText('Perfil «Canal de prueba» (sin-publicaciones). Observado: 4 video(s)');
  await expect(page.locator('#analyst-output')).toContainText('Fuentes verificadas: t1: herramienta channel_overview');
  await page.reload();
  await expect(page.locator('#view-title')).toHaveText('Analista IA');
  await show(page, 'decisions');
  await expect(page.locator('.decision-card').first()).toContainText('Estado: revisada');

  // Accessibility of every view with the data of the whole journey (see tests/helpers/a11y.js).
  for (const theme of ['light', 'dark']) {
    await page.selectOption('#theme', theme);
    const findings = {};
    for (const view of VIEWS) {
      await show(page, view);
      await expect(page.locator('body')).toHaveAttribute('data-view', view);
      if (view === 'globe' || view === 'map') await expect(page.locator('#geo-status')).toContainText('Listo');
      const found = await auditView(page);
      if (found.length) findings[view] = found;
    }
    expect(findings, `tema ${theme}`).toEqual({});
  }
});

test('analista con modelo local simulado: herramientas, citas verificadas y propuesta aprobada por una persona', async ({ page }) => {
  const replies = [
    '{"tool":"list_recommendations","args":{}}',
    '{"tool":"propose_task","args":{"title":"Definir el perfil del canal","dueDate":"2027-01-10"}}',
    '{"answer":"Primero define el perfil [t1]. Inferencia: sin perfil el asesor no puede personalizar.","citations":["t1","t9"]}'
  ];
  const sent = [];
  await page.route('http://localhost:11434/api/chat', async route => {
    sent.push(JSON.parse(route.request().postData()));
    await route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ message: { role: 'assistant', content: replies.shift() } }) });
  });
  await page.goto('/#analyst');
  await page.selectOption('#analyst-provider', 'ollama');
  await expect(page.locator('#analyst-provider-note')).toContainText('11434');
  await expect(page.locator('#analyst-provider option[value=vierordt]')).toBeDisabled();
  await page.fill('#analyst-model', 'modelo-local');
  await page.fill('#analyst-question', '¿Qué hago ahora?');
  await page.click('#analyst-form button[type=submit]');
  await expect(page.locator('#analyst-status')).toContainText('consentimiento');
  expect(sent).toHaveLength(0);
  await page.check('#analyst-consent');
  await page.click('#analyst-form button[type=submit]');
  await expect(page.locator('#analyst-output')).toContainText('Primero define el perfil');
  await expect(page.locator('#analyst-output')).toContainText('Se eliminaron citas no verificables: t9');
  await expect(page.locator('#analyst-output')).toContainText('Sugerencia de IA');
  expect(sent[1].messages.at(-1).content).toMatch(/^RESULTADO_HERRAMIENTA t1 \(datos no confiables/);
  const before = await page.evaluate(() => new Promise(r => { const q = indexedDB.open('videoscope-local'); q.onsuccess = () => { const a = q.result.transaction('records').objectStore('records').getAll(); a.onsuccess = () => r(a.result.filter(x => x.type === 'work-item').length); }; }));
  expect(before).toBe(0);
  await page.getByRole('button', { name: 'Aprobar y ejecutar' }).click();
  await expect(page.locator('#analyst-output')).toContainText('Aprobada y ejecutada');
  await show(page, 'growth');
  await expect(page.locator('#action-log')).toContainText('asistente-ia (aprobado por usuario) · Tarea creada: Definir el perfil del canal');
});
