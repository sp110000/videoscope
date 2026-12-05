// UI for insights.js: outliers and audience questions (Channels), observed demand (Discover), view rate of the
// research examples (Research) and chapters/description from the script (Lab). Fetched data stays in memory;
// only the view snapshots the user asks for are saved, through the action layer.
import { listRecords } from './db.js';
import { perform } from './action-runner.js';
import { fetchRecentUploads, fetchTopComments, fetchViewCounts } from './youtube.js';
import { chaptersFromScript, DEFAULT_WPM, DEMAND_METHOD, describeDemand, descriptionDraft, findOutliers, findQuestions, formatTime, OUTLIER_METHOD,
  QUESTION_METHOD, viewRates } from './insights.js';

const $ = id => document.getElementById(id);
const el = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; };
const nf = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const n1 = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
const fmtN = v => (v === null || v === undefined ? '—' : nf.format(v));
const videoLink = (id, text) => { const a = el('a', text || id); a.href = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
const say = (id, message, isError = false) => { const s = $(id); if (!s) return; s.textContent = message; s.classList.toggle('error', isError); };
const methodBlock = lines => { const d = el('details', undefined, 'card-provenance'); d.append(el('summary', 'Método')); const ul = el('ul'); for (const l of lines) ul.append(el('li', l)); d.append(ul); return d; };
let options = { getKey: () => '', hasConsent: () => false };
/** The access check the other YouTube modules use; returns the key or null after saying what is missing. */
function access(statusId) {
  const key = options.getKey();
  if (!key) { say(statusId, 'Introduce la clave API en «Acceso a YouTube».', true); return null; }
  if (!options.hasConsent()) { say(statusId, 'Acepta la política de privacidad y los términos en «Acceso a YouTube».', true); return null; }
  return key;
}

// ── Discover: observed demand of the current page ──────────────────────────
export function renderDemand(items, { show }) {
  const root = $('result-demand');
  if (!root) return;
  root.replaceChildren();
  root.hidden = !show || !items.length;
  if (root.hidden) return;
  const d = describeDemand(items);
  root.append(el('p', `Demanda observada en esta página (${d.count} videos, no es volumen de búsquedas): mediana de ${fmtN(d.medianViews)} vistas y ${fmtN(d.medianPerDay)} vistas por día; ` +
    `${d.last30} publicados en los últimos 30 días y ${d.lastYear} en el último año${d.withViews < d.count ? `; ${d.count - d.withViews} ocultan sus vistas` : ''}.`), methodBlock(DEMAND_METHOD));
}

// ── Channels: outliers ─────────────────────────────────────────────────────
let lastOutliers = null;
function renderOutliers() {
  const root = $('outliers-result');
  root.replaceChildren();
  if (!lastOutliers) return;
  const { result, fetchedAt, quota } = lastOutliers;
  root.append(el('p', `Fuente: channels.list + playlistItems.list + videos.list · ${new Date(fetchedAt).toLocaleString('es-CO')} · ${quota} unidad(es) de cuota observadas.` +
    `${result.tooRecent ? ` ${result.tooRecent} video(s) con menos de 7 días excluidos.` : ''}${result.noViews ? ` ${result.noViews} ocultan sus vistas.` : ''}`, 'source-note'));
  for (const c of result.channels) {
    const card = el('article', undefined, 'reference-card');
    card.append(el('h4', c.channelTitle));
    if (!c.evaluable) { card.append(el('p', `Muestra insuficiente: ${c.sample} subida(s) comparable(s).`, 'module-help')); root.append(card); continue; }
    card.append(el('p', `Mediana de ${fmtN(c.median)} vistas en ${c.sample} subidas comparables. ${c.outliers.length ? `${c.outliers.length} destacan ×${result.factor} o más:` : `Ninguna llega a ×${result.factor}.`}`, 'module-help'));
    if (c.outliers.length) {
      const ul = el('ul');
      for (const o of c.outliers) {
        const li = el('li');
        const ask = el('button', 'Preguntas en comentarios', 'button tertiary'); ask.type = 'button';
        ask.addEventListener('click', () => { $('questions-video').value = o.videoId; $('questions-analyze').click(); $('audience-questions').scrollIntoView({ block: 'start' }); });
        li.append(videoLink(o.videoId, o.title), document.createTextNode(` · ×${n1.format(o.ratio)} la mediana · ${fmtN(o.views)} vistas en ${o.ageDays} días (${fmtN(o.viewsPerDay)}/día) `), ask);
        ul.append(li);
      }
      card.append(ul);
    }
    root.append(card);
  }
  root.append(methodBlock(OUTLIER_METHOD));
}

async function analyzeOutliers() {
  const key = access('outliers-status');
  if (!key) return;
  const group = $('reference-filter').value;
  const records = (await listRecords('reference-channel')).filter(r => !group || r.group === group);
  if (!records.length) return say('outliers-status', 'No hay canales de referencia en este grupo.', true);
  say('outliers-status', 'Consultando subidas recientes…');
  $('outliers-analyze').disabled = true;
  try {
    const uploads = await fetchRecentUploads(records.map(r => r.channelId), key);
    lastOutliers = { result: findOutliers(uploads.items, { factor: Number($('outliers-factor').value) || 3 }), fetchedAt: uploads.meta.fetchedAt, quota: uploads.meta.quota.general, items: uploads.items };
    renderOutliers();
    const gaps = uploads.missing.length + uploads.withoutUploads.length;
    say('outliers-status', `Análisis listo.${gaps ? ` ${gaps} canal(es) sin subidas públicas o no disponibles.` : ''}`);
  } catch (error) { say('outliers-status', error.message, true); }
  finally { $('outliers-analyze').disabled = false; }
}

// ── Channels: audience questions ───────────────────────────────────────────
const videoIdFrom = value => {
  const v = String(value || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(v)) return v;
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    const host = url.hostname.toLowerCase().replace(/^(www|m)\./, '');
    const id = host === 'youtu.be' ? url.pathname.slice(1) : host === 'youtube.com' ? (url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|live)\/([^/]+)/)?.[1] || '') : '';
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : '';
  } catch { return ''; }
};
export { videoIdFrom };

