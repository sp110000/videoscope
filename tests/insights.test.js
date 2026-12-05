import test from 'node:test';
import assert from 'node:assert/strict';
import { chaptersFromScript, describeDemand, descriptionDraft, findOutliers, findQuestions, isQuestion, median, viewRates } from '../docs/js/insights.js';
import { ACTORS, runAction } from '../docs/js/actions.js';
import { createBackup, validateBackup } from '../docs/js/backup.js';

// Synthetic data only.
const NOW = Date.parse('2026-12-05T12:00:00Z');
const daysAgo = d => new Date(NOW - d * 864e5).toISOString();
const vid = n => `vid${String(n).padStart(8, '0')}`;

test('mediana', () => {
  assert.equal(median([]), null);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
});

test('outliers: frente a la mediana del propio canal, sin videos recientes ni vistas ocultas, con muestra mínima', () => {
  const items = [100, 120, 90, 110, 1000, 80].map((views, i) => ({ channelId: 'A', channelTitle: 'Canal A', videoId: vid(i), title: `T${i}`, publishedAt: daysAgo(20 + i), views }));
  items.push({ channelId: 'A', videoId: vid(9), title: 'nuevo', publishedAt: daysAgo(2), views: 50000 });
  items.push({ channelId: 'A', videoId: vid(10), title: 'oculto', publishedAt: daysAgo(30), views: null });
  for (let i = 0; i < 3; i += 1) items.push({ channelId: 'B', channelTitle: 'Canal B', videoId: vid(20 + i), title: 'b', publishedAt: daysAgo(40), views: 10 * (i + 1) });
  const r = findOutliers(items, { now: NOW, factor: 3 });
  const a = r.channels.find(c => c.channelId === 'A');
  assert.equal(a.sample, 6);
  assert.equal(a.median, 105);
  assert.deepEqual(a.outliers.map(o => o.videoId), [vid(4)]);
  assert.ok(Math.abs(a.outliers[0].ratio - 1000 / 105) < 1e-9);
  assert.equal(r.tooRecent, 1, 'el video de 2 días no se compara');
  assert.equal(r.noViews, 1);
  assert.equal(r.channels.find(c => c.channelId === 'B').evaluable, false, 'menos de 5 subidas: no se evalúa');
});

test('preguntas: detecta signos e interrogativos, ordena por me gusta y cuenta temas una vez por comentario', () => {
  assert.ok(isQuestion('¿Cómo empiezo?'));
  assert.ok(isQuestion('como se hace la masa madre'));
  assert.ok(!isQuestion('Gran video, gracias'));
  const r = findQuestions([
    { text: '¿Qué harina uso para masa madre?', likes: 3 },
    { text: 'Cómo alimento la masa madre masa madre', likes: 10 },
    { text: 'Excelente explicación', likes: 50 },
    { text: 'why does my sourdough fail?', likes: 1 }
  ]);
  assert.equal(r.total, 4);
  assert.equal(r.count, 3);
  assert.equal(r.questions[0].likes, 10);
  assert.deepEqual(r.terms.slice(0, 2), [{ term: 'madre', n: 2 }, { term: 'masa', n: 2 }]);
});

test('demanda observada: medianas y recencia de la muestra, sin inventar volumen', () => {
  const v = (d, views) => ({ snippet: { publishedAt: daysAgo(d) }, statistics: views === null ? {} : { viewCount: String(views) } });
  const d = describeDemand([v(10, 1000), v(100, 5000), v(400, 40000), v(5, null)], NOW);
  assert.equal(d.count, 4);
  assert.equal(d.withViews, 3);
  assert.equal(d.medianViews, 5000);
  assert.equal(d.medianPerDay, 100);
  assert.equal(d.last30, 2);
  assert.equal(d.lastYear, 3);
  assert.ok(!('volume' in d));
});

