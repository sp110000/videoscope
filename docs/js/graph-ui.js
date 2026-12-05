import { listAllRecords } from './db.js';
import { buildGraph, describeObject, isPlaceKey, LINK_LABELS, OBJECT_TYPES, parseExternalKey, typeOfRecord } from './ontology.js';
import { currentSelection, placeLabel, select } from './selection.js';

const $ = id => document.getElementById(id);
const el = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; };
let initialized = false;
let selected = '';
let graph = null;
const PLACE_TYPE = 'Place';

function choose(id) { selected = id; select(id, 'graph'); renderGraph().catch(console.error); }

function nodeLabel(id) {
  const ext = parseExternalKey(id);
  if (ext?.kind === 'place') return `Lugar: ${placeLabel(id)}`;
  if (ext) return `${ext.kind === 'video' ? 'Video de YouTube' : 'Canal de YouTube'} ${ext.id}`;
  const record = graph?.nodes.get(id);
  if (!record) return `Objeto no disponible (${id.slice(0, 8)}…)`;
  const d = describeObject(record);
  return `${d.label}: ${d.title}`;
}

function nodeLink(id) {
  const ext = parseExternalKey(id);
  if (ext && ext.kind !== 'place') {
    const a = el('a', nodeLabel(id));
    a.href = ext.kind === 'video' ? `https://www.youtube.com/watch?v=${encodeURIComponent(ext.id)}` : `https://www.youtube.com/channel/${encodeURIComponent(ext.id)}`;
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  }
  if (!ext && !graph.nodes.has(id)) return el('span', nodeLabel(id), 'module-help');
  const b = el('button', nodeLabel(id), 'link-button'); b.type = 'button';
  b.addEventListener('click', () => choose(id));
  return b;
}

/** On the globe or the map, screens with a panel open over the Earth; elsewhere the address changes. */
function go(view) { const t = ['globe', 'map'].includes(document.body.dataset.view) && document.getElementById(`geo-${view}-toggle`); if (t) { if (t.getAttribute('aria-expanded') !== 'true') t.click(); } else location.hash = view; }
function goTo(view) { const b = el('button', { globe: 'Ver en el globo', map: 'Ver en el mapa', overview: 'Ver en el centro de mando' }[view], 'button secondary'); b.type = 'button'; b.addEventListener('click', () => { select(selected, 'graph'); go(view); }); return b; }

function section(root, title, items, render) {
  root.append(el('h4', `${title} (${items.length})`));
  if (!items.length) { root.append(el('p', 'Ninguna.', 'notes-empty')); return; }
  const ul = el('ul', undefined, 'graph-links');
  for (const item of items) { const li = el('li'); render(li, item); ul.append(li); }
  root.append(ul);
}

function renderDetail() {
  const root = $('graph-detail');
  root.replaceChildren();
  if (isPlaceKey(selected)) {
    root.append(el('p', 'Lugar (clave externa)', 'eyebrow'), el('h3', placeLabel(selected)));
    root.append(el('p', `Clave ${selected}. Sólo aparecen relaciones que alguien registró con su justificación; las señales de YouTube y las menciones se ven en el globo y el mapa.`, 'source-note'));
    const actions = el('div', undefined, 'card-actions');
    actions.append(goTo('globe'), goTo('map'), goTo('overview'));
    root.append(actions);
    section(root, 'Objetos que se refieren a este lugar', graph.incoming(selected), (li, l) => li.append(nodeLink(l.source), ` ${LINK_LABELS[l.type] || l.type}`));
    section(root, 'Contexto a 3 saltos', graph.neighbourhood(selected, 3).filter(id => id !== selected), (li, id) => li.append(nodeLink(id)));
    return;
  }
  const record = graph?.nodes.get(selected);
  if (!record) { root.append(el('p', 'Elige un objeto para ver sus relaciones y su cadena de procedencia.', 'notes-empty')); return; }
  const d = describeObject(record);
  root.append(el('p', d.label, 'eyebrow'), el('h3', d.title));
  root.append(el('p', `Procedencia: ${d.provenanceLabel}. Creado ${String(d.createdAt || '—').slice(0, 10)}, actualizado ${String(d.updatedAt || '—').slice(0, 10)}. ID ${d.id}`, 'source-note'));
  const def = typeOfRecord(record);
  if (def) root.append(el('p', `Persistencia: ${def.persistence}`, 'module-help'));
  const places = (record.places || []).filter(p => isPlaceKey(p.key));
  root.append(el('p', places.length ? `Lugares: ${places.map(p => placeLabel(p.key)).join(', ')}.` : 'Sin lugares asociados: el objeto existe en el grafo aunque no tenga ubicación.', 'module-help'));
  if (places.length) { const actions = el('div', undefined, 'card-actions'); actions.append(goTo('globe'), goTo('map')); root.append(actions); }
  section(root, 'Relaciones salientes', graph.outgoing(selected), (li, l) => li.append(`${LINK_LABELS[l.type] || l.type} → `, nodeLink(l.target)));
  section(root, 'Relaciones entrantes', graph.incoming(selected), (li, l) => li.append(nodeLink(l.source), ` ${LINK_LABELS[l.type] || l.type} esto`));
  section(root, 'Contexto a 3 saltos (por qué existe este objeto y qué produjo)', graph.neighbourhood(selected, 3).filter(id => id !== selected), (li, id) => li.append(nodeLink(id)));
}

