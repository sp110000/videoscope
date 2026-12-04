// Every change goes through the action layer (validated with the backup rules, audited); this module only reads directly.
import { listRecords } from './db.js';
import { confirmAndDelete, perform } from './action-runner.js';
import { analyzeStudioCsv, COLUMNS, comparePeriods, coverage, crossCheckExport, fingerprint, FORMAT_STATUS, isHeaderOnly, studioNamePeriod, METRIC_KEYS, periodValue, rowsVersusTotal } from './analytics.js';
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
    const origin = { data: 'de las fechas del archivo', export: 'de las fechas de las series de la exportación' }[detected.origin] || 'del nombre del archivo (Studio pone el día siguiente al último con datos; se resta un día)';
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
    const sample = (analysis.reportType === 'daily' ? analysis.days : analysis.reportType === 'country' ? analysis.countries : analysis.videos).slice(0, 3)
      .map(r => analysis.mapping[i] in COLUMNS && METRIC_KEYS.includes(analysis.mapping[i]) ? formatMetric(analysis.mapping[i], r.metrics[analysis.mapping[i]]) : '').filter(Boolean).join(' · ');
    const verdict = el('span', check ? (check.verdict === 'ok' ? 'Valores válidos' : check.verdict === 'warning' ? `Revisar: ${check.unparsed} no numéricos, ${check.outOfRange} fuera de rango` : `Incompatible: ${check.unparsed} de ${check.filled} no numéricos`) : '', check ? `verdict-${check.verdict}` : '');
    return [header, select, sample || '—', verdict];
  });
  root.append(table(['Columna del archivo', 'Interpretación', 'Valores interpretados (3 primeras filas)', 'Validación'], rows, 'reference-table mapping-table'));
}

const periodText = a => (a.dataPeriod ? ` (${a.dataPeriod.start} a ${a.dataPeriod.end})` : '');
/** One line describing what a file is, from its columns (see analytics.js, layout). */
export function describeAnalysis(a) {
  const total = ` · fila «Total» ${a.totals ? 'detectada (total oficial)' : 'no encontrada (totales calculados sólo cuando sean válidos)'}`;
  if (a.layout === 'content-daily') return `Serie por contenido y día: ${a.contents.length} contenido(s), ${a.days.length} días${periodText(a)}; cada día suma sólo esos contenidos, no el canal${total}`;
  if (a.reportType === 'daily') return `Serie diaria del canal: ${a.days.length} días${periodText(a)}${total}`;
  if (a.reportType === 'country') return `Tabla por país («Ubicación geográfica»): ${a.countries.length} país(es)${total}; las filas que no son un país reconocido se omiten`;
  return `Tabla por video: ${a.videos.length} publicaciones${total}`;
}

/** Rows of a per-video table next to Studio's Total row, when they differ (empty string otherwise). */
export function totalGapText(dataset) {
  const gaps = rowsVersusTotal(dataset).filter(g => g.difference !== 0);
  if (!gaps.length) return '';
  return `Filas frente a la fila «Total»: ${gaps.map(g => `${g.label}, ${formatMetric(g.key, g.rows)} en las filas y ${formatMetric(g.key, g.total)} en Total`).join('; ')}. Los totales del periodo usan la fila Total de Studio; las filas no tienen por qué sumarla (puede haber contenido que no aparece como fila).`;
}

const single = () => (pending?.parts.length === 1 ? pending.parts[0] : null);
const canSave = () => Boolean(pending) && pending.parts.every(p => !p.analysis.blocking) && !(pending.cross?.problems.length);

