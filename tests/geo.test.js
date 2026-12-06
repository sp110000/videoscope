import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeCountries, countryAt, orthographic, equirectangular, projectRing, searchPlaces, greatCircle, angularDistance, parsePlaceKey } from '../docs/js/geo.js';
import { buildGazetteer, detectMentions, resolvePlaceName, collectRelations, relationProblems, filterRelations, aggregateByPlace, connections, GEO_RELATIONS, CERTAINTY } from '../docs/js/geo-model.js';
import { videoObservation, channelObservation } from '../docs/js/geo-observations.js';
import { ACTORS, checkAction, runAction } from '../docs/js/actions.js';
import { linksOf, refsOf, parseExternalKey, buildGraph, ONTOLOGY_VERSION } from '../docs/js/ontology.js';
import { GOAL_METRICS } from '../docs/js/growth.js';

// Real geometry (Natural Earth, public domain). Every record below is synthetic test data, marked "[PRUEBA]".
const DATA = JSON.parse(readFileSync(new URL('../docs/data/countries-110m.json', import.meta.url)));
const countries = decodeCountries(DATA);
const gaz = buildGazetteer(countries);
const CO = 'geo:country:CO', VE = 'geo:country:VE';

function memoryStore(initial = []) {
  const map = new Map(initial.map(r => [r.id, r]));
  let n = 0;
  return { map, ctx: (extra = {}) => ({ actor: ACTORS.user, now: '2026-12-04T10:00:00.000Z', today: '2026-12-04', newId: () => `id${++n}`, metrics: GOAL_METRICS,
    get: id => map.get(id), store: { save: async r => { map.set(r.id, r); }, remove: async id => { map.delete(id); } }, ...extra }) };
}

test('datos geográficos: Natural Earth 1:110m con procedencia, licencia y fronteras de facto declaradas', () => {
  assert.equal(DATA.format, 'videoscope-geo');
  assert.match(DATA.source.license, /Dominio público/);
  assert.match(DATA.source.boundaries, /De facto/);
  assert.match(DATA.source.sha256, /^[0-9a-f]{64}$/);
  assert.equal(countries.length, 177);
  const co = countries.find(c => c.code === 'CO');
  assert.equal(co.key, CO);
  assert.equal(co.subregionEs, 'América del Sur');
  assert.ok(co.polygons[0][0].length > 10);
  assert.ok(countries.filter(c => !c.code).every(c => c.key.startsWith('geo:area:')), 'unidades sin código ISO no reciben un código inventado');
  assert.ok(countries.find(c => c.code === 'FR') && countries.find(c => c.code === 'NO'), 'Francia y Noruega usan ISO_A2_EH');
});

test('país en un punto: capitales conocidas, océano y bordes sin asignación', () => {
  assert.equal(countryAt([-74.07, 4.71], countries).code, 'CO');
  assert.equal(countryAt([-3.7, 40.42], countries).code, 'ES');
  assert.equal(countryAt([2.35, 48.86], countries).code, 'FR');
  assert.equal(countryAt([15.3, -4.3], countries).code, 'CD');
  assert.equal(countryAt([-30, 0], countries), null);
  assert.equal(countryAt([NaN, 0], countries), null);
});

test('proyecciones: el centro del globo es visible, la antípoda no, e invert deshace project', () => {
  const o = orthographic({ lon0: -74, lat0: 4, r: 100, cx: 200, cy: 150 });
  const [x, y, c] = o.project(-74, 4);
  assert.deepEqual([Math.round(x), Math.round(y)], [200, 150]);
  assert.ok(c > 0.99);
  assert.ok(o.project(106, -4)[2] < 0);
  const back = o.invert(...o.project(-60, 10));
  assert.ok(Math.abs(back[0] + 60) < 1e-6 && Math.abs(back[1] - 10) < 1e-6);
  assert.equal(o.invert(400, 400), null);
  const m = equirectangular({ k: 2, cx: 360, cy: 180 });
  assert.deepEqual(m.invert(...m.project(-74, 4)), [-74, 4]);
  assert.equal(m.invert(-10, 0), null);
  const ring = countries.find(c => c.code === 'CN').polygons[0][0];
  assert.equal(projectRing(ring, o), null, 'un país al otro lado del globo no se dibuja');
  assert.ok(projectRing(countries.find(c => c.code === 'CO').polygons[0][0], o).length > 10);
});

