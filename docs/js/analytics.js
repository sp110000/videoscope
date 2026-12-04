// Own-channel analytics from CSV files exported by the channel owner from YouTube Studio
// (Analytics → Advanced mode → Export → "Table data.csv"). Everything is processed locally.
//
// COMPATIBILITY: header aliases below follow YouTube Studio's documented export labels in English and
// Spanish. They have NOT yet been verified against a real exported file; the UI says so until one is.

export const FORMAT_STATUS = 'sin comprobar con un archivo real';

// kind: count (additive), hours (additive), seconds-avg (average, needs views), percent (ratio, needs denominator),
// date, id, text, duration (seconds of the video).
export const COLUMNS = {
  content: { kind: 'id', label: 'Contenido (ID de video)', aliases: ['content', 'contenido', 'video', 'video id', 'id del video'] },
  title: { kind: 'text', label: 'Título', aliases: ['video title', 'título del video', 'titulo del video', 'título del vídeo', 'title', 'título'] },
  publishedAt: { kind: 'date', label: 'Publicación', aliases: ['video publish time', 'hora de publicación del video', 'hora de publicación del vídeo', 'fecha de publicación', 'publish time'] },
  duration: { kind: 'duration', label: 'Duración (s)', aliases: ['duration', 'duración'] },
  views: { kind: 'count', label: 'Vistas', aliases: ['views', 'vistas', 'visualizaciones'] },
  watchHours: { kind: 'hours', label: 'Tiempo de reproducción (h)', aliases: ['watch time (hours)', 'tiempo de reproducción (horas)', 'tiempo de visualización (horas)'] },
  subscribers: { kind: 'count', label: 'Suscriptores (neto)', aliases: ['subscribers', 'suscriptores'] },
  subscribersGained: { kind: 'count', label: 'Suscriptores ganados', aliases: ['subscribers gained', 'suscriptores obtenidos', 'suscriptores ganados'] },
  subscribersLost: { kind: 'count', label: 'Suscriptores perdidos', aliases: ['subscribers lost', 'suscriptores perdidos'] },
  impressions: { kind: 'count', label: 'Impresiones', aliases: ['impressions', 'impresiones'] },
  ctr: { kind: 'percent', label: 'CTR de impresiones (%)', denominator: 'impressions', aliases: ['impressions click-through rate (%)', 'porcentaje de clics de las impresiones (%)', 'tasa de clics de las impresiones (%)'] },
  // Engaged views: denominator of average view duration (support.google.com/youtube/answer/12220281).
  // No header aliases until the exact Studio label is verified with a real export.
  engagedViews: { kind: 'count', label: 'Visualizaciones interesadas', aliases: [] },
  avgViewDuration: { kind: 'seconds-avg', label: 'Duración media de visualización', denominator: 'engagedViews', aliases: ['average view duration', 'duración media de visualización', 'duración promedio de visualización'] },
  avgPercentViewed: { kind: 'percent', label: 'Porcentaje medio visto (%)', denominator: null, aliases: ['average percentage viewed (%)', 'porcentaje medio visto (%)', 'porcentaje promedio visto (%)'] },
  likes: { kind: 'count', label: 'Me gusta', aliases: ['likes', 'me gusta'] },
  comments: { kind: 'count', label: 'Comentarios', aliases: ['comments added', 'comments', 'comentarios añadidos', 'comentarios agregados', 'comentarios'] },
  shares: { kind: 'count', label: 'Veces compartido', aliases: ['shares', 'veces compartido', 'compartidos'] },
  uniqueViewers: { kind: 'count', label: 'Usuarios únicos', aliases: ['unique viewers', 'usuarios únicos', 'espectadores únicos'], nonAdditive: true }
};

const normalize = text => String(text || '').replace(/^﻿/, '').trim().toLocaleLowerCase('es').replace(/\s+/g, ' ');

