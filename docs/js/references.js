import { listRecords } from './db.js';
import { confirmAndDelete, perform } from './action-runner.js';
import { channelReference, fetchChannels, fetchDeclaredPaidPromotion, fetchRecentUploads } from './youtube.js';
import { describeSignals, METHOD as MONEY_METHOD, UNKNOWNS } from './monetization-signals.js';
import { compareTitle, describeTitles, METHOD } from './title-structure.js';
import { observeChannels } from './geo-observations.js';
import { formatDateTime } from './provenance.js';

// Only the channel ID plus the user's own labels/notes are persisted. Statistics are fetched on demand
// and kept in memory, so no YouTube API data is stored beyond the session.
const TYPE = 'reference-channel';
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const $ = id => document.getElementById(id);
let options = { getKey: () => '', hasConsent: () => false, openUploads: () => {} };
let live = { items: new Map(), fetchedAt: null };
// Titles of recent uploads for the structure analysis: memory only, like the statistics above.
let titles = { items: [], fetchedAt: null, quota: 0, group: '' };
let initialized = false;

const number = value => value === undefined || value === null ? 'No disponible' : Number(value).toLocaleString('es-CO');

export async function addReferenceChannel({ channelId, group = '', note = '' }) {
  if (!CHANNEL_ID.test(channelId)) throw new Error('El ID del canal no es válido.');
  // Validated and audited by the action; the YouTube channel title is not persisted (it is shown fresh after each refresh).
  await perform('reference-channel.save', { channelId, group, note });
  await renderReferences();
}

async function resolveChannelId(input, key, consent) {
  const ref = channelReference(input);
  if (ref.id) return ref.id;
  if (!consent) throw new Error('Resolver un @handle o URL contacta con YouTube: acepta antes la política de privacidad y los términos en «Acceso a YouTube», o pega el ID UC… para guardarlo sin conexión.');
  if (!key) throw new Error('Para resolver un @handle o URL introduce la clave API en «Acceso a YouTube», o pega el ID UC… del canal.');
  const response = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=id&${new URLSearchParams(ref)}`, {
    cache: 'no-store', referrerPolicy: 'strict-origin', headers: { 'X-Goog-Api-Key': key }
  }).catch(() => { throw new Error('No se pudo conectar con YouTube.'); });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`YouTube rechazó la resolución del canal (HTTP ${response.status}).`);
  const id = body.items?.[0]?.id;
  if (!id) throw new Error('YouTube no encontró ningún canal con esa referencia.');
  return id;
}

function cell(text, className) {
  const el = document.createElement('span');
  if (className) el.className = className;
  el.textContent = text;
  return el;
}

async function renderReferences() {
  const root = $('reference-list');
  if (!root) return;
  const records = await listRecords(TYPE);
  const groups = [...new Set(records.map(record => record.group).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const select = $('reference-filter');
  const current = select.value;
  select.replaceChildren(new Option('Todos los grupos', ''), ...groups.map(group => new Option(group, group)));
  select.value = groups.includes(current) ? current : '';
  const visible = records.filter(record => !select.value || record.group === select.value)
    .sort((a, b) => (a.group || '').localeCompare(b.group || '', 'es') || (a.title || '').localeCompare(b.title || '', 'es'));
  root.replaceChildren();
  if (!visible.length) {
    root.append(cell(records.length ? 'Ningún canal en este grupo.' : 'Aún no hay canales de referencia. Añádelos aquí o desde un resultado de canal.', 'notes-empty'));
    return;
  }
  const table = document.createElement('table');
  table.className = 'reference-table';
  const head = table.createTHead().insertRow();
  for (const label of ['Canal', 'Grupo', 'Suscriptores', 'Vistas totales', 'Videos', 'Notas', '']) {
    const th = document.createElement('th'); th.scope = 'col'; th.textContent = label; head.append(th);
  }
  const body = table.createTBody();
  for (const record of visible) {
    const data = live.items.get(record.channelId);
    const row = body.insertRow();
    const name = row.insertCell();
    const link = document.createElement('a');
    link.href = `https://www.youtube.com/channel/${encodeURIComponent(record.channelId)}`;
    link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.textContent = data?.snippet?.title || record.title || record.channelId;
    name.append(link);
    row.insertCell().textContent = record.group || '—';
    row.insertCell().textContent = data ? (data.statistics?.hiddenSubscriberCount ? 'Oculto' : number(data.statistics?.subscriberCount)) : 'Sin consultar';
    row.insertCell().textContent = data ? number(data.statistics?.viewCount) : 'Sin consultar';
    row.insertCell().textContent = data ? number(data.statistics?.videoCount) : 'Sin consultar';
    row.insertCell().textContent = record.notes || '';
    const actions = row.insertCell();
    const uploads = document.createElement('button');
    uploads.type = 'button'; uploads.className = 'button tertiary'; uploads.textContent = 'Subidas recientes';
    uploads.addEventListener('click', () => options.openUploads(record.channelId));
    const remove = document.createElement('button');
    remove.type = 'button'; remove.className = 'button tertiary'; remove.textContent = 'Quitar';
    remove.addEventListener('click', async () => {
      try {
        if (!(await confirmAndDelete(record, { what: 'el canal de referencia', extra: 'Sólo se quita de tu lista; el canal no cambia.' }))) return;
        live.items.delete(record.channelId);
        await renderReferences();
      } catch (error) { $('reference-status').textContent = error.message; }
    });
    actions.append(uploads, remove);
  }
  root.append(table);
  const caption = document.createElement('p');
  caption.className = 'source-note';
  caption.textContent = live.fetchedAt
    ? `Valores oficiales de channels.list consultados ${formatDateTime(live.fetchedAt)}. YouTube redondea los suscriptores públicos. Comparación recurso por recurso, sin totales ni puntuaciones.`
    : 'Pulsa «Actualizar ahora» para consultar estadísticas oficiales (1 unidad de cuota por cada 50 canales).';
  root.append(caption);
}

