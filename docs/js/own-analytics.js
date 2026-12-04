import { listRecords, saveRecord, deleteRecord } from './db.js';
import { analyzeStudioCsv, COLUMNS, comparePeriods, coverage, detectPeriodFromFileName, fingerprint, FORMAT_STATUS, METRIC_KEYS, periodValue } from './analytics.js';
import { formatDateTime } from './provenance.js';
import { lineChart } from './charts.js';

const TYPE = 'analytics-import';
const MAX_FILE = 5 * 1024 * 1024;
const $ = id => document.getElementById(id);
let pending = null;
// Where the period fields came from: 'detected' (file name or data), 'manual' (typed) or ''.
let periodSource = '';
let initialized = false;
// Reports fetched through OAuth live only in memory unless the user saves them (see youtube-analytics.js).
let apiDatasets = [];

const el = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; };
const status = (message, isError = false) => { $('oa-status').textContent = message; $('oa-status').classList.toggle('error', isError); };

export function formatMetric(key, value) {
  if (value === null || value === undefined) return 'Sin dato';
  const kind = COLUMNS[key]?.kind;
  if (kind === 'seconds-avg' || kind === 'duration') { const s = Math.round(value); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  if (kind === 'percent') return `${value.toLocaleString('es-CO', { maximumFractionDigits: 2 })} %`;
  return value.toLocaleString('es-CO', { maximumFractionDigits: 1 });
}

/** Three distinct states: an official/own value (0 included), a missing datum, or a value that cannot be calculated. */
export function describeValue(key, result) {
  if (result.value !== null && result.value !== undefined) return formatMetric(key, result.value);
  return /Sin datos en el archivo/.test(result.reason || '') ? 'Sin dato' : `No calculable — ${result.reason}`;
}

function table(headers, rows, className = 'reference-table') {
  const t = el('table', undefined, className);
  const head = t.createTHead().insertRow();
  for (const h of headers) { const th = el('th', h); th.scope = 'col'; head.append(th); }
  const body = t.createTBody();
  for (const cells of rows) { const tr = body.insertRow(); for (const c of cells) { const td = tr.insertCell(); if (c instanceof Node) td.append(c); else td.textContent = c; } }
  return t;
}

export function decidePeriod(current, source, detected) {
  if (detected) {
    const origin = detected.origin === 'data' ? 'de las fechas del archivo' : 'del nombre del archivo';
    if (source === 'manual' && current.start && current.end && (current.start !== detected.start || current.end !== detected.end)) {
      return { start: current.start, end: current.end, source: 'manual', conflict: true,
        message: `El periodo ${origin} es ${detected.start} a ${detected.end}, pero se mantiene el escrito a mano (${current.start} a ${current.end}). Revísalo antes de guardar.` };
    }
    return { start: detected.start, end: detected.end, source: 'detected', message: `Periodo tomado ${origin} (${detected.start} a ${detected.end}); corrígelo si no es exacto.` };
  }
  if (source === 'manual' && current.start && current.end) {
    return { ...current, source: 'manual', message: `El archivo no indica periodo; se mantiene el escrito a mano (${current.start} a ${current.end}). Confírmalo antes de guardar.` };
  }
  return { start: '', end: '', source: '', message: 'Indica el periodo que exportaste: el archivo no lo incluye y es necesario para comparar.' };
}

const delimiterValue = () => ($('oa-delimiter').value === 'tab' ? '\t' : $('oa-delimiter').value);

function readOptions() {
  const mapping = [...document.querySelectorAll('#oa-mapping select')].map(s => s.value);
  return { delimiter: delimiterValue(), decimal: $('oa-decimal').value, dateFormat: $('oa-dateformat').value,
    durationUnit: $('oa-duration-unit').value, watchUnit: $('oa-watch-unit').value, mapping: mapping.length ? mapping : undefined };
}

function renderMapping(analysis) {
  const root = $('oa-mapping');
  root.replaceChildren();
  const choices = [['ignore', 'Ignorar'], ...Object.keys(COLUMNS).map(k => [k, COLUMNS[k].label])];
  const rows = analysis.headers.map((header, i) => {
    const select = el('select'); select.setAttribute('aria-label', `Interpretación de la columna ${header}`);
    for (const [v, l] of choices) select.append(new Option(l, v));
    select.value = analysis.mapping[i];
    select.addEventListener('change', () => reanalyze());
    const check = analysis.columnChecks.find(c => c.key === analysis.mapping[i]);
    const sample = (analysis.reportType === 'daily' ? analysis.days : analysis.videos).slice(0, 3)
      .map(r => analysis.mapping[i] in COLUMNS && METRIC_KEYS.includes(analysis.mapping[i]) ? formatMetric(analysis.mapping[i], r.metrics[analysis.mapping[i]]) : '').filter(Boolean).join(' · ');
    const verdict = el('span', check ? (check.verdict === 'ok' ? 'Valores válidos' : check.verdict === 'warning' ? `Revisar: ${check.unparsed} no numéricos, ${check.outOfRange} fuera de rango` : `Incompatible: ${check.unparsed} de ${check.filled} no numéricos`) : '', check ? `verdict-${check.verdict}` : '');
    return [header, select, sample || '—', verdict];
  });
  root.append(table(['Columna del archivo', 'Interpretación', 'Valores interpretados (3 primeras filas)', 'Validación'], rows, 'reference-table mapping-table'));
}

function renderPreview() {
  const root = $('oa-preview');
  root.replaceChildren();
  $('oa-save').hidden = !pending || pending.analysis.blocking;
  $('oa-options').hidden = !pending;
  if (!pending) { $('oa-mapping').replaceChildren(); return; }
  const a = pending.analysis;
  root.append(el('p', `Comportamiento del importador probado; formato concreto de YouTube Studio: ${FORMAT_STATUS}. Comprueba la interpretación de cada columna antes de guardar.`, 'source-note'));
  root.append(el('p', `${a.reportType === 'daily' ? `Serie diaria: ${a.days.length} días${a.dataPeriod ? ` (${a.dataPeriod.start} a ${a.dataPeriod.end})` : ''}` : `Tabla por video: ${a.videos.length} publicaciones`} · fila «Total» ${a.totals ? 'detectada (total oficial)' : 'no encontrada (totales calculados sólo cuando sean válidos)'} · separador «${a.delimiter === '\t' ? 'tabulador' : a.delimiter}» · decimal «${a.decimal}» · fechas ${a.dateFormat}.`));
  renderMapping(a);
  if (a.issues.length) root.append(el('p', a.issues.slice(0, 10).join(' '), a.blocking ? 'module-status error' : 'module-help'));
}

function reanalyze() {
  if (!pending) return;
  try { pending.analysis = analyzeStudioCsv(pending.text, readOptions()); status('Interpretación actualizada.'); }
  catch (error) { status(error.message, true); pending.analysis.blocking = true; }
  renderPreview();
}

async function onAnalyze(event) {
  event.preventDefault();
  pending = null;
  $('oa-mapping').replaceChildren();
  const file = $('oa-file').files[0];
  try {
    if (!file) throw new Error('Elige un archivo CSV.');
    if (file.size > MAX_FILE) throw new Error('El archivo supera 5 MB.');
    const text = await file.text();
    const analysis = analyzeStudioCsv(text, { delimiter: delimiterValue(), decimal: $('oa-decimal').value, dateFormat: $('oa-dateformat').value, durationUnit: $('oa-duration-unit').value, watchUnit: $('oa-watch-unit').value });
    const fromName = detectPeriodFromFileName(file.name);
    const detected = fromName ? { ...fromName, origin: 'name' } : analysis.dataPeriod ? { ...analysis.dataPeriod, origin: 'data' } : null;
    const decision = decidePeriod({ start: $('oa-start').value, end: $('oa-end').value }, periodSource, detected);
    $('oa-start').value = decision.start; $('oa-end').value = decision.end; periodSource = decision.source;
    pending = { text, analysis, fileName: file.name.slice(0, 200), fingerprint: await fingerprint(text) };
    status(`Vista previa lista. ${decision.message}`);
  } catch (error) { status(error.message, true); }
  renderPreview();
}

async function onSave() {
  if (!pending || pending.analysis.blocking) return;
  const start = $('oa-start').value, end = $('oa-end').value;
  if (start && end && start > end) return status('La fecha inicial es posterior a la final.', true);
  const existing = await listRecords(TYPE);
  const duplicate = existing.find(r => r.fingerprint === pending.fingerprint);
  if (duplicate) return status(`Este archivo ya está importado («${duplicate.title}»). No se duplicó.`, true);
  const a = pending.analysis;
  const now = new Date().toISOString();
  await saveRecord({ id: crypto.randomUUID(), type: TYPE, source: 'studio-csv', reportType: a.reportType, title: pending.fileName, fileName: pending.fileName,
    channelLabel: $('oa-channel').value.trim().slice(0, 160), fingerprint: pending.fingerprint, importedAt: now, periodStart: start, periodEnd: end,
    parseOptions: { delimiter: a.delimiter, decimal: a.decimal, dateFormat: a.dateFormat, durationUnit: a.durationUnit, watchUnit: a.watchUnit },
    recognized: a.recognized, metrics: a.metrics, videos: a.videos, days: a.days, totals: a.totals, createdAt: now });
  pending = null; periodSource = '';
  $('oa-form').reset();
  renderPreview();
  status('Importación guardada en este dispositivo.');
  await renderImports();
}

function describeImport(r) {
  const origin = r.source === 'youtube-analytics-api' ? 'YouTube Analytics API' : 'CSV de Studio';
  const scope = r.reportType === 'daily' ? `${(r.days || []).length} días` : r.reportType === 'country' ? `${(r.countries || []).filter(c => c.country !== 'ZZ').length} país(es)${(r.countries || []).some(c => c.country === 'ZZ') ? ' + país no identificado' : ''}` : `${(r.videos || []).length} publicaciones`;
  return `${r.title} · ${origin}${r.channelLabel ? ` · ${r.channelLabel}` : ''} · ${r.periodStart && r.periodEnd ? `${r.periodStart} a ${r.periodEnd}` : 'periodo sin indicar'} · ${scope} · ${r.source === 'youtube-analytics-api' ? 'consultado' : 'importado'} ${formatDateTime(r.importedAt)}`;
}

function renderDetail(all) {
  const root = $('oa-detail');
  root.replaceChildren();
  const r = all.find(x => x.id === $('oa-view').value);
  if (!r) return;
  root.append(el('p', r.source === 'youtube-analytics-api'
    ? `Fuente: YouTube Analytics API (reports.query, ids=channel==MINE) con autorización del propietario. Consultado ${formatDateTime(r.importedAt)}. No se guarda salvo que lo pidas.`
    : `Fuente: archivo exportado por el propietario desde YouTube Studio (${r.fileName}). Alcance: sólo las filas y métricas incluidas en ese archivo.`, 'source-note'));
  const cov = coverage(r);
  if (cov && cov.missingDays) root.append(el('p', `Cobertura: ${cov.present} de ${cov.expectedDays} días del periodo.`, 'module-help'));
  const metrics = r.metrics.filter(k => k !== 'duration');
  root.append(el('h4', 'Totales del periodo'), table(['Métrica', 'Valor', 'Método'], metrics.map(k => { const v = periodValue(r, k); return [COLUMNS[k].label, describeValue(k, v), v.method || '']; })));
  const key = metrics.includes($('oa-sort').value) ? $('oa-sort').value : metrics[0];
  if (r.reportType === 'country') {
    const names = (() => { try { return new Intl.DisplayNames(['es'], { type: 'region' }); } catch { return null; } })();
    root.append(el('h4', 'Audiencia por país del espectador (según YouTube)'),
      table(['País', 'Código', ...metrics.map(k => COLUMNS[k].label)], (r.countries || []).map(c => [c.country === 'ZZ' ? 'No identificado por YouTube (no se sitúa en el mapa)' : names?.of(c.country) || c.country, c.country, ...metrics.map(k => formatMetric(k, c.metrics[k]))])));
    const link = el('a', 'Ver la audiencia en el mapa'); link.href = '#map'; link.className = 'button secondary';
    root.append(link);
  } else if (r.reportType === 'daily') {
    root.append(el('h4', `${COLUMNS[key].label} por día (los huecos son días sin dato)`), lineChart(r.days.map(d => ({ date: d.date, value: d.metrics[key] })), { label: COLUMNS[key].label, format: v => formatMetric(key, v) }));
  } else {
    const sorted = [...r.videos].sort((a, b) => (b.metrics[key] ?? -Infinity) - (a.metrics[key] ?? -Infinity));
    root.append(el('h4', `Publicaciones ordenadas por ${COLUMNS[key].label} (sin dato al final)`),
      table(['Video', 'Publicación', ...metrics.map(k => COLUMNS[k].label)], sorted.map(v => [v.title || v.videoId, v.publishedAt || '—', ...metrics.map(k => formatMetric(k, v.metrics[k]))])));
  }
}

function renderCompare(all) {
  const root = $('oa-compare-result');
  root.replaceChildren();
  const a = all.find(x => x.id === $('oa-a').value), b = all.find(x => x.id === $('oa-b').value);
  if (!a || !b) return root.append(el('p', 'Elige dos informes.', 'module-help'));
  if (a.channelLabel && b.channelLabel && a.channelLabel !== b.channelLabel) root.append(el('p', `Los informes indican canales distintos («${a.channelLabel}» y «${b.channelLabel}»).`, 'module-status error'));
  const cmp = comparePeriods(a, b);
  if (!cmp.comparable) return root.append(el('p', cmp.problems.join(' '), 'module-status error'));
  for (const note of cmp.notes) root.append(el('p', note, 'module-help'));
  root.append(table(['Métrica', `${cmp.early.periodStart} a ${cmp.early.periodEnd}`, `${cmp.late.periodStart} a ${cmp.late.periodEnd}`, 'Cambio', 'Cambio relativo'],
    cmp.rows.map(row => [row.label, describeValue(row.key, row.before), describeValue(row.key, row.after),
      row.change === null ? 'No calculable' : `${row.change > 0 ? '+' : ''}${row.change.toLocaleString('es-CO', { maximumFractionDigits: 2 })}${row.unit ? ` ${row.unit}` : ''}`,
      row.relative === null || row.kind === 'percent' ? '—' : `${(row.relative * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`])));
  root.append(el('p', 'Cambio = periodo posterior − anterior (cálculo propio sobre los valores de los informes). Una variación no explica su causa: regístrala como hallazgo en «Decisiones».', 'source-note'));
}

export async function allDatasets() {
  return [...(await listRecords(TYPE)), ...apiDatasets].sort((a, b) => String(a.periodStart).localeCompare(String(b.periodStart)));
}

export async function renderImports() {
  const all = await allDatasets();
  const savedIds = new Set((await listRecords(TYPE)).map(r => r.id));
  const list = $('oa-imports');
  list.replaceChildren();
  if (!all.length) list.append(el('p', 'Aún no hay informes. Importa un CSV o conecta tu canal. Un canal sin publicaciones también puede conectarse: verás informes vacíos, no cifras inventadas.', 'notes-empty'));
  for (const r of all) {
    const row = el('div', undefined, 'record-item');
    row.append(el('span', describeImport(r)));
    if (savedIds.has(r.id)) {
      const del = el('button', 'Borrar', 'button tertiary'); del.type = 'button';
      del.addEventListener('click', async () => { await deleteRecord(r.id); status('Informe borrado de este dispositivo.'); await renderImports(); });
      row.append(del);
    } else row.append(el('span', 'En memoria', 'state-pill'));
    list.append(row);
  }
  for (const id of ['oa-view', 'oa-a', 'oa-b']) {
    const select = $(id), current = select.value;
    select.replaceChildren(new Option('—', ''), ...all.map(r => new Option(describeImport(r), r.id)));
    select.value = all.some(r => r.id === current) ? current : '';
  }
  const viewed = all.find(r => r.id === $('oa-view').value);
  const sort = $('oa-sort'), currentSort = sort.value;
  const keys = viewed ? viewed.metrics.filter(k => k !== 'duration') : [];
  sort.replaceChildren(...keys.map(k => new Option(COLUMNS[k].label, k)));
  if (keys.includes(currentSort)) sort.value = currentSort;
  $('oa-analysis').hidden = !all.length;
  renderDetail(all);
  renderCompare(all);
  // Other modules (decisions) read these reports; tell them the set changed.
  window.dispatchEvent(new CustomEvent('videoscope:analytics-changed'));
}

/** Used by the OAuth module: replaces the in-memory API reports and re-renders. */
export async function setApiDatasets(datasets) { apiDatasets = datasets; await renderImports(); }

export async function initOwnAnalytics() {
  if (!$('oa-form') || initialized) return;
  initialized = true;
  $('oa-form').addEventListener('submit', onAnalyze);
  $('oa-save').addEventListener('click', () => onSave().catch(error => status(error.message, true)));
  // A new delimiter changes the columns, so the manual mapping is reset; other options keep it.
  $('oa-delimiter').addEventListener('change', () => { $('oa-mapping').replaceChildren(); reanalyze(); });
  for (const id of ['oa-decimal', 'oa-dateformat', 'oa-duration-unit', 'oa-watch-unit']) $(id).addEventListener('change', () => reanalyze());
  for (const id of ['oa-start', 'oa-end']) $(id).addEventListener('input', () => { periodSource = $('oa-start').value || $('oa-end').value ? 'manual' : ''; });
  $('oa-file').addEventListener('change', () => { pending = null; renderPreview(); });
  for (const id of ['oa-view', 'oa-sort', 'oa-a', 'oa-b']) $(id).addEventListener('change', () => renderImports());
  window.addEventListener('videoscope:records-replaced', () => { pending = null; renderPreview(); renderImports().catch(console.error); });
  await renderImports();
}