function renderPreview() {
  const root = $('oa-preview');
  root.replaceChildren();
  $('oa-save').hidden = !canSave();
  $('oa-options').hidden = !pending;
  $('oa-mapping').replaceChildren();
  if (!pending) return;
  root.append(el('p', `Comportamiento del importador probado; formato concreto de YouTube Studio: ${FORMAT_STATUS}. Comprueba la interpretación de cada columna antes de guardar.`, 'source-note'));
  const one = single();
  if (one) {
    const a = one.analysis;
    root.append(el('p', `${describeAnalysis(a)} · separador «${a.delimiter === '\t' ? 'tabulador' : a.delimiter}» · decimal «${a.decimal}» · fechas ${a.dateFormat}.`));
    const gap = totalGapText(a);
    if (gap) root.append(el('p', gap, 'module-help'));
    renderMapping(a);
    if (a.issues.length) root.append(el('p', a.issues.slice(0, 10).join(' '), a.blocking ? 'module-status error' : 'module-help'));
    return;
  }
  root.append(el('h4', 'Archivos de la exportación'));
  const files = el('ul', undefined, 'oa-batch');
  for (const p of pending.parts) {
    const li = el('li');
    li.append(el('strong', p.fileName), ` — ${describeAnalysis(p.analysis)}.`);
    const notes = [totalGapText(p.analysis), ...p.analysis.issues.slice(0, 5)].filter(Boolean).join(' ');
    if (notes) li.append(el('span', ` ${notes}`, p.analysis.blocking ? 'verdict-error' : ''));
    files.append(li);
  }
  root.append(files);
  const { problems, checks } = pending.cross;
  if (problems.length) root.append(el('p', problems.join(' '), 'module-status error'));
  if (checks.length) {
    root.append(el('h4', 'Comprobación cruzada entre archivos'));
    const list = el('ul', undefined, 'oa-batch');
    for (const c of checks) {
      const li = el('li');
      li.append(el('strong', c.ok === true ? 'Coincide' : c.ok === false ? 'Discrepancia' : 'Sin comprobar', c.ok === false ? 'verdict-error' : c.ok === null ? 'verdict-warning' : ''), ` · ${c.text}`);
      list.append(li);
    }
    root.append(list, el('p', 'Que los archivos coincidan entre sí muestra coherencia interna; no prueba que sean una exportación original sin modificar.', 'module-help'));
  }
  root.append(el('p', 'Para ajustar la interpretación de las columnas de un archivo, impórtalo solo.', 'module-help'));
}

const baseOptions = () => ({ delimiter: delimiterValue(), decimal: $('oa-decimal').value, dateFormat: $('oa-dateformat').value, durationUnit: $('oa-duration-unit').value, watchUnit: $('oa-watch-unit').value });

function reanalyze() {
  if (!pending) return;
  const one = single();
  try {
    if (one) one.analysis = analyzeStudioCsv(one.text, readOptions());
    else {
      for (const p of pending.parts) p.analysis = analyzeStudioCsv(p.text, baseOptions());
      pending.cross = crossCheckExport(pending.parts);
    }
    status('Interpretación actualizada.');
  } catch (error) { status(error.message, true); for (const p of pending.parts) p.analysis.blocking = true; }
  renderPreview();
}

async function onAnalyze(event) {
  event.preventDefault();
  pending = null;
  $('oa-mapping').replaceChildren();
  const files = [...$('oa-file').files];
  try {
    if (!files.length) throw new Error('Elige un archivo CSV.');
    if (files.length > 3) throw new Error('Elige un archivo o los archivos de una misma exportación (hasta 3).');
    const big = files.find(f => f.size > MAX_FILE);
    if (big) throw new Error(files.length > 1 ? `«${big.name}» supera 5 MB.` : 'El archivo supera 5 MB.');
    const parts = [], empty = [];
    for (const file of files) {
      const text = await file.text();
      // Studio writes header-only files when there is no data; with other files chosen they are skipped, not an error.
      if (files.length > 1 && isHeaderOnly(text)) { empty.push(file.name); continue; }
      let analysis;
      try { analysis = analyzeStudioCsv(text, baseOptions()); }
      catch (error) { throw new Error(files.length > 1 ? `«${file.name}»: ${error.message}` : error.message); }
      parts.push({ text, analysis, fileName: file.name.slice(0, 200), fingerprint: await fingerprint(text) });
    }
    if (!parts.length) throw new Error('Los archivos elegidos sólo tienen encabezados: la exportación no contiene datos de ese periodo.');
    const cross = parts.length > 1 ? crossCheckExport(parts) : null;
    const fromName = files.map(f => studioNamePeriod(f.name)).find(Boolean);
    const fromData = cross ? (cross.period ? { ...cross.period, origin: 'export' } : null) : parts[0].analysis.dataPeriod ? { ...parts[0].analysis.dataPeriod, origin: 'data' } : null;
    // The dates inside the files win over the name (see studioNamePeriod).
    const detected = fromData || (fromName ? { ...fromName, origin: 'name' } : null);
    const decision = decidePeriod({ start: $('oa-start').value, end: $('oa-end').value }, periodSource, detected);
    $('oa-start').value = decision.start; $('oa-end').value = decision.end; periodSource = decision.source;
    pending = { parts, cross };
    status(`Vista previa lista${parts.length > 1 ? ` (${parts.length} archivos)` : ''}. ${empty.length ? `Sin datos, omitido(s): ${empty.join(', ')}. ` : ''}${decision.message}`);
  } catch (error) { status(error.message, true); }
  renderPreview();
}

