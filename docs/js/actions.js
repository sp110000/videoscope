// Action types: the sanctioned way for modules (and the AI analyst) to change objects.
// Each action declares submission criteria (validated before anything is written), what it writes,
// whether it is sensitive, and leaves an audit entry ("action-log") with actor and approval.
// Principle: an AI assistant can only PROPOSE; a person approves; the same validated action then runs.

import { isPlaceKey } from './ontology.js';
import { addDays as addDaysIso, confirmable, decisionFromResearch, VERDICTS } from './decisions-core.js';
import { researchSummary } from './research.js';
import { MANUAL_CHECKS } from './script-review.js';
import { analyticsImportProblem } from './backup.js';
import { expiredApiRecords } from './youtube-analytics.js';

// «sistema» is only for what a policy does on its own (the 30-day expiry of API reports): such actions list it in
// `actors`, and no other action accepts it. Every other action is run by a person or proposed by the AI.
export const ACTORS = { user: 'usuario', ai: 'asistente-ia', system: 'sistema' };
/** Objects that can be associated with places, and the justification every association needs. */
export const PLACEABLE_TYPES = ['research', 'decision', 'editorial-note', 'hypothesis', 'project'];
const MAX_PLACES = 30;
const pinCountry = key => /^geo:country:([A-Z]{2})$/.exec(String(key || ''))?.[1] || '';
const placeEntry = (p, ctx, prefix = '') => ({ key: p.key, relation: 'tema', note: clip(`${prefix}${p.note}`, 500), at: ctx.now, by: ctx.actor });
const placeFailures = places => {
  if (!Array.isArray(places)) return 'Los lugares no son válidos.';
  if (places.length > MAX_PLACES) return `Como máximo ${MAX_PLACES} lugares por objeto.`;
  if (places.some(p => !isPlaceKey(p?.key))) return 'Algún lugar no es válido.';
  if (places.some(p => String(p?.note || '').trim().length < 3)) return 'Cada lugar necesita una justificación (por qué este objeto se refiere a ese lugar).';
  return null;
};
export const CHANNEL_STAGES = ['sin-publicaciones', 'primeros-videos', 'en-crecimiento', 'consolidado'];
export const GOAL_STATUSES = ['activa', 'cumplida', 'no cumplida', 'abandonada'];
const CHANNEL = /^UC[A-Za-z0-9_-]{22}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const blank = v => v === undefined || v === null || String(v).trim() === '';
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const num = v => (blank(v) ? null : Number(v));

// Studio, library, newsroom and reference channels: the same limits the backup validator applies.
export const WORK_KINDS = ['idea', 'script', 'task', 'calendar'];
export const WORK_STATUSES = ['Idea', 'Investigación', 'Guion', 'Grabación', 'Edición', 'Revisión', 'Publicación'];
export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;
export const MAX_OPML_SOURCES = 500;
export const MAX_RESTORE_RECORDS = 2000;
const LINKED_TO_PROJECT = ['work-item', 'source', 'document', 'editorial-item'];

/** HTTPS without user or password; a feed also without query or fragment (as backups and OPML require). '' when invalid. */
export function httpsUrl(value, { feed = false } = {}) {
  try {
    const url = new URL(String(value ?? '').trim());
    return url.protocol === 'https:' && !url.username && !url.password && !(feed && (url.search || url.hash)) ? url.href : '';
  } catch { return ''; }
}
const listOf = (ctx, type) => ctx.list?.(type) || [];
const newsSources = ctx => listOf(ctx, 'source').filter(s => s.subtype === 'news');
const projectCriterion = (p, ctx) => (!blank(p.projectId) && ctx.get?.(p.projectId)?.type !== 'project' ? 'El proyecto indicado no existe.' : null);
const projectFields = (p, ctx) => {
  const project = blank(p.projectId) ? null : ctx.get?.(p.projectId);
  return project?.type === 'project' ? { projectId: project.id, projectName: clip(project.title, 160) } : { projectId: '', projectName: '' };
};
const feedCriterion = p => (!httpsUrl(p.url, { feed: true }) ? 'Usa una URL de feed HTTPS sin usuario, contraseña, parámetros ni fragmento.' : null);
const sourceLabel = r => clip(r?.title || r?.channelId || r?.id, 80);

// Research files: the limits of backup.js (STRUCTURED.research).
export const RESEARCH_STATUSES = ['abierta', 'propuesta', 'descartada'];
export const RESEARCH_STANCES = ['favor', 'contra', 'neutral'];
export const PROPOSAL_FORMATS = ['Video largo', 'Short', 'Directo', 'Serie'];
const VIDEO = /^[A-Za-z0-9_-]{11}$/;
const RESEARCH_LIMITS = { terms: 200, examples: 500, channels: 200, evidence: 500 };
const researchOf = (p, ctx) => (ctx.get?.(p.id)?.type === 'research' ? ctx.get(p.id) : null);
const researchCriterion = (p, ctx) => (!researchOf(p, ctx) ? 'Elige o crea una investigación activa.' : null);
const researchLabel = (p, ctx) => clip(ctx.get?.(p.id)?.title, 80);
/** New items of research.add, without the ones already in the file or repeated in the request. */
function researchAdditions(p, r) {
  const terms = [], examples = [], channels = [];
  const seen = { terms: new Set((r?.terms || []).map(t => t.text)), examples: new Set((r?.examples || []).map(e => e.videoId)), channels: new Set((r?.channels || []).map(c => c.channelId)) };
  for (const t of p.terms || []) { const text = clip(t?.text, 80); if (text && !seen.terms.has(text)) { seen.terms.add(text); terms.push({ text, origin: t.origin === 'muestra' ? 'muestra' : 'propio' }); } }
  for (const id of p.videoIds || []) if (!seen.examples.has(id)) { seen.examples.add(id); examples.push({ videoId: id, stance: 'neutral', note: '' }); }
  for (const id of p.channelIds || []) if (!seen.channels.has(id)) { seen.channels.add(id); channels.push({ channelId: id, note: '' }); }
  return { terms, examples, channels };
}
const RESEARCH_PARTS = { term: ['terms', 'text', 'término quitado'], example: ['examples', 'videoId', 'ejemplo quitado'], channel: ['channels', 'channelId', 'canal quitado'], evidence: ['evidence', 'id', 'evidencia quitada'] };

// Decisions: the limits of backup.js (STRUCTURED.decision). Free-text fields edited in place.
const DECISION_TEXT = { question: 300, reason: 2000, uncertainties: 2000, owner: 120, hypothesis: 2000, expected: 1000 };
const decisionOf = (p, ctx) => (ctx.get?.(p.id)?.type === 'decision' ? ctx.get(p.id) : null);
const decisionCriterion = (p, ctx) => (!decisionOf(p, ctx) ? 'La decisión no existe.' : null);
const decisionLabel = (p, ctx) => clip(ctx.get?.(p.id)?.title || 'Decisión', 80);
const shortId = ctx => String(ctx.newId()).replace(/-/g, '').slice(0, 8);

// Content lab ("title-lab"): the limits of backup.js (STRUCTURED['title-lab']).
export const VARIANT_ORIGINS = ['propia', 'plantilla', 'ia'];
export const MAX_THUMBNAIL_CHARS = 1_600_000;
// YouTube Studio «Test & compare»: up to 3 titles and/or thumbnails, winner by watch time share (support.google.com/youtube/answer/16391400, 2026-12-05).
export const STUDIO_TEST_MAX = 3;
export const STUDIO_OUTCOMES = ['ganadora', 'preferida', 'diferencia mínima', 'sin conclusión'];
const THUMBNAIL = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const labOf = (p, ctx) => (ctx.get?.(p.id)?.type === 'title-lab' ? ctx.get(p.id) : null);
const labCriterion = (p, ctx) => (!labOf(p, ctx) ? 'Crea o elige una ficha de publicación.' : null);
const labLabel = (p, ctx) => clip(ctx.get?.(p.id)?.title, 80);
const LAB_PARTS = { variant: ['variants', 'variante quitada'], hypothesis: ['hypotheses', 'hipótesis quitada'], thumbnail: ['thumbnails', 'miniatura quitada'] };
const LAB_ITEM_FIELDS = { variant: ['variants', { note: 300, result: 300 }], hypothesis: ['hypotheses', { outcome: 300 }], thumbnail: ['thumbnails', { result: 300 }] };
const emptyLab = (ctx, fields) => ({ id: ctx.newId(), type: 'title-lab', title: '', promise: '', keyTerm: '', promiseConfirmed: null, variants: [], hypotheses: [], thumbnails: [], script: '',
  checklist: {}, decisionId: '', researchId: '', createdAt: ctx.now, ...fields });

