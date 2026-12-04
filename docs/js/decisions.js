import { listRecords, saveRecord, deleteRecord, exclusive } from './db.js';
import { addDays, confirmable, decisionFromResearch, DECISION_STATUSES, dueReviews, findVideoInReports, VERDICTS } from './decisions-core.js';
import { createLabForDecision } from './title-lab.js';
import { concerns, perform } from './action-runner.js';
import { researchSummary } from './research.js';
import { allDatasets, formatMetric } from './own-analytics.js';
import { COLUMNS } from './analytics.js';

const TYPE = 'decision';
const $ = id => document.getElementById(id);
const el = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; };
let initialized = false;
const today = () => new Date().toISOString().slice(0, 10);
const status = (m, err = false) => { $('decision-status').textContent = m; $('decision-status').classList.toggle('error', err); };

export async function createDecisionFromResearch(research) {
  const decision = decisionFromResearch(research, researchSummary(research).text);
  await saveRecord(decision);
  await renderDecisions();
  location.hash = 'decisions';
  return decision;
}

async function patch(id, mutator, { rerender = true } = {}) {
  const done = await exclusive(async () => {
    const d = (await listRecords(TYPE)).find(x => x.id === id);
    if (!d) return false;
    mutator(d);
    await saveRecord(d);
    return true;
  });
  if (done && rerender) await renderDecisions();
  if (done) window.dispatchEvent(new CustomEvent('videoscope:decision-saved', { detail: { id } }));
}

function field(label, node) { const l = el('label', label, 'form-label'); l.append(node); return l; }

function frame(d) {
  const box = el('fieldset', undefined, 'decision-frame');
  box.append(el('legend', 'Marco de decisión'));
  const text = (label, key, max, rows = 0, placeholder = '') => {
    const input = rows ? el('textarea') : el('input');
    if (rows) input.rows = rows;
    input.maxLength = max; input.value = d[key] || ''; input.placeholder = placeholder;
    input.addEventListener('change', () => patch(d.id, x => { x[key] = input.value.slice(0, max); }, { rerender: false }));
    box.append(field(label, input));
  };
  text('Pregunta que se decide', 'question', 300, 0, '¿Qué hay que decidir exactamente?');
  const options = el('ol', undefined, 'decision-options');
  for (const o of d.options || []) {
    const li = el('li', o.text);
    const rm = el('button', 'Quitar', 'button tertiary'); rm.type = 'button'; rm.setAttribute('aria-label', `Quitar opción ${o.text}`);
    rm.addEventListener('click', () => patch(d.id, x => { x.options = x.options.filter(y => y.id !== o.id); if (x.chosen === o.id) x.chosen = ''; }));
    li.append(' ', rm); options.append(li);
  }
  const newOption = el('input'); newOption.maxLength = 300; newOption.placeholder = 'Otra opción considerada'; newOption.setAttribute('aria-label', 'Nueva opción');
  const addOption = el('button', 'Añadir opción', 'button tertiary'); addOption.type = 'button';
  addOption.addEventListener('click', () => { if (newOption.value.trim()) patch(d.id, x => { x.options = [...(x.options || []), { id: crypto.randomUUID().slice(0, 8), text: newOption.value.trim().slice(0, 300) }].slice(0, 10); }); });
  box.append(el('p', 'Opciones consideradas', 'form-label'), options, newOption, addOption);
  const chosen = el('select'); chosen.append(new Option('— sin elegir —', ''), ...(d.options || []).map(o => new Option(o.text, o.id))); chosen.value = d.chosen || '';
  chosen.addEventListener('change', () => patch(d.id, x => { x.chosen = chosen.value; }));
  box.append(field('Opción elegida', chosen));
  text('Razón de la elección', 'reason', 2000, 2);
  text('Incertidumbres conocidas', 'uncertainties', 2000, 2, 'Qué podría hacer que esta decisión sea equivocada');
  text('Responsable', 'owner', 120);
  const follow = el('ul', undefined, 'check-list');
  for (const f of d.followUps || []) {
    const li = el('li'); const label = el('label'); const box2 = el('input'); box2.type = 'checkbox'; box2.checked = !!f.done;
    box2.addEventListener('change', () => patch(d.id, x => { x.followUps.find(y => y.id === f.id).done = box2.checked; }));
    label.append(box2, document.createTextNode(` ${f.text}`)); li.append(label); follow.append(li);
  }
  const newFollow = el('input'); newFollow.maxLength = 300; newFollow.placeholder = 'Acción de seguimiento'; newFollow.setAttribute('aria-label', 'Nueva acción de seguimiento');
  const addFollow = el('button', 'Añadir seguimiento', 'button tertiary'); addFollow.type = 'button';
  addFollow.addEventListener('click', () => { if (newFollow.value.trim()) patch(d.id, x => { x.followUps = [...(x.followUps || []), { id: crypto.randomUUID().slice(0, 8), text: newFollow.value.trim().slice(0, 300), done: false }].slice(0, 30); }); });
  box.append(el('p', 'Acciones de seguimiento', 'form-label'), follow, newFollow, addFollow);
  if (d.status === 'propuesta') {
    const confirm = el('button', 'Confirmar decisión', 'button primary'); confirm.type = 'button';
    confirm.addEventListener('click', () => {
      const missing = confirmable(d);
      if (missing.length) return status(`Para confirmar falta: ${missing.join(', ')}.`, true);
      patch(d.id, x => { x.status = 'decidida'; x.decidedAt = new Date().toISOString(); });
    });
    box.append(confirm);
  }
  return box;
}

