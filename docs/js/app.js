import { channelReference, isExactChannelReference, searchYouTube } from './youtube.js';
import { observeChannels, observeVideos } from './geo-observations.js';
import { initReferenceChannels, addReferenceChannel } from './references.js';
import { initOwnAnalytics } from './own-analytics.js';
import { initOAuth } from './oauth-ui.js';
import { initResearch, addExample, addChannel, addTerms, activeResearchId } from './research-ui.js';
import { channelComparison, frequentTerms, OUTLIER_METHOD } from './research.js';
import { initDecisions, createDecisionFromResearch } from './decisions.js';
import { initTitleLab } from './title-lab.js';
import { describeResultMeta, describeQuota, formatDate, formatDateTime, DISPLAY_TIME_ZONE } from './provenance.js';
import { initWorkspace } from './workspace.js';
import { initViews } from './views.js';
import { initGrowth } from './growth-ui.js';
import { initGraph } from './graph-ui.js';
import { initAnalyst } from './analyst-ui.js';
import { initCommand } from './command-ui.js';
import { clearSessionKey, initApiKey } from './key-ui.js';

const $ = id => document.getElementById(id);
const state = { controller: null, items: [], kind: '', pageTokens: [null], pageIndex: 0, nextPageToken: null, meta: null, request: null };
const number = value => value === undefined || value === null ? 'No disponible' : Number(value).toLocaleString('es-CO');
const date = value => formatDate(value);

function setStatus(message = '', isError = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', isError);
}

function externalLink(anchor, href, label) {
  const url = new URL(href);
  if (url.protocol !== 'https:' || !['youtube.com', 'www.youtube.com'].includes(url.hostname)) return;
  anchor.href = url.href;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.textContent = label;
}

function durationParts(value) {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value || '');
  if (!match) return null;
  return { hours: Number(match[1] || 0), minutes: Number(match[2] || 0), seconds: Number(match[3] || 0) };
}

function durationLabel(value) {
  const parts = durationParts(value);
  if (!parts) return 'No disponible';
  const total = parts.hours * 3600 + parts.minutes * 60 + parts.seconds;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}` : `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function metric(label, value, formatted = false) {
  const chip = document.createElement('span');
  chip.className = 'metric-chip';
  const strong = document.createElement('strong');
  strong.textContent = formatted ? value : number(value);
  const caption = document.createElement('span');
  caption.textContent = label;
  chip.append(strong, caption);
  return chip;
}

