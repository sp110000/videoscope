export const BACKUP_FORMAT = 'videoscope-workspace';
export const BACKUP_VERSION = 1;
export const ENCRYPTED_BACKUP_FORMAT = 'videoscope-workspace-encrypted';
export const ENCRYPTED_BACKUP_VERSION = 1;
export const MAX_BACKUP_FILE_BYTES = 32 * 1024 * 1024;
// PBKDF2-HMAC-SHA256 work factor recommended by the OWASP Password Storage Cheat Sheet (consulted 2026-12-04).
// Web Crypto offers no Argon2id. Version 1 of the encrypted envelope was never exposed with another value.
export const PBKDF2_ITERATIONS = 600_000;
export const MIN_PASSPHRASE_LENGTH = 12;
// An encrypted backup is the Base64 of up to 32 MB plus the GCM tag, wrapped in a small JSON envelope.
export const MAX_ENCRYPTED_FILE_BYTES = Math.ceil((MAX_BACKUP_FILE_BYTES + 16) / 3) * 4 + 1024;
const ENCRYPTED_HEAD = /^\s*\{\s*"format"\s*:\s*"videoscope-workspace-encrypted"/;

/** Problem with a new passphrase typed twice for an encrypted backup, or null. VideoScope never stores it. */
export function passphraseProblem(pass, again) {
  if (typeof pass !== 'string' || pass.length < MIN_PASSPHRASE_LENGTH) return `La frase de contraseña necesita al menos ${MIN_PASSPHRASE_LENGTH} caracteres. Una frase de varias palabras es más fácil de recordar.`;
  if (pass !== again) return 'Las dos frases no coinciden.';
  return null;
}
const MAX_RECORDS = 2000;
const MAX_TEXT = 10000;
const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;
const TYPES = new Set(['project', 'work-item', 'source', 'document', 'editorial-note', 'news-source', 'editorial-item', 'reference-channel', 'analytics-import', 'research', 'decision', 'title-lab', 'channel-profile', 'growth-goal', 'recommendation', 'action-log', 'hypothesis']);
const FIELDS = {
  project: ['id', 'type', 'title', 'body', 'places', 'createdAt', 'updatedAt'],
  'work-item': ['id', 'type', 'kind', 'title', 'body', 'status', 'dueDate', 'projectId', 'projectName', 'recommendationId', 'createdAt', 'updatedAt'],
  source: ['id', 'type', 'subtype', 'title', 'url', 'body', 'category', 'country', 'language', 'active', 'projectId', 'projectName', 'createdAt', 'updatedAt'],
  document: ['id', 'type', 'title', 'fileName', 'mimeType', 'blobBase64', 'projectId', 'projectName', 'createdAt', 'updatedAt'],
  'editorial-note': ['id', 'type', 'title', 'body', 'places', 'createdAt', 'updatedAt'],
  hypothesis: ['id', 'type', 'title', 'statement', 'rationale', 'falsifier', 'status', 'researchId', 'decisionId', 'places', 'createdAt', 'updatedAt'],
  'news-source': ['id', 'type', 'title', 'url', 'category', 'country', 'language', 'projectId', 'projectName', 'active', 'createdAt', 'updatedAt'],
  research: ['id', 'type', 'title', 'terms', 'examples', 'channels', 'evidence', 'opportunity', 'proposal', 'status', 'goalId', 'places', 'createdAt', 'updatedAt'],
  decision: ['id', 'type', 'title', 'status', 'question', 'options', 'chosen', 'reason', 'uncertainties', 'owner', 'followUps', 'goalId', 'recommendationId', 'projectRef', 'decidedAt', 'finding', 'hypothesis', 'expected', 'researchId', 'evidenceRefs', 'workItemId', 'publishedVideoId', 'publishedAt', 'reviewDate', 'outcome', 'hypothesisId', 'places', 'createdAt', 'updatedAt'],
  'title-lab': ['id', 'type', 'title', 'promise', 'keyTerm', 'promiseConfirmed', 'variants', 'hypotheses', 'thumbnails', 'script', 'checklist', 'decisionId', 'researchId', 'studioTest', 'createdAt', 'updatedAt'],
  'channel-profile': ['id', 'type', 'title', 'channelId', 'stage', 'niche', 'audience', 'language', 'cadence', 'hoursPerWeek', 'formats', 'notes', 'createdAt', 'updatedAt'],
  'growth-goal': ['id', 'type', 'title', 'profileId', 'metric', 'target', 'baseline', 'startDate', 'deadline', 'status', 'resultNote', 'closedAt', 'createdAt', 'updatedAt'],
  recommendation: ['id', 'type', 'title', 'key', 'goalId', 'status', 'reason', 'evidence', 'inference', 'uncertainty', 'action', 'metric', 'reviewDate', 'taskId', 'decisionId', 'createdAt', 'updatedAt'],
  'action-log': ['id', 'type', 'title', 'action', 'actor', 'approvedBy', 'proposalId', 'summary', 'targetId', 'at', 'createdAt', 'updatedAt'],
  'analytics-import': ['id', 'type', 'source', 'reportType', 'layout', 'contents', 'channelLabel', 'parseOptions', 'days', 'title', 'fileName', 'fingerprint', 'importedAt', 'periodStart', 'periodEnd', 'recognized', 'metrics', 'videos', 'countries', 'totals', 'createdAt', 'updatedAt'],
  'reference-channel': ['id', 'type', 'channelId', 'title', 'group', 'notes', 'createdAt', 'updatedAt'],
  'editorial-item': ['id', 'type', 'title', 'canonicalUrl', 'sourceName', 'category', 'country', 'language', 'published', 'projectId', 'projectName', 'notes', 'selectedForEmission', 'readState', 'createdAt', 'updatedAt']
};
const WORK_KINDS = new Set(['idea', 'script', 'task', 'calendar']);
const WORK_STATUSES = new Set(['Idea', 'Investigación', 'Guion', 'Grabación', 'Edición', 'Revisión', 'Publicación']);

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assertText(value, label, max = MAX_TEXT, optional = true) {
  if (optional && value === undefined) return;
  if (typeof value !== 'string' || value.length > max) throw new Error(`${label} no es válido o supera ${max} caracteres.`);
}

function assertDate(value, label, optional = true) {
  if (optional && value === undefined) return;
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error(`${label} no contiene una fecha válida.`);
}

function encodeBase64(bytes) {
  let binary = '';
  const step = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += step) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + step, bytes.length)));
  }
  return btoa(binary);
}

