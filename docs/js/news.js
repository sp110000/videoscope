// Press of a country from the GDELT DOC 2.0 API (api.gdeltproject.org): headline, link, outlet, language and date of
// articles published by media of that country. No key, no account. GDELT asks for at most one request every 5
// seconds; this module spaces its calls. Only headlines and links are kept, in memory: article text belongs to each
// outlet. GDELT data may be used and redistributed with a citation to the GDELT Project.
import { FIPS } from './news-fips.js';

export const GDELT_ENDPOINT = 'https://api.gdeltproject.org/api/v2/doc/doc';
export const GDELT_CITATION = 'Fuente: GDELT Project (gdeltproject.org), API DOC 2.0.';
export const NEWS_METHOD = [
  'GDELT revisa medios de casi todos los países y asigna a cada medio un país. Se piden hasta 250 artículos, los más recientes primero, y se agrupan por medio.',
  '«Medios del país»: artículos de medios con sede en el país. Es el país del medio, no el lugar del que habla la noticia.',
  '«Sobre el país, en el mundo»: artículos de cualquier medio y en cualquier idioma cuyo texto nombra el país (GDELT busca también en sus traducciones al inglés). Nombrarlo no significa que la noticia trate principalmente de él.',
  'Un filtro por tema busca esas palabras en el titular y el texto del artículo (GDELT también busca en traducciones al inglés).',
  'GDELT añade artículos cada 15 minutos, pero un artículo puede tardar horas en aparecer. Cada consulta muestra cuándo se hizo.',
  'Se guardan sólo en memoria titular, enlace, medio, idioma y fecha. El texto pertenece a cada medio.'
];
const SPACING_MS = 5500;
const CACHE_MS = 15 * 60 * 1000;
const TIMEOUT_MS = 45000;
const TIMESPANS = { '24h': '24h', '3d': '3d', '7d': '7d' };
const cache = new Map();
let nextSlot = 0;

export const fipsFor = code => FIPS[code] || '';

