// Feature status, kept explicit so the UI and docs do not drift.
// Not implemented: stored histories of public statistics of other channels, sentiment analysis, scores.
export const ADVANCED_YOUTUBE_ANALYTICS_ENABLED = false;
// Implemented (OAuth + YouTube Analytics API). Works for test users of the owner's Google Cloud project;
// opening it to any user requires Google's app verification for sensitive scopes.
export const YOUTUBE_ANALYTICS_OWN_CHANNELS_ENABLED = true;

export function advancedYouTubeStatus() {
  return {
    enabled: ADVANCED_YOUTUBE_ANALYTICS_ENABLED,
    reason: 'Históricos almacenados de estadísticas públicas de otros canales, sentimiento y puntuaciones: no implementados. Requerirían caducidad de 30 días y cumplir la política de métricas derivadas.'
  };
}

export function ownChannelAnalyticsStatus() {
  return {
    enabled: YOUTUBE_ANALYTICS_OWN_CHANNELS_ENABLED,
    reason: 'Implementado con OAuth de sólo lectura. Requiere un ID de cliente del proyecto de Google Cloud; para usuarios fuera de la lista de prueba, verificación de la app por Google.'
  };
}