// Analytics imports (Studio CSV and API snapshots): validated with the backup rules (analyticsImportProblem).
const MAX_IMPORTS_PER_SAVE = 50;
const apiReports = ctx => listOf(ctx, 'analytics-import').filter(r => r.source === 'youtube-analytics-api');
const reportSource = r => (r.source === 'youtube-analytics-api' ? 'API de YouTube Analytics' : 'CSV de Studio');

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
  'place.link': {
    label: 'Asociar un objeto a un lugar', sensitive: false,
    criteria: [
      (p, ctx) => (!ctx.get?.(p.recordId) ? 'El objeto no existe.' : null),
      (p, ctx) => (ctx.get?.(p.recordId) && !PLACEABLE_TYPES.includes(ctx.get(p.recordId).type) ? 'Este tipo de objeto no admite lugares.' : null),
      p => (!isPlaceKey(p.key) ? 'Elige un lugar válido.' : null),
      p => (String(p.note || '').trim().length < 3 ? 'Explica por qué el objeto se refiere a ese lugar: sin justificación no se registra la ubicación.' : null),
      (p, ctx) => ((ctx.get?.(p.recordId)?.places || []).some(x => x.key === p.key) ? 'El objeto ya está asociado a ese lugar.' : null),
      (p, ctx) => ((ctx.get?.(p.recordId)?.places || []).length >= MAX_PLACES ? `Como máximo ${MAX_PLACES} lugares por objeto.` : null)
    ],
    apply: (p, ctx) => { const r = ctx.get(p.recordId); return { save: [{ ...r, places: [...(r.places || []), placeEntry(p, ctx)] }] }; },
    summary: (p, ctx) => `«${clip(ctx.get?.(p.recordId)?.title || ctx.get?.(p.recordId)?.statement, 80)}» asociado a ${p.key}`
  },
  'place.pin': {
    label: 'Fijar una asociación en una ciudad', sensitive: false,
    criteria: [
      (p, ctx) => (!(ctx.get?.(p.recordId)?.places || []).some(x => x.key === p.key) ? 'Primero asocia el objeto a ese país.' : null),
      p => (!Number.isSafeInteger(p.city?.id) || !String(p.city?.name || '').trim() || !Number.isFinite(p.city?.lon) || !Number.isFinite(p.city?.lat) || Math.abs(p.city.lon) > 180 || Math.abs(p.city.lat) > 90 ? 'Elige una ciudad de la lista.' : null),
      p => (p.city?.iso2 !== pinCountry(p.key) ? 'La ciudad no pertenece a ese país.' : null),
      p => (String(p.note || '').trim().length < 3 ? 'Explica por qué el objeto se refiere a esa ciudad: sin justificación no se fija el lugar.' : null),
      p => (String(p.source || '').trim().length < 3 ? 'Indica la fuente (enlace o referencia) que respalda esa ciudad.' : null)
    ],
    apply: (p, ctx) => {
      const r = ctx.get(p.recordId);
      const pin = { city: p.city.id, name: clip(p.city.name, 80), lon: p.city.lon, lat: p.city.lat, note: clip(p.note, 500), source: clip(p.source, 300), at: ctx.now, by: ctx.actor };
      return { save: [{ ...r, places: r.places.map(x => (x.key === p.key ? { ...x, pin } : x)) }] };
    },
    summary: (p, ctx) => `«${clip(ctx.get?.(p.recordId)?.title || ctx.get?.(p.recordId)?.statement, 80)}» fijado en ${clip(p.city?.name, 80)} (${p.key})`
  },
  'place.unpin': {
    label: 'Quitar la ciudad de una asociación', sensitive: false,
    criteria: [(p, ctx) => (!(ctx.get?.(p.recordId)?.places || []).some(x => x.key === p.key && x.pin) ? 'Esa asociación no está fijada en una ciudad.' : null)],
    apply: (p, ctx) => { const r = ctx.get(p.recordId); return { save: [{ ...r, places: r.places.map(x => { if (x.key !== p.key) return x; const { pin, ...rest } = x; return rest; }) }] }; },
    summary: (p, ctx) => `Ciudad retirada de la asociación de «${clip(ctx.get?.(p.recordId)?.title, 80)}» con ${p.key}`
  },
  'place.unlink': {
    label: 'Quitar la asociación con un lugar', sensitive: false,
    criteria: [(p, ctx) => (!(ctx.get?.(p.recordId)?.places || []).some(x => x.key === p.key) ? 'El objeto no está asociado a ese lugar.' : null)],
    apply: (p, ctx) => { const r = ctx.get(p.recordId); return { save: [{ ...r, places: r.places.filter(x => x.key !== p.key) }] }; },
    summary: (p, ctx) => `Asociación con ${p.key} retirada de «${clip(ctx.get?.(p.recordId)?.title, 80)}»`
  },
  'hypothesis.create': {
    label: 'Crear hipótesis editorial', sensitive: false,
    criteria: [
      p => (String(p.statement || '').trim().length < 10 ? 'Formula la hipótesis en una frase (al menos 10 caracteres).' : null),
      p => (blank(p.falsifier) ? 'Indica qué resultado o dato la refutaría: una hipótesis sin criterio de refutación no se puede revisar.' : null),
      (p, ctx) => (!blank(p.researchId) && ctx.get?.(p.researchId)?.type !== 'research' ? 'La investigación indicada no existe.' : null),
      p => placeFailures(p.places || [])
    ],
    apply: (p, ctx) => ({ save: [{ id: ctx.newId(), type: 'hypothesis', title: clip(p.statement, 160), statement: clip(p.statement, 1000), rationale: clip(p.rationale, 3000), falsifier: clip(p.falsifier, 1000),
      status: 'abierta', researchId: p.researchId || '', decisionId: '', places: (p.places || []).map(x => placeEntry(x, ctx)), createdAt: ctx.now }] }),
    summary: p => `Hipótesis: ${clip(p.statement, 120)}`
  },
  'hypothesis.to-decision': {
    label: 'Registrar decisión sobre una hipótesis', sensitive: false,
    criteria: [
      (p, ctx) => (ctx.get?.(p.hypothesisId)?.type !== 'hypothesis' ? 'La hipótesis no existe.' : null),
      (p, ctx) => (ctx.get?.(p.hypothesisId)?.decisionId ? 'La hipótesis ya tiene una decisión.' : null),
      p => (blank(p.question) ? 'La decisión necesita una pregunta.' : null),
      p => ((p.options || []).filter(o => !blank(o?.text)).length < 2 ? 'Indica al menos dos opciones.' : null),
      p => (!blank(p.chosen) && !(p.options || []).some(o => o?.id === p.chosen && !blank(o.text)) ? 'La opción elegida no está entre las opciones.' : null),
      p => (!blank(p.chosen) && blank(p.reason) ? 'Explica la razón de la opción elegida.' : null)
    ],
    apply: (p, ctx) => {
      const h = ctx.get(p.hypothesisId), decisionId = ctx.newId(), decided = !blank(p.chosen) && !blank(p.reason);
      const options = (p.options || []).filter(o => !blank(o?.text)).slice(0, 10).map((o, i) => ({ id: clip(o.id || String.fromCharCode(97 + i), 64), text: clip(o.text, 300) }));
      const places = (h.places || []).map(x => ({ ...x, note: clip(`Heredado de la hipótesis: ${x.note}`, 500), at: ctx.now, by: ctx.actor }));
      return { save: [
        { id: decisionId, type: 'decision', status: decided ? 'decidida' : 'propuesta', title: clip(p.title || h.statement, 200), question: clip(p.question, 300), options, chosen: decided ? p.chosen : '', reason: clip(p.reason, 2000),
          owner: clip(p.owner, 120), uncertainties: clip(p.uncertainties, 2000), finding: clip(h.rationale, 2000), hypothesis: clip(h.statement, 2000), expected: clip(p.expected, 1000),
          hypothesisId: h.id, researchId: h.researchId || '', goalId: '', recommendationId: '', evidenceRefs: [], followUps: [{ id: ctx.newId(), text: `Comprobar el criterio de refutación: ${clip(h.falsifier, 250)}`, done: false }],
          workItemId: '', publishedVideoId: '', reviewDate: '', outcome: null, places, ...(decided ? { decidedAt: ctx.now } : {}), createdAt: ctx.now },
        { ...h, status: 'en decisión', decisionId }
      ] };
    },
    summary: (p, ctx) => `Decisión registrada sobre la hipótesis «${clip(ctx.get?.(p.hypothesisId)?.statement, 100)}»`
  },
  'project.create': {
    label: 'Crear proyecto', sensitive: false,
    criteria: [p => (blank(p.title) ? 'El proyecto necesita un nombre.' : null)],
    apply: (p, ctx) => ({ save: [{ id: ctx.newId(), type: 'project', title: clip(p.title, 160), body: clip(p.body, 2000), createdAt: ctx.now }] }),
    summary: p => `Proyecto creado: «${clip(p.title, 120)}»`
  },
  'project.delete': {
    label: 'Borrar proyecto', sensitive: true,
    criteria: [(p, ctx) => (ctx.get?.(p.id)?.type !== 'project' ? 'El proyecto no existe.' : null)],
    // Linked items are kept and only lose the link: deleting a project never deletes its contents.
    apply: (p, ctx) => ({
      save: LINKED_TO_PROJECT.flatMap(type => listOf(ctx, type)).filter(r => r.projectId === p.id).map(r => ({ ...r, projectId: '', projectName: '' })),
      remove: [p.id]
    }),
    summary: (p, ctx) => {
      const linked = LINKED_TO_PROJECT.flatMap(type => listOf(ctx, type)).filter(r => r.projectId === p.id).length;
      return `Proyecto borrado: «${clip(ctx.get?.(p.id)?.title, 120)}» (${linked} elemento(s) quedan sin proyecto)`;
    }
  },
  'work-item.create': {
    label: 'Crear elemento de producción', sensitive: false,
    criteria: [
      p => (blank(p.title) || blank(p.body) ? 'El elemento necesita título y contenido.' : null),
      p => (!WORK_KINDS.includes(p.kind) ? 'Elige el tipo de elemento.' : null),
      p => (!WORK_STATUSES.includes(p.status) ? 'Elige un estado de producción.' : null),
      p => (!blank(p.dueDate) && !DATE.test(p.dueDate) ? 'La fecha debe usar AAAA-MM-DD.' : null),
      projectCriterion
    ],
    apply: (p, ctx) => ({ save: [{ id: ctx.newId(), type: 'work-item', kind: p.kind, title: clip(p.title, 160), body: clip(p.body, 10000), status: p.status,
      dueDate: p.dueDate || '', ...projectFields(p, ctx), createdAt: ctx.now }] }),
    summary: p => `Elemento de producción: «${clip(p.title, 100)}» (${p.kind}, ${p.status})`
  },
  'library-source.create': {
    label: 'Añadir referencia bibliográfica', sensitive: false,
    criteria: [
      p => (blank(p.title) ? 'La referencia necesita un título.' : null),
      p => (!blank(p.url) && !httpsUrl(p.url) ? 'Si añades una URL, usa HTTPS sin usuario ni contraseña.' : null),
      projectCriterion
    ],
    apply: (p, ctx) => ({ save: [{ id: ctx.newId(), type: 'source', title: clip(p.title, 180), url: blank(p.url) ? '' : httpsUrl(p.url), body: clip(p.body, 3000),
      ...projectFields(p, ctx), createdAt: ctx.now }] }),
    summary: p => `Referencia añadida: «${clip(p.title, 120)}»`
  },
  'document.store': {
    label: 'Guardar documento local', sensitive: false,
    criteria: [
      p => (blank(p.title) ? 'El documento necesita un nombre descriptivo.' : null),
      p => (typeof Blob === 'undefined' || !(p.file instanceof Blob) ? 'Elige un archivo.' : null),
      p => (p.file?.size > MAX_DOCUMENT_BYTES ? 'El archivo supera el límite de 15 MB.' : null),
      projectCriterion
    ],
    apply: (p, ctx) => ({ save: [{ id: ctx.newId(), type: 'document', title: clip(p.title, 180), fileName: clip(p.file.name || p.title, 255),
      mimeType: clip(p.file.type, 120) || 'application/octet-stream', blob: p.file, ...projectFields(p, ctx), createdAt: ctx.now }] }),
    summary: p => `Documento guardado en este dispositivo: «${clip(p.title, 100)}» (${Math.ceil((p.file?.size || 0) / 1024)} KB)`
  },
  'news-source.create': {
    label: 'Añadir fuente de noticias', sensitive: false,
    criteria: [
      p => (blank(p.title) ? 'La fuente necesita un nombre.' : null),
      feedCriterion,
      (p, ctx) => (newsSources(ctx).some(s => s.url === httpsUrl(p.url, { feed: true })) ? 'Esa fuente ya está en tu directorio.' : null),
      projectCriterion
    ],
    apply: (p, ctx) => ({ save: [{ id: ctx.newId(), type: 'source', subtype: 'news', title: clip(p.title, 120), url: httpsUrl(p.url, { feed: true }),
      category: clip(p.category, 80), country: clip(p.country, 80), language: clip(p.language, 40), ...projectFields(p, ctx), active: p.active !== false, createdAt: ctx.now }] }),
    summary: p => `Fuente de noticias añadida: «${clip(p.title, 100)}»`
  },
  'news-source.import': {
    label: 'Importar fuentes desde OPML', sensitive: false,
    criteria: [
      p => (!Array.isArray(p.sources) || !p.sources.length ? 'El archivo no contiene fuentes nuevas.' : null),
      p => (Array.isArray(p.sources) && p.sources.length > MAX_OPML_SOURCES ? `Como máximo ${MAX_OPML_SOURCES} fuentes por importación.` : null),
      p => (Array.isArray(p.sources) && p.sources.some(s => blank(s?.title) || !httpsUrl(s?.url, { feed: true })) ? 'Alguna fuente no tiene nombre o una URL HTTPS válida.' : null),
      (p, ctx) => {
        if (!Array.isArray(p.sources) || !p.sources.length) return null;
        const known = new Set(newsSources(ctx).map(s => s.url));
        return p.sources.every(s => known.has(httpsUrl(s?.url, { feed: true }))) ? 'Todas las fuentes del archivo ya están en tu directorio.' : null;
      }
    ],
    // Imported sources stay paused: reading them needs a CSP/CORS review, and the person activates them one by one.
    apply: (p, ctx) => {
      const known = new Set(newsSources(ctx).map(s => s.url));
      const save = [];
      for (const s of p.sources) {
        const url = httpsUrl(s.url, { feed: true });
        if (known.has(url)) continue;
        known.add(url);
        save.push({ id: ctx.newId(), type: 'source', subtype: 'news', title: clip(s.title, 120), url, category: clip(s.category, 80), country: clip(s.country, 80),
          language: clip(s.language, 40), projectId: '', projectName: '', active: false, createdAt: ctx.now });
      }
      return { save };
    },
    summary: (p, ctx) => {
      const known = new Set(newsSources(ctx).map(s => s.url));
      const fresh = new Set((p.sources || []).map(s => httpsUrl(s?.url, { feed: true })).filter(url => url && !known.has(url)));
      return `${fresh.size} fuente(s) importadas desde OPML, pausadas`;
    }
  },
  'news-source.set-active': {
    label: 'Activar o pausar fuente', sensitive: false,
    criteria: [
      (p, ctx) => (ctx.get?.(p.id)?.type !== 'source' || ctx.get(p.id).subtype !== 'news' ? 'La fuente no existe.' : null),
      p => (typeof p.active !== 'boolean' ? 'Indica si la fuente queda activa o pausada.' : null)
    ],
    apply: (p, ctx) => ({ save: [{ ...ctx.get(p.id), active: p.active }] }),
    summary: (p, ctx) => `Fuente «${sourceLabel(ctx.get?.(p.id))}» ${p.active ? 'activada' : 'pausada'}`
  },
  'editorial-item.create': {
    label: 'Crear ficha editorial', sensitive: false,
    criteria: [
      p => (blank(p.title) ? 'La ficha necesita el titular.' : null),
      p => (!httpsUrl(p.canonicalUrl) ? 'La noticia necesita un enlace HTTPS sin usuario ni contraseña.' : null),
      (p, ctx) => (listOf(ctx, 'editorial-item').some(r => r.canonicalUrl === httpsUrl(p.canonicalUrl)) ? 'Ya hay una ficha para esa noticia.' : null)
    ],
    // Only the reference and the person's own fields: the article text is not copied.
    apply: (p, ctx) => ({ save: [{ id: ctx.newId(), type: 'editorial-item', title: clip(p.title, 500), canonicalUrl: httpsUrl(p.canonicalUrl), sourceName: clip(p.sourceName, 200),
      category: clip(p.category, 80), country: clip(p.country, 80), language: clip(p.language, 40), published: clip(p.published, 100),
      // A news item read in this session can carry the project of a source whose project was deleted since: then it goes without one.
      ...projectFields(p, ctx), notes: '', selectedForEmission: false, readState: 'unread', createdAt: ctx.now }] }),
    summary: p => `Ficha editorial: «${clip(p.title, 120)}»`
  },
  'editorial-item.update': {
    label: 'Actualizar ficha editorial', sensitive: false,
    criteria: [
      (p, ctx) => (ctx.get?.(p.id)?.type !== 'editorial-item' ? 'La ficha no existe.' : null),
      p => (['readState', 'selectedForEmission', 'notes', 'projectId'].every(k => p[k] === undefined) ? 'No hay ningún cambio que guardar.' : null),
      p => (p.readState !== undefined && !['read', 'unread'].includes(p.readState) ? 'El estado de lectura no es válido.' : null),
      p => (p.selectedForEmission !== undefined && typeof p.selectedForEmission !== 'boolean' ? 'La selección para emisión no es válida.' : null),
      p => (p.notes !== undefined && typeof p.notes !== 'string' ? 'Las notas no son válidas.' : null),
      p => (typeof p.notes === 'string' && p.notes.trim().length > 3000 ? 'Las notas admiten hasta 3000 caracteres.' : null),
      (p, ctx) => (p.projectId !== undefined ? projectCriterion(p, ctx) : null)
    ],
    // Reads the stored card, not the one on screen: two quick edits of the same card never undo each other.
    apply: (p, ctx) => {
      const changes = {};
      if (p.readState !== undefined) changes.readState = p.readState;
      if (p.selectedForEmission !== undefined) changes.selectedForEmission = p.selectedForEmission;
      if (p.notes !== undefined) changes.notes = clip(p.notes, 3000);
      if (p.projectId !== undefined) Object.assign(changes, projectFields(p, ctx));
      return { save: [{ ...ctx.get(p.id), ...changes }] };
    },
    summary: (p, ctx) => {
      const parts = [];
      if (p.readState !== undefined) parts.push(p.readState === 'read' ? 'leída' : 'sin leer');
      if (p.selectedForEmission !== undefined) parts.push(p.selectedForEmission ? 'incluida en emisión' : 'fuera de emisión');
      if (p.notes !== undefined) parts.push('notas editadas');
      if (p.projectId !== undefined) parts.push(blank(p.projectId) ? 'sin proyecto' : `proyecto «${clip(ctx.get?.(p.projectId)?.title, 60)}»`);
      return `Ficha «${clip(ctx.get?.(p.id)?.title, 80)}»: ${parts.join(', ')}`;
    }
  },
  'reference-channel.save': {
    label: 'Guardar canal de referencia', sensitive: false,
    criteria: [p => (!CHANNEL.test(String(p.channelId || '')) ? 'El ID del canal no es válido.' : null)],
    // Only the ID and the person's own group and notes. The channel name from YouTube is not stored.
    // An empty group or note keeps the one already saved for that channel.
    apply: (p, ctx) => {
      const existing = listOf(ctx, 'reference-channel').find(r => r.channelId === p.channelId);
      return { save: [{ id: existing?.id || ctx.newId(), type: 'reference-channel', channelId: p.channelId, title: clip(existing?.title, 160),
        group: clip(blank(p.group) ? existing?.group : p.group, 80), notes: clip(blank(p.note) ? existing?.notes : p.note, 2000), createdAt: existing?.createdAt || ctx.now }] };
    },
    summary: (p, ctx) => `Canal de referencia ${p.channelId}${listOf(ctx, 'reference-channel').some(r => r.channelId === p.channelId) ? ' actualizado' : ' añadido'}${blank(p.group) ? '' : ` (grupo «${clip(p.group, 40)}»)`}`
  },
  'research.create': {
    label: 'Crear investigación', sensitive: false,
    criteria: [p => (blank(p.title) ? 'Escribe un tema para la investigación.' : null)],
    apply: (p, ctx) => ({ save: [{ id: ctx.newId(), type: 'research', title: clip(p.title, 160), terms: [], examples: [], channels: [], evidence: [], opportunity: '', proposal: {}, status: 'abierta', createdAt: ctx.now }] }),
    summary: p => `Investigación creada: «${clip(p.title, 120)}»`
  },
  'research.add': {
    label: 'Añadir a la investigación', sensitive: false,
    criteria: [
      researchCriterion,
      p => ((p.videoIds || []).some(id => !VIDEO.test(String(id))) ? 'ID de video no válido.' : null),
      p => ((p.channelIds || []).some(id => !CHANNEL.test(String(id))) ? 'ID de canal no válido.' : null),
      p => ((p.terms || []).some(t => blank(t?.text)) ? 'Algún término está vacío.' : null),
      (p, ctx) => {
        const r = researchOf(p, ctx);
        if (!r) return null;
        const add = researchAdditions(p, r);
        if (!add.terms.length && !add.examples.length && !add.channels.length) return 'Ya está en la investigación.';
        const full = Object.entries(add).find(([k, list]) => (r[k] || []).length + list.length > RESEARCH_LIMITS[k]);
        return full ? `La investigación admite como máximo ${RESEARCH_LIMITS[full[0]]} elementos de ese tipo.` : null;
      }
    ],
    apply: (p, ctx) => {
      const r = researchOf(p, ctx), add = researchAdditions(p, r);
      return { save: [{ ...r, terms: [...(r.terms || []), ...add.terms], examples: [...(r.examples || []), ...add.examples], channels: [...(r.channels || []), ...add.channels] }] };
    },
    summary: (p, ctx) => {
      const add = researchAdditions(p, researchOf(p, ctx));
      const parts = [[add.terms, 'término(s)'], [add.examples, 'ejemplo(s)'], [add.channels, 'canal(es)']].filter(([l]) => l.length).map(([l, n]) => `${l.length} ${n}`);
      return `«${researchLabel(p, ctx)}»: ${parts.join(', ')} añadido(s)`;
    }
  },
  'research.remove': {
    label: 'Quitar de la investigación', sensitive: false,
    criteria: [
      researchCriterion,
      p => (!RESEARCH_PARTS[p.part] ? 'No se reconoce qué quitar.' : null),
      (p, ctx) => {
        const r = researchOf(p, ctx), part = RESEARCH_PARTS[p.part];
        return r && part && !(r[part[0]] || []).some(x => x[part[1]] === p.key) ? 'Ese elemento ya no está en la investigación.' : null;
      }
    ],
    apply: (p, ctx) => { const r = researchOf(p, ctx), [field, key] = RESEARCH_PARTS[p.part]; return { save: [{ ...r, [field]: r[field].filter(x => x[key] !== p.key) }] }; },
    // The removed text goes into the log, so an evidence removed by mistake can be written again.
    summary: (p, ctx) => {
      const r = researchOf(p, ctx), [field, key, label] = RESEARCH_PARTS[p.part];
      const item = (r?.[field] || []).find(x => x[key] === p.key);
      return `«${researchLabel(p, ctx)}»: ${label}: ${clip(item?.text || p.key, 160)}`;
    }
  },
  'research.annotate-example': {
    label: 'Anotar un ejemplo', sensitive: false,
    criteria: [
      researchCriterion,
      (p, ctx) => (researchOf(p, ctx) && !(researchOf(p, ctx).examples || []).some(e => e.videoId === p.videoId) ? 'Ese ejemplo ya no está en la investigación.' : null),
      p => (p.stance === undefined && p.note === undefined ? 'No hay ningún cambio que guardar.' : null),
      p => (p.stance !== undefined && !RESEARCH_STANCES.includes(p.stance) ? 'La postura no es válida.' : null)
    ],
    apply: (p, ctx) => {
      const r = researchOf(p, ctx);
      const examples = r.examples.map(e => (e.videoId !== p.videoId ? e : { ...e, ...(p.stance !== undefined ? { stance: p.stance } : {}), ...(p.note !== undefined ? { note: clip(p.note, 300) } : {}) }));
      return { save: [{ ...r, examples }] };
    },
    summary: (p, ctx) => `«${researchLabel(p, ctx)}»: ejemplo ${p.videoId}${p.stance !== undefined ? ` (${p.stance})` : ''}${p.note !== undefined ? ', nota editada' : ''}`
  },
  'research.snapshot-views': {
    label: 'Anotar vistas de los ejemplos', sensitive: false,
    criteria: [
      researchCriterion,
      p => (!p.views || typeof p.views !== 'object' || !Object.keys(p.views).length ? 'No hay vistas que anotar.' : null),
      p => (Object.entries(p.views || {}).some(([id, v]) => !VIDEO.test(id) || !Number.isFinite(v) || v < 0 || v > 1e13) ? 'Las vistas no son válidas.' : null),
      (p, ctx) => (researchOf(p, ctx) && !Object.keys(p.views || {}).some(id => (researchOf(p, ctx).examples || []).some(e => e.videoId === id)) ? 'Esos videos ya no están en la investigación.' : null)
    ],
    // Keeps the latest MAX_SNAPSHOTS (20) per example, each with the time of the query that produced it.
    apply: (p, ctx) => {
      const r = researchOf(p, ctx);
      const examples = r.examples.map(e => (!(e.videoId in p.views) ? e : { ...e, views: [...(e.views || []), { at: ctx.now, views: p.views[e.videoId] }].slice(-20) }));
      return { save: [{ ...r, examples }] };
    },
    summary: (p, ctx) => `«${researchLabel(p, ctx)}»: vistas anotadas de ${Object.keys(p.views).length} ejemplo(s) (videos.list)`
  },
  'research.add-evidence': {
    label: 'Registrar evidencia', sensitive: false,
    criteria: [
      researchCriterion,
      p => (blank(p.text) ? 'Escribe la evidencia: una observación verificable.' : null),
      p => (!RESEARCH_STANCES.includes(p.stance) ? 'Indica si la evidencia es a favor, en contra o de contexto.' : null),
      (p, ctx) => ((researchOf(p, ctx)?.evidence || []).length >= RESEARCH_LIMITS.evidence ? `Como máximo ${RESEARCH_LIMITS.evidence} evidencias por investigación.` : null)
    ],
    apply: (p, ctx) => { const r = researchOf(p, ctx); return { save: [{ ...r, evidence: [...(r.evidence || []), { id: ctx.newId(), text: clip(p.text, 500), stance: p.stance, ref: clip(p.ref, 300) }] }] }; },
    summary: (p, ctx) => `«${researchLabel(p, ctx)}»: evidencia ${p.stance}: ${clip(p.text, 150)}`
  },
  'research.edit': {
    label: 'Editar investigación', sensitive: false,
    criteria: [
      researchCriterion,
      p => (['opportunity', 'proposal', 'status', 'goalId'].every(k => p[k] === undefined) ? 'No hay ningún cambio que guardar.' : null),
      p => (p.status !== undefined && !RESEARCH_STATUSES.includes(p.status) ? 'El estado de la investigación no es válido.' : null),
      p => (p.proposal !== undefined && (typeof p.proposal !== 'object' || p.proposal === null) ? 'La propuesta no es válida.' : null),
      p => (p.proposal?.format !== undefined && !PROPOSAL_FORMATS.includes(p.proposal.format) ? 'Elige un formato de la lista.' : null),
      (p, ctx) => (!blank(p.goalId) && ctx.get?.(p.goalId)?.type !== 'growth-goal' ? 'El objetivo indicado no existe.' : null)
    ],
    apply: (p, ctx) => {
      const r = researchOf(p, ctx), changes = {};
      if (p.opportunity !== undefined) changes.opportunity = clip(p.opportunity, 3000);
      if (p.proposal !== undefined) changes.proposal = { title: clip(p.proposal.title, 150), angle: clip(p.proposal.angle, 2000), format: p.proposal.format || PROPOSAL_FORMATS[0] };
      if (p.status !== undefined) changes.status = p.status;
      if (p.goalId !== undefined) changes.goalId = blank(p.goalId) ? '' : p.goalId;
      return { save: [{ ...r, ...changes }] };
    },
    summary: (p, ctx) => {
      const parts = [];
      if (p.opportunity !== undefined) parts.push('oportunidad editada');
      if (p.proposal !== undefined) parts.push('propuesta editada');
      if (p.status !== undefined) parts.push(`estado ${p.status}`);
      if (p.goalId !== undefined) parts.push(blank(p.goalId) ? 'sin objetivo' : `objetivo «${clip(ctx.get?.(p.goalId)?.title, 60)}»`);
      return `«${researchLabel(p, ctx)}»: ${parts.join(', ')}`;
    }
  },
  'decision.create': {
    label: 'Registrar decisión', sensitive: false,
    criteria: [p => (blank(p.title) ? 'La decisión necesita un título.' : null)],
    apply: (p, ctx) => ({ save: [{ id: ctx.newId(), type: 'decision', status: 'propuesta', title: clip(p.title, 200), finding: clip(p.finding, 2000), question: clip(p.question, 300),
      options: [], chosen: '', reason: '', uncertainties: '', owner: '', followUps: [], goalId: '', recommendationId: '', hypothesis: '', expected: '', researchId: '',
      evidenceRefs: blank(p.ref) ? [] : [{ kind: 'fuente', label: 'Referencia', ref: clip(p.ref, 300) }], workItemId: '', publishedVideoId: '', reviewDate: '', outcome: null, createdAt: ctx.now }] }),
    summary: p => `Decisión registrada: «${clip(p.title, 120)}»`
  },
  'decision.from-research': {
    label: 'Registrar decisión desde una investigación', sensitive: false,
    criteria: [
      (p, ctx) => (ctx.get?.(p.researchId)?.type !== 'research' ? 'La investigación no existe.' : null),
      (p, ctx) => { const r = ctx.get?.(p.researchId); return r?.type === 'research' && blank(r.proposal?.title) && blank(r.title) ? 'La investigación necesita un tema o un título de propuesta.' : null; }
    ],
    // The decision quotes the research's evidence and examples; the summary records how ready the research was.
    apply: (p, ctx) => {
      const r = ctx.get(p.researchId);
      return { save: [{ ...decisionFromResearch(r, researchSummary(r).text, ctx.now), id: ctx.newId() }] };
    },
    summary: (p, ctx) => `Decisión desde la investigación «${clip(ctx.get?.(p.researchId)?.title, 100)}»`
  },
  'decision.edit': {
    label: 'Editar decisión', sensitive: false,
    criteria: [
      decisionCriterion,
      p => ([...Object.keys(DECISION_TEXT), 'chosen', 'reviewDate'].every(k => p[k] === undefined) ? 'No hay ningún cambio que guardar.' : null),
      p => (Object.keys(DECISION_TEXT).some(k => p[k] !== undefined && typeof p[k] !== 'string') ? 'Algún campo no es texto.' : null),
      (p, ctx) => (p.chosen !== undefined && !blank(p.chosen) && !(decisionOf(p, ctx)?.options || []).some(o => o.id === p.chosen) ? 'La opción elegida no está entre las opciones.' : null),
      p => (p.reviewDate !== undefined && !blank(p.reviewDate) && !DATE.test(p.reviewDate) ? 'La fecha de revisión debe usar AAAA-MM-DD.' : null)
    ],
    apply: (p, ctx) => {
      const changes = {};
      for (const [key, max] of Object.entries(DECISION_TEXT)) if (p[key] !== undefined) changes[key] = clip(p[key], max);
      if (p.chosen !== undefined) changes.chosen = blank(p.chosen) ? '' : p.chosen;
      if (p.reviewDate !== undefined) changes.reviewDate = blank(p.reviewDate) ? '' : p.reviewDate;
      return { save: [{ ...decisionOf(p, ctx), ...changes }] };
    },
    summary: (p, ctx) => {
      const names = { question: 'pregunta', reason: 'razón', uncertainties: 'incertidumbres', owner: 'responsable', hypothesis: 'hipótesis', expected: 'resultado esperado', chosen: 'opción elegida', reviewDate: 'fecha de revisión' };
      return `«${decisionLabel(p, ctx)}»: ${Object.keys(names).filter(k => p[k] !== undefined).map(k => names[k]).join(', ')}`;
    }
  },
  'decision.add-option': {
    label: 'Añadir opción a una decisión', sensitive: false,
    criteria: [decisionCriterion, p => (blank(p.text) ? 'Escribe la opción.' : null),
      (p, ctx) => ((decisionOf(p, ctx)?.options || []).length >= 10 ? 'Como máximo 10 opciones.' : null)],
    apply: (p, ctx) => { const d = decisionOf(p, ctx); return { save: [{ ...d, options: [...(d.options || []), { id: shortId(ctx), text: clip(p.text, 300) }] }] }; },
    summary: (p, ctx) => `«${decisionLabel(p, ctx)}»: opción añadida: ${clip(p.text, 150)}`
  },
  'decision.remove-option': {
    label: 'Quitar opción de una decisión', sensitive: false,
    criteria: [decisionCriterion, (p, ctx) => (decisionOf(p, ctx) && !(decisionOf(p, ctx).options || []).some(o => o.id === p.optionId) ? 'Esa opción ya no está.' : null)],
    // Removing the chosen option also clears the choice: a decision never points to an option it does not have.
    apply: (p, ctx) => { const d = decisionOf(p, ctx); return { save: [{ ...d, options: d.options.filter(o => o.id !== p.optionId), chosen: d.chosen === p.optionId ? '' : d.chosen }] }; },
    summary: (p, ctx) => `«${decisionLabel(p, ctx)}»: opción quitada: ${clip((decisionOf(p, ctx)?.options || []).find(o => o.id === p.optionId)?.text, 150)}`
  },
  'decision.add-follow-up': {
    label: 'Añadir seguimiento a una decisión', sensitive: false,
    criteria: [decisionCriterion, p => (blank(p.text) ? 'Escribe la acción de seguimiento.' : null),
      (p, ctx) => ((decisionOf(p, ctx)?.followUps || []).length >= 30 ? 'Como máximo 30 acciones de seguimiento.' : null)],
    apply: (p, ctx) => { const d = decisionOf(p, ctx); return { save: [{ ...d, followUps: [...(d.followUps || []), { id: shortId(ctx), text: clip(p.text, 300), done: false }] }] }; },
    summary: (p, ctx) => `«${decisionLabel(p, ctx)}»: seguimiento añadido: ${clip(p.text, 150)}`
  },
  'decision.set-follow-up': {
    label: 'Marcar seguimiento', sensitive: false,
    criteria: [decisionCriterion, (p, ctx) => (decisionOf(p, ctx) && !(decisionOf(p, ctx).followUps || []).some(f => f.id === p.followUpId) ? 'Ese seguimiento ya no está.' : null),
      p => (typeof p.done !== 'boolean' ? 'Indica si está hecho.' : null)],
    apply: (p, ctx) => { const d = decisionOf(p, ctx); return { save: [{ ...d, followUps: d.followUps.map(f => (f.id === p.followUpId ? { ...f, done: p.done } : f)) }] }; },
    summary: (p, ctx) => `«${decisionLabel(p, ctx)}»: seguimiento ${p.done ? 'hecho' : 'pendiente'}: ${clip((decisionOf(p, ctx)?.followUps || []).find(f => f.id === p.followUpId)?.text, 120)}`
  },
  'decision.confirm': {
    label: 'Confirmar decisión', sensitive: false,
    criteria: [
      decisionCriterion,
      (p, ctx) => (decisionOf(p, ctx) && decisionOf(p, ctx).status !== 'propuesta' ? 'La decisión ya está confirmada.' : null),
      (p, ctx) => { const missing = decisionOf(p, ctx) ? confirmable(decisionOf(p, ctx)) : []; return missing.length ? `Para confirmar falta: ${missing.join(', ')}.` : null; }
    ],
    apply: (p, ctx) => ({ save: [{ ...decisionOf(p, ctx), status: 'decidida', decidedAt: ctx.now }] }),
    summary: (p, ctx) => `Decisión confirmada: «${decisionLabel(p, ctx)}»`
  },
  'decision.publish': {
    label: 'Marcar decisión como publicada', sensitive: false,
    criteria: [decisionCriterion, p => (!VIDEO.test(String(p.videoId || '').trim()) ? 'El ID de video debe tener 11 caracteres.' : null)],
    // The review date, if none was set, is 28 days after publication: enough for a first reading of the results.
    apply: (p, ctx) => { const d = decisionOf(p, ctx); return { save: [{ ...d, publishedVideoId: String(p.videoId).trim(), status: 'publicada', publishedAt: ctx.today, reviewDate: d.reviewDate || addDaysIso(ctx.today, 28) }] }; },
    summary: (p, ctx) => `«${decisionLabel(p, ctx)}» publicada como ${String(p.videoId || '').trim()}`
  },
  'decision.review': {
    label: 'Registrar revisión de una decisión', sensitive: false,
    criteria: [decisionCriterion, p => (!VERDICTS.includes(p.verdict) ? 'Elige si la hipótesis se confirmó, se refutó o no es concluyente.' : null)],
    apply: (p, ctx) => ({ save: [{ ...decisionOf(p, ctx), outcome: { verdict: p.verdict, text: clip(p.text, 2000), reviewedAt: ctx.now }, status: 'revisada' }] }),
    summary: (p, ctx) => `«${decisionLabel(p, ctx)}» revisada: ${p.verdict}`
  },
  'lab.create': {
    label: 'Crear ficha de publicación', sensitive: false,
    criteria: [
      p => (blank(p.title) && blank(p.decisionId) ? 'La ficha necesita un título.' : null),
      (p, ctx) => (!blank(p.decisionId) && ctx.get?.(p.decisionId)?.type !== 'decision' ? 'La decisión no existe.' : null)
    ],
    // From a decision: its title, its hypothesis as the promise and its research, so the sheet keeps the evidence chain.
    apply: (p, ctx) => {
      const d = blank(p.decisionId) ? null : ctx.get(p.decisionId);
      return { save: [emptyLab(ctx, { title: clip(p.title || d?.title || 'Contenido', 160), promise: clip(d?.hypothesis, 1000), decisionId: d?.id || '', researchId: d?.researchId || '' })] };
    },
    summary: (p, ctx) => `Ficha de publicación: «${clip(p.title || ctx.get?.(p.decisionId)?.title, 100)}»${blank(p.decisionId) ? '' : ' (desde una decisión)'}`
  },
  'lab.edit': {
    label: 'Editar ficha de publicación', sensitive: false,
    criteria: [
      labCriterion,
      p => (['promise', 'keyTerm', 'promiseConfirmed', 'script', 'decisionId'].every(k => p[k] === undefined) ? 'No hay ningún cambio que guardar.' : null),
      p => (['promise', 'keyTerm', 'script'].some(k => p[k] !== undefined && typeof p[k] !== 'string') ? 'Algún campo no es texto.' : null),
      p => (p.script !== undefined && p.script.length > 50000 ? 'El guion admite hasta 50 000 caracteres.' : null),
      p => (p.promiseConfirmed !== undefined && ![true, false, null].includes(p.promiseConfirmed) ? 'Indica si el contenido cumple la promesa, no la cumple o está sin revisar.' : null),
      (p, ctx) => (!blank(p.decisionId) && ctx.get?.(p.decisionId)?.type !== 'decision' ? 'La decisión no existe.' : null)
    ],
    apply: (p, ctx) => {
      const r = labOf(p, ctx), changes = {};
      if (p.promise !== undefined) changes.promise = clip(p.promise, 1000);
      if (p.keyTerm !== undefined) changes.keyTerm = clip(p.keyTerm, 80);
      if (p.promiseConfirmed !== undefined) changes.promiseConfirmed = p.promiseConfirmed;
      if (p.script !== undefined) changes.script = p.script;
      // Linking a decision also brings its research; unlinking keeps the research already linked.
      if (p.decisionId !== undefined) { const d = blank(p.decisionId) ? null : ctx.get(p.decisionId); changes.decisionId = d?.id || ''; changes.researchId = d?.researchId || r.researchId || ''; }
      return { save: [{ ...r, ...changes }] };
    },
    summary: (p, ctx) => {
      const parts = [];
      if (p.promise !== undefined) parts.push('promesa');
      if (p.keyTerm !== undefined) parts.push('término principal');
      if (p.promiseConfirmed !== undefined) parts.push(p.promiseConfirmed === true ? 'cumple la promesa' : p.promiseConfirmed === false ? 'no cumple la promesa' : 'promesa sin revisar');
      if (p.script !== undefined) parts.push(`guion (${p.script.length} caracteres)`);
      if (p.decisionId !== undefined) parts.push(blank(p.decisionId) ? 'sin decisión' : `decisión «${clip(ctx.get?.(p.decisionId)?.title, 60)}»`);
      return `«${labLabel(p, ctx)}»: ${parts.join(', ')}`;
    }
  },
  'lab.add-variants': {
    label: 'Añadir variantes de título', sensitive: false,
    criteria: [
      labCriterion,
      p => (!Array.isArray(p.variants) || !p.variants.length || p.variants.some(v => blank(v?.text)) ? 'Escribe el título de la variante.' : null),
      p => (Array.isArray(p.variants) && p.variants.some(v => !VARIANT_ORIGINS.includes(v?.origin)) ? 'El origen de la variante no es válido.' : null),
      (p, ctx) => ((labOf(p, ctx)?.variants || []).length + (p.variants?.length || 0) > 100 ? 'Como máximo 100 variantes por ficha.' : null)
    ],
    apply: (p, ctx) => {
      const r = labOf(p, ctx);
      return { save: [{ ...r, variants: [...(r.variants || []), ...p.variants.map(v => ({ id: ctx.newId(), text: clip(v.text, 150), origin: v.origin, note: '', result: '', chosen: false }))] }] };
    },
    summary: (p, ctx) => `«${labLabel(p, ctx)}»: ${p.variants.length} variante(s) (${[...new Set(p.variants.map(v => v.origin))].join(', ')}): ${clip(p.variants.map(v => v.text).join(' | '), 150)}`
  },
  'lab.choose-variant': {
    label: 'Elegir variante de título', sensitive: false,
    criteria: [labCriterion, (p, ctx) => (labOf(p, ctx) && !(labOf(p, ctx).variants || []).some(v => v.id === p.variantId) ? 'Esa variante ya no está.' : null)],
    apply: (p, ctx) => { const r = labOf(p, ctx); return { save: [{ ...r, variants: r.variants.map(v => ({ ...v, chosen: v.id === p.variantId })) }] }; },
    summary: (p, ctx) => `«${labLabel(p, ctx)}»: elegida «${clip((labOf(p, ctx)?.variants || []).find(v => v.id === p.variantId)?.text, 120)}»`
  },
  'lab.add-hypothesis': {
    label: 'Añadir hipótesis de la ficha', sensitive: false,
    criteria: [labCriterion, p => (blank(p.text) ? 'Escribe la hipótesis.' : null), (p, ctx) => ((labOf(p, ctx)?.hypotheses || []).length >= 100 ? 'Como máximo 100 hipótesis por ficha.' : null)],
    apply: (p, ctx) => { const r = labOf(p, ctx); return { save: [{ ...r, hypotheses: [...(r.hypotheses || []), { id: ctx.newId(), text: clip(p.text, 500), outcome: '' }] }] }; },
    summary: (p, ctx) => `«${labLabel(p, ctx)}»: hipótesis: ${clip(p.text, 150)}`
  },
  'lab.add-thumbnail': {
    label: 'Guardar miniatura alternativa', sensitive: false,
    criteria: [
      labCriterion,
      p => (typeof p.dataUrl !== 'string' || !THUMBNAIL.test(p.dataUrl) ? 'La miniatura debe ser una imagen PNG o JPEG.' : null),
      p => (typeof p.dataUrl === 'string' && p.dataUrl.length > MAX_THUMBNAIL_CHARS ? 'La miniatura es demasiado grande para guardarla.' : null),
      (p, ctx) => ((labOf(p, ctx)?.thumbnails || []).length >= 6 ? 'Máximo 6 miniaturas por ficha.' : null)
    ],
    apply: (p, ctx) => {
      const r = labOf(p, ctx), list = r.thumbnails || [];
      return { save: [{ ...r, thumbnails: [...list, { id: ctx.newId(), name: clip(p.name, 60) || `Alternativa ${list.length + 1}`, dataUrl: p.dataUrl, result: '' }] }] };
    },
    summary: (p, ctx) => `«${labLabel(p, ctx)}»: miniatura «${clip(p.name, 60) || 'sin texto'}» (${Math.ceil(p.dataUrl.length * 3 / 4 / 1024)} KB)`
  },
  'lab.annotate': {
    label: 'Anotar resultado en la ficha', sensitive: false,
    criteria: [
      labCriterion,
      p => (!LAB_ITEM_FIELDS[p.part] ? 'No se reconoce qué anotar.' : null),
      p => (LAB_ITEM_FIELDS[p.part] && !(p.field in LAB_ITEM_FIELDS[p.part][1]) ? 'Ese campo no se puede anotar.' : null),
      p => (typeof p.text !== 'string' ? 'La anotación no es texto.' : null),
      (p, ctx) => { const r = labOf(p, ctx), part = LAB_ITEM_FIELDS[p.part]; return r && part && !(r[part[0]] || []).some(x => x.id === p.itemId) ? 'Ese elemento ya no está en la ficha.' : null; }
    ],
    apply: (p, ctx) => {
      const r = labOf(p, ctx), [field, limits] = LAB_ITEM_FIELDS[p.part];
      return { save: [{ ...r, [field]: r[field].map(x => (x.id === p.itemId ? { ...x, [p.field]: clip(p.text, limits[p.field]) } : x)) }] };
    },
    summary: (p, ctx) => `«${labLabel(p, ctx)}»: ${p.part === 'variant' ? 'variante' : p.part === 'hypothesis' ? 'hipótesis' : 'miniatura'}, ${p.field === 'note' ? 'nota' : 'resultado'}: ${clip(p.text, 120)}`
  },
  'lab.remove': {
    label: 'Quitar de la ficha', sensitive: false,
    criteria: [
      labCriterion,
      p => (!LAB_PARTS[p.part] ? 'No se reconoce qué quitar.' : null),
      (p, ctx) => { const r = labOf(p, ctx), part = LAB_PARTS[p.part]; return r && part && !(r[part[0]] || []).some(x => x.id === p.itemId) ? 'Ese elemento ya no está en la ficha.' : null; }
    ],
    apply: (p, ctx) => { const r = labOf(p, ctx), [field] = LAB_PARTS[p.part]; return { save: [{ ...r, [field]: r[field].filter(x => x.id !== p.itemId) }] }; },
    summary: (p, ctx) => { const r = labOf(p, ctx), [field, label] = LAB_PARTS[p.part], item = (r?.[field] || []).find(x => x.id === p.itemId); return `«${labLabel(p, ctx)}»: ${label}: ${clip(item?.text || item?.name, 120)}`; }
  },
  'lab.plan-studio-test': {
    label: 'Preparar prueba de título en YouTube Studio', sensitive: false,
    criteria: [
      labCriterion,
      p => (!Array.isArray(p.variantIds) || p.variantIds.length < 2 || p.variantIds.length > STUDIO_TEST_MAX || new Set(p.variantIds).size !== p.variantIds.length
        ? `Elige entre 2 y ${STUDIO_TEST_MAX} variantes distintas: es lo que admite «Probar y comparar» de YouTube Studio.` : null),
      (p, ctx) => (labOf(p, ctx) && (p.variantIds || []).some(id => !(labOf(p, ctx).variants || []).some(v => v.id === id)) ? 'Alguna variante ya no está en la ficha.' : null),
      (p, ctx) => (labOf(p, ctx)?.studioTest?.status === 'terminada' ? 'La prueba de esta ficha ya terminó y su resultado se conserva. Crea otra ficha para otro video.' : null),
      (p, ctx) => (labOf(p, ctx)?.studioTest?.status === 'en curso' ? 'La prueba ya está en curso en YouTube Studio: registra su resultado antes de cambiar las variantes.' : null)
    ],
    apply: (p, ctx) => { const r = labOf(p, ctx); return { save: [{ ...r, studioTest: { status: 'preparada', variantIds: [...p.variantIds], videoId: '', startedAt: '', endedAt: '', outcome: '', winnerId: '', shares: [], note: '' } }] }; },
    summary: (p, ctx) => `«${labLabel(p, ctx)}»: prueba preparada con ${p.variantIds.length} variantes`
  },
  'lab.start-studio-test': {
    label: 'Anotar el inicio de la prueba en YouTube Studio', sensitive: false,
    criteria: [
      labCriterion,
      (p, ctx) => (labOf(p, ctx) && labOf(p, ctx).studioTest?.status !== 'preparada' ? 'Prepara primero la prueba con sus variantes.' : null),
      p => (!VIDEO.test(String(p.videoId || '')) ? 'Indica el ID del video publicado (11 caracteres) en el que lanzaste la prueba.' : null),
      (p, ctx) => (!DATE.test(String(p.startedAt || '')) || p.startedAt > ctx.today ? 'Indica la fecha en que empezó la prueba (no puede ser futura).' : null)
    ],
    apply: (p, ctx) => { const r = labOf(p, ctx); return { save: [{ ...r, studioTest: { ...r.studioTest, status: 'en curso', videoId: p.videoId, startedAt: p.startedAt } }] }; },
    summary: (p, ctx) => `«${labLabel(p, ctx)}»: prueba en curso en el video ${p.videoId} desde ${p.startedAt}`
  },
  'lab.record-studio-result': {
    label: 'Registrar el resultado de YouTube Studio', sensitive: false,
    criteria: [
      labCriterion,
      (p, ctx) => (labOf(p, ctx) && labOf(p, ctx).studioTest?.status !== 'en curso' ? 'Sólo se registra el resultado de una prueba en curso.' : null),
      p => (!STUDIO_OUTCOMES.includes(p.outcome) ? 'Elige el resultado que muestra YouTube Studio.' : null),
      (p, ctx) => {
        const t = labOf(p, ctx)?.studioTest;
        if (!t || !['ganadora', 'preferida'].includes(p.outcome)) return null;
        return !t.variantIds.includes(p.winnerId) ? 'Indica qué variante ganó, entre las de la prueba.' : null;
      },
      (p, ctx) => {
        const t = labOf(p, ctx)?.studioTest;
        if (!t || p.shares === undefined || p.shares === null) return null;
        const entries = Object.entries(p.shares || {});
        if (entries.length !== t.variantIds.length || entries.some(([id, v]) => !t.variantIds.includes(id) || !Number.isFinite(v) || v < 0 || v > 100)) return 'Escribe el porcentaje de tiempo de visualización de cada variante (0 a 100).';
        const sum = entries.reduce((a, [, v]) => a + v, 0);
        if (Math.abs(sum - 100) > 1.5) return `Los porcentajes suman ${Math.round(sum * 10) / 10}: deben sumar 100 (cópialos tal como los muestra Studio).`;
        if (p.winnerId && ['ganadora', 'preferida'].includes(p.outcome) && entries.some(([id, v]) => id !== p.winnerId && v > p.shares[p.winnerId])) return 'La variante ganadora debería tener la mayor cuota de tiempo de visualización: revisa los datos.';
        return null;
      },
      (p, ctx) => {
        const t = labOf(p, ctx)?.studioTest;
        return t && (!DATE.test(String(p.endedAt || '')) || p.endedAt > ctx.today || p.endedAt < t.startedAt) ? 'Indica la fecha de fin: entre el inicio de la prueba y hoy.' : null;
      }
    ],
    // The variants keep a readable result line (what Studio reported), and the winner becomes the chosen title.
    apply: (p, ctx) => {
      const r = labOf(p, ctx), t = r.studioTest;
      const winner = ['ganadora', 'preferida'].includes(p.outcome) ? p.winnerId : '';
      const shares = p.shares ? t.variantIds.map(id => ({ variantId: id, share: Number(p.shares[id]) })) : [];
      const label = { ganadora: 'ganadora', preferida: 'preferida', 'diferencia mínima': 'diferencia mínima entre variantes', 'sin conclusión': 'sin conclusión' }[p.outcome];
      const variants = r.variants.map(v => {
        if (!t.variantIds.includes(v.id)) return winner ? { ...v, chosen: false } : v;
        const share = shares.find(s => s.variantId === v.id);
        const role = winner ? (v.id === winner ? label : 'no ganó') : label;
        const result = clip(`Probar y comparar (YouTube Studio), ${t.startedAt}–${p.endedAt}: ${role}${share ? `, ${share.share} % del tiempo de visualización` : ''}.`, 300);
        return { ...v, result, ...(winner ? { chosen: v.id === winner } : {}) };
      });
      return { save: [{ ...r, variants, studioTest: { ...t, status: 'terminada', outcome: p.outcome, winnerId: winner, shares, endedAt: p.endedAt, note: clip(p.note, 1000) } }] };
    },
    summary: (p, ctx) => `«${labLabel(p, ctx)}»: resultado de YouTube Studio: ${p.outcome}${p.winnerId ? ` («${clip((labOf(p, ctx)?.variants || []).find(v => v.id === p.winnerId)?.text, 100)}»)` : ''}`
  },
  'lab.set-check': {
    label: 'Marcar punto de la lista previa', sensitive: false,
    criteria: [
      labCriterion,
      // Only the manual points: the automatic ones are computed from the sheet and cannot be ticked.
      p => (!Object.hasOwn(MANUAL_CHECKS, String(p.item || '')) ? 'El punto de la lista no es válido.' : null),
      p => (typeof p.done !== 'boolean' ? 'Indica si el punto está hecho.' : null)
    ],
    apply: (p, ctx) => { const r = labOf(p, ctx); return { save: [{ ...r, checklist: { ...(r.checklist || {}), [p.item]: p.done } }] }; },
    summary: (p, ctx) => `«${labLabel(p, ctx)}»: ${p.done ? 'hecho' : 'pendiente'}: ${clip(MANUAL_CHECKS[p.item], 120)}`
  },
  'analytics-import.save': {
    label: 'Guardar informes de analítica', sensitive: false,
    criteria: [
      p => (!Array.isArray(p.records) || !p.records.length ? 'No hay informes que guardar.' : null),
      p => (Array.isArray(p.records) && p.records.length > MAX_IMPORTS_PER_SAVE ? `Como máximo ${MAX_IMPORTS_PER_SAVE} informes a la vez.` : null),
      p => (Array.isArray(p.records) ? p.records.map(analyticsImportProblem).find(Boolean) || null : null),
      (p, ctx) => {
        if (!Array.isArray(p.records)) return null;
        const known = new Set(listOf(ctx, 'analytics-import').map(r => r.fingerprint));
        const prints = p.records.map(r => r?.fingerprint);
        return prints.some(f => known.has(f)) || new Set(prints).size !== prints.length ? 'Alguno de estos informes ya está guardado. No se duplicó.' : null;
      }
    ],
    // Report data is the person's own (a Studio export or their channel's API reports); the log keeps only names and periods.
    apply: (p, ctx) => ({ save: p.records.map(r => ({ ...r, id: ctx.newId(), createdAt: r.createdAt || ctx.now })) }),
    summary: p => `${p.records.length} informe(s) de ${reportSource(p.records[0])}: ${clip(p.records.map(r => `${r.title} (${r.periodStart || '?'} a ${r.periodEnd || '?'})`).join(', '), 220)}`
  },
  'analytics-import.remove-api': {
    label: 'Borrar los informes de la API al desconectar', sensitive: false,
    // Not sensitive on purpose: revoking access obliges the app to delete the authorized data, so there is nothing to confirm.
    criteria: [(p, ctx) => (!apiReports(ctx).length ? 'No hay informes de la API guardados.' : null)],
    apply: (p, ctx) => ({ remove: apiReports(ctx).map(r => r.id) }),
    summary: (p, ctx) => `Al desconectar el canal: ${apiReports(ctx).length} informe(s) de la API borrados`
  },
  'analytics-import.expire': {
    label: 'Aplicar la conservación de 30 días', sensitive: false, actors: [ACTORS.system],
    criteria: [(p, ctx) => (!expiredApiRecords(listOf(ctx, 'analytics-import'), Date.parse(ctx.now)).length ? 'No hay informes de la API caducados.' : null)],
    apply: (p, ctx) => ({ remove: expiredApiRecords(listOf(ctx, 'analytics-import'), Date.parse(ctx.now)).map(r => r.id) }),
    summary: (p, ctx) => `Conservación de 30 días: ${expiredApiRecords(listOf(ctx, 'analytics-import'), Date.parse(ctx.now)).length} informe(s) de la API borrados`
  },
  'backup.restore': {
    label: 'Restaurar respaldo', sensitive: true,
    criteria: [
      p => (!Array.isArray(p.records) ? 'El respaldo no es válido.' : null),
      p => (Array.isArray(p.records) && p.records.length > MAX_RESTORE_RECORDS ? `El respaldo admite hasta ${MAX_RESTORE_RECORDS} registros.` : null)
    ],
    // The records come already validated by backup.js. Everything is replaced in one transaction; this
    // entry is written afterwards, so the restored history keeps a note of the restore itself.
    apply: p => ({ replaceAll: p.records }),
    summary: (p, ctx) => `Respaldo restaurado: ${p.records.length} registros sustituyen a ${(ctx.list?.() || []).length}`
  },
  'object.delete': {
    label: 'Borrar objeto', sensitive: true,
    criteria: [(p, ctx) => (!ctx.get?.(p.id) ? 'El objeto no existe.' : null), (p, ctx) => (ctx.get?.(p.id)?.type === 'action-log' ? 'El registro de auditoría no se borra desde aquí.' : null)],
    apply: p => ({ remove: [p.id] }),
    summary: (p, ctx) => `Borrado (${ctx.get?.(p.id)?.type || 'objeto'}): ${sourceLabel(ctx.get?.(p.id)) || p.id}`
  }
};

