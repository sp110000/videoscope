const API_BASE = 'https://www.googleapis.com/youtube/v3/';
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const HANDLE = /^@[A-Za-z0-9._-]{3,100}$/;

// Quota model per https://developers.google.com/youtube/data/determine_quota_cost (checked 2026-12-04):
// search.list has its own bucket (default 100 calls/day, 1 per call); other endpoints share 10,000 units/day.
// These are requests observed by this browser, not the project's effective consumption.
export const QUOTA_BUCKET = { search: 'search', channels: 'general', videos: 'general', playlistItems: 'general', commentThreads: 'general' };
export const QUOTA_COST = { search: 1, channels: 1, videos: 1, playlistItems: 1, commentThreads: 1 };
function newLedger() { return { calls: [], search: 0, general: 0 }; }

export class YouTubeApiError extends Error {
  constructor(message, { status = 0, reason = '', category = 'error' } = {}) {
    super(message);
    this.name = 'YouTubeApiError';
    this.status = status;
    this.reason = reason;
    // category: quota | auth | not-found | invalid | network | error
    this.category = category;
  }
}

export function isExactChannelReference(input) {
  const value = String(input || '').trim();
  return HANDLE.test(value) || CHANNEL_ID.test(value) || /(^|\/\/|\.)youtube\.com\//i.test(value) || /^youtube\.com/i.test(value);
}

export function channelReference(input) {
  const value = String(input || '').trim();
  if (CHANNEL_ID.test(value)) return { id: value };
  if (HANDLE.test(value)) return { forHandle: value };
  if (!/[./]/.test(value)) {
    throw new Error('Para un canal exacto usa su @handle (con @), su ID (UC…) o su URL de youtube.com. Para buscar por nombre elige «Canales».');
  }
  const normalized = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  let url;
  try { url = new URL(normalized); } catch { throw new Error('Introduce un @handle, ID o URL de canal válido.'); }
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname.toLowerCase())) {
    throw new Error('La URL debe pertenecer a youtube.com.');
  }
  const parts = url.pathname.split('/').filter(Boolean).map(part => decodeURIComponent(part));
  if (parts[0]?.startsWith('@') && HANDLE.test(parts[0])) return { forHandle: parts[0] };
  if (parts[0] === 'channel' && CHANNEL_ID.test(parts[1] || '')) return { id: parts[1] };
  if (parts[0] === 'user' && /^[A-Za-z0-9._-]+$/.test(parts[1] || '')) return { forUsername: parts[1] };
  if (parts[0] === 'c') throw new Error('Las URL /c/ no se pueden resolver de forma exacta con la API. Usa el @handle o el ID del canal.');
  throw new Error('Usa una URL de canal que incluya @handle o ID.');
}

function apiError(status, reason) {
  if (status === 403 && reason === 'commentsDisabled') return new YouTubeApiError('Este video tiene los comentarios desactivados.', { status, reason, category: 'not-found' });
  if (status === 403 && ['quotaExceeded', 'dailyLimitExceeded', 'rateLimitExceeded', 'userRateLimitExceeded'].includes(reason)) {
    return new YouTubeApiError('La cuota de esta clave se agotó o se superó el límite de frecuencia. La cuota diaria se reinicia a medianoche (hora del Pacífico); revisa el consumo en Google Cloud.', { status, reason, category: 'quota' });
  }
  if ((status === 400 && reason === 'keyInvalid') || (status === 403 && ['keyInvalid', 'accessNotConfigured', 'ipRefererBlocked', 'forbidden'].includes(reason))) {
    return new YouTubeApiError('La clave no es válida, no está autorizada para este sitio o YouTube Data API v3 no está habilitada en su proyecto.', { status, reason, category: 'auth' });
  }
  if (status === 404) return new YouTubeApiError('YouTube no encontró el recurso solicitado (canal o lista de subidas inexistente o privada).', { status, reason, category: 'not-found' });
  if (status === 400) return new YouTubeApiError('YouTube rechazó la consulta. Revisa los datos y los filtros e inténtalo de nuevo.', { status, reason, category: 'invalid' });
  return new YouTubeApiError(`YouTube respondió con HTTP ${status}. Vuelve a intentarlo más tarde.`, { status, reason, category: 'error' });
}

async function request(endpoint, params, key, signal, ledger) {
  const url = new URL(endpoint, API_BASE);
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(name, value);
  }
  let response;
  try { response = await fetch(url, { signal, cache: 'no-store', referrerPolicy: 'strict-origin', headers: { 'X-Goog-Api-Key': key } }); }
  catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new YouTubeApiError('No se pudo conectar con YouTube. Comprueba tu conexión.', { category: 'network' });
  }
  if (ledger) { ledger.calls.push(endpoint); ledger[QUOTA_BUCKET[endpoint] || 'general'] += QUOTA_COST[endpoint] || 1; }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw apiError(response.status, body?.error?.errors?.[0]?.reason || '');
  return body;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Offset in minutes of an IANA zone at a given instant (positive east of UTC). */
