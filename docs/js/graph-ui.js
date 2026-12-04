import { listAllRecords } from './db.js';
import { buildGraph, describeObject, LINK_LABELS, OBJECT_TYPES, parseExternalKey, typeOfRecord } from './ontology.js';

const $ = id => document.getElementById(id);
const el = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; };
let initialized = false;
let selected = '';
let graph = null;

function nodeLabel(id) {
  const ext = parseExternalKey(id);
  if (ext) return `${ext.kind === 'video' ? 'Video de YouTube' : 'Canal de YouTube'} ${ext.id}`;
  const record = graph?.nodes.get(id);
  if (!record) return `Objeto no disponible (${id.slice(0, 8)}…)`;
  const d = describeObject(record);
  return `${d.label}: ${d.title}`;
}

function nodeLink(id) {
  const ext = parseExternalKey(id);
  if (ext) {
    const a = el('a', nodeLabel(id));
    a.href = ext.kind === 'video' ? `https://www.youtube.com/watch?v=${ext.id}` : `https://www.youtube.com/channel/${ext.id}`;
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  }
  if (!graph.nodes.has(id)) return el('span', nodeLabel(id), 'module-help');
  const b = el('button', nodeLabel(id), 'link-button'); b.type = 'button';
  b.addEventListener('click', () => { selected = id; renderDetail(); });
  return b;
}

function renderDetail() {
  const root = $('graph-detail');
  const record = graph?.nodes.get(selected);
  root.replaceChildren();
  if (!record) { root.append(el('p', 'Elige un objeto para ver sus relaciones y su cadena de procedencia.', 'notes-empty')); return; }
  const d = describeObject(record);
  root.append(el('p', d.label, 'eyebrow'), el('h3', d.title));
  root.append(el('p', `Procedencia: ${d.provenanceLabel}. Creado ${String(d.createdAt || '—').slice(0, 10)}, actualizado ${String(d.updatedAt || '—').slice(0, 10)}. ID ${d.id}`, 'source-note'));
  const def = typeOfRecord(record);
  if (def) root.append(el('p', `Persistencia: ${def.persistence}`, 'module-help'));
  const section = (title, items, render) => {
    root.append(el('h4', `${title} (${items.length})`));
    if (!items.length) { root.append(el('p', 'Ninguna.', 'notes-empty')); return; }
    const ul = el('ul', undefined, 'graph-links');
    for (const item of items) { const li = el('li'); render(li, item); ul.append(li); }
    root.append(ul);
  };
  section('Relaciones salientes', graph.outgoing(selected), (li, l) => li.append(`${LINK_LABELS[l.type] || l.type} → `, nodeLink(l.target)));
  section('Relaciones entrantes', graph.incoming(selected), (li, l) => li.append(nodeLink(l.source), ` ${LINK_LABELS[l.type] || l.type} esto`));
  const chain = graph.neighbourhood(selected, 3).filter(id => id !== selected);
  section('Contexto a 3 saltos (por qué existe este objeto y qué produjo)', chain, (li, id) => li.append(nodeLink(id)));
}

export async function renderGraph() {
  if (!$('graph-list')) return;
  const records = await listAllRecords();
  graph = buildGraph(records);
  const typeSelect = $('graph-type');
  const current = typeSelect.value;
  const counts = Object.entries(OBJECT_TYPES).map(([name, def]) => [name, def, records.filter(r => r.type === def.storage).length]);
  typeSelect.replaceChildren(new Option(`Todos (${graph.nodes.size})`, ''), ...counts.filter(([, , n]) => n).map(([name, def, n]) => new Option(`${def.label} (${n})`, name)));
  typeSelect.value = [...typeSelect.options].some(o => o.value === current) ? current : '';
  const q = $('graph-search').value.trim().toLowerCase();
  const list = $('graph-list');
  list.replaceChildren();
  const visible = [...graph.nodes.values()].filter(r => !typeSelect.value || typeOfRecord(r)?.name === typeSelect.value)
    .filter(r => !q || `${r.title || ''} ${r.channelId || ''} ${r.id}`.toLowerCase().includes(q))
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))).slice(0, 200);
  if (!visible.length) list.append(el('p', graph.nodes.size ? 'Ningún objeto coincide.' : 'Aún no hay objetos. Empieza por el perfil del canal en «Crecimiento» o una investigación.', 'notes-empty'));
  for (const r of visible) {
    const b = el('button', `${describeObject(r).label}: ${r.title || r.channelId || r.id} · ${graph.outgoing(r.id).length}→ ${graph.incoming(r.id).length}←`, 'link-button graph-item');
    b.type = 'button';
    if (r.id === selected) b.setAttribute('aria-current', 'true');
    b.addEventListener('click', () => { selected = r.id; renderGraph(); });
    list.append(b);
  }
  renderDetail();
}

export async function initGraph() {
  if (!$('graph-list') || initialized) return;
  initialized = true;
  $('graph-type').addEventListener('change', () => renderGraph());
  $('graph-search').addEventListener('input', () => renderGraph());
  window.addEventListener('videoscope:view-changed', e => { if (e.detail.view === 'graph') renderGraph().catch(console.error); });
  for (const event of ['videoscope:objects-changed', 'videoscope:records-replaced']) window.addEventListener(event, () => { if (document.body.dataset.view === 'graph') renderGraph().catch(console.error); });
  await renderGraph();
}