function decodeBase64(value) {
  if (typeof value !== 'string' || value.length > Math.ceil(MAX_DOCUMENT_BYTES * 4 / 3) + 8 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error('El documento contiene datos Base64 inválidos o supera 15 MB.');
  }
  const binary = atob(value);
  if (binary.length > MAX_DOCUMENT_BYTES) throw new Error('Cada documento importado debe ocupar como máximo 15 MB.');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function toBackupRecord(record) {
  if (!isObject(record) || !TYPES.has(record.type)) return null;
  const allowed = new Set(FIELDS[record.type]);
  const result = Object.fromEntries(Object.entries(record).filter(([key]) => allowed.has(key)));
  if (record.type === 'document') {
    if (!(record.blob instanceof Blob)) throw new Error(`No se pudo leer el archivo local “${record.title || ''}”.`);
    if (record.blob.size > MAX_DOCUMENT_BYTES) throw new Error('Un documento supera el límite de 15 MB.');
    result.blobBase64 = encodeBase64(new Uint8Array(await record.blob.arrayBuffer()));
  }
  return result;
}

// Shape checks for structured records: every nested value must be a short string, boolean, null or a listed object.
const str = max => v => v === undefined || v === null || (typeof v === 'string' && v.length <= max);
const list = (max, item) => v => v === undefined || (Array.isArray(v) && v.length <= max && v.every(x => isObject(x) && Object.entries(item).every(([k, check]) => check(x[k])) && Object.keys(x).every(k => k in item)));
const obj = shape => v => v === undefined || v === null || (isObject(v) && Object.keys(v).every(k => k in shape) && Object.entries(shape).every(([k, check]) => check(v[k])));
const bool = v => v === undefined || v === null || typeof v === 'boolean';
const VIDEO = v => v === undefined || v === '' || (typeof v === 'string' && /^[A-Za-z0-9_-]{11}$/.test(v));
const DATE = v => v === undefined || v === '' || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v));
const NUM = (min, max) => v => v === undefined || v === null || (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max);
const ONE_OF = values => v => v === undefined || values.includes(v);
const ISO = v => v === undefined || v === '' || (typeof v === 'string' && v.length <= 64 && Number.isFinite(Date.parse(v)));
const CHANNEL_ID = v => v === undefined || v === '' || (typeof v === 'string' && /^UC[A-Za-z0-9_-]{22}$/.test(v));
const STRUCTURED = {
  research: { terms: list(200, { text: str(80), origin: str(20) }), examples: list(500, { videoId: VIDEO, stance: str(10), note: str(300), views: list(20, { at: ISO, views: NUM(0, 1e13) }) }),
    channels: list(200, { channelId: v => typeof v === 'string' && /^UC[A-Za-z0-9_-]{22}$/.test(v), note: str(300) }),
    evidence: list(500, { id: str(64), text: str(500), stance: str(10), ref: str(300) }), opportunity: str(3000), proposal: obj({ title: str(150), angle: str(2000), format: str(30) }), status: str(20) },
  decision: { status: ONE_OF(['propuesta', 'decidida', 'en preparación', 'publicada', 'revisada']), question: str(300), options: list(10, { id: str(64), text: str(300) }), chosen: str(64), reason: str(2000),
    uncertainties: str(2000), owner: str(120), followUps: list(30, { id: str(64), text: str(300), done: bool }), goalId: str(64), recommendationId: str(64), projectRef: str(64), decidedAt: ISO, finding: str(2000), hypothesis: str(2000), expected: str(1000), researchId: str(64), evidenceRefs: list(100, { kind: str(20), label: str(300), ref: str(300) }),
    workItemId: str(64), publishedVideoId: VIDEO, publishedAt: DATE, reviewDate: DATE, outcome: obj({ verdict: str(20), text: str(2000), reviewedAt: str(64) }) },
  'title-lab': { script: str(50000), checklist: v => v === undefined || (isObject(v) && Object.keys(v).length <= 20 && Object.entries(v).every(([k, x]) => k.length <= 40 && typeof x === 'boolean')), decisionId: str(64), researchId: str(64), promise: str(1000), keyTerm: str(80), promiseConfirmed: bool, variants: list(100, { id: str(64), text: str(150), origin: str(10), note: str(300), result: str(300), chosen: bool }),
    hypotheses: list(100, { id: str(64), text: str(500), outcome: str(300) }),
    studioTest: obj({ status: ONE_OF(['preparada', 'en curso', 'terminada']), variantIds: v => v === undefined || (Array.isArray(v) && v.length >= 2 && v.length <= 3 && v.every(x => typeof x === 'string' && x.length <= 64)),
      videoId: VIDEO, startedAt: DATE, endedAt: DATE, outcome: ONE_OF(['', 'ganadora', 'preferida', 'diferencia mínima', 'sin conclusión']), winnerId: str(64),
      shares: list(3, { variantId: str(64), share: NUM(0, 100) }), note: str(1000) }),
    thumbnails: list(6, { id: str(64), name: str(60), result: str(300), dataUrl: v => typeof v === 'string' && v.length <= 1600000 && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v) }) }
};
const PLACES = list(30, { key: v => typeof v === 'string' && /^geo:(country:[A-Z]{2}|area:[A-Z0-9]{3})$/.test(v), relation: ONE_OF(['tema']), note: v => typeof v === 'string' && v.trim().length >= 3 && v.length <= 500, at: ISO, by: ONE_OF(['usuario', 'asistente-ia']),
  // 0.38.0: optional pin of the association on a Natural Earth city, with its own justification and source.
  pin: obj({ city: v => Number.isSafeInteger(v) && v > 0, name: v => typeof v === 'string' && v.trim().length > 0 && v.length <= 80, lon: v => typeof v === 'number' && Math.abs(v) <= 180, lat: v => typeof v === 'number' && Math.abs(v) <= 90,
    note: v => typeof v === 'string' && v.trim().length >= 3 && v.length <= 500, source: v => typeof v === 'string' && v.trim().length >= 3 && v.length <= 300, at: ISO, by: ONE_OF(['usuario', 'asistente-ia']) }) });
