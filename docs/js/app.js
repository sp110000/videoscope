import { channelReference, searchYouTube } from './youtube.js';

const $ = id => document.getElementById(id);
const state = { controller: null, items: [] };
const number = value => value === undefined ? 'No disponible' : Number(value).toLocaleString('es-CO');
const date = value => value ? new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium' }).format(new Date(value)) : 'Fecha no disponible';

function setStatus(message = '', isError = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', isError);
}

function addExternalLink(anchor, href, label) {
  const url = new URL(href);
  if (url.protocol !== 'https:' || !['youtube.com', 'www.youtube.com'].includes(url.hostname)) return;
  anchor.href = url.href;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.textContent = label;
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
  const heading = document.createElement('h3');
  const link = document.createElement('a');
  const destination = isChannel
    ? `https://www.youtube.com/channel/${encodeURIComponent(item.id)}`
    : `https://www.youtube.com/watch?v=${encodeURIComponent(item.id)}`;
  addExternalLink(link, destination, item.snippet?.title || 'Sin título');
  heading.append(link);
  const meta = document.createElement('div');
  meta.className = 'result-meta';
  const fields = isChannel
    ? [['Suscriptores', item.statistics?.hiddenSubscriberCount ? undefined : item.statistics?.subscriberCount], ['Videos', item.statistics?.videoCount], ['Vistas totales', item.statistics?.viewCount]]
    : [['Canal', item.snippet?.channelTitle], ['Vistas', item.statistics?.viewCount], ['Publicado', date(item.snippet?.publishedAt)], ['Duración', item.contentDetails?.duration]];
  for (const [label, value] of fields) {
    const span = document.createElement('span');
    span.textContent = `${label}: ${typeof value === 'number' || /^\d+$/.test(value || '') ? number(value) : value || 'No disponible'}`;
    meta.append(span);
  }
  content.append(heading, meta);
  if (item.snippet?.description) {
    const description = document.createElement('p');
    description.className = 'result-description';
    description.textContent = item.snippet.description.slice(0, 350);
    content.append(description);
  }
  card.append(content);
  return card;
}

function render(kind, items) {
  const root = $('results');
  root.replaceChildren();
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    const title = document.createElement('h3');
    title.textContent = 'No se encontraron resultados';
    const detail = document.createElement('p');
    detail.textContent = 'Prueba con otra consulta. YouTube puede omitir datos que no estén disponibles públicamente.';
    empty.append(title, detail);
    root.append(empty);
    return;
  }
  const sorted = kind === 'video'
    ? [...items].sort((a, b) => Number(b.statistics?.viewCount || 0) - Number(a.statistics?.viewCount || 0))
    : items;
  for (const item of sorted) root.append(cardFor(item, kind));
  $('filter').disabled = false;
  $('filter').value = '';
  $('filter').oninput = () => {
    const term = $('filter').value.toLocaleLowerCase('es');
    for (const element of root.children) element.hidden = !element.textContent.toLocaleLowerCase('es').includes(term);
  };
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

$('search').addEventListener('click', async () => {
  const query = $('query').value.trim();
  const key = $('key').value.trim();
  if (!query || !key) return setStatus('Introduce una consulta y una clave API.', true);
  if (!$('consent').checked) return setStatus('Para continuar, acepta la política de privacidad y los términos de uso.', true);
  if ($('mode').value === 'uploads' || $('mode').value === 'channel') {
    try { if ($('mode').value === 'uploads' || query.startsWith('@') || /^UC[A-Za-z0-9_-]{22}$/.test(query) || query.includes('youtube.com')) channelReference(query); }
    catch (error) { return setStatus(error.message, true); }
  }
  state.controller?.abort();
  const controller = new AbortController();
  state.controller = controller;
  $('search').disabled = true;
  $('search').textContent = 'Consultando…';
  $('results').replaceChildren();
  setStatus('Consultando datos públicos de YouTube…');
  try {
    const result = await searchYouTube({ mode: $('mode').value, query, key, signal: controller.signal });
    if (controller.signal.aborted) return;
    state.items = result.items;
    render(result.kind, result.items);
    setStatus(`${result.items.length} resultados. Los datos se muestran tal como los proporciona YouTube; la ordenación por vistas usa el campo oficial.`);
  } catch (error) {
    if (!controller.signal.aborted) setStatus(error.message || 'No se pudo completar la consulta.', true);
  } finally {
    if (state.controller === controller) {
      $('search').disabled = false;
      $('search').innerHTML = '<span aria-hidden="true">⌕</span> Investigar';
    }
  }
});

$('clear').addEventListener('click', () => {
  state.controller?.abort();
  state.items = [];
  $('query').value = '';
  $('key').value = '';
  $('filter').value = '';
  $('filter').disabled = true;
  $('results').innerHTML = '<div class="empty-state"><span aria-hidden="true">⌕</span><h3>Tu investigación aparecerá aquí</h3><p>Elige un tipo de búsqueda, introduce tu consulta y acepta las condiciones.</p></div>';
  setStatus('Se limpió la consulta y la clave de esta sesión.');
});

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
