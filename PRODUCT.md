# VideoScope — producto (revisado 2026-12-04)

> **VideoScope ayuda a descubrir oportunidades en YouTube, comprender qué ocurre en un nicho y tomar decisiones de contenido con evidencia verificable.**

Producto de SP Technologies para creadores y medios. TeleTreinta es uno de sus usuarios; que su canal aún no tenga videos no reduce el alcance.

## Alcance del primer lanzamiento (v1.0): cinco bloques
| Bloque | Recorrido | Estado en `security-hardening` |
| --- | --- | --- |
| 1. Explorador y canales de referencia | Búsqueda por tema y resolución exacta de canales; filtros enviados a la API; paginación; errores y cuota; referencias agrupadas con notas; subidas; comparación dentro del canal | Implementado y probado con API simulada |
| 2. Analítica del canal propio | CSV de Studio (tabla por video y series diarias) con mapeo manual y opciones de interpretación; OAuth + YouTube Analytics API; totales, comparación, gráfico, borrado, respaldo | Implementado; probado con fixtures y GIS/API simulados. Pendiente: exportación real y cliente OAuth del propietario |
| 3. Temas y oportunidades | Tema → términos → ejemplos → canales → evidencias → oportunidad → propuesta, con resumen explicable | Implementado y probado |
| 4. Títulos y miniaturas | Variantes con criterios editoriales explicados, hipótesis, IA local opcional, compositor de miniaturas con imágenes propias, vistas previas, legibilidad, exportación, alternativas y resultados | Implementado y probado |
| 5. Decisiones y seguimiento | Hallazgo → decisión → tarea en el estudio → publicación → revisión con datos propios | Implementado y probado |

Organización editorial (estudio, notas, RSS, escaleta, biblioteca) sigue operativa como soporte. **Pausado:** nuevas ampliaciones de biblioteca documental general, teleprompter, gestión administrativa y radar RSS.

## Contrato de datos
Cada dato indica fuente, momento de consulta, alcance y tipo: **oficial** (YouTube), **cálculo propio** (método visible), **valoración editorial** (tuya) o **sugerencia de IA** (no evaluada). Estados distintos: **sin dato** (celda vacía/ausente), **cero**, **no calculable** (falta denominador o cobertura), **no implementado**, **requiere autorización**, **no permitido**.

Prohibido: inventar volumen de búsqueda, competencia, tendencias, ingresos, CTR o viralidad; presentar `totalResults` como demanda; presentar vistas/antigüedad como crecimiento; tratar una página de resultados como todo YouTube; convertir una sugerencia de IA en métrica; presentar una comparación manual de miniaturas como prueba A/B.

### Métodos propios
- **Términos frecuentes:** palabras y bigramas que aparecen en ≥2 títulos de la página consultada; se muestra «n/N títulos». No mide búsquedas.
- **Comparación dentro del canal:** vistas acumuladas del video / mediana de los demás videos del mismo canal en la página, mismo formato (≤3 min / >3 min), ≥14 días publicados; con <8 pares → «sin datos suficientes». Se calcula en memoria y no se almacena.
- **Totales de informes propios:** fila Total de Studio o consulta sin dimensiones de la API cuando existen; si no, suma de recuentos completos y medias ponderadas por su denominador (CTR por impresiones, duración media por **visualizaciones interesadas**); «usuarios únicos» y «% medio visto» no se agregan.
- **Comparación de periodos:** exige periodos indicados y no solapados; avisa de duraciones distintas, cobertura diaria incompleta, canales distintos y métricas presentes en un solo informe; los porcentajes cambian en puntos porcentuales.
- **Criterios de título y miniatura:** longitud, término principal al inicio, mayúsculas, puntuación, expresiones de promesa arriesgada, confirmación manual de cumplimiento; texto a tamaño de miniatura pequeña y contraste WCAG. Explican; no predicen.