Object.assign(STRUCTURED, {
  research: { ...STRUCTURED.research, goalId: str(64), places: PLACES },
  decision: { ...STRUCTURED.decision, hypothesisId: str(64), places: PLACES },
  'editorial-note': { places: PLACES },
  project: { places: PLACES },
  hypothesis: { statement: str(1000), rationale: str(3000), falsifier: str(1000), status: ONE_OF(['abierta', 'en decisión', 'confirmada', 'refutada']), researchId: str(64), decisionId: str(64), places: PLACES },
  'channel-profile': { channelId: CHANNEL_ID, stage: ONE_OF(['sin-publicaciones', 'primeros-videos', 'en-crecimiento', 'consolidado']), niche: str(300), audience: str(500), language: str(40),
    cadence: NUM(0, 60), hoursPerWeek: NUM(0, 100), formats: str(20), notes: str(2000) },
  'growth-goal': { profileId: str(64), metric: ONE_OF(['publicaciones', 'investigaciones', 'revisiones', 'views', 'subscribersGained', 'watchHours']), target: NUM(0, 1e12), baseline: NUM(0, 1e12),
    startDate: DATE, deadline: DATE, status: ONE_OF(['activa', 'cumplida', 'no cumplida', 'abandonada']), resultNote: str(2000), closedAt: ISO },
  recommendation: { key: str(200), goalId: str(64), status: ONE_OF(['aceptada', 'en decisión', 'descartada']), reason: str(500), evidence: list(20, { text: str(500), provenance: str(20), ref: str(300) }),
    inference: str(1000), uncertainty: str(1000), action: str(500), metric: str(500), reviewDate: DATE, taskId: str(64), decisionId: str(64) },
  'action-log': { action: str(60), actor: ONE_OF(['usuario', 'asistente-ia', 'sistema']), approvedBy: str(20), proposalId: str(20), summary: str(300), targetId: str(128), at: ISO },
  'work-item': { recommendationId: str(64) }
});
function validateStructured(record, shape) {
  for (const [key, check] of Object.entries(shape)) if (!check(record[key])) throw new Error(`Un registro «${record.type}» tiene el campo «${key}» con un formato no válido; se canceló la restauración.`);
}

