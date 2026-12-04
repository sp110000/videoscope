const MAX_OPML_BYTES = 1024 * 1024;
const MAX_OUTLINES = 500;

function safeHttpUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return '';
    return url.href;
  } catch { return ''; }
}

function assertSafeXml(text) {
  if (new TextEncoder().encode(text).byteLength > MAX_OPML_BYTES) throw new Error('El OPML supera el límite de 1 MB.');
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('El OPML contiene declaraciones XML no permitidas.');
}

export function parseOpml(text) {
  if (typeof text !== 'string') throw new Error('El OPML debe ser texto XML.');
  assertSafeXml(text);
  if (typeof DOMParser === 'undefined') throw new Error('La importación OPML necesita un navegador compatible.');
  const xml = new DOMParser().parseFromString(text, 'application/xml');
  if (xml.querySelector('parsererror')) throw new Error('El archivo OPML no contiene XML válido.');
  if (xml.documentElement?.localName?.toLowerCase() !== 'opml') throw new Error('El archivo no tiene formato OPML.');
  const outlines = [...xml.querySelectorAll('body outline[xmlUrl]')];
  if (outlines.length > MAX_OUTLINES) throw new Error(`OPML admite hasta ${MAX_OUTLINES} fuentes.`);
  const records = [];
  const seen = new Set();
  for (const outline of outlines) {
    const url = safeHttpUrl(outline.getAttribute('xmlUrl') || '');
    if (!url || seen.has(url)) continue;
    seen.add(url);
    records.push({
      title: (outline.getAttribute('title') || outline.getAttribute('text') || 'Fuente OPML').slice(0, 120),
      url,
      category: (outline.getAttribute('category') || '').slice(0, 80),
      country: '',
      language: '',
      active: false
    });
  }
  return records;
}

export function createOpml(sources, date = new Date().toISOString()) {
  if (!Array.isArray(sources) || sources.length > MAX_OUTLINES) throw new Error(`OPML admite hasta ${MAX_OUTLINES} fuentes.`);
  if (!Number.isFinite(Date.parse(date))) throw new Error('La fecha OPML no es válida.');
  const escapeXml = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const outlines = sources.map(source => {
    const url = safeHttpUrl(source.url);
    if (!url) throw new Error(`La fuente “${source.title}” no tiene una URL HTTPS válida para exportar.`);
    return `    <outline text="${escapeXml(source.title)}" title="${escapeXml(source.title)}" type="rss" xmlUrl="${escapeXml(url)}" category="${escapeXml(source.category)}"/>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head><title>VideoScope - Directorio de fuentes</title><dateCreated>${escapeXml(date)}</dateCreated></head>\n  <body>\n${outlines.join('\n')}\n  </body>\n</opml>`;
}

export async function parseOpmlFile(file) {
  if (!file) throw new Error('Selecciona un archivo OPML.');
  if (file.size > MAX_OPML_BYTES) throw new Error('El archivo OPML supera el límite de 1 MB.');
  return parseOpml(await file.text());
}
