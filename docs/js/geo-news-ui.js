// «Qué se cuenta allí» in the country panel: what is being published about the selected country, from open sources
// read by the browser without keys. GDELT (media of the country or any medium naming it, up to 250 grouped by outlet),
// GDELT's 15-minute batches (no request limit), Bluesky, Mastodon and Wikipedia's «Current events».
// Nothing is sent until the user clicks, or turns on «Cargar al elegir un país». Items live in memory as signals of the
// country; «Usar como evidencia» saves one into a research through the action layer.
import { perform } from './action-runner.js';
import { RESEARCH_STANCES } from './actions.js';
import { cleanTopic, fetchCountryNews, fipsFor, GDELT_CITATION, NEWS_METHOD } from './news.js';
import { BATCH_METHOD, BATCH_WINDOWS, loadedBatch, loadLatestBatch, mentionsOf } from './news-batch.js';
import { fetchBluesky, fetchMastodon, fetchWikipediaEvents, SOURCE_METHODS } from './news-sources.js';
import { FIPS } from './news-fips.js';
import { newsFor, observeNews, observeNewsMentions } from './geo-observations.js';
import { el, button, S, STANCES, countryOf, collapsible } from './geo-state.js';

const AUTO_KEY = 'videoscope:news-auto';
const PAGE = 50;
const state = { topic: '', span: '24h', scope: 'medios', window: '15m', target: '', stance: 'neutral', pending: new Set(), errors: new Map(),
  outlet: {}, shown: {}, scanned: new Map(), batchBusy: false, batchError: '', batchProgress: '' };
const autoOn = () => { try { return localStorage.getItem(AUTO_KEY) === '1'; } catch { return false; } };
const setAuto = on => { try { if (on) localStorage.setItem(AUTO_KEY, '1'); else localStorage.removeItem(AUTO_KEY); } catch { /* storage blocked: stays manual */ } };
const when = iso => (iso ? new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }) : 'fecha no indicada');
const gdeltKey = () => `${cleanTopic(state.topic)}|${state.span}`;
/** The country name most used in English (shortest of the official name and its alternatives without abbreviations). */
const commonName = c => [c.en, ...(c.alt || [])].filter(n => n && !n.includes('.')).sort((a, b) => a.length - b.length)[0] || c.en;

const SOURCES = {
  pais: { title: 'Prensa del país (GDELT)', label: 'Prensa de', topicKey: gdeltKey,
    load: (c, force) => fetchCountryNews(c.code, { topic: state.topic, timespan: state.span, force, scope: 'medios' }) },
  sobre: { title: 'Sobre el país, en medios del mundo (GDELT)', label: 'Noticia que nombra', topicKey: gdeltKey,
    load: (c, force) => fetchCountryNews(c.code, { topic: state.topic, timespan: state.span, force, scope: 'sobre', name: commonName(c) }) },
  bluesky: { title: 'Bluesky', label: 'Publicación en Bluesky sobre', topicKey: () => '', load: (c, force) => fetchBluesky({ ...c, en: commonName(c) }, { force }) },
  mastodon: { title: 'Mastodon', label: 'Publicación en Mastodon sobre', topicKey: () => '', load: (c, force) => fetchMastodon({ ...c, en: commonName(c) }, { force }) },
  wikipedia: { title: 'Wikipedia: acontecimientos', label: 'Acontecimiento (Wikipedia) que nombra', topicKey: () => '', load: (c, force) => fetchWikipediaEvents(c, { force }) }
};
const AUTO_KINDS = () => [state.scope === 'sobre' ? 'sobre' : 'pais', 'bluesky', 'mastodon', 'wikipedia'];

async function load(kind, c, rerender, { force = false } = {}) {
  const k = `${kind}|${c.code}|${SOURCES[kind].topicKey()}`;
  if (state.pending.has(k)) return;
  state.pending.add(k); state.errors.delete(k); rerender();
  try {
    const res = await SOURCES[kind].load(c, force);
    if (Number.isFinite(res.scanned)) state.scanned.set(k, { scanned: res.scanned, days: res.days });
    observeNews({ regionCode: c.code, topic: SOURCES[kind].topicKey(), items: res.items, fetchedAt: res.fetchedAt, kind });
  } catch (err) { state.errors.set(k, err.message); }
  finally { state.pending.delete(k); rerender(); }
}

async function loadBatch(rerender) {
  if (state.batchBusy) return;
  state.batchBusy = true; state.batchError = ''; state.batchProgress = ''; rerender();
  try {
    const batch = await loadLatestBatch({ force: Boolean(loadedBatch()), window: state.window, onProgress: (done, total) => {
      state.batchProgress = `Descargando lotes de GDELT: ${done} de ${total}…`;
      const s = document.getElementById('geo-news-batch-status'); if (s) s.textContent = state.batchProgress;
    } });
    observeNewsMentions(Object.keys(FIPS).map(iso => ({ regionCode: iso, items: mentionsOf(batch, iso) })).filter(e => e.items.length), batch.fetchedAt);
  } catch (err) { state.batchError = err.message; }
  finally { state.batchBusy = false; rerender(); }
}