const ANALYTICS_KEYS = new Set(['duration', 'views', 'engagedViews', 'watchHours', 'subscribers', 'subscribersGained', 'subscribersLost', 'impressions', 'ctr', 'avgViewDuration', 'avgPercentViewed', 'likes', 'comments', 'shares', 'uniqueViewers']);
function validMetricMap(map) {
  return isObject(map) && Object.entries(map).every(([k, v]) => ANALYTICS_KEYS.has(k) && (v === null || (typeof v === 'number' && Number.isFinite(v))));
}
function validateAnalyticsImport(record) {
  const bad = () => { throw new Error('Una importación de analítica no es válida; se canceló la restauración.'); };
  assertText(record.fileName, 'El nombre del archivo', 255, false);
  if (!/^[0-9a-f]{64}$/.test(record.fingerprint || '')) bad();
  assertDate(record.importedAt, 'La fecha de importación', false);
  for (const d of [record.periodStart, record.periodEnd]) if (d !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(d || '')) bad();
  if (!Array.isArray(record.metrics) || !record.metrics.every(k => ANALYTICS_KEYS.has(k))) bad();
  if (!Array.isArray(record.recognized) || record.recognized.length > 100) bad();
  if (record.source !== undefined && !['studio-csv', 'youtube-analytics-api'].includes(record.source)) bad();
  if (record.reportType !== undefined && !['video', 'daily', 'country'].includes(record.reportType)) bad();
  if (record.countries !== undefined) {
    if (!Array.isArray(record.countries) || record.countries.length > 300) bad();
    for (const c of record.countries) if (!isObject(c) || !/^[A-Z]{2}$/.test(c.country || '') || !validMetricMap(c.metrics) || Object.keys(c).some(k => !['country', 'metrics'].includes(k))) bad();
  }
  assertText(record.channelLabel, 'El canal', 160);
  if (record.parseOptions !== undefined && (!isObject(record.parseOptions) || Object.values(record.parseOptions).some(v => typeof v !== 'string' || v.length > 10))) bad();
  if (record.days !== undefined) {
    if (!Array.isArray(record.days) || record.days.length > 4000) bad();
    for (const d of record.days) if (!isObject(d) || !/^\d{4}-\d{2}-\d{2}$/.test(d.date || '') || !validMetricMap(d.metrics)) bad();
  }
  if (record.layout !== undefined && !['table', 'content-daily', 'channel-daily'].includes(record.layout)) bad();
  if (!Array.isArray(record.videos) || record.videos.length > 20000) bad();
  if (record.contents !== undefined && (!Array.isArray(record.contents) || record.contents.length > 500)) bad();
  for (const v of [...record.videos, ...(record.contents || [])]) {
    if (!isObject(v) || typeof v.videoId !== 'string' || v.videoId.length > 64 || !validMetricMap(v.metrics)) bad();
    if (v.title !== undefined && (typeof v.title !== 'string' || v.title.length > 300)) bad();
    if (v.publishedAt !== undefined && (typeof v.publishedAt !== 'string' || v.publishedAt.length > 64)) bad();
  }
  if (record.totals !== null && !validMetricMap(record.totals)) bad();
}

