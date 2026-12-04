// Topic research core. Pure functions: no network, no storage.

const STOP = new Set(('a al algo como con contra cual cuando de del desde donde e el ella ellos en entre era es esta este esto fue ha hay la las lo los mas más me mi muy no nos o para pero por que qué se ser si sí sin sobre su sus te tu un una uno y ya yo ' +
  'the a an and are as at be by for from how i in is it its of on or that the this to was what when why with you your vs x').split(' '));

function tokens(title) {
  return String(title || '').toLocaleLowerCase('es').normalize('NFC').replace(/https?:\S+/g, ' ')
    .split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w));
}

/**
 * Words and two-word phrases that recur in the titles of a result sample. Own calculation over the
 * sample only: it says nothing about how often people search those terms.
 */
export function frequentTerms(titles, { minDocs = 2, limit = 15, exclude = '' } = {}) {
  const excluded = new Set(tokens(exclude));
  const docs = new Map();
  titles.forEach((title, i) => {
    const t = tokens(title);
    const grams = new Set([...t, ...t.slice(1).map((w, j) => `${t[j]} ${w}`)]);
    for (const g of grams) {
      if (g.split(' ').every(w => excluded.has(w))) continue;
      if (!docs.has(g)) docs.set(g, new Set());
      docs.get(g).add(i);
    }
  });
  const list = [...docs.entries()].map(([term, set]) => ({ term, docs: set.size })).filter(x => x.docs >= minDocs);
  // Prefer a phrase over its words when it covers the same titles.
  const kept = list.filter(x => x.term.includes(' ') || !list.some(y => y.term.includes(' ') && y.docs >= x.docs && y.term.split(' ').includes(x.term)));
  return { sample: titles.length, terms: kept.sort((a, b) => b.docs - a.docs || a.term.localeCompare(b.term, 'es')).slice(0, limit) };
}

export function median(values) {
  const v = values.filter(n => Number.isFinite(n)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

const SHORT_MAX_SECONDS = 180;
export const OUTLIER_METHOD = {
  minAgeDays: 14,
  minSample: 8,
  description: 'Vistas acumuladas del video frente a la mediana de los demás videos del mismo canal en la página consultada, del mismo formato (≤3 min / >3 min) y con al menos 14 días publicados. Cálculo propio; no es velocidad de crecimiento ni predicción.'
};

/**
 * Within-channel comparison for one uploads page. Returns per video: { status, ratio?, reference?, n, bucket }.
 * status: 'ok' | 'too-recent' | 'insufficient' | 'no-data'.
 */
export function channelComparison(videos, now = Date.now(), method = OUTLIER_METHOD) {
  const info = videos.map(v => {
    const views = v.statistics?.viewCount === undefined ? null : Number(v.statistics.viewCount);
    const published = Date.parse(v.snippet?.publishedAt || '');
    const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(v.contentDetails?.duration || '');
    const seconds = m ? (Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)) : null;
    const ageDays = Number.isNaN(published) ? null : (now - published) / 86400000;
    return { id: v.id, views, ageDays, bucket: seconds === null ? null : seconds <= SHORT_MAX_SECONDS ? 'corto' : 'largo' };
  });
  const result = new Map();
  for (const x of info) {
    if (x.views === null || x.bucket === null || x.ageDays === null) { result.set(x.id, { status: 'no-data', n: 0, bucket: x.bucket }); continue; }
    if (x.ageDays < method.minAgeDays) { result.set(x.id, { status: 'too-recent', n: 0, bucket: x.bucket }); continue; }
    const peers = info.filter(y => y.id !== x.id && y.bucket === x.bucket && y.views !== null && y.ageDays !== null && y.ageDays >= method.minAgeDays);
    if (peers.length < method.minSample) { result.set(x.id, { status: 'insufficient', n: peers.length, bucket: x.bucket }); continue; }
    const reference = median(peers.map(p => p.views));
    result.set(x.id, reference ? { status: 'ok', ratio: x.views / reference, reference, n: peers.length, bucket: x.bucket } : { status: 'insufficient', n: peers.length, bucket: x.bucket });
  }
  return result;
}

/** Explains why a topic is (or is not yet) proposed, from the user's own recorded evidence. */
export function researchSummary(research) {
  const evidence = research.evidence || [];
  const favor = evidence.filter(e => e.stance === 'favor').length;
  const contra = evidence.filter(e => e.stance === 'contra').length;
  const examples = (research.examples || []).length;
  const channels = (research.channels || []).length;
  const gaps = [];
  if (examples < 3) gaps.push('menos de 3 ejemplos públicos revisados');
  if (!channels) gaps.push('ningún canal relevante identificado');
  if (!favor) gaps.push('ninguna evidencia a favor');
  if (!contra) gaps.push('no se registró evidencia en contra (busca activamente razones para descartarlo)');
  if (!research.opportunity?.trim()) gaps.push('falta describir la oportunidad editorial');
  const ready = gaps.length === 0 || (gaps.length === 1 && gaps[0].startsWith('no se registró evidencia en contra') && favor >= 2);
  return {
    favor, contra, examples, channels, gaps, ready,
    text: `${examples} ejemplos, ${channels} canales, ${favor} evidencias a favor y ${contra} en contra. ` +
      (ready ? 'La propuesta se apoya en la evidencia registrada (valoración editorial, no predicción).' : `Aún no hay base suficiente: ${gaps.join('; ')}.`)
  };
}