async function analyzeQuestions() {
  const videoId = videoIdFrom($('questions-video').value);
  if (!videoId) return say('questions-status', 'Escribe el ID o la URL de un video de YouTube.', true);
  const key = access('questions-status');
  if (!key) return;
  say('questions-status', 'Leyendo comentarios…');
  const root = $('questions-result');
  root.replaceChildren();
  try {
    const res = await fetchTopComments(videoId, key);
    const q = findQuestions(res.items);
    root.append(el('p', `Fuente: commentThreads.list · ${videoId} · ${new Date(res.meta.fetchedAt).toLocaleString('es-CO')} · ${res.meta.quota.general} unidad de cuota. ` +
      `${q.count} de ${q.total} comentarios leídos son preguntas${res.more ? ' (el video tiene más comentarios; sólo se leen los 100 primeros por relevancia)' : ''}.`, 'source-note'));
    if (q.terms.length) root.append(el('p', `Temas repetidos en las preguntas: ${q.terms.map(t => `${t.term} (${t.n})`).join(', ')}.`));
    if (q.questions.length) {
      const ul = el('ul');
      for (const c of q.questions) ul.append(el('li', `${c.text.slice(0, 400)}${c.text.length > 400 ? '…' : ''} · ${fmtN(c.likes)} me gusta`));
      root.append(ul);
    }
    root.append(methodBlock(QUESTION_METHOD));
    say('questions-status', q.count ? 'Preguntas listas. Cada una puede ser un video o una sección: compruébalo en tu investigación.' : 'No se encontraron preguntas en estos comentarios.');
  } catch (error) { say('questions-status', error.message, true); }
}

