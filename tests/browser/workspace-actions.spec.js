import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Studio, newsroom, notes and backup restore through the action layer. Synthetic local data only.
const rss = '<rss version="2.0"><channel><title>Fuente local</title><item><title>Noticia de prueba local</title><link>https://example.org/noticia/1</link><description>Resumen.</description></item></channel></rss>';

/**
 * Clicks and answers the confirmation dialog it opens, and only then continues: registering the next
 * handler before this dialog has been delivered would let two handlers answer the same dialog.
 */
async function answerDialog(page, action, accept) {
  const answered = new Promise(resolve => page.once('dialog', async dialog => {
    const message = dialog.message();
    await (accept ? dialog.accept() : dialog.dismiss());
    resolve(message);
  }));
  await action();
  return answered;
}

const auditLog = page => page.evaluate(() => new Promise(resolve => {
  const req = indexedDB.open('videoscope-local');
  req.onsuccess = () => {
    const all = req.result.transaction('records').objectStore('records').getAll();
    all.onsuccess = () => resolve(all.result.filter(r => r.type === 'action-log').sort((a, b) => a.at.localeCompare(b.at) || 0).map(r => ({ action: r.action, actor: r.actor, summary: r.summary })));
  };
}));

test('estudio: crear, borrar con confirmación (cancelable) y desvincular al borrar un proyecto; todo queda auditado', async ({ page }) => {
  await page.goto('/#workspace');
  await expect(page.locator('#workspace-status')).toContainText('Almacenamiento local listo');
  await page.fill('#project-title', 'Serie documental');
  await page.click('#project-form button[type=submit]');
  await expect(page.locator('#projects-list')).toContainText('Serie documental');

  // Without content the action refuses and says why (it used to do nothing).
  await page.fill('#work-title', 'Guion piloto');
  await page.click('#work-form button[type=submit]');
  await expect(page.locator('#workspace-status')).toHaveText('El elemento necesita título y contenido.');
  await page.selectOption('#work-project', { label: 'Serie documental' });
  await page.fill('#work-body', 'Escena de apertura');
  await page.click('#work-form button[type=submit]');
  await expect(page.locator('#work-list .kanban-card')).toHaveCount(1);
  await expect(page.locator('#work-list .kanban-card')).toContainText('Serie documental');

  // Cancelling the dialog keeps the item; accepting deletes it.
  { const message = await answerDialog(page, () => page.locator('#work-list').getByRole('button', { name: 'Eliminar Guion piloto' }).click(), false); expect(message).toContain('«Guion piloto»'); }
  await expect(page.locator('#work-list .kanban-card')).toHaveCount(1);

  await page.fill('#work-title', 'Investigar archivo');
  await page.selectOption('#work-project', { label: 'Serie documental' });
  await page.fill('#work-body', 'Hemeroteca');
  await page.click('#work-form button[type=submit]');
  await expect(page.locator('#work-list .kanban-card')).toHaveCount(2);
  await answerDialog(page, () => page.locator('#work-list').getByRole('button', { name: 'Eliminar Investigar archivo' }).click(), true);
  await expect(page.locator('#work-list .kanban-card')).toHaveCount(1);
  await expect(page.locator('#workspace-status')).toContainText('registro de acciones');

  // Deleting the project keeps its items, without the link.
  { const message = await answerDialog(page, () => page.locator('#projects-list').getByRole('button', { name: 'Eliminar Serie documental' }).click(), true); expect(message).toContain('no se borran'); }
  await expect(page.locator('#projects-list')).toContainText('Crea un proyecto para empezar.');
  await expect(page.locator('#work-list .kanban-card')).toHaveCount(1);
  await expect(page.locator('#work-list .kanban-card')).not.toContainText('Serie documental');

  expect((await auditLog(page)).map(e => e.action)).toEqual(['project.create', 'work-item.create', 'work-item.create', 'object.delete', 'project.delete']);
  await page.goto('/#growth');
  await page.locator('summary', { hasText: 'Registro de acciones (auditoría)' }).click();
  await expect(page.locator('#action-log')).toContainText('Proyecto borrado: «Serie documental» (1 elemento(s) quedan sin proyecto)');
  await expect(page.locator('#action-log')).toContainText('Borrado (work-item): Investigar archivo');
});

