// Open sources that complement GDELT in the country panel, read from the browser without keys:
// - Bluesky (AT Protocol, open source): public post search, app.bsky.feed.searchPosts on api.bsky.app.
// - Mastodon (open source): public hashtag timeline of mastodon.social (one server of the federated network).
// - Wikipedia (CC BY-SA): «Portal:Current events» of the last days, items that name the country, with their sources.
// Only text excerpts, author, date and links are kept, in memory. Posts belong to their authors; nothing is published.
// HTML from Mastodon and Wikipedia is parsed into an inert document and only its text and links are read.

export const BLUESKY_SEARCH = 'https://api.bsky.app/xrpc/app.bsky.feed.searchPosts';
export const MASTODON_SERVER = 'https://mastodon.social';
export const WIKIPEDIA_API = 'https://en.wikipedia.org/w/api.php';
const TIMEOUT_MS = 30000;
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map();

export const SOURCE_METHODS = {
  bluesky: [
    'Búsqueda pública de Bluesky (protocolo abierto AT, software de código abierto), sin cuenta ni clave: publicaciones recientes que contienen el nombre del país en español o en inglés.',
    'Son publicaciones de personas, medios y organizaciones, no noticias verificadas. Que nombren el país no significa que traten de él.',
    'Se muestran el autor, un extracto del texto, la fecha y el enlace que la publicación comparta. Nada se guarda ni se publica.'
  ],
  mastodon: [
    `Línea pública de la etiqueta del país en ${MASTODON_SERVER.replace('https://', '')}, un servidor de Mastodon (código abierto). La red está repartida en miles de servidores: esto es una muestra, no todo Mastodon.`,
    'Se busca la etiqueta con el nombre del país en español y en inglés (por ejemplo #colombia). Incluye medios que publican en Mastodon a través de puentes.',
    'Son publicaciones, no noticias verificadas. Se muestran autor, extracto, fecha y enlaces; nada se guarda ni se publica.'
  ],
  wikipedia: [
    'Portal «Current events» de la Wikipedia en inglés (licencia CC BY-SA): resumen diario de acontecimientos redactado por voluntarios, cada uno con sus fuentes.',
    'Se leen los últimos 3 días y se muestran los apartados que nombran el país, con el enlace a su fuente. No es instantáneo: se actualiza a lo largo del día.',
    'Nombrar el país no significa que el acontecimiento ocurra allí.'
  ]
};

const safeUrl = v => { try { const u = new URL(String(v || '')); return ['https:', 'http:'].includes(u.protocol) ? u.toString() : ''; } catch { return ''; } };
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const iso = v => (Number.isFinite(Date.parse(v)) ? new Date(Date.parse(v)).toISOString() : '');
/** Text and links of an HTML fragment, without running or inserting it. */
export function htmlText(html) {
  const doc = new DOMParser().parseFromString(`<body>${String(html || '')}</body>`, 'text/html');
  for (const br of doc.querySelectorAll('br,p,li')) br.append(' ');
  return { text: clip(doc.body.textContent, 600), links: [...doc.querySelectorAll('a[href]')].map(a => safeUrl(a.getAttribute('href'))).filter(Boolean) };
}

async function getJson(url, { fetchImpl = fetch, headers = {}, name }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try { res = await fetchImpl(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer', headers }); }
  catch (err) { throw new Error(err?.name === 'AbortError' ? `${name} no respondió en 30 segundos.` : `No se pudo conectar con ${name}: puede estar limitando tu conexión o no estar disponible.`); }
  finally { clearTimeout(timer); }
  if (res.status === 429) throw new Error(`${name} pide esperar antes de otra consulta. Inténtalo en unos minutos.`);
  if (!res.ok) throw new Error(`${name} respondió con el error ${res.status}.`);
  try { return await res.json(); } catch { throw new Error(`${name} devolvió una respuesta que no es JSON.`); }
}

async function cached(key, now, force, load) {
  const hit = cache.get(key);
  if (hit && !force && now() - hit.at < CACHE_MS) return { ...hit.result, cached: true };
  const result = await load();
  cache.set(key, { at: now(), result });
  if (cache.size > 100) cache.delete(cache.keys().next().value);
  return { ...result, cached: false };
}
const merge = lists => { const seen = new Set(), out = []; for (const i of lists.flat()) if (!seen.has(i.url)) { seen.add(i.url); out.push(i); } return out.sort((a, b) => (b.seenAt || '').localeCompare(a.seenAt || '')); };
const names = list => [...new Set(list.map(n => String(n || '').trim()).filter(n => n.length >= 3))].slice(0, 2);

// ── Bluesky ──────────────────────────────────────────────────────────────
export function parseBluesky(json) {
  const out = [];
  for (const p of Array.isArray(json?.posts) ? json.posts : []) {
    const m = /^at:\/\/(did:[a-z]+:[A-Za-z0-9._:%-]+)\/app\.bsky\.feed\.post\/([A-Za-z0-9]+)$/.exec(p?.uri || '');
    const handle = /^[A-Za-z0-9.-]{3,253}$/.test(p?.author?.handle || '') ? p.author.handle : '';
    if (!m) continue;
    const url = `https://bsky.app/profile/${encodeURIComponent(handle || m[1])}/post/${m[2]}`;
    const external = p.embed?.external || p.record?.embed?.external;
    out.push({ url, title: clip(p.record?.text, 300) || clip(external?.title, 300) || '(publicación sin texto)', author: clip(p.author?.displayName || handle, 80), domain: handle ? `@${handle}` : 'Bluesky',
      language: Array.isArray(p.record?.langs) ? String(p.record.langs[0] || '').slice(0, 10) : '', seenAt: iso(p.record?.createdAt || p.indexedAt), link: safeUrl(external?.uri), linkTitle: clip(external?.title, 200) });
  }
  return out;
}

export function fetchBluesky(country, { fetchImpl = fetch, now = Date.now, force = false } = {}) {
  const terms = names([country.name, country.en]);
  return cached(`bsky|${terms.join('|')}`, now, force, async () => {
    const lists = [];
    for (const q of terms) {
      const u = new URL(BLUESKY_SEARCH);
      u.searchParams.set('q', q); u.searchParams.set('sort', 'latest'); u.searchParams.set('limit', '100');
      lists.push(parseBluesky(await getJson(u.toString(), { fetchImpl, name: 'Bluesky' })));
    }
    return { items: merge(lists).slice(0, 200), fetchedAt: new Date(now()).toISOString(), query: terms.join(' · ') };
  });
}

// ── Mastodon ─────────────────────────────────────────────────────────────
export const hashtagOf = name => String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]/g, '').toLowerCase().slice(0, 60);

