// Data contract helpers: every figure shown must say where it came from, when, and what it does NOT mean.

const ORDER_LABEL = { relevance: 'relevancia', date: 'fecha', viewCount: 'vistas', rating: 'valoración', title: 'título' };

export function describeApiFilters(apiFilters = {}) {
  const parts = [];
  if (apiFilters.publishedAfter) parts.push(`publicado desde ${apiFilters.publishedAfter.slice(0, 10)}`);
  if (apiFilters.publishedBefore) parts.push(`publicado hasta ${apiFilters.publishedBefore.slice(0, 10)}`);
  if (apiFilters.videoDuration) parts.push(`duración ${apiFilters.videoDuration}`);
  if (apiFilters.order) parts.push(`orden por ${ORDER_LABEL[apiFilters.order] || apiFilters.order}`);
  if (apiFilters.regionCode) parts.push(`región ${apiFilters.regionCode}`);
  if (apiFilters.relevanceLanguage) parts.push(`idioma preferente ${apiFilters.relevanceLanguage}`);
  return parts;
}

export function describeResultMeta(meta, { pageIndex = 0, pageSize = 0 } = {}) {
  if (!meta) return [];
  const lines = [];
  const when = new Date(meta.fetchedAt);
  lines.push(`Fuente: YouTube Data API v3 (${meta.source}) · consultado ${Number.isNaN(when.getTime()) ? 'en fecha desconocida' : when.toLocaleString('es-CO')} · ${meta.quotaUnits} unidades de cuota estimadas para esta página.`);
  if (meta.scope === 'search') {
    lines.push(`Alcance: página ${pageIndex + 1}, ${pageSize} elementos de los resultados que YouTube decidió devolver. No es una muestra completa ni representativa de YouTube.`);
    if (meta.totalResults !== null && meta.totalResults !== undefined) {
      lines.push(`YouTube indica ≈${Number(meta.totalResults).toLocaleString('es-CO')} resultados (valor aproximado y con tope). No equivale a búsquedas realizadas por usuarios ni mide demanda.`);
    }
    const filters = describeApiFilters(meta.apiFilters);
    lines.push(filters.length ? `Filtros aplicados por YouTube a todo el conjunto: ${filters.join(', ')}.` : 'Sin filtros del lado de YouTube.');
  } else if (meta.scope === 'uploads') {
    if (meta.channel) lines.push(`Alcance: subidas públicas de «${meta.channel.title || meta.channel.id}», página ${pageIndex + 1}, de la más reciente a la más antigua.`);
  } else if (meta.scope === 'exact') {
    lines.push('Alcance: resolución exacta de un canal por @handle, ID o URL (sin búsqueda aproximada).');
  }
  if (meta.unavailable > 0) lines.push(`${meta.unavailable} elementos listados no devolvieron detalles (privados, eliminados o restringidos) y se omiten.`);
  lines.push('Las vistas, «me gusta» y comentarios son acumulados desde la publicación; no indican crecimiento reciente.');
  return lines;
}
