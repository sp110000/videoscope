# VideoScope — dirección de producto (revisada 2026-12-04)

> **VideoScope ayuda a descubrir oportunidades en YouTube, comprender qué ocurre en un nicho y tomar decisiones de contenido con evidencia verificable.**

## Prioridades

1. **Inteligencia de YouTube (principal):** explorador de videos/canales/subidas, canales de referencia y competidores, temas y oportunidades, analítica del canal propio.
2. **Preparación y optimización de contenido (segunda):** títulos, miniaturas, hipótesis y registro de pruebas.
3. **Organización editorial (soporte):** proyectos, notas, radar RSS, escaleta, biblioteca documental, IA local.

**Pausado (se mantiene operativo, sin nuevas ampliaciones):** biblioteca documental general, teleprompter, gestión administrativa, radar RSS/escaleta y cualquier herramienta editorial que no mejore la investigación o la evaluación de publicaciones.

## Qué significa «superar a vidIQ»

No se declara superioridad por número de módulos, por una puntuación propia ni porque lo afirme una IA. Se mide por tareas completas y ventajas verificables: origen de datos explícito, explicaciones comprensibles, menos pasos, rendimiento en equipos modestos, privacidad/portabilidad y costes y límites transparentes.

Fuentes de vidIQ consultadas (oficiales, 2026-12-04; posicionamiento del proveedor): [vidiq.com](https://vidiq.com/), [Features & Credits by Plan](https://support.vidiq.com/en/articles/13928456-features-credits-by-plan), [vidIQ MCP](https://vidiq.com/mcp/), [vidIQ vs OutlierKit](https://vidiq.com/compare/vidiq-vs-outlierkit/).

| Necesidad | vidIQ (según sus fuentes) | VideoScope hoy | Brecha | Datos y permisos | Implementación propuesta | Prueba de aceptación |
| --- | --- | --- | --- | --- | --- | --- |
| Encontrar un tema que merezca investigarse | Keyword research con «volumen» y «competencia» propios, keywords en alza, ideas diarias con IA | Búsqueda de videos con filtros enviados a la API (fecha, duración, orden, región, idioma) y procedencia visible | Sin sugerencias de términos ni señal de demanda | Data API (clave). Demanda real: sin fuente oficial en Data API; sugerencias de autocompletado no son medición | Bloque 4: flujo de tema→subtemas→evidencia; sugerencias de términos etiquetadas como sugerencias, nunca como volumen | El usuario documenta un tema con ≥5 ejemplos y evidencia a favor/en contra sin ver ninguna cifra de demanda inventada |
| Identificar canales y videos relevantes | Búsqueda, Most Viewed, comparadores de canal | Videos por tema, canales por nombre o exactos (@handle/ID/URL), subidas recientes, orden de la API conservado | Sin búsqueda por categoría/tema avanzado | Data API | Añadir `videoCategoryId`, `channelId` en search; guardar conjuntos de investigación | Desde un resultado de canal se llega a sus subidas y se guarda como referencia en 1 clic (E2E) |
| Seguir publicaciones de competidores | Seguimiento de competidores y outliers | Canales de referencia por grupo, actualización manual con fecha, acceso a subidas | Sin histórico ni alertas; no hay servicio desatendido | Data API; histórico propio requiere almacenar datos (límite de 30 días de la política) y revisar métricas derivadas | Bloque 2b: instantáneas ≤30 días con método documentado, sólo con la PWA abierta | Tras dos actualizaciones, se muestran ambas fechas y la diferencia etiquetada como cálculo propio |
| Explicar un resultado con evidencia | Puntuaciones propias | Panel de procedencia: fuente, hora, cuota, alcance, advertencias (totalResults ≠ demanda; acumulados ≠ crecimiento) | Sin comparación contra referencia del canal | Data API (públicos), Analytics API (propios, OAuth) | Bloque 4: outliers con referencia explícita (mediana del canal en ventana de antigüedad comparable, tamaño de muestra visible) | Cada indicador muestra referencia, n y cobertura; con n<10 se muestra «sin datos suficientes» |
| Preparar títulos y miniaturas | Generadores IA, tests | IA local experimental sin datos de YouTube | Sin herramienta específica | Ninguno (contenido propio) | Bloque 5: variantes, checklist editorial, registro de hipótesis | La herramienta separa criterios editoriales de predicciones (no hay predicción) |
| Evaluar publicaciones propias | Analítica vía conexión de canal | No implementado | Total | YouTube Analytics API + OAuth `yt-analytics.readonly`, o import de CSV exportado de YouTube Studio | Bloque 3: importar CSV oficial primero (sin backend ni verificación OAuth) | Comparar dos periodos de un CSV real; métricas sólo las presentes en el archivo |
| Convertir una observación en acción | Ideas diarias | Notas de investigación y notas por canal de referencia | Sin vínculo hallazgo→decisión→resultado | Local | Registro de decisiones con fecha de revisión | Una decisión registrada vuelve a aparecer en su fecha de revisión |

Ventajas ya verificables: procedencia por consulta, cuota consumida visible, ningún dato derivado presentado como oficial, funcionamiento local sin cuenta y sin servidor, respaldo JSON portable. Brechas mayores: demanda de búsqueda, histórico/alertas, analítica propia, títulos/miniaturas.

## Contrato de datos

Todo dato en pantalla debe indicar: fuente, momento de consulta, alcance/cobertura, tipo (**oficial**, **cálculo propio**, **estimación**, **valoración editorial**), método si aplica y limitaciones.

Reglas: no inventar volumen de búsqueda, competencia, tendencias, ingresos, CTR ni viralidad; `pageInfo.totalResults` no es demanda; vistas acumuladas / edad no es velocidad reciente; una página de resultados no representa YouTube; una recomendación de IA no es una métrica.

Estados distintos: **no implementado**, **sin datos suficientes**, **requiere autorización** (OAuth del propietario), **no permitido** (política).

Implementación: `docs/js/provenance.js` genera el panel de procedencia; `docs/js/youtube.js` devuelve `meta` (endpoint, `fetchedAt`, unidades de cuota, alcance, filtros aplicados por YouTube, elementos no disponibles). Pruebas en `tests/explorer.test.js` verifican las advertencias y la ausencia de términos de métricas inventadas.

## Capacidades y políticas (fuentes oficiales)

- [YouTube Data API v3](https://developers.google.com/youtube/v3/docs) — `search.list` (100 unidades), `channels/videos/playlistItems.list` (1 unidad) según la [calculadora de cuota](https://developers.google.com/youtube/v3/determine_quota_cost). Implementable ahora con clave del usuario.
- [Developer Policies](https://developers.google.com/youtube/terms/developer-policies): los datos de la API no deben conservarse más de 30 días sin actualizarse. Por eso los canales de referencia guardan sólo el ID y notas propias; las estadísticas viven en memoria.
- [Derived metrics policy](https://developers.google.com/youtube/terms/derived-metrics-policy): las métricas derivadas exigen identificarse como tales y cumplir requisitos. Los outliers/históricos se implementarán documentando el método y se revisarán contra esta política antes de publicarlos. No es una prohibición general de análisis.
- [YouTube Analytics API](https://developers.google.com/youtube/analytics) — requiere OAuth del propietario del canal; datos privados de competidores: **no permitido/inexistente**.
- Los acuerdos o permisos de vidIQ no se transfieren a VideoScope.
