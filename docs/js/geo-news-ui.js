// «Qué se cuenta allí»: headlines of media of the selected country (GDELT) in the country panel. The first query
// is the user's click; after that, «Cargar noticias al elegir un país» loads them on each selection. Headlines live in
// memory as signals (relation «prensa-pais»); «Usar como evidencia» saves one into a research through the action layer.
import { perform } from './action-runner.js';
import { RESEARCH_STANCES } from './actions.js';
import { cleanTopic, fetchCountryNews, fipsFor, GDELT_CITATION, NEWS_METHOD } from './news.js';
import { BATCH_METHOD, loadedBatch, loadLatestBatch, mentionsOf } from './news-batch.js';
import { FIPS } from './news-fips.js';
import { newsFor, observeNews, observeNewsMentions } from './geo-observations.js';
import { el, button, S, STANCES, countryOf } from './geo-state.js';

const AUTO_KEY = 'videoscope:news-auto';
const state = { topic: '', span: '24h', pending: new Set(), errors: new Map(), target: '', stance: 'neutral', batchBusy: false, batchError: '' };
const autoOn = () => { try { return localStorage.getItem(AUTO_KEY) === '1'; } catch { return false; } };
const setAuto = on => { try { if (on) localStorage.setItem(AUTO_KEY, '1'); else localStorage.removeItem(AUTO_KEY); } catch { /* storage blocked: stays manual */ } };
const when = iso => (iso ? new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }) : 'fecha no indicada');
const topicKey = () => `${cleanTopic(state.topic)}|${state.span}`;

async function load(code, rerender, { force = false } = {}) {
  const k = `${code}|${topicKey()}`;
  if (state.pending.has(k)) return;
  state.pending.add(k); state.errors.delete(k); rerender();
  try {
    const res = await fetchCountryNews(code, { topic: state.topic, timespan: state.span, force });
    observeNews({ regionCode: code, topic: topicKey(), items: res.items, fetchedAt: res.fetchedAt });
  } catch (err) { state.errors.set(k, err.message); }
  finally { state.pending.delete(k); rerender(); }
}

// Fallback: GDELT's latest 15-minute batch (no request limit). One download serves every country.
async function loadBatch(rerender) {
  if (state.batchBusy) return;
  state.batchBusy = true; state.batchError = ''; rerender();
  try {
    const batch = await loadLatestBatch({ force: Boolean(loadedBatch()) });
    observeNewsMentions(Object.keys(FIPS).map(iso => ({ regionCode: iso, items: mentionsOf(batch, iso) })).filter(e => e.items.length), batch.fetchedAt);
  } catch (err) { state.batchError = err.message; }
  finally { state.batchBusy = false; rerender(); }
}

function methodBlock(lines, extra) {
  const d = el('details', undefined, 'card-provenance');
  d.append(el('summary', 'Método y fuente'));
  const ul = el('ul'); for (const m of lines) ul.append(el('li', m)); d.append(ul, el('p', extra));
  return d;
}

function articleList(items, { c, researches, say, label, describe }) {
  const list = el('ol', undefined, 'geo-news-list');
  for (const a of items) {
    const li = el('li');
    const link = el('a', a.title); link.href = a.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    li.append(link, el('span', ` · ${describe(a)}`, 'source-note'));
    const target = researches.find(r => r.id === state.target);
    if (target && (target.evidence || []).some(e => e.ref === a.url)) {
      const done = button('Guardada como evidencia', () => {}, 'button tertiary'); done.disabled = true; li.append(' ', done);
    } else if (researches.length) {
      const use = button('Usar como evidencia', async () => {
        use.disabled = true;
        try {
          await perform('research.add-evidence', { id: state.target, stance: state.stance, ref: a.url, text: `${label} ${c.name} (GDELT): «${a.title}» · ${describe(a)}`.slice(0, 500) });
        } catch (err) { use.disabled = false; say.textContent = err.message; say.classList.add('error'); }
      }, 'button tertiary');
      li.append(' ', use);
    }
    list.append(li);
  }
  return list;
}

