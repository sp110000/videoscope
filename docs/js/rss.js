function firstText(parent, selectors) {
  for (const selector of selectors) {
    const node = parent.querySelector(selector);
    if (node?.textContent?.trim()) return node.textContent.trim();
  }
  return '';
}

function safeUrl(value, base) {
  try {
    const url = new URL(value, base);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

export function parseFeed(xmlText, baseUrl = '') {
  if (typeof DOMParser === 'undefined') throw new Error('El lector RSS necesita un navegador compatible.');
  const xml = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (xml.querySelector('parsererror')) throw new Error('El archivo no contiene XML válido.');
  const root = xml.documentElement?.localName?.toLowerCase();
  if (!['rss', 'feed', 'rdf'].includes(root)) throw new Error('No se reconoce el formato RSS o Atom.');
  const atom = root === 'feed';
  const entries = [...xml.querySelectorAll(atom ? 'feed > entry' : 'item')].slice(0, 100);
  const title = firstText(xml, atom ? ['feed > title'] : ['channel > title', 'rss > channel > title']) || 'Fuente RSS';
  const items = entries.map(entry => {
    const links = [...entry.querySelectorAll('link[href]')];
    const linkNode = links.find(node => !node.getAttribute('rel') || node.getAttribute('rel') === 'alternate') || links[0];
    const rawLink = linkNode?.getAttribute('href') || firstText(entry, ['link']);
    const descriptionNode = entry.querySelector('description, summary, content\\:encoded, content');
    const published = firstText(entry, ['pubDate', 'published', 'updated', 'dc\\:date']);
    return {
      title: firstText(entry, ['title']) || 'Sin título',
      link: safeUrl(rawLink, baseUrl),
      published,
      description: descriptionNode?.textContent?.trim().slice(0, 1200) || '',
      author: firstText(entry, ['author > name', 'author', 'dc\\:creator'])
    };
  }).filter(item => item.link);
  return { title, items };
}

export async function loadFeedFromUrl(input, signal) {
  let url;
  try { url = new URL(input); } catch { throw new Error('Introduce la URL completa de un feed RSS/Atom.'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Para leer una URL usa HTTPS; para feeds HTTP, descárgalos y abre el XML local.');
  let response;
  try { response = await fetch(url.href, { signal, cache: 'no-store', referrerPolicy: 'no-referrer' }); }
  catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('El feed no permite lectura directa desde el navegador (CORS) o no está disponible. Descarga el XML y ábrelo como archivo local.');
  }
  if (!response.ok) throw new Error(`El servidor de la fuente respondió HTTP ${response.status}.`);
  const text = await response.text();
  if (text.length > 2_000_000) throw new Error('El feed supera el límite de lectura de 2 MB.');
  return parseFeed(text, url.href);
}

export async function loadFeedFile(file) {
  if (!file) throw new Error('Selecciona un archivo XML, RSS o Atom.');
  if (file.size > 2_000_000) throw new Error('El archivo supera el límite de lectura de 2 MB.');
  return parseFeed(await file.text());
}
