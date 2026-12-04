// Geographic interface: Globe 3D and Map 2D over the same objects, actions and selection as the rest of
// VideoScope. Loaded on demand (dynamic import) when one of those views opens; nothing else depends on it.
// Rendering: Canvas 2D (orthographic and equirectangular projections), no WebGL, no tiles, no third-party
// requests. See GEO.md for the technology evaluation and the data-integrity rules.
import { listAllRecords } from './db.js';
import { perform } from './action-runner.js';
import { buildGraph, describeObject, isPlaceKey, LINK_LABELS } from './ontology.js';
import { decodeCountries, equirectangular, GEO_DATA_URL, greatCircle, orthographic, projectRing, countryAt, isNightAt, paintOrthographic, searchPlaces, subsolarPoint, REGIONS_ES } from './geo.js';
import { aggregateByPlace, audienceInCountry, buildGazetteer, CERTAINTY, collectRelations, connections, filterRelations, GEO_RELATIONS, PLACEABLE, PROVENANCE_GROUPS, subjectLabel } from './geo-model.js';
import { geoObservations, observeRegionResults } from './geo-observations.js';
import { currentSelection, placeLabel, select } from './selection.js';
import { openResearch } from './research-ui.js';
import { describePopular, fetchMostPopular, searchYouTube } from './youtube.js';

const $ = id => document.getElementById(id);
const el = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined && text !== null) n.textContent = text; if (className) n.className = className; return n; };
const button = (text, onClick, className = 'button secondary') => { const b = el('button', text, className); b.type = 'button'; b.addEventListener('click', onClick); return b; };
const fmt = iso => (iso ? String(iso).slice(0, 16).replace('T', ' ') : '—');
const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const STANCES = { favor: 'A favor', contra: 'En contra', neutral: 'Contexto' };
const LAYERS_EXTRA = { conexiones: 'Conexiones entre lugares', puntos: 'Puntos de ubicación declarada' };
const COLORS = { bg: '#050b14', sphere: '#0b1a2e', land: '#1b2a3c', border: 'rgba(150,190,230,0.28)', dossier: '#2a9d8f', signal: '#4b5a92', selected: '#f4a261', grid: 'rgba(120,160,210,0.13)',
  arcDossier: '#e9c46a', arcChannel: '#e76f51', point: '#ffb703', text: '#e8f1ff' };

const S = {
  initialized: false, countries: [], byKey: new Map(), gazetteer: null, records: [], graph: null,
  all: { relations: [], rejected: [], unresolved: [] }, filtered: [], places: new Map(), arcs: [],
  mode: 'globe', lon0: -66, lat0: 8, // initial view, also restored by Inicio (see resetView)
  zoom: 1, panX: 0, panY: 0, selected: '', hover: '', region: '', recordContext: '',
  expanded: new Set(), hypothesisResearch: '',
  layers: new Set([...Object.keys(GEO_RELATIONS), ...Object.keys(LAYERS_EXTRA)]),
  filters: { topic: '', from: '', to: '', groups: Object.keys(PROVENANCE_GROUPS), coverage: 'todos' },
  relief: { on: false, src: null, img: null, cache: null, key: '', loading: null, worker: undefined, pending: '', lastMs: 0, sharpen: 0 }, autoRotate: false, noMap: false, canvas: null, ctx: null, w: 0, h: 0, dpr: 1, backing: 0, frame: 0, last: 0, anim: null, pointers: new Map(), drag: null, pausedUntil: 0
};

const reliefOn = () => S.relief.on && !!S.relief.src;
const status = (m, error = false) => { const s = $('geo-status'); if (s) { s.textContent = m; s.classList.toggle('error', error); } };
const visible = () => ['globe', 'map'].includes(document.body.dataset.view) && !S.noMap;
const countryOf = key => S.byKey.get(key);
const nameOf = key => countryOf(key)?.name || placeLabel(key) || key;
const inRegion = c => !S.region || (S.region.startsWith('reg:') ? c.region === S.region.slice(4) : c.subregion === S.region.slice(4));

// ---------- data ----------
async function refreshData() {
  S.records = await listAllRecords();
  S.graph = buildGraph(S.records);
  S.all = collectRelations({ records: S.records, observations: geoObservations(), gazetteer: S.gazetteer, countries: S.countries });
  applyFilters();
}

function applyFilters() {
  const layers = [...S.layers].filter(l => GEO_RELATIONS[l]);
  S.filtered = filterRelations(S.all.relations, { ...S.filters, layers }).filter(r => !S.region || (countryOf(r.place) && inRegion(countryOf(r.place))));
  S.places = aggregateByPlace(S.filtered);
  S.arcs = S.layers.has('conexiones') ? connections(S.filtered, geoObservations()).filter(a => countryOf(a.from) && countryOf(a.to)) : [];
  S.shade = shading();
  renderList();
  renderPanel();
  requestDraw();
}

// «Colorear por»: relations (default), your audience (share in the latest country report) or opportunities
// (open hypotheses you associated with the place). Each mode shades only places with evidence for it.
function shading() {
  const mode = S.colorBy || 'relaciones';
  const map = new Map();
  if (mode === 'audiencia') {
    const reports = [...S.records.filter(r => r.type === 'analytics-import'), ...(geoObservations().audience || [])];
    for (const c of S.countries) {
      if (!c.code) continue;
      const a = audienceInCountry(reports, c.code);
      if (a?.share) map.set(c.key, a.share);
    }
  } else if (mode === 'oportunidades') {
    for (const r of S.all.relations) {
      if (r.relation !== 'tema') continue;
      const rec = S.graph?.nodes.get(r.subject.ref);
      if (rec?.type === 'hypothesis' && rec.status === 'abierta') map.set(r.place, (map.get(r.place) || 0) + 1);
    }
  }
  const max = Math.max(0, ...map.values());
  return { mode, map, max };
}

function shadeColor(c) {
  const v = S.shade?.map.get(c.key);
  if (!v || !S.shade.max) return COLORS.land;
  const t = 0.25 + 0.75 * (v / S.shade.max);
  return S.shade.mode === 'audiencia' ? `rgba(244,162,97,${t.toFixed(2)})` : `rgba(233,196,106,${t.toFixed(2)})`;
}

// ---------- projection and drawing ----------
function projection() {
  if (S.mode === 'globe') return orthographic({ lon0: S.lon0, lat0: S.lat0, r: Math.min(S.w, S.h) * 0.44 * S.zoom, cx: S.w / 2, cy: S.h / 2 });
  return equirectangular({ k: (S.w / 360) * S.zoom, cx: S.w / 2 + S.panX, cy: S.h / 2 + S.panY });
}

function clampPan() {
  const k = (S.w / 360) * S.zoom;
  const mx = Math.max(0, (360 * k - S.w) / 2), my = Math.max(0, (180 * k - S.h) / 2);
  S.panX = Math.max(-mx, Math.min(mx, S.panX)); S.panY = Math.max(-my, Math.min(my, S.panY));
}

// Cheap back-face cull for compact countries: if every bbox corner and the centre lie well behind the limb,
// nothing of the country can be visible (large or antimeridian-spanning boxes are always drawn).
function hiddenOnGlobe(c, proj) {
  if (proj.kind !== 'globe') return false;
  const [w, s, e, n] = c.bbox;
  if (e - w > 90 || n - s > 60) return false;
  for (const [lon, lat] of [[w, s], [w, n], [e, s], [e, n], [(w + e) / 2, (s + n) / 2]]) if (proj.project(lon, lat)[2] > -0.1) return false;
  return true;
}

function countryPath(c, proj) {
  if (hiddenOnGlobe(c, proj)) return null;
  const path = new Path2D();
  let any = false;
  for (const poly of c.polygons) for (const ring of poly) {
    const pts = projectRing(ring, proj);
    if (!pts) continue;
    any = true;
    path.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) path.lineTo(pts[i][0], pts[i][1]);
    path.closePath();
  }
  return any ? path : null;
}

const GRATICULE = [
  ...Array.from({ length: 12 }, (_, k) => Array.from({ length: 37 }, (_, i) => [-180 + k * 30, -90 + i * 5])),
  ...[-60, -30, 0, 30, 60].map(lat => Array.from({ length: 73 }, (_, i) => [-180 + i * 5, lat]))
];

