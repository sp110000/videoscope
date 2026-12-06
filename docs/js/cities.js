// Cities and towns of Natural Earth 1:10m Populated Places (public domain), served by this site (data/cities.json,
// built by scripts/build-cities.mjs). Downloaded only when the «Ciudades» layer or a pin needs it. Population figures
// are Natural Earth's estimates, shown as such; nothing here is the person's location or audience.
export const CITIES_URL = './data/cities.json';
export const CITIES_CREDIT = 'Ciudades: Natural Earth 1:10m Populated Places (dominio público)';
const NAME_MAX = 80;

/** Validated list of cities: { id, name, lon, lat, minZoom, iso2, capital, pop }. Malformed rows are skipped. */
export function decodeCities(json) {
  const rows = Array.isArray(json?.rows) ? json.rows : [];
  const out = [];
  for (const r of rows) {
    if (!Array.isArray(r)) continue;
    const [id, name, lon, lat, minZoom, iso2, capital, pop] = r;
    if (!Number.isSafeInteger(id) || typeof name !== 'string' || !name.trim() || name.length > NAME_MAX) continue;
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) continue;
    out.push({ id, name: name.trim(), lon, lat, minZoom: Number.isFinite(minZoom) ? minZoom : 10, iso2: /^[A-Z]{2}$/.test(iso2 || '') ? iso2 : '', capital: [0, 1, 2].includes(capital) ? capital : 0, pop: Number.isFinite(pop) && pop > 0 ? pop : 0 });
  }
  return out;
}

/**
 * Cities to show at a zoom (MapLibre's zoom scale; Natural Earth's MIN_ZOOM suggests from which one), within `inView`
 * (a predicate on [lon, lat]), biggest first, at most `limit`. Capitals of the selected country always count.
 */
export function citiesShown(cities, zoom, { inView = () => true, limit = 80, iso2 = '' } = {}) {
  const out = [];
  for (const c of cities) {
    if (out.length >= limit) break;
    if ((c.minZoom <= zoom + 1 || (iso2 && c.iso2 === iso2 && c.capital && c.minZoom <= zoom + 3)) && inView([c.lon, c.lat])) out.push(c);
  }
  return out;
}

/** The cities of a country (ISO alpha-2), most populated first, for choosing a pin. */
export const citiesOf = (cities, iso2) => cities.filter(c => c.iso2 === iso2).sort((a, b) => b.pop - a.pop || a.name.localeCompare(b.name, 'es'));

/** A Natural Earth country key ("geo:country:CO") to its ISO alpha-2, or ''. */
export const iso2OfKey = key => /^geo:country:([A-Z]{2})$/.exec(String(key || ''))?.[1] || '';

/** Population as Natural Earth gives it, in words («≈ 7,8 millones»), or ''. */
export function popLabel(pop) {
  if (!pop) return '';
  if (pop >= 1e6) return `≈ ${(pop / 1e6).toLocaleString('es', { maximumFractionDigits: 1 })} millones de hab.`;
  if (pop >= 1e3) return `≈ ${Math.round(pop / 1e3).toLocaleString('es')} mil hab.`;
  return `≈ ${pop.toLocaleString('es')} hab.`;
}

let loading = null;
/** Loads data/cities.json once (shared by both engines and the pin form). */
export function loadCities(fetchImpl = globalThis.fetch) {
  loading ||= fetchImpl(CITIES_URL).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).then(decodeCities)
    .catch(e => { loading = null; throw e; });
  return loading;
}

// ---------- search (0.39.0): offline, over the same Natural Earth data ----------
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/**
 * Cities whose name matches the query (accents and case ignored): exact, then start, then a word start, then (3+
 * letters) anywhere; ties go to the bigger city. «Nombre, país» narrows by country (`countryName(iso2)` gives its
 * names). Returns [{ city, score }].
 */
export function searchCities(query, cities, { limit = 8, countryNames = () => [] } = {}) {
  const [cityPart, ...rest] = String(query || '').split(',');
  const q = norm(cityPart), where = norm(rest.join(' '));
  if (!q) return [];
  const out = [];
  for (const c of cities || []) {
    const n = c.norm ||= norm(c.name);
    let score = Infinity;
    if (n === q) score = 0;
    else if (n.startsWith(q)) score = 1;
    else if (n.split(' ').some(w => w.startsWith(q))) score = 2;
    else if (q.length >= 3 && n.includes(q)) score = 3;
    if (score === Infinity) continue;
    if (where && !countryNames(c.iso2).map(norm).some(x => x.startsWith(where) || x === where)) continue;
    out.push({ city: c, score });
  }
  return out.sort((a, b) => a.score - b.score || b.city.pop - a.city.pop || a.city.name.localeCompare(b.city.name, 'es')).slice(0, limit);
}
