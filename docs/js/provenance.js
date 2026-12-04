// Data contract helpers: every figure shown must say where it came from, when, and what it does NOT mean.

export const DISPLAY_TIME_ZONE = 'America/Bogota';

export function formatDateTime(value, timeZone = DISPLAY_TIME_ZONE) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'fecha desconocida';
  return `${new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(d)} (${timeZone})`;
}

export function formatDate(value, timeZone = DISPLAY_TIME_ZONE) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return 'Fecha no disponible';
  return new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeZone }).format(d);
}

/** Requests observed locally, by quota bucket. Never presents remaining or effective project quota. */
export function describeQuota(quota = {}) {
  const parts = [];
  if (quota.search) parts.push(`${quota.search} llamada${quota.search === 1 ? '' : 's'} a search.list (cupo propio de search.list; por defecto 100 llamadas/día)`);
  if (quota.general) parts.push(`${quota.general} unidad${quota.general === 1 ? '' : 'es'} del cupo general (por defecto 10.000/día)`);
  const used = parts.length ? parts.join(' y ') : 'ninguna solicitud con coste';
  return `Solicitudes observadas en este navegador: ${used}. No es el consumo efectivo del proyecto ni la cuota restante: consúltalos en Google Cloud (se reinicia a medianoche, hora del Pacífico).`;
}

const ORDER_LABEL = { relevance: 'relevancia', date: 'fecha', viewCount: 'vistas', rating: 'valoración', title: 'título' };

export function describeApiFilters(apiFilters = {}) {
  const parts = [];
  if (apiFilters.publishedAfter) parts.push(`publicado desde ${formatDateTime(apiFilters.publishedAfter)}`);
  if (apiFilters.publishedBefore) parts.push(`publicado hasta ${formatDateTime(apiFilters.publishedBefore)}`);
  if (apiFilters.videoDuration) parts.push(`duración ${apiFilters.videoDuration}`);
  if (apiFilters.order) parts.push(`orden por ${ORDER_LABEL[apiFilters.order] || apiFilters.order}`);
  if (apiFilters.regionCode) parts.push(`resultados para la región ${apiFilters.regionCode} (videos visibles allí; no es el país de origen del canal)`);
  if (apiFilters.relevanceLanguage) parts.push(`idioma preferente ${apiFilters.relevanceLanguage} (prioriza, no excluye otros idiomas)`);
  return parts;
}

/** One line for the collapsed provenance summary of a results page; the full detail is describeResultMeta. */
export function summarizeResultMeta(meta, { pageIndex = 0, pageSize = 0 } = {}) {
  if (!meta) return '';
  const scope = meta.scope === 'search'
    ? (String(meta.source || '').includes('channels.list') ? 'búsqueda de canales' : 'videos por tema')
    : ({ uploads: 'subidas de un canal', exact: 'canal exacto' }[meta.scope] || 'consulta');
  const parts = [`Datos oficiales de YouTube · ${scope}`, `consultados ${formatDateTime(meta.fetchedAt)}`, `página ${pageIndex + 1}`];
  if (pageSize) parts.push(`${pageSize} elemento(s)`);
  return parts.join(' · ');
}

export function describeResultMeta(meta, { pageIndex = 0, pageSize = 0 } = {}) {
  if (!meta) return [];
  const lines = [];
  lines.push(`Fuente: YouTube Data API v3 (${meta.source}) · consultado ${formatDateTime(meta.fetchedAt)}.`);
  lines.push(describeQuota(meta.quota));
  if (meta.scope === 'search') {
    lines.push(`Alcance: página ${pageIndex + 1}, ${pageSize} elementos de los resultados que YouTube decidió devolver. No es una muestra completa ni representativa de YouTube.`);
    if (meta.totalResults !== null && meta.totalResults !== undefined) {
      lines.push(`YouTube indica ≈${Number(meta.totalResults).toLocaleString('es-CO')} resultados (valor aproximado y con tope). No equivale a búsquedas realizadas por usuarios ni mide demanda.`);
    }
    const filters = describeApiFilters(meta.apiFilters);
    lines.push(filters.length ? `Filtros aplicados por YouTube a todo el conjunto: ${filters.join(', ')}.` : 'Sin filtros del lado de YouTube.');
  } else if (meta.scope === 'uploads') {
    lines.push('La «comparación en el canal» de cada tarjeta es un cálculo propio: vistas acumuladas frente a la mediana de videos del mismo canal, mismo formato y ≥14 días, dentro de esta página; con menos de 8 pares no se calcula.');
    if (meta.channel) lines.push(`Alcance: subidas públicas de «${meta.channel.title || meta.channel.id}», página ${pageIndex + 1}, de la más reciente a la más antigua.`);
  } else if (meta.scope === 'exact') {
    lines.push('Alcance: resolución exacta de un canal por @handle, ID o URL (sin búsqueda aproximada).');
  }
  if (meta.listed === 0) lines.push('YouTube no listó elementos en esta página.');
  if (meta.unavailable > 0) lines.push(`${meta.unavailable} elementos listados no devolvieron detalles (privados, eliminados o restringidos) y se omiten.`);
  lines.push('Las vistas, «me gusta» y comentarios son acumulados desde la publicación; no indican crecimiento reciente.');
  return lines;
}
