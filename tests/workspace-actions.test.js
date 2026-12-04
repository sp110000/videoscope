// Studio, newsroom, notes, reference channels and backup restore through the action layer.
// Synthetic records only; nothing here touches a browser or the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { ACTION_TYPES, ACTORS, MAX_DOCUMENT_BYTES, checkAction, httpsUrl, runAction } from '../docs/js/actions.js';
import { createBackup, validateBackup } from '../docs/js/backup.js';
import { concerns } from '../docs/js/action-runner.js';

const NOW = '2026-12-04T10:00:00.000Z';
const CH = 'UC' + 'a'.repeat(22);

function memoryStore(initial = []) {
  const map = new Map(initial.map(r => [r.id, r]));
  let n = 0;
  const ctx = (extra = {}) => ({
    actor: ACTORS.user, now: NOW, today: '2026-12-04', newId: () => `id${++n}`,
    get: id => map.get(id), list: type => [...map.values()].filter(r => !type || r.type === type),
    store: {
      save: async r => { map.set(r.id, { ...r, updatedAt: NOW }); },
      remove: async id => { map.delete(id); },
      replaceAll: async records => { map.clear(); for (const r of records) map.set(r.id, r); }
    },
    ...extra
  });
  const logs = () => [...map.values()].filter(r => r.type === 'action-log');
  return { map, ctx, logs };
}

test('httpsUrl: HTTPS sin credenciales; un feed además sin parámetros ni fragmento', () => {
  assert.equal(httpsUrl(' https://example.org/a '), 'https://example.org/a');
  assert.equal(httpsUrl('https://example.org'), 'https://example.org/');
  assert.equal(httpsUrl('http://example.org/'), '');
  assert.equal(httpsUrl('https://user:pw@example.org/'), '');
  assert.equal(httpsUrl('javascript:alert(1)'), '');
  assert.equal(httpsUrl('https://example.org/feed?x=1'), 'https://example.org/feed?x=1');
  assert.equal(httpsUrl('https://example.org/feed?x=1', { feed: true }), '');
  assert.equal(httpsUrl('https://example.org/feed#a', { feed: true }), '');
});

test('estudio: proyecto y elemento de producción validados, con proyecto resuelto y auditoría', async () => {
  const { map, ctx, logs } = memoryStore();
  assert.match(checkAction('project.create', { title: '  ' }, ctx()).failures.join(' '), /nombre/);
  const { saved: [project] } = await runAction('project.create', { title: ' Serie documental ', body: 'Historia local' }, ctx());
  assert.equal(project.title, 'Serie documental');
  const bad = checkAction('work-item.create', { title: 'Guion', body: '', kind: 'otro', status: 'Hecho', dueDate: '04/12/2026', projectId: 'nope' }, ctx());
  assert.equal(bad.failures.length, 5);
  const { saved: [item], log } = await runAction('work-item.create', { title: 'Guion 1', body: 'Escena', kind: 'script', status: 'Guion', dueDate: '2026-12-20', projectId: project.id }, ctx());
  assert.equal(item.projectName, 'Serie documental');
  assert.equal(item.kind, 'script');
  assert.equal(log.action, 'work-item.create');
  assert.equal(log.targetId, item.id);
  assert.equal(logs().length, 2);
  assert.ok(map.has(item.id));
});

test('borrar un proyecto es sensible y sólo desvincula sus elementos', async () => {
  const { map, ctx } = memoryStore([
    { id: 'p', type: 'project', title: 'Proyecto' },
    { id: 'w', type: 'work-item', title: 'Tarea', projectId: 'p', projectName: 'Proyecto' },
    { id: 's', type: 'source', title: 'Libro', projectId: 'p', projectName: 'Proyecto' },
    { id: 'e', type: 'editorial-item', title: 'Ficha', projectId: 'p', projectName: 'Proyecto' },
    { id: 'o', type: 'work-item', title: 'Otra', projectId: 'q', projectName: 'Otro' }
  ]);
  await assert.rejects(runAction('project.delete', { id: 'p' }, ctx()), /confirmación/);
  assert.ok(map.has('p'));
  assert.match(checkAction('project.delete', { id: 'w' }, ctx({ confirmed: true })).failures.join(' '), /no existe/);
  const { log, types } = await runAction('project.delete', { id: 'p' }, ctx({ confirmed: true }));
  assert.deepEqual(types.sort(), ['editorial-item', 'project', 'source', 'work-item']);
  assert.ok(!map.has('p'));
  for (const id of ['w', 's', 'e']) assert.deepEqual([map.get(id).projectId, map.get(id).projectName], ['', '']);
  assert.equal(map.get('o').projectId, 'q');
  assert.match(log.summary, /3 elemento\(s\) quedan sin proyecto/);
});

