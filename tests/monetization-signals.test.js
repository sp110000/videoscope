import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyLink, describeSignals, METHOD, signalsIn, UNKNOWNS } from '../docs/js/monetization-signals.js';

// Synthetic descriptions only.
test('clasifica enlaces por dominio y por parámetros de afiliado; ignora acortadores y enlaces corrientes', () => {
  assert.deepEqual(classifyLink('https://www.patreon.com/canal'), { kind: 'donations', host: 'patreon.com' });
  assert.deepEqual(classifyLink('https://amzn.to/3abc'), { kind: 'affiliate', host: 'amzn.to' });
  assert.deepEqual(classifyLink('https://www.amazon.es/dp/B000?tag=canal-21'), { kind: 'affiliate', host: 'amazon.es' });
  assert.equal(classifyLink('https://www.amazon.es/dp/B000'), null, 'un enlace a Amazon sin etiqueta no es de afiliado');
  assert.deepEqual(classifyLink('https://tienda.myshopify.com/'), { kind: 'store', host: 'tienda.myshopify.com' });
  assert.deepEqual(classifyLink('https://go.hotmart.com/X123'), { kind: 'courses', host: 'go.hotmart.com' });
  assert.deepEqual(classifyLink('https://example.org/producto?ref=canal'), { kind: 'affiliate', host: 'example.org' });
  assert.equal(classifyLink('https://bit.ly/abc'), null);
  assert.equal(classifyLink('https://es.wikipedia.org/wiki/Bogotá'), null);
  assert.equal(classifyLink('https://notpatreon.com/x'), null, 'un dominio que sólo termina igual no cuenta');
  assert.equal(classifyLink('javascript:alert(1)'), null);
});

test('detecta menciones de patrocinio y códigos; la evidencia es corta y no repite el texto', () => {
  const s = signalsIn('Este video está patrocinado por Mapas SA. Usa el código BOGOTA para un 10% de descuento.\nApóyame: https://ko-fi.com/canal y https://ko-fi.com/canal/otra');
  assert.deepEqual(s.map(x => x.kind).sort(), ['code', 'donations', 'sponsor']);
  assert.equal(s.find(x => x.kind === 'donations').evidence, 'ko-fi.com');
  assert.ok(s.every(x => x.evidence.length <= 62));
  assert.deepEqual(signalsIn('Historia de Bogotá. Fuentes: https://es.wikipedia.org/wiki/Bogotá'), []);
  assert.deepEqual(signalsIn(undefined), []);
});

test('resume por canal con el video de cada señal y las promociones declaradas; sin puntuación', () => {
  const up = (channelId, videoId, description) => ({ channelId, channelTitle: channelId === 'A' ? 'Canal A' : 'Canal B', videoId, title: `Video ${videoId}`, description });
  const uploads = [up('A', 'a1', 'https://patreon.com/a'), up('A', 'a2', 'https://patreon.com/a https://amzn.to/x'), up('A', 'a3', 'nada'), up('B', 'b1', 'nada')];
  const [a, b] = describeSignals(uploads, { A: { ids: ['a2', 'zz'], complete: true }, B: { ids: [], complete: true } });
  assert.equal(a.analysed, 3);
  assert.deepEqual(a.kinds.map(k => [k.kind, k.videos]), [['donations', 2], ['affiliate', 1]]);
  assert.deepEqual(a.kinds[0].examples.map(e => e.videoId), ['a1', 'a2']);
  assert.deepEqual([a.declared.count, a.declaredRecent], [2, 1]);
  assert.deepEqual([b.kinds, b.declared.count], [[], 0]);
  assert.equal(describeSignals(uploads, null)[0].declared, null, 'sin búsqueda no se afirma nada sobre promociones declaradas');
  assert.ok(!JSON.stringify(a).match(/score|puntuaci|ingres/i));
  assert.match(UNKNOWNS, /Programa de Socios/);
  assert.ok(METHOD.some(line => /no que gane dinero/.test(line)));
});
