import { authorizedFeed } from './feed-sources.js';

export const MAX_FEED_BYTES = 2 * 1024 * 1024;
export const FEED_TIMEOUT_MS = 12_000;
const MAX_FEED_ITEMS = 100;
const XML_MIME_TYPES = new Set(['application/xml', 'text/xml', 'application/rss+xml', 'application/atom+xml']);

function firstText(parent, selectors) {
  for (const selector of selectors) {
    const node = parent.querySelector(selector);
    if (node?.textContent?.trim()) return node.textContent.trim();
  }
  return '';
}

function safeUrl(value, base) {
  try {
    const url = base ? new URL(value, base) : new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

function assertXmlSafe(xmlText) {
  if (new TextEncoder().encode(xmlText).byteLength > MAX_FEED_BYTES) throw new Error('El feed supera el límite de lectura de 2 MB.');
  if (/<!DOCTYPE|<!ENTITY/i.test(xmlText)) throw new Error('El XML contiene declaraciones DTD o entidades no permitidas.');
}

export function parseFeed(xmlText, baseUrl = '') {
  if (typeof xmlText !== 'string') throw new Error('El contenido XML debe ser texto.');
  assertXmlSafe(xmlText);
  if (typeof DOMParser === 'undefined') throw new Error('El lector RSS necesita un navegador compatible.');
  const xml = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (xml.querySelector('parsererror')) throw new Error('El archivo no contiene XML válido.');
  const root = xml.documentElement?.localName?.toLowerCase();
  if (!['rss', 'feed', 'rdf'].includes(root)) throw new Error('No se reconoce el formato RSS o Atom.');
  const atom = root === 'feed';
  const entries = [...xml.querySelectorAll(atom ? 'feed > entry' : 'item')].slice(0, MAX_FEED_ITEMS);
  const title = firstText(xml, atom ? ['feed > title'] : ['channel > title', 'rss > channel > title']) || 'Fuente RSS';
  const items = entries.map(entry => {
    const links = [...entry.querySelectorAll('link[href]')];
    const linkNode = links.find(node => !node.getAttribute('rel') || node.getAttribute('rel') === 'alternate') || links[0];
    const rawLink = linkNode?.getAttribute('href') || firstText(entry, ['link']);
    const descriptionNode = entry.querySelector('description, summary, content\\:encoded, content');
    const published = firstText(entry, ['pubDate', 'published', 'updated', 'dc\\:date']);
    return {
      title: (firstText(entry, ['title']) || 'Sin título').slice(0, 500),
      link: safeUrl(rawLink, baseUrl),
      published: published.slice(0, 100),
      description: descriptionNode?.textContent?.trim().slice(0, 1200) || '',
      author: firstText(entry, ['author > name', 'author', 'dc\\:creator']).slice(0, 200)
    };
  }).filter(item => item.link);
  return { title: title.slice(0, 500), items };
}

async function readLimitedBody(response) {
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_FEED_BYTES) {
    await response.body?.cancel();
    throw new Error('El feed supera el límite de lectura de 2 MB.');
  }
  if (!response.body?.getReader) {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > MAX_FEED_BYTES) throw new Error('El feed supera el límite de lectura de 2 MB.');
    return new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_FEED_BYTES) {
        await reader.cancel();
        throw new Error('El feed supera el límite de lectura de 2 MB.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

export async function loadFeedFromUrl(input, signal, timeoutMs = FEED_TIMEOUT_MS) {
  let url;
  try { url = new URL(input); } catch { throw new Error('Introduce la URL completa de un feed RSS/Atom.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('Para leer una URL remota usa HTTPS, sin credenciales, parámetros ni fragmentos.');
  }
  const authorized = authorizedFeed(url.href);
  if (!authorized) throw new Error('Este dominio no está autorizado en la lista CSP de fuentes remotas. Usa la importación local o solicita su evaluación.');

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  const onAbort = () => controller.abort(signal.reason);
  if (signal?.aborted) onAbort();
  else signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const response = await fetch(url.href, {
      method: 'GET', signal: controller.signal, cache: 'no-store', credentials: 'omit',
      redirect: 'error', referrerPolicy: 'no-referrer', mode: 'cors'
    });
    if (!response.ok) throw new Error(`El servidor de la fuente respondió HTTP ${response.status}.`);
    const finalUrl = new URL(response.url || url.href);
    if (finalUrl.protocol !== 'https:' || finalUrl.origin !== authorized.origin || finalUrl.pathname !== new URL(authorized.url).pathname || finalUrl.username || finalUrl.password || finalUrl.search || finalUrl.hash) {
      throw new Error('La fuente redirigió a una URL fuera de la ruta autorizada; se bloqueó la respuesta.');
    }
    if (response.redirected) throw new Error('La fuente respondió mediante redirección; se bloqueó para exigir una ruta directa autorizada.');
    const mime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (mime && !XML_MIME_TYPES.has(mime)) throw new Error('La fuente no devolvió un tipo de contenido XML admitido.');
    const text = await readLimitedBody(response);
    return parseFeed(text, finalUrl.href);
  } catch (error) {
    if (error.message?.includes('límite') || error.message?.includes('redireccionó') || error.message?.includes('tipo de contenido') || error.message?.includes('DTD') || error.message?.includes('HTTP ')) throw error;
    if (timedOut) throw new Error(`La fuente tardó más de ${Math.ceil(timeoutMs / 1000)} segundos. Inténtalo de nuevo o importa un archivo XML local.`);
    if (signal?.aborted) throw new Error('Se canceló la lectura del feed.');
    if (error instanceof TypeError || error.name === 'AbortError') {
      throw new Error('La lectura fue bloqueada por CORS o la fuente no está disponible. Descarga el XML y ábrelo localmente.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function loadFeedFile(file) {
  if (!file) throw new Error('Selecciona un archivo XML, RSS o Atom.');
  if (file.size > MAX_FEED_BYTES) throw new Error('El archivo supera el límite de lectura de 2 MB.');
  return parseFeed(await file.text());
}
