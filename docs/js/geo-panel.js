// Context panel of the selected place and the accessible list of places (report, plan and actions).
import { perform } from './action-runner.js';
import { describeObject, isPlaceKey, LINK_LABELS } from './ontology.js';
import { audienceInCountry, CERTAINTY, GEO_RELATIONS, PLACEABLE, subjectLabel } from './geo-model.js';
import { geoObservations, observeRegionResults } from './geo-observations.js';
import { select } from './selection.js';
import { openResearch } from './research-ui.js';
import { openPanel } from './geo-panels.js';
import { describePopular, fetchMostPopular, searchYouTube } from './youtube.js';
import { $, el, button, fmt, STANCES, S, status, countryOf, nameOf, collapsible } from './geo-state.js';
import { selectPlace } from './geo-render.js';
import { requireAccess } from './geo-access.js';
import { newsBlock } from './geo-news-ui.js';
import { citiesOf, iso2OfKey, loadCities, popLabel } from './cities.js';

// ---------- list (navigation without the map) ----------
export function renderList() {
  const root = $('geo-list');
  if (!root) return;
  root.replaceChildren();
  const rows = [...S.places.values()].sort((a, b) => b.dossier - a.dossier || b.signals - a.signals || nameOf(a.place).localeCompare(nameOf(b.place), 'es'));
  if (!rows.length) {
    root.append(el('p', S.all.relations.length ? 'Ningún lugar coincide con las capas y filtros actuales.' : 'Todavía no hay lugares con relaciones. Asocia una investigación a un país (con su justificación) o consulta YouTube: sólo se muestran ubicaciones con evidencia.', 'notes-empty'));
    return;
  }
  const table = el('table', undefined, 'geo-table');
  table.append(el('caption', `Lugares con relaciones (${rows.length}). Es la misma información que el mapa, sin necesidad de verlo.`));
  const head = el('tr');
  for (const t of ['Lugar', 'Expediente propio', 'Señales', 'Última fecha']) head.append(el('th', t));
  table.append(el('thead'), el('tbody')); table.tHead.append(head);
  for (const p of rows) {
    const tr = el('tr'), th = el('th');
    th.scope = 'row';
    const b = button(nameOf(p.place), () => selectPlace(p.place), 'link-button');
    b.setAttribute('aria-pressed', String(p.place === S.selected));
    th.append(b);
    if (!countryOf(p.place)) th.append(el('small', ' (sin geometría a 1:110m)'));
    tr.append(th, el('td', String(p.dossier)), el('td', String(p.signals)), el('td', fmt(p.lastAt)));
    table.tBodies[0].append(tr);
  }
  root.append(table);
}

// ---------- context panel ----------
export function relationItem(r) {
  const li = el('li', undefined, 'geo-relation');
  const subject = r.subject;
  if (subject.kind === 'video' || subject.kind === 'channel') {
    const a = el('a', `${subject.kind === 'video' ? 'Video' : 'Canal'}: ${subject.title}`);
    const id = subject.ref.split(':')[2];
    a.href = subject.kind === 'video' ? `https://www.youtube.com/watch?v=${encodeURIComponent(id)}` : `https://www.youtube.com/channel/${encodeURIComponent(id)}`;
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    li.append(a);
  } else li.append(el('strong', `${subjectLabel(subject.type)}: ${subject.title}`));
  li.append(el('p', r.evidence, 'geo-evidence'));
  li.append(el('p', `Fuente: ${r.source} · ${fmt(r.at)} · Certeza: ${CERTAINTY[r.certainty]}${r.persisted ? '' : ' · En memoria, no se guarda'}`, 'source-note'));
  if (r.relation === 'mencion' && subject.kind === 'record' && PLACEABLE.includes(subject.type)) {
    li.append(button('Confirmar como asociación propia', () => associate(subject.ref, r.place, `Mención confirmada: ${r.evidence}`), 'link-button'));
  }
  return li;
}

export async function associate(recordId, key, note) {
  try {
    await perform('place.link', { recordId, key, note });
    status(`Asociación registrada: ${nameOf(key)}.`);
  } catch (e) { status(e.message, true); }
}

