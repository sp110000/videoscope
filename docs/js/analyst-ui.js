import { listAllRecords } from './db.js';
import { allDatasets } from './own-analytics.js';
import { ANALYST_VERSION, LIMITS, runAnalyst, TOOLS } from './analyst.js';
import { chatWith, PROVIDERS } from './ai-providers.js';
import { PROVENANCE, describeObject } from './ontology.js';
import { ACTORS } from './actions.js';
import { perform, todayLocal } from './action-runner.js';

const $ = id => document.getElementById(id);
const el = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; };
let initialized = false;
let controller = null;
const status = (m, err = false) => { $('analyst-status').textContent = m; $('analyst-status').classList.toggle('error', err); };

function citationLabel(c, steps, records) {
  const step = steps.find(s => s.id === c);
  if (step) return `${c}: herramienta ${step.tool}`;
  const r = records.find(x => x.id === c);
  return r ? `${describeObject(r).label}: ${r.title || r.id}` : c;
}

function renderResult(result, question, records) {
  const out = $('analyst-output');
  const turn = el('article', undefined, 'analyst-msg');
  turn.append(el('p', `Pregunta: ${question}`, 'eyebrow'));
  const plan = el('details'); plan.open = result.mode === 'sin-ia';
  plan.append(el('summary', `Plan ejecutado (${result.steps.length} paso(s), modo ${result.mode === 'ia' ? 'con modelo local' : 'sin IA'})`));
  const ul = el('ul', undefined, 'graph-links');
  for (const s of result.steps) ul.append(el('li', `${s.id} · ${s.tool}(${JSON.stringify(s.args)}) → ${s.error ? `rechazado: ${s.error}` : s.text.split('\n')[0].slice(0, 200)}`));
  plan.append(ul);
  turn.append(plan);
  const answer = el('div');
  for (const line of result.answer.text.split('\n')) answer.append(el('p', line));
  turn.append(answer);
  turn.append(el('p', `Tipo de respuesta: ${PROVENANCE[result.answer.provenance]}. ${result.answer.sourced ? `Fuentes verificadas: ${result.answer.citations.map(c => citationLabel(c, result.steps, records)).join(' · ')}` : 'Sin fuentes verificables: trátala como opinión del modelo.'}`, 'source-note'));
  for (const w of result.warnings) turn.append(el('p', `⚠ ${w}`, 'module-status error'));
  for (const p of result.proposals) {
    const box = el('div', undefined, 'module-card');
    box.append(el('p', `Propuesta ${p.id} del asistente (${TOOLS[p.tool].description}) — pendiente de tu aprobación${p.afterInjectionWarning ? '. ATENCIÓN: se generó después de detectar texto sospechoso en los datos.' : ''}`, 'module-help'));
    box.append(el('pre', JSON.stringify(p.params, null, 2), 'ai-output'));
    const actions = el('div', undefined, 'card-actions');
    const approve = el('button', 'Aprobar y ejecutar', 'button primary'); approve.type = 'button';
    const reject = el('button', 'Rechazar', 'button tertiary'); reject.type = 'button';
    approve.addEventListener('click', async () => {
      try {
        await perform(p.action, p.params, { actor: ACTORS.ai, approval: { by: ACTORS.user, at: new Date().toISOString(), proposalId: p.id } });
        actions.replaceChildren(el('span', 'Aprobada y ejecutada; queda en el registro de acciones.', 'module-status'));
      } catch (error) { status(error.failures ? `No se aplicó: ${error.failures.join(' ')}` : error.message, true); }
    });
    reject.addEventListener('click', () => actions.replaceChildren(el('span', 'Rechazada. No se ha guardado nada.', 'module-help')));
    actions.append(approve, reject);
    box.append(actions);
    turn.append(box);
  }
  out.prepend(turn);
}

async function ask() {
  const question = $('analyst-question').value.trim();
  const providerId = $('analyst-provider').value;
  if (!question) return status('Escribe una pregunta.', true);
  if (providerId !== 'none' && !$('analyst-consent').checked) return status('Marca el consentimiento para enviar la pregunta y los resultados de herramientas a tu modelo local.', true);
  controller?.abort();
  controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);
  $('analyst-cancel').hidden = false;
  status(providerId === 'none' ? 'Consultando herramientas…' : 'Consultando al modelo local y a las herramientas…');
  try {
    const records = (await listAllRecords()).filter(r => r.type !== 'document');
    const data = { records, reports: await allDatasets(), today: todayLocal() };
    const provider = providerId === 'none' ? null : (messages, signal) => chatWith(providerId, { model: $('analyst-model').value, messages, signal });
    const result = await runAnalyst({ question, provider, data, signal: controller.signal });
    renderResult(result, question, records);
    status(`Respuesta lista (${result.steps.length} paso(s)).`);
  } catch (error) {
    status(error.name === 'AbortError' ? 'Consulta cancelada.' : error.message, true);
  } finally {
    clearTimeout(timer);
    $('analyst-cancel').hidden = true;
  }
}

export function initAnalyst() {
  if (!$('analyst-form') || initialized) return;
  initialized = true;
  const select = $('analyst-provider');
  select.replaceChildren(...Object.entries(PROVIDERS).map(([id, p]) => { const o = new Option(p.label, id); o.disabled = !p.available; return o; }));
  const note = () => { const p = PROVIDERS[select.value]; $('analyst-provider-note').textContent = p.note; $('analyst-model-field').hidden = !p.needsModel; $('analyst-consent-field').hidden = select.value === 'none'; };
  select.addEventListener('change', note); note();
  $('analyst-providers-status').textContent = `Estado de proveedores: ${Object.values(PROVIDERS).map(p => `${p.label}${p.available ? '' : ' — ' + p.note}`).join(' · ')}`;
  $('analyst-limits').textContent = `Analista v${ANALYST_VERSION}: máximo ${LIMITS.maxSteps} pasos y ${LIMITS.maxProposals} propuestas por pregunta; herramientas de sólo lectura (${Object.entries(TOOLS).filter(([, t]) => t.kind === 'read').map(([n]) => n).join(', ')}) y de propuesta (${Object.entries(TOOLS).filter(([, t]) => t.kind === 'proposal').map(([n]) => n).join(', ')}). Ninguna herramienta borra, publica ni contacta servicios externos.`;
  $('analyst-form').addEventListener('submit', e => { e.preventDefault(); ask(); });
  $('analyst-cancel').addEventListener('click', () => controller?.abort());
  for (const b of document.querySelectorAll('[data-analyst-question]')) b.addEventListener('click', () => { $('analyst-question').value = b.dataset.analystQuestion; });
}