async function decisionCard(d, reports, research, context) {
  const card = el('article', undefined, 'module-card decision-card');
  card.dataset.id = d.id;
  card.append(el('h4', d.title || 'Decisión sin título'));
  card.append(el('p', `Estado: ${d.status}${d.reviewDate ? ` · revisión ${d.reviewDate}` : ''}${d.researchId ? ` · investigación: ${research.find(r => r.id === d.researchId)?.title || 'borrada'}` : ''}${d.goalId ? ` · objetivo: ${context.goals.find(g => g.id === d.goalId)?.title || 'borrado'}` : ''}${d.recommendationId ? ' · procede de una recomendación del asesor' : ''}`, 'module-help'));
  card.append(frame(d));
  if (d.finding) card.append(el('p', `Hallazgo: ${d.finding}`));
  if (d.evidenceRefs?.length) {
    const ul = el('ul');
    for (const e of d.evidenceRefs) {
      const li = el('li', `${e.kind}: ${e.label}${e.ref && e.kind !== 'video' ? ` (${e.ref})` : ''}`);
      if (e.kind === 'video' && /^[A-Za-z0-9_-]{11}$/.test(e.ref)) { const a = el('a', ` ver ${e.ref}`); a.href = `https://www.youtube.com/watch?v=${e.ref}`; a.target = '_blank'; a.rel = 'noopener noreferrer'; li.append(a); }
      ul.append(li);
    }
    card.append(el('p', 'Evidencias referenciadas:'), ul);
  }
  const hyp = el('textarea'); hyp.rows = 2; hyp.maxLength = 2000; hyp.value = d.hypothesis || '';
  hyp.addEventListener('change', () => patch(d.id, x => { x.hypothesis = hyp.value; }, { rerender: false }));
  const exp = el('textarea'); exp.rows = 2; exp.maxLength = 1000; exp.value = d.expected || ''; exp.placeholder = 'Ej.: más visualizaciones interesadas en 28 días que la mediana de mis últimos videos largos';
  exp.addEventListener('change', () => patch(d.id, x => { x.expected = exp.value; }, { rerender: false }));
  card.append(field('Hipótesis', hyp), field('Qué resultado la confirmaría (definido antes de publicar)', exp));

  const actions = el('div', undefined, 'card-actions');
  const lab = context.labs.find(l => l.decisionId === d.id);
  if (lab) card.append(el('p', `Ficha de contenido: «${lab.title}» en el laboratorio.`, 'module-help'));
  else if (d.status !== 'propuesta') {
    const prepLab = el('button', 'Preparar en el laboratorio de contenido', 'button secondary'); prepLab.type = 'button';
    prepLab.addEventListener('click', async () => { await createLabForDecision(d); await renderDecisions(); status('Ficha creada en el laboratorio de contenido.'); location.hash = 'title-lab'; });
    actions.append(prepLab);
  }
  if (!d.projectRef && !d.workItemId) {
    const prep = el('button', 'Convertir en proyecto con tareas', 'button secondary'); prep.type = 'button';
    prep.addEventListener('click', async () => {
      try { await perform('decision.to-project', { decisionId: d.id }); status('Proyecto creado con tareas de guion, grabación, edición y publicación en «Espacio de trabajo».'); }
      catch (error) { status(error.failures ? error.failures.join(' ') : error.message, true); }
    });
    actions.append(prep);
  } else card.append(el('p', d.projectRef ? 'Proyecto con tareas en «Espacio de trabajo».' : 'Contenido en preparación en el estudio audiovisual.', 'module-help'));

  const vid = el('input'); vid.maxLength = 11; vid.value = d.publishedVideoId || ''; vid.placeholder = 'ID del video publicado';
  const pub = el('button', 'Marcar como publicada', 'button secondary'); pub.type = 'button';
  pub.addEventListener('click', () => {
    if (!/^[A-Za-z0-9_-]{11}$/.test(vid.value.trim())) return status('El ID de video debe tener 11 caracteres.', true);
    patch(d.id, x => { x.publishedVideoId = vid.value.trim(); x.status = 'publicada'; x.publishedAt = today(); x.reviewDate = x.reviewDate || addDays(today(), 28); });
  });
  card.append(field('Video publicado', vid));
  actions.append(pub);
  const rev = el('input'); rev.type = 'date'; rev.value = d.reviewDate || '';
  rev.addEventListener('change', () => patch(d.id, x => { x.reviewDate = rev.value; }));
  card.append(field('Fecha de revisión', rev));

  if (d.publishedVideoId) {
    const found = findVideoInReports(reports, d.publishedVideoId);
    if (found.length) {
      card.append(el('p', 'Resultados en tus informes propios:'));
      for (const f of found) {
        const metrics = Object.entries(f.metrics).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `${COLUMNS[k]?.label || k}: ${formatMetric(k, v)}`).join(' · ');
        card.append(el('p', `${f.title} (${f.periodStart || '?'} a ${f.periodEnd || '?'}, ${f.source === 'youtube-analytics-api' ? 'API' : 'CSV'}): ${metrics || 'sin métricas'}`, 'source-note'));
      }
    } else card.append(el('p', 'Este video aún no aparece en ningún informe propio. Importa un CSV o consulta la API después de la fecha de revisión.', 'module-help'));
  }
  const verdict = el('select'); for (const v of ['', ...VERDICTS]) verdict.append(new Option(v || '— sin revisar —', v));
  verdict.value = d.outcome?.verdict || '';
  const outcome = el('textarea'); outcome.rows = 2; outcome.maxLength = 2000; outcome.value = d.outcome?.text || ''; outcome.placeholder = 'Qué ocurrió, comparado con lo esperado, y con qué datos';
  const saveOutcome = el('button', 'Registrar revisión', 'button primary'); saveOutcome.type = 'button';
  saveOutcome.addEventListener('click', () => {
    if (!verdict.value) return status('Elige si la hipótesis se confirmó, se refutó o no es concluyente.', true);
    patch(d.id, x => { x.outcome = { verdict: verdict.value, text: outcome.value.slice(0, 2000), reviewedAt: new Date().toISOString() }; x.status = 'revisada'; });
  });
  card.append(field('Veredicto de la revisión', verdict), outcome);
  actions.append(saveOutcome);
  const del = el('button', 'Borrar', 'button tertiary'); del.type = 'button';
  del.addEventListener('click', async () => { await deleteRecord(d.id); await renderDecisions(); });
  actions.append(del);
  card.append(actions);
  return card;
}