export function examineResearch(r) {
  const box = el('div', undefined, 'geo-examine');
  box.append(el('p', `Estado: ${r.status || 'abierta'} · ${(r.examples || []).length} video(s) de ejemplo · ${(r.channels || []).length} canal(es) · ${(r.terms || []).length} término(s)`, 'module-help'));
  if (r.opportunity) box.append(el('p', `Oportunidad registrada: ${r.opportunity}`));
  box.append(el('h5', `Evidencias (${(r.evidence || []).length})`));
  if (!(r.evidence || []).length) box.append(el('p', 'Sin evidencias registradas todavía.', 'notes-empty'));
  const ul = el('ul', undefined, 'graph-links');
  for (const e of r.evidence || []) ul.append(el('li', `${STANCES[e.stance] || e.stance}: ${e.text}${e.ref ? ` (fuente: ${e.ref})` : ''}`));
  box.append(ul);
  const out = S.graph.outgoing(r.id), inc = S.graph.incoming(r.id);
  box.append(el('h5', `Relaciones (${out.length} salientes, ${inc.length} entrantes)`));
  const rel = el('ul', undefined, 'graph-links');
  const label = id => { const rec = S.graph.nodes.get(id); return isPlaceKey(id) ? `Lugar: ${nameOf(id)}` : rec ? `${describeObject(rec).label}: ${describeObject(rec).title}` : id; };
  for (const l of out.slice(0, 20)) rel.append(el('li', `${LINK_LABELS[l.type] || l.type} → ${label(l.target)}`));
  for (const l of inc.slice(0, 20)) rel.append(el('li', `${label(l.source)} ${LINK_LABELS[l.type] || l.type} esta investigación`));
  box.append(rel);
  const actions = el('div', undefined, 'card-actions');
  actions.append(button('Abrir la investigación completa', () => openResearch(r.id)), button('Ver en el grafo', () => { select(r.id, 'geo'); openPanel('graph'); }),
    button('Crear hipótesis desde esta investigación', () => { S.hypothesisResearch = r.id; renderPanel(); $('geo-h-statement')?.focus(); }));
  box.append(actions);
  return box;
}

export function dossierItem(r, record) {
  const li = el('li', undefined, 'geo-dossier-item');
  li.append(el('strong', `${subjectLabel(record.type)}: ${record.title || record.statement}`), el('p', `Justificación: ${r.evidence} · ${fmt(r.at)}`, 'source-note'));
  const actions = el('div', undefined, 'card-actions');
  if (record.type === 'research') {
    const open = S.expanded.has(record.id);
    const b = button(open ? 'Ocultar evidencia y relaciones' : 'Examinar evidencia y relaciones', () => { if (open) S.expanded.delete(record.id); else S.expanded.add(record.id); renderPanel(); });
    b.setAttribute('aria-expanded', String(open));
    actions.append(b, button('Abrir', () => openResearch(record.id), 'button tertiary'));
  } else actions.append(button('Ver en el grafo', () => { select(record.id, 'geo'); openPanel('graph'); }, 'button tertiary'));
  actions.append(button('Quitar asociación', async () => { try { await perform('place.unlink', { recordId: record.id, key: r.place }); status('Asociación retirada.'); } catch (e) { status(e.message, true); } }, 'button tertiary'));
  if (iso2OfKey(r.place)) {
    if (r.pin) actions.append(button('Quitar la ciudad', async () => { try { await perform('place.unpin', { recordId: record.id, key: r.place }); status('Ciudad retirada: la asociación queda en el país.'); } catch (e) { status(e.message, true); } }, 'button tertiary'));
    else {
      const open = S.pinForm === `${record.id}|${r.place}`;
      const b = button('📍 Fijar en una ciudad', () => { S.pinForm = open ? '' : `${record.id}|${r.place}`; renderPanel(); }, 'button tertiary');
      b.setAttribute('aria-expanded', String(open));
      actions.append(b);
    }
  }
  if (r.pin) li.append(el('p', `📍 ${r.pin.name} · Justificación: ${r.pin.note} · Fuente: ${r.pin.source}${r.pin.at ? ` · ${fmt(r.pin.at)}` : ''}`, 'source-note geo-pin-note'));
  li.append(actions);
  if (!r.pin && S.pinForm === `${record.id}|${r.place}`) li.append(pinForm(record, r.place));
  if (record.type === 'research' && S.expanded.has(record.id)) li.append(examineResearch(record));
  if (record.type === 'hypothesis') li.append(hypothesisBlock(record));
  if (record.type === 'decision') li.append(decisionBlock(record));
  return li;
}