function cardFor(item, kind) {
  const isChannel = kind === 'channel';
  const card = document.createElement('article');
  card.className = `result-card${isChannel ? ' channel-card' : ''}`;
  const imageUrl = item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url;
  if (imageUrl) {
    try {
      const image = document.createElement('img');
      const url = new URL(imageUrl);
      if (url.protocol === 'https:' && ['ytimg.com', 'i.ytimg.com'].some(host => url.hostname === host || url.hostname.endsWith(`.${host}`))) {
        image.src = url.href;
        image.alt = isChannel ? `Imagen del canal ${item.snippet.title}` : `Miniatura del video ${item.snippet.title}`;
        image.loading = 'lazy';
        image.referrerPolicy = 'no-referrer';
        card.append(image);
      }
    } catch { /* Ignore malformed thumbnail URLs. */ }
  }
  const content = document.createElement('div');
  content.className = 'result-content';
  const heading = document.createElement('h3');
  const link = document.createElement('a');
  const destination = isChannel
    ? `https://www.youtube.com/channel/${encodeURIComponent(item.id)}`
    : `https://www.youtube.com/watch?v=${encodeURIComponent(item.id)}`;
  externalLink(link, destination, item.snippet?.title || 'Sin título');
  heading.append(link);
  content.append(heading);

  if (!isChannel) {
    const author = document.createElement('span');
    author.className = 'result-channel';
    author.textContent = item.snippet?.channelTitle || 'Canal no disponible';
    content.append(author);
  }
  const metrics = document.createElement('div');
  metrics.className = 'metric-row';
  if (isChannel) {
    metrics.append(metric('Suscriptores', item.statistics?.hiddenSubscriberCount ? undefined : item.statistics?.subscriberCount));
    metrics.append(metric('Videos publicados', item.statistics?.videoCount));
    metrics.append(metric('Vistas del canal', item.statistics?.viewCount));
  } else {
    metrics.append(metric('Vistas', item.statistics?.viewCount));
    metrics.append(metric('Me gusta', item.statistics?.likeCount));
    metrics.append(metric('Comentarios', item.statistics?.commentCount));
    metrics.append(metric('Duración', durationLabel(item.contentDetails?.duration), true));
    metrics.append(metric(`Publicado (${DISPLAY_TIME_ZONE})`, date(item.snippet?.publishedAt), true));
    const cmp = state.comparison?.get(item.id);
    if (cmp) {
      const label = { ok: `${cmp.ratio.toLocaleString('es-CO', { maximumFractionDigits: 1 })}× la mediana del canal`, 'too-recent': 'Muy reciente para comparar', insufficient: `Sin datos suficientes (n=${cmp.n})`, 'no-data': 'Sin datos para comparar' }[cmp.status];
      const chip = metric(`Comparación en el canal · formato ${cmp.bucket || '—'}${cmp.status === 'ok' ? ` · n=${cmp.n}` : ''} · cálculo propio`, label, true);
      chip.title = OUTLIER_METHOD.description;
      chip.classList.add('derived-chip');
      metrics.append(chip);
    }
  }
  content.append(metrics);
  const researchActions = document.createElement('div');
  researchActions.className = 'card-actions research-actions';
  const toResearch = document.createElement('button');
  toResearch.type = 'button'; toResearch.className = 'button tertiary';
  toResearch.textContent = isChannel ? 'Añadir canal a investigación' : 'Añadir a investigación';
  toResearch.addEventListener('click', async () => {
    try { await (isChannel ? addChannel(item.id) : addExample(item.id)); setStatus('Añadido a la investigación activa.'); }
    catch (error) { setStatus(error.message, true); }
  });
  researchActions.append(toResearch);
  content.append(researchActions);
  if (isChannel) {
    const actions = document.createElement('div');
    actions.className = 'card-actions';
    const uploads = document.createElement('button');
    uploads.type = 'button'; uploads.className = 'button tertiary'; uploads.textContent = 'Ver subidas recientes';
    uploads.addEventListener('click', () => { $('mode').value = 'uploads'; $('query').value = item.id; $('search').click(); });
    const save = document.createElement('button');
    save.type = 'button'; save.className = 'button secondary'; save.textContent = 'Guardar como referencia';
    save.addEventListener('click', async () => {
      try { await addReferenceChannel({ channelId: item.id, title: item.snippet?.title || '' }); setStatus(`Canal guardado en referencias: ${item.snippet?.title || item.id}.`); }
      catch (error) { setStatus(error.message, true); }
    });
    actions.append(uploads, save);
    content.append(actions);
  }
  if (item.snippet?.description) {
    const description = document.createElement('p');
    description.className = 'result-description';
    description.textContent = item.snippet.description.slice(0, 350);
    content.append(description);
  }
  const provenance = document.createElement('p');
  provenance.className = 'source-note';
  provenance.textContent = `Valores oficiales de YouTube para este recurso${state.meta ? ` · consultados ${formatDateTime(state.meta.fetchedAt)}` : ''} · sin puntuaciones propias`;
  content.append(provenance);
  card.append(content);
  return card;
}

function matchesFilters(item) {
  if (state.kind !== 'video') return true;
  const minimum = $('min-views').value === '' ? null : Number($('min-views').value);
  if (minimum !== null && (item.statistics?.viewCount === undefined || Number(item.statistics.viewCount) < minimum)) return false;
  return true;
}

function sortItems(items) {
  const sort = $('sort').value;
  if (sort === 'api') return items;
  return [...items].sort((a, b) => {
    if (sort === 'recent') return Date.parse(b.snippet?.publishedAt || 0) - Date.parse(a.snippet?.publishedAt || 0);
    if (sort === 'oldest') return Date.parse(a.snippet?.publishedAt || 0) - Date.parse(b.snippet?.publishedAt || 0);
    if (sort === 'title') return (a.snippet?.title || '').localeCompare(b.snippet?.title || '', 'es');
    return Number(b.statistics?.viewCount || 0) - Number(a.statistics?.viewCount || 0);
  });
}

