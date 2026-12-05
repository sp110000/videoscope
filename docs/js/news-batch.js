// Fallback for country news: GDELT's 15-minute GKG files (data.gdeltproject.org/gdeltv2), which have no request limit
// and allow browser reads. One batch per stream: English sources and translated sources (65 languages), about 7 MB
// compressed in all, downloaded only when the user asks. Each article carries the places GDELT detected in its text
// (automatic geocoding): the result is «news that mention the country», not the country of the outlet.
// GDELT data may be used and redistributed with a citation to the GDELT Project. Only title, link, outlet, language,
// time and detected places are kept, in memory.
import { FIPS } from './news-fips.js';

export const BATCH_BASE = 'https://data.gdeltproject.org/gdeltv2/';
export const BATCH_STREAMS = [{ id: 'english', label: 'fuentes en inglés', list: 'lastupdate.txt' }, { id: 'translation', label: 'fuentes traducidas (65 idiomas)', list: 'lastupdate-translation.txt' }];
export const BATCH_METHOD = [
  'GDELT publica cada 15 minutos un archivo con los artículos que procesó (GKG 2.1): uno de fuentes en inglés y otro de fuentes traducidas desde 65 idiomas.',
  'GDELT detecta automáticamente los lugares nombrados en cada artículo. Aquí aparecen los que nombran este país: puede ser un lugar secundario de la noticia o un error de detección.',
  'No es el país del medio. El titular está en el idioma original.',
  'Se descargan, al pulsar el botón, los lotes del periodo elegido (15 minutos, 1 hora o 3 horas; unos 7 MB por cada 15 minutos). El de fuentes traducidas suele estar disponible con alrededor de una hora de retraso. Se conserva en memoria 15 minutos y sirve para todos los países.'
];
const CACHE_MS = 15 * 60 * 1000;
const MAX_STEPS_BACK = 8;
let current = null;

/** lastupdate*.txt → URL (https) and size of the GKG file of the latest batch. */
export function parseLastUpdate(text) {
  for (const line of String(text || '').split(/\r?\n/)) {
    const [size, , url] = line.trim().split(/\s+/);
    if (/\.gkg\.csv\.zip$/i.test(url || '')) {
      const name = url.split('/').pop();
      if (!/^\d{14}\.(translation\.)?gkg\.csv\.zip$/i.test(name)) return null;
      return { url: BATCH_BASE + name, size: Number(size) || 0, at: name.slice(0, 14) };
    }
  }
  return null;
}

