// Monetization signals of a reference channel: what its public data shows it promotes, never what it earns.
// Pure module (tested in Node). Every signal keeps the video it comes from; there is no score.

/** What cannot be known from outside, shown next to every result. */
export const UNKNOWNS = 'Desde fuera no se puede saber: si el canal está en el Programa de Socios, cuánto gana por anuncios, membresías, Super Thanks, Shopping o YouTube Premium, su RPM o CPM, cuántos miembros tiene, los patrocinios no declarados ni lo que se paga por ninguno.';

export const KINDS = {
  donations: 'Donaciones o mecenazgo',
  affiliate: 'Enlaces de afiliado',
  store: 'Tienda o productos propios',
  courses: 'Cursos o formación de pago',
  sponsor: 'Patrocinio mencionado',
  code: 'Código de descuento'
};

// Hosts are matched on the link's host name, the host itself or any subdomain of it.
const HOSTS = {
  donations: ['patreon.com', 'ko-fi.com', 'buymeacoffee.com', 'paypal.me', 'liberapay.com', 'apoia.se', 'opencollective.com', 'streamlabs.com', 'streamelements.com', 'flattr.com'],
  affiliate: ['amzn.to', 'amzn.eu', 'a.co', 'geni.us', 'shareasale.com', 'awin1.com', 'click.linksynergy.com', 'go.skimresources.com', 'rstyle.me', 'shopmy.us', 'howl.me', 'kit.co'],
  store: ['teespring.com', 'spring.com', 'creator-spring.com', 'fourthwall.com', 'redbubble.com', 'spreadshirt.com', 'merchbar.com', 'bonfire.com', 'gumroad.com', 'etsy.com', 'myshopify.com'],
  courses: ['hotmart.com', 'udemy.com', 'domestika.org', 'teachable.com', 'thinkific.com', 'skool.com', 'kajabi.com', 'podia.com', 'crehana.com', 'skillshare.com']
};
// Query parameters commonly used for affiliate attribution, on any host.
const AFFILIATE_PARAMS = ['tag', 'aff', 'affiliate', 'aff_id', 'affid', 'ref', 'irclickid', 'utm_campaign=affiliate'];
const TEXT_RULES = {
  sponsor: /\b(patrocinad[oa] por|patrocinio de|gracias a .{1,60} por patrocinar|sponsored by|this video is sponsored|en colaboraci[oó]n con|publicidad pagada|paid promotion)\b/i,
  code: /\b(c[oó]digo|code|cup[oó]n|coupon)\b[^.\n]{0,40}?\b(descuento|discount|off|%)/i
};

export const METHOD = [
  'Fuente: la descripción pública de las 50 subidas más recientes de cada canal (videos.list) y, aparte, la búsqueda de YouTube de videos que el propio creador declaró como promoción pagada (search.list con videoPaidProductPlacement=true).',
  `Enlaces: se clasifican por su dominio (${Object.entries(HOSTS).map(([k, hosts]) => `${KINDS[k].toLowerCase()}: ${hosts.join(', ')}`).join('; ')}) y, cualquier dominio, por parámetros de atribución de afiliados (${AFFILIATE_PARAMS.join(', ')}).`,
  'Texto: «patrocinado por», «sponsored by» y expresiones parecidas cuentan como patrocinio mencionado; «código … descuento» y parecidas, como código de descuento.',
  'Un enlace o una mención indican que el canal promociona algo, no que gane dinero con ello ni cuánto. Un enlace acortado (bit.ly y similares) no se abre ni se clasifica.',
  'La lista de promociones declaradas sólo incluye lo que el creador marcó en YouTube; un patrocinio sin declarar no aparece. No se lee la página del canal (botón «Unirse», estante de productos): sería extraer datos fuera de la API.',
  'No hay puntuación ni estimación de ingresos. Los datos se analizan en memoria y no se guardan.'
];

const URL_RE = /https?:\/\/[^\s<>"'()]+/gi;

function hostMatches(host, list) {
  return list.some(h => host === h || host.endsWith(`.${h}`));
}

/** Kind of a single link, or null. */
export function classifyLink(raw) {
  let url;
  try { url = new URL(raw.replace(/[.,;:!?]+$/, '')); } catch { return null; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  for (const kind of ['donations', 'courses', 'store', 'affiliate']) if (hostMatches(host, HOSTS[kind])) return { kind, host };
  if (/^amazon\.[a-z.]+$/.test(host) && url.searchParams.has('tag')) return { kind: 'affiliate', host };
  const query = url.search.toLowerCase();
  if (AFFILIATE_PARAMS.some(p => (p.includes('=') ? query.includes(p) : url.searchParams.has(p)))) return { kind: 'affiliate', host };
  return null;
}

/** Signals in one description: [{ kind, evidence }]. Evidence is the host or the matched words, never the full text. */
export function signalsIn(description) {
  const text = String(description || '').slice(0, 5000);
  const found = [];
  const seen = new Set();
  for (const match of text.matchAll(URL_RE)) {
    const c = classifyLink(match[0]);
    if (c && !seen.has(`${c.kind}:${c.host}`)) { seen.add(`${c.kind}:${c.host}`); found.push({ kind: c.kind, evidence: c.host }); }
  }
  for (const [kind, re] of Object.entries(TEXT_RULES)) {
    const m = text.match(re);
    if (m) found.push({ kind, evidence: `«${m[0].trim().slice(0, 60)}»` });
  }
  return found;
}

/**
 * Per channel: how many of its analysed uploads show each kind of signal, with up to 3 example videos per kind,
 * plus the videos the creator declared as paid promotion (when that search ran).
 * @param {Array<{channelId, channelTitle, videoId, title, description}>} uploads
 * @param {Object<string, {ids: string[], complete: boolean}>|null} declared  channelId → declared video ids
 */
export function describeSignals(uploads, declared = null) {
  const byChannel = new Map();
  for (const u of uploads) {
    if (!byChannel.has(u.channelId)) byChannel.set(u.channelId, { channelId: u.channelId, channelTitle: u.channelTitle, analysed: 0, kinds: {} });
    const c = byChannel.get(u.channelId);
    c.analysed += 1;
    const kindsHere = new Map();
    for (const s of signalsIn(u.description)) if (!kindsHere.has(s.kind)) kindsHere.set(s.kind, s.evidence);
    for (const [kind, evidence] of kindsHere) {
      const k = c.kinds[kind] || (c.kinds[kind] = { kind, label: KINDS[kind], videos: 0, examples: [] });
      k.videos += 1;
      if (k.examples.length < 3) k.examples.push({ videoId: u.videoId, title: u.title, evidence });
    }
  }
  for (const c of byChannel.values()) {
    c.kinds = Object.keys(KINDS).filter(k => c.kinds[k]).map(k => c.kinds[k]);
    const d = declared?.[c.channelId];
    c.declared = d ? { count: d.ids.length, ids: d.ids.slice(0, 50), complete: d.complete } : null;
    c.declaredRecent = d ? uploads.filter(u => u.channelId === c.channelId && d.ids.includes(u.videoId)).length : null;
  }
  return [...byChannel.values()];
}
