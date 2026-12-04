import test from 'node:test';
import assert from 'node:assert/strict';
import { launchPlan, launchSteps } from '../docs/js/launch-plan.js';

// Synthetic records for tests only.
const d = (id, fields = {}) => ({ id, type: 'decision', title: `[PRUEBA] ${id}`, status: 'propuesta', hypothesis: '', expected: '', createdAt: `2026-12-0${id.slice(-1)}T00:00:00Z`, ...fields });

test('sin decisiones: tres huecos y sin candidatas', () => {
  assert.deepEqual(launchPlan({}), { slots: [], empty: 3, candidates: [] });
});

test('las decisiones confirmadas ocupan los huecos por orden de creación; las propuestas son candidatas', () => {
  const plan = launchPlan({ decisions: [d('d3', { status: 'decidida' }), d('d1', { status: 'publicada' }), d('d2'), d('d4', { status: 'decidida' }), d('d5', { status: 'decidida' })] });
  assert.deepEqual(plan.slots.map(s => s.decisionId), ['d1', 'd3', 'd4']);
  assert.equal(plan.empty, 0);
  assert.deepEqual(plan.candidates.map(c => c.decisionId), ['d2']);
});

test('cada paso se cumple sólo con el registro que lo prueba', () => {
  const base = d('d1', { status: 'decidida', hypothesis: 'h', expected: 'CTR > 4 %' });
  let steps = launchSteps(base, [], '2026-12-10');
  assert.deepEqual(steps.map(s => s.done), [true, true, false, false, false, false]);
  const lab = { type: 'title-lab', decisionId: 'd1', variants: [{ text: 'A' }, { text: 'B', chosen: true }] };
  steps = launchSteps({ ...base, projectRef: 'p1', publishedVideoId: 'abcdefghijk', reviewDate: '2026-12-09' }, [lab], '2026-12-10');
  assert.deepEqual(steps.map(s => s.done), [true, true, true, true, true, false]);
  assert.equal(steps[5].due, true);
  assert.match(steps[3].detail, /Título: B/);
  steps = launchSteps({ ...base, outcome: { verdict: 'refutada', reviewedAt: '2026-12-10' } }, [], '2026-12-10');
  assert.equal(steps[5].done, true);
});

test('el siguiente paso es el primero sin hacer', () => {
  const plan = launchPlan({ decisions: [d('d1', { status: 'decidida', hypothesis: 'h', expected: 'x' })] }, '2026-12-10');
  assert.equal(plan.slots[0].next.id, 'project');
  assert.equal(plan.slots[0].done, 2);
  assert.equal(plan.empty, 2);
});
