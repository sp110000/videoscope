import { channelReference, isExactChannelReference, searchYouTube } from './youtube.js';
import { observeChannels, observeVideos } from './geo-observations.js';
import { initReferenceChannels, addReferenceChannel } from './references.js';
import { initOwnAnalytics } from './own-analytics.js';
import { initOAuth } from './oauth-ui.js';
import { initResearch, addExample, addChannel, addTerms, activeResearchId, createResearch, inActiveResearch } from './research-ui.js';
import { channelComparison, frequentTerms, OUTLIER_METHOD } from './research.js';
import { initDecisions, createDecisionFromResearch } from './decisions.js';
import { initTitleLab } from './title-lab.js';
import { describeResultMeta, describeQuota, formatDate, formatDateTime, summarizeResultMeta, DISPLAY_TIME_ZONE } from './provenance.js';
import { initWorkspace } from './workspace.js';
import { initViews } from './views.js';
import { initGrowth } from './growth-ui.js';
import { initGraph } from './graph-ui.js';
import { initAnalyst } from './analyst-ui.js';
import { initCommand } from './command-ui.js';
import { clearSessionKey, initApiKey } from './key-ui.js';
import { initInsights, renderDemand } from './insights-ui.js';

const $ = id => document.getElementById(id);
const state = { controller: null, items: [], kind: '', pageTokens: [null], pageIndex: 0, nextPageToken: null, meta: null, request: null, focusVideo: null, nextFocus: null };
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

const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;

function button(text, className, onClick) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = `button ${className}`; b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

function safeThumbnail(item, alt) {
  const imageUrl = item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url;
  if (!imageUrl) return null;
  try {
    const url = new URL(imageUrl);
    if (url.protocol !== 'https:' || !['ytimg.com', 'i.ytimg.com'].some(host => url.hostname === host || url.hostname.endsWith(`.${host}`))) return null;
    const image = document.createElement('img');
    image.src = url.href; image.alt = alt; image.loading = 'lazy'; image.referrerPolicy = 'no-referrer';
    return image;
  } catch { return null; } // Ignore malformed thumbnail URLs.
}

// Topic for a research created from Discover: the topic search, else the given fallback (a video or channel title).
function currentTopic(fallback = '') {
  if (state.request?.mode === 'video') return state.request.query;
  if (!state.request && $('mode').value === 'video') return $('query').value.trim();
  return String(fallback || '').trim();
}

/** Research action of a card: «Añadir…» with an active research, «Nueva investigación…» without one (CSS shows one). */
function researchButtons(item, isChannel) {
  const add = button(isChannel ? 'Añadir canal a investigación' : 'Añadir a investigación', 'secondary research-add', async () => {
    try { await (isChannel ? addChannel(item.id) : addExample(item.id)); setStatus(isChannel ? 'Canal añadido a la investigación activa.' : 'Video añadido a la investigación activa.'); }
    catch (error) { setStatus(error.message, true); }
  });
  const create = button(isChannel ? 'Nueva investigación con este canal' : 'Nueva investigación con este video', 'secondary research-new', async () => {
    const topic = currentTopic(item.snippet?.title);
    try {
      await createResearch(topic);
      await (isChannel ? addChannel(item.id) : addExample(item.id));
      setStatus(`Investigación «${topic.slice(0, 160)}» creada y activa con este ${isChannel ? 'canal' : 'video'}. Sigue añadiendo desde los resultados.`);
    } catch (error) { setStatus(error.message, true); }
  });
  create.title = 'Crea una investigación con el tema de esta búsqueda y añade este resultado';
  return [add, create];
}

// A result already in the active research says so instead of offering to add it again.
function syncResearchButtons() {
  for (const card of $('results').querySelectorAll('.result-card[data-id]')) {
    const isChannel = card.classList.contains('channel-card');
    const done = inActiveResearch(card.dataset.id, isChannel);
    const add = card.querySelector('.research-add');
    if (!add) continue;
    add.disabled = done;
    add.textContent = done ? (isChannel ? 'Canal ya en la investigación' : 'Ya en la investigación') : (isChannel ? 'Añadir canal a investigación' : 'Añadir a investigación');
    card.classList.toggle('in-research', done);
  }
}
window.addEventListener('videoscope:active-research-changed', syncResearchButtons);

function provenanceDetails(item, cmp) {
  const details = document.createElement('details');
  details.className = 'card-provenance';
  const summary = document.createElement('summary');
  summary.textContent = 'Procedencia';
  const official = document.createElement('p');
  official.textContent = `Valores oficiales de YouTube para este recurso${state.meta ? ` · consultados ${formatDateTime(state.meta.fetchedAt)}` : ''} · sin puntuaciones propias. Las cifras son acumuladas desde la publicación y no indican crecimiento reciente. Fechas en hora de Colombia (${DISPLAY_TIME_ZONE}).`;
  details.append(summary, official);
  if (cmp) {
    const own = document.createElement('p');
    own.textContent = `«Comparación en el canal» es un cálculo propio de VideoScope (formato ${cmp.bucket || '—'}, n=${cmp.n}): ${OUTLIER_METHOD.description}`;
    details.append(own);
  }
  return details;
}