function batchBlock(c, researches, rerender) {
  const box = el('div', undefined, 'geo-news-batch');
  box.id = 'geo-news-batch';
  const batch = loadedBatch();
  const got = batch ? newsFor(c.code, '', 'mencion') : null;
  box.append(el('h4', 'Respaldo: último lote de 15 minutos'));
  const go = button(state.batchBusy ? 'Descargando el lote de GDELT…' : batch ? 'Descargar el lote más reciente' : 'Ver noticias que mencionan el país (descarga de unos 7 MB)', () => loadBatch(rerender));
  go.id = 'geo-news-batch-load'; go.disabled = state.batchBusy;
  box.append(el('p', 'Sin límite de consultas: GDELT publica cada 15 minutos los artículos que procesó. Una descarga sirve para todos los países.', 'module-help'), go);
  const say = el('p', state.batchBusy ? 'Descargando y leyendo el lote (unos 7 MB)…' : state.batchError, `module-status${state.batchError ? ' error' : ''}`); say.setAttribute('role', 'status'); say.id = 'geo-news-batch-status';
  box.append(say);
  const method = methodBlock(BATCH_METHOD, 'Fuente: GDELT Project (gdeltproject.org), lotes GKG 2.1. La descarga no envía a GDELT ningún país ni tema.');
  if (!batch) { box.append(method); return box; }
  const at = batch.streams.map(s => `${s.label}: lote de ${when(s.at)} (${s.count} artículos)`).join(' · ');
  box.append(el('p', `${got?.items.length || 0} noticia(s) que mencionan ${c.name} · ${at} · descargado ${when(batch.fetchedAt)}.`, 'source-note'));
  if (!got?.items.length) { box.append(el('p', 'Ningún artículo de este lote nombra un lugar de este país. Vuelve a descargar en unos minutos.', 'notes-empty'), method); return box; }
  box.append(articleList(got.items, { c, researches, say, label: 'Noticia que menciona', describe: a => `${a.domain}${a.language ? ` · ${a.language}` : ''} · ${when(a.seenAt)} · lugar detectado: ${a.placeNames.join('; ')}` }), method);
  return box;
}

function evidenceControls(researches, rerender) {
  const box = el('div', undefined, 'inline-fields');
  if (!researches.length) { box.append(el('p', 'Para guardar un titular como evidencia, crea una investigación en «Investigación».', 'module-help')); return box; }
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

export function newsBlock(key, rerender) {
  const c = countryOf(key);
  const box = el('div', undefined, 'geo-form');
  box.id = 'geo-news';
  if (!c?.code || !fipsFor(c.code)) { box.append(el('p', 'GDELT no tiene un código de país para este territorio.', 'module-help')); return box; }
  const code = c.code, k = `${code}|${topicKey()}`;
  const got = newsFor(code, topicKey());
  const busy = state.pending.has(k);
  if (!got && !busy && !state.errors.has(k) && autoOn()) queueMicrotask(() => load(code, rerender));

  const topic = Object.assign(document.createElement('input'), { id: 'geo-news-topic', maxLength: 100, value: state.topic, placeholder: 'Opcional: tema (p. ej. café, elecciones)' });
  topic.addEventListener('change', () => { state.topic = topic.value; });
  const span = document.createElement('select'); span.id = 'geo-news-span';
  for (const [v, t] of [['24h', 'Últimas 24 horas'], ['3d', 'Últimos 3 días'], ['7d', 'Últimos 7 días']]) span.append(new Option(t, v));
  span.value = state.span; span.addEventListener('change', () => { state.span = span.value; rerender(); });
  const go = button(busy ? 'Consultando GDELT…' : got ? 'Actualizar noticias' : `Ver noticias de ${c.name}`, () => { state.topic = topic.value; load(code, rerender, { force: Boolean(got) }); });
  go.id = 'geo-news-load'; go.disabled = busy;
  const auto = Object.assign(document.createElement('input'), { type: 'checkbox', id: 'geo-news-auto', checked: autoOn() });
  auto.addEventListener('change', () => setAuto(auto.checked));
  const autoLabel = el('label', undefined, 'check'); autoLabel.append(auto, ' Cargar noticias al elegir un país');
  const tl = el('label', 'Tema', 'form-label'); tl.append(topic);
  const sl = el('label', 'Periodo', 'form-label'); sl.append(span);
  const fields = el('div', undefined, 'inline-fields'); fields.append(tl, sl);
  box.append(fields, go, autoLabel);

  const say = el('p', '', 'module-status'); say.setAttribute('role', 'status'); say.id = 'geo-news-status';
  const researches = S.records.filter(r => r.type === 'research').sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
  box.append(say, evidenceControls(researches, rerender));
  if (busy) say.textContent = 'Consultando GDELT (puede tardar unos 15 segundos)…';
  else if (state.errors.has(k)) { say.textContent = state.errors.get(k); say.classList.add('error'); }

  const method = methodBlock(NEWS_METHOD, `${GDELT_CITATION} Al consultar, el país y el tema se envían a GDELT.`);
  const tail = () => { box.append(batchBlock(c, researches, rerender)); return box; };
  if (state.errors.has(k)) box.append(el('p', 'Mientras tanto, usa el respaldo de abajo: no tiene límite de consultas.', 'module-help'));
  if (!got) { box.append(el('p', 'Titulares de medios de este país según GDELT, gratis y sin clave. La consulta envía a GDELT el país y el tema.', 'module-help'), method); return tail(); }
  box.append(el('p', `${got.items.length} titular(es) · consultado ${when(got.fetchedAt)} · ${GDELT_CITATION}`, 'source-note'));
  if (!got.items.length) box.append(el('p', 'GDELT no devolvió artículos de medios de este país para este periodo y tema. Prueba un periodo más largo o sin tema.', 'notes-empty'));
  else box.append(articleList(got.items, { c, researches, say, label: 'Prensa de', describe: a => `${a.domain}${a.language ? ` · ${a.language}` : ''} · ${when(a.seenAt)}` }));
  box.append(method);
  return tail();
}