/**
 * Checks one analytics import before it is saved, with the same rules a restore applies, so a saved
 * report can always be restored. Returns a message, or null when it is valid.
 */
export function analyticsImportProblem(record) {
  if (!isObject(record) || record.type !== 'analytics-import') return 'El informe no es válido.';
  if (Object.keys(record).some(key => !FIELDS['analytics-import'].includes(key))) return 'El informe contiene campos que no se guardan.';
  try {
    assertText(record.title, 'El título', 500, false);
    validateAnalyticsImport(record);
    return null;
  } catch { return 'El informe no tiene el formato que VideoScope guarda y puede restaurar.'; }
}

export async function createBackup(records, exportedAt = new Date().toISOString()) {
  if (!Array.isArray(records) || records.length > MAX_RECORDS) throw new Error(`El respaldo admite hasta ${MAX_RECORDS} registros.`);
  const clean = (await Promise.all(records.map(toBackupRecord))).filter(Boolean);
  const bundle = { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt, records: clean };
  const json = JSON.stringify(bundle, null, 2);
  if (new Blob([json]).size > MAX_BACKUP_FILE_BYTES) throw new Error('El respaldo supera 32 MB. Exporta algunos documentos por separado y vuelve a intentarlo.');
  return json;
}

export function validateBackup(bundle) {
  if (!isObject(bundle) || bundle.format !== BACKUP_FORMAT || bundle.version !== BACKUP_VERSION || !Array.isArray(bundle.records)) {
    throw new Error('No se reconoce el formato de respaldo de VideoScope o la versión no es compatible.');
  }
  if (Object.keys(bundle).some(key => !['format', 'version', 'exportedAt', 'records'].includes(key))) {
    throw new Error('El respaldo contiene campos inesperados.');
  }
  assertDate(bundle.exportedAt, 'La fecha de exportación', false);
  if (bundle.records.length > MAX_RECORDS) throw new Error(`El respaldo supera el límite de ${MAX_RECORDS} registros.`);
  const ids = new Set();
  const records = bundle.records.map(record => {
    if (!isObject(record) || !TYPES.has(record.type)) throw new Error('El respaldo incluye un tipo de registro no permitido.');
    if (Object.keys(record).some(key => !FIELDS[record.type].includes(key))) throw new Error('El respaldo contiene campos no admitidos; se canceló la restauración.');
    assertText(record.id, 'El identificador', 128, false);
    if (!record.id.trim() || ids.has(record.id)) throw new Error('El respaldo incluye identificadores vacíos o duplicados.');
    ids.add(record.id);
    assertText(record.title, 'El título', 500, false);
    assertText(record.body, 'El contenido', MAX_TEXT);
    assertText(record.createdAt, 'La fecha de creación', 64);
    assertText(record.updatedAt, 'La fecha de actualización', 64);
    assertText(record.projectId, 'El ID del proyecto', 128);
    assertText(record.projectName, 'El nombre del proyecto', 500);
    if (record.createdAt !== undefined) assertDate(record.createdAt, 'La fecha de creación');
    if (record.updatedAt !== undefined) assertDate(record.updatedAt, 'La fecha de actualización');
    if (record.type === 'work-item') {
      assertText(record.kind, 'El tipo de elemento', 30, false);
      assertText(record.status, 'El estado', 40, false);
      if (!WORK_KINDS.has(record.kind) || !WORK_STATUSES.has(record.status)) throw new Error('El respaldo incluye un tipo o estado de producción no reconocido.');
      assertText(record.dueDate, 'La fecha prevista', 32);
      if (record.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(record.dueDate)) throw new Error('La fecha prevista debe usar YYYY-MM-DD.');
    }
    if ((record.type === 'source' && record.subtype !== 'news') && record.url) {
      let url;
      try { url = new URL(record.url); } catch { throw new Error('Una referencia contiene una URL inválida.'); }
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Una referencia debe usar HTTPS sin credenciales.');
    }
    if ((record.type === 'source' && record.subtype === 'news') || record.type === 'news-source' || record.type === 'editorial-item') {
      const value = record.type === 'editorial-item' ? record.canonicalUrl : record.url;
      let url;
      try { url = new URL(value); } catch { throw new Error('Una fuente o ficha contiene una URL inválida.'); }
      if (url.protocol !== 'https:' || url.username || url.password || (record.type !== 'editorial-item' && (url.search || url.hash))) throw new Error('Las fuentes RSS deben usar HTTPS sin credenciales, parámetros o fragmentos; las referencias editoriales deben usar HTTPS.');
      for (const key of ['category', 'country', 'language', 'sourceName', 'projectName', 'notes', 'published']) assertText(record[key], `El campo ${key}`, key === 'notes' ? 3000 : 500);
      if ((record.type === 'news-source' || record.type === 'source') && record.active !== undefined && typeof record.active !== 'boolean') throw new Error('El estado de la fuente debe ser activo o pausado.');
      if (record.type === 'editorial-item') {
        if (record.readState !== 'read' && record.readState !== 'unread') throw new Error('El estado de lectura de la ficha no es válido.');
        if (record.selectedForEmission !== undefined && typeof record.selectedForEmission !== 'boolean') throw new Error('La selección para emisión no es válida.');
      }
    }
    if (record.type === 'analytics-import') validateAnalyticsImport(record);
    if (STRUCTURED[record.type]) validateStructured(record, STRUCTURED[record.type]);
    if (record.type === 'reference-channel') {
      if (!/^UC[A-Za-z0-9_-]{22}$/.test(record.channelId || '')) throw new Error('Un canal de referencia tiene un ID no válido.');
      assertText(record.group, 'El grupo', 80);
      assertText(record.notes, 'La nota', 2000);
    }
    if (record.type === 'document') {
      assertText(record.fileName, 'El nombre del archivo', 255, false);
      assertText(record.mimeType, 'El tipo MIME', 150);
      const bytes = decodeBase64(record.blobBase64);
      record.blob = new Blob([bytes], { type: record.mimeType || 'application/octet-stream' });
      delete record.blobBase64;
    }
    return record;
  });
  const projectIds = new Set(records.filter(record => record.type === 'project').map(record => record.id));
  if (records.some(record => record.projectId && !projectIds.has(record.projectId))) {
    throw new Error('El respaldo referencia un proyecto que no está incluido. Se canceló la restauración.');
  }
  return records;
}

