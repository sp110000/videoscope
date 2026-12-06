// «Recordar mis capas»: opt-in memory of the globe's view toggles and layers on this device (localStorage, no
// network). Off by default. Restoring replays the same checkboxes the person would tick, so nothing works differently:
// the layers that ask a third party (detailed relief, 3D terrain, streets) ask it as when ticked by hand, and only
// with the MapLibre engine, because the checkbox is disabled otherwise.
export const LAYER_PREFS_KEY = 'videoscope:geo-layers';
/** Toggles in «Vista» and «Capas», in the order they must be restored (the relief before its detailed version). */
export const VIEW_TOGGLES = ['geo-daynight', 'geo-relief', 'geo-relief-detail', 'geo-terrain', 'geo-streets-layer'];

/** Saved choice, or null when the person did not ask to remember. Anything malformed is ignored. */
export function readLayerPrefs(knownLayers, storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage?.getItem(LAYER_PREFS_KEY) || 'null');
    if (!raw || raw.v !== 1 || typeof raw !== 'object') return null;
    const on = Array.isArray(raw.on) ? raw.on.filter(id => VIEW_TOGGLES.includes(id)) : [];
    const layers = Array.isArray(raw.layers) ? raw.layers.filter(id => knownLayers.includes(id)) : [...knownLayers];
    return { on: [...new Set(on)], layers: [...new Set(layers)] };
  } catch { return null; }
}
export function writeLayerPrefs({ on = [], layers = [] }, knownLayers, storage = globalThis.localStorage) {
  const clean = { v: 1, on: VIEW_TOGGLES.filter(id => on.includes(id)), layers: knownLayers.filter(id => layers.includes(id)) };
  try { storage?.setItem(LAYER_PREFS_KEY, JSON.stringify(clean)); } catch { /* storage blocked: lasts this visit */ }
  return clean;
}
export function forgetLayerPrefs(storage = globalThis.localStorage) {
  try { storage?.removeItem(LAYER_PREFS_KEY); } catch { /* nothing saved */ }
}