function renderResults() {
  const root = $('results');
  root.replaceChildren();
  const textFilter = $('filter').value.toLocaleLowerCase('es').trim();
  const matched = state.items.filter(item => matchesFilters(item)
    && (!textFilter || `${item.snippet?.title || ''} ${item.snippet?.description || ''} ${item.snippet?.channelTitle || ''}`.toLocaleLowerCase('es').includes(textFilter)));
  const visible = state.kind === 'video' ? sortItems(matched) : matched;
  if (!state.items.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    const title = document.createElement('h3');
    const allUnavailable = state.meta?.unavailable > 0;
    title.textContent = allUnavailable ? 'Ningún elemento de esta página tiene detalles disponibles' : 'No se encontraron resultados';
    const detail = document.createElement('p');
    detail.textContent = allUnavailable
      ? `YouTube listó ${state.meta.unavailable} elemento(s), pero no devolvió sus detalles (privados, eliminados o restringidos). Puedes seguir paginando.`
      : 'Prueba otra consulta. YouTube puede omitir datos que no estén disponibles públicamente.';
    empty.append(title, detail);
    root.append(empty);
  } else if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    const title = document.createElement('h3');
    title.textContent = 'Ningún elemento coincide con estos filtros';
    const detail = document.createElement('p');
    detail.textContent = 'Ajusta el rango o limpia alguno de los filtros.';
    empty.append(title, detail);
    root.append(empty);
  } else {
    for (const item of visible) root.append(cardFor(item, state.kind));
  }
  $('analysis-filters').hidden = state.kind !== 'video' || !state.items.length;
  $('filter').disabled = !state.items.length;
  $('result-count').textContent = state.kind === 'video' && state.items.length ? `${visible.length} de ${state.items.length} en esta página` : '';
  $('pagination').hidden = !state.meta || (!state.nextPageToken && state.pageIndex === 0);
  $('previous-page').disabled = state.pageIndex === 0;
  $('next-page').disabled = !state.nextPageToken;
  $('page-label').textContent = `Página ${state.pageIndex + 1}`;
  renderTerms();
  const metaRoot = $('result-meta');
  metaRoot.hidden = !state.meta;
  metaRoot.replaceChildren();
  if (state.meta) {
    for (const line of describeResultMeta(state.meta, { pageIndex: state.pageIndex, pageSize: state.items.length })) {
      const p = document.createElement('p');
      p.textContent = line;
      metaRoot.append(p);
    }
  }
}

function renderTerms() {
  const root = $('result-terms');
  root.replaceChildren();
  root.hidden = !(state.kind === 'video' && state.items.length);
  if (root.hidden) return;
  const result = frequentTerms(state.items.map(i => i.snippet?.title || ''), { exclude: state.request?.mode === 'video' ? state.request.query : '' });
  const head = document.createElement('p');
  head.textContent = result.terms.length
    ? `Términos repetidos en los títulos de esta página (${result.sample} títulos). Cálculo propio sobre la muestra: no mide búsquedas.`
    : `Ningún término se repite en al menos 2 de los ${result.sample} títulos de esta página.`;
  root.append(head);
  for (const t of result.terms) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'button tertiary term-chip';
    b.textContent = `${t.term} · ${t.docs}/${result.sample}`;
    b.title = activeResearchId() ? 'Añadir a la investigación activa' : 'Crea o elige una investigación para guardar términos';
    b.addEventListener('click', async () => {
      try { await addTerms([t.term], 'muestra'); setStatus(`Término «${t.term}» añadido a la investigación.`); }
      catch (error) { setStatus(error.message, true); }
    });
    root.append(b);
  }
}

function setTheme(value) {
  const dark = value === 'dark' || (value === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.body.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  if (value === 'system') delete document.body.dataset.theme;
  $('theme').value = value;
}

// Storage can be blocked or full: the theme still works for the session.
try { setTheme(localStorage.getItem('videoscope.theme') || 'system'); } catch { setTheme('system'); }
$('theme').addEventListener('change', () => {
  setTheme($('theme').value);
  try { localStorage.setItem('videoscope.theme', $('theme').value); } catch { /* session only */ }
});
initApiKey();

matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
  if ($('theme').value === 'system') setTheme('system');
});

