// Pure calculations over official YouTube data and the user's own text: outliers, audience questions, observed
// demand, chapters and view rate. Nothing here estimates search volume, revenue or future performance.

const DAY = 864e5;
export const median = nums => {
  const s = nums.filter(n => Number.isFinite(n)).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const ageDays = (iso, now) => { const t = Date.parse(iso); return Number.isFinite(t) ? (now - t) / DAY : null; };

// ── Outliers ──────────────────────────────────────────────────────────────
export const OUTLIER_MIN_SAMPLE = 5;
export const OUTLIER_METHOD = [
  'Para cada canal se toman sus subidas recientes (hasta 50) con vistas públicas y al menos 7 días publicadas; las más nuevas aún están acumulando vistas y se excluyen.',
  'Destaca = vistas del video ÷ mediana de vistas de esas subidas del mismo canal, igual o mayor que el factor elegido. La mediana no se deja arrastrar por un único éxito.',
  `Un canal con menos de ${OUTLIER_MIN_SAMPLE} subidas comparables no se evalúa.`,
  'Los videos más antiguos tuvieron más tiempo para sumar vistas: por eso se muestran también la edad y las vistas por día. Destacar no explica por qué: revisa el tema, el título, la miniatura y el momento.'
];

/** items: [{ channelId, channelTitle, videoId, title, publishedAt, views }]. */
export function findOutliers(items, { now = Date.now(), factor = 3, minAgeDays = 7 } = {}) {
  const byChannel = new Map();
  let tooRecent = 0, noViews = 0;
  for (const v of items) {
    if (!byChannel.has(v.channelId)) byChannel.set(v.channelId, { channelId: v.channelId, channelTitle: v.channelTitle || v.channelId, videos: [] });
    const age = ageDays(v.publishedAt, now);
    if (!Number.isFinite(v.views)) { noViews += 1; continue; }
    if (age === null || age < minAgeDays) { tooRecent += 1; continue; }
    byChannel.get(v.channelId).videos.push({ ...v, ageDays: age, viewsPerDay: v.views / Math.max(age, 1) });
  }
  const channels = [...byChannel.values()].map(c => {
    const med = median(c.videos.map(v => v.views));
    const evaluable = c.videos.length >= OUTLIER_MIN_SAMPLE && med > 0;
    const outliers = evaluable ? c.videos.map(v => ({ ...v, ratio: v.views / med })).filter(v => v.ratio >= factor).sort((a, b) => b.ratio - a.ratio) : [];
    return { channelId: c.channelId, channelTitle: c.channelTitle, sample: c.videos.length, median: med, evaluable,
      outliers: outliers.map(({ videoId, title, views, ratio, ageDays: a, viewsPerDay }) => ({ videoId, title, views, ratio, ageDays: Math.floor(a), viewsPerDay })) };
  });
  return { channels, tooRecent, noViews, factor };
}

// ── Audience questions in comments ─────────────────────────────────────────
const QUESTION_START = /^(qu[eé]|c[oó]mo|cu[aá]l(es)?|cu[aá]ndo|d[oó]nde|por ?qu[eé]|qui[eé]n(es)?|cu[aá]nto?s?|se puede|alguien sabe|how|what|why|when|where|which|who|can|is|are|does|do|should)\b/i;
const STOP = new Set(('de la que el en y a los se del las un por con no una su para es al lo como más mas o pero sus le ya ha me si sin sobre este ese esta eso hay muy también tambien ' +
  'yo tu tú te mi mis qué que cómo como cuál cual cuándo cuando dónde donde por porque quién quien cuánto cuanto alguien sabe puede pueden hace hacer ser son fue era tiene tienen ' +
  'video vídeo videos canal gracias hola saludos the a an and or of to in on for is are it this that you your my what how why when where which who can do does should with be').split(' '));
export const isQuestion = text => /[?¿]/.test(text) || QUESTION_START.test(text.trim());
const words = text => (text.toLowerCase().normalize('NFC').match(/[\p{L}\p{N}]{3,}/gu) || []).filter(w => !STOP.has(w) && !/^\d+$/.test(w));

export const QUESTION_METHOD = [
  'Se leen hasta 100 comentarios principales del video, en el orden de relevancia que decide YouTube (1 unidad de cuota). Las respuestas no se leen.',
  'Pregunta = el comentario contiene «?» o «¿», o empieza por una palabra interrogativa (qué, cómo, por qué, how, why…). Es una regla simple: puede fallar con ironía o preguntas retóricas.',
  'Los temas son las palabras que más se repiten en esas preguntas (sin palabras vacías), contadas una vez por comentario. Nada se guarda.'
];

/** comments: [{ text, likes }]. */
export function findQuestions(comments, { top = 20, terms = 12 } = {}) {
  const questions = comments.filter(c => c.text && isQuestion(c.text));
  const counts = new Map();
  for (const q of questions) for (const w of new Set(words(q.text))) counts.set(w, (counts.get(w) || 0) + 1);
  return {
    total: comments.length, count: questions.length,
    questions: [...questions].sort((a, b) => (b.likes || 0) - (a.likes || 0)).slice(0, top),
    terms: [...counts.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, terms).map(([term, n]) => ({ term, n }))
  };
}

// ── Observed demand (not search volume) ────────────────────────────────────
export const DEMAND_METHOD = [
  'Muestra: los videos de esta página de resultados, en el orden que decide YouTube para tu búsqueda y filtros. No es el volumen de búsquedas: YouTube no lo publica en su API.',
  'Se calcula la mediana de vistas y de vistas por día, y cuántos videos de la muestra tienen menos de 30 días y menos de un año.',
  'Muchos videos recientes con buenas vistas por día sugieren interés actual; pocos videos y vistas bajas, poco interés o un tema mal atendido. Es una observación de esta muestra, no una predicción.'
];

/** videos: raw videos.list items (snippet.publishedAt, statistics.viewCount). */
export function describeDemand(videos, now = Date.now()) {
  const rows = videos.map(v => {
    const age = ageDays(v.snippet?.publishedAt, now);
    const views = v.statistics?.viewCount !== undefined ? Number(v.statistics.viewCount) : null;
    return { age, views, perDay: views !== null && age !== null ? views / Math.max(age, 1) : null };
  });
  const withViews = rows.filter(r => r.views !== null);
  return {
    count: rows.length, withViews: withViews.length,
    medianViews: median(withViews.map(r => r.views)), medianPerDay: median(withViews.map(r => r.perDay).filter(n => n !== null)),
    last30: rows.filter(r => r.age !== null && r.age < 30).length, lastYear: rows.filter(r => r.age !== null && r.age < 365).length,
    medianAgeDays: median(rows.map(r => r.age).filter(n => n !== null))
  };
}

// ── Chapters and description from the script ─────────────────────────────
export const DEFAULT_WPM = 150;
const HEADING = /^\s*(?:#{1,3}\s+(.+?)\s*#*\s*$|\[(.+?)\]\s*$)/;
const fmt = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60, p = n => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(x)}` : `${p(m)}:${p(x)}`; };
export const formatTime = fmt;

/**
 * Sections marked with «# Título» (or «## …», «[Título]») in the script. Start times are ESTIMATED from the words
 * read at `wpm`: they must be checked against the edited video before publishing.
 */
export function chaptersFromScript(text, { wpm = DEFAULT_WPM } = {}) {
  const sections = [];
  let current = { title: 'Introducción', words: 0, implicit: true };
  for (const line of String(text || '').split(/\r?\n/)) {
    const h = HEADING.exec(line);
    if (h) {
      if (!current.implicit || current.words) sections.push(current);
      current = { title: (h[1] || h[2]).trim().slice(0, 100), words: 0 };
    } else current.words += (line.match(/\S+/g) || []).length;
  }
  if (!current.implicit || current.words) sections.push(current);
  let t = 0;
  const chapters = sections.map(s => { const c = { start: t, title: s.title, seconds: s.words * 60 / wpm }; t += c.seconds; return c; });
  const problems = [];
  if (chapters.length < 3) problems.push('YouTube pide al menos 3 capítulos: marca las secciones del guion con «# Título».');
  const short = chapters.filter(c => c.seconds < 10);
  if (short.length) problems.push(`YouTube pide que cada capítulo dure al menos 10 segundos; según la estimación no llegan: ${short.map(c => `«${c.title}»`).join(', ')}.`);
  return { chapters, totalSeconds: t, problems, wpm };
}

/** A description draft from the user's own promise, the chapters and the HTTPS sources cited in the script. */
export function descriptionDraft({ promise = '', chapters = [], script = '' } = {}) {
  const sources = [...new Set((String(script).match(/https:\/\/[^\s)\]>"']+/g) || []).map(u => u.replace(/[.,;:]+$/, '')))].slice(0, 20);
  const parts = [];
  if (promise.trim()) parts.push(promise.trim());
  if (chapters.length >= 3) parts.push(['Capítulos (revisa los tiempos con el video editado):', ...chapters.map(c => `${fmt(c.start)} ${c.title}`)].join('\n'));
  if (sources.length) parts.push(['Fuentes:', ...sources].join('\n'));
  return parts.join('\n\n');
}

// ── View rate between the user's own snapshots ────────────────────────────
export const MAX_SNAPSHOTS = 20;
/** snapshots: [{ at, views }] → consecutive intervals with views per day; only what was measured. */
export function viewRates(snapshots = []) {
  const s = [...snapshots].filter(x => Number.isFinite(x.views) && Number.isFinite(Date.parse(x.at))).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const out = [];
  for (let i = 1; i < s.length; i += 1) {
    const days = (Date.parse(s[i].at) - Date.parse(s[i - 1].at)) / DAY;
    if (days <= 0) continue;
    out.push({ from: s[i - 1].at, to: s[i].at, gained: s[i].views - s[i - 1].views, days, perDay: (s[i].views - s[i - 1].views) / days });
  }
  return out;
}