test('biblioteca: URL opcional pero HTTPS; documento hasta 15 MB', async () => {
  const { ctx } = memoryStore();
  assert.match(checkAction('library-source.create', { title: 'Artículo', url: 'http://example.org' }, ctx()).failures.join(' '), /HTTPS/);
  const { saved: [source] } = await runAction('library-source.create', { title: 'Libro', url: '', body: 'Cap. 3' }, ctx());
  assert.equal(source.url, '');
  assert.equal(source.subtype, undefined);
  assert.match(checkAction('document.store', { title: 'Entrevista' }, ctx()).failures.join(' '), /Elige un archivo/);
  const big = { size: MAX_DOCUMENT_BYTES + 1, name: 'x.pdf', type: 'application/pdf' };
  Object.setPrototypeOf(big, Blob.prototype);
  assert.match(checkAction('document.store', { title: 'Grande', file: big }, ctx()).failures.join(' '), /15 MB/);
  const file = new File(['hola'], 'entrevista.txt', { type: 'text/plain' });
  const { saved: [doc], log } = await runAction('document.store', { title: 'Entrevista 1987', file }, ctx());
  assert.equal(doc.fileName, 'entrevista.txt');
  assert.equal(doc.mimeType, 'text/plain');
  assert.equal(doc.blob, file);
  assert.match(log.summary, /1 KB/);
});

test('redacción: fuentes sin duplicados, OPML pausado y deduplicado, activar y pausar', async () => {
  const { map, ctx, logs } = memoryStore();
  assert.match(checkAction('news-source.create', { title: 'Radio', url: 'https://radio.example/feed?x=1' }, ctx()).failures.join(' '), /parámetros/);
  const { saved: [radio] } = await runAction('news-source.create', { title: 'Radio', url: 'https://radio.example/feed.xml', category: 'Actualidad' }, ctx());
  assert.equal(radio.subtype, 'news');
  assert.equal(radio.active, true);
  assert.match(checkAction('news-source.create', { title: 'Otra', url: 'https://radio.example/feed.xml' }, ctx()).failures.join(' '), /ya está/);

  const sources = [{ title: 'Radio', url: 'https://radio.example/feed.xml' }, { title: 'Diario', url: 'https://diario.example/rss' }, { title: 'Diario bis', url: 'https://diario.example/rss' }];
  const { saved, log } = await runAction('news-source.import', { sources }, ctx());
  assert.deepEqual(saved.map(s => [s.title, s.active]), [['Diario', false]]);
  assert.equal(log.summary, '1 fuente(s) importadas desde OPML, pausadas');
  assert.match(checkAction('news-source.import', { sources: [{ title: 'Diario', url: 'https://diario.example/rss' }] }, ctx()).failures.join(' '), /ya están/);
  assert.deepEqual(checkAction('news-source.import', { sources: [] }, ctx()).failures, ['El archivo no contiene fuentes nuevas.']);

  await runAction('news-source.set-active', { id: saved[0].id, active: true }, ctx());
  assert.equal(map.get(saved[0].id).active, true);
  assert.match(checkAction('news-source.set-active', { id: radio.id, active: 'sí' }, ctx()).failures.join(' '), /activa o pausada/);
  assert.equal(logs().length, 3);
});