export function zoneOffsetMinutes(timeZone, instant) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(instant).filter(p => p.type !== 'literal').map(p => [p.type, Number(p.value)]));
  return (Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - instant.getTime()) / 60000;
}

/** Converts a local calendar date + time in an IANA zone to an RFC 3339 UTC instant. */
export function zonedDateToUtc(dateText, time, timeZone) {
  const [y, m, d] = dateText.split('-').map(Number);
  const [hh, mm, ss] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm, ss);
  let instant = new Date(guess - zoneOffsetMinutes(timeZone, new Date(guess)) * 60000);
  instant = new Date(guess - zoneOffsetMinutes(timeZone, instant) * 60000);
  return instant.toISOString().replace('.000Z', 'Z');
}

export const DEFAULT_TIME_ZONE = 'America/Bogota';

/** Builds the search.list filters that YouTube itself applies to the whole result set. */
export function searchApiFilters(filters = {}) {
  const out = {};
  const zone = filters.timeZone || DEFAULT_TIME_ZONE;
  if (filters.from && ISO_DATE.test(filters.from)) out.publishedAfter = zonedDateToUtc(filters.from, '00:00:00', zone);
  if (filters.to && ISO_DATE.test(filters.to)) out.publishedBefore = zonedDateToUtc(filters.to, '23:59:59', zone);
  if (['short', 'medium', 'long'].includes(filters.duration)) out.videoDuration = filters.duration;
  if (['relevance', 'date', 'viewCount', 'rating', 'title'].includes(filters.order)) out.order = filters.order;
  if (/^[A-Z]{2}$/.test(filters.regionCode || '')) out.regionCode = filters.regionCode;
  if (/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(filters.language || '')) out.relevanceLanguage = filters.language;
  return out;
}

function orderedById(ids, items) {
  const byId = new Map((items || []).map(item => [item.id, item]));
  return ids.map(id => byId.get(id)).filter(Boolean);
}

function meta(ledger, extra) {
  return { fetchedAt: new Date().toISOString(), quota: { search: ledger.search, general: ledger.general }, calls: ledger.calls, ...extra };
}

export async function fetchChannels(ids, key, signal) {
  const ledger = newLedger();
  const valid = [...new Set(ids)].filter(id => CHANNEL_ID.test(id));
  const items = [];
  for (let i = 0; i < valid.length; i += 50) {
    const chunk = valid.slice(i, i + 50);
    const body = await request('channels', { part: 'snippet,statistics,contentDetails', id: chunk.join(','), maxResults: '50' }, key, signal, ledger);
    items.push(...orderedById(chunk, body.items));
  }
  return { items, missing: valid.filter(id => !items.some(item => item.id === id)), meta: meta(ledger, { source: 'channels.list' }) };
}

/** ISO 8601 video duration ("PT1H2M3S") → seconds; null when absent or in another shape (e.g. live "P0D"). */
export function isoDurationSeconds(value) {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value || '');
  return match && value !== 'PT' ? Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0) : null;
}

/**
 * Titles of the most recent uploads (up to 50) of each channel, for the title-structure analysis. Costs 1 unit per
 * 50 channels plus 2 per channel (playlistItems.list and videos.list). Private, deleted or unavailable uploads are
 * left out because videos.list does not return them. Nothing is stored by this function.
 */
export async function fetchRecentUploads(channelIds, key, signal) {
  const ledger = newLedger();
  const valid = [...new Set(channelIds)].filter(id => CHANNEL_ID.test(id));
  const owners = [];
  for (let i = 0; i < valid.length; i += 50) {
    const chunk = valid.slice(i, i + 50);
    const body = await request('channels', { part: 'snippet,contentDetails', id: chunk.join(','), maxResults: '50' }, key, signal, ledger);
    owners.push(...orderedById(chunk, body.items));
  }
  const items = [], withoutUploads = [];
  for (const owner of owners) {
    const playlistId = owner.contentDetails?.relatedPlaylists?.uploads;
    let playlist = null;
    if (playlistId) {
      try { playlist = await request('playlistItems', { part: 'snippet,contentDetails', playlistId, maxResults: '50' }, key, signal, ledger); }
      catch (error) { if (error.category !== 'not-found') throw error; }
    }
    const ids = (playlist?.items || []).map(entry => entry.contentDetails?.videoId).filter(Boolean);
    if (!ids.length) { withoutUploads.push(owner.id); continue; }
    const details = await request('videos', { part: 'snippet,contentDetails,statistics', id: ids.join(','), maxResults: '50' }, key, signal, ledger);
    for (const video of orderedById(ids, details.items)) {
      items.push({ channelId: owner.id, channelTitle: owner.snippet?.title || '', videoId: video.id, title: String(video.snippet?.title || '').slice(0, 300),
        publishedAt: video.snippet?.publishedAt || '', durationSeconds: isoDurationSeconds(video.contentDetails?.duration),
        // Public view count (null when hidden), for the outliers; same call and cost.
        views: video.statistics?.viewCount !== undefined ? Number(video.statistics.viewCount) : null,
        // Kept in memory only, for the monetization signals (links and mentions); never stored.
        description: String(video.snippet?.description || '').slice(0, 5000) });
    }
  }
  return { items, missing: valid.filter(id => !owners.some(o => o.id === id)), withoutUploads,
    meta: meta(ledger, { source: 'channels.list + playlistItems.list + videos.list', scope: 'reference-uploads' }) };
}