export async function encryptBackup(plaintext, passphrase, cryptoApi = globalThis.crypto) {
  if (typeof plaintext !== 'string' || new TextEncoder().encode(plaintext).byteLength > MAX_BACKUP_FILE_BYTES) throw new Error('El respaldo supera 32 MB o no contiene texto válido.');
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LENGTH) throw new Error(`Usa una frase de contraseña de al menos ${MIN_PASSPHRASE_LENGTH} caracteres.`);
  if (!cryptoApi?.subtle) throw new Error('Este navegador no ofrece Web Crypto seguro; usa el respaldo JSON normal.');
  const salt = cryptoApi.getRandomValues(new Uint8Array(16));
  const iv = cryptoApi.getRandomValues(new Uint8Array(12));
  const material = await cryptoApi.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await cryptoApi.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ciphertext = await cryptoApi.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext));
  const toBase64 = bytes => {
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
    return btoa(binary);
  };
  return JSON.stringify({ format: ENCRYPTED_BACKUP_FORMAT, version: ENCRYPTED_BACKUP_VERSION, kdf: 'PBKDF2-SHA-256', iterations: PBKDF2_ITERATIONS, cipher: 'AES-256-GCM', salt: toBase64(salt), iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ciphertext)) });
}

export async function decryptBackup(envelope, passphrase, cryptoApi = globalThis.crypto) {
  if (!isObject(envelope) || envelope.format !== ENCRYPTED_BACKUP_FORMAT || envelope.version !== ENCRYPTED_BACKUP_VERSION || envelope.kdf !== 'PBKDF2-SHA-256' || envelope.iterations !== PBKDF2_ITERATIONS || envelope.cipher !== 'AES-256-GCM' || Object.keys(envelope).some(key => !['format', 'version', 'kdf', 'iterations', 'cipher', 'salt', 'iv', 'ciphertext'].includes(key))) throw new Error('El archivo cifrado no tiene un formato admitido.');
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LENGTH) throw new Error(`La frase de contraseña tiene al menos ${MIN_PASSPHRASE_LENGTH} caracteres.`);
  if (!cryptoApi?.subtle) throw new Error('Este navegador no ofrece Web Crypto seguro.');
  const decode = (value, exact) => {
    if (typeof value !== 'string' || value.length > Math.ceil((MAX_BACKUP_FILE_BYTES + 64) * 4 / 3) || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) throw new Error('El archivo cifrado contiene datos inválidos.');
    const binary = atob(value);
    if (exact && binary.length !== exact) throw new Error('El archivo cifrado contiene parámetros inválidos.');
    return Uint8Array.from(binary, char => char.charCodeAt(0));
  };
  const salt = decode(envelope.salt, 16); const iv = decode(envelope.iv, 12); const ciphertext = decode(envelope.ciphertext);
  if (ciphertext.length < 16 || ciphertext.length > MAX_BACKUP_FILE_BYTES + 16) throw new Error('El respaldo cifrado supera el límite permitido.');
  let plaintext;
  try {
    const material = await cryptoApi.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    const key = await cryptoApi.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: envelope.iterations, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    plaintext = new TextDecoder('utf-8', { fatal: true }).decode(await cryptoApi.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext));
  } catch {
    // AES-GCM cannot tell a wrong passphrase from a modified file: both fail the authentication tag.
    throw new Error('No se pudo descifrar el respaldo: la frase no es correcta o el archivo se modificó o está incompleto.');
  }
  if (new TextEncoder().encode(plaintext).byteLength > MAX_BACKUP_FILE_BYTES) throw new Error('El respaldo descifrado supera 32 MB.');
  let bundle;
  try { bundle = JSON.parse(plaintext); } catch { throw new Error('El respaldo descifrado no contiene JSON válido.'); }
  // Once decrypted, the backup goes through exactly the same validation as an unencrypted one.
  return validateBackup(bundle);
}

