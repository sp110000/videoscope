// «Qué se cuenta allí»: headlines of media of the selected country (GDELT) in the country panel. The first query
// is the user's click; after that, «Cargar noticias al elegir un país» loads them on each selection. Headlines live in
// memory as signals (relation «prensa-pais»); «Usar como evidencia» saves one into a research through the action layer.
import { perform } from './action-runner.js';
import { RESEARCH_STANCES } from './actions.js';
import { cleanTopic, fetchCountryNews, fipsFor, GDELT_CITATION, NEWS_METHOD } from './news.js';
import { newsFor, observeNews } from './geo-observations.js';
import { el, button, S, STANCES, countryOf } from './geo-state.js';

const AUTO_KEY = 'videoscope:news-auto';
const state = { topic: '', span: '24h', pending: new Set(), errors: new Map(), target: '', stance: 'neutral' };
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

  const say = el('p', '', 'module-status'); say.setAttribute('role', 'status');
  box.append(say);
  if (busy) say.textContent = 'Consultando GDELT (puede tardar unos 15 segundos)…';
  else if (state.errors.has(k)) { say.textContent = state.errors.get(k); say.classList.add('error'); }

  const method = el('details', undefined, 'card-provenance');
  method.append(el('summary', 'Método y fuente'));
  const ul = el('ul'); for (const m of NEWS_METHOD) ul.append(el('li', m)); method.append(ul, el('p', `${GDELT_CITATION} Al consultar, el país y el tema se envían a GDELT.`));
  if (!got) { box.append(el('p', 'Titulares de medios de este país según GDELT, gratis y sin clave. La consulta envía a GDELT el país y el tema.', 'module-help'), method); return box; }

  box.append(el('p', `${got.items.length} titular(es) · consultado ${when(got.fetchedAt)} · ${GDELT_CITATION}`, 'source-note'));
  if (!got.items.length) { box.append(el('p', 'GDELT no devolvió artículos de medios de este país para este periodo y tema. Prueba un periodo más largo o sin tema.', 'notes-empty'), method); return box; }
  const researches = S.records.filter(r => r.type === 'research').sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
  box.append(evidenceControls(researches, rerender));
  const list = el('ol', undefined, 'geo-news-list');
  for (const a of got.items) {
    const li = el('li');
    const link = el('a', a.title); link.href = a.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    li.append(link, el('span', ` · ${a.domain}${a.language ? ` · ${a.language}` : ''} · ${when(a.seenAt)}`, 'source-note'));
    const target = researches.find(r => r.id === state.target);
    if (target && (target.evidence || []).some(e => e.ref === a.url)) {
      const done = button('Guardada como evidencia', () => {}, 'button tertiary'); done.disabled = true; li.append(' ', done);
    } else if (researches.length) {
      const use = button('Usar como evidencia', async () => {
        use.disabled = true;
        try {
          await perform('research.add-evidence', { id: state.target, stance: state.stance, ref: a.url,
            text: `Prensa de ${c.name} (GDELT): «${a.title}» · ${a.domain} · ${when(a.seenAt)}` });
        } catch (err) { use.disabled = false; say.textContent = err.message; say.classList.add('error'); }
      }, 'button tertiary');
      li.append(' ', use);
    }
    list.append(li);
  }
  box.append(list, method);
  return box;
}