/**
 * Up to 100 top-level comments of a video in YouTube's relevance order (commentThreads.list, 1 unit). Plain text,
 * kept in memory only; replies are not read.
 */
export async function fetchTopComments(videoId, key, signal) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId || '')) throw new YouTubeApiError('ID de video no válido.', { category: 'invalid' });
  const ledger = newLedger();
  const body = await request('commentThreads', { part: 'snippet', videoId, order: 'relevance', textFormat: 'plainText', maxResults: '100' }, key, signal, ledger);
  const items = (body.items || []).map(t => { const c = t.snippet?.topLevelComment?.snippet || {};
    return { text: String(c.textOriginal || c.textDisplay || '').slice(0, 2000), likes: Number(c.likeCount) || 0, replies: Number(t.snippet?.totalReplyCount) || 0 }; });
  return { items, more: Boolean(body.nextPageToken), meta: meta(ledger, { source: 'commentThreads.list (order=relevance)', scope: 'top-comments', videoId }) };
}

/** Current public view counts of up to 50 videos per call (videos.list part=statistics, 1 unit per 50). */
export async function fetchViewCounts(videoIds, key, signal) {
  const ledger = newLedger();
  const valid = [...new Set(videoIds)].filter(id => /^[A-Za-z0-9_-]{11}$/.test(id));
  const views = {};
  for (let i = 0; i < valid.length; i += 50) {
    const body = await request('videos', { part: 'statistics', id: valid.slice(i, i + 50).join(','), maxResults: '50' }, key, signal, ledger);
    for (const v of body.items || []) if (v.statistics?.viewCount !== undefined) views[v.id] = Number(v.statistics.viewCount);
  }
  return { views, unavailable: valid.filter(id => !(id in views)), meta: meta(ledger, { source: 'videos.list (statistics)', scope: 'view-counts' }) };
}

/**
 * Videos each channel's creator declared as paid promotion (search.list with videoPaidProductPlacement=true): one
 * search call per channel, up to its 50 most recent. `complete` is false when YouTube reports more.
 */
export async function fetchDeclaredPaidPromotion(channelIds, key, signal) {
  const ledger = newLedger();
  const declared = {};
  for (const channelId of [...new Set(channelIds)].filter(id => CHANNEL_ID.test(id))) {
    const body = await request('search', { part: 'id', channelId, type: 'video', videoPaidProductPlacement: 'true', order: 'date', maxResults: '50' }, key, signal, ledger);
    declared[channelId] = { ids: (body.items || []).map(item => item.id?.videoId).filter(Boolean), complete: !body.nextPageToken };
  }
  return { declared, meta: meta(ledger, { source: 'search.list (videoPaidProductPlacement=true)', scope: 'declared-paid-promotion' }) };
}

/**
 * Most popular videos for viewers in a country (videos.list chart=mostPopular&regionCode): 1 unit of the general
 * quota. YouTube decides the ranking; it says nothing about the topic, origin or recording place of each video.
 */
export async function fetchMostPopular(regionCode, key, signal) {
  if (!/^[A-Z]{2}$/.test(regionCode || '')) throw new YouTubeApiError('Código de país no válido para YouTube.', { category: 'invalid' });
  const ledger = newLedger();
  const body = await request('videos', { part: 'snippet,contentDetails,statistics', chart: 'mostPopular', regionCode, maxResults: '25' }, key, signal, ledger);
  const items = (body.items || []).map(v => ({ id: v.id, title: String(v.snippet?.title || '').slice(0, 300), channelId: v.snippet?.channelId || '', channelTitle: v.snippet?.channelTitle || '',
    audioLanguage: v.snippet?.defaultAudioLanguage || '', durationSeconds: isoDurationSeconds(v.contentDetails?.duration),
    views: v.statistics?.viewCount !== undefined ? Number(v.statistics.viewCount) : null }));
  return { items, meta: meta(ledger, { source: 'videos.list (chart=mostPopular, regionCode)', scope: 'most-popular', regionCode }) };
}