function polyline(ctx, points, proj) {
  ctx.beginPath();
  let pen = false, prevLon = null;
  for (const [lon, lat] of points) {
    const [x, y, c] = proj.project(lon, lat);
    const wrap = proj.kind === 'map' && prevLon !== null && Math.abs(lon - prevLon) > 180;
    prevLon = lon;
    if ((proj.kind === 'globe' && c < 0) || wrap) { pen = false; if (!wrap) continue; }
    if (!pen) { ctx.moveTo(x, y); pen = true; } else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

const RELIEF_URL = 'data/relief-ne1-50m-2048.jpg';
/** Loads the self-hosted Natural Earth relief once, only when asked for. */
function loadRelief() {
  if (S.relief.loading) return S.relief.loading;
  S.relief.loading = new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
      S.relief.img = img; S.relief.src = x.getImageData(0, 0, c.width, c.height); resolve();
    };
    img.onerror = () => { S.relief.loading = null; reject(new Error('relief')); };
    img.src = RELIEF_URL;
  });
  return S.relief.loading;
}
// The worker paints; the main thread draws the latest painted disc. While the globe moves, that disc can be one
// request behind (a fraction of a degree at the rotation speeds used); it is exact again as soon as it stops.
function reliefWorker() {
  if (S.relief.worker !== undefined) return S.relief.worker;
  try {
    const w = new Worker(new URL('./relief-worker.js', import.meta.url), { type: 'module' });
    const copy = new Uint8ClampedArray(S.relief.src.data);
    w.postMessage({ type: 'texture', width: S.relief.src.width, height: S.relief.src.height, buffer: copy.buffer }, [copy.buffer]);
    w.onmessage = ({ data }) => {
      S.relief.pending = '';
      const c = S.relief.cache && S.relief.cache.width === data.n ? S.relief.cache : Object.assign(document.createElement('canvas'), { width: data.n, height: data.n });
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data.buffer), data.n, data.n), 0, 0);
      S.relief.cache = c; S.relief.key = data.key; S.relief.lastMs = data.ms;
      requestDraw();
    };
    w.onerror = () => { w.terminate(); S.relief.worker = null; S.relief.pending = ''; requestDraw(); };
    S.relief.worker = w;
  } catch { S.relief.worker = null; }
  return S.relief.worker;
}
function drawReliefGlobe(ctx, proj) {
  const moving = Boolean(S.drag || S.autoRotate || S.anim);
  const n = Math.max(64, Math.min(moving ? 480 : 900, Math.round(2 * proj.r * S.backing)));
  const key = `${n}|${proj.lon0.toFixed(2)}|${proj.lat0.toFixed(2)}`;
  if (S.relief.key !== key) {
    const worker = reliefWorker();
    if (worker) {
      // One request at a time; the next frame asks again with the orientation of that moment.
      if (!S.relief.pending) { S.relief.pending = key; worker.postMessage({ type: 'paint', n, lon0: proj.lon0, lat0: proj.lat0, key }); }
    } else {
      if (!S.relief.cache || S.relief.cache.width !== n) { S.relief.cache = document.createElement('canvas'); S.relief.cache.width = S.relief.cache.height = n; }
      const cx = S.relief.cache.getContext('2d'), out = cx.createImageData(n, n);
      const t = performance.now();
      paintOrthographic(S.relief.src, out, { lon0: proj.lon0, lat0: proj.lat0 });
      S.relief.lastMs = performance.now() - t;
      cx.putImageData(out, 0, 0); S.relief.key = key;
    }
  }
  if (moving && !S.relief.sharpen) S.relief.sharpen = setTimeout(() => { S.relief.sharpen = 0; requestDraw(); }, 250);
  if (S.relief.cache) ctx.drawImage(S.relief.cache, proj.cx - proj.r, proj.cy - proj.r, 2 * proj.r, 2 * proj.r);
}