function recordFrom(part, { start, end, channelLabel, now }) {
  const a = part.analysis;
  return { id: crypto.randomUUID(), type: TYPE, source: 'studio-csv', reportType: a.reportType, layout: a.layout, title: part.fileName, fileName: part.fileName,
    channelLabel, fingerprint: part.fingerprint, importedAt: now, periodStart: start, periodEnd: end,
    parseOptions: { delimiter: a.delimiter, decimal: a.decimal, dateFormat: a.dateFormat, durationUnit: a.durationUnit, watchUnit: a.watchUnit },
    recognized: a.recognized, metrics: a.metrics, videos: a.videos, days: a.days, ...(a.contents.length ? { contents: a.contents } : {}), ...(a.reportType === 'country' ? { countries: a.countries } : {}), totals: a.totals, createdAt: now };
}

async function onSave() {
  if (!canSave()) return;
  const start = $('oa-start').value, end = $('oa-end').value;
  if (start && end && start > end) return status('La fecha inicial es posterior a la final.', true);
  const existing = await listRecords(TYPE);
  const duplicateOf = part => existing.find(r => r.fingerprint === part.fingerprint);
  const one = single();
  if (one && duplicateOf(one)) return status(`Este archivo ya está importado («${duplicateOf(one).title}»). No se duplicó.`, true);
  const fresh = pending.parts.filter(p => !duplicateOf(p));
  if (!fresh.length) return status('Estos archivos ya están importados. No se duplicaron.', true);
  const context = { start, end, channelLabel: $('oa-channel').value.trim().slice(0, 160), now: new Date().toISOString() };
  try { await perform('analytics-import.save', { records: fresh.map(part => recordFrom(part, context)) }); }
  catch (error) { return status(error.message, true); }
  const skipped = pending.parts.length - fresh.length;
  pending = null; periodSource = '';
  $('oa-form').reset();
  renderPreview();
  status(one ? 'Importación guardada en este dispositivo.' : `Guardadas ${fresh.length} importaciones en este dispositivo${skipped ? ` (${skipped} ya existían y no se duplicaron)` : ''}.`);
  await renderImports();
}

function describeImport(r) {
  const origin = r.source === 'youtube-analytics-api' ? 'YouTube Analytics API' : 'CSV de Studio';
  const scope = r.reportType === 'daily' ? `${(r.days || []).length} días${r.layout === 'content-daily' ? ` · ${(r.contents || []).length} contenido(s), no el canal` : ''}` : r.reportType === 'country' ? `${(r.countries || []).filter(c => c.country !== 'ZZ').length} país(es)${(r.countries || []).some(c => c.country === 'ZZ') ? ' + país no identificado' : ''}` : `${(r.videos || []).length} publicaciones`;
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
  if (r.layout === 'content-daily') root.append(el('p', `Serie por contenido: incluye sólo los ${(r.contents || []).length} contenido(s) presentes en el archivo; sus sumas no son los totales del canal.`, 'module-help'));
  const gap = totalGapText(r);
  if (gap) root.append(el('p', gap, 'module-help'));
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
    if ((r.contents || []).length) {
      const sorted = [...r.contents].sort((a, b) => (b.metrics[key] ?? -Infinity) - (a.metrics[key] ?? -Infinity));
      root.append(el('h4', 'Contenidos de la serie: suma de sus días (cálculo propio)'),
        table(['Video', 'Publicación', ...metrics.map(k => COLUMNS[k].label)], sorted.map(c => [c.title || c.videoId, c.publishedAt || '—', ...metrics.map(k => formatMetric(k, c.metrics[k]))])));
    }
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
      del.addEventListener('click', async () => {
        try {
          if (!(await confirmAndDelete(r, { what: 'el informe' }))) return;
          status('Informe borrado de este dispositivo. Queda anotado en el registro de acciones.');
          await renderImports();
        } catch (error) { status(error.message, true); }
      });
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