const stampIso = s => (/^\d{14}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)}Z` : '');
/** The batch 15 minutes earlier (the newest file can be listed before it is served). */
export function previousBatchUrl(url) {
  const m = /(\d{14})(\.(?:translation\.)?gkg\.csv\.zip)$/i.exec(url);
  if (!m) return '';
  const t = new Date(Date.parse(stampIso(m[1])) - 15 * 60 * 1000).toISOString().replace(/\D/g, '').slice(0, 14);
  return BATCH_BASE + t + m[2];
}

/** Text of the single file inside a ZIP (central directory read, deflate or stored). */
export async function unzipSingle(buffer) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('El archivo de GDELT no es un ZIP válido.');
  const cd = view.getUint32(eocd + 16, true);
  if (view.getUint32(cd, true) !== 0x02014b50) throw new Error('El archivo de GDELT no es un ZIP válido.');
  const method = view.getUint16(cd + 10, true), compressed = view.getUint32(cd + 20, true), local = view.getUint32(cd + 42, true);
  if (view.getUint32(local, true) !== 0x04034b50) throw new Error('El archivo de GDELT no es un ZIP válido.');
  const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
  const data = bytes.subarray(start, start + compressed);
  if (method === 0) return new TextDecoder().decode(data);
  if (method !== 8) throw new Error('El archivo de GDELT usa una compresión no soportada.');
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const decodeEntities = s => String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1)); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }
  return ENTITIES[e.toLowerCase()] ?? m;
});
const safeUrl = v => { try { const u = new URL(String(v || '')); return ['https:', 'http:'].includes(u.protocol) ? u.toString() : ''; } catch { return ''; } };

/** GKG 2.1 rows → [{ url, title, domain, language, seenAt, places: [{ fips, name }] }]; rows without title or place dropped. */
export function parseGkg(text, { stream = 'english' } = {}) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    if (!line) continue;
    const f = line.split('\t');
    const url = safeUrl(f[4]);
    const title = decodeEntities(/<PAGE_TITLE>([\s\S]*?)<\/PAGE_TITLE>/.exec(f[26] || '')?.[1] || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!url || !title) continue;
    const places = new Map();
    for (const loc of String(f[9] || '').split(';')) {
      const p = loc.split('#');
      if (/^[A-Z]{2}$/.test(p[2] || '') && !places.has(p[2])) places.set(p[2], { fips: p[2], name: String(p[1] || '').slice(0, 120) });
    }
    if (!places.size) continue;
    const lang = /srclc:([a-z]{3})/.exec(f[25] || '')?.[1] || (stream === 'english' ? 'eng' : '');
    out.push({ url, title, domain: String(f[3] || new URL(url).hostname).slice(0, 120), language: lang, seenAt: stampIso(String(f[1] || '')), places: [...places.values()] });
  }
  return out;
}

async function getOk(url, fetchImpl, kind) {
  let res;
  try { res = await fetchImpl(url, { credentials: 'omit', referrerPolicy: 'no-referrer' }); }
  catch { throw new Error(`No se pudo descargar ${kind} de GDELT. Revisa tu conexión.`); }
  return res;
}

export const BATCH_WINDOWS = { '15m': { batches: 1, label: 'Últimos 15 minutos (unos 7 MB)' }, '1h': { batches: 4, label: 'Última hora (unos 28 MB)' }, '3h': { batches: 12, label: 'Últimas 3 horas (unos 85 MB)' } };

async function loadStream(s, fetchImpl, batches = 1, onProgress = () => {}) {
  const list = await getOk(BATCH_BASE + s.list, fetchImpl, 'la lista de archivos');
  if (!list.ok) throw new Error(`GDELT respondió con el error ${list.status} a la lista de archivos.`);
  const latest = parseLastUpdate(await list.text());
  if (!latest) throw new Error('La lista de archivos de GDELT no tiene el formato esperado.');
  // The newest batch is listed before it is served over HTTPS (translated sources: about an hour later, measured
  // 2026-12-05). Step back 15 minutes at a time, up to 2 hours, to the latest one available.
  let url = latest.url, file = await getOk(url, fetchImpl, 'el lote');
  for (let back = 0; file.status === 404 && back < MAX_STEPS_BACK; back += 1) { url = previousBatchUrl(url); file = await getOk(url, fetchImpl, 'el lote'); }
  if (!file.ok) throw new Error(`GDELT respondió con el error ${file.status} al lote de 15 minutos.`);
  const newest = stampIso(url.split('/').pop().slice(0, 14));
  const articles = parseGkg(await unzipSingle(await file.arrayBuffer()), { stream: s.id });
  let oldest = newest, files = 1;
  onProgress();
  // Earlier batches of the window; a missing one (GDELT sometimes skips a slot) is passed over.
  for (let i = 1; i < batches; i += 1) {
    url = previousBatchUrl(url);
    const older = await getOk(url, fetchImpl, 'el lote');
    if (older.ok) { articles.push(...parseGkg(await unzipSingle(await older.arrayBuffer()), { stream: s.id })); oldest = stampIso(url.split('/').pop().slice(0, 14)); files += 1; }
    onProgress();
  }
  return { stream: s.id, label: s.label, at: newest, from: oldest, files, size: latest.size, articles };
}

/**
 * Latest batches of both streams over a window (15 min, 1 h or 3 h), kept 15 minutes.
 * Returns { streams, articles, fetchedAt, window, cached }.
 */
export async function loadLatestBatch({ fetchImpl = fetch, now = Date.now, force = false, window = '15m', onProgress = () => {} } = {}) {
  const w = BATCH_WINDOWS[window] ? window : '15m';
  if (current && !force && current.batch.window === w && now() - current.loadedAt < CACHE_MS) return { ...current.batch, cached: true };
  const streams = [];
  let done = 0;
  const total = BATCH_STREAMS.length * BATCH_WINDOWS[w].batches;
  for (const s of BATCH_STREAMS) streams.push(await loadStream(s, fetchImpl, BATCH_WINDOWS[w].batches, () => onProgress(++done, total)));
  const seen = new Set(), articles = [];
  for (const s of streams) for (const a of s.articles) if (!seen.has(a.url)) { seen.add(a.url); articles.push(a); }
  const batch = { window: w, streams: streams.map(({ stream, label, at, from, files, size }) => ({ stream, label, at, from, files, size, count: 0 })), articles, fetchedAt: new Date(now()).toISOString() };
  for (const s of batch.streams) s.count = streams.find(x => x.stream === s.stream).articles.length;
  current = { loadedAt: now(), batch };
  return { ...batch, cached: false };
}
export const loadedBatch = () => current?.batch || null;

/** Articles of a batch that name a place of the country (ISO), with the place names GDELT detected. */
export function mentionsOf(batch, iso) {
  const codes = (FIPS[iso] || '').split(',').filter(Boolean);
  if (!batch || !codes.length) return [];
  return batch.articles.filter(a => a.places.some(p => codes.includes(p.fips)))
    .map(a => ({ url: a.url, title: a.title, domain: a.domain, language: a.language, seenAt: a.seenAt, placeNames: a.places.filter(p => codes.includes(p.fips)).map(p => p.name) }));
}

/** For tests. */
export function resetBatch() { current = null; }