export async function renderDecisions() {
  const root = $('decision-list');
  if (!root) return;
  const [decisions, reports, research, goals, labs] = await Promise.all([listRecords(TYPE), allDatasets(), listRecords('research'), listRecords('growth-goal'), listRecords('title-lab')]);
  const due = dueReviews(decisions, today());
  $('decision-due').textContent = due.length ? `${due.length} decisión(es) con revisión pendiente: ${due.map(d => `${d.title} (${d.reviewDate})`).join(', ')}.` : 'No hay revisiones pendientes.';
  $('decision-due').classList.toggle('error', due.length > 0);
  const filter = $('decision-filter').value;
  const visible = decisions.filter(d => !filter || (filter === 'due' ? due.includes(d) : d.status === filter))
    .sort((a, b) => String(a.reviewDate || '9999').localeCompare(String(b.reviewDate || '9999')));
  root.replaceChildren();
  if (!visible.length) root.append(el('p', 'Sin decisiones en esta vista. Crea una desde una investigación o con el formulario.', 'notes-empty'));
  for (const d of visible) root.append(await decisionCard(d, reports, research, { goals, labs }));
}

export async function initDecisions() {
  if (!$('decision-form') || initialized) return;
  initialized = true;
  const filter = $('decision-filter');
  filter.replaceChildren(new Option('Todas', ''), new Option('Revisión pendiente', 'due'), ...DECISION_STATUSES.map(s => new Option(s, s)));
  filter.addEventListener('change', () => renderDecisions());
  $('decision-form').addEventListener('submit', async e => {
    e.preventDefault();
    await saveRecord({ id: crypto.randomUUID(), type: TYPE, status: 'propuesta', title: $('decision-title').value.trim().slice(0, 200), finding: $('decision-finding').value.trim().slice(0, 2000),
      question: $('decision-question').value.trim().slice(0, 300), options: [], chosen: '', reason: '', uncertainties: '', owner: '', followUps: [], goalId: '', recommendationId: '',
      hypothesis: '', expected: '', researchId: '', evidenceRefs: $('decision-ref').value.trim() ? [{ kind: 'fuente', label: 'Referencia', ref: $('decision-ref').value.trim().slice(0, 300) }] : [],
      workItemId: '', publishedVideoId: '', reviewDate: '', outcome: null, createdAt: new Date().toISOString() });
    e.target.reset();
    await renderDecisions();
    status('Decisión registrada.');
  });
  window.addEventListener('videoscope:records-replaced', () => renderDecisions().catch(console.error));
  window.addEventListener('videoscope:analytics-changed', () => renderDecisions().catch(console.error));
  window.addEventListener('videoscope:objects-changed', event => { if (concerns(event, ['decision', 'research', 'growth-goal', 'title-lab'])) renderDecisions().catch(console.error); });
  await renderDecisions();
}