test('fichas editoriales: dos cambios seguidos se conservan y las fuentes duplicadas se rechazan', async ({ page }) => {
  await page.goto('/#workspace');
  await page.locator('#feed-file').setInputFiles({ name: 'local.rss', mimeType: 'application/rss+xml', buffer: Buffer.from(rss) });
  await page.locator('#feed-file-form button[type=submit]').click();
  await page.locator('#feed-results .feed-item').getByRole('button', { name: 'Crear ficha editorial' }).click();
  const card = page.locator('#editorial-items .editorial-card');
  await expect(card).toHaveCount(1);
  await expect(page.locator('#feed-results .feed-item').getByRole('button', { name: 'Ya está en fichas' })).toBeDisabled();
  // Both checkboxes belong to the same card on screen; before, the second save restored the first field.
  await card.getByLabel('Leída').check();
  await card.getByLabel('Incluir en emisión').check();
  await expect(page.locator('#home-selected-count')).toContainText('1');
  await page.reload();
  await expect(card.getByLabel('Leída')).toBeChecked();
  await expect(card.getByLabel('Incluir en emisión')).toBeChecked();

  await page.fill('#directory-name', 'Radio');
  await page.fill('#directory-url', 'https://radio.example/feed.xml');
  await page.click('#source-directory-form button[type=submit]');
  await expect(page.locator('#source-directory')).toContainText('Radio');
  await page.fill('#directory-name', 'Radio otra vez');
  await page.fill('#directory-url', 'https://radio.example/feed.xml');
  await page.click('#source-directory-form button[type=submit]');
  await expect(page.locator('#feed-status')).toHaveText('Esa fuente ya está en tu directorio.');
  await page.locator('#source-directory').getByRole('button', { name: 'Pausar' }).click();
  await expect(page.locator('#source-directory')).toContainText('Pausada');

  expect((await auditLog(page)).map(e => e.action)).toEqual(['editorial-item.create', 'editorial-item.update', 'editorial-item.update', 'news-source.create', 'news-source.set-active']);
});

test('bitácora: guardar una nota no borra la evidencia a medio escribir de la investigación', async ({ page }) => {
  await page.goto('/#research');
  await page.fill('#research-topic', 'Tranvías de Medellín');
  await page.click('#research-form button[type=submit]');
  await expect(page.getByLabel('Texto de la evidencia')).toBeVisible();
  await page.getByLabel('Texto de la evidencia').fill('Observación a medias');
  await page.fill('#note-topic', 'Tranvías');
  await page.fill('#note-body', 'Buscar planos de 1921');
  await page.click('#note-form button[type=submit]');
  await expect(page.locator('#note-status')).toHaveText('Nota guardada en este dispositivo.');
  await expect(page.locator('#notes')).toContainText('Buscar planos de 1921');
  await expect(page.getByLabel('Texto de la evidencia')).toHaveValue('Observación a medias');

  await answerDialog(page, () => page.locator('#notes').getByRole('button', { name: 'Eliminar Tranvías' }).click(), false);
  await expect(page.locator('#notes')).toContainText('Buscar planos de 1921');
  await answerDialog(page, () => page.locator('#notes').getByRole('button', { name: 'Eliminar Tranvías' }).click(), true);
  await expect(page.locator('#notes')).toContainText('Aún no hay notas.');
  await expect(page.locator('#note-status')).toContainText('registro de acciones');
});

