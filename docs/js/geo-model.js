// Geographic relations of VideoScope objects. Integrity rules (see GEO.md):
// 1. No location without evidence: every relation carries source, date, certainty and the evidence itself;
//    relations missing any of them are rejected and counted, never drawn.
// 2. Relation types are not interchangeable: declared video location ≠ mentioned place ≠ channel country ≠
//    availability region ≠ authorized audience geography ≠ place you associated. The UI always labels them.
// 3. A video about a place is never presented as recorded there. The user's own location is never requested.
import { countryAt, isPlaceKey, normalizeText } from './geo.js';

export const CERTAINTY = {
  declarada: 'Declarada (no verificada)',
  alta: 'Alta (dato oficial)',
  media: 'Media (calculada con fronteras simplificadas 1:110m)',
  baja: 'Baja (mención en un texto)',
  'muy-baja': 'Muy baja (nombre ambiguo en un texto)',
  atribuida: 'Atribuida por GDELT al medio (no verificada)'
};

export const GEO_RELATIONS = {
  tema: { label: 'Lugar asociado por ti', provenance: 'plan', certainty: 'declarada', persisted: true,
    note: 'Asociación editorial que registraste con su justificación. No es una medición ni indica dónde se grabó nada.' },
  mencion: { label: 'Lugar mencionado en un texto', provenance: 'calculation', certainty: 'baja', persisted: false,
    note: 'El nombre aparece en el texto. No indica que el contenido trate sobre el lugar ni que se grabara allí. Puedes confirmarla como asociación propia.' },
  'ubicacion-declarada': { label: 'Ubicación declarada del video', provenance: 'official', certainty: 'media', persisted: false,
    note: 'recordingDetails.location de YouTube Data API: ubicación que asoció quien subió el video. YouTube marcó latitud y longitud como obsoletas el 1 de junio de 2017 y vacía el campo al subir o editar un video: sólo pueden aparecer coordenadas heredadas, que no prueban dónde se grabó. El país se calcula con fronteras 1:110m.' },
  'pais-canal': { label: 'País declarado del canal', provenance: 'official', certainty: 'declarada', persisted: false,
    note: 'snippet.country de YouTube Data API: país con el que el propietario asocia el canal. No es el lugar de sus videos ni de su audiencia.' },
  disponibilidad: { label: 'Restricción regional del video', provenance: 'official', certainty: 'alta', persisted: false,
    note: 'contentDetails.regionRestriction: países donde el video se permite o se bloquea. No indica tema ni origen. Si YouTube no envía restricción, no se dibuja nada.' },
  'resultados-region': { label: 'Resultado para espectadores de la región', provenance: 'official', certainty: 'alta', persisted: false,
    note: 'search.list con regionCode: lo que YouTube muestra a espectadores de ese país. No indica tema, origen ni lugar de grabación.' },
  audiencia: { label: 'Audiencia de tu canal por país', provenance: 'authorized', certainty: 'alta', persisted: false,
    note: 'YouTube Analytics API, dimensión country, con tu autorización OAuth: país del espectador según YouTube. «ZZ» (no identificado) no se asigna a ningún lugar.' },
  'prensa-pais': { label: 'Noticia de un medio del país', provenance: 'press', certainty: 'atribuida', persisted: false,
    note: 'GDELT DOC 2.0: artículo publicado por un medio al que GDELT asigna este país. Es el país del medio, no el lugar del que trata la noticia. Sólo titular y enlace, en memoria.' },
  'prensa-menciona': { label: 'Noticia que menciona el país', provenance: 'press', certainty: 'baja', persisted: false,
    note: 'Lote de 15 minutos de GDELT (GKG 2.1): GDELT detectó automáticamente un lugar de este país en el texto del artículo. Puede ser un lugar secundario o un error de detección; no es el país del medio. Sólo titular y enlace, en memoria.' },
  'red-social': { label: 'Publicación que nombra el país', provenance: 'social', certainty: 'baja', persisted: false,
    note: 'Bluesky (búsqueda pública) o Mastodon (etiqueta pública de mastodon.social): la publicación contiene el nombre del país. Es lo que dice alguien, no una noticia verificada, ni indica dónde está su autor. Sólo extracto y enlace, en memoria.' },
  'actualidad-wiki': { label: 'Acontecimiento de Wikipedia que nombra el país', provenance: 'reference', certainty: 'baja', persisted: false,
    note: 'Portal «Current events» de la Wikipedia en inglés (CC BY-SA): resumen diario de acontecimientos con sus fuentes. El apartado nombra el país; no significa que ocurra allí. En memoria.' },
  'pais-fuente': { label: 'País declarado de una fuente', provenance: 'observation', certainty: 'declarada', persisted: true,
    note: 'País que escribiste para la fuente en el directorio. Describe la fuente, no cada noticia.' }
};

