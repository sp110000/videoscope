import { listRecords, saveRecord, deleteRecord } from './db.js';
import { addDays, decisionFromResearch, DECISION_STATUSES, dueReviews, findVideoInReports, VERDICTS } from './decisions-core.js';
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
  return decision;
}

async function patch(id, mutator) {
  const d = (await listRecords(TYPE)).find(x => x.id === id);
  if (!d) return;
  mutator(d);
  await saveRecord(d);
  await renderDecisions();
}

function field(label, node) { const l = el('label', label, 'form-label'); l.append(node); return l; }

async function decisionCard(d, reports, research) {
  const card = el('article', undefined, 'module-card decision-card');
  card.dataset.id = d.id;
  card.append(el('h4', d.title || 'Decisión sin título'));
  card.append(el('p', `Estado: ${d.status}${d.reviewDate ? ` · revisión ${d.reviewDate}` : ''}${d.researchId ? ` · investigación: ${research.find(r => r.id === d.researchId)?.title || 'borrada'}` : ''}`, 'module-help'));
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
  hyp.addEventListener('change', () => patch(d.id, x => { x.hypothesis = hyp.value; }));
  const exp = el('textarea'); exp.rows = 2; exp.maxLength = 1000; exp.value = d.expected || ''; exp.placeholder = 'Ej.: más visualizaciones interesadas en 28 días que la mediana de mis últimos videos largos';
  exp.addEventListener('change', () => patch(d.id, x => { x.expected = exp.value; }));
  card.append(field('Hipótesis', hyp), field('Qué resultado la confirmaría (definido antes de publicar)', exp));

  const actions = el('div', undefined, 'card-actions');
  if (!d.workItemId) {
    const prep = el('button', 'Crear tarea de preparación en el estudio', 'button secondary'); prep.type = 'button';
    prep.addEventListener('click', async () => {
      const id = crypto.randomUUID();
      await saveRecord({ id, type: 'work-item', kind: 'script', title: (d.title || 'Contenido').slice(0, 160), body: `Decisión: ${d.title}\nHipótesis: ${d.hypothesis || ''}`.slice(0, 10000), status: 'Guion', dueDate: '', projectId: '', projectName: '', createdAt: new Date().toISOString() });
      await patch(d.id, x => { x.workItemId = id; x.status = 'en preparación'; });
      window.dispatchEvent(new CustomEvent('videoscope:workspace-changed'));
      status('Tarea creada en «Estudio audiovisual».');
    });
    actions.append(prep);
  } else card.append(el('p', 'Contenido en preparación en el estudio audiovisual.', 'module-help'));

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
  const [decisions, reports, research] = await Promise.all([listRecords(TYPE), allDatasets(), listRecords('research')]);
  const due = dueReviews(decisions, today());
  $('decision-due').textContent = due.length ? `${due.length} decisión(es) con revisión pendiente: ${due.map(d => `${d.title} (${d.reviewDate})`).join(', ')}.` : 'No hay revisiones pendientes.';
  $('decision-due').classList.toggle('error', due.length > 0);
  const filter = $('decision-filter').value;
  const visible = decisions.filter(d => !filter || (filter === 'due' ? due.includes(d) : d.status === filter))
    .sort((a, b) => String(a.reviewDate || '9999').localeCompare(String(b.reviewDate || '9999')));
  root.replaceChildren();
  if (!visible.length) root.append(el('p', 'Sin decisiones en esta vista. Crea una desde una investigación o con el formulario.', 'notes-empty'));
  for (const d of visible) root.append(await decisionCard(d, reports, research));
}

export async function initDecisions() {
  if (!$('decision-form') || initialized) return;
  initialized = true;
  const filter = $('decision-filter');
  filter.replaceChildren(new Option('Todas', ''), new Option('Revisión pendiente', 'due'), ...DECISION_STATUSES.map(s => new Option(s, s)));
  filter.addEventListener('change', () => renderDecisions());
  $('decision-form').addEventListener('submit', async e => {
    e.preventDefault();
    await saveRecord({ id: crypto.randomUUID(), type: TYPE, status: 'decidida', title: $('decision-title').value.trim().slice(0, 200), finding: $('decision-finding').value.trim().slice(0, 2000),
      hypothesis: '', expected: '', researchId: '', evidenceRefs: $('decision-ref').value.trim() ? [{ kind: 'fuente', label: 'Referencia', ref: $('decision-ref').value.trim().slice(0, 300) }] : [],
      workItemId: '', publishedVideoId: '', reviewDate: '', outcome: null, createdAt: new Date().toISOString() });
    e.target.reset();
    await renderDecisions();
    status('Decisión registrada.');
  });
  window.addEventListener('videoscope:records-replaced', () => renderDecisions().catch(console.error));
  window.addEventListener('videoscope:analytics-changed', () => renderDecisions().catch(console.error));
  await renderDecisions();
}
