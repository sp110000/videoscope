// Canvas drawing of the globe and the map: projection, relief, countries, arcs, labels, input and camera.
// When the MapLibre engine is on (geo-gl.js sets S.gl), requestDraw, focusPlace and the colour rules here drive it instead.
import { equirectangular, greatCircle, orthographic, projectRing, countryAt, isNightAt, paintOrthographic, subsolarPoint, labelFits, withoutOverlap, bubbleBox } from './geo.js';
import { currentDivisions, divisionAt, wantDivisions } from './geo-divisions.js';
import { audienceInCountry, audienceSummary } from './geo-model.js';
import { citiesShown, iso2OfKey } from './cities.js';
import { pinsOf } from './globe-gl.js';
import { geoObservations } from './geo-observations.js';
import { select } from './selection.js';
import { $, reduceMotion, COLORS, S, reliefOn, status, visible, countryOf, nameOf, inRegion, INITIAL } from './geo-state.js';
import { renderList, renderPanel } from './geo-panel.js';

export function shading() {
  const mode = S.colorBy || 'relaciones';
  const map = new Map();
  if (mode === 'audiencia') {
    const reports = [...S.records.filter(r => r.type === 'analytics-import'), ...(geoObservations().audience || [])];
    for (const c of S.countries) {
      if (!c.code) continue;
      const a = audienceInCountry(reports, c.code);
      if (a?.share) map.set(c.key, a.share);
    }
  } else if (mode === 'cambio') {
    // Change in views against the comparable earlier report, per country; nothing without such a report.
    const sum = audienceSummary([...S.records.filter(r => r.type === 'analytics-import'), ...(geoObservations().audience || [])]);
    for (const ch of sum?.changes || []) if (ch.change) map.set(`geo:country:${ch.code}`, ch.change);
  } else if (mode === 'oportunidades') {
    for (const r of S.all.relations) {
      if (r.relation !== 'tema') continue;
      const rec = S.graph?.nodes.get(r.subject.ref);
      if (rec?.type === 'hypothesis' && rec.status === 'abierta') map.set(r.place, (map.get(r.place) || 0) + 1);
    }
  }
  const max = Math.max(0, ...[...map.values()].map(Math.abs));
  return { mode, map, max };
}

export function shadeColor(c) {
  const v = S.shade?.map.get(c.key);
  if (!v || !S.shade.max) return COLORS.land;
  const t = 0.25 + 0.75 * (Math.abs(v) / S.shade.max);
  if (S.shade.mode === 'cambio') return v > 0 ? `rgba(42,157,143,${t.toFixed(2)})` : `rgba(231,111,81,${t.toFixed(2)})`;
  return S.shade.mode === 'audiencia' ? `rgba(244,162,97,${t.toFixed(2)})` : `rgba(233,196,106,${t.toFixed(2)})`;
}

/** Fill colour and opacity of a country, shared by the canvas and the MapLibre engine so both read the same. */
export function countryLook(c) {
  const info = S.places.get(c.key);
  const shaded = !!S.shade && S.shade.mode !== 'relaciones';
  const plain = c.key !== S.selected && !shaded && !info;
  const dim = inRegion(c) ? 1 : 0.35;
  return {
    fill: c.key === S.selected ? COLORS.selected : shaded ? shadeColor(c) : info?.dossier ? COLORS.dossier : info ? COLORS.signal : COLORS.land,
    // With relief, plain land stays almost clear so the terrain shows; countries with evidence keep a tint.
    alpha: dim * (reliefOn() ? (plain ? 0.08 : 0.6) : 1),
    dim
  };
}

/**
 * Tooltip over the globe or the map for the country under the pointer (x, y relative to the stage), and the division
 * (department, state, province…) under it when the selected country shows them.
 */
export function hoverTip(c, x, y, width, division = null) {
  const tip = $('geo-hover');
  if (!tip) return;
  if (!c) { tip.hidden = true; return; }
  const info = S.places.get(c.key);
  tip.textContent = `${c.name}${info ? ` · ${info.dossier} en expediente · ${info.signals} señales` : ' · sin relaciones con los filtros actuales'}${division ? ` · división: ${division.name}` : ''}`;
  tip.style.left = `${Math.min(width - 220, x + 12)}px`; tip.style.top = `${y + 12}px`; tip.hidden = false;
}