function draw() {
  const { ctx, w, h } = S;
  if (!ctx || !w) return;
  ctx.setTransform(S.backing, 0, 0, S.backing, 0, 0);
  ctx.fillStyle = COLORS.bg; ctx.fillRect(0, 0, w, h);
  const proj = projection();
  if (proj.kind === 'globe') {
    // Atmosphere: a soft halo just outside the sphere (drawn, no imagery).
    const halo = ctx.createRadialGradient(proj.cx, proj.cy, proj.r * 0.98, proj.cx, proj.cy, proj.r * 1.12);
    halo.addColorStop(0, 'rgba(110,180,255,0.35)'); halo.addColorStop(1, 'rgba(110,180,255,0)');
    ctx.beginPath(); ctx.arc(proj.cx, proj.cy, proj.r * 1.12, 0, Math.PI * 2); ctx.fillStyle = halo; ctx.fill();
    const g = ctx.createRadialGradient(proj.cx - proj.r * 0.3, proj.cy - proj.r * 0.35, proj.r * 0.1, proj.cx, proj.cy, proj.r);
    g.addColorStop(0, '#12304f'); g.addColorStop(1, COLORS.sphere);
    ctx.beginPath(); ctx.arc(proj.cx, proj.cy, proj.r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(80,170,255,0.12)'; ctx.stroke();
    if (reliefOn()) drawReliefGlobe(ctx, proj);
  } else {
    const [x0, y0] = proj.project(-180, 90), [x1, y1] = proj.project(180, -90);
    ctx.fillStyle = COLORS.sphere; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    if (reliefOn()) ctx.drawImage(S.relief.img, x0, y0, x1 - x0, y1 - y0);
  }
  ctx.lineWidth = 1; ctx.strokeStyle = COLORS.grid;
  for (const line of GRATICULE) polyline(ctx, line, proj);

  if (S.dayNight) S.sun = subsolarPoint(new Date());
  for (const c of S.countries) {
    const path = countryPath(c, proj);
    if (!path) continue;
    const info = S.places.get(c.key);
    const plain = c.key !== S.selected && !(S.shade && S.shade.mode !== 'relaciones') && !info;
    // With relief, plain land stays almost clear so the terrain shows; countries with evidence keep a tint.
    ctx.globalAlpha = (inRegion(c) ? 1 : 0.35) * (reliefOn() ? (plain ? 0.08 : 0.6) : 1);
    ctx.fillStyle = c.key === S.selected ? COLORS.selected : S.shade && S.shade.mode !== 'relaciones' ? shadeColor(c) : info?.dossier ? COLORS.dossier : info ? COLORS.signal : COLORS.land;
    ctx.fill(path, 'evenodd');
    ctx.globalAlpha = inRegion(c) ? 1 : 0.35;
    ctx.lineWidth = 0.6; ctx.strokeStyle = COLORS.border; ctx.stroke(path);
    if (S.dayNight && S.sun && isNightAt(c.label, S.sun)) { ctx.fillStyle = 'rgba(2,6,20,0.5)'; ctx.fill(path, 'evenodd'); }
    if (c.key === S.hover && c.key !== S.selected) { ctx.lineWidth = 1.5; ctx.strokeStyle = '#ffffff'; ctx.stroke(path); }
    if (c.key === S.selected) { ctx.lineWidth = 2; ctx.strokeStyle = '#ffd166'; ctx.stroke(path); }
  }
  ctx.globalAlpha = 1;

  if (S.layers.has('conexiones')) {
    ctx.lineWidth = 1.6;
    for (const a of S.arcs) {
      ctx.strokeStyle = a.kind === 'expediente' ? COLORS.arcDossier : COLORS.arcChannel;
      ctx.setLineDash(a.kind === 'expediente' ? [] : [5, 4]);
      polyline(ctx, greatCircle(countryOf(a.from).label, countryOf(a.to).label, 48), proj);
    }
    ctx.setLineDash([]);
  }
  if (S.layers.has('puntos')) {
    for (const r of S.filtered.filter(x => x.relation === 'ubicacion-declarada' && x.value)) {
      const [x, y, c] = proj.project(r.value.longitude, r.value.latitude);
      if (proj.kind === 'globe' && c < 0) continue;
      ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fillStyle = COLORS.point; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#000'; ctx.stroke();
    }
  }
  ctx.font = '12px system-ui, sans-serif'; ctx.textBaseline = 'middle';
  for (const [key, info] of S.places) {
    const c = countryOf(key);
    if (!c) continue;
    const [x, y, cos] = proj.project(c.label[0], c.label[1]);
    if (proj.kind === 'globe' && cos < 0.05) continue;
    const n = info.relations.length, radius = 4 + Math.min(10, Math.sqrt(n) * 2);
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = info.dossier ? 'rgba(42,157,143,0.9)' : 'rgba(110,125,200,0.9)'; ctx.fill();
    ctx.lineWidth = 1.2; ctx.strokeStyle = '#e8f1ff'; ctx.stroke();
    if (S.zoom >= 1.4 || key === S.selected) { ctx.fillStyle = COLORS.text; ctx.fillText(`${key === S.selected ? `${c.name} · ` : ''}${n}`, x + radius + 3, y); }
  }
  if (S.selected && !S.places.has(S.selected) && countryOf(S.selected)) {
    const c = countryOf(S.selected), [x, y, cos] = proj.project(c.label[0], c.label[1]);
    if (proj.kind !== 'globe' || cos > 0) { ctx.fillStyle = COLORS.text; ctx.fillText(c.name, x + 6, y); }
  }
}

function tick(t) {
  S.frame = 0;
  const dt = S.last ? Math.min(64, t - S.last) : 16;
  S.last = t;
  let again = false;
  if (S.anim) {
    // A hidden canvas finishes the movement at once: a half-applied animation must not override later input.
    const k = visible() ? Math.min(1, (t - S.anim.start) / S.anim.duration) : 1, e = k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2;
    for (const [prop, [a, b]] of Object.entries(S.anim.props)) S[prop] = a + (b - a) * e;
    if (k >= 1) S.anim = null; else again = true;
  } else if (S.autoRotate && S.mode === 'globe' && !document.hidden && t > S.pausedUntil && !S.drag) {
    S.lon0 = ((S.lon0 + (dt * 6) / 1000 + 540) % 360) - 180;
    again = true;
  }
  // Adaptive resolution: 1× while the globe moves (fill rate dominates on modest phones), full sharpness at rest.
  if (visible()) { setBacking(again || S.drag ? Math.min(1, S.dpr) : S.dpr); draw(); }
  if (again && visible()) requestDraw(); else S.last = 0;
}
function setBacking(dpr) {
  if (S.backing === dpr || !S.canvas) return;
  S.backing = dpr;
  S.canvas.width = Math.round(S.w * dpr); S.canvas.height = Math.round(S.h * dpr);
}
function requestDraw() { if (!S.frame && S.canvas) S.frame = requestAnimationFrame(tick); }

function resize() {
  const stage = $('geo-stage');
  if (!stage || !S.canvas) return;
  const w = stage.clientWidth;
  if (!w) return;
  // Home view: the Earth fills most of the screen height (Google Earth-like), never less than 300 px.
  const top = stage.getBoundingClientRect().top + window.scrollY;
  const room = window.innerHeight - Math.min(top, 220) - 40;
  const h = Math.round(Math.max(300, Math.min(S.mode === 'globe' ? w : w * 0.6, room)));
  S.dpr = Math.min(2, window.devicePixelRatio || 1);
  S.w = w; S.h = h;
  S.backing = 0; setBacking(S.dpr);
  S.canvas.style.height = `${h}px`;
  if (S.mode === 'map') clampPan();
  requestDraw();
}

function focusPlace(key) {
  const c = countryOf(key);
  if (!c) return;
  const [a, b, cMax, d] = c.bbox, extent = Math.max(cMax - a, (d - b) * 1.3, 1);
  const zoom = Math.max(1, Math.min(S.mode === 'globe' ? 2.2 : 6, (S.mode === 'globe' ? 45 : 120) / extent));
  const props = {};
  if (S.mode === 'globe') {
    const dLon = ((c.label[0] - S.lon0 + 540) % 360) - 180;
    Object.assign(props, { lon0: [S.lon0, S.lon0 + dLon], lat0: [S.lat0, Math.max(-60, Math.min(60, c.label[1]))], zoom: [S.zoom, zoom] });
  } else {
    const k = (S.w / 360) * zoom;
    Object.assign(props, { zoom: [S.zoom, zoom], panX: [S.panX, -c.label[0] * k], panY: [S.panY, c.label[1] * k] });
  }
  S.pausedUntil = performance.now() + 8000;
  if (reduceMotion()) { for (const [p, [, v]] of Object.entries(props)) S[p] = v; if (S.mode === 'map') clampPan(); requestDraw(); return; }
  S.anim = { start: performance.now(), duration: 650, props };
  requestDraw();
  if (S.mode === 'map') setTimeout(() => { clampPan(); requestDraw(); }, 700);
}

// ---------- selection ----------
function selectPlace(key, { origin = 'geo', focus = true } = {}) {
  S.selected = key || '';
  if (origin === 'geo') { S.recordContext = ''; select(S.selected, 'geo'); }
  if (focus && key) focusPlace(key);
  renderList(); renderPanel(); requestDraw();
  if (key) {
    const info = S.places.get(key);
    status(`Seleccionado: ${nameOf(key)} · ${info?.dossier || 0} en el expediente · ${info?.signals || 0} señales con los filtros actuales.`);
  }
}

function placeAtEvent(clientX, clientY) {
  const rect = S.canvas.getBoundingClientRect();
  const p = projection().invert(clientX - rect.left, clientY - rect.top);
  return p ? countryAt(p, S.countries) : null;
}

// ---------- interaction ----------
function bindCanvas() {
  const cv = S.canvas;
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId);
    S.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    S.drag = { x: e.clientX, y: e.clientY, moved: 0, zoom: S.zoom, dist: null };
    S.anim = null; S.pausedUntil = performance.now() + 8000;
  });
  cv.addEventListener('pointermove', e => {
    if (S.pointers.has(e.pointerId)) S.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (S.drag && S.pointers.size === 2) {
      const [a, b] = [...S.pointers.values()], dist = Math.hypot(a.x - b.x, a.y - b.y);
      S.drag.dist ??= dist;
      setZoom(S.drag.zoom * (dist / S.drag.dist)); S.drag.moved = 99;
      return;
    }
    if (S.drag) {
      const dx = e.clientX - S.drag.x, dy = e.clientY - S.drag.y;
      S.drag.moved += Math.abs(dx) + Math.abs(dy); S.drag.x = e.clientX; S.drag.y = e.clientY;
      if (S.mode === 'globe') {
        const r = Math.min(S.w, S.h) * 0.44 * S.zoom, deg = 180 / Math.PI / r;
        S.lon0 = ((S.lon0 - dx * deg + 540) % 360) - 180; S.lat0 = Math.max(-85, Math.min(85, S.lat0 + dy * deg));
      } else { S.panX += dx; S.panY += dy; clampPan(); }
      requestDraw();
      return;
    }
    const c = placeAtEvent(e.clientX, e.clientY), key = c?.key || '';
    if (key !== S.hover) { S.hover = key; requestDraw(); }
    const tip = $('geo-hover');
    if (c) {
      const info = S.places.get(c.key), rect = S.canvas.getBoundingClientRect();
      tip.textContent = `${c.name}${info ? ` · ${info.dossier} en expediente · ${info.signals} señales` : ' · sin relaciones con los filtros actuales'}`;
      tip.style.left = `${Math.min(rect.width - 220, e.clientX - rect.left + 12)}px`; tip.style.top = `${e.clientY - rect.top + 12}px`; tip.hidden = false;
    } else tip.hidden = true;
  });
  const end = e => {
    S.pointers.delete(e.pointerId);
    if (S.drag && S.drag.moved < 6 && S.pointers.size === 0) { const c = placeAtEvent(e.clientX, e.clientY); selectPlace(c?.key || '', { focus: !!c }); }
    if (S.pointers.size === 0) { S.drag = null; requestDraw(); } // final frame at full resolution
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', e => { S.pointers.delete(e.pointerId); S.drag = null; requestDraw(); });
  cv.addEventListener('pointerleave', () => { $('geo-hover').hidden = true; if (S.hover) { S.hover = ''; requestDraw(); } });
  cv.addEventListener('wheel', e => { e.preventDefault(); S.pausedUntil = performance.now() + 8000; setZoom(S.zoom * Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  cv.addEventListener('keydown', e => {
    const step = 10 / S.zoom;
    const keys = {
      ArrowLeft: () => (S.mode === 'globe' ? (S.lon0 -= step) : (S.panX += 40)), ArrowRight: () => (S.mode === 'globe' ? (S.lon0 += step) : (S.panX -= 40)),
      ArrowUp: () => (S.mode === 'globe' ? (S.lat0 = Math.min(85, S.lat0 + step)) : (S.panY += 40)), ArrowDown: () => (S.mode === 'globe' ? (S.lat0 = Math.max(-85, S.lat0 - step)) : (S.panY -= 40)),
      '+': () => setZoom(S.zoom * 1.25), '=': () => setZoom(S.zoom * 1.25), '-': () => setZoom(S.zoom / 1.25), Home: () => resetView(),
      Enter: () => { const p = projection().invert(S.w / 2, S.h / 2); const c = p ? countryAt(p, S.countries) : null; if (c) selectPlace(c.key, { focus: false }); else status('No hay ningún país en el centro de la vista.'); },
      Escape: () => selectPlace('', { focus: false })
    };
    if (!keys[e.key]) return;
    e.preventDefault(); S.pausedUntil = performance.now() + 8000; S.anim = null;
    keys[e.key]();
    if (S.mode === 'map') clampPan();
    requestDraw();
  });
}

function setZoom(z) { S.anim = null; S.zoom = Math.max(1, Math.min(S.mode === 'globe' ? 8 : 10, z)); if (S.mode === 'map') clampPan(); requestDraw(); }
const INITIAL = { lon0: -66, lat0: 8 };
function resetView() { S.anim = null; S.zoom = 1; S.panX = 0; S.panY = 0; S.lon0 = INITIAL.lon0; S.lat0 = INITIAL.lat0; requestDraw(); }

// ---------- list (navigation without the map) ----------
function renderList() {
  const root = $('geo-list');
  if (!root) return;
  root.replaceChildren();
  const rows = [...S.places.values()].sort((a, b) => b.dossier - a.dossier || b.signals - a.signals || nameOf(a.place).localeCompare(nameOf(b.place), 'es'));
  if (!rows.length) {
    root.append(el('p', S.all.relations.length ? 'Ningún lugar coincide con las capas y filtros actuales.' : 'Todavía no hay lugares con relaciones. Asocia una investigación a un país (con su justificación) o consulta YouTube: sólo se muestran ubicaciones con evidencia.', 'notes-empty'));
    return;
  }
  const table = el('table', undefined, 'geo-table');
  table.append(el('caption', `Lugares con relaciones (${rows.length}). Es la misma información que el mapa, sin necesidad de verlo.`));
  const head = el('tr');
  for (const t of ['Lugar', 'Expediente propio', 'Señales', 'Última fecha']) head.append(el('th', t));
  table.append(el('thead'), el('tbody')); table.tHead.append(head);
  for (const p of rows) {
    const tr = el('tr'), th = el('th');
    th.scope = 'row';
    const b = button(nameOf(p.place), () => selectPlace(p.place), 'link-button');
    b.setAttribute('aria-pressed', String(p.place === S.selected));
    th.append(b);
    if (!countryOf(p.place)) th.append(el('small', ' (sin geometría a 1:110m)'));
    tr.append(th, el('td', String(p.dossier)), el('td', String(p.signals)), el('td', fmt(p.lastAt)));
    table.tBodies[0].append(tr);
  }
  root.append(table);
}

// ---------- context panel ----------
function relationItem(r) {
  const li = el('li', undefined, 'geo-relation');
  const subject = r.subject;
  if (subject.kind === 'video' || subject.kind === 'channel') {
    const a = el('a', `${subject.kind === 'video' ? 'Video' : 'Canal'}: ${subject.title}`);
    const id = subject.ref.split(':')[2];
    a.href = subject.kind === 'video' ? `https://www.youtube.com/watch?v=${id}` : `https://www.youtube.com/channel/${id}`;
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    li.append(a);
  } else li.append(el('strong', `${subjectLabel(subject.type)}: ${subject.title}`));
  li.append(el('p', r.evidence, 'geo-evidence'));
  li.append(el('p', `Fuente: ${r.source} · ${fmt(r.at)} · Certeza: ${CERTAINTY[r.certainty]}${r.persisted ? '' : ' · En memoria, no se guarda'}`, 'source-note'));
  if (r.relation === 'mencion' && subject.kind === 'record' && PLACEABLE.includes(subject.type)) {
    li.append(button('Confirmar como asociación propia', () => associate(subject.ref, r.place, `Mención confirmada: ${r.evidence}`), 'link-button'));
  }
  return li;
}

async function associate(recordId, key, note) {
  try {
    await perform('place.link', { recordId, key, note });
    status(`Asociación registrada: ${nameOf(key)}.`);
  } catch (e) { status(e.message, true); }
}

function examineResearch(r) {
  const box = el('div', undefined, 'geo-examine');
  box.append(el('p', `Estado: ${r.status || 'abierta'} · ${(r.examples || []).length} video(s) de ejemplo · ${(r.channels || []).length} canal(es) · ${(r.terms || []).length} término(s)`, 'module-help'));
  if (r.opportunity) box.append(el('p', `Oportunidad registrada: ${r.opportunity}`));
  box.append(el('h5', `Evidencias (${(r.evidence || []).length})`));
  if (!(r.evidence || []).length) box.append(el('p', 'Sin evidencias registradas todavía.', 'notes-empty'));
  const ul = el('ul', undefined, 'graph-links');
  for (const e of r.evidence || []) ul.append(el('li', `${STANCES[e.stance] || e.stance}: ${e.text}${e.ref ? ` (fuente: ${e.ref})` : ''}`));
  box.append(ul);
  const out = S.graph.outgoing(r.id), inc = S.graph.incoming(r.id);
  box.append(el('h5', `Relaciones (${out.length} salientes, ${inc.length} entrantes)`));
  const rel = el('ul', undefined, 'graph-links');
  const label = id => { const rec = S.graph.nodes.get(id); return isPlaceKey(id) ? `Lugar: ${nameOf(id)}` : rec ? `${describeObject(rec).label}: ${describeObject(rec).title}` : id; };
  for (const l of out.slice(0, 20)) rel.append(el('li', `${LINK_LABELS[l.type] || l.type} → ${label(l.target)}`));
  for (const l of inc.slice(0, 20)) rel.append(el('li', `${label(l.source)} ${LINK_LABELS[l.type] || l.type} esta investigación`));
  box.append(rel);
  const actions = el('div', undefined, 'card-actions');
  actions.append(button('Abrir la investigación completa', () => openResearch(r.id)), button('Ver en el grafo', () => { select(r.id, 'geo'); location.hash = 'graph'; }),
    button('Crear hipótesis desde esta investigación', () => { S.hypothesisResearch = r.id; renderPanel(); $('geo-h-statement')?.focus(); }));
  box.append(actions);
  return box;
}

function dossierItem(r, record) {
  const li = el('li', undefined, 'geo-dossier-item');
  li.append(el('strong', `${subjectLabel(record.type)}: ${record.title || record.statement}`), el('p', `Justificación: ${r.evidence} · ${fmt(r.at)}`, 'source-note'));
  const actions = el('div', undefined, 'card-actions');
  if (record.type === 'research') {
    const open = S.expanded.has(record.id);
    const b = button(open ? 'Ocultar evidencia y relaciones' : 'Examinar evidencia y relaciones', () => { if (open) S.expanded.delete(record.id); else S.expanded.add(record.id); renderPanel(); });
    b.setAttribute('aria-expanded', String(open));
    actions.append(b, button('Abrir', () => openResearch(record.id), 'button tertiary'));
  } else actions.append(button('Ver en el grafo', () => { select(record.id, 'geo'); location.hash = 'graph'; }, 'button tertiary'));
  actions.append(button('Quitar asociación', async () => { try { await perform('place.unlink', { recordId: record.id, key: r.place }); status('Asociación retirada.'); } catch (e) { status(e.message, true); } }, 'button tertiary'));
  li.append(actions);
  if (record.type === 'research' && S.expanded.has(record.id)) li.append(examineResearch(record));
  if (record.type === 'hypothesis') li.append(hypothesisBlock(record));
  if (record.type === 'decision') li.append(decisionBlock(record));
  return li;
}

function field(label, input) { const l = el('label', label, 'form-label'); l.append(input); return l; }
function input(id, attrs = {}) { const i = Object.assign(document.createElement(attrs.tag || 'input'), { id }); for (const [k, v] of Object.entries(attrs)) if (k !== 'tag') i.setAttribute(k, v); return i; }

function hypothesisBlock(h) {
  const box = el('div', undefined, 'geo-examine');
  box.append(el('p', `Hipótesis (${h.status}). Se refutaría si: ${h.falsifier}`, 'module-help'));
  if (h.rationale) box.append(el('p', `Fundamento: ${h.rationale}`, 'module-help'));
  if (h.decisionId) { const d = S.graph.nodes.get(h.decisionId); box.append(el('p', d ? `Decisión registrada: ${d.title} (${d.status})` : 'Decisión registrada.', 'module-status')); return box; }
  const form = el('form', undefined, 'geo-form');
  form.setAttribute('aria-label', `Registrar decisión sobre la hipótesis ${h.title}`);
  const q = input(`geo-d-question-${h.id}`, { maxlength: 300, required: '' }); q.value = `¿Producimos contenido para comprobar: ${String(h.statement).slice(0, 200)}?`;
  const a = input(`geo-d-a-${h.id}`, { maxlength: 300, required: '' }); a.value = 'Producir el contenido';
  const b = input(`geo-d-b-${h.id}`, { maxlength: 300, required: '' }); b.value = 'No producir por ahora: investigar más';
  const chosen = input(`geo-d-chosen-${h.id}`, { tag: 'select' }); chosen.append(new Option('— Sin elegir (queda como propuesta) —', ''), new Option('Opción A', 'a'), new Option('Opción B', 'b'));
  const reason = input(`geo-d-reason-${h.id}`, { tag: 'textarea', rows: 2, maxlength: 2000 });
  const owner = input(`geo-d-owner-${h.id}`, { maxlength: 120 });
  form.append(el('h5', 'Registrar decisión'), field('Pregunta de la decisión', q), field('Opción A', a), field('Opción B', b), field('Opción elegida', chosen), field('Razón de la elección', reason), field('Responsable', owner));
  const submit = el('button', 'Registrar decisión', 'button primary'); submit.type = 'submit';
  form.append(submit);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await perform('hypothesis.to-decision', { hypothesisId: h.id, question: q.value, options: [{ id: 'a', text: a.value }, { id: 'b', text: b.value }], chosen: chosen.value, reason: reason.value, owner: owner.value });
      status(chosen.value ? 'Decisión registrada y confirmada.' : 'Decisión registrada como propuesta: elige una opción y su razón en «Decisiones» para confirmarla.');
    } catch (err) { status(err.message, true); }
  });
  box.append(form);
  return box;
}