for (const id of ['filter', 'min-views', 'sort']) {
  $(id).addEventListener('input', renderResults);
  $(id).addEventListener('change', renderResults);
}

function syncApiFilters() {
  const disabled = $('mode').value !== 'video';
  $('api-filters').disabled = disabled;
  $('api-filters').classList.toggle('is-disabled', disabled);
}
$('mode').addEventListener('change', syncApiFilters);
syncApiFilters();

async function runSearch(pageToken, targetIndex) {
  state.controller?.abort();
  const controller = new AbortController();
  state.controller = controller;
  $('search').disabled = true;
  $('search').textContent = 'Consultando…';
  $('previous-page').disabled = true;
  $('next-page').disabled = true;
  setStatus('Consultando datos públicos de YouTube…');
  try {
    const result = await searchYouTube({ ...state.request, signal: controller.signal, pageToken });
    if (controller.signal.aborted) return;
    // Commit page position only after a successful response so a failed page never mislabels old data.
    state.pageIndex = targetIndex;
    state.pageTokens = state.pageTokens.slice(0, targetIndex + 1);
    state.pageTokens[targetIndex] = pageToken;
    state.kind = result.kind;
    state.items = result.items;
    state.meta = result.meta;
    // Geographic facts of this page stay in memory for the globe and map (never persisted).
    if (result.kind === 'video') observeVideos(result.items, result.meta?.fetchedAt); else observeChannels(result.items, result.meta?.fetchedAt);
    state.comparison = result.meta?.scope === 'uploads' ? channelComparison(result.items) : null;
    state.nextPageToken = result.nextPageToken || null;
    renderResults();
    if (result.meta?.notFound) setStatus('YouTube no devolvió ningún canal para esa referencia exacta. Comprueba el @handle o el ID.', true);
    else setStatus(`${result.items.length} resultados en esta página · ${result.meta.quota.search} llamada(s) a search.list y ${result.meta.quota.general} unidad(es) del cupo general observadas.`);
  } catch (error) {
    if (!controller.signal.aborted) setStatus(error.message || 'No se pudo completar la consulta.', true);
  } finally {
    if (state.controller === controller) {
      $('search').disabled = false;
      $('search').replaceChildren(Object.assign(document.createElement('span'), { ariaHidden: 'true', textContent: '⌕' }), document.createTextNode(' Investigar'));
      $('previous-page').disabled = state.pageIndex === 0;
      $('next-page').disabled = !state.nextPageToken;
    }
  }
}

$('search').addEventListener('click', async () => {
  const query = $('query').value.trim();
  const key = $('key').value.trim();
  if (!query || !key) return setStatus('Introduce una consulta y una clave API.', true);
  if (!$('consent').checked) return setStatus('Para continuar, acepta la política de privacidad y los términos de uso.', true);
  const mode = $('mode').value;
  if (mode === 'uploads' || (mode === 'channel' && isExactChannelReference(query))) {
    try { channelReference(query); } catch (error) { return setStatus(error.message, true); }
  }
  if (mode === 'video' && $('date-from').value && $('date-to').value && $('date-from').value > $('date-to').value) {
    return setStatus('La fecha inicial es posterior a la final.', true);
  }
  state.request = { mode, query, key, filters: mode === 'video' ? {
    from: $('date-from').value, to: $('date-to').value, duration: $('duration').value, order: $('api-order').value,
    regionCode: $('region').value.trim().toUpperCase(), language: $('language').value.trim(), timeZone: DISPLAY_TIME_ZONE
  } : {} };
  state.pageTokens = [null];
  state.pageIndex = 0;
  state.items = [];
  state.meta = null;
  state.nextPageToken = null;
  state.kind = '';
  $('filter').value = '';
  $('min-views').value = '';
  $('sort').value = 'api';
  renderResults();
  await runSearch(null, 0);
});

$('next-page').addEventListener('click', async () => {
  if (!state.nextPageToken) return;
  await runSearch(state.nextPageToken, state.pageIndex + 1);
});

