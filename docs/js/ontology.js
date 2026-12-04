// VideoScope Ontology v2: a typed object layer over the local record store.
// v2 (2026-12-04): places as external keys ("geo:country:CO"), Hypothesis objects and "concerns" links.
// No IndexedDB migration is needed: existing records have no places, so their indexed refs do not change.
// Objects have a stable id, a declared type, typed properties, explicit links and a provenance class.
// External YouTube objects are referenced by stable keys ("yt:video:ID", "yt:channel:UC…") and are never
// copied into the store with their statistics (see PRODUCT.md, data contract).

export const ONTOLOGY_VERSION = 2;

/** Provenance classes. They are not interchangeable and the UI always labels them. */
export const PROVENANCE = {
  official: 'Dato oficial de YouTube (consultado en vivo)',
  authorized: 'Dato autorizado por el propietario (OAuth)',
  imported: 'Dato importado (archivo del propietario)',
  observation: 'Observación propia',
  calculation: 'Cálculo propio',
  estimate: 'Estimación',
  hypothesis: 'Hipótesis',
  ai: 'Sugerencia de IA',
  verified: 'Resultado comprobado',
  plan: 'Plan o decisión del usuario'
};

const VIDEO = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL = /^UC[A-Za-z0-9_-]{22}$/;
export const videoKey = id => (VIDEO.test(id || '') ? `yt:video:${id}` : null);
export const channelKey = id => (CHANNEL.test(id || '') ? `yt:channel:${id}` : null);
// Places: ISO 3166-1 alpha-2 countries, or Natural Earth units without an ISO code ("geo:area:CYN").
const PLACE_KEY = /^geo:(country:[A-Z]{2}|area:[A-Z0-9]{3})$/;
export const isPlaceKey = key => PLACE_KEY.test(String(key || ''));
export function parseExternalKey(key) {
  const m = /^yt:(video|channel):(.+)$/.exec(String(key || ''));
  if (m) return { kind: m[1], id: m[2] };
  const g = /^geo:(country|area):([A-Z0-9]{2,3})$/.exec(String(key || ''));
  return g && isPlaceKey(key) ? { kind: 'place', scheme: g[1], id: g[2] } : null;
}

const link = (type, target) => (target ? { type, target } : null);
const many = (type, list, fn) => (Array.isArray(list) ? list.map(x => link(type, fn(x))) : []);
/** Place associations (record.places = [{ key, relation, note, at, by }]); only valid place keys become links. */
const placeLinks = r => many('concerns', r.places, p => (isPlaceKey(p?.key) ? p.key : null));

/**
 * Object types. storage = record.type in IndexedDB. links(record) returns outgoing links.
 * persistence documents what may be stored and for how long.
 */
export const OBJECT_TYPES = {
  ChannelProfile: { storage: 'channel-profile', label: 'Perfil de canal', provenance: 'plan',
    properties: ['title', 'channelId', 'stage', 'niche', 'audience', 'language', 'cadence', 'hoursPerWeek', 'formats', 'notes'],
    links: r => [link('describes', channelKey(r.channelId))], persistence: 'Local, indefinida (datos del usuario).' },
  GrowthGoal: { storage: 'growth-goal', label: 'Objetivo de crecimiento', provenance: 'plan',
    properties: ['title', 'profileId', 'metric', 'target', 'baseline', 'startDate', 'deadline', 'status', 'resultNote'],
    links: r => [link('for', r.profileId)], persistence: 'Local, indefinida.' },
  Research: { storage: 'research', label: 'Investigación', provenance: 'observation',
    properties: ['title', 'terms', 'examples', 'channels', 'evidence', 'opportunity', 'proposal', 'status', 'goalId'],
    links: r => [link('serves', r.goalId), ...many('examines', r.examples, e => videoKey(e.videoId)), ...many('considers', r.channels, c => channelKey(c.channelId)), ...placeLinks(r)],
    persistence: 'Local. Sólo IDs de YouTube y notas propias; sin estadísticas.' },
  Recommendation: { storage: 'recommendation', label: 'Recomendación', provenance: 'calculation',
    properties: ['title', 'key', 'goalId', 'status', 'evidence', 'inference', 'uncertainty', 'action', 'metric', 'reviewDate', 'decisionId', 'taskId', 'reason'],
    links: r => [link('for', r.goalId), link('becameDecision', r.decisionId), link('createdTask', r.taskId), ...many('cites', r.evidence, e => (/^https?:/.test(e.ref || '') ? null : e.ref))],
    persistence: 'Local: sólo las aceptadas, convertidas en decisión o descartadas; las demás se recalculan.' },
  Decision: { storage: 'decision', label: 'Decisión', provenance: 'plan',
    properties: ['title', 'question', 'options', 'chosen', 'reason', 'uncertainties', 'owner', 'status', 'finding', 'hypothesis', 'expected', 'followUps', 'reviewDate', 'outcome'],
    links: r => [link('basedOn', r.researchId), link('serves', r.goalId), link('respondsTo', r.recommendationId), link('executedBy', r.workItemId), link('executedIn', r.projectRef),
      link('published', videoKey(r.publishedVideoId)), link('preparedIn', r.labId), link('tests', r.hypothesisId), ...many('cites', r.evidenceRefs, e => (e.kind === 'video' ? videoKey(e.ref) : e.objectId)), ...placeLinks(r)],
    persistence: 'Local, indefinida.' },
  ContentPlan: { storage: 'title-lab', label: 'Ficha de contenido (títulos, miniaturas, guion)', provenance: 'plan',
    properties: ['title', 'promise', 'keyTerm', 'variants', 'hypotheses', 'thumbnails', 'script', 'checklist'],
    links: r => [link('prepares', r.decisionId), link('basedOn', r.researchId)], persistence: 'Local; miniaturas propias hasta 6 por ficha.' },
  Hypothesis: { storage: 'hypothesis', label: 'Hipótesis editorial', provenance: 'hypothesis',
    properties: ['title', 'statement', 'rationale', 'falsifier', 'status', 'researchId', 'decisionId', 'places'],
    links: r => [link('basedOn', r.researchId), link('becameDecision', r.decisionId), ...placeLinks(r)], persistence: 'Local, indefinida. Es una suposición por comprobar, no un hecho.' },
  ContentProject: { storage: 'project', label: 'Proyecto', provenance: 'plan', properties: ['title', 'body'], links: r => placeLinks(r), persistence: 'Local.' },
  ActionTask: { storage: 'work-item', label: 'Tarea / pieza', provenance: 'plan', properties: ['title', 'kind', 'status', 'dueDate', 'body'],
    links: r => [link('partOf', r.projectId), link('from', r.recommendationId)], persistence: 'Local.' },
  Observation: { storage: 'editorial-note', label: 'Observación', provenance: 'observation', properties: ['title', 'body'], links: r => [link('about', r.researchId), ...placeLinks(r)], persistence: 'Local.' },
  ReferenceChannel: { storage: 'reference-channel', label: 'Canal de referencia', provenance: 'observation', properties: ['channelId', 'group', 'notes'],
    links: r => [link('tracks', channelKey(r.channelId))], persistence: 'Local. Sólo ID y notas; estadísticas en memoria.' },
  AnalyticsReport: { storage: 'analytics-import', label: 'Informe de analítica', provenance: r => (r.source === 'youtube-analytics-api' ? 'authorized' : 'imported'),
    properties: ['title', 'source', 'reportType', 'channelLabel', 'periodStart', 'periodEnd', 'metrics'],
    links: r => many('covers', (r.videos || []).slice(0, 500), v => videoKey(v.videoId)),
    persistence: 'CSV: local, hasta que el usuario lo borre. API: sólo si se guarda, 30 días máximo y borrado al desconectar.' },
  Source: { storage: 'source', label: 'Fuente documental', provenance: 'observation', properties: ['title', 'url', 'body'], links: r => [link('partOf', r.projectId)], persistence: 'Local.' },
  ActionLog: { storage: 'action-log', label: 'Registro de acción', provenance: 'plan', properties: ['action', 'actor', 'summary', 'at'], links: r => [link('affected', r.targetId)], persistence: 'Local; auditoría de acciones.' }
};