/** Validates without writing. Returns every failure, not only the first (like submission criteria). */
export function checkAction(name, params = {}, ctx = {}) {
  const def = ACTION_TYPES[name];
  if (!def) return { ok: false, failures: [`Acción desconocida: ${name}`] };
  const failures = [];
  if (!(def.actors || [ACTORS.user, ACTORS.ai]).includes(ctx.actor)) failures.push('Actor no reconocido.');
  if (ctx.actor === ACTORS.ai && !(ctx.approval?.by === ACTORS.user && ctx.approval?.at)) failures.push('Las acciones propuestas por el asistente de IA requieren aprobación explícita de una persona.');
  if (def.sensitive && ctx.confirmed !== true) failures.push('Acción sensible: requiere confirmación explícita.');
  for (const criterion of def.criteria) {
    try { const f = criterion(params, ctx); if (f) failures.push(f); } catch { failures.push('Los parámetros de la acción no son válidos.'); }
  }
  return { ok: failures.length === 0, failures };
}

/** Runs a validated action: writes, then appends an audit entry. ctx.store = { save(record), remove(id), replaceAll(records) }. */
export async function runAction(name, params, ctx) {
  const check = checkAction(name, params, ctx);
  if (!check.ok) { const e = new Error(check.failures.join(' ')); e.failures = check.failures; throw e; }
  const def = ACTION_TYPES[name];
  const { save = [], remove = [], replaceAll = null } = def.apply(params, ctx);
  const summary = def.summary(params, ctx);
  if (replaceAll) await ctx.store.replaceAll(replaceAll);
  // Types touched, read before the removal: listeners use them to skip changes that do not concern them.
  const types = [...new Set([...(replaceAll || []), ...save].map(r => r.type).concat(remove.map(id => ctx.get?.(id)?.type)).filter(Boolean))];
  for (const record of save) await ctx.store.save(record);
  for (const id of remove) await ctx.store.remove(id);
  const log = { id: ctx.newId(), type: 'action-log', title: def.label, action: name, actor: ctx.actor, approvedBy: ctx.approval?.by || '', proposalId: ctx.approval?.proposalId || '',
    summary: summary.slice(0, 300), targetId: save[0]?.id || remove[0] || '', at: ctx.now };
  await ctx.store.save(log);
  return { saved: save, removed: remove, replaced: replaceAll ? replaceAll.length : 0, types, log };
}
