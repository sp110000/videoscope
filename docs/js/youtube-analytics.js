// Own-channel analytics through OAuth 2.0 (Google Identity Services token model, browser-only) and the
// YouTube Analytics API v2. The access token lives only in memory; nothing is sent to any VideoScope server.
// Docs checked 2026-12-04: developers.google.com/youtube/analytics/reference/reports/query,
// developers.google.com/youtube/analytics/metrics, developers.google.com/identity/oauth2/web/guides/use-token-model.

export const SCOPES = [
  'https://www.googleapis.com/auth/yt-analytics.readonly',
  // reports.query now documents that it requires youtube.readonly; also used to read the channel name and video titles.
  'https://www.googleapis.com/auth/youtube.readonly'
];
export const GIS_SRC = 'https://accounts.google.com/gsi/client';
const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const DATA = 'https://www.googleapis.com/youtube/v3/';
export const API_RETENTION_DAYS = 30;

// API metric → internal key and unit conversion.
export const API_METRICS = {
  views: { key: 'views' },
  engagedViews: { key: 'engagedViews' },
  estimatedMinutesWatched: { key: 'watchHours', convert: v => v / 60 },
  averageViewDuration: { key: 'avgViewDuration' },
  averageViewPercentage: { key: 'avgPercentViewed' },
  subscribersGained: { key: 'subscribersGained' },
  subscribersLost: { key: 'subscribersLost' },
  likes: { key: 'likes' },
  comments: { key: 'comments' },
  shares: { key: 'shares' }
};
export const DEFAULT_METRICS = Object.keys(API_METRICS);

