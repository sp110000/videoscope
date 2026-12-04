// Structure of the titles of reference channels: length, patterns and terms. It DESCRIBES what the channels
// publish; it does not say which titles work better (no views are used) and nothing here is stored.

const STOP_WORDS = new Set(`a al algo algún alguna algunas alguno algunos ante antes aquí así aun aunque bajo bien cada casi como cómo con contra cual
cuál cuales cuando cuándo de del desde donde dónde dos el él ella ellas ellos en entre era es esa esas ese eso esos esta está están estas este esto estos
fue fueron ha hace hacia han hasta hay la las le les lo los más me mi mis muy nada ni no nos o os otra otras otro otros para pero poco por porque qué que
quien quién se sea ser si sí sin sobre su sus también tan te tiene todo todos tu tú tus un una uno unos y ya yo vs
about after all also and any are as at be been but by can could did do does for from had has have how if in into is it its just more most my new no
not now of off on one only or our out over so some than that the their them then there these they this to too up us was we were what when where which
who why will with you your`.split(/\s+/));

const SEGMENTER = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('es', { granularity: 'grapheme' }) : null;
/** Visible characters (an emoji or an accented letter counts as one). */
export const visibleLength = text => (SEGMENTER ? [...SEGMENTER.segment(text)].length : Array.from(text).length);

/** Patterns counted in each title. The definitions are shown to the user as the method. */
export const PATTERNS = [
  { key: 'number', label: 'Contiene cifras', test: t => /\p{Nd}/u.test(t) },
  { key: 'startsWithNumber', label: 'Empieza por una cifra', test: t => /^[^\p{L}]*\p{Nd}/u.test(t) },
  { key: 'question', label: 'Pregunta (¿ o ?)', test: t => /[¿?]/.test(t) },
  { key: 'exclamation', label: 'Exclamación (¡ o !)', test: t => /[¡!]/.test(t) },
  { key: 'separator', label: 'Dos partes separadas por «:», «|» o guion entre espacios', test: t => /(?<!\d):(?!\d)|\||\s[-–—]\s/.test(t) },
  { key: 'brackets', label: 'Texto entre paréntesis o corchetes', test: t => /\([^)]+\)|\[[^\]]+\]/.test(t) },
  { key: 'capsWord', label: 'Palabra en mayúsculas (3 letras o más; incluye siglas)', test: t => /(?<![\p{L}\p{N}])\p{Lu}{3,}(?![\p{L}\p{N}])/u.test(t) },
  { key: 'emoji', label: 'Emoji', test: t => /\p{Extended_Pictographic}/u.test(t) },
  { key: 'hashtag', label: 'Hashtag (#…)', test: t => /(^|\s)#[\p{L}\p{N}_]+/u.test(t) },
  { key: 'year', label: 'Año (1900–2099)', test: t => /(?<!\d)(19|20)\d{2}(?!\d)/.test(t) }
];

/** Distinct content words of a title: lower case, 3+ characters with a letter, without stop words. */
export function titleTerms(title) {
  const words = String(title || '').toLocaleLowerCase('es').normalize('NFC').match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu) || [];
  return [...new Set(words.filter(w => w.length >= 3 && /\p{L}/u.test(w) && !STOP_WORDS.has(w)))];
}

export function titleFeatures(title) {
  const text = String(title || '').trim();
  return {
    chars: visibleLength(text),
    words: (text.match(/[\p{L}\p{N}]+/gu) || []).length,
    patterns: Object.fromEntries(PATTERNS.map(p => [p.key, p.test(text)])),
    terms: titleTerms(text)
  };
}

/** Linear-interpolation quantile of a sorted array (same as a spreadsheet's PERCENTILE.INC). */
export function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
const spread = values => {
  const s = [...values].sort((a, b) => a - b);
  return { min: s[0] ?? null, p25: quantile(s, 0.25), median: quantile(s, 0.5), p75: quantile(s, 0.75), max: s[s.length - 1] ?? null };
};

export const SHORT_MAX_SECONDS = 180;
export const MIN_SAMPLE = 10;

/**
 * items: [{ channelId, channelTitle, videoId, title, publishedAt, durationSeconds }]. duration: 'all' | 'short' (≤3 min)
 * | 'long' (>3 min); videos without a known duration are left out of both duration groups.
 */
