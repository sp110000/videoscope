// Growth Intelligence: explainable, rule-based guidance. No success scores, no predictions, no guarantees.
// Every recommendation separates evidence (facts with provenance), inference, uncertainty, action, metric
// and review date, and works for a channel with zero publications.
import { periodValue } from './analytics.js';
import { median, researchSummary } from './research.js';

export const ADVISOR_VERSION = 1;

export const GOAL_METRICS = {
  publicaciones: { label: 'Videos publicados (registrados en tus decisiones)', kind: 'proceso', provenance: 'observation' },
  investigaciones: { label: 'Investigaciones con base suficiente', kind: 'proceso', provenance: 'calculation' },
  revisiones: { label: 'Decisiones revisadas con resultado', kind: 'proceso', provenance: 'observation' },
  views: { label: 'Vistas (informes propios)', kind: 'resultado', analytics: 'views' },
  subscribersGained: { label: 'Suscriptores ganados (informes propios)', kind: 'resultado', analytics: 'subscribersGained' },
  watchHours: { label: 'Horas de reproducción (informes propios)', kind: 'resultado', analytics: 'watchHours' }
};

const inRange = (date, start, end) => !!date && date >= start && date <= end;
const day = iso => String(iso || '').slice(0, 10);

/** Observed state of the user's channel. Never mixes declared and observed data without saying so. */
export function channelState({ profile, decisions = [], reports = [] }) {
  const published = new Set(decisions.filter(d => d.publishedVideoId).map(d => d.publishedVideoId));
  const inReports = new Set();
  for (const r of reports) for (const v of r.videos || []) if (/^[A-Za-z0-9_-]{11}$/.test(v.videoId)) inReports.add(v.videoId);
  const observed = new Set([...published, ...inReports]).size;
  const declared = profile?.stage || '';
  const contradiction = declared === 'sin-publicaciones' && observed > 0
    ? `El perfil dice «sin publicaciones», pero hay ${observed} video(s) en tus registros o informes.` : '';
  return { observedVideos: observed, registeredPublications: published.size, videosInReports: inReports.size, reports: reports.length, declared, contradiction,
    zeroPublications: observed === 0 && (declared === 'sin-publicaciones' || !declared) };
}

/** Progress of a goal from local data. Returns value null with a reason when it cannot be measured honestly. */
export function goalProgress(goal, { decisions = [], research = [], reports = [] }, today) {
  const def = GOAL_METRICS[goal.metric];
  if (!def) return { value: null, reason: 'Métrica desconocida' };
  const start = goal.startDate || day(goal.createdAt), end = goal.deadline < today ? goal.deadline : today;
  if (goal.metric === 'publicaciones') {
    const n = decisions.filter(d => d.publishedVideoId && inRange(d.publishedAt, start, end)).length;
    return { value: n, provenance: def.provenance, method: `Decisiones marcadas como publicadas entre ${start} y ${end}` };
  }
  if (goal.metric === 'investigaciones') {
    const n = research.filter(r => researchSummary(r).ready && day(r.updatedAt || r.createdAt) >= start).length;
    return { value: n, provenance: def.provenance, method: 'Investigaciones con base suficiente según los criterios visibles del módulo Temas' };
  }
  if (goal.metric === 'revisiones') {
    const n = decisions.filter(d => d.outcome?.reviewedAt && inRange(day(d.outcome.reviewedAt), start, end)).length;
    return { value: n, provenance: def.provenance, method: `Decisiones con veredicto registrado entre ${start} y ${end}` };
  }
  // Outcome metrics: only a single report whose period lies inside the goal period (no summing of overlapping reports).
  const span = r => Date.parse(r.periodEnd) - Date.parse(r.periodStart);
  const candidates = reports.filter(r => r.periodStart && r.periodEnd && r.periodStart >= start && r.periodEnd <= goal.deadline)
    .sort((a, b) => span(b) - span(a) || b.periodEnd.localeCompare(a.periodEnd));
  if (!candidates.length) return { value: null, reason: `Ningún informe propio cubre un periodo dentro de ${start} – ${goal.deadline}. Importa un CSV de Studio o consulta la API con ese periodo.` };
  const best = candidates[0];
  const v = periodValue(best, def.analytics);
  if (v.value === null) return { value: null, reason: `${best.title || 'Informe'}: ${v.reason}` };
  return { value: v.value, provenance: best.source === 'youtube-analytics-api' ? 'authorized' : 'imported', method: `${best.title || 'Informe'} (${best.periodStart} – ${best.periodEnd}); ${v.method}` };
}

