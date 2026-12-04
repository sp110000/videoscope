// Action types: the only sanctioned way for new modules (and the AI analyst) to change objects.
// Each action declares submission criteria (validated before anything is written), what it writes,
// whether it is sensitive, and leaves an audit entry ("action-log") with actor and approval.
// Principle: an AI assistant can only PROPOSE; a person approves; the same validated action then runs.

export const ACTORS = { user: 'usuario', ai: 'asistente-ia' };
export const CHANNEL_STAGES = ['sin-publicaciones', 'primeros-videos', 'en-crecimiento', 'consolidado'];
export const GOAL_STATUSES = ['activa', 'cumplida', 'no cumplida', 'abandonada'];
const CHANNEL = /^UC[A-Za-z0-9_-]{22}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const blank = v => v === undefined || v === null || String(v).trim() === '';
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const num = v => (blank(v) ? null : Number(v));

function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const ACTION_TYPES = {
  'channel-profile.save': {
    label: 'Guardar perfil de canal', sensitive: false,
    criteria: [
      p => (blank(p.title) ? 'El perfil necesita un nombre.' : null),
      p => (!blank(p.channelId) && !CHANNEL.test(String(p.channelId).trim()) ? 'El ID de canal debe empezar por UC y tener 24 caracteres (o déjalo vacío).' : null),
      p => (!CHANNEL_STAGES.includes(p.stage) ? 'Elige la etapa del canal.' : null),
      p => (!blank(p.cadence) && !(Number(p.cadence) >= 0 && Number(p.cadence) <= 60) ? 'La cadencia prevista debe estar entre 0 y 60 videos al mes.' : null),
      p => (!blank(p.hoursPerWeek) && !(Number(p.hoursPerWeek) >= 0 && Number(p.hoursPerWeek) <= 100) ? 'Las horas semanales deben estar entre 0 y 100.' : null)
    ],
    apply: (p, ctx) => ({ save: [{ id: p.id || ctx.newId(), type: 'channel-profile', title: clip(p.title, 160), channelId: clip(p.channelId, 24), stage: p.stage,
      niche: clip(p.niche, 300), audience: clip(p.audience, 500), language: clip(p.language, 40), cadence: num(p.cadence), hoursPerWeek: num(p.hoursPerWeek),
      formats: clip(p.formats, 20), notes: clip(p.notes, 2000), createdAt: ctx.get?.(p.id)?.createdAt || ctx.now }] }),
    summary: p => `Perfil «${clip(p.title, 80)}» (${p.stage})`
  },
  'growth-goal.save': {
    label: 'Definir objetivo de crecimiento', sensitive: false,
    criteria: [
      p => (blank(p.title) ? 'El objetivo necesita un enunciado.' : null),
      (p, ctx) => (blank(p.metric) || !ctx.metrics?.[p.metric] ? 'Elige una métrica medible.' : null),
      p => (!(Number(p.target) > 0) ? 'La meta debe ser un número mayor que 0.' : null),
      p => (!DATE.test(p.deadline || '') ? 'Indica una fecha límite (AAAA-MM-DD).' : null),
      (p, ctx) => (DATE.test(p.deadline || '') && p.deadline <= ctx.today ? 'La fecha límite debe ser posterior a hoy.' : null),
      p => (blank(p.profileId) ? 'Crea primero el perfil del canal.' : null)
    ],
    apply: (p, ctx) => ({ save: [{ id: p.id || ctx.newId(), type: 'growth-goal', title: clip(p.title, 200), profileId: p.profileId, metric: p.metric, target: Number(p.target),
      baseline: num(p.baseline), startDate: p.startDate || ctx.today, deadline: p.deadline, status: 'activa', resultNote: '', createdAt: ctx.now }] }),
    summary: p => `Objetivo «${clip(p.title, 80)}» (${p.metric} ≥ ${p.target} antes de ${p.deadline})`
  },
  'growth-goal.close': {
    label: 'Cerrar objetivo', sensitive: false,
    criteria: [(p, ctx) => (!ctx.get?.(p.id) ? 'El objetivo no existe.' : null), p => (!GOAL_STATUSES.slice(1).includes(p.status) ? 'Indica si se cumplió, no se cumplió o se abandonó.' : null)],
    apply: (p, ctx) => ({ save: [{ ...ctx.get(p.id), status: p.status, resultNote: clip(p.resultNote, 2000), closedAt: ctx.now }] }),
    summary: p => `Objetivo cerrado: ${p.status}`
  },
  'recommendation.accept': {
    label: 'Aceptar recomendación y crear tarea', sensitive: false,
    criteria: [p => (blank(p.key) || blank(p.title) ? 'La recomendación no es válida.' : null), p => (!(Number(p.reviewInDays) >= 1 && Number(p.reviewInDays) <= 365) ? 'El plazo de revisión no es válido.' : null)],
    apply: (p, ctx) => {
      const recId = ctx.newId(), taskId = ctx.newId(), review = addDays(ctx.today, Number(p.reviewInDays));
      return { save: [
        { id: recId, type: 'recommendation', key: clip(p.key, 200), title: clip(p.title, 200), goalId: p.goalId || '', status: 'aceptada', evidence: (p.evidence || []).slice(0, 20).map(e => ({ text: clip(e.text, 500), provenance: clip(e.provenance, 20), ref: clip(e.ref, 300) })),
          inference: clip(p.inference, 1000), uncertainty: clip(p.uncertainty, 1000), action: clip(p.action, 500), metric: clip(p.metric, 500), reviewDate: review, taskId, createdAt: ctx.now },
        { id: taskId, type: 'work-item', kind: 'task', title: clip(p.action || p.title, 160), body: `Recomendación: ${clip(p.title, 200)}\nMétrica: ${clip(p.metric, 500)}\nRevisar: ${review}`, status: 'Idea', dueDate: review, projectId: '', projectName: '', recommendationId: recId, createdAt: ctx.now }
      ] };
    },
    summary: p => `Recomendación aceptada: ${clip(p.title, 120)}`
  },
  'recommendation.to-decision': {
    label: 'Convertir recomendación en decisión', sensitive: false,
    criteria: [p => (blank(p.key) || blank(p.title) ? 'La recomendación no es válida.' : null)],
    apply: (p, ctx) => {
      const recId = ctx.newId(), decisionId = ctx.newId();
      return { save: [
        { id: recId, type: 'recommendation', key: clip(p.key, 200), title: clip(p.title, 200), goalId: p.goalId || '', status: 'en decisión', evidence: (p.evidence || []).slice(0, 20).map(e => ({ text: clip(e.text, 500), provenance: clip(e.provenance, 20), ref: clip(e.ref, 300) })),
          inference: clip(p.inference, 1000), uncertainty: clip(p.uncertainty, 1000), action: clip(p.action, 500), metric: clip(p.metric, 500), reviewDate: '', decisionId, createdAt: ctx.now },
        { id: decisionId, type: 'decision', status: 'propuesta', title: clip(p.title, 200), question: clip(p.question || `¿Debemos ${String(p.action || p.title).replace(/^[A-ZÁÉÍÓÚ]/, c => c.toLowerCase())}?`, 300),
          finding: (p.evidence || []).map(e => `• ${e.text}`).join('\n').slice(0, 2000), hypothesis: clip(p.inference, 2000), expected: clip(p.metric, 1000), uncertainties: clip(p.uncertainty, 2000),
          options: [{ id: 'a', text: clip(p.action, 300) }, { id: 'b', text: 'No hacerlo por ahora' }], chosen: '', reason: '', owner: '', goalId: p.goalId || '', recommendationId: recId, researchId: p.researchId || '',
          evidenceRefs: [], followUps: [], workItemId: '', publishedVideoId: '', reviewDate: '', outcome: null, createdAt: ctx.now }
      ] };
    },
    summary: p => `Recomendación convertida en decisión: ${clip(p.title, 120)}`
  },
  'recommendation.dismiss': {
    label: 'Descartar recomendación', sensitive: false,
    criteria: [p => (blank(p.key) ? 'La recomendación no es válida.' : null)],
    apply: (p, ctx) => ({ save: [{ id: ctx.newId(), type: 'recommendation', key: clip(p.key, 200), title: clip(p.title, 200), goalId: p.goalId || '', status: 'descartada', reason: clip(p.reason, 500),
      evidence: [], inference: '', uncertainty: '', action: clip(p.action, 500), metric: '', reviewDate: addDays(ctx.today, 30), createdAt: ctx.now }] }),
    summary: p => `Recomendación descartada: ${clip(p.title, 120)}`
  },
  'decision.to-project': {
    label: 'Convertir decisión en proyecto con tareas', sensitive: false,
    criteria: [(p, ctx) => (ctx.get?.(p.decisionId)?.type !== 'decision' ? 'La decisión no existe.' : null), (p, ctx) => (ctx.get?.(p.decisionId)?.projectRef ? 'La decisión ya tiene un proyecto.' : null),
      (p, ctx) => (ctx.get?.(p.decisionId)?.status === 'propuesta' ? 'Confirma la decisión antes de convertirla en proyecto.' : null)],
    apply: (p, ctx) => {
      const d = ctx.get(p.decisionId), projectId = ctx.newId();
      const steps = [['script', 'Guion', 'Escribir y revisar el guion'], ['task', 'Grabación', 'Grabar'], ['task', 'Edición', 'Editar y preparar miniatura'], ['task', 'Publicación', 'Publicar y registrar el ID del video']];
      const tasks = steps.map(([kind, status, label]) => ({ id: ctx.newId(), type: 'work-item', kind, title: `${label}: ${clip(d.title, 120)}`, body: `Decisión: ${clip(d.title, 200)}\nPregunta: ${clip(d.question, 300)}\nResultado esperado: ${clip(d.expected, 500)}`,
        status, dueDate: '', projectId, projectName: clip(d.title, 160), createdAt: ctx.now }));
      return { save: [{ id: projectId, type: 'project', title: clip(d.title, 160), body: `Proyecto creado desde la decisión «${clip(d.title, 200)}».`, createdAt: ctx.now }, ...tasks,
        { ...d, projectRef: projectId, workItemId: tasks[0].id, status: d.status === 'decidida' ? 'en preparación' : d.status }] };
    },
    summary: (p, ctx) => `Proyecto con 4 tareas creado desde «${clip(ctx.get?.(p.decisionId)?.title, 120)}»`
  },
  'task.create': {
    label: 'Crear tarea', sensitive: false,
    criteria: [p => (blank(p.title) ? 'La tarea necesita un título.' : null), p => (!blank(p.dueDate) && !DATE.test(p.dueDate) ? 'La fecha debe usar AAAA-MM-DD.' : null)],
    apply: (p, ctx) => ({ save: [{ id: ctx.newId(), type: 'work-item', kind: 'task', title: clip(p.title, 160), body: clip(p.body, 10000), status: 'Idea', dueDate: p.dueDate || '', projectId: '', projectName: '', createdAt: ctx.now }] }),
    summary: p => `Tarea creada: ${clip(p.title, 120)}`
  },
  'observation.create': {
    label: 'Registrar observación', sensitive: false,
    criteria: [p => (blank(p.title) || blank(p.body) ? 'La observación necesita título y texto.' : null)],
    apply: (p, ctx) => ({ save: [{ id: ctx.newId(), type: 'editorial-note', title: clip(p.title, 160), body: clip(p.body, 10000), createdAt: ctx.now }] }),
    summary: p => `Observación registrada: ${clip(p.title, 120)}`
  },
  'object.delete': {
    label: 'Borrar objeto', sensitive: true,
    criteria: [(p, ctx) => (!ctx.get?.(p.id) ? 'El objeto no existe.' : null), (p, ctx) => (ctx.get?.(p.id)?.type === 'action-log' ? 'El registro de auditoría no se borra desde aquí.' : null)],
    apply: p => ({ remove: [p.id] }),
    summary: (p, ctx) => `Borrado: ${ctx.get?.(p.id)?.title || p.id}`
  }
};

