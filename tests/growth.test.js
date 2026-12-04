import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_TYPES, ACTORS, checkAction, runAction } from '../docs/js/actions.js';
import { advise, channelState, goalProgress, GOAL_METRICS } from '../docs/js/growth.js';

const TODAY = '2026-12-04';
function memoryStore(initial = []) {
  const map = new Map(initial.map(r => [r.id, r]));
  let n = 0;
  return { map, ctx: (extra = {}) => ({ actor: ACTORS.user, now: '2026-12-04T10:00:00.000Z', today: TODAY, newId: () => `id${++n}`, metrics: GOAL_METRICS,
    get: id => map.get(id), store: { save: async r => { map.set(r.id, r); }, remove: async id => { map.delete(id); } }, ...extra }) };
}

test('criterios de envío: se devuelven todos los fallos y no se escribe nada', async () => {
  const { map, ctx } = memoryStore();
  const check = checkAction('channel-profile.save', { title: '', channelId: 'UCbad', stage: 'x', cadence: 99 }, ctx());
  assert.equal(check.ok, false);
  assert.equal(check.failures.length, 4);
  await assert.rejects(runAction('channel-profile.save', { title: '' , stage: 'x' }, ctx()));
  assert.equal(map.size, 0);
  assert.equal(checkAction('inexistente', {}, ctx()).ok, false);
});

test('una acción válida escribe el objeto y deja una entrada de auditoría', async () => {
  const { map, ctx } = memoryStore();
  const { saved, log } = await runAction('channel-profile.save', { title: 'TeleTreinta', stage: 'sin-publicaciones', niche: 'historia local', cadence: '2' }, ctx());
  assert.equal(saved[0].type, 'channel-profile');
  assert.equal(saved[0].cadence, 2);
  assert.equal(map.get(log.id).type, 'action-log');
  assert.equal(log.actor, ACTORS.user);
  assert.equal(log.targetId, saved[0].id);
});

test('el asistente de IA no puede ejecutar acciones sin aprobación humana', async () => {
  const { map, ctx } = memoryStore();
  const params = { title: 'Revisar guion', dueDate: '2026-12-10' };
  assert.match(checkAction('task.create', params, ctx({ actor: ACTORS.ai })).failures.join(' '), /aprobación explícita/);
  await assert.rejects(runAction('task.create', params, ctx({ actor: ACTORS.ai, approval: { by: ACTORS.ai, at: 'x' } })), /aprobación/);
  assert.equal(map.size, 0);
  const { log } = await runAction('task.create', params, ctx({ actor: ACTORS.ai, approval: { by: ACTORS.user, at: '2026-12-04T10:00:00Z', proposalId: 'p1' } }));
  assert.equal(log.approvedBy, ACTORS.user);
  assert.equal(log.proposalId, 'p1');
});

test('las acciones sensibles exigen confirmación y no borran la auditoría', async () => {
  const { map, ctx } = memoryStore([{ id: 'x', type: 'decision', title: 'D' }, { id: 'log', type: 'action-log', title: 'L' }]);
  assert.equal(ACTION_TYPES['object.delete'].sensitive, true);
  await assert.rejects(runAction('object.delete', { id: 'x' }, ctx()), /confirmación/);
  assert.ok(map.has('x'));
  await assert.rejects(runAction('object.delete', { id: 'log' }, ctx({ confirmed: true })), /auditoría/);
  await runAction('object.delete', { id: 'x' }, ctx({ confirmed: true }));
  assert.ok(!map.has('x'));
});

test('objetivo: métrica medible, fecha futura y perfil existente', () => {
  const { ctx } = memoryStore();
  const bad = checkAction('growth-goal.save', { title: 'Crecer', metric: 'viralidad', target: 0, deadline: '2026-01-01' }, ctx());
  assert.deepEqual(bad.failures.length, 4);
  assert.ok(checkAction('growth-goal.save', { title: 'Publicar 4', metric: 'publicaciones', target: 4, deadline: '2027-01-31', profileId: 'p' }, ctx()).ok);
});

