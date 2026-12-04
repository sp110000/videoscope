import { listRecords } from './db.js';
import { ADVISOR_VERSION, advise, channelState, GOAL_METRICS, goalProgress } from './growth.js';
import { PROVENANCE } from './ontology.js';
import { allDatasets, formatMetric } from './own-analytics.js';
import { perform, todayLocal } from './action-runner.js';
import { addDays } from './decisions-core.js';
import { launchPlan } from './launch-plan.js';

const $ = id => document.getElementById(id);
const el = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; };
const button = (text, cls, onClick) => { const b = el('button', text, `button ${cls}`); b.type = 'button'; b.addEventListener('click', onClick); return b; };
let initialized = false;
let profileId = '';

const status = (message, error = false) => { const s = $('growth-status'); if (!s) return; s.textContent = message; s.classList.toggle('error', error); };
const failure = error => status(error.failures ? `No se aplicó: ${error.failures.join(' ')}` : error.message, true);

export async function growthSnapshot() {
  const [profiles, goals, research, decisions, labs, references, recommendations, reports] = await Promise.all([
    listRecords('channel-profile'), listRecords('growth-goal'), listRecords('research'), listRecords('decision'), listRecords('title-lab'),
    listRecords('reference-channel'), listRecords('recommendation'), allDatasets()]);
  return { profiles, goals, research, decisions, labs, references, recommendations, reports };
}

export async function currentRecommendations() {
  const snapshot = await growthSnapshot();
  return { snapshot, recommendations: advise(snapshot, todayLocal()), state: channelState({ profile: snapshot.profiles[0], decisions: snapshot.decisions, reports: snapshot.reports }) };
}

const PRIORITY = { 1: 'Prioridad alta', 2: 'Prioridad media', 3: 'Prioridad baja' };
const VIEW_LABEL = { growth: 'Ir a Crecimiento', channels: 'Ir a Canales', research: 'Ir a Investigación', decisions: 'Ir a Decisiones', content: 'Ir al Laboratorio', analytics: 'Ir a Analítica' };

function recommendationCard(r, today) {
  const card = el('article', undefined, 'module-card advisor-card');
  card.dataset.key = r.key;
  card.append(el('p', PRIORITY[r.priority] || '', 'eyebrow'), el('h4', r.title));
  const dl = el('dl', undefined, 'advisor-facts');
  const row = (term, node) => { dl.append(el('dt', term)); const dd = el('dd'); dd.append(node); dl.append(dd); };
  const evidence = el('ul');
  for (const e of r.evidence) evidence.append(el('li', `${e.text} — ${PROVENANCE[e.provenance] || e.provenance}`));
  row('Evidencia', evidence);
  row('Inferencia', document.createTextNode(r.inference));
  row('Incertidumbre', document.createTextNode(r.uncertainty));
  row('Acción', document.createTextNode(r.action));
  row('Métrica para comprobarlo', document.createTextNode(r.metric));
  row('Revisión', document.createTextNode(addDays(today, r.reviewInDays)));
  card.append(dl);
  const actions = el('div', undefined, 'card-actions');
  const payload = { key: r.key, title: r.title, evidence: r.evidence.map(e => ({ text: e.text, provenance: e.provenance, ref: e.ref || '' })), inference: r.inference,
    uncertainty: r.uncertainty, action: r.action, metric: r.metric, reviewInDays: r.reviewInDays, goalId: r.goalId, researchId: r.researchId };
  actions.append(
    button('Aceptar y crear tarea', 'primary', () => perform('recommendation.accept', payload).then(() => status(`Tarea creada con revisión el ${addDays(today, r.reviewInDays)}.`)).catch(failure)),
    button('Convertir en decisión', 'secondary', () => perform('recommendation.to-decision', payload).then(() => status('Decisión propuesta creada en «Decisiones».')).catch(failure)),
    button('Descartar 30 días', 'tertiary', () => perform('recommendation.dismiss', payload).then(() => status('Recomendación descartada durante 30 días.')).catch(failure)));
  if (VIEW_LABEL[r.view]) { const a = el('a', VIEW_LABEL[r.view], 'button tertiary'); a.href = `#${r.view}`; actions.append(a); }
  card.append(actions);
  return card;
}