export async function renderGraph() {
  if (!$('graph-list')) return;
  const records = await listAllRecords();
  graph = buildGraph(records);
  const placeKeys = [...new Set(records.flatMap(r => graph.outgoing(r.id).map(l => l.target)).filter(isPlaceKey))];
  const typeSelect = $('graph-type');
  const current = typeSelect.value;
  const counts = Object.entries(OBJECT_TYPES).map(([name, def]) => [name, def, records.filter(r => r.type === def.storage).length]);
  typeSelect.replaceChildren(new Option(`Todos (${graph.nodes.size + placeKeys.length})`, ''), ...counts.filter(([, , n]) => n).map(([name, def, n]) => new Option(`${def.label} (${n})`, name)),
    ...(placeKeys.length ? [new Option(`Lugar (${placeKeys.length})`, PLACE_TYPE)] : []));
  typeSelect.value = [...typeSelect.options].some(o => o.value === current) ? current : '';
  const q = $('graph-search').value.trim().toLowerCase();
  const list = $('graph-list');
  list.replaceChildren();
  const visible = typeSelect.value === PLACE_TYPE ? [] : [...graph.nodes.values()].filter(r => !typeSelect.value || typeOfRecord(r)?.name === typeSelect.value)
    .filter(r => !q || `${r.title || ''} ${r.statement || ''} ${r.channelId || ''} ${r.id}`.toLowerCase().includes(q))
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))).slice(0, 200);
  const places = !typeSelect.value || typeSelect.value === PLACE_TYPE ? placeKeys.filter(k => !q || `${placeLabel(k)} ${k}`.toLowerCase().includes(q)) : [];
  if (!visible.length && !places.length) list.append(el('p', graph.nodes.size ? 'Ningún objeto coincide.' : 'Aún no hay objetos. Empieza por el perfil del canal en «Crecimiento» o una investigación.', 'notes-empty'));
  const item = (id, text) => {
    const b = el('button', text, 'link-button graph-item'); b.type = 'button';
    if (id === selected) b.setAttribute('aria-current', 'true');
    b.addEventListener('click', () => choose(id));
    list.append(b);
  };
  for (const r of visible) item(r.id, `${describeObject(r).label}: ${describeObject(r).title} · ${graph.outgoing(r.id).length}→ ${graph.incoming(r.id).length}←`);
  for (const k of places) item(k, `Lugar: ${placeLabel(k)} · ${graph.incoming(k).length}←`);
  renderDetail();
}

const showing = () => document.body.dataset.view === 'graph' || (['globe', 'map'].includes(document.body.dataset.view) && document.body.dataset.geoPanel === 'graph');

export async function initGraph() {
  if (!$('graph-list') || initialized) return;
  initialized = true;
  $('graph-type').addEventListener('change', () => renderGraph());
  $('graph-search').addEventListener('input', () => renderGraph());
  window.addEventListener('videoscope:selection-changed', e => {
    if (e.detail.origin === 'graph') return;
    selected = e.detail.key;
    if (showing()) renderGraph().catch(console.error);
  });
  for (const event of ['videoscope:view-changed', 'videoscope:panel-opened']) window.addEventListener(event, e => { if (e.detail.view === 'graph') { selected = currentSelection().key || selected; renderGraph().catch(console.error); } });
  for (const event of ['videoscope:objects-changed', 'videoscope:records-replaced']) window.addEventListener(event, () => { if (showing()) renderGraph().catch(console.error); });
  await renderGraph();
}