$('previous-page').addEventListener('click', async () => {
  if (state.pageIndex === 0) return;
  await runSearch(state.pageTokens[state.pageIndex - 1], state.pageIndex - 1);
});

$('clear').addEventListener('click', () => {
  state.controller?.abort();
  state.items = [];
  state.kind = '';
  state.meta = null;
  state.request = null;
  state.nextPageToken = null;
  state.pageTokens = [null];
  state.pageIndex = 0;
  $('result-meta').hidden = true;
  $('result-terms').hidden = true;
  state.comparison = null;
  $('query').value = '';
  const keyCleared = clearSessionKey();
  $('filter').value = '';
  $('filter').disabled = true;
  $('analysis-filters').hidden = true;
  $('pagination').hidden = true;
  const empty = document.createElement('div'); empty.className = 'empty-state';
  const icon = document.createElement('span'); icon.setAttribute('aria-hidden', 'true'); icon.textContent = '⌕';
  const title = document.createElement('h3'); title.textContent = 'Tu investigación aparecerá aquí';
  const detail = document.createElement('p'); detail.textContent = 'Elige un tipo de búsqueda, introduce tu consulta y acepta las condiciones.';
  empty.append(icon, title, detail); $('results').replaceChildren(empty);
  setStatus(keyCleared ? 'Se limpió la consulta y la clave de esta sesión.' : 'Se limpió la consulta. La clave guardada en este dispositivo se mantiene; usa «Borrar clave» para eliminarla.');
});

// The geographic interface is optional and loaded on demand: if it fails, every other view keeps working.
let geoLoading = null;
const loadGeo = () => {
  geoLoading ||= import('./geo-ui.js').then(m => m.initGeo()).catch(error => {
    geoLoading = null;
    console.error('Geo initialization failed:', error);
    const s = $('geo-status');
    if (s) { s.textContent = `No se pudo cargar la vista geográfica: ${error.message} El resto de VideoScope funciona sin ella; usa el grafo o el centro de mando.`; s.classList.add('error'); }
  });
  return geoLoading;
};
window.addEventListener('videoscope:view-changed', e => { if (e.detail.view === 'globe' || e.detail.view === 'map') loadGeo(); });
initViews();
initReferenceChannels({ getKey: () => $('key').value.trim(), hasConsent: () => $('consent').checked,
  openUploads: channelId => { $('mode').value = 'uploads'; syncApiFilters(); $('query').value = channelId; $('search').click(); location.hash = '#discover'; } })
  .catch(error => console.error('Reference channels initialization failed:', error));
initOwnAnalytics().then(() => initOAuth()).catch(error => console.error('Own analytics initialization failed:', error));
const searchTopic = query => { $('mode').value = 'video'; syncApiFilters(); $('query').value = query; location.hash = '#discover'; $('search').click(); };
initResearch({ searchTopic, saveReference: channelId => addReferenceChannel({ channelId }), createDecision: createDecisionFromResearch })
  .catch(error => console.error('Research initialization failed:', error));
initDecisions().catch(error => console.error('Decisions initialization failed:', error));
initTitleLab().catch(error => console.error('Title lab initialization failed:', error));
initWorkspace().catch(error => console.error('Workspace initialization failed:', error));
initGrowth().catch(error => console.error('Growth initialization failed:', error));
initGraph().catch(error => console.error('Graph initialization failed:', error));
initAnalyst();
initCommand();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  // Reload only when an active worker is replaced (an update). On a first visit the new worker merely claims this
  // page: reloading then would wipe what lives only in memory (API key, results, selection) seconds after opening.
  let controlled = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (controlled) location.reload(); controlled = true; });
  navigator.serviceWorker.register('./sw.js').then(registration => {
    const update = $('update');
    const offerUpdate = () => { update.hidden = false; };
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate();
      });
    });
    if (registration.waiting && navigator.serviceWorker.controller) offerUpdate();
    update.addEventListener('click', () => registration.waiting?.postMessage({ type: 'SKIP_WAITING' }));
  }).catch(() => setStatus('La aplicación funciona, pero no se pudo registrar el modo offline.', true));
}
