// Command Center (view "overview"): the current selection with its decisions and hypotheses, decisions in
// progress and operations (tasks due, recent audited actions). Reads the same objects as the other views.
import { listAllRecords } from './db.js';
import { buildGraph, describeObject, isPlaceKey } from './ontology.js';
import { currentSelection, placeLabel, select } from './selection.js';
import { todayLocal } from './action-runner.js';

/** On the globe or the map, screens with a panel open over the Earth; elsewhere the address changes. */
function go(view) { const t = ['globe', 'map'].includes(document.body.dataset.view) && document.getElementById(`geo-${view}-toggle`); if (t) { if (t.getAttribute('aria-expanded') !== 'true') t.click(); } else location.hash = view; }

const $ = id => document.getElementById(id);
const el = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; };
let initialized = false;

function addDays(iso, days) { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
const OPEN_DECISIONS = ['propuesta', 'decidida', 'en preparación'];
const VIEW_OF = { research: 'research', decision: 'decisions', hypothesis: 'globe', 'work-item': 'workspace', project: 'workspace', 'title-lab': 'content', recommendation: 'growth', 'growth-goal': 'growth' };

function linkButton(text, onClick) { const b = el('button', text, 'link-button'); b.type = 'button'; b.addEventListener('click', onClick); return b; }

export async function renderCommand() {
  if (!$('command-selection')) return;
  const records = await listAllRecords();
  const graph = buildGraph(records);
  const { key } = currentSelection();
  const sel = $('command-selection');
  sel.replaceChildren();
  if (!key) sel.append(el('p', 'Nada seleccionado. Elige un país en el globo o el mapa, o un objeto en el grafo: aquí verás sus decisiones, hipótesis y tareas.', 'notes-empty'));
  else {
    const record = graph.nodes.get(key);
    const title = isPlaceKey(key) ? `Lugar: ${placeLabel(key)}` : record ? `${describeObject(record).label}: ${describeObject(record).title}` : key;
    sel.append(el('h4', title));
    const related = graph.neighbourhood(key, 2).filter(id => id !== key).map(id => graph.nodes.get(id)).filter(Boolean);
    const groups = [['decision', 'Decisiones'], ['hypothesis', 'Hipótesis'], ['research', 'Investigaciones'], ['project', 'Proyectos'], ['work-item', 'Tareas']];
    let shown = 0;
    for (const [type, label] of groups) {
      const items = related.filter(r => r.type === type);
      if (!items.length) continue;
      shown += items.length;
      const ul = el('ul', undefined, 'graph-links');
      for (const r of items.slice(0, 8)) {
        const li = el('li');
        li.append(linkButton(`${r.title || r.statement || r.id}${r.status ? ` · ${r.status}` : ''}`, () => { select(r.id, 'command'); go(VIEW_OF[r.type] || 'graph'); }));
        ul.append(li);
      }
      sel.append(el('p', `${label} (${items.length})`, 'eyebrow'), ul);
    }
    if (!shown) sel.append(el('p', 'Sin decisiones, hipótesis ni tareas relacionadas todavía.', 'notes-empty'));
    const actions = el('div', undefined, 'card-actions');
    if (isPlaceKey(key) || (record?.places || []).length) actions.append(linkButton('Ver en el globo', () => { location.hash = 'globe'; }), linkButton('Ver en el mapa', () => { location.hash = 'map'; }));
    if (record || isPlaceKey(key)) actions.append(linkButton('Ver en el grafo', () => go('graph')));
    sel.append(actions);
  }

  const dec = $('command-decisions');
  dec.replaceChildren();
  const open = records.filter(r => r.type === 'decision' && OPEN_DECISIONS.includes(r.status)).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  if (!open.length) dec.append(el('p', 'No hay decisiones abiertas.', 'notes-empty'));
  for (const d of open.slice(0, 6)) {
    const item = el('article', undefined, 'record-item');
    item.append(el('h4', d.title), el('p', `${d.status}${d.projectRef ? ' · con proyecto' : ''}${(d.places || []).length ? ` · ${d.places.map(p => placeLabel(p.key)).join(', ')}` : ''}`, 'module-help'));
    item.append(linkButton('Seleccionar', () => select(d.id, 'command')));
    dec.append(item);
  }

  const ops = $('command-ops');
  ops.replaceChildren();
  const today = todayLocal(), horizon = addDays(today, 7);
  const due = records.filter(r => r.type === 'work-item' && r.dueDate && r.dueDate <= horizon).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  ops.append(el('p', `Tareas con fecha hasta ${horizon} (${due.length})`, 'eyebrow'));
  if (!due.length) ops.append(el('p', 'Ninguna tarea vence esta semana.', 'notes-empty'));
  for (const t of due.slice(0, 6)) ops.append(el('p', `${t.dueDate < today ? 'Vencida' : 'Vence'} ${t.dueDate}: ${t.title} (${t.status})`, t.dueDate < today ? 'module-status error' : 'source-note'));
  const log = records.filter(r => r.type === 'action-log').sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 5);
  ops.append(el('p', 'Últimas acciones registradas', 'eyebrow'));
  if (!log.length) ops.append(el('p', 'Sin acciones registradas.', 'notes-empty'));
  for (const l of log) ops.append(el('p', `${String(l.at).slice(0, 16).replace('T', ' ')} · ${l.actor}${l.approvedBy ? ` (aprobó ${l.approvedBy})` : ''} · ${l.summary}`, 'source-note'));
}

export function initCommand() {
  if (!$('command-selection') || initialized) return;
  initialized = true;
  // Shown as its view or as a panel over the globe and the map.
  const showing = () => document.body.dataset.view === 'overview' || (['globe', 'map'].includes(document.body.dataset.view) && document.body.dataset.geoPanel === 'overview');
  const refresh = () => { if (showing()) renderCommand().catch(console.error); };
  for (const event of ['videoscope:objects-changed', 'videoscope:records-replaced', 'videoscope:selection-changed', 'videoscope:workspace-changed']) window.addEventListener(event, refresh);
  for (const event of ['videoscope:view-changed', 'videoscope:panel-opened']) window.addEventListener(event, e => { if (e.detail.view === 'overview') renderCommand().catch(console.error); });
  renderCommand().catch(console.error);
}