const BY_STORAGE = Object.fromEntries(Object.entries(OBJECT_TYPES).map(([name, def]) => [def.storage, { name, ...def }]));
export const typeOfRecord = record => BY_STORAGE[record?.type] || null;

export function linksOf(record) {
  const def = typeOfRecord(record);
  if (!def) return [];
  const seen = new Set();
  return def.links(record).filter(Boolean).filter(l => typeof l.target === 'string' && l.target && l.target !== record.id)
    .filter(l => { const k = `${l.type}|${l.target}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** Targets indexed for reverse lookups (multiEntry index "refs"). */
export const refsOf = record => [...new Set(linksOf(record).map(l => l.target))];

export function provenanceOf(record) {
  const def = typeOfRecord(record);
  if (!def) return null;
  return typeof def.provenance === 'function' ? def.provenance(record) : def.provenance;
}

export function describeObject(record) {
  const def = typeOfRecord(record);
  return { id: record.id, type: def?.name || record.type, label: def?.label || record.type, title: record.title || record.statement || record.channelId || record.id,
    provenance: provenanceOf(record), provenanceLabel: PROVENANCE[provenanceOf(record)] || '—', createdAt: record.createdAt, updatedAt: record.updatedAt };
}

/** Builds an in-memory graph: outgoing and incoming links for every stored object and external key. */
export function buildGraph(records) {
  const nodes = new Map(records.filter(typeOfRecord).map(r => [r.id, r]));
  const out = new Map(), inc = new Map();
  for (const r of nodes.values()) {
    for (const l of linksOf(r)) {
      if (!out.has(r.id)) out.set(r.id, []);
      out.get(r.id).push(l);
      if (!inc.has(l.target)) inc.set(l.target, []);
      inc.get(l.target).push({ type: l.type, source: r.id });
    }
  }
  return {
    nodes,
    outgoing: id => out.get(id) || [],
    incoming: id => inc.get(id) || [],
    /** Breadth-first neighbourhood, used for "why did we decide this?" chains. */
    neighbourhood(id, depth = 2) {
      const seen = new Set([id]); let frontier = [id];
      for (let d = 0; d < depth; d += 1) {
        const next = [];
        for (const n of frontier) for (const t of [...(out.get(n) || []).map(l => l.target), ...(inc.get(n) || []).map(l => l.source)]) if (!seen.has(t)) { seen.add(t); next.push(t); }
        frontier = next;
      }
      return [...seen];
    }
  };
}

export const LINK_LABELS = {
  describes: 'describe', for: 'para', serves: 'sirve al objetivo', examines: 'examina', considers: 'considera', cites: 'cita', basedOn: 'se basa en',
  respondsTo: 'responde a', executedBy: 'se ejecuta en', published: 'publicó', preparedIn: 'se preparó en', prepares: 'prepara', partOf: 'parte de',
  about: 'sobre', tracks: 'sigue', concerns: 'se refiere al lugar', tests: 'pone a prueba', covers: 'cubre', affected: 'afectó', becameDecision: 'se convirtió en', createdTask: 'creó la tarea', from: 'proviene de', executedIn: 'se ejecuta en el proyecto'
};