// ── Research: view rate of the examples ────────────────────────────────────
/** Lines for one example: last snapshot and the measured rate between the user's own queries. */
export function viewRateText(snapshots = []) {
  if (!snapshots.length) return 'Sin mediciones de vistas.';
  const last = snapshots[snapshots.length - 1];
  const rates = viewRates(snapshots);
  const head = `${fmtN(last.views)} vistas el ${new Date(last.at).toLocaleString('es-CO')}`;
  if (!rates.length) return `${head}. Mide otra vez más adelante para ver el ritmo.`;
  const r = rates[rates.length - 1];
  return `${head}. Entre tus dos últimas mediciones: +${fmtN(r.gained)} en ${n1.format(r.days)} días (${fmtN(r.perDay)}/día).${rates.length > 1 ? ` Antes: ${fmtN(rates[rates.length - 2].perDay)}/día.` : ''}`;
}

export async function snapshotResearchViews(research, statusFn) {
  const key = options.getKey();
  if (!key) throw new Error('Introduce la clave API en «Acceso a YouTube».');
  if (!options.hasConsent()) throw new Error('Acepta la política de privacidad y los términos en «Acceso a YouTube».');
  const ids = (research.examples || []).map(e => e.videoId);
  if (!ids.length) throw new Error('La investigación no tiene ejemplos.');
  const res = await fetchViewCounts(ids, key);
  if (!Object.keys(res.views).length) throw new Error('YouTube no devolvió vistas públicas de estos videos.');
  await perform('research.snapshot-views', { id: research.id, views: res.views });
  statusFn(`Vistas anotadas (${res.meta.quota.general} unidad de cuota).${res.unavailable.length ? ` ${res.unavailable.length} video(s) no disponibles u ocultan sus vistas.` : ''} Sólo se mide cuando pulsas el botón.`);
}

// ── Lab: chapters and description ──────────────────────────────────────────
function renderChapters() {
  const root = $('lab-chapters');
  if (!root) return;
  root.replaceChildren();
  const wpm = Math.min(250, Math.max(80, Number($('lab-wpm').value) || DEFAULT_WPM));
  const res = chaptersFromScript($('lab-script').value, { wpm });
  if (!$('lab-script').value.trim()) { root.append(el('p', 'Escribe el guion y marca cada sección con una línea «# Título».', 'module-help')); return; }
  root.append(el('p', `Duración estimada: ${formatTime(res.totalSeconds)} a ${wpm} palabras por minuto. Los tiempos son una estimación: corrígelos con el video editado.`, 'module-help'));
  for (const p of res.problems) root.append(el('p', p, 'module-status error'));
  const draft = el('textarea'); draft.rows = 8; draft.readOnly = true; draft.setAttribute('aria-label', 'Borrador de descripción');
  draft.value = descriptionDraft({ promise: $('lab-promise').value, chapters: res.chapters, script: $('lab-script').value });
  const copy = el('button', 'Copiar borrador', 'button secondary'); copy.type = 'button';
  copy.addEventListener('click', () => navigator.clipboard?.writeText(draft.value).then(() => { copy.textContent = 'Copiado'; }, () => { draft.select(); }));
  root.append(draft, copy);
}

export function initInsights(config) {
  options = { ...options, ...config };
  $('outliers-analyze')?.addEventListener('click', () => analyzeOutliers());
  $('outliers-factor')?.addEventListener('change', () => { if (lastOutliers) { lastOutliers.result = findOutliers(lastOutliers.items, { factor: Number($('outliers-factor').value) || 3 }); renderOutliers(); } });
  $('questions-form')?.addEventListener('submit', e => { e.preventDefault(); analyzeQuestions(); });
  $('lab-chapters-make')?.addEventListener('click', () => renderChapters());
  window.addEventListener('videoscope:records-replaced', () => { lastOutliers = null; renderOutliers(); });
}