export function field(label, input) { const l = el('label', label, 'form-label'); l.append(input); return l; }
export function input(id, attrs = {}) { const i = Object.assign(document.createElement(attrs.tag || 'input'), { id }); for (const [k, v] of Object.entries(attrs)) if (k !== 'tag') i.setAttribute(k, v); return i; }

export function hypothesisBlock(h) {
  const box = el('div', undefined, 'geo-examine');
  box.append(el('p', `Hipótesis (${h.status}). Se refutaría si: ${h.falsifier}`, 'module-help'));
  if (h.rationale) box.append(el('p', `Fundamento: ${h.rationale}`, 'module-help'));
  if (h.decisionId) { const d = S.graph.nodes.get(h.decisionId); box.append(el('p', d ? `Decisión registrada: ${d.title} (${d.status})` : 'Decisión registrada.', 'module-status')); return box; }
  const form = el('form', undefined, 'geo-form');
  form.setAttribute('aria-label', `Registrar decisión sobre la hipótesis ${h.title}`);
  const q = input(`geo-d-question-${h.id}`, { maxlength: 300, required: '' }); q.value = `¿Producimos contenido para comprobar: ${String(h.statement).slice(0, 200)}?`;
  const a = input(`geo-d-a-${h.id}`, { maxlength: 300, required: '' }); a.value = 'Producir el contenido';
  const b = input(`geo-d-b-${h.id}`, { maxlength: 300, required: '' }); b.value = 'No producir por ahora: investigar más';
  const chosen = input(`geo-d-chosen-${h.id}`, { tag: 'select' }); chosen.append(new Option('— Sin elegir (queda como propuesta) —', ''), new Option('Opción A', 'a'), new Option('Opción B', 'b'));
  const reason = input(`geo-d-reason-${h.id}`, { tag: 'textarea', rows: 2, maxlength: 2000 });
  const owner = input(`geo-d-owner-${h.id}`, { maxlength: 120 });
  form.append(el('h5', 'Registrar decisión'), field('Pregunta de la decisión', q), field('Opción A', a), field('Opción B', b), field('Opción elegida', chosen), field('Razón de la elección', reason), field('Responsable', owner));
  const submit = el('button', 'Registrar decisión', 'button primary'); submit.type = 'submit';
  form.append(submit);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await perform('hypothesis.to-decision', { hypothesisId: h.id, question: q.value, options: [{ id: 'a', text: a.value }, { id: 'b', text: b.value }], chosen: chosen.value, reason: reason.value, owner: owner.value });
      status(chosen.value ? 'Decisión registrada y confirmada.' : 'Decisión registrada como propuesta: elige una opción y su razón en «Decisiones» para confirmarla.');
    } catch (err) { status(err.message, true); }
  });
  box.append(form);
  return box;
}

export function decisionBlock(d) {
  const box = el('div', undefined, 'geo-examine');
  const chosen = (d.options || []).find(o => o.id === d.chosen);
  box.append(el('p', `Estado: ${d.status}${chosen ? ` · Elegida: ${chosen.text}` : ''}${d.reason ? ` · Razón: ${d.reason}` : ''}`, 'module-help'));
  if (d.projectRef) {
    const project = S.graph.nodes.get(d.projectRef);
    const tasks = S.records.filter(r => r.type === 'work-item' && r.projectId === d.projectRef);
    box.append(el('p', `Proyecto de contenido: ${project?.title || d.projectRef} · ${tasks.length} tareas`, 'module-status'));
    const ul = el('ul', undefined, 'graph-links');
    for (const t of tasks) ul.append(el('li', `${t.title} (${t.status})`));
    const go = el('a', 'Ver tareas en el espacio de trabajo'); go.href = '#workspace';
    box.append(ul, go);
  } else if (d.status === 'propuesta') {
    const go = el('a', 'Confirmar la decisión en «Decisiones» (elige opción y razón)'); go.href = '#decisions';
    box.append(go);
  } else {
    box.append(button('Convertir en proyecto con tareas', async () => {
      try { await perform('decision.to-project', { decisionId: d.id }); status('Proyecto de contenido creado con 4 tareas.'); } catch (e) { status(e.message, true); }
    }, 'button primary'));
  }
  return box;
}

