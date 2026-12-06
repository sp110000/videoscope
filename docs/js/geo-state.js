// Shared state, constants and small helpers of the geographic interface (see geo-ui.js).
import { GEO_RELATIONS, PROVENANCE_GROUPS } from './geo-model.js';
import { placeLabel } from './selection.js';

export const $ = id => document.getElementById(id);
export const el = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined && text !== null) n.textContent = text; if (className) n.className = className; return n; };
export const button = (text, onClick, className = 'button secondary') => { const b = el('button', text, className); b.type = 'button'; b.addEventListener('click', onClick); return b; };
export const fmt = iso => (iso ? String(iso).slice(0, 16).replace('T', ' ') : '—');
export const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export const STANCES = { favor: 'A favor', contra: 'En contra', neutral: 'Contexto' };
export const LAYERS_EXTRA = { conexiones: 'Conexiones entre lugares', puntos: 'Puntos de ubicación declarada', divisiones: 'Departamentos, estados y provincias del país elegido', ciudades: 'Ciudades (Natural Earth)' };
export const COLORS = { bg: '#050b14', sphere: '#0b1a2e', land: '#1b2a3c', border: 'rgba(150,190,230,0.28)', dossier: '#2a9d8f', signal: '#4b5a92', selected: '#f4a261', grid: 'rgba(120,160,210,0.13)',
  arcDossier: '#e9c46a', arcChannel: '#e76f51', point: '#ffb703', city: '#f1f5f9', pin: '#e63946', text: '#e8f1ff', division: 'rgba(232,241,255,0.55)' };

export const S = {
  initialized: false, countries: [], byKey: new Map(), gazetteer: null, records: [], graph: null,
  all: { relations: [], rejected: [], unresolved: [] }, filtered: [], places: new Map(), arcs: [],
  mode: 'globe', lon0: -66, lat0: 8, // initial view, also restored by Inicio (see resetView)
  zoom: 1, panX: 0, panY: 0, selected: '', hover: '', region: '', recordContext: '',
  expanded: new Set(), hypothesisResearch: '',
  layers: new Set([...Object.keys(GEO_RELATIONS), ...Object.keys(LAYERS_EXTRA)].filter(l => l !== 'ciudades')), // cities: off until asked (400 KB)
  cities: null, found: null, // found: the city of the last search (marked on the globe and the map)
  filters: { topic: '', from: '', to: '', groups: Object.keys(PROVENANCE_GROUPS), coverage: 'todos' },
  relief: { on: false, src: null, img: null, cache: null, key: '', place: null, next: null, loading: null, worker: undefined, pending: '', lastMs: 0, sharpen: 0 }, autoRotate: false, noMap: false, canvas: null, ctx: null, w: 0, h: 0, dpr: 1, backing: 0, frame: 0, last: 0, anim: null, pointers: new Map(), drag: null, pausedUntil: 0
};

export const reliefOn = () => S.relief.on && !!S.relief.src;
export const status = (m, error = false) => { const s = $('geo-status'); if (s) { s.textContent = m; s.classList.toggle('error', error); } };
export const visible = () => ['globe', 'map'].includes(document.body.dataset.view) && !S.noMap;
export const countryOf = key => S.byKey.get(key);
export const nameOf = key => countryOf(key)?.name || placeLabel(key) || key;
export const inRegion = c => !S.region || (S.region.startsWith('reg:') ? c.region === S.region.slice(4) : c.subregion === S.region.slice(4));

export const INITIAL = { lon0: -66, lat0: 8 };

// Collapsible sections of the country panel: closed every time a country is opened; while it stays selected, the
// panel keeps what the user opened across re-renders (a query finishing, a filter changing).
const opened = { place: '', ids: new Set() };
export function collapsible(det, key = det.id) {
  if (opened.place !== S.selected) { opened.place = S.selected; opened.ids.clear(); }
  det.open = opened.ids.has(key);
  det.addEventListener('toggle', () => { if (det.open) opened.ids.add(key); else opened.ids.delete(key); });
  return det;
}
