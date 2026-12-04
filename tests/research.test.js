import test from 'node:test';
import assert from 'node:assert/strict';
import { frequentTerms, channelComparison, median, researchSummary, OUTLIER_METHOD } from '../docs/js/research.js';

test('términos frecuentes: cuenta títulos de la muestra, no búsquedas', () => {
  const r = frequentTerms(['Historia de Bogotá colonial', 'Bogotá colonial en 10 minutos', 'Mapas de Bogotá colonial', 'Recetas fáciles'], { exclude: 'historia' });
  assert.equal(r.sample, 4);
  assert.deepEqual(r.terms[0], { term: 'bogotá colonial', docs: 3 });
  assert.ok(!r.terms.some(t => t.term === 'bogotá'), 'la frase cubre la palabra');
  assert.ok(!r.terms.some(t => t.term === 'historia'));
});

const vid = (id, views, daysAgo, dur = 'PT10M') => ({ id, statistics: views === undefined ? {} : { viewCount: String(views) }, snippet: { publishedAt: new Date(Date.parse('2026-12-01T00:00:00Z') - daysAgo * 86400000).toISOString() }, contentDetails: { duration: dur } });
const NOW = Date.parse('2026-12-01T00:00:00Z');

test('comparación dentro del canal: mediana del mismo formato y antigüedad mínima', () => {
  const vids = [vid('top', 5000, 30), ...Array.from({ length: 8 }, (_, i) => vid(`p${i}`, 1000, 40 + i)), vid('new', 9999, 3), vid('short', 100, 30, 'PT45S'), vid('nostats', undefined, 30)];
  const r = channelComparison(vids, NOW);
  assert.equal(r.get('top').status, 'ok');
  assert.equal(r.get('top').ratio, 5);
  assert.equal(r.get('top').n, 8);
  assert.equal(r.get('new').status, 'too-recent');
  assert.equal(r.get('short').status, 'insufficient', 'un corto no se compara con largos');
  assert.equal(r.get('nostats').status, 'no-data');
  assert.match(OUTLIER_METHOD.description, /no es velocidad de crecimiento/);
});

test('muestra insuficiente no produce ratio', () => {
  const r = channelComparison([vid('a', 10, 30), vid('b', 20, 30), vid('c', 30, 30)], NOW);
  assert.equal(r.get('a').status, 'insufficient');
  assert.equal(r.get('a').ratio, undefined);
  assert.equal(median([3, 1, 2, 4]), 2.5);
});

test('resumen explica la base de la propuesta y sus huecos', () => {
  const empty = researchSummary({ title: 'X' });
  assert.equal(empty.ready, false);
  assert.match(empty.text, /menos de 3 ejemplos/);
  const ok = researchSummary({ examples: [1, 2, 3], channels: ['UC1'], evidence: [{ stance: 'favor' }, { stance: 'contra' }], opportunity: 'Hueco local' });
  assert.equal(ok.ready, true);
  assert.match(ok.text, /no predicción/);
});