/** RFC 4180 CSV parser; detects ',' or ';' from the header line. */
export function parseCsv(text) {
  const source = String(text).replace(/^﻿/, '');
  const firstLine = source.split(/\r?\n/, 1)[0] || '';
  const delimiter = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delimiter) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      if (row.some(cell => cell !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (quoted) throw new Error('El CSV tiene comillas sin cerrar.');
  row.push(field);
  if (row.some(cell => cell !== '')) rows.push(row);
  return { delimiter, rows };
}

/**
 * Parses a number written by Studio. Empty or placeholder → null (missing), never 0.
 * With ';' as delimiter the decimal separator is ',' (European/Latin locale export); otherwise '.'.
 */
export function parseNumber(raw, decimalComma = false) {
  const value = String(raw ?? '').trim().replace(/%$/, '').trim();
  if (value === '' || value === '—' || value === '-' || value === '–') return null;
  let text = value.replace(/[\s\u00a0]/g, '');
  text = decimalComma ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  return Number(text);
}

/** "H:MM:SS" / "M:SS" / plain seconds → seconds; empty → null. */
export function parseDuration(raw, decimalComma = false) {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  if (/^\d+(:\d{1,2}){1,2}$/.test(value)) return value.split(':').map(Number).reduce((acc, part) => acc * 60 + part, 0);
  return parseNumber(value, decimalComma);
}

export function detectPeriodFromFileName(name) {
  const match = /(\d{4}-\d{2}-\d{2})[ _]+(\d{4}-\d{2}-\d{2})/.exec(String(name || ''));
  return match ? { start: match[1], end: match[2] } : null;
}

export async function fingerprint(text) {
  const bytes = new TextEncoder().encode(String(text).replace(/\r\n/g, '\n').trim());
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Validates headers and splits video rows from the Studio "Total" row. Returns a preview; nothing is saved. */
export function analyzeStudioCsv(text) {
  const { rows, delimiter } = parseCsv(text);
  if (rows.length < 2) throw new Error('El archivo no contiene filas de datos.');
  const headers = rows[0].map(h => h.replace(/^﻿/, '').trim());
  const mapping = [];
  const unknown = [];
  const seen = new Set();
  headers.forEach((header, index) => {
    const key = Object.keys(COLUMNS).find(name => COLUMNS[name].aliases.includes(normalize(header)));
    if (key && !seen.has(key)) { mapping.push({ key, index, header }); seen.add(key); }
    else unknown.push(header);
  });
  if (!seen.has('content')) throw new Error('Falta la columna «Content/Contenido» con el ID de cada video. Exporta la «Tabla» de Analytics en modo avanzado.');
  const metrics = mapping.filter(m => !['id', 'text', 'date'].includes(COLUMNS[m.key].kind)).map(m => m.key);
  if (!metrics.some(key => key !== 'duration')) throw new Error('No se reconoció ninguna métrica en las columnas del archivo.');
  const videos = [];
  let totals = null;
  const issues = [];
  const ids = new Set();
  for (let r = 1; r < rows.length; r += 1) {
    const cells = rows[r];
    const record = { metrics: {} };
    for (const { key, index } of mapping) {
      const raw = cells[index] ?? '';
      const kind = COLUMNS[key].kind;
      if (kind === 'id') record.videoId = raw.trim();
      else if (kind === 'text') record.title = raw.trim().slice(0, 300);
      else if (kind === 'date') record.publishedAt = raw.trim();
      else if (kind === 'duration' || kind === 'seconds-avg') record.metrics[key] = parseDuration(raw, delimiter === ';');
      else record.metrics[key] = parseNumber(raw, delimiter === ';');
    }
    if (/^(total|totales)$/i.test(record.videoId || '')) { totals = record.metrics; continue; }
    if (!record.videoId) { issues.push(`Fila ${r + 1}: sin ID de contenido; se omite.`); continue; }
    if (ids.has(record.videoId)) { issues.push(`Fila ${r + 1}: ID repetido ${record.videoId}; se omite.`); continue; }
    ids.add(record.videoId);
    videos.push(record);
  }
  return { delimiter, headers, recognized: mapping.map(m => ({ key: m.key, header: m.header })), unknown, metrics, videos, totals, issues };
}

/**
 * Period-level value of a metric. Uses Studio's own Total row when present (official), otherwise a
 * documented own calculation only when it is valid: sums for additive counts; weighted averages only
 * when every row has its denominator. Returns { value, method } or { value: null, reason }.
 */
export function periodValue(dataset, key) {
  const def = COLUMNS[key];
  if (dataset.totals && dataset.totals[key] !== null && dataset.totals[key] !== undefined) {
    return { value: dataset.totals[key], method: 'Fila «Total» del archivo (YouTube Studio)' };
  }
  const rows = dataset.videos;
  const values = rows.map(row => row.metrics[key]);
  if (!values.length || values.every(v => v === null || v === undefined)) return { value: null, reason: 'Sin datos en el archivo' };
  if (def.nonAdditive) return { value: null, reason: 'No es sumable entre videos (un usuario puede ver varios); usa la fila Total de Studio' };
  if (def.kind === 'count' || def.kind === 'hours') {
    const missing = values.filter(v => v === null || v === undefined).length;
    if (missing) return { value: null, reason: `${missing} filas sin dato; una suma sería incompleta` };
    return { value: values.reduce((a, b) => a + b, 0), method: 'Suma de filas de videos (cálculo propio)' };
  }
  if ((def.kind === 'percent' || def.kind === 'seconds-avg') && def.denominator) {
    let num = 0, den = 0;
    if (!dataset.metrics?.includes(def.denominator) && !rows.some(row => row.metrics[def.denominator] !== undefined)) {
      return { value: null, reason: `No agregable con las columnas disponibles (falta ${COLUMNS[def.denominator].label})` };
    }
    for (const row of rows) {
      const v = row.metrics[key], d = row.metrics[def.denominator];
      if (v === null || v === undefined || d === null || d === undefined) return { value: null, reason: `No agregable con las columnas disponibles (falta ${COLUMNS[def.denominator].label} en alguna fila)` };
      num += v * d; den += d;
    }
    if (!den) return { value: null, reason: `${COLUMNS[def.denominator].label} suma 0` };
    return { value: num / den, method: `Media ponderada por ${COLUMNS[def.denominator].label} (cálculo propio)` };
  }
  return { value: null, reason: 'No agregable sin el denominador adecuado; no se promedian porcentajes' };
}

/** Compares two imported periods. Only metrics present in both and validly aggregable are compared. */
export function comparePeriods(a, b) {
  const problems = [];
  if (!a.periodStart || !a.periodEnd || !b.periodStart || !b.periodEnd) problems.push('Indica el periodo (inicio y fin) de ambas importaciones.');
  if (a.id === b.id) problems.push('Elige dos importaciones distintas.');
  if (!problems.length && !(a.periodEnd < b.periodStart || b.periodEnd < a.periodStart)) problems.push('Los periodos se solapan; la comparación contaría días dos veces.');
  if (problems.length) return { comparable: false, problems, rows: [] };
  const [early, late] = a.periodStart <= b.periodStart ? [a, b] : [b, a];
  const days = d => Math.round((Date.parse(`${d.periodEnd}T00:00:00Z`) - Date.parse(`${d.periodStart}T00:00:00Z`)) / 86400000) + 1;
  const notes = [];
  if (days(early) !== days(late)) notes.push(`Los periodos tienen distinta duración (${days(early)} y ${days(late)} días): los totales no son directamente comparables.`);
  const shared = early.metrics.filter(key => late.metrics.includes(key) && key !== 'duration');
  const onlyOne = [...early.metrics, ...late.metrics].filter(key => !(early.metrics.includes(key) && late.metrics.includes(key)));
  if (onlyOne.length) notes.push(`Métricas presentes sólo en un archivo, no comparadas: ${[...new Set(onlyOne)].map(k => COLUMNS[k].label).join(', ')}.`);
  const rows = shared.map(key => {
    const before = periodValue(early, key), after = periodValue(late, key);
    const change = before.value !== null && after.value !== null ? after.value - before.value : null;
    const relative = change !== null && before.value ? change / before.value : null;
    return { key, label: COLUMNS[key].label, kind: COLUMNS[key].kind, before, after, change, relative,
      unit: COLUMNS[key].kind === 'percent' ? 'puntos porcentuales' : '' };
  });
  return { comparable: true, problems: [], notes, early, late, rows };
}