function comparisonChip(cmp) {
  // Only «ok» carries a ratio: build that label only for it (a video too recent to compare has none).
  const label = cmp.status === 'ok' && Number.isFinite(cmp.ratio) ? `${cmp.ratio.toLocaleString('es-CO', { maximumFractionDigits: 1 })}× la mediana del canal`
    : { 'too-recent': 'Muy reciente para comparar', insufficient: `Sin datos suficientes (n=${cmp.n})` }[cmp.status] || 'Sin datos para comparar';
  const chip = metric(`Comparación en el canal · formato ${cmp.bucket || '—'}${cmp.status === 'ok' ? ` · n=${cmp.n}` : ''} · cálculo propio`, label, true);
  chip.title = OUTLIER_METHOD.description;
  chip.classList.add('derived-chip');
  return chip;
}

function cardFor(item, kind) {
  const isChannel = kind === 'channel';
  const title = item.snippet?.title || 'Sin título';
  const card = document.createElement('article');
  card.className = `result-card ${isChannel ? 'channel-card' : 'video-card'}`;
  card.dataset.id = item.id;
  if (!isChannel && item.id === state.focusVideo) card.classList.add('is-focus');
  const cmp = isChannel ? null : state.comparison?.get(item.id);
  const duration = isChannel ? '' : durationLabel(item.contentDetails?.duration);

  if (isChannel) {
    // Without an image from YouTube the avatar frame stays, so the content never falls into the narrow column.
    const image = safeThumbnail(item, `Imagen del canal ${title}`);
    if (image) card.append(image);
    else {
      const avatar = Object.assign(document.createElement('span'), { className: 'channel-avatar', textContent: [...title.trim()][0]?.toLocaleUpperCase('es') || '?' });
      avatar.setAttribute('aria-hidden', 'true');
      card.append(avatar);
    }
  } else {
    // A fixed 16:9 frame keeps every card aligned, with or without a thumbnail from YouTube.
    const thumb = document.createElement('div');
    thumb.className = 'card-thumb';
    const image = safeThumbnail(item, `Miniatura del video ${title}`);
    if (image) thumb.append(image);
    else {
      const placeholder = Object.assign(document.createElement('span'), { className: 'thumb-placeholder', textContent: '▶' });
      placeholder.setAttribute('aria-hidden', 'true');
      thumb.append(placeholder);
    }
    if (duration !== 'No disponible') {
      const badge = document.createElement('span');
      badge.className = 'duration-badge'; badge.textContent = duration; badge.setAttribute('aria-hidden', 'true');
      thumb.append(badge);
    }
    card.append(thumb);
  }

  const content = document.createElement('div');
  content.className = 'result-content';
  const heading = document.createElement('h3');
  const link = document.createElement('a');
  externalLink(link, isChannel ? `https://www.youtube.com/channel/${encodeURIComponent(item.id)}` : `https://www.youtube.com/watch?v=${encodeURIComponent(item.id)}`, title);
  heading.append(link);
  content.append(heading);
  if (!isChannel) {
    const meta = document.createElement('p');
    meta.className = 'card-meta';
    meta.textContent = [item.snippet?.channelTitle || 'Canal no disponible', `publicado ${date(item.snippet?.publishedAt)}`, `duración ${duration}`].join(' · ');
    content.append(meta);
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
    if (cmp) metrics.append(comparisonChip(cmp));
  }
  content.append(metrics);

  if (item.snippet?.description) {
    const description = document.createElement('p');
    description.className = 'result-description';
    description.textContent = item.snippet.description.slice(0, 350);
    content.append(description);
  }

  // Investigate, compare and save are always visible: they are the next step after reading a result.
  const actions = document.createElement('div');
  actions.className = 'card-actions result-actions';
  actions.append(...researchButtons(item, isChannel));
  const channelId = isChannel ? item.id : item.snippet?.channelId;
  if (CHANNEL_ID.test(channelId || '')) {
    if (isChannel) actions.append(button('Ver subidas recientes', 'tertiary', () => openUploads(item.id)));
    else if (state.request?.mode !== 'uploads') {
      const compare = button('Comparar en su canal', 'tertiary', () => openUploads(channelId, item.id));
      compare.title = 'Abre las subidas recientes del canal con la comparación frente a su mediana (cálculo propio)';
      actions.append(compare);
    }
    const channelTitle = isChannel ? title : item.snippet?.channelTitle || '';
    actions.append(button(isChannel ? 'Guardar como referencia' : 'Guardar canal como referencia', 'tertiary', async () => {
      try { await addReferenceChannel({ channelId }); setStatus(`Canal guardado en referencias: ${channelTitle || channelId}.`); }
      catch (error) { setStatus(error.message, true); }
    }));
  }
  content.append(actions, provenanceDetails(item, cmp));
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
    syncResearchButtons();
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
    // Provenance stays one click away: a one-line summary, with source, scope, quota and limits inside.
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = summarizeResultMeta(state.meta, { pageIndex: state.pageIndex, pageSize: state.items.length });
    details.append(summary);
    for (const line of describeResultMeta(state.meta, { pageIndex: state.pageIndex, pageSize: state.items.length })) {
      const p = document.createElement('p');
      p.textContent = line;
      details.append(p);
    }
    metaRoot.append(details);
  }
}