export function associateForm(key) {
  const form = el('form', undefined, 'geo-form');
  form.setAttribute('aria-label', 'Asociar un objeto a este lugar');
  const sel = input('geo-assoc-record', { tag: 'select', required: '' });
  const candidates = S.records.filter(r => PLACEABLE.includes(r.type) && !(r.places || []).some(p => p.key === key));
  sel.append(new Option('— Elige una investigación, decisión, hipótesis, observación o proyecto —', ''), ...candidates.map(r => new Option(`${subjectLabel(r.type)}: ${r.title || r.statement}`, r.id)));
  if (S.recordContext && candidates.some(r => r.id === S.recordContext)) sel.value = S.recordContext;
  const note = input('geo-assoc-note', { tag: 'textarea', rows: 2, maxlength: 500, required: '', placeholder: 'Ej.: la investigación analiza la escasez de agua en La Guajira' });
  const submit = el('button', 'Asociar con justificación', 'button primary'); submit.type = 'submit';
  form.append(el('h4', `Asociar un objeto a ${nameOf(key)}`), field('Objeto', sel), field(`Por qué se refiere a ${nameOf(key)} (obligatorio)`, note), submit,
    el('p', 'Sin justificación no se registra ninguna ubicación. La asociación dice «trata sobre»; no afirma dónde se grabó nada.', 'module-help'));
  form.addEventListener('submit', e => { e.preventDefault(); associate(sel.value, key, note.value); });
  return form;
}

/** What the region report actually holds, as citable lines (source and date). Nothing is added that was not observed. */
export function regionEvidence(key) {
  const c = countryOf(key), lines = [];
  const reports = [...S.records.filter(r => r.type === 'analytics-import'), ...(geoObservations().audience || [])];
  const a = c?.code ? audienceInCountry(reports, c.code) : null;
  if (a && a.views !== null) lines.push(`Tu audiencia en ${nameOf(key)}: ${fmtN(a.views)} visualizaciones del ${a.current.periodStart} al ${a.current.periodEnd}${a.share !== null ? ` (${fmtPct(a.share)} de las identificadas)` : ''}${a.comparison?.change !== null && a.comparison ? `; cambio frente al periodo anterior comparable: ${a.comparison.change > 0 ? '+' : ''}${fmtN(a.comparison.change)}` : ''}. Fuente: informe de país de tu canal.`);
  const pop = c?.code ? popular.get(c.code) : null;
  if (pop?.items.length) {
    const d = describePopular(pop.items);
    lines.push(`Lo más popular en ${nameOf(key)} (YouTube, ${pop.fetchedAt.slice(0, 10)}): ${d.count} videos; idioma de audio declarado ${d.languages.map(l => `${l.code} ${l.n}`).join(', ') || 'sin datos'}; ${d.short} de hasta 3 min y ${d.long} más largos.`);
  }
  const rels = S.all.relations.filter(r => r.place === key);
  const competitors = rels.filter(r => r.relation === 'pais-canal').length;
  if (competitors) lines.push(`${competitors} canal(es) observado(s) declaran ${nameOf(key)} como su país (YouTube Data API).`);
  const searches = new Set(rels.filter(r => r.relation === 'resultados-region').map(r => r.evidence)).size;
  if (searches) lines.push(`${rels.filter(r => r.relation === 'resultados-region').length} resultado(s) de búsquedas con regionCode=${c?.code} consultados en esta sesión.`);
  return lines;
}