function goalItem(goal, snapshot, today) {
  const item = el('article', undefined, 'record-item');
  const def = GOAL_METRICS[goal.metric];
  item.append(el('h4', goal.title));
  item.append(el('p', `${def?.label || goal.metric} · meta ${goal.target} · hasta ${goal.deadline} · ${goal.status}${def?.kind === 'resultado' ? ' · objetivo de resultado: depende de factores externos' : ' · objetivo de proceso'}`, 'module-help'));
  if (goal.status === 'activa') {
    const p = goalProgress(goal, snapshot, today);
    item.append(el('p', p.value === null ? `Progreso: sin dato. ${p.reason}` : `Progreso: ${def?.analytics ? formatMetric(def.analytics, p.value) : p.value} de ${goal.target} — ${PROVENANCE[p.provenance] || ''}. ${p.method}`, 'source-note'));
    const note = el('input'); note.maxLength = 2000; note.placeholder = 'Nota de cierre'; note.setAttribute('aria-label', `Nota de cierre de ${goal.title}`);
    const actions = el('div', undefined, 'card-actions');
    for (const [label, s] of [['Cumplido', 'cumplida'], ['No cumplido', 'no cumplida'], ['Abandonar', 'abandonada']]) {
      actions.append(button(label, 'tertiary', () => perform('growth-goal.close', { id: goal.id, status: s, resultNote: note.value }).then(() => status('Objetivo cerrado.')).catch(failure)));
    }
    item.append(note, actions);
  } else if (goal.resultNote) item.append(el('p', `Cierre: ${goal.resultNote}`, 'module-help'));
  return item;
}

function fillProfile(profile) {
  profileId = profile?.id || '';
  if (!profile) return;
  const set = (id, v) => { if ($(id) && document.activeElement !== $(id)) $(id).value = v ?? ''; };
  set('profile-title', profile.title); set('profile-channel', profile.channelId); set('profile-stage', profile.stage); set('profile-niche', profile.niche);
  set('profile-audience', profile.audience); set('profile-language', profile.language); set('profile-cadence', profile.cadence); set('profile-hours', profile.hoursPerWeek);
  set('profile-formats', profile.formats || 'largos'); set('profile-notes', profile.notes);
}

const AREA = { decisions: 'Ir a Decisiones', content: 'Ir al Laboratorio' };
function renderLaunch(plan) {
  const root = $('launch-plan');
  if (!root) return;
  root.replaceChildren();
  plan.slots.forEach((slot, i) => {
    const card = el('article', undefined, 'module-card launch-slot');
    card.dataset.decision = slot.decisionId;
    card.append(el('p', `Video ${i + 1} · ${slot.done} de ${slot.steps.length} pasos`, 'eyebrow'), el('h4', slot.title));
    const ol = el('ol', undefined, 'check-list');
    for (const s of slot.steps) ol.append(el('li', `${s.done ? '✓' : s.due ? '⚠' : '○'} ${s.label} — ${s.detail}`, `check-${s.done ? 'ok' : 'revisar'}`));
    card.append(ol);
    if (slot.next) {
      const a = el('a', `Siguiente: ${slot.next.label} (${AREA[slot.next.view] || 'abrir'})`, 'button secondary'); a.href = `#${slot.next.view}`; card.append(a);
    } else card.append(el('p', 'Completo: hipótesis revisada con su resultado.', 'module-status'));
    root.append(card);
  });
  for (let i = 0; i < plan.empty; i += 1) {
    const card = el('article', undefined, 'module-card launch-slot launch-empty');
    card.append(el('p', `Video ${plan.slots.length + i + 1} · sin decisión`, 'eyebrow'),
      el('p', 'Se ocupa con la siguiente decisión que confirmes. Puedes crearla desde una investigación, desde una hipótesis en el globo o desde el asesor («Convertir en decisión»).', 'module-help'));
    root.append(card);
  }
  if (plan.empty && plan.candidates.length) {
    const p = el('p', `Decisiones propuestas sin confirmar: ${plan.candidates.map(c => `«${c.title}»`).join(', ')}. Confírmalas en Decisiones para que entren en el plan.`, 'module-help');
    root.append(p);
  }
}

export async function renderGrowth() {
  if (!$('advisor-list')) return;
  const today = todayLocal();
  const { snapshot, recommendations, state } = await currentRecommendations();
  const profile = snapshot.profiles[0];
  fillProfile(profile);
  $('profile-state').textContent = profile
    ? `Observado: ${state.registeredPublications} publicación(es) registradas en decisiones, ${state.videosInReports} video(s) en ${state.reports} informe(s) propio(s).${state.contradiction ? ` ${state.contradiction}` : ''}`
    : 'Aún no hay perfil. Funciona también para canales sin publicaciones.';
  const goals = $('goal-list');
  goals.replaceChildren();
  if (!snapshot.goals.length) goals.append(el('p', 'Sin objetivos. Con un canal sin publicaciones, empieza por un objetivo de proceso.', 'notes-empty'));
  for (const g of snapshot.goals.sort((a, b) => (a.status === 'activa' ? 0 : 1) - (b.status === 'activa' ? 0 : 1) || a.deadline.localeCompare(b.deadline))) goals.append(goalItem(g, snapshot, today));
  renderLaunch(launchPlan(snapshot, today));
  const list = $('advisor-list');
  list.replaceChildren();
  list.append(el('p', `Asesor v${ADVISOR_VERSION}: ${recommendations.length} recomendación(es) a partir de ${snapshot.research.length} investigación(es), ${snapshot.decisions.length} decisión(es), ${snapshot.references.length} canal(es) de referencia y ${snapshot.reports.length} informe(s). Reglas explícitas, sin puntuaciones de éxito.`, 'module-help'));
  if (!recommendations.length) list.append(el('p', 'No hay recomendaciones pendientes con los datos actuales.', 'notes-empty'));
  for (const r of recommendations) list.append(recommendationCard(r, today));
  const log = $('action-log');
  const entries = (await listRecords('action-log')).slice(0, 30);
  log.replaceChildren(...(entries.length ? entries.map(e => el('p', `${e.at?.slice(0, 16).replace('T', ' ')} · ${e.actor}${e.approvedBy ? ` (aprobado por ${e.approvedBy})` : ''} · ${e.summary}`, 'source-note')) : [el('p', 'Sin acciones registradas.', 'notes-empty')]));
}