export function describeTitles(items, { duration = 'all', topTerms = 25 } = {}) {
  const selected = (items || []).filter(item => item?.title && (duration === 'all'
    || (typeof item.durationSeconds === 'number' && (duration === 'short' ? item.durationSeconds <= SHORT_MAX_SECONDS : item.durationSeconds > SHORT_MAX_SECONDS))));
  const rows = selected.map(item => ({ ...item, ...titleFeatures(item.title) }));
  const shares = list => Object.fromEntries(PATTERNS.map(p => [p.key, list.length ? list.filter(r => r.patterns[p.key]).length / list.length : null]));
  const byChannel = new Map();
  for (const row of rows) {
    if (!byChannel.has(row.channelId)) byChannel.set(row.channelId, { channelId: row.channelId, channelTitle: row.channelTitle || row.channelId, rows: [] });
    byChannel.get(row.channelId).rows.push(row);
  }
  const channels = [...byChannel.values()].map(c => ({
    channelId: c.channelId, channelTitle: c.channelTitle, count: c.rows.length,
    chars: spread(c.rows.map(r => r.chars)), words: spread(c.rows.map(r => r.words)), patterns: shares(c.rows)
  })).sort((a, b) => b.count - a.count || a.channelTitle.localeCompare(b.channelTitle, 'es'));
  const termStats = new Map();
  for (const row of rows) for (const term of row.terms) {
    if (!termStats.has(term)) termStats.set(term, { term, titles: 0, channels: new Set() });
    const t = termStats.get(term); t.titles += 1; t.channels.add(row.channelId);
  }
  const terms = [...termStats.values()].filter(t => t.titles >= 2)
    .map(t => ({ term: t.term, titles: t.titles, channels: t.channels.size, share: t.titles / rows.length }))
    .sort((a, b) => b.titles - a.titles || b.channels - a.channels || a.term.localeCompare(b.term, 'es')).slice(0, topTerms);
  const knownDuration = (items || []).filter(i => i?.title && typeof i.durationSeconds === 'number').length;
  const pooled = shares(rows);
  return {
    duration, count: rows.length, channelCount: channels.length, withoutDuration: (items || []).filter(i => i?.title).length - knownDuration,
    chars: spread(rows.map(r => r.chars)), words: spread(rows.map(r => r.words)),
    patterns: PATTERNS.map(p => ({ key: p.key, label: p.label, count: rows.filter(r => r.patterns[p.key]).length, share: pooled[p.key] })),
    terms, channels, smallSample: rows.length < MIN_SAMPLE,
    // A channel with many uploads would otherwise dominate the pooled figures; say so when counts are unbalanced.
    unbalanced: channels.length > 1 && channels[0].count > 2 * channels[channels.length - 1].count
  };
}

export const METHOD = [
  'Fuente: títulos de las subidas más recientes de cada canal (hasta 50), leídos con playlistItems.list, y su duración con videos.list.',
  'Longitud en caracteres visibles (un emoji cuenta como uno). La «mitad central» va del percentil 25 al 75.',
  'Términos: palabras de 3 o más caracteres sin palabras vacías, contadas una vez por título; se listan las que aparecen en al menos 2 títulos.',
  'Duración: «hasta 3 min» no equivale a Shorts; YouTube no lo indica en la API.',
  'Describe lo que publican tus referencias. No usa vistas ni indica qué títulos funcionan mejor. Los títulos se analizan en memoria y no se guardan.'
];

const pct = share => `${Math.round(share * 100)} %`;
const num = n => (Number.isInteger(n) ? String(n) : n.toLocaleString('es-CO', { maximumFractionDigits: 1 }));

/** Where a candidate title stands against a description. Statements only: no score, no verdict. */
export function compareTitle(title, summary) {
  const text = String(title || '').trim();
  if (!text || !summary?.count) return [];
  const f = titleFeatures(text);
  const out = [];
  const { p25, median, p75 } = summary.chars;
  const position = f.chars < p25 ? 'más corto que la mitad central' : f.chars > p75 ? 'más largo que la mitad central' : 'dentro de la mitad central';
  out.push({ criterion: 'Longitud', text: `${f.chars} caracteres: ${position} de los ${summary.count} títulos de referencia (${num(p25)}–${num(p75)}; mediana ${num(median)}).` });
  for (const p of summary.patterns) {
    if (f.patterns[p.key]) out.push({ criterion: p.label, text: `Lo usa, como el ${pct(p.share)} de las referencias.` });
    else if (p.share >= 0.5) out.push({ criterion: p.label, text: `No lo usa; el ${pct(p.share)} de las referencias sí.` });
  }
  const known = new Map(summary.terms.map(t => [t.term, t]));
  const shared = f.terms.filter(t => known.has(t)).map(t => `${t} (${known.get(t).titles} títulos, ${known.get(t).channels} canal(es))`);
  out.push({ criterion: 'Términos', text: shared.length ? `Comparte con las referencias: ${shared.join(', ')}.` : 'Ninguno de sus términos está entre los frecuentes de las referencias.' });
  if (summary.smallSample) out.push({ criterion: 'Muestra', text: `Sólo ${summary.count} títulos: las proporciones cambian mucho con pocos casos.` });
  out.push({ criterion: 'Alcance', text: 'Parecerse a las referencias no garantiza resultados; diferenciarse puede ser intencionado.' });
  return out;
}