export const PROVENANCE_GROUPS = {
  propia: { label: 'Propia (tus asociaciones y fuentes)', provenance: ['plan', 'observation'] },
  oficial: { label: 'Oficial de YouTube (en vivo)', provenance: ['official'] },
  autorizada: { label: 'Autorizada (OAuth)', provenance: ['authorized'] },
  calculo: { label: 'Cálculo propio (menciones)', provenance: ['calculation'] },
  prensa: { label: 'Prensa y Wikipedia (en vivo)', provenance: ['press', 'reference'] },
  redes: { label: 'Redes abiertas: Bluesky y Mastodon (en vivo)', provenance: ['social'] }
};

/** Object types that can carry place associations (record.places). */
export const PLACEABLE = ['research', 'decision', 'editorial-note', 'hypothesis', 'project'];
export const ASSOCIATION_RELATIONS = ['tema'];

// Names that often refer to something else (a person, a US state, two countries…).
const AMBIGUOUS = new Set(['Georgia', 'Jordan', 'Chad', 'Congo', 'Guinea', 'Niger', 'Israel', 'Kenia', 'Jersey', 'Dominica', 'Salvador', 'Victoria']);

const escapeRegExp = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Builds the name index used for mentions and for resolving typed country names. */
export function buildGazetteer(countries) {
  const entries = new Map();
  const add = (name, c) => {
    const n = String(name || '').trim();
    if (n.length < 3) return;
    const prev = entries.get(n);
    if (prev && prev.key !== c.key) prev.conflict = true;
    else if (!prev) entries.set(n, { name: n, key: c.key, ambiguous: AMBIGUOUS.has(n) });
  };
  for (const c of countries) for (const n of [c.name, c.neName, c.en, ...c.alt]) add(n, c);
  const list = [...entries.values()].map(e => ({ ...e, ambiguous: e.ambiguous || !!e.conflict })).sort((a, b) => b.name.length - a.name.length);
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(${list.map(e => escapeRegExp(e.name)).join('|')})(?![\\p{L}\\p{N}])`, 'gu');
  const byNormalized = new Map();
  for (const e of list) if (!e.ambiguous || !byNormalized.has(normalizeText(e.name))) byNormalized.set(normalizeText(e.name), e);
  for (const c of countries) if (c.code) byNormalized.set(c.code.toLowerCase(), { name: c.code, key: c.key, ambiguous: false });
  return { list, pattern, byNormalized, byKey: new Map(countries.map(c => [c.key, c])) };
}

/** Exact place mentions in a text (case-sensitive proper names; longest name wins). */
export function detectMentions(text, gazetteer) {
  const s = String(text || '');
  if (!s || !gazetteer.list.length) return [];
  const out = [];
  gazetteer.pattern.lastIndex = 0;
  for (const m of s.matchAll(gazetteer.pattern)) {
    const entry = gazetteer.list.find(e => e.name === m[1]);
    if (!entry) continue;
    const start = Math.max(0, m.index - 50), end = Math.min(s.length, m.index + m[1].length + 50);
    out.push({ key: entry.key, name: entry.name, ambiguous: entry.ambiguous, snippet: `${start > 0 ? '…' : ''}${s.slice(start, end).replace(/\s+/g, ' ').trim()}${end < s.length ? '…' : ''}` });
  }
  return out;
}

/** Resolves a country typed by the user (exact name or ISO code, accents and case ignored). */
export function resolvePlaceName(text, gazetteer) {
  const e = gazetteer.byNormalized.get(normalizeText(text));
  return e && !e.ambiguous ? e.key : null;
}

const TEXT_FIELDS = {
  research: r => [['título', r.title], ['oportunidad', r.opportunity], ...(r.evidence || []).map(e => ['evidencia', e.text]), ['propuesta', r.proposal?.title], ['ángulo', r.proposal?.angle]],
  'editorial-note': r => [['título', r.title], ['texto', r.body]],
  decision: r => [['título', r.title], ['pregunta', r.question], ['hallazgo', r.finding], ['hipótesis', r.hypothesis]],
  hypothesis: r => [['enunciado', r.statement], ['fundamento', r.rationale]],
  project: r => [['título', r.title], ['descripción', r.body]],
  'editorial-item': r => [['titular', r.title]]
};
const TYPE_LABELS = { research: 'Investigación', decision: 'Decisión', 'editorial-note': 'Observación', hypothesis: 'Hipótesis', project: 'Proyecto', 'editorial-item': 'Ficha editorial', source: 'Fuente', 'analytics-import': 'Informe de analítica' };
export const subjectLabel = type => TYPE_LABELS[type] || type;

const isoDate = v => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : '');
function make(relation, place, subject, { source, evidence, at, certainty, value, persisted, provenance, pin } = {}) {
  const def = GEO_RELATIONS[relation];
  return { place, relation, subject, source: source || '', evidence: evidence || '', at: isoDate(at), certainty: certainty || def?.certainty || '', provenance: provenance || def?.provenance || '',
    value: value ?? null, persisted: persisted ?? !!def?.persisted, ...(pin ? { pin } : {}) };
}

/** A pin (0.38.0) is shown only with its city, coordinates, justification and source; otherwise the association stays at country level. */
export function validPin(pin) {
  if (!pin || typeof pin !== 'object') return null;
  const ok = Number.isFinite(pin.lon) && Number.isFinite(pin.lat) && Math.abs(pin.lon) <= 180 && Math.abs(pin.lat) <= 90
    && String(pin.name || '').trim() && String(pin.note || '').trim().length >= 3 && String(pin.source || '').trim().length >= 3;
  return ok ? { city: pin.city, name: String(pin.name).trim(), lon: pin.lon, lat: pin.lat, note: String(pin.note).trim(), source: String(pin.source).trim(), at: isoDate(pin.at) } : null;
}

/** Returns the reasons a relation cannot be shown. An empty list means it is valid. */
export function relationProblems(r) {
  const problems = [];
  if (!isPlaceKey(r?.place)) problems.push('lugar no válido');
  if (!GEO_RELATIONS[r?.relation]) problems.push('tipo de relación desconocido');
  if (!r?.subject?.ref) problems.push('sin objeto relacionado');
  if (!String(r?.source || '').trim()) problems.push('sin fuente');
  if (!String(r?.evidence || '').trim()) problems.push('sin evidencia');
  if (!r?.at) problems.push('sin fecha');
  if (!CERTAINTY[r?.certainty]) problems.push('sin grado de certeza');
  return problems;
}

/**
 * Collects every geographic relation with evidence from local records and in-memory API observations.
 * observations = { videos, channels, regionResults, audience, news } (see geo-observations.js).
 */
export function collectRelations({ records = [], observations = {}, gazetteer, countries = [] }) {
  const relations = [], rejected = [], unresolved = [];
  const push = r => { const p = relationProblems(r); if (p.length) rejected.push({ relation: r, problems: p }); else relations.push(r); };
  for (const rec of records) {
    const subject = { ref: rec.id, kind: 'record', type: rec.type, title: rec.title || rec.statement || rec.id };
    if (PLACEABLE.includes(rec.type)) {
      for (const p of Array.isArray(rec.places) ? rec.places : []) {
        push(make(p.relation === 'tema' ? 'tema' : p.relation, p.key, subject, { source: `Asociación registrada por ${p.by || 'usuario'}`, evidence: p.note, at: p.at, pin: validPin(p.pin) }));
      }
    }
    const fields = TEXT_FIELDS[rec.type]?.(rec) || [];
    const seen = new Set();
    for (const [field, text] of fields) {
      for (const m of detectMentions(text, gazetteer)) {
        const k = `${m.key}|${field}`;
        if (seen.has(k)) continue;
        seen.add(k);
        push(make('mencion', m.key, subject, { source: `Texto propio (${field})`, evidence: `«${m.snippet}»`, at: rec.updatedAt || rec.createdAt, certainty: m.ambiguous ? 'muy-baja' : 'baja', value: m.name }));
      }
    }
    if (rec.type === 'source' && String(rec.country || '').trim()) {
      const key = resolvePlaceName(rec.country, gazetteer);
      if (key) push(make('pais-fuente', key, subject, { source: 'Directorio de fuentes (campo país)', evidence: `País indicado: «${rec.country}»`, at: rec.updatedAt || rec.createdAt }));
      else unresolved.push({ subject, text: rec.country, reason: 'El país escrito no coincide con un país conocido; no se asigna ninguna ubicación.' });
    }
    if (rec.type === 'analytics-import' && rec.reportType === 'country') collectAudience(rec, { ref: rec.id, kind: 'record', type: rec.type, title: rec.title }, gazetteer, push, unresolved);
  }
  for (const v of observations.videos || []) {
    const subject = { ref: `yt:video:${v.id}`, kind: 'video', type: 'video', title: v.title || v.id };
    if (v.location) {
      const c = countryAt([v.location.longitude, v.location.latitude], countries);
      const coords = `${v.location.latitude.toFixed(3)}, ${v.location.longitude.toFixed(3)}`;
      if (c) push(make('ubicacion-declarada', c.key, subject, { source: 'YouTube Data API · videos.list (recordingDetails)', evidence: `Coordenadas declaradas ${coords}`, at: v.fetchedAt, value: v.location }));
      else unresolved.push({ subject, text: coords, reason: 'Coordenadas declaradas fuera de los países a resolución 1:110m (mar, isla pequeña o frontera); se muestran como punto, sin país.' });
    }
    for (const code of v.regionRestriction?.allowed || []) push(make('disponibilidad', `geo:country:${code}`, subject, { source: 'YouTube Data API · videos.list (contentDetails.regionRestriction)', evidence: `Permitido en ${code} (lista de países permitidos)`, at: v.fetchedAt, value: 'permitido' }));
    for (const code of v.regionRestriction?.blocked || []) push(make('disponibilidad', `geo:country:${code}`, subject, { source: 'YouTube Data API · videos.list (contentDetails.regionRestriction)', evidence: `Bloqueado en ${code}`, at: v.fetchedAt, value: 'bloqueado' }));
    for (const m of detectMentions(v.title, gazetteer)) push(make('mencion', m.key, subject, { source: 'Título del video (YouTube Data API)', evidence: `«${m.snippet}»`, at: v.fetchedAt, certainty: m.ambiguous ? 'muy-baja' : 'baja', value: m.name }));
  }
  for (const ch of observations.channels || []) {
    if (ch.country) push(make('pais-canal', `geo:country:${ch.country}`, { ref: `yt:channel:${ch.id}`, kind: 'channel', type: 'channel', title: ch.title || ch.id },
      { source: 'YouTube Data API · channels.list (snippet.country)', evidence: `snippet.country = ${ch.country}`, at: ch.fetchedAt }));
  }
  for (const rr of observations.regionResults || []) {
    for (const v of rr.items || []) push(make('resultados-region', `geo:country:${rr.regionCode}`, { ref: `yt:video:${v.id}`, kind: 'video', type: 'video', title: v.title || v.id },
      { source: 'YouTube Data API · search.list (regionCode)', evidence: `Resultado para «${rr.query}» con regionCode=${rr.regionCode}`, at: rr.fetchedAt }));
  }
  for (const n of observations.news || []) {
    for (const a of n.items || []) {
      const subject = { ref: `news:${a.url}`, kind: 'news', type: 'news', title: `${a.title} (${a.domain})` };
      if (n.kind === 'sobre') push(make('prensa-menciona', `geo:country:${n.regionCode}`, subject,
        { source: 'GDELT Project · API DOC 2.0 (texto que nombra el país, cualquier medio)', evidence: `El artículo nombra el país · medio ${a.domain}${a.language ? ` · ${a.language}` : ''}${n.topic ? ` · consulta «${n.topic}»` : ''}`, at: a.seenAt || n.fetchedAt, value: a.url }));
      else if (n.kind === 'bluesky' || n.kind === 'mastodon') push(make('red-social', `geo:country:${n.regionCode}`, { ...subject, kind: 'post', type: 'post' },
        { source: n.kind === 'bluesky' ? 'Bluesky · app.bsky.feed.searchPosts (búsqueda pública)' : 'Mastodon · mastodon.social (etiqueta pública)', evidence: `Publicación de ${a.domain} que contiene el nombre del país`, at: a.seenAt || n.fetchedAt, value: a.url }));
      else if (n.kind === 'wikipedia') push(make('actualidad-wiki', `geo:country:${n.regionCode}`, { ...subject, kind: 'event', type: 'event' },
        { source: 'Wikipedia (inglés) · Portal:Current events', evidence: `${a.author ? `${a.author}: ` : ''}nombra el país${a.link ? ' · con fuente citada' : ''}`, at: a.seenAt || n.fetchedAt, value: a.url }));
      else if (n.kind === 'mencion') push(make('prensa-menciona', `geo:country:${n.regionCode}`, subject,
        { source: 'GDELT Project · lote de 15 minutos (GKG 2.1, lugares detectados)', evidence: `Lugar detectado: ${(a.placeNames || []).join('; ') || 'sin nombre'} · medio ${a.domain}`, at: a.seenAt || n.fetchedAt, value: a.url }));
      else push(make('prensa-pais', `geo:country:${n.regionCode}`, subject,
        { source: 'GDELT Project · API DOC 2.0 (sourcecountry)', evidence: `Medio ${a.domain}${a.language ? ` · ${a.language}` : ''}${n.topic ? ` · tema «${n.topic}»` : ''}`, at: a.seenAt || n.fetchedAt, value: a.url }));
    }
  }
  for (const report of observations.audience || []) collectAudience(report, { ref: `memoria:${report.id}`, kind: 'report', type: 'analytics-import', title: `${report.title} (sin guardar)` }, gazetteer, push, unresolved);
  return { relations, rejected, unresolved };
}

function collectAudience(report, subject, gazetteer, push, unresolved) {
  for (const row of report.countries || []) {
    const views = row.metrics?.views;
    if (row.country === 'ZZ') { unresolved.push({ subject, text: 'ZZ', reason: `YouTube no identificó el país de ${views ?? 'algunas'} visualizaciones; no se asignan a ningún lugar.` }); continue; }
    if (!gazetteer.byKey.has(`geo:country:${row.country}`)) { unresolved.push({ subject, text: row.country, reason: 'Código de país sin geometría en el mapa 1:110m (territorio pequeño).' }); continue; }
    push(make('audiencia', `geo:country:${row.country}`, subject, { source: report.source === 'youtube-analytics-api' ? 'YouTube Analytics API · reports (dimensión country)' : 'Informe importado',
      evidence: `${views === null || views === undefined ? 'Sin dato de' : views.toLocaleString('es-CO')} visualizaciones del ${report.periodStart} al ${report.periodEnd}`, at: report.importedAt, value: views ?? null,
      provenance: report.source === 'youtube-analytics-api' ? 'authorized' : 'imported' }));
  }
}

/** Filters relations: topic text, date range (relation date), provenance groups, relation layers, coverage. */
export function filterRelations(relations, { topic = '', from = '', to = '', groups = null, layers = null, coverage = 'todos' } = {}) {
  const q = normalizeText(topic);
  const allowed = groups ? new Set(groups.flatMap(g => PROVENANCE_GROUPS[g]?.provenance || [])) : null;
  let out = relations.filter(r => (!q || normalizeText(`${r.subject.title} ${r.evidence}`).includes(q))
    && (!from || r.at.slice(0, 10) >= from) && (!to || r.at.slice(0, 10) <= to)
    && (!allowed || allowed.has(r.provenance)) && (!layers || layers.includes(r.relation)));
  if (coverage !== 'todos') {
    const withDossier = new Set(relations.filter(r => r.relation === 'tema').map(r => r.place));
    out = out.filter(r => (coverage === 'con-expediente' ? withDossier.has(r.place) : !withDossier.has(r.place)));
  }
  return out;
}

/** Groups relations by place, with counts per relation type and dossier (own associations) size. */
export function aggregateByPlace(relations) {
  const places = new Map();
  for (const r of relations) {
    if (!places.has(r.place)) places.set(r.place, { place: r.place, relations: [], byRelation: {}, dossier: 0, signals: 0, lastAt: '' });
    const p = places.get(r.place);
    p.relations.push(r);
    p.byRelation[r.relation] = (p.byRelation[r.relation] || 0) + 1;
    if (r.relation === 'tema') p.dossier += 1; else p.signals += 1;
    if (r.at > p.lastAt) p.lastAt = r.at;
  }
  return places;
}

/** Connections worth drawing: an object you associated with several places, or a channel country → its video's declared location. */
export function connections(relations, observations = {}) {
  const out = [];
  const bySubject = new Map();
  for (const r of relations.filter(x => x.relation === 'tema')) {
    if (!bySubject.has(r.subject.ref)) bySubject.set(r.subject.ref, { subject: r.subject, places: new Set() });
    bySubject.get(r.subject.ref).places.add(r.place);
  }
  for (const { subject, places } of bySubject.values()) {
    const list = [...places];
    for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) out.push({ from: list[i], to: list[j], kind: 'expediente', label: `${subjectLabel(subject.type)} «${subject.title}» asociada a ambos lugares` });
  }
  const channelCountry = new Map((observations.channels || []).filter(c => c.country).map(c => [c.id, c.country]));
  for (const r of relations.filter(x => x.relation === 'ubicacion-declarada')) {
    const video = (observations.videos || []).find(v => `yt:video:${v.id}` === r.subject.ref);
    const cc = video && channelCountry.get(video.channelId);
    if (cc && `geo:country:${cc}` !== r.place) out.push({ from: `geo:country:${cc}`, to: r.place, kind: 'canal-video', label: `País declarado del canal → ubicación declarada de «${r.subject.title}»` });
  }
  return out;
}

const identified = code => /^[A-Z]{2}$/.test(code || '') && code !== 'ZZ';
const periodDays = r => Math.round((Date.parse(`${r.periodEnd}T00:00:00Z`) - Date.parse(`${r.periodStart}T00:00:00Z`)) / 86400000) + 1;

/**
 * Your audience in one country from authorized country reports (saved or in memory). Uses the most recent report
 * and, only when valid, compares it with an earlier one: same channel label, same number of days, no overlap.
 * Shares are over the countries listed in the report (views YouTube could not place are not in it).
 */
export function audienceInCountry(reports, code) {
  const usable = (reports || []).filter(r => r?.reportType === 'country' && r.periodStart && r.periodEnd && Array.isArray(r.countries))
    .sort((a, b) => b.periodEnd.localeCompare(a.periodEnd) || (b.importedAt || '').localeCompare(a.importedAt || ''));
  if (!usable.length) return null;
  const views = (r, c) => { const v = r.countries.find(row => row.country === c)?.metrics?.views; return typeof v === 'number' ? v : null; };
  const total = r => r.countries.reduce((sum, row) => sum + (typeof row.metrics?.views === 'number' && identified(row.country) ? row.metrics.views : 0), 0); // «ZZ» (not identified) is not a country
  const current = usable[0];
  const now = views(current, code), share = now !== null && total(current) ? now / total(current) : null;
  const candidates = usable.slice(1).filter(r => (r.channelLabel || '') === (current.channelLabel || ''));
  const previous = candidates.find(r => r.periodEnd < current.periodStart && periodDays(r) === periodDays(current)) || null;
  let comparison = null, reason = '';
  if (previous) {
    const before = views(previous, code);
    comparison = { previous, before, change: before !== null && now !== null ? now - before : null, relative: before && now !== null ? (now - before) / before : null };
  } else if (!candidates.length) reason = 'Sólo hay un informe de país: hace falta otro de un periodo anterior para comparar.';
  else if (candidates.some(r => !(r.periodEnd < current.periodStart))) reason = 'Los otros informes se solapan con el más reciente: la comparación contaría días dos veces.';
  else reason = 'Los otros informes cubren un número de días distinto: sus totales no son comparables.';
  return { current, views: now, share, comparison, reason, days: periodDays(current) };
}

/**
 * Summary of the latest authorized country report for the legend (0.40.0): period, identified views, the countries
 * with most views (share of the identified ones) and, only with a comparable earlier report (same channel, same
 * number of days, no overlap), the change per country. Nothing is estimated: countries missing from a report count as
 * missing, not as zero. Returns null without a country report.
 */
export function audienceSummary(reports, { top = 5 } = {}) {
  const usable = (reports || []).filter(r => r?.reportType === 'country' && r.periodStart && r.periodEnd && Array.isArray(r.countries));
  if (!usable.length) return null;
  const codes = [...new Set(usable.flatMap(r => r.countries.map(row => row.country)))].filter(identified);
  const rows = codes.map(code => ({ code, ...audienceInCountry(usable, code) })).filter(r => r.views !== null);
  const current = rows[0]?.current || audienceInCountry(usable, codes[0] || 'ZZ')?.current;
  if (!current) return null;
  const total = current.countries.reduce((s, row) => s + (typeof row.metrics?.views === 'number' && identified(row.country) ? row.metrics.views : 0), 0);
  const byViews = rows.sort((a, b) => b.views - a.views);
  const comparable = byViews.find(r => r.comparison)?.comparison?.previous || null;
  const changes = comparable ? byViews.map(r => ({ code: r.code, change: r.comparison?.change ?? null, relative: r.comparison?.relative ?? null, before: r.comparison?.before ?? null })).filter(r => r.change !== null) : [];
  return {
    current, days: byViews[0]?.days || 0, total, countries: byViews.length,
    top: byViews.slice(0, top).map(r => ({ code: r.code, views: r.views, share: r.share })),
    previous: comparable, reason: comparable ? '' : (byViews[0]?.reason || ''),
    rises: changes.filter(c => c.change > 0).sort((a, b) => b.change - a.change).slice(0, 3),
    falls: changes.filter(c => c.change < 0).sort((a, b) => a.change - b.change).slice(0, 3),
    changes
  };
}
