// Launch plan for the first three videos, derived from records that already exist (decisions, their projects and
// publication sheets). It stores nothing of its own: each step is "done" only when the record that proves it exists.
// Pure module (tested in Node).

export const LAUNCH_SIZE = 3;

const blank = v => !String(v ?? '').trim();

/** The steps of one video, in order. `view` is the area where the step is done. */
export function launchSteps(decision, labs = [], today = '') {
  const lab = labs.find(l => l.decisionId === decision.id) || null;
  const chosen = (lab?.variants || []).find(v => v.chosen) || null;
  const review = decision.outcome?.reviewedAt ? 'hecha' : decision.reviewDate ? (today && decision.reviewDate <= today ? 'vencida' : 'programada') : '';
  return [
    { id: 'hypothesis', label: 'Hipótesis con resultado esperado', done: !blank(decision.hypothesis || decision.finding) && !blank(decision.expected),
      detail: blank(decision.expected) ? 'Escribe en la decisión qué resultado esperas y cómo lo medirás.' : `Esperado: ${decision.expected}`, view: 'decisions' },
    { id: 'decided', label: 'Decisión confirmada', done: decision.status !== 'propuesta', detail: decision.status === 'propuesta' ? 'Confirma la decisión (opción elegida y razón).' : `Estado: ${decision.status}`, view: 'decisions' },
    { id: 'project', label: 'Proyecto con tareas', done: !blank(decision.projectRef), detail: blank(decision.projectRef) ? 'Convierte la decisión en proyecto.' : 'Proyecto creado.', view: 'decisions' },
    { id: 'sheet', label: 'Ficha de publicación con título elegido', done: Boolean(lab && chosen),
      detail: !lab ? 'Crea la ficha de publicación desde el Laboratorio.' : chosen ? `Título: ${chosen.text}` : 'Elige una variante de título en la ficha.', view: 'content' },
    { id: 'published', label: 'Publicado y registrado', done: !blank(decision.publishedVideoId),
      detail: blank(decision.publishedVideoId) ? 'Al publicar, registra el ID del video en la decisión.' : `Video ${decision.publishedVideoId}`, view: 'decisions' },
    { id: 'review', label: 'Revisión con resultado', done: review === 'hecha',
      detail: review === 'hecha' ? `Veredicto: ${decision.outcome.verdict}` : review === 'vencida' ? `Revisión pendiente desde ${decision.reviewDate}.` : review === 'programada' ? `Revisión el ${decision.reviewDate}.` : 'La fecha se fija al publicar (28 días después si no pusiste otra).',
      due: review === 'vencida', view: 'decisions' }
  ];
}

/**
 * The first three videos: confirmed decisions in the order they were created (a published one keeps its place).
 * Proposed decisions are listed apart as candidates; nothing is ranked or scored.
 */
export function launchPlan({ decisions = [], labs = [] } = {}, today = '') {
  const byDate = [...decisions].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  const chosen = byDate.filter(d => d.status !== 'propuesta').slice(0, LAUNCH_SIZE);
  const slots = chosen.map(d => {
    const steps = launchSteps(d, labs, today);
    const next = steps.find(s => !s.done) || null;
    return { decisionId: d.id, title: d.title, steps, done: steps.filter(s => s.done).length, next };
  });
  const candidates = byDate.filter(d => d.status === 'propuesta').slice(0, 5).map(d => ({ decisionId: d.id, title: d.title }));
  return { slots, empty: LAUNCH_SIZE - slots.length, candidates };
}
