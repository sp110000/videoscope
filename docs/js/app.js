import { channelReference, searchYouTube } from './youtube.js';
import { initWorkspace } from './workspace.js';

const $ = id => document.getElementById(id);
const state = { controller: null, items: [], kind: '', pageToken: null, pageTokens: [null], pageIndex: 0, nextPageToken: null };
const number = value => value === undefined || value === null ? 'No disponible' : Number(value).toLocaleString('es-CO');
const date = value => value ? new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium' }).format(new Date(value)) : 'Fecha no disponible';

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
    metrics.append(metric('Publicado', date(item.snippet?.publishedAt), true));
  }
  content.append(metrics);
  if (item.snippet?.description) {
    const description = document.createElement('p');
    description.className = 'result-description';
    description.textContent = item.snippet.description.slice(0, 350);
    content.append(description);
  }
  const provenance = document.createElement('p');
  provenance.className = 'source-note';
  provenance.textContent = 'Campos publicados por YouTube · No se calculan puntuaciones ni promedios';
  content.append(provenance);
  card.append(content);
  return card;
}

function matchesFilters(item) {
  if (state.kind !== 'video') return true;
  const published = item.snippet?.publishedAt ? new Date(item.snippet.publishedAt) : null;
  const from = $('date-from').value ? new Date(`${$('date-from').value}T00:00:00`) : null;
  const to = $('date-to').value ? new Date(`${$('date-to').value}T23:59:59`) : null;
  if (from && (!published || published < from)) return false;
  if (to && (!published || published > to)) return false;
  const minimum = $('min-views').value === '' ? null : Number($('min-views').value);
  if (minimum !== null && Number(item.statistics?.viewCount || 0) < minimum) return false;
  const duration = durationParts(item.contentDetails?.duration);
  const seconds = duration ? duration.hours * 3600 + duration.minutes * 60 + duration.seconds : null;
  if ($('duration').value === 'short' && (seconds === null || seconds >= 240)) return false;
  if ($('duration').value === 'medium' && (seconds === null || seconds < 240 || seconds > 1200)) return false;
  if ($('duration').value === 'long' && (seconds === null || seconds <= 1200)) return false;
  return true;
}

function sortItems(items) {
  const sort = $('sort').value;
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
    title.textContent = 'No se encontraron resultados';
    const detail = document.createElement('p');
    detail.textContent = 'Prueba otra consulta. YouTube puede omitir datos que no estén disponibles públicamente.';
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
  $('pagination').hidden = !state.items.length || (!state.nextPageToken && state.pageIndex === 0);
  $('previous-page').disabled = state.pageIndex === 0;
  $('next-page').disabled = !state.nextPageToken;
  $('page-label').textContent = `Página ${state.pageIndex + 1}`;
}

function setTheme(value) {
  const dark = value === 'dark' || (value === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.body.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  if (value === 'system') delete document.body.dataset.theme;
  $('theme').value = value;
}

try {
  const theme = localStorage.getItem('videoscope.theme') || 'system';
  setTheme(theme);
  $('theme').addEventListener('change', () => {
    setTheme($('theme').value);
    localStorage.setItem('videoscope.theme', $('theme').value);
  });
} catch { setTheme('system'); }

matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
  if ($('theme').value === 'system') setTheme('system');
});

for (const id of ['filter', 'date-from', 'date-to', 'min-views', 'duration', 'sort']) {
  $(id).addEventListener('input', renderResults);
  $(id).addEventListener('change', renderResults);
}

async function runSearch(pageToken = null) {
  state.controller?.abort();
  const controller = new AbortController();
  state.controller = controller;
  $('search').disabled = true;
  $('search').textContent = 'Consultando…';
  $('previous-page').disabled = true;
  $('next-page').disabled = true;
  setStatus('Consultando datos públicos de YouTube…');
  try {
    const result = await searchYouTube({ mode: $('mode').value, query: $('query').value.trim(), key: $('key').value.trim(), signal: controller.signal, pageToken });
    if (controller.signal.aborted) return;
    state.kind = result.kind;
    state.items = result.items;
    state.nextPageToken = result.nextPageToken || null;
    renderResults();
    setStatus(`${result.items.length} resultados en esta página. Las cifras mostradas son campos oficiales por recurso, sin agregación.`);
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
  if ($('mode').value === 'uploads' || $('mode').value === 'channel') {
    try { if ($('mode').value === 'uploads' || query.startsWith('@') || /^UC[A-Za-z0-9_-]{22}$/.test(query) || query.includes('youtube.com')) channelReference(query); }
    catch (error) { return setStatus(error.message, true); }
  }
  state.pageTokens = [null];
  state.pageIndex = 0;
  state.items = [];
  state.nextPageToken = null;
  state.kind = '';
  $('filter').value = '';
  $('date-from').value = '';
  $('date-to').value = '';
  $('min-views').value = '';
  $('duration').value = 'any';
  $('sort').value = 'views';
  renderResults();
  await runSearch(null);
});

$('next-page').addEventListener('click', async () => {
  if (!state.nextPageToken) return;
  state.pageTokens = state.pageTokens.slice(0, state.pageIndex + 1);
  state.pageTokens.push(state.nextPageToken);
  state.pageIndex += 1;
  await runSearch(state.pageTokens[state.pageIndex]);
});

$('previous-page').addEventListener('click', async () => {
  if (state.pageIndex === 0) return;
  state.pageIndex -= 1;
  await runSearch(state.pageTokens[state.pageIndex]);
});

$('clear').addEventListener('click', () => {
  state.controller?.abort();
  state.items = [];
  state.nextPageToken = null;
  state.pageTokens = [null];
  state.pageIndex = 0;
  $('query').value = '';
  $('key').value = '';
  $('filter').value = '';
  $('filter').disabled = true;
  $('analysis-filters').hidden = true;
  $('pagination').hidden = true;
  const empty = document.createElement('div'); empty.className = 'empty-state';
  const icon = document.createElement('span'); icon.setAttribute('aria-hidden', 'true'); icon.textContent = '⌕';
  const title = document.createElement('h3'); title.textContent = 'Tu investigación aparecerá aquí';
  const detail = document.createElement('p'); detail.textContent = 'Elige un tipo de búsqueda, introduce tu consulta y acepta las condiciones.';
  empty.append(icon, title, detail); $('results').replaceChildren(empty);
  setStatus('Se limpió la consulta y la clave de esta sesión.');
});

initWorkspace().catch(error => console.error('Workspace initialization failed:', error));

if ('serviceWorker' in navigator && location.protocol === 'https:') {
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
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload());
  }).catch(() => setStatus('La aplicación funciona, pero no se pudo registrar el modo offline.', true));
}
