import { listRecords, saveRecord, deleteRecord } from './db.js';
import { channelReference, fetchChannels } from './youtube.js';
import { observeChannels } from './geo-observations.js';
import { formatDateTime } from './provenance.js';

// Only the channel ID plus the user's own labels/notes are persisted. Statistics are fetched on demand
// and kept in memory, so no YouTube API data is stored beyond the session.
const TYPE = 'reference-channel';
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const $ = id => document.getElementById(id);
let options = { getKey: () => '', hasConsent: () => false, openUploads: () => {} };
let live = { items: new Map(), fetchedAt: null };
let initialized = false;

const number = value => value === undefined || value === null ? 'No disponible' : Number(value).toLocaleString('es-CO');

export async function addReferenceChannel({ channelId, group = '', note = '' }) {
  if (!CHANNEL_ID.test(channelId)) throw new Error('El ID del canal no es válido.');
  const existing = (await listRecords(TYPE)).find(record => record.channelId === channelId);
  const now = new Date().toISOString();
  await saveRecord({
    id: existing?.id || crypto.randomUUID(), type: TYPE, channelId,
    // The YouTube channel title is not persisted (API data); it is shown fresh after each refresh.
    title: String(existing?.title || '').slice(0, 160),
    group: String(group || existing?.group || '').slice(0, 80),
    notes: String(note || existing?.notes || '').slice(0, 2000),
    createdAt: existing?.createdAt || now
  });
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
    remove.addEventListener('click', async () => { await deleteRecord(record.id); live.items.delete(record.channelId); await renderReferences(); });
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

/** Called after a backup restore: drops in-memory stats and re-renders table and groups. */
export async function reloadReferenceChannels() {
  live = { items: new Map(), fetchedAt: null };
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
  await renderReferences();
}