function methodBlock(lines, extra) {
  const d = el('details', undefined, 'card-provenance');
  d.append(el('summary', 'Método y fuente'));
  const ul = el('ul'); for (const m of lines) ul.append(el('li', m)); d.append(ul);
  if (extra) d.append(el('p', extra));
  return d;
}

function evidenceControls(researches, rerender) {
  const box = el('div', undefined, 'inline-fields');
  if (!researches.length) { box.append(el('p', 'Para guardar algo como evidencia, crea una investigación en «Investigación».', 'module-help')); return box; }
  if (!researches.some(r => r.id === state.target)) state.target = researches[0].id;
  const target = document.createElement('select'); target.id = 'geo-news-target';
  for (const r of researches) target.append(new Option(r.title, r.id));
  target.value = state.target; target.addEventListener('change', () => { state.target = target.value; rerender(); });
  const stance = document.createElement('select'); stance.id = 'geo-news-stance';
  for (const s of RESEARCH_STANCES) stance.append(new Option(STANCES[s] || s, s));
  stance.value = state.stance; stance.addEventListener('change', () => { state.stance = stance.value; });
  const l1 = el('label', 'Guardar en la investigación', 'form-label'); l1.append(target);
  const l2 = el('label', 'Como evidencia', 'form-label'); l2.append(stance);
  box.append(l1, l2);
  return box;
}

const describe = a => [a.author && a.author !== a.domain ? a.author : '', a.domain, a.language, when(a.seenAt), a.placeNames?.length ? `lugar detectado: ${a.placeNames.join('; ')}` : ''].filter(Boolean).join(' · ');

function articleList(kind, items, { c, researches, say, label, rerender }) {
  const wrap = el('div');
  // Grouped by source: how many distinct outlets or authors, and a filter to read one at a time.
  const counts = new Map();
  for (const a of items) counts.set(a.domain, (counts.get(a.domain) || 0) + 1);
  if (counts.size > 1) {
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const pick = document.createElement('select'); pick.id = `geo-news-outlet-${kind}`;
    pick.append(new Option(`Todas las fuentes (${counts.size})`, ''), ...top.map(([d, n]) => new Option(`${d} (${n})`, d)));
    pick.value = counts.has(state.outlet[kind]) ? state.outlet[kind] : '';
    pick.addEventListener('change', () => { state.outlet[kind] = pick.value; state.shown[kind] = PAGE; rerender(); });
    const l = el('label', 'Fuente', 'form-label'); l.append(pick);
    wrap.append(el('p', `${items.length} elemento(s) de ${counts.size} fuentes distintas. Las que más aportan: ${top.slice(0, 5).map(([d, n]) => `${d} (${n})`).join(', ')}.`, 'module-help'), l);
  }
  const filtered = state.outlet[kind] && counts.has(state.outlet[kind]) ? items.filter(a => a.domain === state.outlet[kind]) : items;
  const limit = state.shown[kind] || PAGE;
  const list = el('ol', undefined, 'geo-news-list');
  const target = researches.find(r => r.id === state.target);
  for (const a of filtered.slice(0, limit)) {
    const li = el('li');
    const link = el('a', a.title); link.href = a.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    li.append(link, el('span', ` · ${describe(a)}`, 'source-note'));
    if (a.link && a.link !== a.url) { const ext = el('a', a.linkTitle || 'Enlace compartido'); ext.href = a.link; ext.target = '_blank'; ext.rel = 'noopener noreferrer'; li.append(' · ', ext); }
    if (target && (target.evidence || []).some(e => e.ref === a.url)) {
      const done = button('Guardada como evidencia', () => {}, 'button tertiary'); done.disabled = true; li.append(' ', done);
    } else if (researches.length) {
      const use = button('Usar como evidencia', async () => {
        use.disabled = true;
        try { await perform('research.add-evidence', { id: state.target, stance: state.stance, ref: a.url, text: `${label} ${c.name}: «${a.title}» · ${describe(a)}`.slice(0, 500) }); }
        catch (err) { use.disabled = false; say.textContent = err.message; say.classList.add('error'); }
      }, 'button tertiary');
      li.append(' ', use);
    }
    list.append(li);
  }
  wrap.append(list);
  if (filtered.length > limit) {
    const more = button(`Mostrar ${Math.min(PAGE, filtered.length - limit)} más (quedan ${filtered.length - limit})`, () => { state.shown[kind] = limit + PAGE; rerender(); });
    more.id = `geo-news-more-${kind}`;
    wrap.append(more);
  }
  return wrap;
}

