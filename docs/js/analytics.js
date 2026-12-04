// Own-channel analytics from CSV files exported by the channel owner from YouTube Studio
// (Analytics → Advanced mode → Export → "Table data.csv"). Everything is processed locally.
//
// COMPATIBILITY (see PRODUCT.md, «Formato de exportación de Studio: evidencia»): the structure handled here matches
// a public English sample of the three files (Table data / Chart data / Totals, no licence, origin not verifiable)
// and the documentation of an MIT-licensed third-party importer. It has NOT been checked against an original
// export downloaded by the channel owner; the UI says so until one is.

export const FORMAT_STATUS = 'encabezados y estructura contrastados con una exportación original en español de un canal sin datos (2026-12-04); valores aún sin contrastar';

// kind: count (additive), hours (additive), seconds-avg (average, needs views), percent (ratio, needs denominator),
// date, id, text, duration (seconds of the video).
export const COLUMNS = {
  day: { kind: 'day', label: 'Fecha (serie diaria)', aliases: ['date', 'fecha', 'día', 'dia', 'day'] },
  // «Área geográfica»: header seen in the owner's original export (es, 2026-12-04). Its values have not been seen yet
  // (the channel had no views): only ISO codes and exact Spanish country names are accepted; anything else is reported.
  country: { kind: 'place', label: 'Área geográfica (país)', aliases: ['área geográfica'] },
  content: { kind: 'id', label: 'Contenido (ID de video)', aliases: ['content', 'contenido', 'video', 'video id', 'id del video'] },
  title: { kind: 'text', label: 'Título', aliases: ['video title', 'título del video', 'titulo del video', 'título del vídeo', 'title', 'título'] },
  publishedAt: { kind: 'date', label: 'Publicación', aliases: ['video publish time', 'hora de publicación del video', 'hora de publicación del vídeo', 'fecha de publicación', 'publish time'] },
  duration: { kind: 'duration', label: 'Duración (s)', aliases: ['duration', 'duración'] },
  views: { kind: 'count', label: 'Vistas', aliases: ['views', 'vistas', 'visualizaciones'] },
  watchHours: { kind: 'hours', label: 'Tiempo de reproducción (h)', aliases: ['watch time (hours)', 'tiempo de reproducción (horas)', 'tiempo de visualización (horas)'] },
  subscribers: { kind: 'count', label: 'Suscriptores (neto)', aliases: ['subscribers', 'suscriptores'] },
  subscribersGained: { kind: 'count', label: 'Suscriptores ganados', aliases: ['subscribers gained', 'suscriptores obtenidos', 'suscriptores ganados'] },
  subscribersLost: { kind: 'count', label: 'Suscriptores perdidos', aliases: ['subscribers lost', 'suscriptores perdidos'] },
  impressions: { kind: 'count', label: 'Impresiones', aliases: ['impressions', 'impresiones', 'impresiones de la miniatura'] },
  ctr: { kind: 'percent', label: 'CTR de impresiones (%)', denominator: 'impressions', aliases: ['impressions click-through rate (%)', 'porcentaje de clics de las impresiones (%)', 'tasa de clics de las impresiones (%)', 'porcentaje de clics de las miniaturas (%)'] },
  // Engaged views: denominator of average view duration (support.google.com/youtube/answer/12220281).
  // No header aliases until the exact Studio label is verified with a real export.
  engagedViews: { kind: 'count', label: 'Visualizaciones interesadas', aliases: [] },
  avgViewDuration: { kind: 'seconds-avg', label: 'Duración media de visualización', denominator: 'engagedViews', aliases: ['average view duration', 'duración media de visualización', 'duración promedio de visualización', 'duración media de las visualizaciones'] },
  avgPercentViewed: { kind: 'percent', label: 'Porcentaje medio visto (%)', denominator: null, aliases: ['average percentage viewed (%)', 'porcentaje medio visto (%)', 'porcentaje promedio visto (%)'] },
  likes: { kind: 'count', label: 'Me gusta', aliases: ['likes', 'me gusta'] },
  comments: { kind: 'count', label: 'Comentarios', aliases: ['comments added', 'comments', 'comentarios añadidos', 'comentarios agregados', 'comentarios'] },
  shares: { kind: 'count', label: 'Veces compartido', aliases: ['shares', 'veces compartido', 'compartidos'] },
  uniqueViewers: { kind: 'count', label: 'Usuarios únicos', aliases: ['unique viewers', 'usuarios únicos', 'espectadores únicos'], nonAdditive: true }
};

