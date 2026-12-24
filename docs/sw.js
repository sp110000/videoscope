const CACHE = 'videoscope-shell-v65';
const CORE = [
  './estudio.html', './estudio.js', './planos.html', './planos.js',
  './', './index.html', './styles.css', './manifest.webmanifest', './favicon.ico',
  './icons/logo-32.png', './icons/logo-180.png', './icons/logo-192.png', './icons/logo-512.png', './icons/logo-maskable-192.png', './icons/logo-maskable-512.png', './js/app.js', './js/youtube.js',
  './help.html', './privacy.html', './terms.html', './audit-youtube.html',
  './js/db.js', './js/workspace.js', './js/rss.js', './js/feed-sources.js', './js/opml.js', './js/local-ai.js', './js/advanced.js', './js/backup.js', './js/references.js', './js/title-structure.js', './js/monetization-signals.js', './js/provenance.js', './js/analytics.js', './js/own-analytics.js', './js/charts.js', './js/youtube-analytics.js', './js/oauth-ui.js', './js/research.js', './js/research-ui.js', './js/decisions-core.js', './js/decisions.js', './js/editorial-checks.js', './js/title-lab.js', './js/ontology.js', './js/actions.js', './js/action-runner.js', './js/growth.js', './js/growth-ui.js', './js/launch-plan.js', './js/graph-ui.js', './js/views.js', './js/script-review.js', './js/analyst.js', './js/analyst-ui.js', './js/ai-providers.js',
  './js/geo.js', './js/geo-model.js', './js/geo-observations.js', './js/geo-ui.js', './js/geo-state.js', './js/geo-render.js', './js/geo-panel.js', './js/geo-access.js', './js/geo-panels.js', './js/insights.js', './js/insights-ui.js', './js/news.js', './js/news-fips.js', './js/news-batch.js', './js/news-sources.js', './js/geo-news-ui.js', './js/studio-test-ui.js', './js/relief-worker.js', './js/selection.js', './js/command-ui.js', './js/key-store.js', './js/key-ui.js', './js/streets.js', './js/geo-streets.js', './js/maplibre-loader.js', './js/globe-gl.js', './js/geo-gl.js', './js/geo-divisions.js', './js/geo-prefs.js', './js/cities.js', './data/countries-110m.json', './data/cities.json'
];
// MapLibre (about 1.7 MB) is not downloaded at install: only when «Calles» is opened, then kept for offline use.
const ON_DEMAND = ['./vendor/maplibre/maplibre-gl.js', './vendor/maplibre/maplibre-gl-worker.js', './vendor/maplibre/maplibre-gl.css'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE)));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('videoscope-shell-') && key !== CACHE).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.search || url.pathname.endsWith('/sw.js')) return;
  // Never intercept YouTube API traffic; only known same-origin shell assets are cached.
  const scopePath = new URL(self.registration.scope).pathname;
  const relative = url.pathname.startsWith(scopePath) ? url.pathname.slice(scopePath.length) : null;
  if (relative === null) return;
  const allowed = [...CORE, ...ON_DEMAND].map(path => path.replace(/^\.\//, ''));
  // Departments, states and provinces (one small file per country): kept once used, like MapLibre.
  const divisions = /^data\/regions\/[A-Za-z0-9]+\.json$/.test(relative);
  if (!allowed.includes(relative) && !divisions) return;
  event.respondWith(fetch(request).then(response => {
    if (response.ok && response.type === 'basic') {
      const copy = response.clone();
      caches.open(CACHE).then(cache => cache.put(request, copy));
    }
    return response;
  }).catch(() => caches.match(request).then(cached => cached || (divisions ? Response.error() : caches.match('./index.html')))));
});