function decisionBlock(d) {
  const box = el('div', undefined, 'geo-examine');
  const chosen = (d.options || []).find(o => o.id === d.chosen);
  box.append(el('p', `Estado: ${d.status}${chosen ? ` · Elegida: ${chosen.text}` : ''}${d.reason ? ` · Razón: ${d.reason}` : ''}`, 'module-help'));
  if (d.projectRef) {
    const project = S.graph.nodes.get(d.projectRef);
    const tasks = S.records.filter(r => r.type === 'work-item' && r.projectId === d.projectRef);
    box.append(el('p', `Proyecto de contenido: ${project?.title || d.projectRef} · ${tasks.length} tareas`, 'module-status'));
    const ul = el('ul', undefined, 'graph-links');
    for (const t of tasks) ul.append(el('li', `${t.title} (${t.status})`));
    const go = el('a', 'Ver tareas en el espacio de trabajo'); go.href = '#workspace';
    box.append(ul, go);
  } else if (d.status === 'propuesta') {
    const go = el('a', 'Confirmar la decisión en «Decisiones» (elige opción y razón)'); go.href = '#decisions';
    box.append(go);
  } else {
    box.append(button('Convertir en proyecto con tareas', async () => {
      try { await perform('decision.to-project', { decisionId: d.id }); status('Proyecto de contenido creado con 4 tareas.'); } catch (e) { status(e.message, true); }
    }, 'button primary'));
  }
  return box;
}

