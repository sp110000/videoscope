// In-memory store of geographic facts observed in YouTube API responses during this session.
// Nothing here is persisted (developer policies: API data is not stored; see PRODUCT.md). Closing the app clears it.
const MAX_VIDEOS = 1000, MAX_CHANNELS = 500, MAX_REGION_RESULTS = 20;
const CODE = /^[A-Z]{2}$/;
const VIDEO = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL = /^UC[A-Za-z0-9_-]{22}$/;
const store = { videos: new Map(), channels: new Map(), regionResults: [], audience: [], news: [] };
const MAX_NEWS_QUERIES = 40;
export const NEWS_KINDS = ['pais', 'sobre', 'bluesky', 'mastodon', 'wikipedia'];
// Mentions of countries in GDELT's latest 15-minute batch: one set for the whole globe, replaced on each load.
let newsMentions = [];

const changed = () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('videoscope:geo-observations')); };
const codes = list => (Array.isArray(list) ? list.filter(c => CODE.test(c)).slice(0, 300) : undefined);

function validLocation(loc) {
  const lat = Number(loc?.latitude), lon = Number(loc?.longitude);
  // Legacy values can arrive as 0,0 with no meaning; those are discarded rather than placed in the Gulf of Guinea.
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null;
  return { latitude: lat, longitude: lon };
}

export function videoObservation(item, fetchedAt) {
  if (!VIDEO.test(item?.id || '')) return null;
  const rr = item.contentDetails?.regionRestriction;
  return { id: item.id, title: String(item.snippet?.title || '').slice(0, 300), channelId: CHANNEL.test(item.snippet?.channelId || '') ? item.snippet.channelId : '',
    channelTitle: String(item.snippet?.channelTitle || '').slice(0, 160), location: validLocation(item.recordingDetails?.location),
    regionRestriction: rr ? { allowed: codes(rr.allowed), blocked: codes(rr.blocked) } : null, fetchedAt };
}

export function channelObservation(item, fetchedAt) {
  if (!CHANNEL.test(item?.id || '')) return null;
  return { id: item.id, title: String(item.snippet?.title || '').slice(0, 160), country: CODE.test(item.snippet?.country || '') ? item.snippet.country : '', fetchedAt };
}

export function observeVideos(items, fetchedAt = new Date().toISOString()) {
  for (const item of items || []) {
    const v = videoObservation(item, fetchedAt);
    if (!v) continue;
    store.videos.delete(v.id); store.videos.set(v.id, v);
  }
  while (store.videos.size > MAX_VIDEOS) store.videos.delete(store.videos.keys().next().value);
  changed();
}

export function observeChannels(items, fetchedAt = new Date().toISOString()) {
  for (const item of items || []) {
    const c = channelObservation(item, fetchedAt);
    if (!c) continue;
    store.channels.delete(c.id); store.channels.set(c.id, c);
  }
  while (store.channels.size > MAX_CHANNELS) store.channels.delete(store.channels.keys().next().value);
  changed();
}

export function observeRegionResults({ regionCode, query, items, fetchedAt = new Date().toISOString() }) {
  if (!CODE.test(regionCode || '')) return;
  const list = (items || []).map(i => videoObservation(i, fetchedAt)).filter(Boolean).map(v => ({ id: v.id, title: v.title }));
  store.regionResults = [{ regionCode, query: String(query || '').slice(0, 200), items: list, fetchedAt }, ...store.regionResults.filter(r => !(r.regionCode === regionCode && r.query === query))].slice(0, MAX_REGION_RESULTS);
  observeVideos(items, fetchedAt);
}

/** Authorized audience-by-country reports fetched with OAuth and not saved (memory only, cleared on disconnect). */
export function observeAudience(reports) {
  store.audience = (reports || []).filter(r => r?.reportType === 'country');
  changed();
}
export function clearAudience() { store.audience = []; changed(); }

/** Headlines of media of a country (GDELT), memory only: [{ url, title, domain, language, seenAt }]. */
export function observeNews({ regionCode, topic = '', items, fetchedAt = new Date().toISOString(), kind = 'pais' }) {
  if (!CODE.test(regionCode || '')) return;
  const list = (items || []).filter(i => /^https?:\/\//.test(i?.url || '') && i.title).slice(0, 75)
    .map(i => ({ url: String(i.url).slice(0, 2000), title: String(i.title).slice(0, 300), domain: String(i.domain || '').slice(0, 120), language: String(i.language || '').slice(0, 40), seenAt: i.seenAt || '',
      placeNames: Array.isArray(i.placeNames) ? i.placeNames.slice(0, 5).map(n => String(n).slice(0, 120)) : [],
      author: String(i.author || '').slice(0, 160), link: /^https?:\/\//.test(i.link || '') ? String(i.link).slice(0, 2000) : '', linkTitle: String(i.linkTitle || '').slice(0, 200) }));
  const t = String(topic || '').slice(0, 100);
  const k = NEWS_KINDS.includes(kind) ? kind : 'pais';
  store.news = [{ regionCode, topic: t, kind: k, items: list, fetchedAt }, ...store.news.filter(n => !(n.regionCode === regionCode && n.topic === t && n.kind === k))].slice(0, MAX_NEWS_QUERIES);
  changed();
}
export const newsFor = (regionCode, topic = '', kind = 'pais') => (kind === 'mencion' ? newsMentions.find(n => n.regionCode === regionCode) || null
  : store.news.find(n => n.regionCode === regionCode && n.topic === String(topic || '').slice(0, 100) && n.kind === kind) || null);
/** entries: [{ regionCode, items }] for every country named in the batch; one change event. */
export function observeNewsMentions(entries, fetchedAt = new Date().toISOString()) {
  newsMentions = (entries || []).filter(e => CODE.test(e?.regionCode || '')).map(e => ({ regionCode: e.regionCode, topic: '', kind: 'mencion', fetchedAt,
    items: (e.items || []).filter(i => /^https?:\/\//.test(i?.url || '') && i.title).slice(0, 200).map(i => ({ url: String(i.url).slice(0, 2000), title: String(i.title).slice(0, 300),
      domain: String(i.domain || '').slice(0, 120), language: String(i.language || '').slice(0, 40), seenAt: i.seenAt || '', placeNames: (i.placeNames || []).slice(0, 5).map(n => String(n).slice(0, 120)) })) }));
  changed();
}

export function geoObservations() {
  return { videos: [...store.videos.values()], channels: [...store.channels.values()], regionResults: [...store.regionResults], audience: [...store.audience], news: [...store.news, ...newsMentions] };
}

export function clearObservations() {
  store.videos.clear(); store.channels.clear(); store.regionResults = []; store.audience = []; store.news = []; newsMentions = [];
  changed();
}