const normalize = text => String(text || '').replace(/^\uFEFF/, '').trim().toLocaleLowerCase('es').replace(/\s+/g, ' ');

/** RFC 4180 CSV parser; detects ',' or ';' from the header line. */
export function detectDelimiter(text) {
  const firstLine = String(text).replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] || '';
  const counts = [',', ';', '\t'].map(d => [d, firstLine.split(d).length - 1]).sort((a, b) => b[1] - a[1]);
  return counts[0][1] ? counts[0][0] : ',';
}

export function parseCsv(text, forcedDelimiter) {
  const source = String(text).replace(/^\uFEFF/, '');
  const delimiter = [',', ';', '\t'].includes(forcedDelimiter) ? forcedDelimiter : detectDelimiter(source);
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

/** True when a CSV has a header line and no data rows: Studio exports files like that when the period has no data. */
export function isHeaderOnly(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  return lines.length === 1;
}

/**
 * Period of a Studio export from its name. Observed in an original export of the owner (2026-12-04, es): the folder
 * «… 2026-11-06_2026-12-04 …» held daily series from 2026-11-06 to 2026-12-03, so the second date is the day after
 * the last day of data. Prefer the dates inside the files whenever they exist.
 */
export function studioNamePeriod(name) {
  const p = detectPeriodFromFileName(name);
  if (!p) return null;
  const end = new Date(`${p.end}T00:00:00Z`); end.setUTCDate(end.getUTCDate() - 1);
  const last = end.toISOString().slice(0, 10);
  return last >= p.start ? { start: p.start, end: last } : null;
}

export async function fingerprint(text) {
  const bytes = new TextEncoder().encode(String(text).replace(/\r\n/g, '\n').trim());
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export const METRIC_KEYS = Object.keys(COLUMNS).filter(key => !['id', 'text', 'date', 'day', 'place'].includes(COLUMNS[key].kind));

/** Parses a calendar date in the chosen format to YYYY-MM-DD; null if invalid. */
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/** English month name or 3-letter abbreviation ("Mar", "March", "Sept.") → 1..12; null otherwise. */
function monthNumber(token) {
  const t = String(token).toLowerCase().replace(/\.$/, '');
  const index = MONTHS.findIndex(name => name === t || name.slice(0, 3) === t || (t === 'sept' && name === 'september'));
  return index < 0 ? null : index + 1;
}

export function parseDay(raw, format = 'iso') {
  const value = String(raw ?? '').trim();
  let y, m, d, match;
  if (format === 'iso' && (match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(value))) [, y, m, d] = match;
  else if (format === 'dmy' && (match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value))) [, d, m, y] = match;
  else if (format === 'mdy' && (match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value))) [, m, d, y] = match;
  // "Mar 18, 2025": the publish-time shape of the public sample and of the third-party documentation (an English month
  // even under Spanish headers). Parsed explicitly: Date.parse of free text differs between browsers.
  else if (format === 'text' && (match = /^([A-Za-z]{3,9}\.?)\s+(\d{1,2}),?\s+(\d{4})$/.exec(value)) && monthNumber(match[1])) [y, m, d] = [match[3], monthNumber(match[1]), match[2]];
  else return null;
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const check = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(check.getTime()) && check.toISOString().slice(0, 10) === iso ? iso : null;
}