test('arcos de círculo máximo y distancias', () => {
  const path = greatCircle([-74, 4], [-3.7, 40.4], 8);
  assert.equal(path.length, 9);
  assert.ok(Math.abs(path[8][0] + 3.7) < 1e-6);
  assert.ok(Math.abs(angularDistance([0, 0], [90, 0]) - 90) < 1e-9);
  assert.deepEqual(greatCircle([1, 1], [1, 1]), [[1, 1]]);
});

test('búsqueda de lugares: acentos, alias, códigos y orden por calidad', () => {
  assert.equal(searchPlaces('peru', countries)[0].code, 'PE');
  assert.equal(searchPlaces('EEUU', countries)[0].code, 'US');
  assert.equal(searchPlaces('co', countries)[0].code, 'CO');
  assert.deepEqual(searchPlaces('', countries), []);
  assert.deepEqual(parsePlaceKey('geo:country:CO'), { kind: 'country', code: 'CO' });
  assert.equal(parsePlaceKey('geo:country:co'), null);
});

test('menciones: nombres propios exactos, el más largo gana y los ambiguos se marcan', () => {
  const m = detectMentions('Crisis en Colombia y la República Democrática del Congo; chile picante; Georgia; EE. UU.', gaz);
  assert.deepEqual(m.map(x => x.key), [CO, 'geo:country:CD', 'geo:country:GE', 'geo:country:US']);
  assert.equal(m.find(x => x.key === 'geo:country:GE').ambiguous, true);
  assert.ok(!m.some(x => x.key === 'geo:country:CL'), '«chile» en minúscula no es el país');
  assert.ok(!m.some(x => x.key === 'geo:country:CG'), 'no se duplica el Congo');
  assert.equal(resolvePlaceName('colombia', gaz), CO);
  assert.equal(resolvePlaceName('Latam', gaz), null);
  assert.equal(resolvePlaceName('Congo', gaz), null, 'un nombre ambiguo no se resuelve solo');
});

test('integridad: una relación sin fuente, fecha, certeza o evidencia se rechaza y no se dibuja', () => {
  assert.deepEqual(relationProblems({ place: CO, relation: 'tema', subject: { ref: 'r1' }, source: 's', evidence: 'e', at: '2026-12-04T00:00:00Z', certainty: 'declarada' }), []);
  const p = relationProblems({ place: 'Colombia', relation: 'grabado-en', subject: {}, source: '', evidence: '', at: '', certainty: 'segura' });
  assert.equal(p.length, 7);
  const { relations, rejected } = collectRelations({ records: [{ id: 'r1', type: 'research', title: '[PRUEBA] Agua', places: [{ key: CO, relation: 'tema', note: '', at: '2026-12-04T00:00:00Z' }] }], gazetteer: gaz, countries });
  assert.equal(relations.filter(r => r.relation === 'tema').length, 0);
  assert.equal(rejected.length, 1);
  assert.match(rejected[0].problems.join(), /sin evidencia/);
  for (const def of Object.values(GEO_RELATIONS)) assert.ok(CERTAINTY[def.certainty] && def.note.length > 40);
});