test('asesor con canal sin publicaciones: perfil primero, luego objetivo de proceso, referencias e investigación', () => {
  assert.deepEqual(advise({}, TODAY).map(r => r.key), ['perfil:crear']);
  const profile = { id: 'p', title: 'TeleTreinta', stage: 'sin-publicaciones', niche: 'historia', audience: 'estudiantes', cadence: 2 };
  const recs = advise({ profiles: [profile] }, TODAY);
  const keys = recs.map(r => r.key);
  assert.deepEqual(keys, ['objetivo:crear', 'referencias:minimo', 'investigacion:abrir']);
  const goal = recs[0];
  assert.match(goal.title, /proceso/);
  assert.match(goal.inference, /no se puede diagnosticar/);
  for (const r of recs) {
    assert.ok(r.evidence.length && r.evidence.every(e => e.text && e.provenance), 'evidencia con procedencia');
    for (const f of ['inference', 'uncertainty', 'action', 'metric']) assert.ok(r[f], `${r.key}.${f}`);
    assert.ok(r.reviewInDays >= 1);
    assert.doesNotMatch(JSON.stringify(r), /garantiza(?! crecimiento| el resultado)|score|puntuaci|viral/i);
  }
});

test('asesor: la investigación lista sin decisión, la revisión vencida y el objetivo caducado aparecen con prioridad', () => {
  const research = { id: 'r1', title: 'Bogotazo', status: 'abierta', opportunity: 'Hueco', examples: [{ videoId: 'aaaaaaaaaaa' }, { videoId: 'bbbbbbbbbbb' }, { videoId: 'ccccccccccc' }], channels: [{ channelId: 'UC' + 'a'.repeat(22) }], evidence: [{ stance: 'favor', text: 'x' }, { stance: 'contra', text: 'y' }] };
  const snapshot = { profiles: [{ id: 'p', stage: 'primeros-videos', niche: 'n', audience: 'a' }], references: [{}, {}, {}], research: [research],
    goals: [{ id: 'g', title: 'Meta', metric: 'publicaciones', status: 'activa', deadline: '2026-12-01' }],
    decisions: [{ id: 'd', title: 'Serie', status: 'publicada', publishedVideoId: 'ddddddddddd', reviewDate: '2026-12-01', researchId: 'other' }] };
  const keys = advise(snapshot, TODAY).map(r => r.key);
  assert.ok(keys.includes('investigacion:decidir:r1'));
  assert.ok(keys.includes('decision:revisar:d'));
  assert.ok(keys.includes('objetivo:cerrar:g'));
  assert.ok(keys.includes('analitica:cubrir:d'));
  assert.ok(keys.indexOf('decision:revisar:d') < keys.indexOf('analitica:cubrir:d'), 'prioridad 1 antes que 2');
});

test('las recomendaciones aceptadas o descartadas no se repiten hasta su fecha', () => {
  const profile = { id: 'p', stage: 'sin-publicaciones', niche: 'n', audience: 'a' };
  const stored = [{ key: 'referencias:minimo', status: 'descartada', reviewDate: '2027-01-03' }, { key: 'objetivo:crear', status: 'aceptada', reviewDate: '2026-12-01' }];
  const keys = advise({ profiles: [profile], recommendations: stored }, TODAY).map(r => r.key);
  assert.ok(!keys.includes('referencias:minimo'));
  assert.ok(keys.includes('objetivo:crear'), 'la aceptada vuelve al llegar su revisión si sigue aplicando');
});

test('estado del canal detecta contradicciones entre lo declarado y lo observado', () => {
  const s = channelState({ profile: { stage: 'sin-publicaciones' }, reports: [{ videos: [{ videoId: 'aaaaaaaaaaa' }, { videoId: 'Total' }] }] });
  assert.equal(s.observedVideos, 1);
  assert.match(s.contradiction, /1 video/);
  assert.equal(s.zeroPublications, false);
});