function associateForm(key) {
  const form = el('form', undefined, 'geo-form');
  form.setAttribute('aria-label', 'Asociar un objeto a este lugar');
  const sel = input('geo-assoc-record', { tag: 'select', required: '' });
  const candidates = S.records.filter(r => PLACEABLE.includes(r.type) && !(r.places || []).some(p => p.key === key));
  sel.append(new Option('— Elige una investigación, decisión, hipótesis, observación o proyecto —', ''), ...candidates.map(r => new Option(`${subjectLabel(r.type)}: ${r.title || r.statement}`, r.id)));
  if (S.recordContext && candidates.some(r => r.id === S.recordContext)) sel.value = S.recordContext;
  const note = input('geo-assoc-note', { tag: 'textarea', rows: 2, maxlength: 500, required: '', placeholder: 'Ej.: la investigación analiza la escasez de agua en La Guajira' });
  const submit = el('button', 'Asociar con justificación', 'button primary'); submit.type = 'submit';
  form.append(el('h4', `Asociar un objeto a ${nameOf(key)}`), field('Objeto', sel), field(`Por qué se refiere a ${nameOf(key)} (obligatorio)`, note), submit,
    el('p', 'Sin justificación no se registra ninguna ubicación. La asociación dice «trata sobre»; no afirma dónde se grabó nada.', 'module-help'));
  form.addEventListener('submit', e => { e.preventDefault(); associate(sel.value, key, note.value); });
  return form;
}

/** What the region report actually holds, as citable lines (source and date). Nothing is added that was not observed. */
function regionEvidence(key) {
  const c = countryOf(key), lines = [];
  const reports = [...S.records.filter(r => r.type === 'analytics-import'), ...(geoObservations().audience || [])];
  const a = c?.code ? audienceInCountry(reports, c.code) : null;
  if (a && a.views !== null) lines.push(`Tu audiencia en ${nameOf(key)}: ${fmtN(a.views)} visualizaciones del ${a.current.periodStart} al ${a.current.periodEnd}${a.share !== null ? ` (${fmtPct(a.share)} de las identificadas)` : ''}${a.comparison?.change !== null && a.comparison ? `; cambio frente al periodo anterior comparable: ${a.comparison.change > 0 ? '+' : ''}${fmtN(a.comparison.change)}` : ''}. Fuente: informe de país de tu canal.`);
  const pop = c?.code ? popular.get(c.code) : null;
  if (pop?.items.length) {
    const d = describePopular(pop.items);
    lines.push(`Lo más popular en ${nameOf(key)} (YouTube, ${pop.fetchedAt.slice(0, 10)}): ${d.count} videos; idioma de audio declarado ${d.languages.map(l => `${l.code} ${l.n}`).join(', ') || 'sin datos'}; ${d.short} de hasta 3 min y ${d.long} más largos.`);
  }
  const rels = S.all.relations.filter(r => r.place === key);
  const competitors = rels.filter(r => r.relation === 'pais-canal').length;
  if (competitors) lines.push(`${competitors} canal(es) observado(s) declaran ${nameOf(key)} como su país (YouTube Data API).`);
  const searches = new Set(rels.filter(r => r.relation === 'resultados-region').map(r => r.evidence)).size;
  if (searches) lines.push(`${rels.filter(r => r.relation === 'resultados-region').length} resultado(s) de búsquedas con regionCode=${c?.code} consultados en esta sesión.`);
  return lines;
}