// ---------- projection and drawing ----------
export function projection() {
  if (S.mode === 'globe') return orthographic({ lon0: S.lon0, lat0: S.lat0, r: Math.min(S.w, S.h) * 0.44 * S.zoom, cx: S.w / 2, cy: S.h / 2 });
  return equirectangular({ k: (S.w / 360) * S.zoom, cx: S.w / 2 + S.panX, cy: S.h / 2 + S.panY });
}

export function clampPan() {
  const k = (S.w / 360) * S.zoom;
  const mx = Math.max(0, (360 * k - S.w) / 2), my = Math.max(0, (180 * k - S.h) / 2);
  S.panX = Math.max(-mx, Math.min(mx, S.panX)); S.panY = Math.max(-my, Math.min(my, S.panY));
}

// Cheap back-face cull for compact countries: if every bbox corner and the centre lie well behind the limb,
// nothing of the country can be visible (large or antimeridian-spanning boxes are always drawn).
export function hiddenOnGlobe(c, proj) {
  if (proj.kind !== 'globe') return false;
  const [w, s, e, n] = c.bbox;
  if (e - w > 90 || n - s > 60) return false;
  for (const [lon, lat] of [[w, s], [w, n], [e, s], [e, n], [(w + e) / 2, (s + n) / 2]]) if (proj.project(lon, lat)[2] > -0.1) return false;
  return true;
}

export function countryPath(c, proj) {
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

export const GRATICULE = [
  ...Array.from({ length: 12 }, (_, k) => Array.from({ length: 37 }, (_, i) => [-180 + k * 30, -90 + i * 5])),
  ...[-60, -30, 0, 30, 60].map(lat => Array.from({ length: 73 }, (_, i) => [-180 + i * 5, lat]))
];

export function polyline(ctx, points, proj) {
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

export const RELIEF_URL = 'data/relief-ne1-50m-2048.jpg';
/** Loads the self-hosted Natural Earth relief once, only when asked for. */
export function loadRelief() {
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
export function reliefWorker() {
  if (S.relief.worker !== undefined) return S.relief.worker;
  try {
    const w = new Worker(new URL('./relief-worker.js', import.meta.url), { type: 'module' });
    const copy = new Uint8ClampedArray(S.relief.src.data);
    w.postMessage({ type: 'texture', width: S.relief.src.width, height: S.relief.src.height, buffer: copy.buffer }, [copy.buffer]);
    w.onmessage = ({ data }) => {
      S.relief.pending = '';
      const c = S.relief.cache && S.relief.cache.width === data.w && S.relief.cache.height === data.h ? S.relief.cache : Object.assign(document.createElement('canvas'), { width: data.w, height: data.h });
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data.buffer), data.w, data.h), 0, 0);
      S.relief.cache = c; S.relief.key = data.key; S.relief.lastMs = data.ms; S.relief.place = S.relief.next;
      requestDraw();
    };
    w.onerror = () => { w.terminate(); S.relief.worker = null; S.relief.pending = ''; requestDraw(); };
    S.relief.worker = w;
  } catch { S.relief.worker = null; }
  return S.relief.worker;
}
export function drawReliefGlobe(ctx, proj) {
  const moving = Boolean(S.drag || S.autoRotate || S.anim);
  // Only the visible part of the sphere is painted, at screen resolution (up to a cap) and with bilinear sampling: zoomed
  // in, the relief stays smooth instead of showing the texture's pixels as blocks.
  const left = Math.max(0, proj.cx - proj.r), top = Math.max(0, proj.cy - proj.r);
  const right = Math.min(S.w, proj.cx + proj.r), bottom = Math.min(S.h, proj.cy + proj.r);
  if (right - left < 1 || bottom - top < 1) return;
  const k = Math.min(S.backing, (moving ? 480 : 1100) / Math.sqrt((right - left) * (bottom - top))); // pixels per CSS pixel
  const w = Math.max(1, Math.round((right - left) * k)), h = Math.max(1, Math.round((bottom - top) * k));
  const view = { r: proj.r * k, x0: (left - (proj.cx - proj.r)) * k, y0: (top - (proj.cy - proj.r)) * k, lon0: proj.lon0, lat0: proj.lat0 };
  const key = `${w}x${h}|${view.r.toFixed(1)}|${view.x0.toFixed(1)}|${view.y0.toFixed(1)}|${proj.lon0.toFixed(2)}|${proj.lat0.toFixed(2)}`;
  // Where that part sits, in CSS pixels relative to the disc's square (to draw it while a newer one is being painted).
  const place = { r: proj.r, ox: left - (proj.cx - proj.r), oy: top - (proj.cy - proj.r), w: right - left, h: bottom - top };
  if (S.relief.key !== key) {
    const worker = reliefWorker();
    if (worker) {
      // One request at a time; the next frame asks again with the view of that moment.
      if (!S.relief.pending) { S.relief.pending = key; S.relief.next = place; worker.postMessage({ type: 'paint', w, h, ...view, key }); }
    } else {
      if (!S.relief.cache || S.relief.cache.width !== w || S.relief.cache.height !== h) S.relief.cache = Object.assign(document.createElement('canvas'), { width: w, height: h });
      const cx = S.relief.cache.getContext('2d'), out = cx.createImageData(w, h);
      const t = performance.now();
      paintOrthographic(S.relief.src, out, { ...view, smooth: true });
      S.relief.lastMs = performance.now() - t;
      cx.putImageData(out, 0, 0); S.relief.key = key; S.relief.place = place;
    }
  }
  if (moving && !S.relief.sharpen) S.relief.sharpen = setTimeout(() => { S.relief.sharpen = 0; requestDraw(); }, 250);
  const p = S.relief.place;
  if (S.relief.cache && p) {
    const s = proj.r / p.r; // an image painted for a smaller or larger sphere scales with it
    ctx.drawImage(S.relief.cache, proj.cx - proj.r + p.ox * s, proj.cy - proj.r + p.oy * s, p.w * s, p.h * s);
  }
}