test('fichas editoriales: sin duplicados y dos ediciones seguidas no se pisan', async () => {
  const { map, ctx } = memoryStore([{ id: 'p', type: 'project', title: 'Noticiero' }]);
  const news = { title: 'Noticia', canonicalUrl: 'https://example.org/n/1', sourceName: 'Fuente', projectId: 'borrado' };
  const { saved: [card] } = await runAction('editorial-item.create', news, ctx());
  // The project of a source deleted since then is dropped instead of leaving a dangling link.
  assert.deepEqual([card.projectId, card.readState, card.selectedForEmission, card.notes], ['', 'unread', false, '']);
  assert.match(checkAction('editorial-item.create', news, ctx()).failures.join(' '), /Ya hay una ficha/);
  assert.match(checkAction('editorial-item.create', { ...news, canonicalUrl: 'http://example.org/n/2' }, ctx()).failures.join(' '), /HTTPS/);

  // Both edits start from the same card on screen; each only carries its own change.
  await runAction('editorial-item.update', { id: card.id, readState: 'read' }, ctx());
  await runAction('editorial-item.update', { id: card.id, selectedForEmission: true }, ctx());
  const { log } = await runAction('editorial-item.update', { id: card.id, notes: '  Abrir con esta  ', projectId: 'p' }, ctx());
  const stored = map.get(card.id);
  assert.deepEqual([stored.readState, stored.selectedForEmission, stored.notes, stored.projectName], ['read', true, 'Abrir con esta', 'Noticiero']);
  assert.equal(log.summary, 'Ficha «Noticia»: notas editadas, proyecto «Noticiero»');
  const bad = checkAction('editorial-item.update', { id: card.id, readState: 'x', selectedForEmission: 'sí', notes: 'n'.repeat(3001), projectId: 'nope' }, ctx());
  assert.equal(bad.failures.length, 4);
  assert.match(checkAction('editorial-item.update', { id: card.id }, ctx()).failures.join(' '), /ningún cambio/);
});

test('canales de referencia: un registro por canal, sin el nombre de YouTube', async () => {
  const { map, ctx } = memoryStore();
  assert.match(checkAction('reference-channel.save', { channelId: 'UCcorto' }, ctx()).failures.join(' '), /no es válido/);
  const first = await runAction('reference-channel.save', { channelId: CH, group: 'Historia', note: 'Formatos largos' }, ctx());
  assert.equal(first.log.summary, `Canal de referencia ${CH} añadido (grupo «Historia»)`);
  const again = await runAction('reference-channel.save', { channelId: CH }, ctx());
  assert.equal(again.saved[0].id, first.saved[0].id);
  assert.deepEqual([again.saved[0].group, again.saved[0].notes, again.saved[0].title], ['Historia', 'Formatos largos', '']);
  assert.match(again.log.summary, /actualizado/);
  assert.equal([...map.values()].filter(r => r.type === 'reference-channel').length, 1);
});

test('notas de la bitácora y borrados: confirmación obligatoria y resumen legible', async () => {
  const { map, ctx } = memoryStore([{ id: 'r', type: 'reference-channel', channelId: CH, title: '' }]);
  const { saved: [note] } = await runAction('observation.create', { title: 'Tema', body: 'Pregunta abierta' }, ctx());
  assert.equal(note.type, 'editorial-note');
  await assert.rejects(runAction('object.delete', { id: note.id }, ctx()), /confirmación/);
  const { log } = await runAction('object.delete', { id: 'r' }, ctx({ confirmed: true }));
  assert.equal(log.summary, `Borrado (reference-channel): ${CH}`);
  assert.ok(!map.has('r'));
});