## Superar a vidIQ: matriz de tareas
Fuentes vidIQ (oficiales, 2026-12-04): [vidiq.com](https://vidiq.com/), [Features & Credits by Plan](https://support.vidiq.com/en/articles/13928456-features-credits-by-plan), [vidIQ MCP](https://vidiq.com/mcp/).

| Necesidad | vidIQ (según sus fuentes) | VideoScope | Brecha restante | Prueba de aceptación |
| --- | --- | --- | --- | --- |
| Encontrar un tema | Keywords con «volumen» y «competencia» propios, ideas diarias IA | Investigación de temas con términos de muestra, ejemplos, evidencias y resumen de huecos | Sin señal de demanda (no hay fuente oficial) | E2E `journey.spec.js` |
| Canales y videos relevantes | Búsqueda, Most Viewed | Explorador con filtros de API, canales exactos, subidas | Sin búsqueda por categoría | `explorer.spec.js` |
| Seguir competidores | Seguimiento y outliers | Referencias por grupo, actualización manual fechada, comparación dentro del canal | Sin histórico ni alertas desatendidas | `explorer.spec.js`, `research.test.js` |
| Explicar un resultado | Puntuaciones propias | Procedencia, método, muestra y cobertura visibles | — | `explorer.test.js` |
| Títulos y miniaturas | Generadores IA | Criterios explicados, compositor local, IA local opcional | Sin modelo en la nube integrado | `journey.spec.js` |
| Evaluar mis publicaciones | Conexión del canal | CSV de Studio + OAuth/Analytics | Formato CSV no contrastado con exportación real; verificación de Google para uso público | `own-analytics.spec.js`, `oauth.spec.js` |
| Observación → acción | Ideas diarias | Decisiones con evidencias, tarea, publicación y revisión con datos propios | Sin recordatorios con la app cerrada | `journey.spec.js` |

Ventajas verificables: origen y método de cada cifra, cuota observada, sin cuenta ni servidor, datos en el dispositivo, respaldo portable, coste cero de infraestructura. No se declara superioridad global.

## Políticas y capacidades (fuentes oficiales consultadas 2026-12-04)
- [Cuota Data API](https://developers.google.com/youtube/data/determine_quota_cost): `search.list` con cupo propio (100 llamadas/día, 1 por llamada); resto 10.000 unidades/día. Se muestran sólo solicitudes observadas.
- [Developer Policies](https://developers.google.com/youtube/terms/developer-policies): datos de API almacenados deben actualizarse o borrarse en 30 días; al revocar, revocar el token y borrar los datos autorizados (≤7 días). Decisiones de esta versión: estadísticas públicas no se persisten; informes de Analytics se guardan sólo a petición y se purgan a los 30 días y al desconectar.
- [Analytics reports.query](https://developers.google.com/youtube/analytics/reference/reports/query) y [métricas](https://developers.google.com/youtube/analytics/metrics): `ids=channel==MINE`; la página exige `youtube.readonly`; dimensiones `day` (omite los días más recientes) y `video`.
- OAuth: [modelo de token de Google Identity Services](https://developers.google.com/identity/oauth2/web/guides/use-token-model) (el flujo implícito por redirección está desaconsejado para SPA). Scopes sensibles → verificación de Google para usuarios fuera de la lista de prueba. Configuración: [GOOGLE_CLOUD_SETUP.md](GOOGLE_CLOUD_SETUP.md).
- [Métricas derivadas](https://developers.google.com/youtube/terms/derived-metrics-policy): los cálculos propios se identifican como tales y no se presentan como datos de YouTube.

## Formato de exportación de Studio: evidencia
| Nivel | Estado | Evidencia |
| --- | --- | --- |
| Comportamiento del importador | Comprobado con fixtures sintéticos (sólo en `tests/`) | Separadores, decimales, fechas, unidades, Total, ausentes, mapeo manual, series diarias, filas por video y día |
| «Table data.csv» | Corroborado por fuente secundaria, **no contrastado con exportación real** | freeCodeCamp, A. R. Suleiman, 26-03-2025: columnas Content, Video title, Video publish time, Duration, Views, Watch time (hours), Subscribers, Average view duration, Impressions, Impressions click-through rate (%); primera fila Total; ZIP con Table data, Chart data y Totals. Sin archivo publicado ni licencia de datos: sólo se usan nombres de columnas. |
| «Chart data.csv», «Totals.csv» | No contrastado | Importables como series; las filas por video y día se agregan por fecha sólo para recuentos |
| Datos de una cuenta | No disponibles | Canal sin publicaciones: la API devuelve informes vacíos, mostrados como tales |
