// «Calles»: street map of OpenStreetMap data drawn with MapLibre GL JS (BSD-3, copied into docs/vendor/maplibre, no CDN).
// The map itself (vector tiles, fonts and icons) comes from one of two free providers without key or account:
// - OpenFreeMap (openfreemap.org, MIT code, OpenMapTiles schema): the default.
// - VersaTiles (versatiles.org, MIT code, Shortbread schema, CC0 styles): the alternative.
// Both use their own published styles. Nothing is requested until the user asks for the street map (or chose to load it
// without asking on this device). The provider receives the IP and the area being viewed; VideoScope sends it nothing
// else. Credits are written here, not taken from the provider's HTML (no third-party markup in the page).
// This module is pure (configuration and calculations): geo-streets.js draws the map.

export const STREET_PROVIDERS = {
  openfreemap: {
    label: 'OpenFreeMap',
    host: 'https://tiles.openfreemap.org',
    styles: { claro: 'https://tiles.openfreemap.org/styles/liberty', oscuro: 'https://tiles.openfreemap.org/styles/dark' },
    credits: [
      ['Mapa: OpenFreeMap', 'https://openfreemap.org'],
      ['© OpenMapTiles', 'https://www.openmaptiles.org/'],
      ['Datos © colaboradores de OpenStreetMap', 'https://www.openstreetmap.org/copyright'],
      ['Relieve a escala mundial: Natural Earth', 'https://www.naturalearthdata.com/']
    ],
    note: 'Servicio gratuito sin clave ni límite declarado, sostenido con donaciones y sin garantía de disponibilidad.'
  },
  versatiles: {
    label: 'VersaTiles',
    host: 'https://tiles.versatiles.org',
    styles: { claro: 'https://tiles.versatiles.org/assets/styles/colorful/style.json', oscuro: 'https://tiles.versatiles.org/assets/styles/colorful-dark/style.json' },
    credits: [
      ['Mapa: VersaTiles', 'https://versatiles.org'],
      ['Datos © colaboradores de OpenStreetMap', 'https://www.openstreetmap.org/copyright'],
      ['Cobertura del suelo: ESA WorldCover 2021 (CC BY 4.0)', 'https://esa-worldcover.org/en/data-access']
    ],
    note: 'Servidor de demostración gratuito sin clave, sin garantía de disponibilidad.'
  }
};
export const STREET_STYLES = { claro: 'Claro (parecido a OpenStreetMap)', oscuro: 'Oscuro' };
export const FIX_THE_MAP = ['Reportar un error del mapa', 'https://www.openstreetmap.org/fixthemap'];
export const DEFAULT_PREFS = Object.freeze({ provider: 'openfreemap', style: 'claro', auto: false });
const PREFS_KEY = 'videoscope:streets';

/** Style URL of a provider and style, falling back to the defaults for unknown values. */
export function styleUrl(provider, style) {
  const p = STREET_PROVIDERS[provider] || STREET_PROVIDERS[DEFAULT_PREFS.provider];
  return p.styles[style] || p.styles[DEFAULT_PREFS.style];
}

/** Hosts the page must allow (connect-src) for the street map. */
export const streetHosts = () => Object.values(STREET_PROVIDERS).map(p => p.host);

/** Saved choices (provider, style, load without asking). Invalid or missing values give the defaults. */
export function readPrefs(storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage?.getItem(PREFS_KEY) || '{}');
    return {
      provider: STREET_PROVIDERS[raw.provider] ? raw.provider : DEFAULT_PREFS.provider,
      style: STREET_STYLES[raw.style] ? raw.style : DEFAULT_PREFS.style,
      auto: raw.auto === true
    };
  } catch { return { ...DEFAULT_PREFS }; }
}
export function writePrefs(prefs, storage = globalThis.localStorage) {
  const clean = { provider: STREET_PROVIDERS[prefs.provider] ? prefs.provider : DEFAULT_PREFS.provider, style: STREET_STYLES[prefs.style] ? prefs.style : DEFAULT_PREFS.style, auto: prefs.auto === true };
  try { storage?.setItem(PREFS_KEY, JSON.stringify(clean)); } catch { /* storage blocked: choices last for this visit */ }
  return clean;
}

/**
 * Camera for a country from its Natural Earth bounding box [west, south, east, north] and label point.
 * Countries that cross the antimeridian (Russia, Fiji, Kiribati…) or span more than half the world get a centre and a
 * zoom instead of bounds, so the map does not show the whole planet.
 */
export function cameraFor(country) {
  const [w, s, e, n] = country?.bbox || [];
  if (![w, s, e, n].every(Number.isFinite)) return null;
  if (e - w > 180 || e < w) return { center: country.label, zoom: 2.5 };
  return { bounds: [[w, s], [e, n]] };
}
