import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewScript, prepublicationChecklist, sentences, WORDS_PER_MINUTE } from '../docs/js/script-review.js';

const by = (r, criterion) => r.checks.find(c => c.criterion === criterion);

test('apertura: relleno inicial y promesa en los primeros ~15 segundos', () => {
  const r = reviewScript('Hola a todos, bienvenidos al canal.\n\nHoy: qué pasó en Bogotá el 9 de abril.', { promise: 'Qué pasó en Bogotá el 9 de abril', keyTerm: 'Bogotazo' });
  assert.equal(by(r, 'Inicio').status, 'revisar');
  assert.equal(by(r, 'Promesa en los primeros ~15 s').status, 'ok');
  const clean = reviewScript('Bogotá, 9 de abril de 1948 [fuente: archivo]. Así empezó todo.', {});
  assert.equal(by(clean, 'Inicio').status, 'ok');
  assert.equal(by(clean, 'Promesa en los primeros ~15 s').status, 'info');
});

test('estructura, redundancia y duración estimada con supuesto visible', () => {
  const long = Array.from({ length: 320 }, (_, i) => `palabra${i}`).join(' ');
  const r = reviewScript(long, {});
  assert.equal(by(r, 'Bloques').status, 'revisar');
  assert.equal(by(r, 'Frases largas').status, 'revisar');
  assert.match(by(r, 'Duración estimada').explanation, new RegExp(`${WORDS_PER_MINUTE} palabras/min \\(supuesto`));
  const rep = reviewScript('La ciudad cambió para siempre aquel día. Otra frase distinta aquí. La ciudad cambió para siempre aquel día.', {});
  assert.equal(by(rep, 'Repeticiones').status, 'revisar');
  assert.match(by(rep, 'Repeticiones').items[0], /2 veces/);
});

test('afirmaciones: cifras, superlativos y absolutos sin fuente; con fuente no se marcan', () => {
  const r = reviewScript('Murieron 3.000 personas. Fue el peor día de la historia. Según El Tiempo, hubo 500 heridos. Nunca se supo la verdad. Llovía.', {});
  const claims = by(r, 'Datos y afirmaciones absolutas');
  assert.equal(claims.status, 'revisar');
  assert.deepEqual(claims.items, ['Murieron 3.000 personas.', 'Fue el peor día de la historia.', 'Nunca se supo la verdad.']);
  assert.equal(r.claims.filter(c => c.sourced).length, 1);
  assert.equal(reviewScript('Hola a todos. Llovía.', {}).claims.length, 0, 'un saludo no es una afirmación');
});

test('coherencia título–miniatura–guion', () => {
  const r = reviewScript('El 9 de abril de 1948 en Bogotá.', { title: 'El Bogotazo explicado', keyTerm: 'Bogotazo', thumbnailText: 'BOGOTÁ ARDE' });
  assert.equal(by(r, 'Término principal en el guion').status, 'revisar');
  assert.match(by(r, 'Título ↔ guion').explanation, /bogotazo, explicado/);
  assert.match(by(r, 'Miniatura ↔ título y guion').explanation, /arde/);
  assert.ok(!JSON.stringify(r).match(/retenci[oó]n (esperada|prevista)|CTR|viral/i));
});

test('lista previa a la publicación: automáticos + confirmaciones manuales', () => {
  const lab = { variants: [{ text: 'El Bogotazo en 10 mapas', chosen: true }], keyTerm: 'Bogotazo', promiseConfirmed: true, thumbnails: [{}], checklist: { rights: true } };
  const review = reviewScript('El Bogotazo [fuente: archivo] ocurrió el 9 de abril de 1948 [fuente: archivo].', {});
  const list = prepublicationChecklist(lab, { decision: { expected: 'Más vistas que la mediana' }, review });
  assert.equal(list.items.filter(i => i.auto).every(i => i.done), true);
  assert.equal(list.ready, false);
  assert.equal(list.pending, 3);
  assert.equal(prepublicationChecklist({}, {}).items.find(i => i.id === 'claims').detail, 'Revisa el guion.');
  assert.deepEqual(sentences('Uno. Dos!\nTres'), ['Uno.', 'Dos!', 'Tres']);
});