/** Title-structure description of the last analysis (memory only), or null. Read by the content lab. */
export function currentTitleProfile() {
  if (!titles.items.length) return null;
  const summary = describeTitles(titles.items, { duration: $('titles-duration')?.value || 'all' });
  return { summary, fetchedAt: titles.fetchedAt, group: titles.group };
}

const el = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; };
const pct = share => (share === null ? '—' : `${Math.round(share * 100)} %`);
const fmt = n => (n === null ? '—' : n.toLocaleString('es-CO', { maximumFractionDigits: 1 }));
function table(headers, rows) {
  const t = el('table', undefined, 'reference-table');
  const head = t.createTHead().insertRow();
  for (const h of headers) { const th = el('th', h); th.scope = 'col'; head.append(th); }
  const body = t.createTBody();
  for (const cells of rows) { const tr = body.insertRow(); cells.forEach((c, i) => { const cell = i ? tr.insertCell() : el('th', c); if (i) cell.textContent = c; else { cell.scope = 'row'; tr.append(cell); } }); }
  return t;
}

function renderTitleCompare() {
  const root = $('titles-compare');
  if (!root) return;
  root.replaceChildren();
  const profile = currentTitleProfile();
  const candidate = $('titles-candidate').value;
  if (!candidate.trim()) return;
  if (!profile?.summary.count) { root.append(el('p', 'Analiza antes los títulos de las referencias.', 'module-help')); return; }
  const list = el('ul', undefined, 'check-list');
  for (const item of compareTitle(candidate, profile.summary)) { const li = el('li'); li.append(el('strong', `${item.criterion}: `), item.text); list.append(li); }
  root.append(list);
}

function renderTitles() {
  const root = $('titles-result');
  if (!root) return;
  root.replaceChildren();
  const profile = currentTitleProfile();
  window.dispatchEvent(new CustomEvent('videoscope:title-profile-changed'));
  renderTitleCompare();
  if (!profile) return;
  const d = profile.summary;
  root.append(el('p', `${d.count} títulos de ${d.channelCount} canal(es)${titles.group ? ` del grupo «${titles.group}»` : ''} · consultados ${formatDateTime(titles.fetchedAt)} · ${titles.quota} unidad(es) del cupo general observadas.`, 'source-note'));
  const notes = [];
  if (!d.count) notes.push(d.duration === 'all' ? 'No hay títulos que analizar.' : 'Ningún título en este grupo de duración.');
  if (d.duration !== 'all' && d.withoutDuration) notes.push(`${d.withoutDuration} video(s) sin duración conocida quedan fuera.`);
  if (d.count && d.smallSample) notes.push(`Sólo ${d.count} títulos: las proporciones cambian mucho con pocos casos.`);
  if (d.unbalanced) notes.push('Un canal aporta más del doble de títulos que otro: las cifras de «Todas» pesan más hacia él. Mira también cada canal.');
  if (notes.length) root.append(el('p', notes.join(' '), 'module-help'));
  if (!d.count) return;
  root.append(el('h4', 'Longitud por canal'), table(['Canal', 'Títulos', 'Caracteres (mediana)', 'Mitad central', 'Palabras (mediana)'],
    [['Todas', String(d.count), fmt(d.chars.median), `${fmt(d.chars.p25)}–${fmt(d.chars.p75)}`, fmt(d.words.median)],
      ...d.channels.map(c => [c.channelTitle, String(c.count), fmt(c.chars.median), `${fmt(c.chars.p25)}–${fmt(c.chars.p75)}`, fmt(c.words.median)])]));
  const shown = d.channels.slice(0, 6);
  root.append(el('h4', 'Patrones (porcentaje de títulos)'), table(['Patrón', 'Todas', ...shown.map(c => c.channelTitle)],
    d.patterns.map(p => [p.label, `${pct(p.share)} (${p.count})`, ...shown.map(c => pct(c.patterns[p.key]))])));
  if (d.channels.length > shown.length) root.append(el('p', `Se muestran los ${shown.length} canales con más títulos; «Todas» incluye los ${d.channels.length}.`, 'module-help'));
  root.append(el('h4', 'Términos frecuentes'), d.terms.length
    ? table(['Término', 'Títulos', 'Canales'], d.terms.map(t => [t.term, `${t.titles} (${pct(t.share)})`, String(t.channels)]))
    : el('p', 'Ningún término se repite en dos títulos o más.', 'module-help'));
  const method = el('details', undefined, 'card-provenance');
  method.append(el('summary', 'Método'));
  const ul = el('ul');
  for (const line of METHOD) ul.append(el('li', line));
  method.append(ul);
  root.append(method);
}