export class AnalyticsApiError extends Error {
  constructor(message, category) { super(message); this.category = category; }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function buildReportUrl({ startDate, endDate, dimension = '', metrics = DEFAULT_METRICS, maxResults }) {
  if (!ISO.test(startDate) || !ISO.test(endDate) || startDate > endDate) throw new AnalyticsApiError('Periodo no válido.', 'invalid');
  const url = new URL(REPORTS);
  url.searchParams.set('ids', 'channel==MINE');
  url.searchParams.set('startDate', startDate);
  url.searchParams.set('endDate', endDate);
  url.searchParams.set('metrics', metrics.filter(m => API_METRICS[m]).join(','));
  if (dimension === 'day') { url.searchParams.set('dimensions', 'day'); url.searchParams.set('sort', 'day'); }
  // «User activity by country» (channel reports): only views and watch time are requested; rows are sorted locally.
  if (dimension === 'country') url.searchParams.set('dimensions', 'country');
  if (dimension === 'video') {
    url.searchParams.set('dimensions', 'video');
    url.searchParams.set('sort', '-views');
    url.searchParams.set('maxResults', String(maxResults || 200));
  }
  return url;
}

function classify(status, reason) {
  if (status === 401) return new AnalyticsApiError('La autorización caducó o fue revocada. Vuelve a conectar el canal.', 'auth');
  if (status === 403 && /insufficient|scope|PERMISSION/i.test(reason)) return new AnalyticsApiError('La autorización no incluye los permisos necesarios. Vuelve a conectar y acepta los permisos de lectura.', 'scope');
  if (status === 403 && /quota|rate/i.test(reason)) return new AnalyticsApiError('Se superó la cuota o el límite de frecuencia de YouTube Analytics API.', 'quota');
  if (status === 403) return new AnalyticsApiError('Google rechazó la consulta: comprueba que YouTube Analytics API y YouTube Data API v3 están habilitadas en el proyecto de Google Cloud.', 'forbidden');
  if (status === 400) return new AnalyticsApiError('YouTube Analytics rechazó la combinación de métricas, dimensiones o fechas.', 'invalid');
  return new AnalyticsApiError(`YouTube Analytics respondió con HTTP ${status}.`, 'error');
}

export async function authorizedGet(url, token, signal) {
  let response;
  try { response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', referrerPolicy: 'strict-origin', signal }); }
  catch (error) { if (error.name === 'AbortError') throw error; throw new AnalyticsApiError('No se pudo conectar con Google.', 'network'); }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw classify(response.status, `${body?.error?.status || ''} ${body?.error?.errors?.[0]?.reason || ''} ${body?.error?.message || ''}`);
  return body;
}

/** Converts a reports.query response into the internal row format; absent cells stay null. */
export function rowsFromReport(body) {
  const headers = (body.columnHeaders || []).map(h => h.name);
  return (body.rows || []).map(row => {
    const out = { metrics: {} };
    headers.forEach((name, i) => {
      const value = row[i];
      if (name === 'day') out.date = value;
      else if (name === 'video') out.videoId = value;
      else if (name === 'country') out.country = value;
      else if (API_METRICS[name]) {
        const n = typeof value === 'number' && Number.isFinite(value) ? value : null;
        out.metrics[API_METRICS[name].key] = n === null ? null : (API_METRICS[name].convert ? API_METRICS[name].convert(n) : n);
      }
    });
    return out;
  });
}

export function metricKeys(body) {
  return (body.columnHeaders || []).map(h => API_METRICS[h.name]?.key).filter(Boolean);
}

/** Fetches totals + daily series + per-video table for a period and returns two datasets for the analytics view. */
export async function fetchOwnReports({ token, startDate, endDate, signal, getJson = authorizedGet }) {
  const fetchedAt = new Date().toISOString();
  const [totalsBody, dailyBody, videoBody, channelBody] = await Promise.all([
    getJson(buildReportUrl({ startDate, endDate }), token, signal),
    getJson(buildReportUrl({ startDate, endDate, dimension: 'day' }), token, signal),
    getJson(buildReportUrl({ startDate, endDate, dimension: 'video' }), token, signal),
    getJson(new URL(`${DATA}channels?part=snippet&mine=true`), token, signal)
  ]);
  const channel = channelBody.items?.[0];
  const channelLabel = channel ? `${channel.snippet?.title || ''} (${channel.id})` : '';
  const totals = rowsFromReport(totalsBody)[0]?.metrics || null;
  const videos = rowsFromReport(videoBody);
  const ids = videos.map(v => v.videoId).filter(Boolean);
  for (let i = 0; i < ids.length; i += 50) {
    const titles = await getJson(new URL(`${DATA}videos?part=snippet&id=${ids.slice(i, i + 50).join(',')}`), token, signal);
    for (const item of titles.items || []) {
      const v = videos.find(x => x.videoId === item.id);
      if (v) { v.title = item.snippet?.title?.slice(0, 300); v.publishedAt = item.snippet?.publishedAt?.slice(0, 10); }
    }
  }
  const base = { source: 'youtube-analytics-api', channelLabel, importedAt: fetchedAt, periodStart: startDate, periodEnd: endDate, totals, recognized: [] };
  // Audience geography is optional: if Google rejects this report, the other reports are still returned.
  let country = { ...base, id: `api-country-${startDate}-${endDate}`, title: `Audiencia por país ${startDate} a ${endDate}`, reportType: 'country', metrics: [], countries: [], videos: [], days: [] };
  try {
    const body = await getJson(buildReportUrl({ startDate, endDate, dimension: 'country', metrics: ['views', 'estimatedMinutesWatched'] }), token, signal);
    country = { ...country, metrics: metricKeys(body), countries: rowsFromReport(body).filter(r => /^[A-Z]{2}$/.test(r.country || '')).map(r => ({ country: r.country, metrics: r.metrics }))
      .sort((a, b) => (b.metrics.views ?? -1) - (a.metrics.views ?? -1)).slice(0, 300) };
  } catch (error) {
    if (error.name === 'AbortError' || error.category === 'auth') throw error;
    country.unavailable = error.message;
  }
  return [
    { ...base, id: `api-daily-${startDate}-${endDate}`, title: `Serie diaria ${startDate} a ${endDate}`, reportType: 'daily', metrics: metricKeys(dailyBody), days: rowsFromReport(dailyBody).filter(d => ISO.test(d.date || '')), videos: [] },
    { ...base, id: `api-video-${startDate}-${endDate}`, title: `Publicaciones ${startDate} a ${endDate}`, reportType: 'video', metrics: metricKeys(videoBody), videos, days: [] },
    country
  ];
}

/** Saved API reports older than the retention window must be deleted (developer policies, 30 days). */
export function expiredApiRecords(records, now = Date.now()) {
  return records.filter(r => r.source === 'youtube-analytics-api' && now - Date.parse(r.importedAt) > API_RETENTION_DAYS * 86400000);
}

let gisLoading;
export function loadGis(doc = document) {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve(globalThis.google.accounts.oauth2);
  if (gisLoading) return gisLoading;
  gisLoading = new Promise((resolve, reject) => {
    const script = doc.createElement('script');
    script.src = GIS_SRC; script.async = true;
    script.onload = () => globalThis.google?.accounts?.oauth2 ? resolve(globalThis.google.accounts.oauth2) : reject(new Error('Google Identity Services no se inicializó.'));
    script.onerror = () => { gisLoading = null; reject(new Error('No se pudo cargar Google Identity Services (red o bloqueador).')); };
    doc.head.append(script);
  });
  return gisLoading;
}

export function validClientId(value) {
  return /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(String(value || '').trim());
}
