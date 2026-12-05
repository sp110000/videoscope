// View router: one workspace per hash. The Earth is the home view (owner's vision): an empty or unknown hash opens the globe. Old anchors (#research, #title-lab, …) still work: they open the
// view that contains them and scroll to the element.
export const VIEWS = [
  ['globe', 'Globo 3D', '◍'], ['map', 'Mapa 2D', '▭'], ['overview', 'Centro de mando', '◉'], ['graph', 'Grafo de inteligencia', '⬡'],
  ['discover', 'Descubrir', '⌕'], ['channels', 'Canales', '◎'], ['research', 'Investigación', '◇'], ['growth', 'Crecimiento', '↗'],
  ['analytics', 'Analítica', '▤'], ['content', 'Laboratorio de contenido', '▣'], ['decisions', 'Decisiones', '✓'], ['analyst', 'Analista IA', '✦'],
  ['workspace', 'Espacio de trabajo', '▦']
];
export const HOME = 'globe';
const IDS = new Set(VIEWS.map(([id]) => id));
let initialized = false;

export function viewForHash(hash, doc = document) {
  const id = decodeURIComponent(String(hash || '').replace(/^#/, ''));
  if (IDS.has(id)) return { view: id, target: null };
  const target = id ? doc.getElementById(id) : null;
  return { view: target?.closest('[data-view]')?.dataset.view.split(/\s+/)[0] || HOME, target };
}

export function showView(hash = location.hash, { moveFocus = false } = {}) {
  const { view, target } = viewForHash(hash);
  document.body.dataset.view = view;
  for (const section of document.querySelectorAll('[data-view]')) if (section !== document.body) section.hidden = !section.dataset.view.split(/\s+/).includes(view);
  for (const link of document.querySelectorAll('.sidebar nav a')) {
    const active = link.getAttribute('href') === `#${view}`;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  }
  // «Explorar» groups Descubrir, Canales and Investigación: it opens by itself when one of them is the current view.
  const group = document.getElementById('nav-explore');
  if (group) { const inside = Boolean(group.querySelector('a.active')); group.classList.toggle('has-active', inside); if (inside) group.open = true; }
  const label = VIEWS.find(([id]) => id === view)?.[1] || 'Globo 3D';
  const heading = document.getElementById('view-title');
  if (heading) heading.textContent = label;
  document.title = `${label} · VideoScope`;
  if (target && !target.dataset.view) target.scrollIntoView({ block: 'start' });
  else window.scrollTo(0, 0);
  // After a navigation, keyboard and screen-reader users land on the new view's title instead of staying on the link.
  if (moveFocus && heading && !(target && !target.dataset.view)) heading.focus({ preventScroll: true });
  window.dispatchEvent(new CustomEvent('videoscope:view-changed', { detail: { view } }));
  return view;
}

export function initViews() {
  if (initialized) return;
  initialized = true;
  window.addEventListener('hashchange', () => showView(location.hash, { moveFocus: true }));
  // «Saltar al contenido» must not go through the router: #main is not a view and would open the home view.
  for (const skip of document.querySelectorAll('.skip-link')) skip.addEventListener('click', event => {
    event.preventDefault();
    document.getElementById('main')?.focus({ preventScroll: false });
  });
  // Narrow screens show the menu as one scrolling row: the group stays open there so no view is hidden behind it.
  const group = document.getElementById('nav-explore'), narrow = window.matchMedia?.('(max-width: 680px)');
  if (group && narrow) { const sync = () => { if (narrow.matches) group.open = true; }; sync(); narrow.addEventListener?.('change', sync); }
  showView();
}