export function draw() {
  const { ctx, w, h } = S;
  if (!ctx || !w) return;
  wantDivisions(requestDraw);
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
    const look = countryLook(c);
    ctx.globalAlpha = look.alpha;
    ctx.fillStyle = look.fill;
    ctx.fill(path, 'evenodd');
    ctx.globalAlpha = look.dim;
    ctx.lineWidth = 0.6; ctx.strokeStyle = COLORS.border; ctx.stroke(path);
    if (S.dayNight && S.sun && isNightAt(c.label, S.sun)) { ctx.fillStyle = 'rgba(2,6,20,0.5)'; ctx.fill(path, 'evenodd'); }
    if (c.key === S.hover && c.key !== S.selected) { ctx.lineWidth = 1.5; ctx.strokeStyle = '#ffffff'; ctx.stroke(path); }
    if (c.key === S.selected) { ctx.lineWidth = 2; ctx.strokeStyle = '#ffd166'; ctx.stroke(path); }
  }
  ctx.globalAlpha = 1;
  const divisions = currentDivisions();
  if (divisions) drawDivisions(ctx, divisions, proj);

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
  drawCitiesAndPins(ctx, proj);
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

/** Departments, states or provinces of the selected country: dashed outlines, and the names that fit inside. */
function drawDivisions(ctx, list, proj) {
  ctx.save();
  ctx.lineWidth = 0.8; ctx.strokeStyle = COLORS.division; ctx.setLineDash([3, 2]);
  for (const d of list) { const path = countryPath(d, proj); if (path) ctx.stroke(path); }
  ctx.setLineDash([]);
  ctx.font = '12px system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.text; ctx.shadowColor = COLORS.bg; ctx.shadowBlur = 3;
  const labels = [];
  for (const d of list) {
    const [x, y, cos] = proj.project(d.label[0], d.label[1]);
    if (proj.kind === 'globe' && cos < 0.1) continue;
    const [x0] = proj.project(d.bbox[0], d.label[1]), [x1] = proj.project(d.bbox[2], d.label[1]), px = Math.abs(x1 - x0);
    if (labelFits(px, d.name)) labels.push({ x, y, text: d.name, px });
  }
  // Larger divisions first; none over a place bubble or the selected country's name.
  const obstacles = [];
  for (const key of new Set([...S.places.keys(), S.selected].filter(Boolean))) {
    const c = countryOf(key), info = S.places.get(key);
    if (!c) continue;
    const [x, y] = proj.project(c.label[0], c.label[1]), n = info?.relations.length || 0;
    obstacles.push(bubbleBox(x, y, info ? 4 + Math.min(10, Math.sqrt(n) * 2) : 0, key === S.selected ? `${c.name} · ${n}` : String(n)));
  }
  for (const l of withoutOverlap(labels.sort((a, b) => b.px - a.px), 4, obstacles)) ctx.fillText(l.text, l.x, l.y);
  ctx.restore();
}