/** Topic text kept to letters, digits, spaces, double quotes and hyphens: no GDELT operators from the user's text. */
export function cleanTopic(text) {
  return String(text || '').normalize('NFC').replace(/[^\p{L}\p{N}\s"-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
}

const phrase = t => (/\s/.test(t) && !t.includes('"') ? `"${t}"` : t);

/**
 * scope «medios»: articles of media based in the country (sourcecountry). scope «sobre»: articles of any medium of
 * the world, in any language, whose text (or GDELT's English translation) names the country (`name`, in English).
 */
export function buildNewsQuery(code, topic = '', { scope = 'medios', name = '' } = {}) {
  const fips = fipsFor(code);
  if (!fips) return '';
  const t = cleanTopic(topic);
  // Phrases of several words are searched as written; single words as they are.
  if (scope === 'sobre') {
    const n = cleanTopic(name).replace(/"/g, '');
    if (n.length < 3) return '';
    return t ? `"${n}" ${phrase(t)}` : `"${n}"`;
  }
  const codes = fips.split(',');
  const country = codes.length > 1 ? `(${codes.map(c => `sourcecountry:${c}`).join(' OR ')})` : `sourcecountry:${codes[0]}`;
  return t ? `${phrase(t)} ${country}` : country;
}

export function newsUrl(code, { topic = '', timespan = '24h', max = 250, scope = 'medios', name = '' } = {}) {
  const query = buildNewsQuery(code, topic, { scope, name });
  if (!query) return '';
  const u = new URL(GDELT_ENDPOINT);
  for (const [k, v] of Object.entries({ query, mode: 'artlist', format: 'json', sort: 'datedesc', timespan: TIMESPANS[timespan] || '24h', maxrecords: String(Math.min(Math.max(max, 1), 250)) })) u.searchParams.set(k, v);
  return u.toString();
}

const seenIso = v => { const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(String(v || '')); return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : ''; };
const safeUrl = v => { try { const u = new URL(String(v || '')); return ['https:', 'http:'].includes(u.protocol) ? u.toString() : ''; } catch { return ''; } };

/** GDELT artlist JSON → [{ url, title, domain, language, sourceCountry, seenAt }], invalid rows dropped. */
export function parseArticles(json) {
  const out = [], seen = new Set();
  for (const a of Array.isArray(json?.articles) ? json.articles : []) {
    const url = safeUrl(a?.url), title = String(a?.title || '').replace(/\s+/g, ' ').replace(/\s([,.:;!?])/g, '$1').trim().slice(0, 300);
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    out.push({ url, title, domain: String(a.domain || new URL(url).hostname).slice(0, 120), language: String(a.language || '').slice(0, 40), sourceCountry: String(a.sourcecountry || '').slice(0, 80), seenAt: seenIso(a.seendate) });
  }
  return out;
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Headlines of media of one country (ISO code). Cached 15 min per country, topic and span. Calls are spaced 5.5 s.
 * Returns { items, fetchedAt, query, cached, waited }.
 */
export async function fetchCountryNews(code, { topic = '', timespan = '24h', force = false, fetchImpl = fetch, now = Date.now, scope = 'medios', name = '' } = {}) {
  const url = newsUrl(code, { topic, timespan, scope, name });
  if (!url) throw new Error('GDELT no tiene un código de país para este territorio.');
  const hit = cache.get(url);
  if (hit && !force && now() - hit.at < CACHE_MS) return { ...hit.result, cached: true };
  // GDELT counts requests per connection: a VPN or a shared network can be throttled by other users' queries.
  // Its «429 Too Many Requests» carries no CORS header, so the browser reports it as a network failure: both cases
  // get one automatic retry after the spacing; then the user decides.
  for (let attempt = 0; ; attempt += 1) {
    try { return await fetchOnce(url, { timespan, fetchImpl, now }); }
    catch (err) { if (!(err.rateLimited || err.network) || attempt >= 1) throw err; }
  }
}

async function fetchOnce(url, { timespan, fetchImpl, now }) {
  const slot = Math.max(now(), nextSlot);
  nextSlot = slot + SPACING_MS;
  const waited = slot - now();
  if (waited > 0) await wait(waited);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response;
  try { response = await fetchImpl(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); }
  catch (err) {
    if (err?.name === 'AbortError') throw new Error('GDELT no respondió en 45 segundos. Inténtalo de nuevo más tarde.');
    throw Object.assign(new Error('GDELT no entregó la respuesta. Lo más probable es que haya limitado tu conexión: acepta una consulta cada 5 segundos por dirección IP y, cuando limita, el navegador sólo ve un fallo de conexión. Si usas una VPN o una red compartida, otras personas cuentan en ese límite: desactívala o espera unos minutos y pulsa de nuevo.'), { network: true });
  }
  finally { clearTimeout(timer); }
  const text = await response.text();
  if (response.status === 429 || /^Please limit requests/i.test(text)) {
    throw Object.assign(new Error('GDELT limitó la consulta: acepta una cada 5 segundos por conexión. Si usas una VPN o una red compartida, otras personas cuentan en ese límite; prueba sin VPN o más tarde.'), { rateLimited: true });
  }
  if (!response.ok) throw new Error(`GDELT respondió con el error ${response.status}.`);
  let json = {};
  try { json = text.trim() ? JSON.parse(text) : {}; } catch { throw new Error('GDELT devolvió una respuesta que no es JSON; no se muestra nada.'); }
  const result = { items: parseArticles(json), fetchedAt: new Date(now()).toISOString(), query: new URL(url).searchParams.get('query'), timespan };
  cache.set(url, { at: now(), result });
  if (cache.size > 100) cache.delete(cache.keys().next().value);
  return { ...result, cached: false };
}

/** For tests. */
export function resetNewsClient() { cache.clear(); nextSlot = 0; }