test('restaurar un respaldo es sensible, reemplaza todo y deja constancia después', async () => {
  const { map, ctx, logs } = memoryStore([{ id: 'viejo', type: 'project', title: 'Antiguo' }, { id: 'nota', type: 'editorial-note', title: 'N', body: 'b' }]);
  const records = [{ id: 'nuevo', type: 'project', title: 'Restaurado' }, { id: 'l0', type: 'action-log', title: 'Anterior', action: 'project.create', actor: 'usuario', summary: 's', at: NOW }];
  await assert.rejects(runAction('backup.restore', { records }, ctx()), /confirmación/);
  assert.ok(map.has('viejo'));
  assert.match(checkAction('backup.restore', { records: 'x' }, ctx({ confirmed: true })).failures.join(' '), /no es válido/);
  const result = await runAction('backup.restore', { records }, ctx({ confirmed: true }));
  assert.equal(result.replaced, 2);
  assert.ok(!map.has('viejo') && map.has('nuevo'));
  // The restored history is kept and the restore itself is appended to it.
  assert.deepEqual(logs().map(l => l.action).sort(), ['backup.restore', 'project.create']);
  assert.equal(result.log.summary, 'Respaldo restaurado: 2 registros sustituyen a 2');
});

test('lo que escriben las acciones nuevas cabe en un respaldo válido', async () => {
  const { map, ctx } = memoryStore();
  const c = () => ctx();
  const { saved: [p] } = await runAction('project.create', { title: 'P' }, c());
  await runAction('work-item.create', { title: 'T', body: 'B', kind: 'idea', status: 'Idea', projectId: p.id }, c());
  await runAction('library-source.create', { title: 'L', url: 'https://example.org/libro' }, c());
  await runAction('document.store', { title: 'D', file: new File(['x'], 'd.txt', { type: 'text/plain' }) }, c());
  await runAction('news-source.create', { title: 'F', url: 'https://example.org/rss' }, c());
  await runAction('news-source.import', { sources: [{ title: 'G', url: 'https://example.org/atom' }] }, c());
  const { saved: [card] } = await runAction('editorial-item.create', { title: 'N', canonicalUrl: 'https://example.org/n?id=3' }, c());
  await runAction('editorial-item.update', { id: card.id, readState: 'read', notes: 'mía' }, c());
  await runAction('observation.create', { title: 'O', body: 'texto' }, c());
  await runAction('reference-channel.save', { channelId: CH, group: 'G' }, c());
  const bundle = JSON.parse(await createBackup([...map.values()], NOW));
  const restored = validateBackup(bundle);
  assert.equal(restored.length, map.size);
  assert.equal(restored.filter(r => r.type === 'action-log').length, 10);
});