test('tipos de relación distintos: asociación propia, mención, fuente, ubicación declarada, canal, disponibilidad, región y audiencia', () => {
  const at = '2026-12-04T10:00:00.000Z';
  const records = [
    { id: 'r1', type: 'research', title: '[PRUEBA] Agua en La Guajira', opportunity: 'Comparar con Venezuela', evidence: [], places: [{ key: CO, relation: 'tema', note: 'La investigación trata La Guajira', at, by: 'usuario' }], updatedAt: at },
    { id: 's1', type: 'source', subtype: 'news', title: '[PRUEBA] Diario', country: 'Colombia', updatedAt: at },
    { id: 's2', type: 'source', subtype: 'news', title: '[PRUEBA] Agencia', country: 'Latam', updatedAt: at },
    { id: 'a1', type: 'analytics-import', reportType: 'country', source: 'youtube-analytics-api', title: '[PRUEBA] Audiencia', periodStart: '2026-11-01', periodEnd: '2026-11-30', importedAt: at,
      countries: [{ country: 'CO', metrics: { views: 120 } }, { country: 'ZZ', metrics: { views: 3 } }] }
  ];
  const observations = {
    videos: [
      videoObservation({ id: 'AAAAAAAAAAA', snippet: { title: '[PRUEBA] Viaje', channelId: 'UC' + 'a'.repeat(22) }, recordingDetails: { location: { latitude: 4.71, longitude: -74.07 } }, contentDetails: { regionRestriction: { blocked: ['VE', 'xx'] } } }, at),
      videoObservation({ id: 'BBBBBBBBBBB', snippet: { title: '[PRUEBA] Sin ubicación' }, recordingDetails: { location: { latitude: 0, longitude: 0 } } }, at)
    ],
    channels: [channelObservation({ id: 'UC' + 'a'.repeat(22), snippet: { title: '[PRUEBA] Canal', country: 'ES' } }, at)],
    regionResults: [{ regionCode: 'MX', query: 'agua', items: [{ id: 'CCCCCCCCCCC', title: '[PRUEBA] Resultado' }], fetchedAt: at }]
  };
  const { relations, unresolved, rejected } = collectRelations({ records, observations, gazetteer: gaz, countries });
  assert.equal(rejected.length, 0);
  const kinds = r => relations.filter(x => x.relation === r);
  assert.deepEqual(kinds('tema').map(r => r.place), [CO]);
  assert.ok(kinds('mencion').some(r => r.place === VE && r.certainty === 'baja' && r.evidence.includes('Venezuela')));
  assert.deepEqual(kinds('pais-fuente').map(r => r.place), [CO]);
  assert.ok(unresolved.some(u => u.text === 'Latam'), 'un país escrito que no se reconoce no recibe ubicación');
  assert.deepEqual(kinds('ubicacion-declarada').map(r => [r.place, r.certainty]), [[CO, 'media']]);
  assert.equal(observations.videos[1].location, null, '0,0 heredado no se coloca en el mapa');
  assert.deepEqual(kinds('disponibilidad').map(r => [r.place, r.value]), [[VE, 'bloqueado']]);
  assert.deepEqual(kinds('pais-canal').map(r => r.place), ['geo:country:ES']);
  assert.deepEqual(kinds('resultados-region').map(r => r.place), ['geo:country:MX']);
  assert.deepEqual(kinds('audiencia').map(r => [r.place, r.value, r.provenance]), [[CO, 120, 'authorized']]);
  assert.ok(unresolved.some(u => u.text === 'ZZ'));
  for (const r of relations) assert.deepEqual(relationProblems(r), []);
  assert.ok(relations.filter(r => !r.persisted).every(r => GEO_RELATIONS[r.relation].persisted === false));
  const links = connections(relations, observations);
  assert.ok(links.some(l => l.kind === 'canal-video' && l.from === 'geo:country:ES' && l.to === CO));

  const places = aggregateByPlace(relations);
  assert.equal(places.get(CO).dossier, 1);
  assert.ok(places.get(CO).signals >= 3);
  assert.equal(filterRelations(relations, { coverage: 'con-expediente' }).every(r => r.place === CO), true);
  assert.ok(filterRelations(relations, { coverage: 'sin-expediente' }).every(r => r.place !== CO));
  assert.deepEqual([...new Set(filterRelations(relations, { groups: ['autorizada'] }).map(r => r.relation))], ['audiencia']);
  assert.equal(filterRelations(relations, { topic: 'guajira' }).length >= 1, true);
  assert.equal(filterRelations(relations, { from: '2026-12-05' }).length, 0);
  assert.deepEqual([...new Set(filterRelations(relations, { layers: ['pais-canal'] }).map(r => r.relation))], ['pais-canal']);
});