function hypothesisForm(key, researchIds) {
  const form = el('form', undefined, 'geo-form');
  form.id = 'geo-hypothesis-form';
  form.setAttribute('aria-label', 'Crear hipótesis editorial');
  const statement = input('geo-h-statement', { tag: 'textarea', rows: 2, maxlength: 1000, required: '' });
  const rationale = input('geo-h-rationale', { tag: 'textarea', rows: 2, maxlength: 3000 });
  const falsifier = input('geo-h-falsifier', { maxlength: 1000, required: '' });
  const research = input('geo-h-research', { tag: 'select' });
  research.append(new Option('— Sin investigación —', ''), ...S.records.filter(r => r.type === 'research').map(r => new Option(r.title, r.id)));
  research.value = S.hypothesisResearch && [...research.options].some(o => o.value === S.hypothesisResearch) ? S.hypothesisResearch : researchIds[0] || '';
  const note = input('geo-h-note', { maxlength: 500, required: '' }); note.value = '';
  const submit = el('button', 'Crear hipótesis', 'button primary'); submit.type = 'submit';
  const evidence = regionEvidence(key);
  const useEvidence = button('Usar lo observado en la región como fundamento', () => {
    rationale.value = evidence.join('\n').slice(0, 3000);
    status(`Fundamento rellenado con ${evidence.length} dato(s) observados, con su fuente. Revísalo antes de crear la hipótesis.`);
  });
  useEvidence.id = 'geo-h-use-evidence';
  useEvidence.disabled = !evidence.length;
  form.append(el('h4', `Crear hipótesis editorial sobre ${nameOf(key)}`), field('Hipótesis (qué crees que ocurrirá y por qué)', statement), useEvidence,
    el('p', evidence.length ? `${evidence.length} dato(s) observados disponibles para el fundamento.` : 'Aún no hay datos observados de la región para usar como fundamento: consulta lo más popular, tu audiencia o los canales de referencia.', 'module-help'),
    field('Fundamento (evidencia en la que se apoya)', rationale),
    field('Qué resultado la refutaría', falsifier), field('Investigación en la que se basa', research), field(`Por qué se refiere a ${nameOf(key)} (obligatorio)`, note), submit);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await perform('hypothesis.create', { statement: statement.value, rationale: rationale.value, falsifier: falsifier.value, researchId: research.value, places: [{ key, note: note.value }] });
      S.hypothesisResearch = '';
      status('Hipótesis creada. Regístrala como decisión cuando quieras.');
    } catch (err) { status(err.message, true); }
  });
  return form;
}

// Most popular lists per country, in memory only (never stored), keyed by region code.
const popular = new Map();

function popularBlock(key) {
  const c = countryOf(key);
  const box = el('div', undefined, 'geo-form');
  box.id = 'geo-popular';
  if (!c?.code || c.code === 'XK') return box;
  const got = popular.get(c.code);
  const go = button(got ? `Volver a consultar lo más popular en ${c.name}` : `Ver lo más popular en ${c.name}`, async () => {
    const apiKey = $('key')?.value.trim();
    if (!apiKey || !$('consent')?.checked) return status('Introduce tu clave y acepta la política en «Acceso a YouTube» (vista Descubrir) para consultar YouTube.', true);
    status('Consultando lo más popular…');
    try {
      const result = await fetchMostPopular(c.code, apiKey);
      popular.set(c.code, { items: result.items, fetchedAt: result.meta.fetchedAt, quota: result.meta.quota.general });
      status(`${result.items.length} videos populares para espectadores de ${c.name} · ${result.meta.quota.general} unidad(es) del cupo general.`);
      renderPanel();
    } catch (err) { status(err.message, true); }
  });
  box.append(el('h4', `Lo más popular en ${c.name}`), go);
  if (!got) { box.append(el('p', 'Lista de YouTube (videos.list, chart=mostPopular, 1 unidad). Se guarda sólo en memoria.', 'module-help')); return box; }
  const d = describePopular(got.items);
  box.append(el('p', `${d.count} videos · consultado ${new Date(got.fetchedAt).toLocaleString('es-CO')} · ${got.quota} unidad(es) del cupo general. El orden lo decide YouTube; no indica de qué trata cada video ni dónde se grabó.`, 'source-note'));
  if (d.count) {
    const langs = d.languages.map(l => `${l.code} (${l.n})`).join(', ');
    box.append(el('p', `Idioma de audio declarado: ${langs || 'ninguno'}${d.noLang ? `; ${d.noLang} sin idioma declarado` : ''}. Duración: ${d.short} de hasta 3 min y ${d.long} más largos${d.noDuration ? `; ${d.noDuration} sin duración` : ''}.`));
    const ol = el('ol', undefined, 'geo-popular-list');
    for (const v of got.items) {
      const li = el('li');
      const a = el('a', v.title || v.id); a.href = `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}`; a.target = '_blank'; a.rel = 'noopener noreferrer';
      li.append(a, document.createTextNode(` · ${v.channelTitle}${v.views !== null ? ` · ${v.views.toLocaleString('es-CO')} vistas (cifra pública de YouTube)` : ''}`));
      ol.append(li);
    }
    box.append(ol);
  }
  return box;
}

function youtubeBlock(key) {
  const c = countryOf(key);
  const box = el('div', undefined, 'geo-form');
  if (!c?.code || c.code === 'XK') { box.append(el('p', 'Este territorio no tiene un código de región que acepte YouTube Data API.', 'module-help')); return box; }
  const q = input('geo-yt-query', { maxlength: 200 }); q.value = S.filters.topic || '';
  const go = button(`Buscar lo que ven los espectadores de ${c.name}`, async () => {
    const apiKey = $('key')?.value.trim();
    if (!apiKey || !$('consent')?.checked) return status('Introduce tu clave y acepta la política en «Acceso a YouTube» (vista Descubrir) para consultar YouTube.', true);
    if (!q.value.trim()) return status('Escribe un tema para la consulta.', true);
    status('Consultando YouTube…');
    try {
      const result = await searchYouTube({ mode: 'video', query: q.value.trim(), key: apiKey, filters: { regionCode: c.code } });
      observeRegionResults({ regionCode: c.code, query: q.value.trim(), items: result.items, fetchedAt: result.meta.fetchedAt });
      status(`${result.items.length} resultados para espectadores de ${c.name} · ${result.meta.quota.search} llamada(s) a search.list y ${result.meta.quota.general} unidad(es) del cupo general. No indican de qué país tratan ni dónde se grabaron.`);
    } catch (err) { status(err.message, true); }
  });
  box.append(el('h4', 'Consultar YouTube para este país'), field('Tema', q), go,
    el('p', 'Usa search.list con regionCode: muestra lo que YouTube enseña a espectadores de ese país. Los resultados viven en memoria (no se guardan) y aparecen como señales de tipo «Resultado para espectadores de la región».', 'module-help'));
  return box;
}

