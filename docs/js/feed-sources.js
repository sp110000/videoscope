// Explicit browser-visible RSS origins. Adding an origin requires a CSP review too.
export const AUTHORIZED_FEEDS = Object.freeze([
  Object.freeze({
    id: 'elpais-colombia',
    title: 'EL PAÍS Colombia',
    origin: 'https://feeds.elpais.com',
    url: 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/america-colombia/portada',
    category: 'Actualidad',
    country: 'Colombia',
    language: 'Español'
  })
]);

export function authorizedFeed(input) {
  let url;
  try { url = new URL(input); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
  return AUTHORIZED_FEEDS.find(feed => feed.origin === url.origin && feed.url === url.href) || null;
}

export function isAuthorizedFeed(input) {
  return Boolean(authorizedFeed(input));
}