test('capítulos: secciones «# Título», tiempos estimados por palabras y reglas de YouTube', () => {
  const words = n => Array(n).fill('palabra').join(' ');
  const r = chaptersFromScript(`${words(75)}\n# Historia\n${words(150)}\n## Receta\n${words(300)}\n[Cierre]\n${words(10)}`, { wpm: 150 });
  assert.deepEqual(r.chapters.map(c => [c.start, c.title]), [[0, 'Introducción'], [30, 'Historia'], [90, 'Receta'], [210, 'Cierre']]);
  assert.equal(r.totalSeconds, 214);
  assert.equal(r.problems.length, 1, 'el cierre dura menos de 10 s');
  assert.match(r.problems[0], /Cierre/);
  assert.match(chaptersFromScript('sin secciones').problems[0], /al menos 3/);
  const desc = descriptionDraft({ promise: 'Aprende masa madre.', chapters: r.chapters, script: 'ver https://example.org/fuente. y https://example.org/fuente' });
  assert.match(desc, /^Aprende masa madre\./);
  assert.match(desc, /00:30 Historia/);
  assert.match(desc, /03:30 Cierre/);
  assert.equal((desc.match(/https:\/\/example\.org\/fuente/g) || []).length, 1, 'fuentes sin repetir ni puntuación final');
});

test('ritmo de vistas: sólo entre mediciones propias', () => {
  assert.deepEqual(viewRates([{ at: daysAgo(0), views: 10 }]), []);
  const r = viewRates([{ at: daysAgo(0), views: 400 }, { at: daysAgo(2), views: 100 }]);
  assert.equal(r.length, 1);
  assert.equal(r[0].gained, 300);
  assert.equal(r[0].perDay, 150);
});

test('acción research.snapshot-views: valida, anota hasta 20 mediciones por ejemplo y pasa el respaldo', async () => {
  const research = { id: 'r1', type: 'research', title: 'Masa madre', terms: [], examples: [{ videoId: vid(1), stance: 'neutral', note: '' }, { videoId: vid(2), stance: 'neutral', note: '' }], channels: [], evidence: [], status: 'abierta', createdAt: daysAgo(5) };
  const map = new Map([[research.id, research]]);
  let n = 0, t = 0;
  const ctx = () => ({ actor: ACTORS.user, now: new Date(NOW + (t += 1000)).toISOString(), today: '2026-12-05', newId: () => `id${++n}`, get: id => map.get(id),
    list: type => [...map.values()].filter(r => !type || r.type === type),
    store: { save: async r => { map.set(r.id, r); }, remove: async id => { map.delete(id); }, replaceAll: async () => {} } });
  await assert.rejects(runAction('research.snapshot-views', { id: 'r1', views: {} }, ctx()), /No hay vistas/);
  await assert.rejects(runAction('research.snapshot-views', { id: 'r1', views: { [vid(1)]: -1 } }, ctx()), /no son válidas/);
  await assert.rejects(runAction('research.snapshot-views', { id: 'r1', views: { [vid(7)]: 5 } }, ctx()), /ya no están/);
  for (let i = 0; i < 22; i += 1) await runAction('research.snapshot-views', { id: 'r1', views: { [vid(1)]: 100 + i } }, ctx());
  const ex = map.get('r1').examples;
  assert.equal(ex[0].views.length, 20);
  assert.equal(ex[0].views.at(-1).views, 121);
  assert.equal(ex[1].views, undefined);
  const records = [...map.values()];
  assert.equal(validateBackup(JSON.parse(await createBackup(records, new Date(NOW).toISOString()))).length, records.length);
});