function rec(key, priority, title, { evidence, inference, uncertainty, action, metric, reviewInDays, view, goalId = '', researchId = '' }) {
  return { key, priority, title, evidence, inference, uncertainty, action, metric, reviewInDays, view, goalId, researchId };
}

/**
 * The Growth Advisor. Input is a snapshot of local objects; output is a list of explainable recommendations.
 * Stored recommendations hide keys that were accepted (until their review date) or dismissed (30 days).
 */
export function advise(snapshot, today) {
  const { profiles = [], goals = [], research = [], decisions = [], labs = [], reports = [], references = [], recommendations = [] } = snapshot;
  const profile = profiles[0];
  const out = [];
  const state = channelState({ profile, decisions, reports });
  const activeGoals = goals.filter(g => g.status === 'activa');

  if (!profile) {
    out.push(rec('perfil:crear', 1, 'Define el perfil del canal', {
      evidence: [{ text: 'No hay ningún perfil de canal en este dispositivo.', provenance: 'observation' }],
      inference: 'Sin nicho, audiencia y capacidad declarados, cualquier recomendación sería genérica.',
      uncertainty: 'El perfil es una declaración tuya; VideoScope no la verifica.',
      action: 'Completa nicho, audiencia, idioma, etapa y horas disponibles por semana.', metric: 'Perfil guardado con nicho y audiencia.', reviewInDays: 7, view: 'growth' }));
    return out;
  }
  if (state.contradiction) out.push(rec('perfil:contradiccion', 1, 'Actualiza la etapa del canal', {
    evidence: [{ text: state.contradiction, provenance: 'calculation' }], inference: 'Las recomendaciones dependen de la etapa; una etapa incorrecta las sesga.',
    uncertainty: 'Los informes podrían ser de otro canal si importaste archivos ajenos.', action: 'Revisa la etapa en el perfil.', metric: 'Etapa coherente con los datos.', reviewInDays: 7, view: 'growth' }));
  if (!profile.niche || !profile.audience) out.push(rec('perfil:nicho', 1, 'Concreta el nicho y la audiencia', {
    evidence: [{ text: `Faltan: ${[!profile.niche && 'nicho', !profile.audience && 'audiencia'].filter(Boolean).join(' y ')}.`, provenance: 'observation' }],
    inference: 'La investigación de temas y la selección de canales de referencia necesitan un nicho explícito.', uncertainty: 'Un nicho demasiado amplio o estrecho se descubre investigando; puedes cambiarlo.',
    action: 'Escribe el nicho en una frase y describe a quién te diriges.', metric: 'Nicho y audiencia definidos.', reviewInDays: 7, view: 'growth' }));
  if (!activeGoals.length) out.push(rec('objetivo:crear', 1, state.zeroPublications ? 'Fija un objetivo de proceso para las primeras publicaciones' : 'Fija un objetivo medible', {
    evidence: [{ text: 'No hay objetivos activos.', provenance: 'observation' }, ...(state.zeroPublications ? [{ text: 'No hay publicaciones registradas ni videos en informes propios.', provenance: 'calculation' }] : [])],
    inference: state.zeroPublications ? 'Sin publicaciones no hay datos propios: un objetivo de resultado (vistas, suscriptores) no se puede diagnosticar todavía; uno de proceso (publicar N videos investigados) sí depende de ti.'
      : 'Sin objetivo no se puede saber si una decisión acerca o aleja del resultado buscado.',
    uncertainty: 'Los resultados en YouTube dependen de factores que no controlas; un objetivo no garantiza crecimiento.',
    action: state.zeroPublications ? `Define «publicar ${Math.max(2, Math.round((profile.cadence || 2) * 2))} videos investigados en 8 semanas».` : 'Define una métrica, una meta y una fecha.', metric: 'Objetivo activo con fecha límite.', reviewInDays: 7, view: 'growth' }));
  if (references.length < 3) out.push(rec('referencias:minimo', 2, 'Identifica canales de referencia del nicho', {
    evidence: [{ text: `Hay ${references.length} canal(es) de referencia guardado(s).`, provenance: 'observation' }],
    inference: state.zeroPublications ? 'Sin datos propios, los canales comparables son la principal fuente de evidencia sobre qué formatos y temas existen.' : 'Comparar con canales similares ayuda a separar efectos del tema de efectos de tu ejecución.',
    uncertainty: 'Lo que funciona en otro canal puede depender de su audiencia acumulada; las comparaciones son dentro de cada canal.',
    action: 'Busca canales del nicho en «Descubrir» y guarda entre 3 y 5 como referencia.', metric: 'Al menos 3 canales de referencia con nota.', reviewInDays: 7, view: 'channels' }));
  const openResearch = research.filter(r => r.status !== 'descartada');
  if (!openResearch.length) out.push(rec('investigacion:abrir', 2, 'Abre una investigación de tema', {
    evidence: [{ text: 'No hay investigaciones abiertas.', provenance: 'observation' }],
    inference: 'Las decisiones de contenido con mejor base parten de ejemplos públicos revisados y de evidencia a favor y en contra.',
    uncertainty: 'La búsqueda de YouTube no mide demanda: totalResults no es volumen de búsqueda.',
    action: `Investiga un tema de «${profile.niche || 'tu nicho'}»: términos, 3+ ejemplos, canales, evidencias.`, metric: 'Investigación con base suficiente.', reviewInDays: 14, view: 'research' }));
  for (const r of openResearch) {
    const s = researchSummary(r);
    const hasDecision = decisions.some(d => d.researchId === r.id);
    if (!s.ready) out.push(rec(`investigacion:completar:${r.id}`, 2, `Completa la investigación «${r.title}»`, {
      evidence: [{ text: s.text, provenance: 'calculation', ref: r.id }], inference: 'Decidir con huecos de evidencia aumenta el riesgo de sesgo de confirmación.',
      uncertainty: 'Los criterios de «base suficiente» son editoriales y visibles, no estadísticos.', action: `Cubre: ${s.gaps.join('; ')}.`, metric: 'La investigación pasa a «base suficiente».', reviewInDays: 14, view: 'research', researchId: r.id }));
    else if (!hasDecision) out.push(rec(`investigacion:decidir:${r.id}`, 1, `Decide sobre «${r.title}»`, {
      evidence: [{ text: s.text, provenance: 'calculation', ref: r.id }], inference: 'La investigación tiene base suficiente pero no hay ninguna decisión registrada.',
      uncertainty: 'Una investigación sólida no garantiza el resultado del video.', action: 'Registra la decisión con opciones, elección, razón e incertidumbres.', metric: 'Decisión registrada con resultado esperado definido antes de publicar.', reviewInDays: 7, view: 'research', researchId: r.id }));
  }
  for (const d of decisions) {
    const lab = labs.find(l => l.decisionId === d.id);
    if (d.status === 'propuesta' && !d.chosen) out.push(rec(`decision:elegir:${d.id}`, 2, `Completa la decisión «${d.title}»`, {
      evidence: [{ text: 'La decisión está en estado «propuesta» sin opción elegida.', provenance: 'observation', ref: d.id }], inference: 'Sin elección y razón explícitas, la revisión posterior no podrá aprender nada.',
      uncertainty: '—', action: 'Elige una opción, escribe la razón, las incertidumbres y quién la ejecuta.', metric: 'Decisión con opción elegida.', reviewInDays: 7, view: 'decisions' }));
    if (['decidida', 'en preparación'].includes(d.status) && !d.publishedVideoId && !lab) out.push(rec(`contenido:preparar:${d.id}`, 2, `Prepara el contenido de «${d.title}»`, {
      evidence: [{ text: 'La decisión no tiene ficha de contenido (títulos, miniatura, guion).', provenance: 'observation', ref: d.id }],
      inference: 'Revisar promesa, título, miniatura y guion antes de grabar evita incoherencias caras de corregir.', uncertainty: 'Los criterios del laboratorio son editoriales, no predicciones de CTR.',
      action: 'Crea la ficha desde la decisión y pasa la revisión de guion y la lista previa a la publicación.', metric: 'Ficha con lista de verificación completa.', reviewInDays: 14, view: 'content' }));
    if (d.publishedVideoId && !reports.some(r => (r.videos || []).some(v => v.videoId === d.publishedVideoId)) && !d.outcome?.reviewedAt) out.push(rec(`analitica:cubrir:${d.id}`, 2, `Obtén datos propios de «${d.title}»`, {
      evidence: [{ text: `El video ${d.publishedVideoId} no aparece en ningún informe propio.`, provenance: 'calculation', ref: d.id }],
      inference: 'Sin datos del propio video, la revisión de la decisión sólo podría ser una impresión.', uncertainty: 'Los primeros días no son representativos; respeta la fecha de revisión.',
      action: 'Después de la fecha de revisión, importa un CSV de Studio o consulta la API (OAuth) con ese periodo.', metric: 'El video aparece en un informe propio.', reviewInDays: Math.max(1, d.reviewDate ? Math.ceil((Date.parse(d.reviewDate) - Date.parse(today)) / 864e5) : 28), view: 'analytics' }));
    const rows = d.publishedVideoId ? reports.map(report => ({ report, row: (report.videos || []).find(v => v.videoId === d.publishedVideoId) })).filter(x => x.row) : [];
    if (rows.length && d.reviewDate && d.reviewDate <= today && !d.outcome?.reviewedAt) {
      const { report, row } = rows.sort((a, b) => String(b.report.periodEnd).localeCompare(String(a.report.periodEnd)))[0];
      const peers = (report.videos || []).filter(v => v.videoId !== d.publishedVideoId && /^[A-Za-z0-9_-]{11}$/.test(v.videoId) && typeof v.metrics?.views === 'number').map(v => v.metrics.views);
      const views = row.metrics?.views;
      const evidence = [{ text: `En «${report.title || 'informe'}» (${report.periodStart || '?'} – ${report.periodEnd || '?'}) el video tiene ${typeof views === 'number' ? `${views} vistas` : 'vistas sin dato'}.`, provenance: report.source === 'youtube-analytics-api' ? 'authorized' : 'imported', ref: report.id }];
      evidence.push(peers.length >= 3
        ? { text: `Mediana de los otros ${peers.length} videos del mismo informe: ${median(peers)} vistas.`, provenance: 'calculation', ref: report.id }
        : { text: `Sólo ${peers.length} otro(s) video(s) en el informe: no hay base para comparar dentro del canal.`, provenance: 'calculation' });
      out.push(rec(`resultado:comparar:${d.id}`, 1, `Compara el resultado de «${d.title}» con lo esperado`, {
        evidence, inference: d.expected ? `Lo esperado, definido antes de publicar, era: «${d.expected}». Compáralo con la evidencia.` : 'No se definió un resultado esperado antes de publicar; la revisión será menos informativa.',
        uncertainty: 'Videos con distinta antigüedad dentro del periodo no son directamente comparables; un solo video no establece un patrón.',
        action: 'Registra el veredicto (confirmada, refutada o no concluyente) con estos datos.', metric: 'Decisión revisada con veredicto.', reviewInDays: 3, view: 'decisions' }));
    } else if (d.reviewDate && d.reviewDate <= today && !d.outcome?.reviewedAt) out.push(rec(`decision:revisar:${d.id}`, 1, `Revisa la decisión «${d.title}»`, {
      evidence: [{ text: `La fecha de revisión (${d.reviewDate}) ya llegó.`, provenance: 'observation', ref: d.id }],
      inference: 'Comparar lo esperado con lo ocurrido es lo que convierte decisiones en aprendizaje.', uncertainty: 'Un solo video no confirma un patrón; registra «no concluyente» si procede.',
      action: 'Registra el veredicto con los datos de tus informes.', metric: 'Decisión revisada.', reviewInDays: 3, view: 'decisions' }));
  }
  for (const d of decisions.filter(x => x.outcome?.reviewedAt)) {
    if (decisions.some(x => x.id !== d.id && String(x.createdAt || '') > d.outcome.reviewedAt)) continue; // already acted on
    const verdictEvidence = [{ text: `Veredicto registrado el ${d.outcome.reviewedAt.slice(0, 10)}: ${d.outcome.verdict}. ${d.outcome.text || ''}`.trim(), provenance: 'verified', ref: d.id }];
    if (d.outcome.verdict === 'confirmada') out.push(rec(`resultado:repetir:${d.id}`, 2, `Repite con una sola variación lo que funcionó en «${d.title}»`, {
      evidence: verdictEvidence, inference: 'Si la hipótesis se confirmó, repetir el enfoque cambiando una sola variable permite distinguir qué funcionó.',
      uncertainty: 'Una confirmación con un solo video puede deberse a factores externos (fecha, tema de actualidad).', action: 'Abre una decisión nueva sobre la misma investigación cambiando sólo el formato, el título o el tema.', metric: 'Nueva decisión con la variación explícita.', reviewInDays: 14, view: 'decisions' }));
    else if (d.outcome.verdict === 'refutada') out.push(rec(`resultado:ajustar:${d.id}`, 2, `Ajusta la próxima decisión tras «${d.title}»`, {
      evidence: verdictEvidence, inference: 'La hipótesis no se sostuvo: conviene revisar si falló el tema, la promesa (título/miniatura) o la ejecución.',
      uncertainty: 'Sin más datos no se puede atribuir la causa con seguridad.', action: 'Registra una observación sobre la causa probable y abre una investigación o decisión que la ponga a prueba.', metric: 'Observación y nueva decisión registradas.', reviewInDays: 14, view: 'research' }));
    else out.push(rec(`resultado:aclarar:${d.id}`, 3, `Define una prueba más clara que «${d.title}»`, {
      evidence: verdictEvidence, inference: 'Un resultado no concluyente suele indicar un resultado esperado poco medible o datos insuficientes.',
      uncertainty: '—', action: 'En la próxima decisión, escribe un resultado esperado con métrica, periodo y referencia de comparación.', metric: 'Próxima decisión con resultado esperado medible.', reviewInDays: 14, view: 'decisions' }));
  }
  for (const g of activeGoals) {
    if (g.deadline < today) out.push(rec(`objetivo:cerrar:${g.id}`, 1, `Cierra el objetivo «${g.title}»`, {
      evidence: [{ text: `La fecha límite (${g.deadline}) ya pasó.`, provenance: 'observation', ref: g.id }], inference: 'Cerrar objetivos con su resultado evita perseguir metas caducadas.',
      uncertainty: '—', action: 'Indica si se cumplió, no se cumplió o se abandonó, y por qué.', metric: 'Objetivo cerrado con nota.', reviewInDays: 3, view: 'growth', goalId: g.id }));
    else if (GOAL_METRICS[g.metric]?.kind === 'resultado' && state.zeroPublications) out.push(rec(`objetivo:proceso:${g.id}`, 2, 'Acompaña el objetivo de resultado con uno de proceso', {
      evidence: [{ text: `El objetivo «${g.title}» mide ${GOAL_METRICS[g.metric].label.toLowerCase()} y no hay publicaciones.`, provenance: 'calculation', ref: g.id }],
      inference: 'Hasta publicar no habrá datos con los que diagnosticar un objetivo de resultado.', uncertainty: 'El resultado depende de factores externos.',
      action: 'Añade un objetivo de publicaciones investigadas con la misma fecha.', metric: 'Objetivo de proceso activo.', reviewInDays: 7, view: 'growth', goalId: g.id }));
  }
  const hidden = new Set(recommendations.filter(r => (r.status === 'descartada' && (!r.reviewDate || r.reviewDate > today)) || ((r.status === 'aceptada' || r.status === 'en decisión') && (!r.reviewDate || r.reviewDate > today))).map(r => r.key));
  return out.filter(r => !hidden.has(r.key)).sort((a, b) => a.priority - b.priority);
}