test('ontología v2: lugares como claves externas y enlaces «se refiere al lugar» indexados', () => {
  assert.equal(ONTOLOGY_VERSION, 2);
  assert.deepEqual(parseExternalKey(CO), { kind: 'place', scheme: 'country', id: 'CO' });
  const research = { id: 'r1', type: 'research', title: 'x', places: [{ key: CO, relation: 'tema', note: 'porque sí', at: 'x' }, { key: 'nope', note: 'x' }] };
  assert.deepEqual(refsOf(research), [CO]);
  const h = { id: 'h1', type: 'hypothesis', statement: 'Hipótesis', researchId: 'r1', decisionId: 'd1', places: [{ key: VE, note: 'abc' }] };
  assert.deepEqual(linksOf(h).map(l => l.type).sort(), ['basedOn', 'becameDecision', 'concerns']);
  const g = buildGraph([research, h]);
  assert.deepEqual(g.incoming(CO).map(l => l.source), ['r1']);
  assert.ok(g.neighbourhood(CO, 3).includes('h1'));
});

test('acciones: asociar exige justificación; hipótesis → decisión → proyecto con tareas', async () => {
  const { map, ctx } = memoryStore([{ id: 'r1', type: 'research', title: '[PRUEBA] Agua en La Guajira', places: [] }, { id: 'n1', type: 'work-item', title: 'x' }]);
  assert.match(checkAction('place.link', { recordId: 'r1', key: CO, note: '' }, ctx()).failures.join(' '), /sin justificación no se registra/);
  assert.match(checkAction('place.link', { recordId: 'n1', key: CO, note: 'abc' }, ctx()).failures.join(' '), /no admite lugares/);
  assert.match(checkAction('place.link', { recordId: 'r1', key: 'Colombia', note: 'abc' }, ctx()).failures.join(' '), /lugar válido/);
  await runAction('place.link', { recordId: 'r1', key: CO, note: 'Trata La Guajira' }, ctx());
  assert.deepEqual(map.get('r1').places.map(p => [p.key, p.relation, p.by]), [[CO, 'tema', 'usuario']]);
  assert.match(checkAction('place.link', { recordId: 'r1', key: CO, note: 'otra vez' }, ctx()).failures.join(' '), /ya está asociado/);
  // Pin (0.38.0): a city of that country, with justification and source; removing it keeps the country association.
  const city = { id: 1159151343, name: 'Medellín', lon: -75.577, lat: 6.277, iso2: 'CO' };
  assert.match(checkAction('place.pin', { recordId: 'r1', key: CO, city, note: 'ab', source: 'x' }, ctx()).failures.join(' '), /sin justificación no se fija.*fuente|fuente/);
  assert.match(checkAction('place.pin', { recordId: 'r1', key: CO, city: { ...city, iso2: 'VE' }, note: 'abc', source: 'abc' }, ctx()).failures.join(' '), /no pertenece/);
  assert.match(checkAction('place.pin', { recordId: 'r1', key: VE, city, note: 'abc', source: 'abc' }, ctx()).failures.join(' '), /Primero asocia/);
  await runAction('place.pin', { recordId: 'r1', key: CO, city, note: '[PRUEBA] Ocurre en Medellín', source: '[PRUEBA] guion' }, ctx());
  assert.equal(map.get('r1').places[0].pin.name, 'Medellín');
  await runAction('place.unpin', { recordId: 'r1', key: CO }, ctx());
  assert.equal(map.get('r1').places[0].pin, undefined); assert.equal(map.get('r1').places[0].key, CO);

  assert.match(checkAction('hypothesis.create', { statement: 'Corta', places: [] }, ctx()).failures.join(' '), /al menos 10/);
  assert.match(checkAction('hypothesis.create', { statement: 'Una hipótesis suficientemente larga', places: [{ key: CO, note: '' }] }, ctx()).failures.join(' '), /refutaría.*justificación|justificación/);
  const { saved: [h] } = await runAction('hypothesis.create', { statement: '[PRUEBA] Un explicador sobre el agua en La Guajira interesa a la audiencia', rationale: 'Evidencia de la investigación', falsifier: 'Menos de 100 vistas en 30 días',
    researchId: 'r1', places: [{ key: CO, note: 'Seleccionado en el mapa' }] }, ctx());
  assert.equal(h.type, 'hypothesis');
  assert.deepEqual(refsOf(h).sort(), [CO, 'r1'].sort());

  assert.match(checkAction('hypothesis.to-decision', { hypothesisId: h.id, question: '¿Producimos?', options: [{ id: 'a', text: 'Sí' }], chosen: 'a' }, ctx()).failures.join(' '), /dos opciones.*razón|razón/);
  const { saved } = await runAction('hypothesis.to-decision', { hypothesisId: h.id, question: '¿Producimos el explicador?', options: [{ id: 'a', text: 'Producirlo' }, { id: 'b', text: 'Investigar más' }], chosen: 'a', reason: 'La evidencia a favor es suficiente', owner: 'Editora' }, ctx());
  const d = saved.find(r => r.type === 'decision');
  assert.equal(d.status, 'decidida');
  assert.equal(d.hypothesisId, h.id);
  assert.equal(d.researchId, 'r1');
  assert.match(d.places[0].note, /Heredado de la hipótesis/);
  assert.equal(map.get(h.id).decisionId, d.id);
  assert.match(checkAction('hypothesis.to-decision', { hypothesisId: h.id, question: 'x', options: [{ id: 'a', text: 'a' }, { id: 'b', text: 'b' }] }, ctx()).failures.join(' '), /ya tiene una decisión/);

  const { saved: projectSaved } = await runAction('decision.to-project', { decisionId: d.id }, ctx());
  assert.equal(projectSaved.filter(r => r.type === 'work-item').length, 4);
  assert.equal(map.get(d.id).status, 'en preparación');
  const g = buildGraph([...map.values()]);
  assert.ok(g.neighbourhood(CO, 2).includes(d.id), 'la decisión queda enlazada al lugar');
  assert.ok(g.neighbourhood(d.id, 1).includes(h.id));
});