export function hypothesisForm(key, researchIds) {
  const form = el('form', undefined, 'geo-form');
  form.id = 'geo-hypothesis-form';
  form.setAttribute('aria-label', 'Crear hipótesis editorial');
  const statement = input('geo-h-statement', { tag: 'textarea', rows: 2, maxlength: 1000, required: '' });
  const rationale = input('geo-h-rationale', { tag: 'textarea', rows: 2, maxlength: 3000 });
  const falsifier = input('geo-h-falsifier', { maxlength: 1000, required: '' });
  const research = input('geo-h-research', { tag: 'select' });
  research.append(new Option('— Sin investigación —', ''), ...S.records.filter(r => r.type === 'research').map(r => new Option(r.title, r.id)));
  research.value = S.hypothesisResearch && [...research.options].some(o => o.value === S.hypothesisResearch) ? S.hypothesisResearch : researchIds[0] || '';
  const note = input('geo-h-note', { maxlength: 500, required: '' }); note.value = '';
  const submit = el('button', 'Crear hipótesis', 'button primary'); submit.type = 'submit';
  const evidence = regionEvidence(key);
  const useEvidence = button('Usar lo observado en la región como fundamento', () => {
    rationale.value = evidence.join('\n').slice(0, 3000);
    status(`Fundamento rellenado con ${evidence.length} dato(s) observados, con su fuente. Revísalo antes de crear la hipótesis.`);
  });
  useEvidence.id = 'geo-h-use-evidence';
  useEvidence.disabled = !evidence.length;
  form.append(el('h4', `Crear hipótesis editorial sobre ${nameOf(key)}`), field('Hipótesis (qué crees que ocurrirá y por qué)', statement), useEvidence,
    el('p', evidence.length ? `${evidence.length} dato(s) observados disponibles para el fundamento.` : 'Aún no hay datos observados de la región para usar como fundamento: consulta lo más popular, tu audiencia o los canales de referencia.', 'module-help'),
    field('Fundamento (evidencia en la que se apoya)', rationale),
    field('Qué resultado la refutaría', falsifier), field('Investigación en la que se basa', research), field(`Por qué se refiere a ${nameOf(key)} (obligatorio)`, note), submit);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await perform('hypothesis.create', { statement: statement.value, rationale: rationale.value, falsifier: falsifier.value, researchId: research.value, places: [{ key, note: note.value }] });
      S.hypothesisResearch = '';
      status('Hipótesis creada. Regístrala como decisión cuando quieras.');
    } catch (err) { status(err.message, true); }
  });
  return form;
}

// Most popular lists per country, in memory only (never stored), keyed by region code.
export const popular = new Map();

export function popularBlock(key) {
  const c = countryOf(key);
  const box = el('div', undefined, 'geo-form');
  box.id = 'geo-popular';
  if (!c?.code || c.code === 'XK') return box;
  const got = popular.get(c.code);
  const go = button(got ? `Volver a consultar lo más popular en ${c.name}` : `Ver lo más popular en ${c.name}`, async () => {
    const apiKey = $('key')?.value.trim();
    if (!requireAccess(() => go.click())) return;
    status('Consultando lo más popular…');
    try {
      const result = await fetchMostPopular(c.code, apiKey);
      popular.set(c.code, { items: result.items, fetchedAt: result.meta.fetchedAt, quota: result.meta.quota.general });
      status(`${result.items.length} videos populares para espectadores de ${c.name} · ${result.meta.quota.general} unidad(es) del cupo general.`);
      renderPanel();
    } catch (err) { status(err.message, true); }
  });
  box.append(el('h4', `Lo más popular en ${c.name}`), go);
  if (!got) { box.append(el('p', 'Lista de YouTube (videos.list, chart=mostPopular, 1 unidad). Se guarda sólo en memoria.', 'module-help')); return box; }
  const d = describePopular(got.items);
  box.append(el('p', `${d.count} videos · consultado ${new Date(got.fetchedAt).toLocaleString('es-CO')} · ${got.quota} unidad(es) del cupo general. El orden lo decide YouTube; no indica de qué trata cada video ni dónde se grabó.`, 'source-note'));
  if (d.count) {
    const langs = d.languages.map(l => `${l.code} (${l.n})`).join(', ');
    box.append(el('p', `Idioma de audio declarado: ${langs || 'ninguno'}${d.noLang ? `; ${d.noLang} sin idioma declarado` : ''}. Duración: ${d.short} de hasta 3 min y ${d.long} más largos${d.noDuration ? `; ${d.noDuration} sin duración` : ''}.`));
    const ol = el('ol', undefined, 'geo-popular-list');
    for (const v of got.items) {
      const li = el('li');
      const a = el('a', v.title || v.id); a.href = `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}`; a.target = '_blank'; a.rel = 'noopener noreferrer';
      li.append(a, document.createTextNode(` · ${v.channelTitle}${v.views !== null ? ` · ${v.views.toLocaleString('es-CO')} vistas (cifra pública de YouTube)` : ''}`));
      ol.append(li);
    }
    box.append(ol);
  }
  return box;
}