export function parseMastodon(json) {
  const out = [];
  for (const st of Array.isArray(json) ? json : []) {
    const url = safeUrl(st?.url || st?.uri);
    if (!url || st.visibility && st.visibility !== 'public') continue;
    const { text, links } = htmlText(st.content);
    const acct = clip(st.account?.acct, 120);
    const link = safeUrl(st.card?.url) || links.find(l => !/\/tags\//.test(l) && !l.startsWith(MASTODON_SERVER)) || '';
    out.push({ url, title: clip(text, 300) || '(publicación sin texto)', author: clip(st.account?.display_name || acct, 80), domain: acct ? `@${acct}` : 'Mastodon',
      language: String(st.language || '').slice(0, 10), seenAt: iso(st.created_at), link, linkTitle: clip(st.card?.title, 200) });
  }
  return out;
}

export function fetchMastodon(country, { fetchImpl = fetch, now = Date.now, force = false } = {}) {
  const tags = [...new Set([hashtagOf(country.name), hashtagOf(country.en)].filter(t => t.length >= 3))];
  return cached(`masto|${tags.join('|')}`, now, force, async () => {
    const lists = [];
    for (const t of tags) lists.push(parseMastodon(await getJson(`${MASTODON_SERVER}/api/v1/timelines/tag/${encodeURIComponent(t)}?limit=40`, { fetchImpl, name: 'Mastodon' })));
    return { items: merge(lists).slice(0, 80), fetchedAt: new Date(now()).toISOString(), query: tags.map(t => `#${t}`).join(' · ') };
  });
}

// ── Wikipedia: Portal:Current events ─────────────────────────────────────
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const currentEventsPage = date => `Portal:Current events/${date.getUTCFullYear()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;

/** Leaf items of a day's page that name the country (any of `terms`), with the sources cited in them. */
export function parseCurrentEvents(html, terms, day) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  const words = terms.map(t => new RegExp(`(^|[^\\p{L}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}]|$)`, 'iu'));
  const out = [];
  const page = `https://en.wikipedia.org/wiki/${encodeURIComponent(currentEventsPage(day).replace(/ /g, '_'))}`;
  for (const li of doc.querySelectorAll('li')) {
    if (li.querySelector('ul,ol')) continue;
    const text = clip(li.textContent, 500);
    if (!words.some(w => w.test(text))) continue;
    const sources = [...li.querySelectorAll('a.external[href], a[rel~="nofollow"][href]')].map(a => safeUrl(a.getAttribute('href'))).filter(Boolean);
    const context = clip([...ancestors(li)].reverse().join(' › '), 160);
    out.push({ url: sources[0] || `${page}#evento-${out.length + 1}`, title: text.replace(/\s*\([^)]*\)\s*$/, '') || text,
      author: context, domain: 'Wikipedia · Current events', language: 'en', seenAt: day.toISOString(), link: sources[0] || '', linkTitle: sources.length ? `${sources.length} fuente(s) citada(s)` : '' });
  }
  return out;
}
function* ancestors(li) {
  for (let n = li.parentElement?.closest('li'); n; n = n.parentElement?.closest('li')) {
    const own = [...n.childNodes].filter(c => c.nodeName !== 'UL' && c.nodeName !== 'OL').map(c => c.textContent).join('').trim();
    if (own) yield own;
  }
}

export function fetchWikipediaEvents(country, { fetchImpl = fetch, now = Date.now, force = false, days = 3 } = {}) {
  const terms = names([country.en, ...(country.alt || []).filter(a => !a.includes('.'))]);
  return cached(`wiki|${country.code}|${new Date(now()).toISOString().slice(0, 13)}`, now, force, async () => {
    const lists = [];
    for (let i = 0; i < days; i += 1) {
      const day = new Date(Date.UTC(new Date(now()).getUTCFullYear(), new Date(now()).getUTCMonth(), new Date(now()).getUTCDate() - i));
      const u = new URL(WIKIPEDIA_API);
      for (const [k, v] of Object.entries({ action: 'parse', page: currentEventsPage(day), prop: 'text', formatversion: '2', format: 'json', origin: '*', redirects: '1' })) u.searchParams.set(k, v);
      const json = await getJson(u.toString(), { fetchImpl, name: 'Wikipedia', headers: { 'Api-User-Agent': 'VideoScope (https://videoscope.historiasclinicas.net)' } });
      if (json?.error?.code === 'missingtitle') continue; // the page of today may not exist yet
      if (json?.error) throw new Error(`Wikipedia respondió: ${clip(json.error.info, 160)}`);
      lists.push(parseCurrentEvents(json?.parse?.text, terms, day));
    }
    return { items: merge(lists).slice(0, 100), fetchedAt: new Date(now()).toISOString(), query: terms.join(' · ') };
  });
}

/** For tests. */
export function resetSources() { cache.clear(); }