test('respaldo: lugares, hipótesis y audiencia por país hacen ida y vuelta; un lugar sin justificación se rechaza', async () => {
  const { createBackup, validateBackup } = await import('../docs/js/backup.js');
  const at = '2026-12-04T10:00:00.000Z';
  const place = { key: CO, relation: 'tema', note: 'Trata La Guajira', at, by: 'usuario' };
  const records = [
    { id: 'r1', type: 'research', title: '[PRUEBA] Agua', terms: [], examples: [], channels: [], evidence: [], opportunity: '', proposal: {}, status: 'abierta', places: [place], refs: [CO], createdAt: at },
    { id: 'h1', type: 'hypothesis', title: '[PRUEBA] H', statement: '[PRUEBA] H', rationale: '', falsifier: 'x', status: 'abierta', researchId: 'r1', decisionId: '', places: [place], createdAt: at },
    { id: 'a1', type: 'analytics-import', source: 'youtube-analytics-api', reportType: 'country', title: '[PRUEBA] Audiencia', fileName: 'api', fingerprint: 'a'.repeat(64), importedAt: at, periodStart: '2026-11-01', periodEnd: '2026-11-30',
      recognized: [], metrics: ['views'], videos: [], days: [], countries: [{ country: 'CO', metrics: { views: 5 } }], totals: null, createdAt: at }
  ];
  const bundle = JSON.parse(await createBackup(records, at));
  assert.ok(!('refs' in bundle.records[0]));
  assert.equal(validateBackup(bundle).length, 3);
  const bad = structuredClone(bundle); bad.records[0].places[0].note = '';
  assert.throws(() => validateBackup(bad), /places/);
  const bad2 = structuredClone(bundle); bad2.records[2].countries[0].country = 'Colombia';
  assert.throws(() => validateBackup(bad2), /analítica/);
});

test('audiencia por país: último informe, cuota sobre países identificados y comparación sólo si es válida', async () => {
  const { audienceInCountry } = await import('../docs/js/geo-model.js');
  const rep = (id, start, end, co, us, extra = {}) => ({ id, reportType: 'country', periodStart: start, periodEnd: end, importedAt: `${end}T12:00:00Z`, channelLabel: 'Mi canal',
    countries: [{ country: 'CO', metrics: { views: co } }, { country: 'US', metrics: { views: us } }], ...extra });
  assert.equal(audienceInCountry([], 'CO'), null);
  const nov = rep('nov', '2026-11-01', '2026-11-30', 600, 400), oct = rep('oct', '2026-10-02', '2026-10-31', 300, 300);
  const only = audienceInCountry([nov], 'CO');
  assert.deepEqual([only.views, only.share, only.days, only.comparison], [600, 0.6, 30, null]);
  assert.match(only.reason, /Sólo hay un informe/);
  const both = audienceInCountry([oct, nov], 'CO');
  assert.equal(both.current.id, 'nov');
  assert.deepEqual([both.comparison.before, both.comparison.change, both.comparison.relative], [300, 300, 1]);
  assert.match(audienceInCountry([rep('o', '2026-11-15', '2026-12-14', 1, 1), nov], 'CO').reason, /se solapan/);
  assert.match(audienceInCountry([rep('o', '2026-10-01', '2026-10-31', 1, 1), nov], 'CO').reason, /número de días distinto/);
  assert.equal(audienceInCountry([{ ...oct, channelLabel: 'Otro canal' }, nov], 'CO').comparison, null, 'no compara canales distintos');
  assert.equal(audienceInCountry([nov], 'FR').views, null);
});