function renderTerms() {
  const root = $('result-terms');
  root.replaceChildren();
  // Observed demand only for a topic search (not a channel's uploads, which say nothing about a topic).
  renderDemand(state.items, { show: state.kind === 'video' && state.meta?.scope === 'search' });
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

// YouTube-side filters only apply to topic searches; they start folded and show how many are set.
const FILTER_DEFAULTS = { 'date-from': '', 'date-to': '', duration: 'any', 'api-order': 'relevance', region: '', language: '' };
function syncApiFilters() {
  const disabled = $('mode').value !== 'video';
  $('api-filters').disabled = disabled;
  $('api-filters').classList.toggle('is-disabled', disabled);
  $('api-filters-box').hidden = disabled;
  const active = Object.entries(FILTER_DEFAULTS).filter(([id, value]) => $(id).value.trim() !== value).length;
  $('api-filters-count').textContent = active ? `${active} activo(s)` : 'ninguno activo';
}
$('mode').addEventListener('change', syncApiFilters);
for (const id of Object.keys(FILTER_DEFAULTS)) $(id).addEventListener('change', syncApiFilters);
syncApiFilters();

/** Shows Discover: as a panel on the globe and the map (without leaving the Earth), otherwise as its view. */
function showDiscover() {
  const toggle = $('geo-discover-toggle');
  if (toggle && ['globe', 'map'].includes(document.body.dataset.view)) { if (document.body.dataset.geoPanel !== 'discover') toggle.click(); return; }
  location.hash = '#discover';
}

/** Opens a channel's recent uploads in Discover; with a video ID, that video is highlighted if it is on the page. */
function openUploads(channelId, videoId = null) {
  $('mode').value = 'uploads'; syncApiFilters();
  $('query').value = channelId;
  state.nextFocus = videoId;
  showDiscover();
  $('search').click();
}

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
    else {
      let focus = '';
      if (state.focusVideo && state.kind === 'video') {
        const card = [...$('results').querySelectorAll('.result-card')].find(c => c.dataset.id === state.focusVideo);
        // The video stays the target while paging, so «Siguiente →» keeps looking for it in older uploads.
        if (card) focus = ' El video que querías comparar está resaltado.';
        else if (state.nextPageToken) focus = ` El video que querías comparar no está en esta página de subidas; pulsa «Siguiente →» para buscarlo en subidas anteriores (esta página consumió ${result.meta.quota.general} unidad(es) del cupo general; cada página consume lo mismo).`;
        else focus = ' El video que querías comparar no está en las subidas listadas de este canal.';
        card?.scrollIntoView({ block: 'center' });
      }
      setStatus(`${result.items.length} resultados en esta página · ${result.meta.quota.search} llamada(s) a search.list y ${result.meta.quota.general} unidad(es) del cupo general observadas.${focus}`);
    }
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
  state.focusVideo = state.nextFocus;
  state.nextFocus = null;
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
  $('result-demand').hidden = true;
  state.comparison = null;
  state.focusVideo = null;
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
  openUploads: channelId => openUploads(channelId) })
  .catch(error => console.error('Reference channels initialization failed:', error));
initOwnAnalytics().then(() => initOAuth()).catch(error => console.error('Own analytics initialization failed:', error));
const searchTopic = query => { $('mode').value = 'video'; syncApiFilters(); $('query').value = query; showDiscover(); $('search').click(); };
initResearch({ searchTopic, saveReference: channelId => addReferenceChannel({ channelId }), createDecision: createDecisionFromResearch,
  currentTopic: () => currentTopic(), notify: setStatus })
  .catch(error => console.error('Research initialization failed:', error));
initDecisions().catch(error => console.error('Decisions initialization failed:', error));
initTitleLab().catch(error => console.error('Title lab initialization failed:', error));
initWorkspace().catch(error => console.error('Workspace initialization failed:', error));
initGrowth().catch(error => console.error('Growth initialization failed:', error));
initGraph().catch(error => console.error('Graph initialization failed:', error));
initAnalyst();
initInsights({ getKey: () => $('key').value.trim(), hasConsent: () => $('consent').checked });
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
