const API_BASE = 'https://www.googleapis.com/youtube/v3/';

export function channelReference(input) {
  const value = input.trim();
  if (/^UC[A-Za-z0-9_-]{22}$/.test(value)) return { id: value };
  if (/^@[A-Za-z0-9._-]+$/.test(value)) return { forHandle: value };
  const normalized = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  let url;
  try { url = new URL(normalized); } catch { throw new Error('Introduce un @handle, ID o URL de canal válido.'); }
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname.toLowerCase())) {
    throw new Error('La URL debe pertenecer a youtube.com.');
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0]?.startsWith('@')) return { forHandle: parts[0] };
  if (parts[0] === 'channel' && /^UC[A-Za-z0-9_-]{22}$/.test(parts[1] || '')) return { id: parts[1] };
  if (parts[0] === 'user' && parts[1]) return { forUsername: parts[1] };
  throw new Error('Usa una URL de canal que incluya @handle o ID.');
}

async function request(endpoint, params, key, signal) {
  const url = new URL(endpoint, API_BASE);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  let response;
  try { response = await fetch(url, { signal, cache: 'no-store', referrerPolicy: 'strict-origin', headers: { 'X-Goog-Api-Key': key } }); }
  catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('No se pudo conectar con YouTube. Comprueba tu conexión.');
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = body?.error?.errors?.[0]?.reason;
    if (response.status === 403 && ['quotaExceeded', 'dailyLimitExceeded'].includes(reason)) {
      throw new Error('La cuota diaria de esta clave se agotó. Intenta más tarde o consulta Google Cloud.');
    }
    if (response.status === 403 && ['keyInvalid', 'accessNotConfigured'].includes(reason)) {
      throw new Error('La clave no es válida o YouTube Data API v3 no está habilitada para el proyecto.');
    }
    if (response.status === 400) throw new Error('YouTube rechazó la consulta. Revisa los datos e inténtalo de nuevo.');
    throw new Error(`YouTube respondió con HTTP ${response.status}. Revisa la clave y vuelve a intentarlo.`);
  }
  return body;
}

export async function searchYouTube({ mode, query, key, signal, pageToken }) {
  if (mode === 'channel') {
    const exact = query.startsWith('@') || /^UC[A-Za-z0-9_-]{22}$/.test(query) || /youtube\.com/i.test(query);
    const found = exact
      ? await request('channels', { part: 'snippet,statistics,contentDetails', ...channelReference(query) }, key, signal)
      : await request('search', { part: 'snippet', type: 'channel', maxResults: '25', q: query, ...(pageToken ? { pageToken } : {}) }, key, signal);
    if (exact) return { kind: 'channel', items: found.items || [], nextPageToken: null, previousPageToken: null };
    const ids = (found.items || []).map(item => item.id?.channelId).filter(Boolean);
    if (!ids.length) return { kind: 'channel', items: [], nextPageToken: found.nextPageToken || null, previousPageToken: found.prevPageToken || null };
    const details = await request('channels', { part: 'snippet,statistics,contentDetails', id: ids.join(',') }, key, signal);
    return { kind: 'channel', items: details.items || [], nextPageToken: found.nextPageToken || null, previousPageToken: found.prevPageToken || null };
  }
  if (mode === 'uploads') {
    const channel = await request('channels', { part: 'contentDetails', ...channelReference(query) }, key, signal);
    const playlistId = channel.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
    if (!playlistId) return { kind: 'video', items: [] };
    const playlist = await request('playlistItems', { part: 'contentDetails', playlistId, maxResults: '50', ...(pageToken ? { pageToken } : {}) }, key, signal);
    const ids = (playlist.items || []).map(item => item.contentDetails?.videoId).filter(Boolean);
    if (!ids.length) return { kind: 'video', items: [], nextPageToken: playlist.nextPageToken || null, previousPageToken: playlist.prevPageToken || null };
    const details = await request('videos', { part: 'snippet,statistics,contentDetails', id: ids.join(',') }, key, signal);
    return { kind: 'video', items: details.items || [], nextPageToken: playlist.nextPageToken || null, previousPageToken: playlist.prevPageToken || null };
  }
  const found = await request('search', { part: 'snippet', type: 'video', maxResults: '25', q: query, ...(pageToken ? { pageToken } : {}) }, key, signal);
  const ids = (found.items || []).map(item => item.id?.videoId).filter(Boolean);
  if (!ids.length) return { kind: 'video', items: [], nextPageToken: found.nextPageToken || null, previousPageToken: found.prevPageToken || null };
  const details = await request('videos', { part: 'snippet,statistics,contentDetails', id: ids.join(',') }, key, signal);
  return { kind: 'video', items: details.items || [], nextPageToken: found.nextPageToken || null, previousPageToken: found.prevPageToken || null };
}