test('lo más popular: idiomas declarados y duración, contando lo que falta', async () => {
  const { describePopular } = await import('../docs/js/youtube.js');
  const d = describePopular([{ audioLanguage: 'es-419', durationSeconds: 60 }, { audioLanguage: 'es', durationSeconds: 600 }, { audioLanguage: 'en', durationSeconds: null }, { audioLanguage: '', durationSeconds: 200 }]);
  assert.deepEqual(d.languages, [{ code: 'es', n: 2 }, { code: 'en', n: 1 }]);
  assert.deepEqual([d.noLang, d.short, d.long, d.noDuration, d.count], [1, 1, 2, 1, 4]);
});

test('punto subsolar aproximado y noche: equinoccio, solsticio y mediodía UTC', async () => {
  const { subsolarPoint, isNightAt } = await import('../docs/js/geo.js');
  const eq = subsolarPoint(new Date('2026-03-20T12:00:00Z'));
  assert.ok(Math.abs(eq.lat) < 1.5, `declinación ${eq.lat}`);
  assert.ok(Math.abs(eq.lon) < 5, `longitud ${eq.lon}`);
  const june = subsolarPoint(new Date('2026-06-21T00:00:00Z'));
  assert.ok(june.lat > 22.5 && june.lat < 24, `declinación ${june.lat}`);
  assert.ok(Math.abs(Math.abs(june.lon) - 180) < 5, `longitud ${june.lon}`);
  assert.equal(isNightAt([0, 0], eq), false, 'Greenwich a mediodía es de día');
  assert.equal(isNightAt([180, 0], eq), true, 'el antimeridiano a mediodía UTC es de noche');
});

test('paintOrthographic: una ventana de la esfera es la misma parte de la esfera entera; con «smooth», mezcla texeles vecinos', async () => {
  const { paintOrthographic } = await import('../docs/js/geo.js');
  const sw = 16, sh = 8, data = new Uint8ClampedArray(sw * sh * 4);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) data.set([x * 16, y * 32, (x * 7 + y * 13) % 256, 255], (y * sw + x) * 4);
  const src = { width: sw, height: sh, data };
  const n = 60, full = { width: n, height: n, data: new Uint8ClampedArray(n * n * 4) };
  paintOrthographic(src, full, { lon0: 20, lat0: 30 });
  // The window [12, 12) + 25 × 18 of that disc, painted on its own.
  const w = 25, h = 18, win = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  paintOrthographic(src, win, { lon0: 20, lat0: 30, r: n / 2, x0: 12, y0: 12 });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = [...win.data.slice((y * w + x) * 4, (y * w + x) * 4 + 4)], b = [...full.data.slice(((y + 12) * n + x + 12) * 4, ((y + 12) * n + x + 12) * 4 + 4)];
    assert.deepEqual(a, b, `(${x}, ${y})`);
  }
  // Bilinear sampling: two texels, black and white, on the equator; between them the colour is a mix, not one of them.
  const two = { width: 2, height: 1, data: new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]) };
  const one = { width: 1, height: 1, data: new Uint8ClampedArray(4) };
  paintOrthographic(two, one, { lon0: 0, lat0: 0, smooth: true }); // midway between the centres of the two texels (−90° and 90°)
  assert.ok(one.data[0] > 100 && one.data[0] < 155, `mezcla ${one.data[0]}`);
  assert.equal(one.data[3], 255);
  paintOrthographic(two, one, { lon0: 0, lat0: 0 });
  assert.ok([0, 255].includes(one.data[0]), 'sin «smooth», el texel más cercano');
  // Wraps around the antimeridian: at 180° it mixes the last and the first texel.
  paintOrthographic(two, one, { lon0: 180, lat0: 0, smooth: true });
  assert.ok(one.data[0] > 100 && one.data[0] < 155, `antimeridiano ${one.data[0]}`);
});