/** Validates without writing. Returns every failure, not only the first (like submission criteria). */
export function checkAction(name, params = {}, ctx = {}) {
  const def = ACTION_TYPES[name];
  if (!def) return { ok: false, failures: [`Acción desconocida: ${name}`] };
  const failures = [];
  if (ctx.actor !== ACTORS.user && ctx.actor !== ACTORS.ai) failures.push('Actor no reconocido.');
  if (ctx.actor === ACTORS.ai && !(ctx.approval?.by === ACTORS.user && ctx.approval?.at)) failures.push('Las acciones propuestas por el asistente de IA requieren aprobación explícita de una persona.');
  if (def.sensitive && ctx.confirmed !== true) failures.push('Acción sensible: requiere confirmación explícita.');
  for (const criterion of def.criteria) {
    try { const f = criterion(params, ctx); if (f) failures.push(f); } catch { failures.push('Los parámetros de la acción no son válidos.'); }
  }
  return { ok: failures.length === 0, failures };
}

/** Runs a validated action: writes, then appends an audit entry. ctx.store = { save(record), remove(id) }. */
export async function runAction(name, params, ctx) {
  const check = checkAction(name, params, ctx);
  if (!check.ok) { const e = new Error(check.failures.join(' ')); e.failures = check.failures; throw e; }
  const def = ACTION_TYPES[name];
  const { save = [], remove = [] } = def.apply(params, ctx);
  const summary = def.summary(params, ctx);
  for (const record of save) await ctx.store.save(record);
  for (const id of remove) await ctx.store.remove(id);
  const log = { id: ctx.newId(), type: 'action-log', title: def.label, action: name, actor: ctx.actor, approvedBy: ctx.approval?.by || '', proposalId: ctx.approval?.proposalId || '',
    summary: summary.slice(0, 300), targetId: save[0]?.id || remove[0] || '', at: ctx.now };
  await ctx.store.save(log);
  return { saved: save, removed: remove, log };
}
