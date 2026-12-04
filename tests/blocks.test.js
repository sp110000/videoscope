import test from 'node:test';
import assert from 'node:assert/strict';
import { titleChecks, thumbnailChecks, contrastRatio } from '../docs/js/editorial-checks.js';
import { dueReviews, findVideoInReports, decisionFromResearch, addDays } from '../docs/js/decisions-core.js';

test('criterios de título: explican, no predicen', () => {
  const c = titleChecks('NO CREERÁS LO QUE PASÓ EN BOGOTÁ!!!', { keyTerm: 'Bogotá' });
  const by = k => c.find(x => x.criterion === k);
  assert.equal(by('Mayúsculas').status, 'revisar');
  assert.equal(by('Puntuación').status, 'revisar');
  assert.equal(by('Promesa').status, 'revisar');
  assert.equal(by('Término principal').status, 'ok');
  assert.equal(by('Cumplimiento').status, 'info');
  assert.equal(titleChecks('x'.repeat(101))[0].status, 'revisar');
  assert.ok(!JSON.stringify(c).match(/CTR|probabilidad|viral/i));
});

test('legibilidad de miniatura: tamaño a 94 px y contraste WCAG', () => {
  assert.equal(Math.round(contrastRatio([255, 255, 255], [0, 0, 0])), 21);
  const small = thumbnailChecks({ text: 'Historia secreta de la ciudad hoy', fontSize: 50, textColor: '#777777', background: [120, 120, 120] });
  assert.equal(small.find(x => x.criterion === 'Cantidad de texto').status, 'revisar');
  assert.equal(small.find(x => x.criterion === 'Tamaño en miniatura pequeña').status, 'revisar');
  assert.equal(small.find(x => x.criterion === 'Contraste').status, 'revisar');
  const good = thumbnailChecks({ text: 'Bogotá 1948', fontSize: 140, textColor: '#ffffff', background: [10, 10, 10] });
  assert.ok(good.every(x => x.status === 'ok'));
});

test('revisiones pendientes y resultado en informes propios', () => {
  const ds = [{ id: 'a', reviewDate: '2026-12-01' }, { id: 'b', reviewDate: '2026-12-10' }, { id: 'c', reviewDate: '2026-11-01', outcome: { reviewedAt: 'x' } }, { id: 'd' }];
  assert.deepEqual(dueReviews(ds, '2026-12-04').map(d => d.id), ['a']);
  assert.equal(addDays('2026-12-25', 10), '2027-01-04');
  const found = findVideoInReports([{ id: 'r', title: 'T', videos: [{ videoId: 'v1', metrics: { views: 5 } }] }, { id: 's', videos: [] }], 'v1');
  assert.equal(found.length, 1);
  assert.equal(found[0].metrics.views, 5);
});

test('decisión desde investigación conserva referencias a la evidencia', () => {
  const d = decisionFromResearch({ id: 'r1', title: 'Tema', proposal: { title: 'Propuesta' }, opportunity: 'Hueco', evidence: [{ stance: 'favor', text: 'x', ref: 'url' }], examples: [{ videoId: 'abcdefghijk', note: 'n' }] }, 'resumen');
  assert.equal(d.title, 'Propuesta');
  assert.equal(d.researchId, 'r1');
  assert.equal(d.evidenceRefs.length, 2);
  assert.equal(d.status, 'propuesta');
  assert.equal(d.chosen, 'a');
  assert.equal(d.reason, '');
});

import { createBackup, validateBackup } from '../docs/js/backup.js';
test('respaldo de investigación, decisiones y fichas de título con validación de forma', async () => {
  const now = '2026-12-04T00:00:00Z';
  const recs = [
    { id: 'r', type: 'research', title: 'T', terms: [{ text: 'a', origin: 'propio' }], examples: [{ videoId: 'abcdefghijk', stance: 'favor', note: '' }], channels: [], evidence: [], opportunity: '', proposal: { title: 'p', angle: '', format: 'Short' }, status: 'abierta', createdAt: now, updatedAt: now },
    { id: 'd', type: 'decision', title: 'D', status: 'decidida', finding: '', hypothesis: '', expected: '', researchId: 'r', evidenceRefs: [], workItemId: '', publishedVideoId: '', reviewDate: '2026-12-30', outcome: null, createdAt: now, updatedAt: now },
    { id: 'l', type: 'title-lab', title: 'L', promise: '', keyTerm: '', promiseConfirmed: null, variants: [{ id: 'v', text: 'x', origin: 'propia', note: '', result: '', chosen: true }], hypotheses: [], thumbnails: [{ id: 't', name: 'n', result: '', dataUrl: 'data:image/png;base64,AAAA' }], createdAt: now, updatedAt: now }
  ];
  assert.equal(validateBackup(JSON.parse(await createBackup(recs, now))).length, 3);
  const bad = JSON.parse(await createBackup(recs, now));
  bad.records[2].thumbnails[0].dataUrl = 'javascript:alert(1)';
  assert.throws(() => validateBackup(bad), /thumbnails/);
  const bad2 = JSON.parse(await createBackup(recs, now));
  bad2.records[0].examples[0].extra = 'x';
  assert.throws(() => validateBackup(bad2), /examples/);
});

test('plantillas de título por reglas: desde la investigación, sin duplicados y sin promesas de rendimiento', async () => {
  const { titleTemplates } = await import('../docs/js/editorial-checks.js');
  const t = titleTemplates({ keyTerm: 'bogotazo', promise: 'Qué pasó en Bogotá el 9 de abril de 1948.', proposalTitle: 'El Bogotazo en 10 mapas', terms: [{ text: 'bogotazo 1948' }, { text: 'bogotá colonial' }], existing: ['el bogotazo en 10 mapas'] });
  assert.deepEqual(t, ['Bogotazo: qué pasó en Bogotá el 9 de abril de 1948', '¿Qué pasó en Bogotá el 9 de abril de 1948?', 'Bogotazo, explicado paso a paso', 'Bogotazo y bogotá colonial']);
  assert.deepEqual(titleTemplates({}), []);
  assert.ok(t.every(x => x.length <= 100 && !/viral|garantiz|mejor CTR/i.test(x)));
});