export function tick(t) {
  S.frame = 0;
  const dt = S.last ? Math.min(64, t - S.last) : 16;
  S.last = t;
  let again = false;
  if (S.anim) {
    // A hidden canvas finishes the movement at once: a half-applied animation must not override later input.
    const k = visible() ? Math.min(1, (t - S.anim.start) / S.anim.duration) : 1, e = k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2;
    for (const [prop, [a, b]] of Object.entries(S.anim.props)) S[prop] = a + (b - a) * e;
    if (k >= 1) S.anim = null; else again = true;
  } else if (S.autoRotate && S.mode === 'globe' && !document.hidden && !S.offscreen && t > S.pausedUntil && !S.drag) {
    S.lon0 = ((S.lon0 + (dt * 6) / 1000 + 540) % 360) - 180;
    again = true;
  }
  // Adaptive resolution: 1× while the globe moves (fill rate dominates on modest phones), full sharpness at rest.
  if (visible()) { setBacking(again || S.drag ? Math.min(1, S.dpr) : S.dpr); draw(); }
  if (again && visible()) requestDraw(); else S.last = 0;
}
export function setBacking(dpr) {
  if (S.backing === dpr || !S.canvas) return;
  S.backing = dpr;
  S.canvas.width = Math.round(S.w * dpr); S.canvas.height = Math.round(S.h * dpr);
}
export function requestDraw() {
  if (S.gl) { S.gl.refresh(); return; } // the MapLibre engine is showing: the canvas is hidden and not drawn
  if (!S.frame && S.canvas) S.frame = requestAnimationFrame(tick);
}

export function resize() {
  const stage = $('geo-stage');
  if (!stage || !S.canvas) return;
  const w = stage.clientWidth;
  if (!w) return;
  // Home view: the Earth fills most of the screen height (Google Earth-like), never less than 300 px.
  // Immersive (wide screens): the stage fills the area left of the menu, so the canvas takes its full height.
  const immersive = document.body.classList.contains('geo-immersive') && window.matchMedia?.('(min-width: 900px)').matches;
  // Panels over the globe start below the floating toolbar, whatever its height (it wraps on narrower screens).
  const bar = document.querySelector('#geo .geo-toolbar');
  if (bar) $('geo').style.setProperty('--geo-top', `${bar.offsetTop + bar.offsetHeight + 10}px`);
  if (bar) document.body.style.setProperty('--geo-access-top', `${bar.getBoundingClientRect().bottom + 10}px`);
  const top = stage.getBoundingClientRect().top + window.scrollY;
  const room = window.innerHeight - Math.min(top, 220) - 40;
  const h = immersive ? Math.max(300, stage.clientHeight) : Math.round(Math.max(300, Math.min(S.mode === 'globe' ? w : w * 0.6, room)));
  S.dpr = Math.min(2, window.devicePixelRatio || 1);
  S.w = w; S.h = h;
  S.backing = 0; setBacking(S.dpr);
  S.canvas.style.height = `${h}px`;
  if (S.mode === 'map') clampPan();
  requestDraw();
}