/**
 * Reads a backup file, encrypted or not, and returns its validated records. An encrypted file needs its
 * passphrase; without one this throws an error whose `code` is 'passphrase-required'.
 */
export async function readBackupFile(file, passphrase = '') {
  if (!file) throw new Error('Selecciona un archivo JSON de respaldo.');
  const tooBig = () => new Error('El archivo supera el límite de 32 MB.');
  if (file.size > MAX_ENCRYPTED_FILE_BYTES) throw tooBig();
  // Only an encrypted envelope (which encryptBackup writes with the format first) may exceed 32 MB.
  if (file.size > MAX_BACKUP_FILE_BYTES && !ENCRYPTED_HEAD.test(await file.slice(0, 120).text())) throw tooBig();
  let bundle;
  try { bundle = JSON.parse(await file.text()); }
  catch { throw new Error('El archivo no contiene JSON válido.'); }
  if (isObject(bundle) && bundle.format === ENCRYPTED_BACKUP_FORMAT) {
    if (!passphrase) throw Object.assign(new Error('Este respaldo está cifrado: escribe su frase de contraseña y vuelve a intentarlo.'), { code: 'passphrase-required' });
    return { records: await decryptBackup(bundle, passphrase), encrypted: true };
  }
  if (file.size > MAX_BACKUP_FILE_BYTES) throw tooBig();
  return { records: validateBackup(bundle), encrypted: false };
}

export async function parseBackupFile(file) {
  return (await readBackupFile(file)).records;
}
