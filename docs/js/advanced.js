// Gate is intentionally closed until SP Technologies accepts the relevant YouTube policy amendment
// and completes any required API compliance audit and written authorization.
export const ADVANCED_YOUTUBE_ANALYTICS_ENABLED = false;
export const YOUTUBE_ANALYTICS_OWN_CHANNELS_ENABLED = false;

export function advancedYouTubeStatus() {
  return {
    enabled: ADVANCED_YOUTUBE_ANALYTICS_ENABLED,
    reason: 'Requiere aceptación de la enmienda de políticas de métricas derivadas y autorización escrita aplicable.'
  };
}

export function ownChannelAnalyticsStatus() {
  return {
    enabled: YOUTUBE_ANALYTICS_OWN_CHANNELS_ENABLED,
    reason: 'Integración futura; requiere OAuth, scopes mínimos, consentimiento y verificación aplicable.'
  };
}