export function focusPlace(key) {
  const c = countryOf(key);
  if (!c) return;
  if (S.gl) { S.gl.focus(key); return; }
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
/** Centres a point (a found city) as close as the view allows. */
export function focusPoint([lon, lat]) {
  if (S.gl) { S.gl.point([lon, lat]); return; }
  const zoom = S.mode === 'globe' ? 8 : 10, props = { zoom: [S.zoom, zoom] };
  if (S.mode === 'globe') Object.assign(props, { lon0: [S.lon0, S.lon0 + (((lon - S.lon0 + 540) % 360) - 180)], lat0: [S.lat0, Math.max(-60, Math.min(60, lat))] });
  else { const k = (S.w / 360) * zoom; Object.assign(props, { panX: [S.panX, -lon * k], panY: [S.panY, lat * k] }); }
  S.pausedUntil = performance.now() + 8000;
  if (reduceMotion()) { for (const [p, [, v]] of Object.entries(props)) S[p] = v; if (S.mode === 'map') clampPan(); requestDraw(); return; }
  S.anim = { start: performance.now(), duration: 900, props };
  requestDraw();
}

export function selectPlace(key, { origin = 'geo', focus = true } = {}) {
  S.selected = key || '';
  if (origin === 'geo') { S.recordContext = ''; select(S.selected, 'geo'); }
  if (focus && key) focusPlace(key);
  renderList(); renderPanel(); requestDraw();
  if (key) {
    const info = S.places.get(key);
    status(`Seleccionado: ${nameOf(key)} · ${info?.dossier || 0} en el expediente · ${info?.signals || 0} señales con los filtros actuales.`);
  }
}

export function placeAtEvent(clientX, clientY) {
  const rect = S.canvas.getBoundingClientRect();
  const p = projection().invert(clientX - rect.left, clientY - rect.top);
  return p ? countryAt(p, S.countries) : null;
}
/** Division of the selected country under the pointer, when the layer shows them. */
function divisionAtEvent(clientX, clientY) {
  const rect = S.canvas.getBoundingClientRect();
  const p = projection().invert(clientX - rect.left, clientY - rect.top);
  return p ? divisionAt(p) : null;
}

// ---------- interaction ----------
export function bindCanvas() {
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
    const rect = S.canvas.getBoundingClientRect();
    hoverTip(c, e.clientX - rect.left, e.clientY - rect.top, rect.width, key && key === S.selected ? divisionAtEvent(e.clientX, e.clientY) : null);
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

export function setZoom(z) { S.anim = null; S.zoom = Math.max(1, Math.min(S.mode === 'globe' ? 8 : 10, z)); if (S.mode === 'map') clampPan(); requestDraw(); }
export function resetView() { S.anim = null; S.zoom = 1; S.panX = 0; S.panY = 0; S.lon0 = INITIAL.lon0; S.lat0 = INITIAL.lat0; requestDraw(); }

// Cities (layer «Ciudades», Natural Earth) and your pins, as on the MapLibre engine. The classic zoom (1 = home view)
// is turned into MapLibre's scale so the same cities appear at the same closeness.
function drawCitiesAndPins(ctx, proj) {
  const seen = ([lon, lat]) => { const [x, y, c] = proj.project(lon, lat); return (proj.kind !== 'globe' || c > 0.05) && x >= 0 && y >= 0 && x <= S.w && y <= S.h; };
  ctx.save();
  ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  const labels = [];
  if (S.layers.has('ciudades') && S.cities) {
    const z = 1.6 + Math.log2(S.zoom || 1);
    for (const c of citiesShown(S.cities, z, { inView: seen, limit: 400, iso2: iso2OfKey(S.selected) })) {
      const [x, y] = proj.project(c.lon, c.lat), r = c.capital === 2 ? 3.6 : c.capital ? 2.6 : 2;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = COLORS.city; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#0b1a2e'; ctx.stroke();
      if (labels.length < 40) labels.push({ text: c.name, x: x + r + 3 + c.name.length * 3.25, y, px: c.pop, bold: c.capital === 2 });
    }
  }
  for (const p of pinsOf(S.filtered)) {
    if (!seen([p.lon, p.lat])) continue;
    const [x, y] = proj.project(p.lon, p.lat);
    ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fillStyle = COLORS.pin; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    labels.unshift({ text: `📍 ${p.name}`, x: x + 8 + (p.name.length + 2) * 3.25, y, px: Infinity, bold: true });
  }
  if (S.found && seen([S.found.lon, S.found.lat])) {
    const [x, y] = proj.project(S.found.lon, S.found.lat);
    ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.lineWidth = 2.5; ctx.strokeStyle = '#ffd166'; ctx.stroke();
    labels.unshift({ text: S.found.name, x: x + 10 + S.found.name.length * 3.25, y, px: Infinity, bold: true });
  }
  ctx.fillStyle = COLORS.text; ctx.shadowColor = '#050b14'; ctx.shadowBlur = 3;
  for (const l of withoutOverlap(labels, 3, [])) { ctx.font = `${l.bold ? 'bold ' : ''}11px system-ui, sans-serif`; ctx.fillText(l.text, l.x, l.y); }
  ctx.restore();
}
