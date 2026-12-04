import { listRecords, saveRecord, deleteRecord } from './db.js';
import { analyzeStudioCsv, COLUMNS, comparePeriods, detectPeriodFromFileName, fingerprint, FORMAT_STATUS, periodValue } from './analytics.js';
import { formatDateTime } from './provenance.js';

const TYPE = 'analytics-import';
const MAX_FILE = 5 * 1024 * 1024;
const $ = id => document.getElementById(id);
let pending = null;
// Tracks where the period fields came from: 'detected' (file name), 'manual' (typed by the user) or ''.
let periodSource = '';
let initialized = false;

const el = (tag, text, className) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; };
const status = (message, isError = false) => { $('oa-status').textContent = message; $('oa-status').classList.toggle('error', isError); };

export function formatMetric(key, value) {
  if (value === null || value === undefined) return 'Sin dato';
  const kind = COLUMNS[key]?.kind;
  if (kind === 'seconds-avg' || kind === 'duration') {
    const s = Math.round(value); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  if (kind === 'percent') return `${value.toLocaleString('es-CO', { maximumFractionDigits: 2 })} %`;
  return value.toLocaleString('es-CO', { maximumFractionDigits: 1 });
}

function table(headers, rows) {
  const t = el('table', undefined, 'reference-table');
  const head = t.createTHead().insertRow();
  for (const h of headers) { const th = el('th', h); th.scope = 'col'; head.append(th); }
  const body = t.createTBody();
  for (const cells of rows) { const tr = body.insertRow(); for (const c of cells) tr.insertCell().textContent = c; }
  return t;
}

function renderPreview() {
  const root = $('oa-preview');
  root.replaceChildren();
  $('oa-save').hidden = !pending;
  if (!pending) return;
  const a = pending.analysis;
  root.append(el('p', `Formato de YouTube Studio «Table data.csv»: ${FORMAT_STATUS}. Revisa que las columnas reconocidas correspondan a tu archivo antes de guardar.`, 'source-note'));
  root.append(el('p', `${a.videos.length} publicaciones · fila «Total» ${a.totals ? 'detectada (se usa como total oficial)' : 'no encontrada (los totales serán cálculos propios cuando sean válidos)'} · separador «${a.delimiter}».`));
  root.append(table(['Columna del archivo', 'Interpretación'], [
    ...a.recognized.map(r => [r.header, COLUMNS[r.key].label]),
    ...a.unknown.map(h => [h, 'No reconocida: se ignora'])
  ]));
  if (a.issues.length) root.append(el('p', a.issues.slice(0, 10).join(' '), 'module-help'));
}

/**
 * Decides the period fields for a newly analysed file. A period detected from a previous file is never
 * carried over; a manual period is kept only if it does not contradict the new file name.
 */
export function decidePeriod(current, source, detected) {
  if (detected) {
    if (source === 'manual' && current.start && current.end && (current.start !== detected.start || current.end !== detected.end)) {
      return { start: current.start, end: current.end, source: 'manual', conflict: true,
        message: `El nombre del archivo indica ${detected.start} a ${detected.end}, pero se mantiene el periodo escrito a mano (${current.start} a ${current.end}). Revísalo antes de guardar.` };
    }
    return { start: detected.start, end: detected.end, source: 'detected', message: `Periodo tomado del nombre del archivo (${detected.start} a ${detected.end}); corrígelo si no es exacto.` };
  }
  if (source === 'manual' && current.start && current.end) {
    return { ...current, source: 'manual', message: `El archivo no indica periodo; se mantiene el escrito a mano (${current.start} a ${current.end}). Confírmalo antes de guardar.` };
  }
  return { start: '', end: '', source: '', message: 'Indica el periodo que exportaste: el archivo no lo incluye y es necesario para comparar.' };
}

function applyPeriodForNewFile(detected) {
  const decision = decidePeriod({ start: $('oa-start').value, end: $('oa-end').value }, periodSource, detected);
  $('oa-start').value = decision.start;
  $('oa-end').value = decision.end;
  periodSource = decision.source;
  return decision.message;
}

async function onAnalyze(event) {
  event.preventDefault();
  pending = null;
  const file = $('oa-file').files[0];
  try {
    if (!file) throw new Error('Elige un archivo CSV.');
    if (file.size > MAX_FILE) throw new Error('El archivo supera 5 MB.');
    const text = await file.text();
    const analysis = analyzeStudioCsv(text);
    const detected = detectPeriodFromFileName(file.name);
    const message = applyPeriodForNewFile(detected);
    pending = { analysis, fileName: file.name.slice(0, 200), fingerprint: await fingerprint(text) };
    status(`Vista previa lista. ${message}`);
  } catch (error) { status(error.message, true); }
  renderPreview();
}

async function onSave() {
  if (!pending) return;
  const start = $('oa-start').value, end = $('oa-end').value;
  if (start && end && start > end) return status('La fecha inicial es posterior a la final.', true);
  const existing = await listRecords(TYPE);
  const duplicate = existing.find(r => r.fingerprint === pending.fingerprint);
  if (duplicate) return status(`Este archivo ya está importado («${duplicate.title}»). No se duplicó.`, true);
  const a = pending.analysis;
  const now = new Date().toISOString();
  await saveRecord({ id: crypto.randomUUID(), type: TYPE, title: pending.fileName, fileName: pending.fileName, fingerprint: pending.fingerprint,
    importedAt: now, periodStart: start, periodEnd: end, recognized: a.recognized, metrics: a.metrics, videos: a.videos, totals: a.totals, createdAt: now });
  pending = null;
  periodSource = '';
  $('oa-form').reset();
  renderPreview();
  status('Importación guardada en este dispositivo.');
  await renderImports();
}

function describeImport(r) {
  return `${r.title} · periodo ${r.periodStart && r.periodEnd ? `${r.periodStart} a ${r.periodEnd}` : 'sin indicar'} · ${r.videos.length} publicaciones · importado ${formatDateTime(r.importedAt)}`;
}

function renderDetail(records) {
  const root = $('oa-detail');
  root.replaceChildren();
  const r = records.find(x => x.id === $('oa-view').value);
  if (!r) return;
  root.append(el('p', `Fuente: archivo exportado por el propietario desde YouTube Studio (${r.fileName}). Alcance: sólo las publicaciones y métricas incluidas en ese archivo.`, 'source-note'));
  const metrics = r.metrics.filter(k => k !== 'duration');
  const summary = metrics.map(k => { const v = periodValue(r, k); return [COLUMNS[k].label, v.value === null ? `Sin dato — ${v.reason}` : formatMetric(k, v.value), v.method || '']; });
  root.append(el('h4', 'Totales del periodo'), table(['Métrica', 'Valor', 'Método'], summary));
  const sortKey = $('oa-sort').value && metrics.includes($('oa-sort').value) ? $('oa-sort').value : metrics[0];
  const sorted = [...r.videos].sort((a, b) => (b.metrics[sortKey] ?? -Infinity) - (a.metrics[sortKey] ?? -Infinity));
  root.append(el('h4', `Publicaciones ordenadas por ${COLUMNS[sortKey].label} (sin dato al final)`),
    table(['Video', 'Publicación', ...metrics.map(k => COLUMNS[k].label)], sorted.map(v => [v.title || v.videoId, v.publishedAt || '—', ...metrics.map(k => formatMetric(k, v.metrics[k]))])));
}

function renderCompare(records) {
  const root = $('oa-compare-result');
  root.replaceChildren();
  const a = records.find(x => x.id === $('oa-a').value), b = records.find(x => x.id === $('oa-b').value);
  if (!a || !b) return root.append(el('p', 'Elige dos importaciones.', 'module-help'));
  const cmp = comparePeriods(a, b);
  if (!cmp.comparable) return root.append(el('p', cmp.problems.join(' '), 'module-status error'));
  for (const note of cmp.notes) root.append(el('p', note, 'module-help'));
  root.append(table(['Métrica', `${cmp.early.periodStart} a ${cmp.early.periodEnd}`, `${cmp.late.periodStart} a ${cmp.late.periodEnd}`, 'Cambio', 'Cambio relativo'],
    cmp.rows.map(row => [row.label,
      row.before.value === null ? `Sin dato (${row.before.reason})` : formatMetric(row.key, row.before.value),
      row.after.value === null ? `Sin dato (${row.after.reason})` : formatMetric(row.key, row.after.value),
      row.change === null ? 'No calculable' : `${row.change > 0 ? '+' : ''}${row.change.toLocaleString('es-CO', { maximumFractionDigits: 2 })}${row.unit ? ` ${row.unit}` : ''}`,
      row.relative === null || row.kind === 'percent' ? '—' : `${(row.relative * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`])));
  root.append(el('p', 'Cambio = periodo posterior − anterior (cálculo propio sobre los valores del archivo). Una variación no explica su causa: regístrala como hipótesis en la bitácora.', 'source-note'));
}

async function renderImports() {
  const records = (await listRecords(TYPE)).sort((a, b) => String(a.periodStart).localeCompare(String(b.periodStart)));
  const list = $('oa-imports');
  list.replaceChildren();
  if (!records.length) list.append(el('p', 'Aún no hay importaciones.', 'notes-empty'));
  for (const r of records) {
    const row = el('div', undefined, 'record-item');
    row.append(el('span', describeImport(r)));
    const del = el('button', 'Borrar', 'button tertiary'); del.type = 'button';
    del.addEventListener('click', async () => { await deleteRecord(r.id); status('Importación borrada de este dispositivo.'); await renderImports(); });
    row.append(del);
    list.append(row);
  }
  for (const id of ['oa-view', 'oa-a', 'oa-b']) {
    const select = $(id), current = select.value;
    select.replaceChildren(new Option('—', ''), ...records.map(r => new Option(describeImport(r), r.id)));
    select.value = records.some(r => r.id === current) ? current : '';
  }
  const viewed = records.find(r => r.id === $('oa-view').value);
  const sort = $('oa-sort'), currentSort = sort.value;
  const keys = viewed ? viewed.metrics.filter(k => k !== 'duration') : [];
  sort.replaceChildren(...keys.map(k => new Option(COLUMNS[k].label, k)));
  if (keys.includes(currentSort)) sort.value = currentSort;
  $('oa-analysis').hidden = !records.length;
  renderDetail(records);
  renderCompare(records);
}

export async function initOwnAnalytics() {
  if (!$('oa-form') || initialized) return;
  initialized = true;
  $('oa-form').addEventListener('submit', onAnalyze);
  for (const id of ['oa-start', 'oa-end']) $(id).addEventListener('input', () => { periodSource = $('oa-start').value || $('oa-end').value ? 'manual' : ''; });
  $('oa-file').addEventListener('change', () => { pending = null; renderPreview(); });
  $('oa-save').addEventListener('click', () => onSave().catch(error => status(error.message, true)));
  for (const id of ['oa-view', 'oa-sort', 'oa-a', 'oa-b']) $(id).addEventListener('change', () => renderImports());
  window.addEventListener('videoscope:records-replaced', () => { pending = null; renderPreview(); renderImports().catch(console.error); });
  await renderImports();
}