test('restaurar un respaldo reemplaza los registros y anota la restauración', async ({ page }) => {
  await page.goto('/#workspace');
  await page.fill('#project-title', 'Proyecto anterior');
  await page.click('#project-form button[type=submit]');
  await expect(page.locator('#projects-list')).toContainText('Proyecto anterior');
  const at = '2026-12-01T09:00:00.000Z';
  const backup = { format: 'videoscope-workspace', version: 1, exportedAt: at, records: [
    { id: 'p1', type: 'project', title: 'Proyecto restaurado', body: '', createdAt: at, updatedAt: at },
    { id: 'l1', type: 'action-log', title: 'Crear proyecto', action: 'project.create', actor: 'usuario', approvedBy: '', proposalId: '', summary: 'Proyecto creado: «Proyecto restaurado»', targetId: 'p1', at, updatedAt: at }] };
  await page.setInputFiles('#backup-file', { name: 'r.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.check('#backup-replace-confirm');
  await answerDialog(page, () => page.click('#backup-import'), true);
  await expect(page.locator('#backup-status')).toContainText('Respaldo restaurado: 2 registros');
  await expect(page.locator('#projects-list')).toContainText('Proyecto restaurado');
  await expect(page.locator('#projects-list')).not.toContainText('Proyecto anterior');
  const log = await auditLog(page);
  expect(log.map(e => e.action)).toEqual(['project.create', 'backup.restore']);
  expect(log[1].summary).toBe('Respaldo restaurado: 2 registros sustituyen a 2');
});

test('investigación: cada cambio queda auditado, el formulario no se duplica y borrar pide confirmación', async ({ page }) => {
  await page.goto('/#research');
  await page.fill('#research-topic', 'Puentes de Bogotá');
  await page.click('#research-form button[type=submit]');
  const detail = page.locator('#research-detail');
  await detail.getByLabel('Nuevo término').fill('puente');
  await detail.getByRole('button', { name: 'Añadir', exact: true }).click();
  await expect(detail).toContainText('puente · propio');
  await detail.getByLabel('Nuevo término').fill('puente');
  await detail.getByRole('button', { name: 'Añadir', exact: true }).click();
  await expect(page.locator('#research-status')).toHaveText('Ya está en la investigación.');
  await detail.getByLabel('Texto de la evidencia').fill('Ningún video muestra el puente de 1905');
  await page.locator('#research-detail form', { has: page.getByLabel('Texto de la evidencia') }).getByRole('button', { name: 'Registrar evidencia' }).click();
  await expect(detail).toContainText('A favor: Ningún video muestra el puente de 1905');
  await detail.getByLabel('Oportunidad editorial').fill('Comparar fotos de archivo');
  await detail.getByLabel('Estado de la investigación').selectOption('propuesta');
  await expect(detail.getByLabel('Estado de la investigación')).toHaveValue('propuesta');
  // Several actions in a row, each followed by two renders: the form must appear once.
  await expect(detail.getByLabel('Título de trabajo')).toHaveCount(1);
  await expect(detail.getByLabel('Oportunidad editorial')).toHaveValue('Comparar fotos de archivo');
  await detail.locator('.record-item', { hasText: 'Ningún video muestra' }).getByRole('button', { name: 'Quitar' }).click();
  await expect(detail).not.toContainText('A favor: Ningún video muestra');

  { const message = await answerDialog(page, () => detail.getByRole('button', { name: 'Borrar investigación' }).click(), false); expect(message).toContain('«Puentes de Bogotá»'); }
  await expect(detail).toBeVisible();
  await answerDialog(page, () => detail.getByRole('button', { name: 'Borrar investigación' }).click(), true);
  await expect(page.locator('#research-status')).toContainText('Investigación borrada');
  await expect(detail).toBeHidden();

  const log = await auditLog(page);
  expect(log.map(e => e.action)).toEqual(['research.create', 'research.add', 'research.add-evidence', 'research.edit', 'research.edit', 'research.remove', 'object.delete']);
  expect(log[5].summary).toBe('«Puentes de Bogotá»: evidencia quitada: Ningún video muestra el puente de 1905');
});

test('decisiones: confirmar exige el marco completo, los campos se guardan sin borrar lo que se escribe y borrar pide confirmación', async ({ page }) => {
  await page.goto('/#decisions');
  await page.fill('#decision-title', 'Serie de tranvías');
  await page.fill('#decision-question', '¿Hacemos la serie?');
  await page.click('#decision-form button[type=submit]');
  const card = page.locator('#decision-list .decision-card');
  await expect(card).toHaveCount(1);
  await card.getByRole('button', { name: 'Confirmar decisión' }).click();
  await expect(page.locator('#decision-status')).toHaveText('Para confirmar falta: al menos dos opciones, la opción elegida, la razón.');
  for (const text of ['Cuatro episodios', 'No por ahora']) {
    await card.getByLabel('Nueva opción').fill(text);
    await card.getByRole('button', { name: 'Añadir opción' }).click();
    await expect(card.locator('.decision-options')).toContainText(text);
  }
  await card.getByLabel('Opción elegida').selectOption({ label: 'Cuatro episodios' });
  await expect.poll(async () => (await auditLog(page)).length).toBe(4);
  // The reason saves when leaving the field; what is typed next must survive that save.
  await card.getByLabel('Razón de la elección').fill('Hay un hueco claro');
  await card.getByLabel('Responsable').click();
  // Wait until the reason is saved (create, 2 options, choice, reason), then type: a re-render now would lose focus.
  await expect.poll(async () => (await auditLog(page)).length).toBe(5);
  await page.keyboard.type('Dirección');
  await expect(card.getByLabel('Responsable')).toBeFocused();
  await expect(card.getByLabel('Responsable')).toHaveValue('Dirección');
  await card.getByRole('button', { name: 'Confirmar decisión' }).click();
  await expect(card).toContainText('Estado: decidida');
  await expect(card.getByLabel('Responsable')).toHaveValue('Dirección');

  await answerDialog(page, () => card.getByRole('button', { name: 'Borrar', exact: true }).click(), false);
  await expect(card).toHaveCount(1);
  { const message = await answerDialog(page, () => card.getByRole('button', { name: 'Borrar', exact: true }).click(), true); expect(message).toContain('«Serie de tranvías»'); }
  await expect(page.locator('#decision-list')).toContainText('Sin decisiones en esta vista');

  expect((await auditLog(page)).map(e => e.action)).toEqual(['decision.create', 'decision.add-option', 'decision.add-option', 'decision.edit', 'decision.edit', 'decision.edit', 'decision.confirm', 'object.delete']);
});

test('laboratorio: variantes y notas auditadas sin perder lo que se escribe; borrar la ficha pide confirmación', async ({ page }) => {
  await page.goto('/#title-lab');
  await page.fill('#lab-title', 'Episodio de puentes');
  await page.click('#lab-form button[type=submit]');
  await expect(page.locator('#lab-status')).toHaveText('Ficha creada.');
  await page.fill('#lab-variant', 'Los puentes de Bogotá en 1905');
  await page.click('#lab-variant-form button');
  const card = page.locator('#lab-variants .variant-card');
  await expect(card).toHaveCount(1);
  await card.getByRole('button', { name: 'Elegir' }).click();
  await expect(card.getByRole('button', { name: 'Elegida' })).toBeVisible();
  await card.getByLabel('Nota de la variante').fill('Fecha concreta');
  await card.getByLabel('Resultado posterior').click();
  // create, add variant, choose, note.
  await expect.poll(async () => (await auditLog(page)).length).toBe(4);
  await page.keyboard.type('Sin datos aún');
  await expect(card.getByLabel('Resultado posterior')).toBeFocused();
  await expect(card.getByLabel('Resultado posterior')).toHaveValue('Sin datos aún');
  await page.locator('#lab-checklist').getByLabel('Subtítulos revisados').check();
  await expect.poll(async () => (await auditLog(page)).length).toBe(6);

  await answerDialog(page, () => page.click('#lab-delete'), false);
  await expect(page.locator('#lab-detail')).toBeVisible();
  { const message = await answerDialog(page, () => page.click('#lab-delete'), true); expect(message).toContain('«Episodio de puentes»'); }
  await expect(page.locator('#lab-status')).toContainText('Ficha borrada');
  await expect(page.locator('#lab-detail')).toBeHidden();
  const log = await auditLog(page);
  expect(log.map(e => e.action)).toEqual(['lab.create', 'lab.add-variants', 'lab.choose-variant', 'lab.annotate', 'lab.annotate', 'lab.set-check', 'object.delete']);
  expect(log[5].summary).toBe('«Episodio de puentes»: hecho: Subtítulos revisados');
});

test('respaldo cifrado: frase repetida, archivo ilegible sin ella, frase incorrecta sin cambios y restauración anotada', async ({ page }) => {
  const dialogs = [];
  page.on('dialog', dialog => dialogs.push(dialog.message()));
  await page.goto('/#workspace');
  await page.fill('#project-title', 'Proyecto cifrado');
  await page.click('#project-form button[type=submit]');
  await expect(page.locator('#projects-list')).toContainText('Proyecto cifrado');

  await expect(page.locator('#backup-encrypt-fields')).toBeHidden();
  await page.check('#backup-encrypt');
  await expect(page.locator('#backup-encrypt-fields')).toBeVisible();
  await expect(page.locator('#backup-export')).toHaveText('Descargar respaldo cifrado');
  await page.fill('#backup-pass', 'corta');
  await page.fill('#backup-pass-confirm', 'corta');
  await page.click('#backup-export');
  await expect(page.locator('#backup-status')).toContainText('al menos 12 caracteres');
  await expect(page.locator('#backup-pass')).toBeFocused();
  const pass = 'FAKE frase de prueba para el navegador';
  await page.fill('#backup-pass', pass);
  await page.fill('#backup-pass-confirm', `${pass}!`);
  await page.click('#backup-export');
  await expect(page.locator('#backup-status')).toHaveText('Las dos frases no coinciden.');

  await page.fill('#backup-pass', pass);
  await page.fill('#backup-pass-confirm', pass);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#backup-export')]);
  expect(download.suggestedFilename()).toMatch(/^videoscope-respaldo-\d{4}-\d{2}-\d{2}-cifrado\.json$/);
  const file = readFileSync(await download.path());
  const envelope = JSON.parse(file.toString('utf8'));
  expect(envelope).toMatchObject({ format: 'videoscope-workspace-encrypted', kdf: 'PBKDF2-SHA-256', iterations: 600000, cipher: 'AES-256-GCM' });
  expect(file.toString('utf8')).not.toContain('Proyecto cifrado');
  await expect(page.locator('#backup-status')).toContainText('Respaldo cifrado descargado');
  await expect(page.locator('#backup-pass')).toHaveValue('');
  await expect(page.locator('#backup-pass-confirm')).toHaveValue('');

  await page.fill('#project-title', 'Proyecto posterior');
  await page.click('#project-form button[type=submit]');
  await expect(page.locator('#projects-list')).toContainText('Proyecto posterior');
  await page.setInputFiles('#backup-file', { name: 'cifrado.json', mimeType: 'application/json', buffer: file });
  await page.check('#backup-replace-confirm');
  await page.click('#backup-import');
  await expect(page.locator('#backup-status')).toContainText('Este respaldo está cifrado');
  await expect(page.locator('#backup-status')).toContainText('Tus registros actuales siguen intactos.');
  await expect(page.locator('#backup-import-pass')).toBeFocused();
  await page.fill('#backup-import-pass', 'FAKE frase equivocada larga');
  await page.click('#backup-import');
  await expect(page.locator('#backup-status')).toContainText('la frase no es correcta', { timeout: 15000 });
  await expect(page.locator('#backup-import-pass')).toHaveValue('');
  expect(dialogs).toEqual([]);
  await expect(page.locator('#projects-list')).toContainText('Proyecto posterior');

  await page.fill('#backup-import-pass', pass);
  const message = await answerDialog(page, () => page.click('#backup-import'), true);
  expect(message).toContain('registros del archivo');
  await expect(page.locator('#backup-status')).toContainText('Respaldo cifrado restaurado', { timeout: 15000 });
  await expect(page.locator('#projects-list')).toContainText('Proyecto cifrado');
  await expect(page.locator('#projects-list')).not.toContainText('Proyecto posterior');
  await expect(page.locator('#backup-import-pass')).toHaveValue('');
  expect((await auditLog(page)).at(-1).action).toBe('backup.restore');
});