export function youtubeBlock(key) {
  const c = countryOf(key);
  const box = el('div', undefined, 'geo-form');
  if (!c?.code || c.code === 'XK') { box.append(el('p', 'Este territorio no tiene un código de región que acepte YouTube Data API.', 'module-help')); return box; }
  const q = input('geo-yt-query', { maxlength: 200 }); q.value = S.filters.topic || '';
  const go = button(`Buscar lo que ven los espectadores de ${c.name}`, async () => {
    const apiKey = $('key')?.value.trim();
    if (!q.value.trim()) return status('Escribe un tema para la consulta.', true);
    if (!requireAccess(() => go.click())) return;
    status('Consultando YouTube…');
    try {
      const result = await searchYouTube({ mode: 'video', query: q.value.trim(), key: apiKey, filters: { regionCode: c.code } });
      observeRegionResults({ regionCode: c.code, query: q.value.trim(), items: result.items, fetchedAt: result.meta.fetchedAt });
      status(`${result.items.length} resultados para espectadores de ${c.name} · ${result.meta.quota.search} llamada(s) a search.list y ${result.meta.quota.general} unidad(es) del cupo general. No indican de qué país tratan ni dónde se grabaron.`);
    } catch (err) { status(err.message, true); }
  });
  box.append(el('h4', 'Consultar YouTube para este país'), field('Tema', q), go,
    el('p', 'Usa search.list con regionCode: muestra lo que YouTube enseña a espectadores de ese país. Los resultados viven en memoria (no se guardan) y aparecen como señales de tipo «Resultado para espectadores de la región».', 'module-help'));
  return box;
}