function sourceBlock(kind, c, researches, rerender, { intro, method, extraControls } = {}) {
  const src = SOURCES[kind];
  const det = el('details', undefined, 'geo-news-source');
  // Both GDELT scopes share one open state: switching scope keeps the block open.
  det.id = `geo-news-${kind}`; collapsible(det, ['pais', 'sobre'].includes(kind) ? 'geo-news-gdelt' : det.id);
  det.append(el('summary', src.title));
  const k = `${kind}|${c.code}|${src.topicKey()}`;
  const got = newsFor(c.code, src.topicKey(), kind);
  const busy = state.pending.has(k);
  if (extraControls) det.append(extraControls);
  const go = button(busy ? 'Consultando…' : got ? 'Actualizar' : 'Consultar', () => load(kind, c, rerender, { force: Boolean(got) }));
  go.id = `geo-news-load-${kind}`; go.disabled = busy;
  go.setAttribute('aria-label', `${got ? 'Actualizar' : 'Consultar'} ${src.title} para ${c.name}`);
  const say = el('p', busy ? 'Consultando (puede tardar hasta 15 segundos)…' : state.errors.get(k) || '', `module-status${state.errors.has(k) ? ' error' : ''}`);
  say.setAttribute('role', 'status'); say.id = `geo-news-status-${kind}`;
  det.append(el('p', intro, 'module-help'), go, say);
  // GDELT's API failed (usually its limit of one query every 5 seconds per connection): offer the 15-minute files,
  // which have no limit. They are downloaded only on this click (about 7 MB per 15 minutes).
  if (['pais', 'sobre'].includes(kind) && state.errors.has(k)) {
    const alt = button(state.batchBusy ? 'Descargando archivos de 15 minutos…' : 'Ver en su lugar las noticias de los archivos de 15 minutos (sin límite)', () => {
      const b = document.getElementById('geo-news-batch'); if (b && !b.open) b.open = true;
      loadBatch(rerender);
    });
    alt.id = `geo-news-fallback-${kind}`; alt.disabled = state.batchBusy;
    det.append(alt);
  }
  if (got) {
    det.append(el('p', `${got.items.length} resultado(s) · consultado ${when(got.fetchedAt)}.`, 'source-note'));
    if (got.items.length) det.append(articleList(kind, got.items, { c, researches, say, label: src.label, rerender }));
    else {
      const seen = state.scanned.get(k);
      det.append(el('p', seen ? `Ninguno de los ${seen.scanned} acontecimientos de los últimos ${seen.days} días nombra ${c.name} ni su gentilicio en inglés.` : 'Sin resultados para este país y periodo.', 'notes-empty'));
    }
  }
  det.append(method);
  return det;
}

function batchBlock(c, researches, rerender) {
  const det = el('details', undefined, 'geo-news-source');
  det.id = 'geo-news-batch'; collapsible(det);
  det.append(el('summary', 'Respaldo sin límite: lotes de 15 minutos (GDELT)'));
  const batch = loadedBatch();
  const got = batch ? newsFor(c.code, '', 'mencion') : null;
  const win = document.createElement('select'); win.id = 'geo-news-window';
  for (const [v, w] of Object.entries(BATCH_WINDOWS)) win.append(new Option(w.label, v));
  win.value = state.window; win.addEventListener('change', () => { state.window = win.value; });
  const wl = el('label', 'Periodo a descargar', 'form-label'); wl.append(win);
  const go = button(state.batchBusy ? 'Descargando…' : batch ? 'Descargar de nuevo' : 'Descargar y ver noticias que nombran el país', () => loadBatch(rerender));
  go.id = 'geo-news-batch-load'; go.disabled = state.batchBusy;
  const say = el('p', state.batchBusy ? state.batchProgress || 'Descargando lotes de GDELT…' : state.batchError, `module-status${state.batchError ? ' error' : ''}`);
  say.setAttribute('role', 'status'); say.id = 'geo-news-batch-status';
  det.append(el('p', 'Sin límite de consultas: GDELT publica cada 15 minutos los artículos que procesó, en inglés y traducidos de 65 idiomas. Una descarga sirve para todos los países.', 'module-help'), wl, go, say);
  const method = methodBlock(BATCH_METHOD, 'Fuente: GDELT Project (gdeltproject.org), lotes GKG 2.1. La descarga no envía a GDELT ningún país ni tema.');
  if (!batch) { det.append(method); return det; }
  const at = batch.streams.map(s => `${s.label}: ${s.files} lote(s) de ${when(s.from)} a ${when(s.at)} (${s.count} artículos)`).join(' · ');
  det.append(el('p', `${got?.items.length || 0} noticia(s) que nombran ${c.name} · ${at} · descargado ${when(batch.fetchedAt)}.`, 'source-note'));
  if (got?.items.length) det.append(articleList('mencion', got.items, { c, researches, say, label: 'Noticia que nombra', rerender }));
  else det.append(el('p', 'Ningún artículo de estos lotes nombra un lugar de este país. Prueba un periodo más largo.', 'notes-empty'));
  det.append(method);
  return det;
}