test('paintOrthographic maps the texture with the same geometry as orthographic().invert', async () => {
  const { paintOrthographic, orthographic: ortho } = await import('../docs/js/geo.js');
  // Synthetic texture: west half red, east half blue, northern quarter green row band.
  const sw = 8, sh = 4, data = new Uint8ClampedArray(sw * sh * 4);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const i = (y * sw + x) * 4; data.set(y === 0 ? [0, 255, 0, 255] : x < 4 ? [255, 0, 0, 255] : [0, 0, 255, 255], i); }
  const n = 41, out = { width: n, height: n, data: new Uint8ClampedArray(n * n * 4) };
  paintOrthographic({ width: sw, height: sh, data }, out, { lon0: -90, lat0: 0 });
  const px = (x, y) => [...out.data.slice((y * n + x) * 4, (y * n + x) * 4 + 4)];
  assert.deepEqual(px(20, 20), [255, 0, 0, 255]);
  assert.deepEqual(px(0, 0), [0, 0, 0, 0]);
  assert.deepEqual(px(20, 1), [0, 255, 0, 255]);
  paintOrthographic({ width: sw, height: sh, data }, out, { lon0: 90, lat0: 0 });
  assert.deepEqual(px(20, 20), [0, 0, 255, 255]);
  // Agreement with invert on an off-centre pixel.
  const p = ortho({ lon0: 30, lat0: 40, r: n / 2, cx: n / 2, cy: n / 2 }).invert(30.5, 12.5);
  paintOrthographic({ width: sw, height: sh, data }, out, { lon0: 30, lat0: 40 });
  const expected = p[1] >= 45 ? [0, 255, 0, 255] : p[0] < 0 ? [255, 0, 0, 255] : [0, 0, 255, 255];
  assert.deepEqual(px(30, 12), expected);
});

test('leyenda de audiencia: cifras del último informe, sin estimar, y cambios sólo con un periodo anterior comparable', async () => {
  const { audienceSummary } = await import('../docs/js/geo-model.js');
  const rep = (start, end, rows, channelLabel = 'Canal [PRUEBA]') => ({ reportType: 'country', source: 'youtube-analytics-api', channelLabel, periodStart: start, periodEnd: end, countries: Object.entries(rows).map(([country, views]) => ({ country, metrics: { views } })) });
  assert.equal(audienceSummary([]), null);
  const one = audienceSummary([rep('2026-11-01', '2026-11-30', { CO: 600, MX: 300, ZZ: 50, PE: 100 })]);
  assert.equal(one.total, 1000); assert.equal(one.days, 30);
  assert.deepEqual(one.top.map(r => [r.code, r.views]), [['CO', 600], ['MX', 300], ['PE', 100]]);
  assert.equal(one.top[0].share, 0.6);
  assert.equal(one.previous, null); assert.match(one.reason, /Sólo hay un informe/);
  assert.deepEqual(one.changes, []);
  const two = audienceSummary([rep('2026-11-01', '2026-11-30', { CO: 600, MX: 300, PE: 100 }), rep('2026-10-02', '2026-10-31', { CO: 400, MX: 500, AR: 10 })]);
  assert.equal(two.previous.periodEnd, '2026-10-31');
  assert.deepEqual(two.rises.map(r => [r.code, r.change]), [['CO', 200]]);
  assert.deepEqual(two.falls.map(r => [r.code, r.change]), [['MX', -200]]);
  assert.ok(!two.changes.some(c => c.code === 'PE' || c.code === 'AR')); // missing in one report: not compared
  const other = audienceSummary([rep('2026-11-01', '2026-11-30', { CO: 600 }), rep('2026-10-01', '2026-10-31', { CO: 400 })]);
  assert.equal(other.previous, null); assert.match(other.reason, /número de días distinto/);
});