test('progreso de objetivos: proceso desde decisiones; resultado sólo desde un informe dentro del periodo', () => {
  const goal = { metric: 'publicaciones', startDate: '2026-11-01', deadline: '2026-12-31' };
  const decisions = [{ publishedVideoId: 'aaaaaaaaaaa', publishedAt: '2026-11-10' }, { publishedVideoId: 'bbbbbbbbbbb', publishedAt: '2026-10-10' }];
  assert.equal(goalProgress(goal, { decisions }, TODAY).value, 1);
  const views = { metric: 'views', startDate: '2026-11-01', deadline: '2026-12-31' };
  assert.equal(goalProgress(views, { reports: [] }, TODAY).value, null);
  const reports = [
    { title: 'Fuera', periodStart: '2026-10-01', periodEnd: '2026-11-30', totals: { views: 999 }, videos: [] },
    { title: 'Corto', periodStart: '2026-11-20', periodEnd: '2026-11-30', totals: { views: 10 }, videos: [] },
    { title: 'Largo', periodStart: '2026-11-01', periodEnd: '2026-11-30', totals: { views: 40 }, videos: [], source: 'youtube-analytics-api' }
  ];
  const p = goalProgress(views, { reports }, TODAY);
  assert.equal(p.value, 40, 'no suma informes solapados: usa el de mayor cobertura dentro del periodo');
  assert.equal(p.provenance, 'authorized');
  assert.match(p.method, /Largo/);
});

test('aceptar recomendación crea recomendación + tarea; convertirla crea una decisión propuesta enlazada', async () => {
  const { map, ctx } = memoryStore();
  const r = { key: 'k', title: 'Identifica canales', action: 'Guarda 3 canales', metric: '3 canales', inference: 'i', uncertainty: 'u', reviewInDays: 7, evidence: [{ text: 'e', provenance: 'observation' }], goalId: 'g' };
  const a = await runAction('recommendation.accept', r, ctx());
  assert.deepEqual(a.saved.map(x => x.type), ['recommendation', 'work-item']);
  assert.equal(a.saved[1].dueDate, '2026-12-11');
  assert.equal(a.saved[1].recommendationId, a.saved[0].id);
  const b = await runAction('recommendation.to-decision', r, ctx());
  const decision = b.saved.find(x => x.type === 'decision');
  assert.equal(decision.status, 'propuesta');
  assert.equal(decision.recommendationId, b.saved[0].id);
  assert.equal(decision.options.length, 2);
  assert.match(decision.question, /^¿Debemos guarda 3 canales\?$/i);
  assert.equal([...map.values()].filter(x => x.type === 'action-log').length, 2);
});

test('recomendaciones basadas en resultados: comparación dentro del informe propio y seguimiento del veredicto', () => {
  const base = { profiles: [{ id: 'p', stage: 'primeros-videos', niche: 'n', audience: 'a' }], references: [{}, {}, {}], goals: [{ id: 'g', title: 'M', metric: 'publicaciones', status: 'activa', deadline: '2027-01-31' }], research: [] };
  const report = { id: 'rep', title: 'Noviembre', periodStart: '2026-11-01', periodEnd: '2026-11-30', source: 'studio-csv',
    videos: [{ videoId: 'aaaaaaaaaaa', metrics: { views: 500 } }, ...['bbbbbbbbbbb', 'ccccccccccc', 'ddddddddddd'].map((id, i) => ({ videoId: id, metrics: { views: 100 * (i + 1) } })), { videoId: 'Total', metrics: { views: 1100 } }] };
  const d = { id: 'd', title: 'Serie', status: 'publicada', publishedVideoId: 'aaaaaaaaaaa', reviewDate: '2026-12-01', expected: 'Más vistas que la mediana' };
  const recs = advise({ ...base, decisions: [d], reports: [report] }, TODAY);
  const compare = recs.find(r => r.key === 'resultado:comparar:d');
  assert.ok(compare, 'compara cuando el video aparece en un informe y llegó la revisión');
  assert.deepEqual(compare.evidence.map(e => e.provenance), ['imported', 'calculation']);
  assert.match(compare.evidence[1].text, /Mediana de los otros 3 videos del mismo informe: 200 vistas/);
  assert.match(compare.inference, /Más vistas que la mediana/);
  assert.ok(!recs.some(r => r.key === 'decision:revisar:d'), 'no duplica con la revisión genérica');
  const early = advise({ ...base, decisions: [{ ...d, reviewDate: '2026-12-20' }], reports: [report] }, TODAY);
  assert.ok(!early.some(r => r.key.startsWith('resultado:')), 'respeta la fecha de revisión');
  const reviewed = { ...d, status: 'revisada', outcome: { verdict: 'confirmada', text: 'CSV nov', reviewedAt: '2026-12-02T10:00:00Z' } };
  const after = advise({ ...base, decisions: [reviewed], reports: [report] }, TODAY);
  const repeat = after.find(r => r.key === 'resultado:repetir:d');
  assert.equal(repeat.evidence[0].provenance, 'verified');
  const acted = advise({ ...base, decisions: [reviewed, { id: 'd2', title: 'Nueva', status: 'propuesta', createdAt: '2026-12-03T00:00:00Z' }], reports: [report] }, TODAY);
  assert.ok(!acted.some(r => r.key === 'resultado:repetir:d'), 'desaparece al abrir una decisión nueva');
  const refuted = advise({ ...base, decisions: [{ ...reviewed, outcome: { ...reviewed.outcome, verdict: 'refutada' } }], reports: [report] }, TODAY);
  assert.ok(refuted.some(r => r.key === 'resultado:ajustar:d'));
});