/** Decimal separator guess: ';' files use ','; otherwise '.' unless only comma-decimals appear (tab files). */
export function detectDecimal(rows, delimiter) {
  if (delimiter === ';') return ',';
  if (delimiter === ',') return '.';
  const sample = rows.slice(1, 50).flat();
  return sample.some(v => /^\s*-?\d+,\d{1,2}\s*%?\s*$/.test(v)) && !sample.some(v => /^\s*-?\d+\.\d+\s*%?\s*$/.test(v)) ? ',' : '.';
}

export function detectDateFormat(values) {
  const sample = values.map(v => String(v || '').trim()).filter(Boolean).slice(0, 60);
  if (!sample.length || sample.every(v => /^\d{4}-\d{1,2}-\d{1,2}/.test(v))) return 'iso';
  const parts = sample.filter(v => /^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/.test(v)).map(v => v.split(/[/.-]/).map(Number));
  if (parts.some(p => p[0] > 12)) return 'dmy';
  if (parts.some(p => p[1] > 12)) return 'mdy';
  if (sample.some(v => /[A-Za-z]{3}/.test(v))) return 'text';
  return parts.length ? 'dmy' : 'iso';
}

const MAX_CONTENTS = 500;
const isAdditive = key => ['count', 'hours'].includes(COLUMNS[key].kind) && !COLUMNS[key].nonAdditive;
// Sums of decimal hours accumulate binary rounding noise (0.1 + 0.2); six decimals are far below Studio's precision.
const round = value => Math.round(value * 1e6) / 1e6;

let COUNTRY_NAMES = null;
/** ISO 3166-1 alpha-2 code for an exact code or an exact Spanish country name (Intl, case and accents ignored); null otherwise. */
export function countryCode(value) {
  const v = String(value || '').trim();
  if (/^[A-Z]{2}$/.test(v)) return v;
  if (!COUNTRY_NAMES) {
    COUNTRY_NAMES = new Map();
    const names = new Intl.DisplayNames(['es'], { type: 'region' });
    const fold = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    for (let a = 65; a <= 90; a += 1) for (let b = 65; b <= 90; b += 1) {
      const code = String.fromCharCode(a, b), name = names.of(code);
      if (name && name !== code && !['EU', 'EZ', 'UN', 'QO', 'XA', 'XB', 'ZZ'].includes(code)) COUNTRY_NAMES.set(fold(name), code);
    }
    COUNTRY_NAMES.fold = fold;
  }
  return COUNTRY_NAMES.get(COUNTRY_NAMES.fold(v)) || null;
}

function autoMapping(headers) {
  const used = new Set();
  return headers.map(header => {
    const key = Object.keys(COLUMNS).find(name => !used.has(name) && COLUMNS[name].aliases.includes(normalize(header)));
    if (key) used.add(key);
    return key || 'ignore';
  });
}

function parseCell(key, raw, opts) {
  const kind = COLUMNS[key].kind;
  const comma = opts.decimal === ',';
  if (kind === 'seconds-avg' || kind === 'duration') {
    if (/:/.test(String(raw))) return parseDuration(raw, comma);
    const n = parseNumber(raw, comma);
    return n === null ? null : n * ({ seconds: 1, minutes: 60, hours: 3600 }[opts.durationUnit] || 1);
  }
  if (kind === 'hours') {
    const n = parseNumber(raw, comma);
    return n === null ? null : n * ({ hours: 1, minutes: 1 / 60 }[opts.watchUnit] || 1);
  }
  return parseNumber(raw, comma);
}

/**
 * Validates and interprets a Studio export (table by video or daily series). Options override the
 * delimiter, decimal separator, date format, units and the column mapping (array aligned with headers:
 * metric key or 'ignore'). Nothing is saved here; the result is a preview.
 */
