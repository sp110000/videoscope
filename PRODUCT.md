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
| Evaluar publicaciones propias | Analítica vía conexión de canal | Importación local de «Table data.csv» de Studio: vista previa, totales oficiales o cálculo válido, comparación de periodos (formato sin comprobar con archivo real) | Sin OAuth, sin series diarias, sin audiencia/retención | YouTube Analytics API + OAuth `yt-analytics.readonly`, o import de CSV exportado de YouTube Studio | Bloque 3: importar CSV oficial primero (sin backend ni verificación OAuth) | Comparar dos periodos de un CSV real; métricas sólo las presentes en el archivo |
| Convertir una observación en acción | Ideas diarias | Notas de investigación y notas por canal de referencia | Sin vínculo hallazgo→decisión→resultado | Local | Registro de decisiones con fecha de revisión | Una decisión registrada vuelve a aparecer en su fecha de revisión |

Ventajas ya verificables: procedencia por consulta, cuota consumida visible, ningún dato derivado presentado como oficial, funcionamiento local sin cuenta y sin servidor, respaldo JSON portable. Brechas mayores: demanda de búsqueda, histórico/alertas, analítica propia, títulos/miniaturas.

## Contrato de datos

Todo dato en pantalla debe indicar: fuente, momento de consulta, alcance/cobertura, tipo (**oficial**, **cálculo propio**, **estimación**, **valoración editorial**), método si aplica y limitaciones.

Reglas: no inventar volumen de búsqueda, competencia, tendencias, ingresos, CTR ni viralidad; `pageInfo.totalResults` no es demanda; vistas acumuladas / edad no es velocidad reciente; una página de resultados no representa YouTube; una recomendación de IA no es una métrica.

Estados distintos: **no implementado**, **sin datos suficientes**, **requiere autorización** (OAuth del propietario), **no permitido** (política).

Implementación: `docs/js/provenance.js` genera el panel de procedencia; `docs/js/youtube.js` devuelve `meta` (endpoint, `fetchedAt`, unidades de cuota, alcance, filtros aplicados por YouTube, elementos no disponibles). Pruebas en `tests/explorer.test.js` verifican las advertencias y la ausencia de términos de métricas inventadas.

## Capacidades y políticas (fuentes oficiales)

- [YouTube Data API v3](https://developers.google.com/youtube/v3/docs). Cuota según [determine_quota_cost](https://developers.google.com/youtube/data/determine_quota_cost) (consultada 2026-12-04): `search.list` tiene **cupo propio** (por defecto 100 llamadas/día, 1 por llamada); `channels/videos/playlistItems.list` cuestan 1 unidad del **cupo general** (10.000 unidades/día por defecto). Cada página adicional vuelve a costar. Reinicio a medianoche, hora del Pacífico. VideoScope muestra sólo las **solicitudes observadas en el navegador** por cupo; no conoce ni muestra el consumo efectivo del proyecto ni la cuota restante (ver Google Cloud).
- Filtros: `regionCode` = videos visibles en esa región (no es el país de origen del canal; `snippet.country` de un canal es otra cosa, declarada por el propietario); `relevanceLanguage` = idioma preferente, prioriza pero no excluye. Fechas del filtro y de las tarjetas en America/Bogota, convertidas a instantes UTC para la API.

### Condiciones de la política (lo que dice la fuente)
- [Developer Policies](https://developers.google.com/youtube/terms/developer-policies): los datos de API almacenados deben actualizarse o eliminarse en un plazo razonable (máximo 30 días en la política vigente consultada); hay reglas específicas para datos de usuarios autorizados y para estadísticas. Almacenar con actualización y método documentado **no está prohibido en general**.

### Decisión de esta versión (no es una exigencia de la política)
- Los canales de referencia persisten sólo el ID y las notas propias; las estadísticas viven en memoria hasta recargar. Se elige así para no implementar todavía la caducidad/actualización obligatoria. Un histórico de instantáneas es posible en una versión posterior, con caducidad de 30 días y método documentado.
- [Derived metrics policy](https://developers.google.com/youtube/terms/derived-metrics-policy): las métricas derivadas exigen identificarse como tales y cumplir requisitos. Los outliers/históricos se implementarán documentando el método y se revisarán contra esta política antes de publicarlos. No es una prohibición general de análisis.
- [YouTube Analytics API](https://developers.google.com/youtube/analytics) — requiere OAuth del propietario del canal; datos privados de competidores: **no permitido/inexistente**.
- Los acuerdos o permisos de vidIQ no se transfieren a VideoScope.

## Analítica del canal propio (bloque 3, versión CSV)
- Fuente: archivo exportado por el propietario en YouTube Studio (Analytics → Modo avanzado → Exportar → CSV → «Table data.csv»). Todo local; nada se envía fuera.
- Compatibilidad: encabezados inglés/español según las etiquetas de Studio; **sin comprobar con un archivo real** hasta recibir un CSV anonimizado. La interfaz lo indica en la vista previa.
- Reglas: celda vacía = sin dato (≠ 0); fila «Total» separada y usada como total oficial; sin ella, sumas sólo para recuentos completos y medias ponderadas sólo con denominador (CTR por impresiones, duración media por vistas); «usuarios únicos» y «% medio visto» no se agregan; comparación sólo entre periodos indicados y no solapados, con aviso de duraciones distintas; los porcentajes cambian en puntos porcentuales.
- Duplicados por huella SHA-256 del contenido. Borrado individual. Incluido en el respaldo JSON con validación.
- Siguiente: «Chart data.csv» (series diarias), registro decisión→resultado, y OAuth con YouTube Analytics API (`yt-analytics.readonly`) cuando se justifique la verificación de la app.

### Validación del formato de YouTube Studio: evidencia y procedencia
| Nivel | Estado | Evidencia |
| --- | --- | --- |
| Comportamiento del importador | Comprobado con pruebas sintéticas (sólo en `tests/`) | CSV con coma/punto y coma/tabulador, decimales, fechas, unidades, fila Total, ausentes, mapeo manual, series diarias y filas por video y día |
| Formato concreto «Table data.csv» | **Corroborado por fuente secundaria, no contrastado con una exportación real** | Artículo de freeCodeCamp (A. R. Suleiman, 26-03-2025): primera columna «Content», orden Video title, Video publish time, Duration, Views, Watch time (hours), Subscribers, Average view duration, Impressions, Impressions click-through rate (%); primera fila «Total»; el ZIP trae Table data.csv, Chart data.csv y Totals.csv. Sin archivo publicado ni licencia de datos: sólo se usan los nombres de columnas como hechos, no se copia ningún dato. |
| «Chart data.csv» / «Totals.csv» | No contrastado | Se admiten series con fecha y, si traen ID de contenido, se agregan por día sólo para recuentos. |
| Datos de una cuenta concreta | No disponibles | TeleTreinta aún no tiene publicaciones; la conexión OAuth devuelve informes vacíos sin inventar ceros. |

Muestra real necesaria para pasar a «contrastado»: un ZIP de exportación de Studio anonimizado (encabezados intactos, números alterados) y el idioma de la interfaz.