test('decisión → proyecto con 4 tareas, sólo si está confirmada y una sola vez', async () => {
  const { map, ctx } = memoryStore([{ id: 'd', type: 'decision', title: 'Serie', status: 'propuesta', question: '¿Serie?' }]);
  await assert.rejects(runAction('decision.to-project', { decisionId: 'd' }, ctx()), /Confirma la decisión/);
  map.set('d', { ...map.get('d'), status: 'decidida' });
  const { saved } = await runAction('decision.to-project', { decisionId: 'd' }, ctx());
  assert.deepEqual(saved.map(r => r.type), ['project', 'work-item', 'work-item', 'work-item', 'work-item', 'decision']);
  assert.ok(saved.slice(1, 5).every(t => t.projectId === saved[0].id));
  assert.deepEqual(saved.slice(1, 5).map(t => t.status), ['Guion', 'Grabación', 'Edición', 'Publicación']);
  assert.equal(map.get('d').projectRef, saved[0].id);
  assert.equal(map.get('d').status, 'en preparación');
  await assert.rejects(runAction('decision.to-project', { decisionId: 'd' }, ctx()), /ya tiene un proyecto/);
});

test('respaldo: los nuevos objetos se exportan y restauran; formas inválidas se rechazan', async () => {
  const { createBackup, validateBackup } = await import('../docs/js/backup.js');
  const now = '2026-12-04T00:00:00.000Z';
  const records = [
    { id: 'p', type: 'channel-profile', title: 'Canal', channelId: '', stage: 'sin-publicaciones', niche: 'n', audience: 'a', language: 'es', cadence: 2, hoursPerWeek: 5, formats: 'largos', notes: '', createdAt: now, updatedAt: now, refs: [] },
    { id: 'g', type: 'growth-goal', title: 'Publicar 4', profileId: 'p', metric: 'publicaciones', target: 4, baseline: null, startDate: '2026-12-04', deadline: '2027-01-31', status: 'activa', resultNote: '', createdAt: now, updatedAt: now },
    { id: 'r', type: 'recommendation', key: 'k', title: 'T', goalId: 'g', status: 'aceptada', evidence: [{ text: 'e', provenance: 'observation', ref: '' }], inference: 'i', uncertainty: 'u', action: 'a', metric: 'm', reviewDate: '2026-12-11', taskId: 't', createdAt: now, updatedAt: now },
    { id: 'l', type: 'action-log', title: 'Aceptar', action: 'recommendation.accept', actor: 'usuario', approvedBy: '', proposalId: '', summary: 's', targetId: 'r', at: now, updatedAt: now },
    { id: 'd', type: 'decision', title: 'D', status: 'propuesta', question: '¿?', options: [{ id: 'a', text: 'A' }], chosen: '', reason: '', uncertainties: '', owner: '', followUps: [{ id: 'f', text: 'x', done: false }], goalId: 'g', recommendationId: 'r', projectRef: '', finding: '', hypothesis: '', expected: '', researchId: '', evidenceRefs: [], workItemId: '', publishedVideoId: '', reviewDate: '', outcome: null, createdAt: now, updatedAt: now }
  ];
  const bundle = JSON.parse(await createBackup(records, now));
  assert.ok(!JSON.stringify(bundle).includes('"refs"'), 'el índice derivado no se exporta');
  assert.equal(validateBackup(bundle).length, 5);
  const bad = structuredClone(bundle); bad.records[3].actor = 'otro';
  assert.throws(() => validateBackup(bad), /action-log/);
  const bad2 = structuredClone(bundle); bad2.records[0].cadence = 1000;
  assert.throws(() => validateBackup(bad2), /cadence/);
});