export function newsBlock(key, rerender) {
  const c = countryOf(key);
  const box = el('div', undefined, 'geo-form');
  box.id = 'geo-news';
  if (!c?.code || !fipsFor(c.code)) { box.append(el('p', 'Las fuentes de noticias no tienen un código de país para este territorio.', 'module-help')); return box; }
  if (autoOn()) {
    for (const kind of AUTO_KINDS()) {
      const k = `${kind}|${c.code}|${SOURCES[kind].topicKey()}`;
      if (!newsFor(c.code, SOURCES[kind].topicKey(), kind) && !state.pending.has(k) && !state.errors.has(k)) queueMicrotask(() => load(kind, c, rerender));
    }
  }
  const researches = S.records.filter(r => r.type === 'research').sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
  const auto = Object.assign(document.createElement('input'), { type: 'checkbox', id: 'geo-news-auto', checked: autoOn() });
  auto.addEventListener('change', () => { setAuto(auto.checked); if (auto.checked) rerender(); });
  const autoLabel = el('label', undefined, 'check'); autoLabel.append(auto, ' Cargar al elegir un país (GDELT, Bluesky, Mastodon y Wikipedia; no los lotes)');
  box.append(el('p', 'Fuentes abiertas y gratuitas, sin clave. Ninguna recoge todas las noticias del país: juntas dan una visión amplia. Al consultar, el nombre o código del país (y el tema, en GDELT) se envía a cada fuente.', 'module-help'),
    autoLabel, evidenceControls(researches, rerender));

  // GDELT: scope, topic and period.
  const scope = document.createElement('select'); scope.id = 'geo-news-scope';
  scope.append(new Option('Medios del país', 'medios'), new Option('Sobre el país, en medios del mundo', 'sobre'));
  scope.value = state.scope; scope.addEventListener('change', () => { state.scope = scope.value; rerender(); });
  const topic = Object.assign(document.createElement('input'), { id: 'geo-news-topic', maxLength: 100, value: state.topic, placeholder: 'Opcional (p. ej. café, elecciones)' });
  topic.addEventListener('change', () => { state.topic = topic.value; rerender(); });
  const span = document.createElement('select'); span.id = 'geo-news-span';
  for (const [v, t] of [['24h', 'Últimas 24 horas'], ['3d', 'Últimos 3 días'], ['7d', 'Últimos 7 días']]) span.append(new Option(t, v));
  span.value = state.span; span.addEventListener('change', () => { state.span = span.value; rerender(); });
  const fields = el('div', undefined, 'inline-fields');
  for (const [text, control] of [['Qué buscar', scope], ['Tema', topic], ['Periodo', span]]) { const l = el('label', text, 'form-label'); l.append(control); fields.append(l); }
  const gdeltKind = state.scope === 'sobre' ? 'sobre' : 'pais';
  box.append(sourceBlock(gdeltKind, c, researches, rerender, {
    extraControls: fields,
    intro: gdeltKind === 'sobre' ? `Artículos de cualquier medio y en cualquier idioma que nombran «${commonName(c)}» (hasta 250, los más recientes).` : 'Artículos de medios con sede en el país, en su idioma (hasta 250, los más recientes).',
    method: methodBlock(NEWS_METHOD, `${GDELT_CITATION} GDELT acepta una consulta cada 5 segundos por conexión; con una VPN o una red compartida puede limitarte: usa entonces el respaldo sin límite.`)
  }));
  box.append(batchBlock(c, researches, rerender));
  box.append(sourceBlock('bluesky', c, researches, rerender, { intro: `Publicaciones recientes que contienen «${c.name}»${commonName(c) !== c.name ? ` o «${commonName(c)}»` : ''}.`, method: methodBlock(SOURCE_METHODS.bluesky) }));
  box.append(sourceBlock('mastodon', c, researches, rerender, { intro: 'Publicaciones con la etiqueta del país en mastodon.social.', method: methodBlock(SOURCE_METHODS.mastodon) }));
  box.append(sourceBlock('wikipedia', c, researches, rerender, { intro: 'Acontecimientos de los últimos 7 días que nombran el país, resumidos por la Wikipedia en inglés con sus fuentes. Son pocos al día en todo el mundo: muchos países no aparecen.', method: methodBlock(SOURCE_METHODS.wikipedia) }));
  return box;
}