let money = null;
const videoLink = (videoId, title) => { const a = el('a', title || videoId); a.href = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`; a.rel = 'noopener noreferrer'; a.target = '_blank'; return a; };

/** Monetization signals: what each channel promotes in public, with the video behind each signal. No score. */
function renderMoney() {
  const root = $('money-result');
  if (!root) return;
  root.replaceChildren();
  if (!money) return;
  const quota = [`${money.general} unidad(es) del cupo general`, money.search ? `${money.search} búsqueda(s)` : ''].filter(Boolean).join(' y ');
  root.append(el('p', `${money.channels.length} canal(es)${money.group ? ` del grupo «${money.group}»` : ''} · consultado ${formatDateTime(money.fetchedAt)} · ${quota} observadas.`, 'source-note'));
  for (const c of money.channels) {
    const card = el('article', undefined, 'record-item');
    card.append(el('h4', c.channelTitle || c.channelId));
    if (c.declared) {
      const recent = c.declaredRecent ? `; ${c.declaredRecent} de ellos entre las ${c.analysed} subidas analizadas` : '';
      card.append(el('p', c.declared.count
        ? `Promoción pagada declarada por el creador: ${c.declared.count}${c.declared.complete ? '' : ' o más'} video(s)${recent}.`
        : 'Ningún video declarado como promoción pagada (un patrocinio sin declarar no aparece aquí).'));
    } else card.append(el('p', 'Promoción pagada declarada: no consultada.', 'module-help'));
    if (!c.kinds.length) card.append(el('p', `Sin enlaces ni menciones reconocidos en las ${c.analysed} descripciones analizadas.`, 'module-help'));
    else {
      const ul = el('ul');
      for (const k of c.kinds) {
        const li = el('li', `${k.label}: ${k.videos} de ${c.analysed} descripciones. Ej.: `);
        k.examples.forEach((ex, i) => { if (i) li.append(document.createTextNode('; ')); li.append(videoLink(ex.videoId, ex.title), document.createTextNode(` (${ex.evidence})`)); });
        ul.append(li);
      }
      card.append(ul);
    }
    root.append(card);
  }
  const method = el('details', undefined, 'card-provenance');
  method.append(el('summary', 'Método'));
  const ul = el('ul');
  for (const line of MONEY_METHOD) ul.append(el('li', line));
  method.append(ul);
  root.append(method);
}

function initMoney(options) {
  if (!$('money-analyze')) return;
  $('money-unknowns').textContent = UNKNOWNS;
  $('money-analyze').addEventListener('click', async () => {
    const say = (message, isError = false) => { $('money-status').textContent = message; $('money-status').classList.toggle('error', isError); };
    const key = options.getKey();
    if (!key) return say('Introduce la clave API en «Acceso a YouTube».', true);
    if (!options.hasConsent()) return say('Acepta la política de privacidad y los términos en «Acceso a YouTube».', true);
    const group = $('reference-filter').value;
    const records = (await listRecords(TYPE)).filter(record => !group || record.group === group);
    if (!records.length) return say('No hay canales de referencia en este grupo.', true);
    say('Consultando descripciones recientes…');
    $('money-analyze').disabled = true;
    try {
      const ids = records.map(record => record.channelId);
      const uploads = await fetchRecentUploads(ids, key);
      let declared = null, search = 0;
      if ($('money-declared').checked) {
        say('Buscando videos declarados como promoción pagada…');
        const result = await fetchDeclaredPaidPromotion(uploads.items.length ? [...new Set(uploads.items.map(i => i.channelId))] : [], key);
        declared = result.declared; search = result.meta.quota.search;
      }
      money = { channels: describeSignals(uploads.items, declared), fetchedAt: uploads.meta.fetchedAt, general: uploads.meta.quota.general, search, group };
      renderMoney();
      const gaps = uploads.missing.length + uploads.withoutUploads.length;
      say(`Señales listas.${gaps ? ` ${gaps} canal(es) sin subidas públicas o no disponibles.` : ''}`);
    } catch (error) { say(error.message, true); }
    finally { $('money-analyze').disabled = false; }
  });
}

/** Called after a backup restore: drops in-memory stats and re-renders table and groups. */
export async function reloadReferenceChannels() {
  live = { items: new Map(), fetchedAt: null };
  titles = { items: [], fetchedAt: null, quota: 0, group: '' };
  renderTitles();
  money = null;
  renderMoney();
  await renderReferences();
}

export async function initReferenceChannels(config) {
  options = { ...options, ...config };
  if (!$('reference-form') || initialized) return;
  initialized = true;
  window.addEventListener('videoscope:records-replaced', () => { reloadReferenceChannels().catch(console.error); });
  const status = (message, isError = false) => { $('reference-status').textContent = message; $('reference-status').classList.toggle('error', isError); };
  $('reference-form').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      const channelId = await resolveChannelId($('reference-input').value, options.getKey(), options.hasConsent());
      await addReferenceChannel({ channelId, group: $('reference-group').value.trim(), note: $('reference-note').value.trim() });
      event.target.reset();
      status('Canal guardado. Pulsa «Actualizar ahora» para ver sus estadísticas actuales.');
    } catch (error) { status(error.message, true); }
  });
  $('reference-filter').addEventListener('change', () => renderReferences());
  $('titles-duration').addEventListener('change', () => renderTitles());
  $('titles-candidate').addEventListener('input', () => renderTitleCompare());
  $('titles-analyze').addEventListener('click', async () => {
    const say = (message, isError = false) => { $('titles-status').textContent = message; $('titles-status').classList.toggle('error', isError); };
    const key = options.getKey();
    if (!key) return say('Introduce la clave API en «Acceso a YouTube».', true);
    if (!options.hasConsent()) return say('Acepta la política de privacidad y los términos en «Acceso a YouTube».', true);
    const group = $('reference-filter').value;
    const records = (await listRecords(TYPE)).filter(record => !group || record.group === group);
    if (!records.length) return say('No hay canales de referencia en este grupo.', true);
    say('Consultando títulos recientes…');
    $('titles-analyze').disabled = true;
    try {
      const result = await fetchRecentUploads(records.map(record => record.channelId), key);
      titles = { items: result.items, fetchedAt: result.meta.fetchedAt, quota: result.meta.quota.general, group };
      renderTitles();
      const gaps = [result.missing.length ? `${result.missing.length} canal(es) ya no están disponibles en YouTube.` : '',
        result.withoutUploads.length ? `${result.withoutUploads.length} canal(es) sin subidas públicas.` : ''].filter(Boolean).join(' ');
      // Count and quota are in the result's source line; the status only adds what went missing.
      say(`Análisis listo.${gaps ? ` ${gaps}` : ''}`);
    } catch (error) { say(error.message, true); }
    finally { $('titles-analyze').disabled = false; }
  });
  $('reference-refresh').addEventListener('click', async () => {
    const key = options.getKey();
    if (!key) return status('Introduce la clave API en «Acceso a YouTube».', true);
    if (!options.hasConsent()) return status('Acepta la política de privacidad y los términos en «Acceso a YouTube».', true);
    const records = await listRecords(TYPE);
    if (!records.length) return status('No hay canales que actualizar.', true);
    status('Consultando estadísticas oficiales…');
    try {
      const result = await fetchChannels(records.map(record => record.channelId), key);
      live = { items: new Map(result.items.map(item => [item.id, item])), fetchedAt: result.meta.fetchedAt };
      observeChannels(result.items, result.meta.fetchedAt);
      await renderReferences();
      status(`${result.items.length} canales actualizados · ${result.meta.quota.general} unidad(es) del cupo general observadas.${result.missing.length ? ` ${result.missing.length} ya no están disponibles en YouTube.` : ''}`);
    } catch (error) { status(error.message, true); }
  });
  initMoney(options);
  await renderReferences();
}