export function analyzeStudioCsv(text, options = {}) {
  const delimiter = [',', ';', '\t'].includes(options.delimiter) ? options.delimiter : detectDelimiter(text);
  const { rows } = parseCsv(text, delimiter);
  if (rows.length < 2) throw new Error('El archivo no contiene filas de datos.');
  const headers = rows[0].map(h => h.replace(/^﻿/, '').trim());
  const auto = autoMapping(headers);
  const mapping = headers.map((_, i) => {
    const chosen = options.mapping?.[i];
    return chosen === 'ignore' || COLUMNS[chosen] ? chosen : auto[i];
  });
  const dupes = mapping.filter((k, i) => k !== 'ignore' && mapping.indexOf(k) !== i);
  if (dupes.length) throw new Error(`Varias columnas asignadas a «${COLUMNS[dupes[0]].label}». Asigna cada métrica una sola vez.`);
  const decimal = options.decimal === ',' || options.decimal === '.' ? options.decimal : detectDecimal(rows, delimiter);
  const dayIndex = mapping.indexOf('day');
  const contentIndex = mapping.indexOf('content');
  const countryIndex = mapping.indexOf('country');
  const reportType = dayIndex >= 0 ? 'daily' : contentIndex >= 0 ? 'video' : countryIndex >= 0 ? 'country' : null;
  // Layout of the file within a Studio export: per-video table, per-content daily series («Chart data») or channel
  // daily series («Totals»). Inferred from the columns, never from the file name.
  const layout = dayIndex >= 0 ? (contentIndex >= 0 ? 'content-daily' : 'channel-daily') : 'table';
  if (!reportType) throw new Error('Falta una columna de fecha (serie diaria), de «Content/Contenido» (tabla por video) o de «Área geográfica» (tabla por país). Asígnala manualmente si el encabezado no se reconoció.');
  const dateColumn = dayIndex >= 0 ? dayIndex : mapping.indexOf('publishedAt');
  const dateFormat = ['iso', 'dmy', 'mdy', 'text'].includes(options.dateFormat) ? options.dateFormat
    : detectDateFormat(dateColumn >= 0 ? rows.slice(1).map(r => r[dateColumn]).filter(v => !/^total/i.test(v || '')) : []);
  // In daily files the chosen format applies to the day column; publish times keep their own shape («Mar 18, 2025»).
  const publishIndex = mapping.indexOf('publishedAt');
  const publishFormat = publishIndex < 0 || publishIndex === dateColumn ? dateFormat : detectDateFormat(rows.slice(1).map(r => r[publishIndex]));
  const opts = { decimal, durationUnit: options.durationUnit || 'seconds', watchUnit: options.watchUnit || 'hours' };
  const metrics = mapping.filter(k => k !== 'ignore' && METRIC_KEYS.includes(k));
  if (!metrics.some(key => key !== 'duration')) throw new Error('No hay ninguna métrica asignada. Asigna al menos una columna a una métrica.');
  // Daily rows that also carry a content ID (one row per video and day) are aggregated per day.
  const longFormat = reportType === 'daily' && contentIndex >= 0;
  const out = [];
  const contents = new Map();
  let totals = null;
  const issues = [];
  const seen = new Set();
  const stats = Object.fromEntries(metrics.map(k => [k, { filled: 0, parsed: 0, outOfRange: 0 }]));
  for (let r = 1; r < rows.length; r += 1) {
    const cells = rows[r];
    const record = { metrics: {} };
    let rawDay = '', rawPlace = '';
    mapping.forEach((key, index) => {
      if (key === 'ignore') return;
      const raw = cells[index] ?? '';
      const kind = COLUMNS[key].kind;
      if (kind === 'id') record.videoId = raw.trim().slice(0, 64);
      else if (kind === 'text') record.title = raw.trim().slice(0, 300);
      else if (kind === 'date') { const v = parseDay(raw, publishFormat) || raw.trim().slice(0, 64); if (v) record.publishedAt = v; }
      else if (kind === 'day') rawDay = raw.trim();
      else if (kind === 'place') rawPlace = raw.trim();
      else {
        const value = parseCell(key, raw, opts);
        record.metrics[key] = value;
        if (String(raw).trim() !== '') stats[key].filled += 1;
        if (value !== null) stats[key].parsed += 1;
        if (value !== null && ((kind === 'percent' && (value < 0 || value > 100)) || (kind !== 'percent' && value < 0 && key !== 'subscribers'))) stats[key].outOfRange += 1;
      }
    });
    const label = reportType === 'daily' ? rawDay : reportType === 'country' ? rawPlace : record.videoId;
    if (/^(total|totales)$/i.test(label || '')) { totals = record.metrics; continue; }
    if (reportType === 'country') {
      const code = countryCode(rawPlace);
      if (!code) { issues.push(`Fila ${r + 1}: «${rawPlace.slice(0, 60)}» no es un código ISO ni un nombre de país reconocido; se omite (no se adivina).`); continue; }
      if (seen.has(code)) { issues.push(`Fila ${r + 1}: país repetido ${code}; se omite.`); continue; }
      seen.add(code);
      out.push({ country: code, metrics: record.metrics });
      continue;
    }
    if (reportType === 'daily') {
      const date = parseDay(rawDay, dateFormat);
      if (!date) { issues.push(`Fila ${r + 1}: fecha «${rawDay}» no interpretable con el formato elegido; se omite.`); continue; }
      if (longFormat) {
        const k = `${date}|${record.videoId || ''}`;
        if (seen.has(k)) { issues.push(`Fila ${r + 1}: fecha y contenido repetidos; se omite.`); continue; }
        seen.add(k);
        let day = out.find(d => d.date === date);
        if (!day) { day = { date, metrics: {}, parts: 0 }; out.push(day); }
        day.parts += 1;
        let content = record.videoId ? contents.get(record.videoId) : null;
        if (record.videoId && !content && contents.size < MAX_CONTENTS) {
          content = { videoId: record.videoId, metrics: {} };
          contents.set(record.videoId, content);
        }
        if (content) {
          if (record.title && !content.title) content.title = record.title;
          if (record.publishedAt && !content.publishedAt) content.publishedAt = record.publishedAt;
          if (record.metrics.duration !== undefined && content.metrics.duration === undefined) content.metrics.duration = record.metrics.duration;
        }
        for (const key of metrics) {
          if (key === 'duration') continue;
          const v = record.metrics[key];
          const additive = isAdditive(key);
          // Per-video rows are summed into a day (and into a content's period) only for additive counts with every value present.
          if (!additive) day.metrics[key] = null;
          else if (v === null || day.metrics[key] === null) day.metrics[key] = null;
          else day.metrics[key] = (day.metrics[key] ?? 0) + v;
          if (!content) continue;
          if (!additive || v === null || content.metrics[key] === null) content.metrics[key] = null;
          else content.metrics[key] = (content.metrics[key] ?? 0) + v;
        }
        continue;
      }
      if (seen.has(date)) { issues.push(`Fila ${r + 1}: fecha repetida ${date}; se omite.`); continue; }
      seen.add(date);
      out.push({ date, metrics: record.metrics });
    } else {
      if (!record.videoId) { issues.push(`Fila ${r + 1}: sin ID de contenido; se omite.`); continue; }
      if (seen.has(record.videoId)) { issues.push(`Fila ${r + 1}: ID repetido ${record.videoId}; se omite.`); continue; }
      seen.add(record.videoId);
      out.push(record);
    }
  }
  const columnChecks = metrics.map(key => {
    const st = stats[key];
    const unparsed = st.filled - st.parsed;
    const verdict = st.filled && unparsed / st.filled > 0.2 ? 'error' : unparsed || st.outOfRange ? 'warning' : 'ok';
    return { key, ...st, unparsed, verdict };
  });
  const bad = columnChecks.find(c => c.verdict === 'error');
  if (bad) issues.unshift(`La columna asignada a «${COLUMNS[bad.key].label}» tiene ${bad.unparsed} de ${bad.filled} valores no numéricos: revisa la asignación, el separador decimal o la unidad.`);
  if (reportType === 'daily') out.sort((a, b) => a.date.localeCompare(b.date));
  if (longFormat) {
    for (const d of out) delete d.parts;
    for (const c of contents.values()) for (const key of Object.keys(c.metrics)) if (typeof c.metrics[key] === 'number') c.metrics[key] = round(c.metrics[key]);
    for (const d of out) for (const key of Object.keys(d.metrics)) if (typeof d.metrics[key] === 'number') d.metrics[key] = round(d.metrics[key]);
    const dropped = metrics.filter(k => k !== 'duration' && !isAdditive(k));
    issues.push(`Serie por contenido y día: ${contents.size} contenido(s). Cada día suma sólo esos contenidos (recuentos); no es el total del canal.${dropped.length ? ` No agregables por día sin denominador: ${dropped.map(k => COLUMNS[k].label).join(', ')}.` : ''}`);
    if (contents.size >= MAX_CONTENTS) issues.push(`Se conservan los totales de los primeros ${MAX_CONTENTS} contenidos.`);
  }
  return {
    reportType, layout, longFormat, delimiter, decimal, dateFormat, durationUnit: opts.durationUnit, watchUnit: opts.watchUnit, headers, mapping,
    recognized: mapping.map((key, i) => key === 'ignore' ? null : { key, header: headers[i] }).filter(Boolean),
    unknown: headers.filter((_, i) => mapping[i] === 'ignore'),
    metrics, videos: reportType === 'video' ? out : [], countries: reportType === 'country' ? out : [], days: reportType === 'daily' ? out : [], contents: [...contents.values()],
    dataPeriod: reportType === 'daily' && out.length ? { start: out[0].date, end: out[out.length - 1].date, count: out.length } : null,
    totals, issues, columnChecks, blocking: Boolean(bad)
  };
}