test('prueba de título en YouTube Studio: preparar, iniciar y registrar sólo lo que Studio informó', async () => {
  const lab = { id: 'l1', type: 'title-lab', title: 'Episodio 1', variants: ['A', 'B', 'C', 'D'].map(x => ({ id: `v${x}`, text: `Título ${x}`, origin: 'propia', note: '', result: '', chosen: x === 'D' })),
    hypotheses: [], thumbnails: [], script: '', checklist: {}, createdAt: daysAgo(3) };
  const map = new Map([[lab.id, lab]]);
  let n = 0;
  const ctx = () => ({ actor: ACTORS.user, now: new Date(NOW).toISOString(), today: '2026-12-05', newId: () => `id${++n}`, get: id => map.get(id),
    list: type => [...map.values()].filter(r => !type || r.type === type),
    store: { save: async r => { map.set(r.id, r); }, remove: async () => {}, replaceAll: async () => {} } });
  const run = (name, p) => runAction(name, { id: 'l1', ...p }, ctx());
  await assert.rejects(run('lab.plan-studio-test', { variantIds: ['vA'] }), /entre 2 y 3/);
  await assert.rejects(run('lab.plan-studio-test', { variantIds: ['vA', 'vB', 'vC', 'vD'] }), /entre 2 y 3/);
  await assert.rejects(run('lab.plan-studio-test', { variantIds: ['vA', 'vX'] }), /ya no está/);
  await assert.rejects(run('lab.start-studio-test', { videoId: vid(1), startedAt: '2026-12-01' }), /Prepara primero/);
  await run('lab.plan-studio-test', { variantIds: ['vA', 'vB', 'vC'] });
  await assert.rejects(run('lab.start-studio-test', { videoId: 'corto', startedAt: '2026-12-01' }), /ID del video/);
  await assert.rejects(run('lab.start-studio-test', { videoId: vid(1), startedAt: '2026-12-09' }), /futura/);
  await run('lab.start-studio-test', { videoId: vid(1), startedAt: '2026-12-01' });
  await assert.rejects(run('lab.plan-studio-test', { variantIds: ['vA', 'vB'] }), /ya está en curso/);
  await assert.rejects(run('lab.record-studio-result', { outcome: 'ganadora', winnerId: 'vD', endedAt: '2026-12-04' }), /qué variante ganó/);
  await assert.rejects(run('lab.record-studio-result', { outcome: 'ganadora', winnerId: 'vB', endedAt: '2026-12-04', shares: { vA: 30, vB: 30, vC: 30 } }), /suman 90/);
  await assert.rejects(run('lab.record-studio-result', { outcome: 'ganadora', winnerId: 'vB', endedAt: '2026-12-04', shares: { vA: 50, vB: 30, vC: 20 } }), /mayor cuota/);
  await assert.rejects(run('lab.record-studio-result', { outcome: 'ganadora', winnerId: 'vB', endedAt: '2026-11-30', shares: { vA: 20, vB: 50, vC: 30 } }), /fecha de fin/);
  await run('lab.record-studio-result', { outcome: 'ganadora', winnerId: 'vB', endedAt: '2026-12-04', shares: { vA: 20.5, vB: 49.5, vC: 30 } });
  const r = map.get('l1');
  assert.equal(r.studioTest.status, 'terminada');
  assert.deepEqual(r.variants.filter(v => v.chosen).map(v => v.id), ['vB'], 'la ganadora pasa a ser el título elegido');
  assert.match(r.variants.find(v => v.id === 'vB').result, /ganadora, 49\.5 % del tiempo de visualización/);
  assert.match(r.variants.find(v => v.id === 'vA').result, /no ganó, 20\.5 %/);
  assert.equal(r.variants.find(v => v.id === 'vD').result, '', 'una variante fuera de la prueba no recibe resultado');
  await assert.rejects(run('lab.record-studio-result', { outcome: 'sin conclusión', endedAt: '2026-12-05' }), /prueba en curso/);
  await assert.rejects(run('lab.plan-studio-test', { variantIds: ['vA', 'vB'] }), /ya terminó/);
  const records = [...map.values()];
  assert.equal(validateBackup(JSON.parse(await createBackup(records, new Date(NOW).toISOString()))).length, records.length);
});