const fmtN = n => (n === null || n === undefined ? 'sin dato' : n.toLocaleString('es-CO'));
const fmtPct = x => `${(x * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;

/** Your authorized audience in this country, only when a country report exists (saved or in memory). */
function audienceBlock(key) {
  const c = countryOf(key);
  const reports = [...S.records.filter(r => r.type === 'analytics-import'), ...(geoObservations().audience || [])];
  const a = c?.code ? audienceInCountry(reports, c.code) : null;
  if (!a) return null;
  const box = el('div', undefined, 'geo-audience');
  box.id = 'geo-audience';
  const src = a.current.source === 'youtube-analytics-api' ? 'YouTube Analytics API, autorizado' : 'informe importado';
  box.append(el('h4', 'Tu audiencia en este país'));
  box.append(el('p', a.views === null
    ? `Sin visualizaciones registradas en ${nameOf(key)} del ${a.current.periodStart} al ${a.current.periodEnd}.`
    : `${fmtN(a.views)} visualizaciones del ${a.current.periodStart} al ${a.current.periodEnd} (${a.days} días)${a.share !== null ? `: ${fmtPct(a.share)} de las visualizaciones con país identificado` : ''}.`));
  if (a.comparison) {
    const { previous, before, change, relative } = a.comparison;
    box.append(el('p', change === null
      ? `Periodo anterior comparable (${previous.periodStart} a ${previous.periodEnd}): ${fmtN(before)}; no hay dato en ambos periodos para calcular el cambio.`
      : `Periodo anterior comparable (${previous.periodStart} a ${previous.periodEnd}, mismos días): ${fmtN(before)}. Cambio: ${change > 0 ? '+' : ''}${fmtN(change)}${relative !== null ? ` (${relative > 0 ? '+' : ''}${fmtPct(relative)})` : ''}.`));
  } else box.append(el('p', `Sin comparación: ${a.reason}`, 'module-help'));
  box.append(el('p', `Fuente: ${src}. Es la audiencia de tu canal, no la de YouTube en el país. Un cambio entre dos periodos no explica su causa.`, 'source-note'));
  return box;
}

function renderPanel() {
  const root = $('geo-panel');
  if (!root) return;
  root.replaceChildren();
  if (S.recordContext && !S.selected) {
    const rec = S.graph?.nodes.get(S.recordContext);
    if (rec) root.append(el('p', `«${rec.title || rec.statement}» no tiene lugares asociados. Un objeto puede existir sin ubicación; para asociarlo, busca y selecciona un lugar.`, 'module-status'));
  }
  if (!S.selected) {
    root.append(el('h3', 'Elige un lugar'), el('p', 'Haz clic en un país del globo o del mapa, búscalo por nombre o usa la lista de lugares (debajo). Verás sus expedientes, señales y acciones.', 'module-help'));
    const s = el('p', `${S.places.size} lugar(es) con relaciones · ${S.filtered.length} relación(es) visibles · ${S.all.rejected.length} descartada(s) por falta de evidencia · ${S.all.unresolved.length} dato(s) sin ubicación asignable.`, 'source-note');
    root.append(s);
    return;
  }
  const key = S.selected, c = countryOf(key);
  root.append(el('p', c ? `${c.subregionEs} · ${c.regionEs}` : 'Lugar', 'eyebrow'), el('h3', nameOf(key)));
  root.append(el('p', `${c?.code ? `Código ${c.code}` : `Unidad ${c?.a3 || ''} sin código ISO`} · Fronteras de facto (Natural Earth, 1:110m).`, 'source-note'));
  const nav = el('div', undefined, 'card-actions');
  nav.append(button('Ver en el grafo', () => { select(key, 'geo'); location.hash = 'graph'; }), button('Ver en el centro de mando', () => { select(key, 'geo'); location.hash = 'overview'; }),
    button(S.mode === 'globe' ? 'Ver en el mapa 2D' : 'Ver en el globo 3D', () => { location.hash = S.mode === 'globe' ? 'map' : 'globe'; }));
  root.append(nav);

  // Region report (owner's vision): five collapsible sections, open by default, each with its sources.
  const rels = S.filtered.filter(r => r.place === key);
  const section = (id, title, summaryNote) => {
    const det = el('details', undefined, 'geo-section');
    det.id = `geo-sec-${id}`; det.open = true;
    det.append(el('summary', title));
    if (summaryNote) det.append(el('p', summaryNote, 'module-help'));
    root.append(det);
    return det;
  };
  const signalGroups = (target, types, empty) => {
    let shown = 0;
    for (const type of types) {
      const def = GEO_RELATIONS[type];
      const items = rels.filter(r => r.relation === type);
      if (!items.length) continue;
      shown += items.length;
      const det = el('details', undefined, 'geo-signal-group');
      det.open = items.length <= 5;
      det.append(el('summary', `${def.label} (${items.length})`), el('p', def.note, 'module-help'));
      const ul = el('ul', undefined, 'graph-links');
      for (const r of items.slice(0, 50)) ul.append(relationItem(r));
      det.append(ul);
      target.append(det);
    }
    if (!shown && empty) target.append(el('p', empty, 'notes-empty'));
    return shown;
  };

  const audienceSec = section('audience', 'Tu audiencia allí');
  const audience = audienceBlock(key);
  if (audience) audienceSec.append(audience);
  else audienceSec.append(el('p', 'Sin informe de audiencia por país. Conecta tu canal en Analítica y guarda el informe de país para verlo aquí; sin él no se muestra ningún dato de audiencia.', 'notes-empty'));
  signalGroups(audienceSec, ['audiencia']);

  const seenSec = section('seen', 'Qué se ve allí', 'Lo que YouTube muestra a espectadores de este país y dónde se permiten o bloquean videos. No indica de qué trata un video ni dónde se grabó.');
  signalGroups(seenSec, ['resultados-region', 'disponibilidad'], 'Aún no hay consultas para este país.');
  seenSec.append(popularBlock(key), youtubeBlock(key));

  const compSec = section('competition', 'Quién compite allí', 'Canales cuyo propietario declara este país. Es el país del canal, no el de su audiencia.');
  signalGroups(compSec, ['pais-canal'], 'Ningún canal observado declara este país. En Canales, «Actualizar ahora» carga el país declarado de tus referencias.');

  const knowSec = section('knowledge', 'Lo que sabes');
  const dossier = rels.filter(r => r.relation === 'tema').map(r => [r, S.graph.nodes.get(r.subject.ref)]).filter(([, rec]) => rec);
  knowSec.append(el('h4', `Expediente: objetos asociados por ti (${dossier.length})`));
  if (!dossier.length) knowSec.append(el('p', 'Ningún objeto propio está asociado a este lugar con los filtros actuales.', 'notes-empty'));
  const list = el('ul', undefined, 'geo-dossier');
  for (const [r, rec] of dossier.sort((a, b) => ['research', 'hypothesis', 'decision'].indexOf(a[1].type) - ['research', 'hypothesis', 'decision'].indexOf(b[1].type))) list.append(dossierItem(r, rec));
  knowSec.append(list);
  const other = rels.filter(r => !['tema', 'resultados-region', 'disponibilidad', 'pais-canal', 'audiencia'].includes(r.relation));
  knowSec.append(el('h4', `Otras señales relacionadas (${other.length})`));
  signalGroups(knowSec, ['mencion', 'ubicacion-declarada', 'pais-fuente'], 'Sin otras señales con las capas y filtros actuales.');

  const researchIds = dossier.filter(([, rec]) => rec.type === 'research').map(([, rec]) => rec.id);
  const planSec = section('plan', 'Plan para llegar', 'Formula una hipótesis con su criterio de refutación, regístrala como decisión y conviértela en proyecto. Son recomendaciones tuyas con evidencia, no predicciones de alcance.');
  planSec.append(hypothesisForm(key, researchIds), associateForm(key));
}

// ---------- controls ----------
function buildControls() {
  const layers = $('geo-layers');
  layers.replaceChildren(el('legend', 'Capas'));
  for (const [id, label] of [...Object.entries(GEO_RELATIONS).map(([k, d]) => [k, d.label]), ...Object.entries(LAYERS_EXTRA)]) {
    const l = el('label', undefined, 'check'); const i = document.createElement('input');
    i.type = 'checkbox'; i.checked = S.layers.has(id); i.value = id;
    i.addEventListener('change', () => { if (i.checked) S.layers.add(id); else S.layers.delete(id); applyFilters(); });
    l.append(i, ` ${label}`); layers.append(l);
  }
  const dayNight = $('geo-daynight');
  if (dayNight) dayNight.addEventListener('change', () => { S.dayNight = dayNight.checked; S.sun = subsolarPoint(new Date()); renderLegend(); requestDraw(); });
  const relief = $('geo-relief');
  if (relief) relief.addEventListener('change', async () => {
    S.relief.on = relief.checked;
    if (S.relief.on && !S.relief.src) {
      status('Cargando el relieve (250 KB, desde este mismo sitio)…');
      try { await loadRelief(); status('Relieve cargado: Natural Earth 1:50m, dominio público.'); }
      catch { S.relief.on = relief.checked = false; status('No se pudo cargar el relieve.', true); }
    }
    renderLegend(); requestDraw();
  });
  const colorBy = $('geo-color');
  if (colorBy) colorBy.addEventListener('change', () => { S.colorBy = colorBy.value; applyFilters(); renderLegend(); });
  const groups = $('geo-groups');
  groups.replaceChildren(el('legend', 'Tipo de fuente'));
  for (const [id, g] of Object.entries(PROVENANCE_GROUPS)) {
    const l = el('label', undefined, 'check'); const i = document.createElement('input');
    i.type = 'checkbox'; i.checked = true; i.value = id;
    i.addEventListener('change', () => { S.filters.groups = [...groups.querySelectorAll('input:checked')].map(x => x.value); applyFilters(); });
    l.append(i, ` ${g.label}`); groups.append(l);
  }
  for (const [id, prop] of [['geo-topic', 'topic'], ['geo-from', 'from'], ['geo-to', 'to'], ['geo-coverage', 'coverage']]) $(id).addEventListener(id === 'geo-topic' ? 'input' : 'change', () => { S.filters[prop] = $(id).value; applyFilters(); });
  const region = $('geo-region');
  region.replaceChildren(new Option('Todas las regiones', ''));
  for (const [reg, label] of Object.entries(REGIONS_ES)) {
    const subs = [...new Set(S.countries.filter(c => c.region === reg).map(c => c.subregion))];
    if (!subs.length) continue;
    const group = document.createElement('optgroup'); group.label = label;
    group.append(new Option(`${label} (toda la región)`, `reg:${reg}`), ...subs.map(s => new Option(S.countries.find(c => c.subregion === s).subregionEs, `sub:${s}`)));
    region.append(group);
  }
  region.addEventListener('change', () => {
    S.region = region.value;
    const members = S.countries.filter(inRegion);
    if (S.region && members.length) {
      const lon = members.reduce((s, c) => s + c.label[0], 0) / members.length, lat = members.reduce((s, c) => s + c.label[1], 0) / members.length;
      if (S.mode === 'globe') S.anim = reduceMotion() ? null : { start: performance.now(), duration: 650, props: { lon0: [S.lon0, S.lon0 + (((lon - S.lon0 + 540) % 360) - 180)], lat0: [S.lat0, Math.max(-60, Math.min(60, lat))] } };
      if (reduceMotion() && S.mode === 'globe') { S.lon0 = lon; S.lat0 = lat; }
      status(`Región: ${region.selectedOptions[0].textContent} · ${members.length} países.`);
    }
    applyFilters();
  });
  const names = $('geo-places');
  names.replaceChildren(...S.countries.map(c => new Option(c.name)));
  const search = $('geo-search');
  // Enter and leaving the field both fire: a place already selected is not selected again (that rewrote the panel and its status).
  const go = () => { const hit = searchPlaces(search.value, S.countries)[0]; if (hit) { if (hit.key !== S.selected) selectPlace(hit.key); } else status(`No se encontró «${search.value}».`, true); };
  search.addEventListener('change', go);
  search.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  $('geo-zoom-in').addEventListener('click', () => setZoom(S.zoom * 1.4));
  $('geo-zoom-out').addEventListener('click', () => setZoom(S.zoom / 1.4));
  $('geo-reset').addEventListener('click', resetView);
  const rotate = $('geo-rotate');
  S.autoRotate = rotate.checked = !reduceMotion() && rotate.checked;
  rotate.addEventListener('change', () => { S.autoRotate = rotate.checked; requestDraw(); });
  $('geo-nomap').addEventListener('change', e => { S.noMap = e.target.checked; $('geo-stage').hidden = S.noMap; if (!S.noMap) { resize(); requestDraw(); } });
  renderLegend();
}

function renderLegend() {
  const root = $('geo-legend');
  root.replaceChildren(el('summary', 'Cómo leer el globo y el mapa'));
  const swatch = (color, text) => { const p = el('p', undefined, 'geo-swatch'); const s = el('span'); s.style.background = color; p.append(s, ` ${text}`); return p; };
  if (reliefOn()) root.append(el('p', 'Fondo: relieve sombreado e hipsometría de Natural Earth 1:50m (NE1_50M_SR_W, dominio público), alojado en este sitio y reducido a 2048×1024. Es una ilustración del terreno, no una imagen de satélite ni de una fecha concreta.', 'module-help'));
  if (S.dayNight) root.append(swatch('rgba(2,6,20,0.9)', `Noche ahora, aproximada (Sol bajo el horizonte en el punto central de cada país, según la hora de este dispositivo; punto subsolar ${S.sun ? `${S.sun.lat.toFixed(1)}°, ${S.sun.lon.toFixed(1)}°` : ''}). Orienta, no mide nada.`));
  if (S.shade?.mode === 'audiencia') root.append(swatch('rgba(244,162,97,1)', `Más intenso: mayor porcentaje de las visualizaciones de tu canal (último informe de país; ${S.shade.map.size} país(es) con datos). Sin informe no se colorea nada.`));
  if (S.shade?.mode === 'oportunidades') root.append(swatch('rgba(233,196,106,1)', `Más intenso: más hipótesis abiertas que asociaste al país (${S.shade.map.size} país(es)). Es tu juicio con evidencia, no una medición.`));
  root.append(swatch(COLORS.dossier, 'País con objetos que asociaste tú (expediente)'), swatch(COLORS.signal, 'País sólo con señales (menciones, fuentes, datos de YouTube)'),
    swatch(COLORS.selected, 'País seleccionado'), swatch(COLORS.arcDossier, 'Conexión: un mismo objeto asociado a ambos lugares'), swatch(COLORS.arcChannel, 'Conexión: país declarado del canal → ubicación declarada de su video'),
    swatch(COLORS.point, 'Punto: coordenadas declaradas de un video (campo obsoleto de YouTube, puede faltar)'));
  const dl = el('dl', undefined, 'geo-defs');
  for (const def of Object.values(GEO_RELATIONS)) dl.append(el('dt', `${def.label} · certeza ${CERTAINTY[def.certainty].toLowerCase()}`), el('dd', def.note));
  root.append(dl, el('p', 'VideoScope no solicita ni usa tu ubicación. Un video sobre un lugar no se presenta como grabado allí. Ningún dato sin fuente, fecha y evidencia se dibuja.', 'module-help'));
}

function renderUnresolved() {
  const root = $('geo-unresolved');
  if (!root) return;
  root.replaceChildren(el('summary', `Datos sin ubicación asignada (${S.all.unresolved.length + S.all.rejected.length})`));
  if (!S.all.unresolved.length && !S.all.rejected.length) root.append(el('p', 'Ninguno.', 'notes-empty'));
  for (const u of S.all.unresolved) root.append(el('p', `${subjectLabel(u.subject.type)} «${u.subject.title}»: «${u.text}». ${u.reason}`, 'source-note'));
  for (const r of S.all.rejected) root.append(el('p', `Relación descartada (${r.problems.join(', ')}): ${r.relation.subject?.title || ''}`, 'source-note'));
}

// ---------- lifecycle ----------
function onView(view) {
  if (!['globe', 'map'].includes(view)) return;
  if (S.mode !== view) { S.mode = view; S.zoom = 1; S.panX = 0; S.panY = 0; }
  $('geo-canvas').setAttribute('aria-roledescription', view === 'globe' ? 'globo interactivo' : 'mapa interactivo');
  for (const a of document.querySelectorAll('[data-geo-mode]')) a.setAttribute('aria-current', String(a.dataset.geoMode === view));
  resize();
  if (S.selected) focusPlace(S.selected);
  renderPanel();
  requestDraw();
}

function onExternalSelection({ key, origin }) {
  if (origin === 'geo') return;
  if (isPlaceKey(key)) { S.recordContext = ''; selectPlace(key, { origin, focus: visible() }); return; }
  const rec = S.graph?.nodes.get(key);
  S.recordContext = rec ? key : '';
  const places = (rec?.places || []).filter(p => isPlaceKey(p.key));
  S.selected = places[0]?.key || '';
  if (S.selected && visible()) focusPlace(S.selected);
  renderList(); renderPanel(); requestDraw();
}

export async function initGeo() {
  if (S.initialized || !$('geo-canvas')) return;
  S.initialized = true;
  status('Cargando fronteras (Natural Earth)…');
  try {
    const response = await fetch(GEO_DATA_URL);
    if (!response.ok) throw new Error(`No se pudieron cargar los datos geográficos (HTTP ${response.status}).`);
    S.countries = decodeCountries(await response.json());
  } catch (error) {
    S.initialized = false; // allow a later retry (opening the view again)
    throw error;
  }
  S.byKey = new Map(S.countries.map(c => [c.key, c]));
  S.gazetteer = buildGazetteer(S.countries);
  S.canvas = $('geo-canvas');
  S.ctx = S.canvas.getContext('2d');
  buildControls();
  bindCanvas();
  if ('ResizeObserver' in window) new ResizeObserver(() => resize()).observe($('geo-stage')); else window.addEventListener('resize', resize);
  for (const event of ['videoscope:objects-changed', 'videoscope:records-replaced', 'videoscope:geo-observations']) window.addEventListener(event, () => refreshData().then(renderUnresolved).catch(console.error));
  window.addEventListener('videoscope:view-changed', e => onView(e.detail.view));
  window.addEventListener('videoscope:selection-changed', e => onExternalSelection(e.detail));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) requestDraw(); });
  await refreshData();
  renderUnresolved();
  const sel = currentSelection();
  if (sel.key) onExternalSelection({ ...sel, origin: sel.origin === 'geo' ? 'restore' : sel.origin });
  onView(document.body.dataset.view);
  status(`Listo: ${S.countries.length} países y territorios. ${S.places.size} con relaciones.`);
}