/**
 * Period-level value of a metric. Uses Studio's own Total row when present (official), otherwise a
 * documented own calculation only when it is valid: sums for additive counts; weighted averages only
 * when every row has its denominator. Returns { value, method } or { value: null, reason }.
 */
export function periodValue(dataset, key) {
  const def = COLUMNS[key];
  if (def.kind === 'duration') return { value: null, reason: 'Es la duración de cada video, no una métrica del periodo' };
  if (dataset.totals && dataset.totals[key] !== null && dataset.totals[key] !== undefined) {
    return { value: dataset.totals[key], method: 'Fila «Total» del archivo (YouTube Studio)' };
  }
  const rows = dataset.reportType === 'daily' ? (dataset.days || []) : (dataset.videos || []);
  const values = rows.map(row => row.metrics[key]);
  if (!values.length || values.every(v => v === null || v === undefined)) return { value: null, reason: 'Sin datos en el archivo' };
  if (def.nonAdditive) return { value: null, reason: 'No es sumable entre filas (una misma persona puede aparecer en varias); usa la fila Total de Studio' };
  if (def.kind === 'count' || def.kind === 'hours') {
    const missing = values.filter(v => v === null || v === undefined).length;
    if (missing) return { value: null, reason: `${missing} filas sin dato; una suma sería incompleta` };
    const method = dataset.layout === 'content-daily'
      ? `Suma de los ${(dataset.contents || []).length} contenidos del archivo, no del canal (cálculo propio)`
      : dataset.reportType === 'daily' ? 'Suma de días (cálculo propio)' : 'Suma de filas de videos (cálculo propio)';
    return { value: round(values.reduce((a, b) => a + b, 0)), method };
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

/**
 * Per-video table with Studio's Total row: what the listed rows add up to next to the Total, for every additive
 * metric complete in all rows. In the public sample they differ (views 248 829 in the rows vs 265 246 in Total);
 * the period figures always come from the Total row, and this only makes the gap visible.
 */
export function rowsVersusTotal(dataset) {
  if (dataset.reportType !== 'video' || !dataset.totals) return [];
  return (dataset.metrics || []).filter(key => key !== 'duration' && isAdditive(key) && typeof dataset.totals[key] === 'number').map(key => {
    const values = (dataset.videos || []).map(v => v.metrics[key]);
    if (!values.length || values.some(v => v === null || v === undefined)) return null;
    const rows = round(values.reduce((a, b) => a + b, 0)), total = dataset.totals[key];
    return { key, label: COLUMNS[key].label, rows, total, difference: round(total - rows), share: total ? rows / total : null };
  }).filter(Boolean);
}

const fmt = value => value.toLocaleString('es-CO', { maximumFractionDigits: 3 });
const sumDays = (days, key) => {
  const values = days.map(d => d.metrics[key]);
  return !values.length || values.some(v => v === null || v === undefined) ? null : round(values.reduce((a, b) => a + b, 0));
};
// Counts must match exactly; decimal hours may differ by the rounding of each value (three decimals in the sample).
const agrees = (key, a, b, n) => Math.abs(a - b) <= (COLUMNS[key].kind === 'hours' ? 0.0005 * Math.max(1, n) : 0) + 1e-9;

/**
 * Cross-checks the files of ONE Studio export analysed together (parts: [{ fileName, analysis }]). Coincidences show
 * the files are coherent with each other; they do not prove that the files are an unmodified original export.
 * Returns the period deduced from the daily files (the per-video table carries no dates), problems that block saving
 * them together, and the checks performed.
 */
export function crossCheckExport(parts) {
  const problems = [], checks = [];
  const of = layout => parts.filter(p => p.analysis.layout === layout);
  for (const layout of ['table', 'content-daily', 'channel-daily']) {
    if (of(layout).length > 1) problems.push(`Hay ${of(layout).length} archivos del mismo tipo (${of(layout).map(p => p.fileName).join(', ')}): elige los archivos de una sola exportación.`);
  }
  const dailies = [...of('content-daily'), ...of('channel-daily')].filter(p => p.analysis.dataPeriod);
  let period = null;
  if (dailies.length) {
    const [first] = dailies;
    const differs = dailies.find(p => p.analysis.dataPeriod.start !== first.analysis.dataPeriod.start || p.analysis.dataPeriod.end !== first.analysis.dataPeriod.end);
    if (differs) problems.push(`Las series cubren periodos distintos (${first.fileName}: ${first.analysis.dataPeriod.start} a ${first.analysis.dataPeriod.end}; ${differs.fileName}: ${differs.analysis.dataPeriod.start} a ${differs.analysis.dataPeriod.end}): no parecen de la misma exportación.`);
    else period = { start: first.analysis.dataPeriod.start, end: first.analysis.dataPeriod.end };
  }
  const table = of('table')[0], channel = of('channel-daily')[0], content = of('content-daily')[0];
  if (table?.analysis.totals && channel) {
    for (const key of channel.analysis.metrics.filter(k => isAdditive(k) && typeof table.analysis.totals[k] === 'number')) {
      const sum = sumDays(channel.analysis.days, key), total = table.analysis.totals[key];
      if (sum === null) { checks.push({ ok: null, text: `${COLUMNS[key].label}: ${channel.fileName} tiene días sin dato; no se puede sumar.` }); continue; }
      const ok = agrees(key, sum, total, channel.analysis.days.length);
      checks.push({ ok, text: `${COLUMNS[key].label}: la suma diaria de ${channel.fileName} (${fmt(sum)}) ${ok ? 'coincide con' : 'no coincide con'} la fila Total de ${table.fileName} (${fmt(total)}).` });
    }
  }
  if (table && content) {
    const rows = new Map(table.analysis.videos.map(v => [v.videoId, v]));
    for (const key of content.analysis.metrics.filter(k => isAdditive(k) && table.analysis.metrics.includes(k))) {
      let same = 0, differ = 0, absent = 0, incomplete = 0;
      for (const c of content.analysis.contents) {
        const row = rows.get(c.videoId);
        if (!row) absent += 1;
        else if (typeof c.metrics[key] !== 'number' || typeof row.metrics[key] !== 'number') incomplete += 1;
        else if (agrees(key, c.metrics[key], row.metrics[key], content.analysis.days.length)) same += 1;
        else differ += 1;
      }
      const n = content.analysis.contents.length;
      checks.push({ ok: differ || absent ? false : incomplete ? null : true,
        text: `${COLUMNS[key].label}: de ${n} contenido(s) de ${content.fileName}, ${same} suman lo mismo que su fila en ${table.fileName}${differ ? `, ${differ} no` : ''}${absent ? `, ${absent} no aparecen en la tabla` : ''}${incomplete ? `, ${incomplete} sin dato completo` : ''}.` });
    }
  }
  if (content && channel) {
    for (const key of content.analysis.metrics.filter(k => isAdditive(k) && channel.analysis.metrics.includes(k))) {
      const part = sumDays(content.analysis.days, key), whole = sumDays(channel.analysis.days, key);
      if (part === null || whole === null || !whole) continue;
      checks.push({ ok: part <= whole + 1e-9 ? true : false, text: `${COLUMNS[key].label}: los ${content.analysis.contents.length} contenido(s) de ${content.fileName} suman ${fmt(part)}, el ${(part / whole * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} % del canal según ${channel.fileName} (${fmt(whole)}).` });
    }
  }
  return { period, problems, checks };
}

/** For daily series: how many days of the declared period are present. */
export function coverage(dataset) {
  if (dataset.reportType !== 'daily' || !dataset.periodStart || !dataset.periodEnd) return null;
  const expectedDays = Math.round((Date.parse(`${dataset.periodEnd}T00:00:00Z`) - Date.parse(`${dataset.periodStart}T00:00:00Z`)) / 86400000) + 1;
  const present = (dataset.days || []).filter(d => d.date >= dataset.periodStart && d.date <= dataset.periodEnd).length;
  return { expectedDays, present, missingDays: Math.max(0, expectedDays - present) };
}

/** Compares two imported periods. Only metrics present in both and validly aggregable are compared. */
export function comparePeriods(a, b) {
  const problems = [];
  if (!a.periodStart || !a.periodEnd || !b.periodStart || !b.periodEnd) problems.push('Indica el periodo (inicio y fin) de ambas importaciones.');
  if (a.id === b.id) problems.push('Elige dos importaciones distintas.');
  if (!problems.length && !(a.periodEnd < b.periodStart || b.periodEnd < a.periodStart)) problems.push('Los periodos se solapan; la comparación contaría días dos veces.');
  // A per-content series only adds up the contents it lists: it is neither the channel nor another set of contents.
  const partial = d => d.layout === 'content-daily';
  if (partial(a) !== partial(b)) problems.push('Un informe suma sólo los contenidos incluidos en una serie por contenido y el otro cubre el canal: sus totales no son comparables.');
  else if (partial(a)) {
    const ids = d => (d.contents || []).map(c => c.videoId).sort().join('|');
    if (ids(a) !== ids(b)) problems.push('Las dos series por contenido incluyen contenidos distintos: sus totales no son comparables.');
  }
  if (problems.length) return { comparable: false, problems, rows: [] };
  const [early, late] = a.periodStart <= b.periodStart ? [a, b] : [b, a];
  const days = d => Math.round((Date.parse(`${d.periodEnd}T00:00:00Z`) - Date.parse(`${d.periodStart}T00:00:00Z`)) / 86400000) + 1;
  const notes = [];
  if (days(early) !== days(late)) notes.push(`Los periodos tienen distinta duración (${days(early)} y ${days(late)} días): los totales no son directamente comparables.`);
  if (early.reportType !== late.reportType) notes.push('Se comparan una tabla por video y una serie diaria: sólo los totales del periodo son comparables.');
  for (const d of [early, late]) {
    const cov = coverage(d);
    if (cov && cov.missingDays > 0) notes.push(`${d.title}: faltan ${cov.missingDays} de ${cov.expectedDays} días del periodo; sus totales son incompletos.`);
  }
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