/** What the most popular list shows: audio languages declared and short versus long, with how many lack each datum. */
export function describePopular(items) {
  const langs = new Map();
  let noLang = 0, short = 0, long = 0, noDuration = 0;
  for (const v of items) {
    const lang = (v.audioLanguage || '').split('-')[0].toLowerCase();
    if (lang) langs.set(lang, (langs.get(lang) || 0) + 1); else noLang += 1;
    if (v.durationSeconds === null || v.durationSeconds === undefined) noDuration += 1; else if (v.durationSeconds <= 180) short += 1; else long += 1;
  }
  return { count: items.length, languages: [...langs.entries()].sort((a, b) => b[1] - a[1]).map(([code, n]) => ({ code, n })), noLang, short, long, noDuration };
}

export async function searchYouTube({ mode, query, key, signal, pageToken, filters = {} }) {
  const ledger = newLedger();
  const page = pageToken ? { pageToken } : {};
  if (mode === 'channel') {
    if (isExactChannelReference(query)) {
      const found = await request('channels', { part: 'snippet,statistics,contentDetails', ...channelReference(query) }, key, signal, ledger);
      const items = found.items || [];
      return { kind: 'channel', items, nextPageToken: null, previousPageToken: null,
        meta: meta(ledger, { source: 'channels.list', scope: 'exact', notFound: !items.length, apiFilters: {} }) };
    }
    const found = await request('search', { part: 'snippet', type: 'channel', maxResults: '25', q: query, ...page }, key, signal, ledger);
    const ids = (found.items || []).map(item => item.id?.channelId).filter(Boolean);
    const details = ids.length ? await request('channels', { part: 'snippet,statistics,contentDetails', id: ids.join(',') }, key, signal, ledger) : { items: [] };
    return { kind: 'channel', items: orderedById(ids, details.items), nextPageToken: found.nextPageToken || null, previousPageToken: found.prevPageToken || null,
      meta: meta(ledger, { source: 'search.list + channels.list', scope: 'search', totalResults: found.pageInfo?.totalResults ?? null, apiFilters: {} }) };
  }
  if (mode === 'uploads') {
    const channel = await request('channels', { part: 'snippet,contentDetails', ...channelReference(query) }, key, signal, ledger);
    const owner = channel.items?.[0];
    const playlistId = owner?.contentDetails?.relatedPlaylists?.uploads;
    if (!playlistId) {
      return { kind: 'video', items: [], nextPageToken: null, previousPageToken: null,
        meta: meta(ledger, { source: 'channels.list', scope: 'uploads', notFound: true, apiFilters: {} }) };
    }
    const playlist = await request('playlistItems', { part: 'contentDetails', playlistId, maxResults: '50', ...page }, key, signal, ledger);
    const ids = (playlist.items || []).map(item => item.contentDetails?.videoId).filter(Boolean);
    const details = ids.length ? await request('videos', { part: 'snippet,statistics,contentDetails,recordingDetails', id: ids.join(',') }, key, signal, ledger) : { items: [] };
    return { kind: 'video', items: orderedById(ids, details.items), nextPageToken: playlist.nextPageToken || null, previousPageToken: playlist.prevPageToken || null,
      meta: meta(ledger, { source: 'playlistItems.list + videos.list', scope: 'uploads', channel: { id: owner.id, title: owner.snippet?.title || '' },
        totalResults: playlist.pageInfo?.totalResults ?? null, unavailable: ids.length - (details.items || []).length, apiFilters: {} }) };
  }
  const apiFilters = searchApiFilters(filters);
  const found = await request('search', { part: 'snippet', type: 'video', maxResults: '25', q: query, ...apiFilters, ...page }, key, signal, ledger);
  const ids = (found.items || []).map(item => item.id?.videoId).filter(Boolean);
  const details = ids.length ? await request('videos', { part: 'snippet,statistics,contentDetails,recordingDetails', id: ids.join(',') }, key, signal, ledger) : { items: [] };
  return { kind: 'video', items: orderedById(ids, details.items), nextPageToken: found.nextPageToken || null, previousPageToken: found.prevPageToken || null,
    meta: meta(ledger, { source: 'search.list + videos.list', scope: 'search', totalResults: found.pageInfo?.totalResults ?? null,
      listed: ids.length, unavailable: ids.length - (details.items || []).length, apiFilters, timeZone: filters.timeZone || DEFAULT_TIME_ZONE }) };
}