export async function initGrowth() {
  if (!$('profile-form') || initialized) return;
  initialized = true;
  const metric = $('goal-metric');
  metric.replaceChildren(...Object.entries(GOAL_METRICS).map(([k, d]) => new Option(`${d.label} (${d.kind})`, k)));
  const help = () => { $('goal-metric-help').textContent = GOAL_METRICS[metric.value].kind === 'resultado' ? 'Objetivo de resultado: se mide sólo con un informe propio cuyo periodo esté dentro del objetivo. No depende sólo de ti.' : 'Objetivo de proceso: depende de tu trabajo y se mide con tus registros locales.'; };
  metric.addEventListener('change', help); help();
  $('profile-form').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await perform('channel-profile.save', { id: profileId || undefined, title: $('profile-title').value, channelId: $('profile-channel').value, stage: $('profile-stage').value, niche: $('profile-niche').value,
        audience: $('profile-audience').value, language: $('profile-language').value, cadence: $('profile-cadence').value, hoursPerWeek: $('profile-hours').value, formats: $('profile-formats').value, notes: $('profile-notes').value });
      status('Perfil guardado.');
    } catch (error) { failure(error); }
  });
  $('goal-form').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await perform('growth-goal.save', { title: $('goal-title').value, metric: metric.value, target: $('goal-target').value, deadline: $('goal-deadline').value, profileId });
      e.target.reset(); help();
      status('Objetivo definido.');
    } catch (error) { failure(error); }
  });
  for (const event of ['videoscope:objects-changed', 'videoscope:records-replaced', 'videoscope:analytics-changed', 'videoscope:view-changed']) window.addEventListener(event, () => { renderGrowth().catch(console.error); renderOverview().catch(console.error); });
  await renderGrowth();
  await renderOverview();
}

/** Overview: next actions, goals and due reviews, from the same snapshot as the advisor. */
export async function renderOverview() {
  if (!$('overview-next')) return;
  const today = todayLocal();
  const { snapshot, recommendations, state } = await currentRecommendations();
  const stats = $('overview-stats');
  const stat = (label, value, note) => { const a = el('article'); a.append(el('span', label), el('strong', String(value)), el('small', note)); return a; };
  stats.replaceChildren(
    stat('Canal', snapshot.profiles[0]?.title || '—', snapshot.profiles[0] ? `Etapa declarada: ${snapshot.profiles[0].stage}; ${state.observedVideos} video(s) observados` : 'Sin perfil'),
    stat('Investigaciones', snapshot.research.length, `${snapshot.references.length} canal(es) de referencia`),
    stat('Decisiones', snapshot.decisions.length, `${snapshot.decisions.filter(d => d.outcome?.reviewedAt).length} revisada(s) con resultado`));
  const next = $('overview-next');
  next.replaceChildren();
  if (!recommendations.length) next.append(el('p', 'Sin acciones pendientes con los datos actuales.', 'notes-empty'));
  for (const r of recommendations.slice(0, 3)) {
    const item = el('article', undefined, 'record-item');
    item.append(el('h4', r.title), el('p', `${r.action} Revisión: ${addDays(today, r.reviewInDays)}.`, 'module-help'));
    next.append(item);
  }
  const goals = $('overview-goals');
  goals.replaceChildren();
  const active = snapshot.goals.filter(g => g.status === 'activa');
  const due = snapshot.decisions.filter(d => d.reviewDate && d.reviewDate <= today && !d.outcome?.reviewedAt);
  if (!active.length && !due.length) goals.append(el('p', 'Sin objetivos activos ni revisiones pendientes.', 'notes-empty'));
  for (const g of active) {
    const p = goalProgress(g, snapshot, today);
    goals.append(el('p', `${g.title}: ${p.value === null ? 'sin dato' : `${GOAL_METRICS[g.metric]?.analytics ? formatMetric(GOAL_METRICS[g.metric].analytics, p.value) : p.value} de ${g.target}`} (hasta ${g.deadline})`, 'source-note'));
  }
  for (const d of due) goals.append(el('p', `Revisión pendiente: ${d.title} (${d.reviewDate})`, 'module-status error'));
}