test('sólo el ejecutor de acciones escribe en IndexedDB', () => {
  // Every module, present and future: only db.js (the store) and action-runner.js (the action layer) may write.
  const dir = new URL('../docs/js/', import.meta.url);
  const files = readdirSync(dir).filter(name => name.endsWith('.js') && !['db.js', 'action-runner.js'].includes(name));
  assert.ok(files.length > 30, 'se revisan todos los módulos');
  for (const file of files) {
    const source = readFileSync(new URL(file, dir), 'utf8');
    assert.doesNotMatch(source, /\b(saveRecord|deleteRecord|deleteRecordsByType|replaceAllRecords)\b/, file);
    assert.doesNotMatch(source, /\bindexedDB\b|\.objectStore\(/, file);
  }
  for (const name of ['project.delete', 'object.delete', 'backup.restore']) assert.equal(ACTION_TYPES[name].sensitive, true, name);
});

test('cada módulo sólo se redibuja con los cambios que le conciernen', () => {
  const event = types => ({ detail: { action: 'x', ids: [], types } });
  assert.equal(concerns(event(['editorial-note']), ['research', 'growth-goal']), false);
  assert.equal(concerns(event(['reference-channel']), ['research', 'growth-goal']), false);
  assert.equal(concerns(event(['growth-goal']), ['research', 'growth-goal']), true);
  assert.equal(concerns({ detail: {} }, ['research']), true, 'sin tipos, se redibuja por prudencia');
});

test('investigación: crear, añadir sin duplicados, anotar, evidencias, editar y quitar con rastro', async () => {
  const VID = 'abcdefghijk';
  const { map, ctx, logs } = memoryStore([{ id: 'g', type: 'growth-goal', title: 'Publicar 2 videos', status: 'activa' }]);
  assert.match(checkAction('research.create', { title: ' ' }, ctx()).failures.join(' '), /tema/);
  const { saved: [r] } = await runAction('research.create', { title: 'Tranvías de Medellín' }, ctx());
  assert.deepEqual([r.status, r.examples, r.evidence], ['abierta', [], []]);

  assert.match(checkAction('research.add', { id: 'nope', videoIds: [VID] }, ctx()).failures.join(' '), /investigación activa/);
  assert.match(checkAction('research.add', { id: r.id, videoIds: ['corto'], channelIds: ['UCx'] }, ctx()).failures.join(' '), /video no válido.*canal no válido/);
  const added = await runAction('research.add', { id: r.id, videoIds: [VID, VID], channelIds: [CH], terms: [{ text: 'tranvía', origin: 'muestra' }, { text: 'tranvía', origin: 'propio' }] }, ctx());
  assert.equal(added.log.summary, '«Tranvías de Medellín»: 1 término(s), 1 ejemplo(s), 1 canal(es) añadido(s)');
  assert.deepEqual(map.get(r.id).terms, [{ text: 'tranvía', origin: 'muestra' }]);
  assert.match(checkAction('research.add', { id: r.id, videoIds: [VID] }, ctx()).failures.join(' '), /Ya está en la investigación/);

  await runAction('research.annotate-example', { id: r.id, videoId: VID, stance: 'favor' }, ctx());
  await runAction('research.annotate-example', { id: r.id, videoId: VID, note: 'Usa mapas antiguos' }, ctx());
  assert.deepEqual(map.get(r.id).examples, [{ videoId: VID, stance: 'favor', note: 'Usa mapas antiguos' }]);
  assert.match(checkAction('research.annotate-example', { id: r.id, videoId: VID, stance: 'quizá' }, ctx()).failures.join(' '), /postura/);

  assert.equal(checkAction('research.add-evidence', { id: r.id, text: '', stance: 'otra' }, ctx()).failures.length, 2);
  const { saved: [withEvidence] } = await runAction('research.add-evidence', { id: r.id, text: ' Ningún video usa planos de 1921 ', stance: 'favor', ref: 'Revisión manual' }, ctx());
  const evidence = withEvidence.evidence[0];
  assert.equal(evidence.text, 'Ningún video usa planos de 1921');

  assert.equal(checkAction('research.edit', { id: r.id, status: 'cerrada', proposal: { format: 'Podcast' }, goalId: 'x' }, ctx()).failures.length, 3);
  await runAction('research.edit', { id: r.id, opportunity: 'Mapas superpuestos', proposal: { title: 'Medellín en tranvía', angle: 'Antes y ahora', format: 'Video largo' }, status: 'propuesta', goalId: 'g' }, ctx());
  const edited = map.get(r.id);
  assert.deepEqual([edited.opportunity, edited.proposal.format, edited.status, edited.goalId], ['Mapas superpuestos', 'Video largo', 'propuesta', 'g']);

  const removed = await runAction('research.remove', { id: r.id, part: 'evidence', key: evidence.id }, ctx());
  assert.equal(removed.log.summary, '«Tranvías de Medellín»: evidencia quitada: Ningún video usa planos de 1921');
  assert.equal(map.get(r.id).evidence.length, 0);
  assert.match(checkAction('research.remove', { id: r.id, part: 'evidence', key: evidence.id }, ctx()).failures.join(' '), /ya no está/);
  assert.match(checkAction('research.remove', { id: r.id, part: 'otra', key: 'x' }, ctx()).failures.join(' '), /qué quitar/);
  // create, add, two annotations, evidence, edit and remove.
  assert.equal(logs().length, 7);
  // What the actions wrote is still a restorable backup.
  assert.equal(validateBackup(JSON.parse(await createBackup([...map.values()], NOW))).length, map.size);
});

test('decisiones: marco completo antes de confirmar, opciones, seguimiento, publicación y revisión', async () => {
  const { map, ctx, logs } = memoryStore([{ id: 'inv', type: 'research', title: 'Tranvías', proposal: { title: 'Medellín en tranvía' }, opportunity: 'Mapas superpuestos',
    evidence: [{ id: 'e1', text: 'Nadie usa planos de 1921', stance: 'favor', ref: '' }], examples: [{ videoId: 'abcdefghijk', stance: 'favor', note: '' }], terms: [], channels: [] }]);
  assert.match(checkAction('decision.create', { title: '' }, ctx()).failures.join(' '), /título/);
  const { saved: [d] } = await runAction('decision.create', { title: 'Serie de tranvías', question: '¿Hacemos la serie?', ref: 'Informe propio' }, ctx());
  assert.deepEqual([d.status, d.evidenceRefs[0].ref], ['propuesta', 'Informe propio']);

  assert.equal(checkAction('decision.confirm', { id: d.id }, ctx()).failures[0], 'Para confirmar falta: al menos dos opciones, la opción elegida, la razón.');
  const { saved: [withA] } = await runAction('decision.add-option', { id: d.id, text: 'Sí, cuatro episodios' }, ctx());
  await runAction('decision.add-option', { id: d.id, text: 'No por ahora' }, ctx());
  const a = withA.options[0].id;
  assert.match(checkAction('decision.edit', { id: d.id, chosen: 'zzz' }, ctx()).failures.join(' '), /no está entre las opciones/);
  await runAction('decision.edit', { id: d.id, chosen: a, reason: ' Hay hueco ', owner: 'Dirección' }, ctx());
  assert.deepEqual([map.get(d.id).reason, map.get(d.id).owner], ['Hay hueco', 'Dirección']);
  // Removing the chosen option clears the choice.
  await runAction('decision.remove-option', { id: d.id, optionId: a }, ctx());
  assert.equal(map.get(d.id).chosen, '');
  const { saved: [again] } = await runAction('decision.add-option', { id: d.id, text: 'Sí, dos episodios' }, ctx());
  await runAction('decision.edit', { id: d.id, chosen: again.options.at(-1).id }, ctx());
  const confirmed = await runAction('decision.confirm', { id: d.id }, ctx());
  assert.deepEqual([confirmed.saved[0].status, confirmed.saved[0].decidedAt], ['decidida', NOW]);
  assert.match(checkAction('decision.confirm', { id: d.id }, ctx()).failures.join(' '), /ya está confirmada/);

  const { saved: [withFollow] } = await runAction('decision.add-follow-up', { id: d.id, text: 'Pedir planos al archivo' }, ctx());
  await runAction('decision.set-follow-up', { id: d.id, followUpId: withFollow.followUps[0].id, done: true }, ctx());
  assert.equal(map.get(d.id).followUps[0].done, true);

  assert.match(checkAction('decision.publish', { id: d.id, videoId: 'corto' }, ctx()).failures.join(' '), /11 caracteres/);
  await runAction('decision.publish', { id: d.id, videoId: ' ZYXWVUTSRQP ' }, ctx());
  assert.deepEqual([map.get(d.id).publishedVideoId, map.get(d.id).status, map.get(d.id).reviewDate], ['ZYXWVUTSRQP', 'publicada', '2027-01-01']);
  assert.match(checkAction('decision.review', { id: d.id, verdict: 'genial' }, ctx()).failures.join(' '), /confirmó/);
  await runAction('decision.review', { id: d.id, verdict: 'confirmada', text: 'Más vistas que la mediana' }, ctx());
  assert.deepEqual([map.get(d.id).status, map.get(d.id).outcome.verdict], ['revisada', 'confirmada']);

  const { saved: [fromResearch] } = await runAction('decision.from-research', { researchId: 'inv' }, ctx());
  assert.deepEqual([fromResearch.researchId, fromResearch.title, fromResearch.hypothesis], ['inv', 'Medellín en tranvía', 'Mapas superpuestos']);
  assert.equal(fromResearch.evidenceRefs.length, 2);
  assert.match(checkAction('decision.from-research', { researchId: 'nope' }, ctx()).failures.join(' '), /no existe/);
  // create, 3 options added, 2 edits, 1 option removed, confirm, follow-up added and marked, publish, review, from research.
  assert.equal(logs().length, 13);
  assert.equal(validateBackup(JSON.parse(await createBackup([...map.values()], NOW))).length, map.size);
});

test('laboratorio: ficha desde una decisión, variantes con su origen, anotaciones, lista manual y miniaturas válidas', async () => {
  const { map, ctx, logs } = memoryStore([{ id: 'd', type: 'decision', title: 'Serie de tranvías', hypothesis: 'Los mapas superpuestos retienen', researchId: 'inv' }]);
  assert.match(checkAction('lab.create', {}, ctx()).failures.join(' '), /título/);
  const { saved: [lab] } = await runAction('lab.create', { decisionId: 'd' }, ctx());
  assert.deepEqual([lab.title, lab.promise, lab.decisionId, lab.researchId], ['Serie de tranvías', 'Los mapas superpuestos retienen', 'd', 'inv']);

  assert.match(checkAction('lab.add-variants', { id: lab.id, variants: [{ text: 'X', origin: 'magia' }] }, ctx()).failures.join(' '), /origen/);
  const { saved: [withVariants], log } = await runAction('lab.add-variants', { id: lab.id, variants: [{ text: 'Medellín en tranvía', origin: 'propia' }, { text: 'Así era el tranvía', origin: 'ia' }] }, ctx());
  assert.deepEqual(withVariants.variants.map(v => [v.origin, v.chosen]), [['propia', false], ['ia', false]]);
  assert.equal(log.actor, ACTORS.user, 'quien añade una sugerencia de IA es la persona');
  const [v1, v2] = withVariants.variants;
  await runAction('lab.choose-variant', { id: lab.id, variantId: v2.id }, ctx());
  assert.deepEqual(map.get(lab.id).variants.map(v => v.chosen), [false, true]);
  await runAction('lab.annotate', { id: lab.id, part: 'variant', itemId: v1.id, field: 'note', text: 'Directo' }, ctx());
  assert.equal(map.get(lab.id).variants[0].note, 'Directo');
  assert.match(checkAction('lab.annotate', { id: lab.id, part: 'variant', itemId: v1.id, field: 'text', text: 'x' }, ctx()).failures.join(' '), /no se puede anotar/);

  await runAction('lab.edit', { id: lab.id, keyTerm: 'tranvía', promiseConfirmed: true, script: 'Guion.' }, ctx());
  assert.deepEqual([map.get(lab.id).keyTerm, map.get(lab.id).promiseConfirmed], ['tranvía', true]);
  assert.match(checkAction('lab.edit', { id: lab.id, promiseConfirmed: 'sí' }, ctx()).failures.join(' '), /promesa/);
  assert.match(checkAction('lab.edit', { id: lab.id, script: 'x'.repeat(50001) }, ctx()).failures.join(' '), /50 000/);

  assert.match(checkAction('lab.set-check', { id: lab.id, item: 'title', done: true }, ctx()).failures.join(' '), /no es válido/, 'los puntos automáticos no se marcan');
  await runAction('lab.set-check', { id: lab.id, item: 'rights', done: true }, ctx());
  assert.deepEqual(map.get(lab.id).checklist, { rights: true });

  assert.match(checkAction('lab.add-thumbnail', { id: lab.id, dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }, ctx()).failures.join(' '), /PNG o JPEG/);
  const { saved: [withThumb] } = await runAction('lab.add-thumbnail', { id: lab.id, name: '', dataUrl: 'data:image/jpeg;base64,/9j/4AAQ' }, ctx());
  assert.equal(withThumb.thumbnails[0].name, 'Alternativa 1');
  await runAction('lab.remove', { id: lab.id, part: 'thumbnail', itemId: withThumb.thumbnails[0].id }, ctx());
  const { saved: [withHyp] } = await runAction('lab.add-hypothesis', { id: lab.id, text: 'La fecha concreta atrae' }, ctx());
  await runAction('lab.annotate', { id: lab.id, part: 'hypothesis', itemId: withHyp.hypotheses[0].id, field: 'outcome', text: 'Sin datos aún' }, ctx());
  const removed = await runAction('lab.remove', { id: lab.id, part: 'variant', itemId: v1.id }, ctx());
  assert.equal(removed.log.summary, '«Serie de tranvías»: variante quitada: Medellín en tranvía');
  // create, add variants, choose, annotate, edit, check, add and remove a thumbnail, add and annotate a hypothesis, remove a variant.
  assert.equal(logs().length, 11);
  assert.equal(validateBackup(JSON.parse(await createBackup([...map.values()], NOW))).length, map.size);
});

test('informes de analítica: se validan como en una restauración, sin duplicados; la caducidad la ejecuta sólo el sistema', async () => {
  const report = (fp, extra = {}) => ({ type: 'analytics-import', source: 'studio-csv', reportType: 'video', title: 'Tabla.csv', fileName: 'Tabla.csv', fingerprint: fp.repeat(64),
    importedAt: NOW, periodStart: '2026-11-01', periodEnd: '2026-11-28', channelLabel: '', recognized: ['Vistas'], metrics: ['views'], videos: [{ videoId: 'abcdefghijk', metrics: { views: 10 } }], days: [], totals: { views: 10 }, ...extra });
  const old = { ...report('c'), id: 'api-viejo', source: 'youtube-analytics-api', fileName: 'youtube-analytics-api', importedAt: '2026-10-01T00:00:00.000Z' };
  const { map, ctx, logs } = memoryStore([old]);
  assert.match(checkAction('analytics-import.save', { records: [{ ...report('a'), secreto: 'x' }] }, ctx()).failures.join(' '), /campos que no se guardan/);
  assert.match(checkAction('analytics-import.save', { records: [report('a', { fingerprint: 'corta' })] }, ctx()).failures.join(' '), /formato/);
  const { saved, log } = await runAction('analytics-import.save', { records: [report('a'), report('b', { title: 'Totales.csv' })] }, ctx());
  assert.equal(saved.length, 2);
  assert.equal(log.summary, '2 informe(s) de CSV de Studio: Tabla.csv (2026-11-01 a 2026-11-28), Totales.csv (2026-11-01 a 2026-11-28)');
  assert.match(checkAction('analytics-import.save', { records: [report('a')] }, ctx()).failures.join(' '), /ya está guardado/);

  // The 30-day expiry is the policy's own doing: a person or the AI cannot run it, and the system can run nothing else.
  assert.match(checkAction('analytics-import.expire', {}, ctx()).failures.join(' '), /Actor no reconocido/);
  assert.match(checkAction('analytics-import.expire', {}, ctx({ actor: ACTORS.ai, approval: { by: ACTORS.user, at: NOW } })).failures.join(' '), /Actor no reconocido/);
  assert.match(checkAction('task.create', { title: 'x' }, ctx({ actor: ACTORS.system })).failures.join(' '), /Actor no reconocido/);
  const expired = await runAction('analytics-import.expire', {}, ctx({ actor: ACTORS.system }));
  assert.deepEqual(expired.removed, ['api-viejo']);
  assert.equal(expired.log.actor, 'sistema');
  assert.equal(expired.log.summary, 'Conservación de 30 días: 1 informe(s) de la API borrados');
  assert.match(checkAction('analytics-import.expire', {}, ctx({ actor: ACTORS.system })).failures.join(' '), /caducados/);

  await runAction('analytics-import.save', { records: [{ ...report('d'), source: 'youtube-analytics-api', fileName: 'youtube-analytics-api' }] }, ctx());
  const off = await runAction('analytics-import.remove-api', {}, ctx());
  assert.equal(off.removed.length, 1);
  assert.equal([...map.values()].filter(r => r.type === 'analytics-import').length, 2, 'los CSV de Studio se conservan al desconectar');
  assert.equal(logs().length, 4);
  // A log written by the system is still a valid backup.
  assert.equal(validateBackup(JSON.parse(await createBackup([...map.values()], NOW))).length, map.size);
});