export const fmtN = n => (n === null || n === undefined ? 'sin dato' : n.toLocaleString('es-CO'));
export const fmtPct = x => `${(x * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;

/** Your authorized audience in this country, only when a country report exists (saved or in memory). */
export function audienceBlock(key) {
  const c = countryOf(key);
  const reports = [...S.records.filter(r => r.type === 'analytics-import'), ...(geoObservations().audience || [])];
  const a = c?.code ? audienceInCountry(reports, c.code) : null;
  if (!a) return null;
  const box = el('div', undefined, 'geo-audience');
  box.id = 'geo-audience';
  const src = a.current.source === 'youtube-analytics-api' ? 'YouTube Analytics API, autorizado' : 'informe importado';
  box.append(el('h4', 'Tu audiencia en este país'));
  box.append(el('p', a.views === null
    ? `Sin visualizaciones registradas en ${nameOf(key)} del ${a.current.periodStart} al ${a.current.periodEnd}.`
    : `${fmtN(a.views)} visualizaciones del ${a.current.periodStart} al ${a.current.periodEnd} (${a.days} días)${a.share !== null ? `: ${fmtPct(a.share)} de las visualizaciones con país identificado` : ''}.`));
  if (a.comparison) {
    const { previous, before, change, relative } = a.comparison;
    box.append(el('p', change === null
      ? `Periodo anterior comparable (${previous.periodStart} a ${previous.periodEnd}): ${fmtN(before)}; no hay dato en ambos periodos para calcular el cambio.`
      : `Periodo anterior comparable (${previous.periodStart} a ${previous.periodEnd}, mismos días): ${fmtN(before)}. Cambio: ${change > 0 ? '+' : ''}${fmtN(change)}${relative !== null ? ` (${relative > 0 ? '+' : ''}${fmtPct(relative)})` : ''}.`));
  } else box.append(el('p', `Sin comparación: ${a.reason}`, 'module-help'));
  box.append(el('p', `Fuente: ${src}. Es la audiencia de tu canal, no la de YouTube en el país. Un cambio entre dos periodos no explica su causa.`, 'source-note'));
  return box;
}

export function renderPanel() {
  const root = $('geo-panel');
  if (!root) return;
  root.replaceChildren();
  // Immersive layout: the panel only appears over the globe when there is something to show (see styles.css).
  $('geo')?.toggleAttribute('data-panel-open', Boolean(S.selected || S.recordContext));
  if (S.selected) {
    const close = el('button', '✕ Cerrar', 'button tertiary geo-panel-close'); close.type = 'button';
    close.setAttribute('aria-label', 'Cerrar el panel y quitar la selección');
    close.addEventListener('click', () => selectPlace('', { focus: false }));
    root.append(close);
  }
  if (S.recordContext && !S.selected) {
    const rec = S.graph?.nodes.get(S.recordContext);
    if (rec) root.append(el('p', `«${rec.title || rec.statement}» no tiene lugares asociados. Un objeto puede existir sin ubicación; para asociarlo, busca y selecciona un lugar.`, 'module-status'));
  }
  if (!S.selected) {
    root.append(el('h3', 'Elige un lugar'), el('p', 'Haz clic en un país del globo o del mapa, búscalo por nombre o usa la lista de lugares («Capas, vista y lugares»). Verás sus expedientes, señales y acciones.', 'module-help'));
    const s = el('p', `${S.places.size} lugar(es) con relaciones · ${S.filtered.length} relación(es) visibles · ${S.all.rejected.length} descartada(s) por falta de evidencia · ${S.all.unresolved.length} dato(s) sin ubicación asignable.`, 'source-note');
    root.append(s);
    return;
  }
  const key = S.selected, c = countryOf(key);
  root.append(el('p', c ? `${c.subregionEs} · ${c.regionEs}` : 'Lugar', 'eyebrow'), el('h3', nameOf(key)));
  root.append(el('p', `${c?.code ? `Código ${c.code}` : `Unidad ${c?.a3 || ''} sin código ISO`} · Fronteras de facto (Natural Earth, 1:110m).`, 'source-note'));
  const nav = el('div', undefined, 'card-actions');
  nav.append(button('Ver en el grafo', () => { select(key, 'geo'); openPanel('graph'); }), button('Ver en el centro de mando', () => { select(key, 'geo'); openPanel('overview'); }),
    button(S.mode === 'globe' ? 'Ver en el mapa 2D' : 'Ver en el globo 3D', () => { location.hash = S.mode === 'globe' ? 'map' : 'globe'; }));
  root.append(nav);

  // Region report (owner's vision): five collapsible sections, open by default, each with its sources.
  const rels = S.filtered.filter(r => r.place === key);
  const section = (id, title, summaryNote) => {
    const det = el('details', undefined, 'geo-section');
    det.id = `geo-sec-${id}`; collapsible(det);
    det.append(el('summary', title));
    if (summaryNote) det.append(el('p', summaryNote, 'module-help'));
    root.append(det);
    return det;
  };
  const signalGroups = (target, types, empty) => {
    let shown = 0;
    for (const type of types) {
      const def = GEO_RELATIONS[type];
      const items = rels.filter(r => r.relation === type);
      if (!items.length) continue;
      shown += items.length;
      const det = el('details', undefined, 'geo-signal-group');
      det.open = items.length <= 5;
      det.append(el('summary', `${def.label} (${items.length})`), el('p', def.note, 'module-help'));
      const ul = el('ul', undefined, 'graph-links');
      for (const r of items.slice(0, 50)) ul.append(relationItem(r));
      det.append(ul);
      target.append(det);
    }
    if (!shown && empty) target.append(el('p', empty, 'notes-empty'));
    return shown;
  };

  const audienceSec = section('audience', 'Tu audiencia allí');
  const audience = audienceBlock(key);
  if (audience) audienceSec.append(audience);
  else audienceSec.append(el('p', 'Sin informe de audiencia por país. Conecta tu canal en Analítica y guarda el informe de país para verlo aquí; sin él no se muestra ningún dato de audiencia.', 'notes-empty'));
  signalGroups(audienceSec, ['audiencia']);

  const seenSec = section('seen', 'Qué se ve allí', 'Lo que YouTube muestra a espectadores de este país y dónde se permiten o bloquean videos. No indica de qué trata un video ni dónde se grabó.');
  signalGroups(seenSec, ['resultados-region', 'disponibilidad'], 'Aún no hay consultas para este país.');
  seenSec.append(popularBlock(key), youtubeBlock(key));

  const pressSec = section('press', 'Qué se cuenta allí', 'Lo que se publica sobre el país en fuentes abiertas: prensa (GDELT), Bluesky, Mastodon y Wikipedia. Cada resultado indica su fuente y qué relación tiene con el país.');
  pressSec.append(newsBlock(key, renderPanel));

  const compSec = section('competition', 'Quién compite allí', 'Canales cuyo propietario declara este país. Es el país del canal, no el de su audiencia.');
  signalGroups(compSec, ['pais-canal'], 'Ningún canal observado declara este país. En Canales, «Actualizar ahora» carga el país declarado de tus referencias.');

  const knowSec = section('knowledge', 'Lo que sabes');
  const dossier = rels.filter(r => r.relation === 'tema').map(r => [r, S.graph.nodes.get(r.subject.ref)]).filter(([, rec]) => rec);
  knowSec.append(el('h4', `Expediente: objetos asociados por ti (${dossier.length})`));
  if (!dossier.length) knowSec.append(el('p', 'Ningún objeto propio está asociado a este lugar con los filtros actuales.', 'notes-empty'));
  const list = el('ul', undefined, 'geo-dossier');
  for (const [r, rec] of dossier.sort((a, b) => ['research', 'hypothesis', 'decision'].indexOf(a[1].type) - ['research', 'hypothesis', 'decision'].indexOf(b[1].type))) list.append(dossierItem(r, rec));
  knowSec.append(list);
  const other = rels.filter(r => !['tema', 'resultados-region', 'disponibilidad', 'pais-canal', 'audiencia', 'prensa-pais', 'prensa-menciona', 'red-social', 'actualidad-wiki'].includes(r.relation));
  knowSec.append(el('h4', `Otras señales relacionadas (${other.length})`));
  signalGroups(knowSec, ['mencion', 'ubicacion-declarada', 'pais-fuente'], 'Sin otras señales con las capas y filtros actuales.');

  const researchIds = dossier.filter(([, rec]) => rec.type === 'research').map(([, rec]) => rec.id);
  const planSec = section('plan', 'Plan para llegar', 'Formula una hipótesis con su criterio de refutación, regístrala como decisión y conviértela en proyecto. Son recomendaciones tuyas con evidencia, no predicciones de alcance.');
  planSec.append(hypothesisForm(key, researchIds), associateForm(key));
}

// ---------- controls ----------

// Pin an association on a city: only cities of that country (Natural Earth), with a justification and a source. The
// city is never guessed: the person chooses it and says why.
function pinForm(record, key) {
  const form = el('form', undefined, 'geo-pin-form');
  form.noValidate = true;
  const city = document.createElement('select'); city.id = 'geo-pin-city'; city.required = true;
  city.append(new Option('Cargando ciudades…', ''));
  const note = Object.assign(document.createElement('input'), { id: 'geo-pin-note', maxLength: 500, placeholder: 'Por qué este objeto trata de esa ciudad' });
  const source = Object.assign(document.createElement('input'), { id: 'geo-pin-source', maxLength: 300, placeholder: 'Enlace o referencia que lo respalda' });
  const save = Object.assign(document.createElement('button'), { type: 'submit', className: 'button', textContent: 'Fijar' });
  form.append(field('Ciudad (Natural Earth)', city), field('Justificación', note), field('Fuente', source), save,
    el('p', 'La asociación sigue en el país; la ciudad sólo la precisa. Sin justificación y fuente no se fija nada.', 'source-note'));
  let list = [];
  loadCities().then(all => {
    list = citiesOf(all, iso2OfKey(key));
    city.replaceChildren(new Option(list.length ? 'Elige una ciudad' : 'Natural Earth no tiene ciudades de este país', ''), ...list.map(c => new Option(`${c.name}${c.capital === 2 ? ' (capital)' : ''}${c.pop ? ` · ${popLabel(c.pop)}` : ''}`, String(c.id))));
  }).catch(() => { city.replaceChildren(new Option('No se pudieron cargar las ciudades', '')); });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const c = list.find(x => String(x.id) === city.value);
    try {
      await perform('place.pin', { recordId: record.id, key, city: c ? { id: c.id, name: c.name, lon: c.lon, lat: c.lat, iso2: c.iso2 } : null, note: note.value, source: source.value });
      S.pinForm = '';
      status(`Fijado en ${c.name}.`);
    } catch (error) { status(error.message, true); }
  });
  return form;
}
