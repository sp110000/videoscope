# VideoScope — producto (revisado 2026-12-04, versión 0.7.0)

> **VideoScope es un sistema operativo de inteligencia y crecimiento para creadores de video.** Une la investigación de YouTube, los datos propios del canal, la preparación del contenido y las decisiones editoriales en un modelo de objetos enlazados. Cada recomendación muestra su evidencia, su incertidumbre y cuándo debe revisarse.

## Misión y usuarios
- **Misión:** ayudar a un creador a decidir qué publicar y a aprender de cada publicación con evidencia verificable, sin inventar métricas ni prometer resultados.
- **Usuarios:**
  - creadores individuales y medios pequeños (TeleTreinta es uno de ellos);
  - equipos editoriales que necesitan trazabilidad de sus decisiones.
- **Canal sin publicaciones:** el producto funciona desde el día cero. Los pasos que dependen de resultados quedan preparados y dicen qué información falta.

## Visión final: la Tierra como centro
Por decisión del propietario (2026-12-04), la aplicación final se parecerá a Google Earth: toda la app gira en torno al globo. Se selecciona una región y se hace inteligencia sobre ella para decidir cómo llegar a sus pantallas. No se elimina ninguna funcionalidad ni interfaz existente: pasan a ser paneles y capas alrededor del globo. Se toma la experiencia como inspiración, no la marca, los iconos ni las imágenes. Detalle, condiciones, límites y tareas 13–18 en [ROADMAP.md](ROADMAP.md#visión-de-la-aplicación-final-la-tierra-como-centro-decidida-por-el-propietario-2026-12-04).

## Principios
- **Ontología:** perfil, objetivos, investigaciones, observaciones, decisiones, proyectos, tareas, informes y recomendaciones son objetos tipados con enlaces y procedencia. Ver [ONTOLOGY.md](ONTOLOGY.md).
- **Acciones:** los cambios pasan por acciones con criterios, confirmación de las acciones sensibles (borrar, restaurar un respaldo) y registro de auditoría. Desde la 0.8.0 no queda ningún módulo que escriba sin anotación: estudio, redacción, bitácora, canales de referencia, investigación, decisiones, laboratorio e importaciones de analítica. La caducidad de los informes de la API se anota con el actor «sistema». Ver [ACTIONS.md](ACTIONS.md).
- **IA con herramientas y aprobación humana:**
  - el analista sólo cita resultados de herramientas reales;
  - propone y no ejecuta;
  - funciona sin IA.

  Ver [AI_PROVIDERS.md](AI_PROVIDERS.md).
- **Señales de monetización (0.8.2):** qué promociona un canal de referencia según sus datos públicos, con el video de cada señal; nunca ingresos ni puntuación. Ver [ROADMAP.md](ROADMAP.md) (tarea 12).
- **Local-first:** datos en el dispositivo, respaldo portable (cifrado con frase de contraseña si se elige, desde la 0.8.0), sin backend obligatorio ni pagos. Ver [ARCHITECTURE.md](ARCHITECTURE.md).
- **Clave de YouTube:** por defecto sólo vive en la sesión. Recordarla en el dispositivo es opcional y se activa por casilla; se guarda en `localStorage` sin cifrado, porque cifrarla con una clave guardada al lado no protegería nada. Nunca va en la URL, en los respaldos ni en los registros, y sólo se envía a la API de YouTube. Ver [SECURITY.md](SECURITY.md).

Estos principios se inspiran en ideas de ingeniería de plataformas de ontología y decisiones. No se copia la marca, la interfaz ni el código de ningún tercero.

## Los siete motores
| Motor | Qué hace | Vista | Estado en `security-hardening` |
| --- | --- | --- | --- |
| 1. Descubrimiento | Búsqueda por tema con filtros enviados a la API, paginación atómica, procedencia (plegada, a un clic) y cuota observada; tarjetas con acciones visibles para investigar, comparar en el canal y guardar el canal; barra de investigación activa que lleva a la decisión; investigación de temas (términos de muestra, ejemplos, evidencias a favor y en contra, oportunidad, propuesta) | Descubrir, Investigación | Implementado; probado con API simulada |
| 2. Competencia | Canales de referencia por grupo con notas, subidas, comparación dentro del canal (mediana del mismo formato); estructura de los títulos recientes (longitud, patrones y términos por canal, método visible, en memoria) y posición de un título propio frente a ella, también en el Laboratorio | Canales, Laboratorio | Implementado; probado con API simulada |
| 3. Analítica del canal | CSV de Studio (tabla, serie por contenido y serie del canal, exportación completa con comprobación cruzada, mapeo manual) y OAuth con YouTube Analytics API; totales con método, comparación de periodos válida, gráfico | Analítica | Implementado; probado con fixtures y GIS simulado. Estructura coherente con una muestra pública sin licencia (revisada en local). **Sin contrastar con una exportación original ni con un canal conectado** |
| 4. Laboratorio de contenido | Títulos (manuales, plantillas por reglas, IA local opcional) con criterios explicados; compositor de miniaturas; revisión de guion; lista previa a la publicación | Laboratorio | Implementado y probado |
| 5. Crecimiento | Perfil del canal y objetivos con progreso medible; asesor por reglas con evidencia, inferencia, incertidumbre, acción, métrica y fecha de revisión | Crecimiento, Resumen | Implementado (reglas v1) y probado |
| 6. Decisiones | Pregunta, opciones, evidencia, incertidumbres, opción elegida, razón, responsable, seguimiento, resultado esperado y observado; conversión en proyecto con tareas | Decisiones | Implementado y probado |
| 7. Analista | Preguntas en lenguaje natural respondidas con herramientas autorizadas, citas verificadas y propuestas que requieren aprobación; Ollama, LM Studio o sin IA | Analista | Implementado; probado con modelo simulado. Vierordt no disponible (ver AI_PROVIDERS.md) |

Además:
- **Grafo de inteligencia:** muestra cualquier objeto con sus enlaces de entrada y salida y su contexto de tres saltos.
- **Inteligencia geográfica:** globo 3D y mapa 2D para operar el sistema por lugares, sincronizados con el grafo y el centro de mando. Usan los mismos objetos y las mismas acciones. Sólo se dibujan relaciones con fuente, tipo, fecha, certeza y evidencia. Ver [GEO.md](GEO.md).
- **Centro de mando:** pantalla inicial con la selección actual y su contexto, decisiones abiertas, tareas próximas y acciones recientes.
- **Espacio de trabajo:** estudio, notas, radar RSS y respaldo. Sigue operativo como soporte y **sin nuevas ampliaciones**: biblioteca documental general, teleprompter, gestión administrativa y radar.

## Recorrido de aceptación
`tests/browser/acceptance.spec.js` ejecuta los 16 pasos de la directiva con datos sintéticos de prueba:
1. Perfil y objetivos.
2. Investigación de un nicho.
3. Exploración de videos y canales.
4. Investigación guardada con fuentes.
5. Observaciones.
6. Hipótesis de oportunidad.
7. Propuestas de título.
8. Miniaturas.
9. Revisión de guion.
10. Decisión.
11. Proyecto con tareas.
12. Preparación de la publicación.
13. Importación de estadísticas.
14. Comparación válida.
15. Recomendación basada en resultados.
16. Revisión de la decisión.

El recorrido no exige contenido ficticio en el producto. Sin publicaciones, el asesor y el centro de mando indican qué falta.

`tests/browser/discover.spec.js` ejecuta el paso de búsqueda a investigación y a decisión desde Descubrir: crear la investigación desde una tarjeta, añadir ejemplos, guardar el canal, comparar en el canal y registrar la decisión. Usa respuestas simuladas de la API.

`tests/browser/geo.spec.js` ejecuta el recorrido geográfico: globo → país → expediente y fuentes → investigación → evidencias y relaciones → hipótesis → decisión → proyecto. Usa datos sintéticos «[PRUEBA]», geometría real de Natural Earth y la fuente piloto real EL PAÍS Colombia. No se ha comprobado con datos reales de YouTube.

## Contrato de datos
Cada dato indica fuente, momento de consulta, alcance y tipo. La ontología v1 usa diez clases de procedencia: oficial (YouTube en vivo), autorizado (OAuth), importado (archivo del propietario), observación propia, cálculo propio (con método visible), estimación, hipótesis, sugerencia de IA (no evaluada), resultado comprobado y plan o decisión del usuario. Ver [ONTOLOGY.md](ONTOLOGY.md). Estados distintos: **sin dato** (celda vacía/ausente), **cero**, **no calculable** (falta denominador o cobertura), **no implementado**, **requiere autorización**, **no permitido**.

Prohibido: inventar volumen de búsqueda, competencia, tendencias, ingresos, CTR o viralidad; presentar `totalResults` como demanda; presentar vistas/antigüedad como crecimiento; tratar una página de resultados como todo YouTube; convertir una sugerencia de IA en métrica; presentar una comparación manual de miniaturas como prueba A/B.

Ubicaciones: nunca se asigna un lugar sin evidencia. Se distinguen el tema asociado por el usuario, el lugar mencionado, la ubicación declarada del video (campo obsoleto de YouTube), el país del canal, la disponibilidad regional, los resultados por región y la audiencia autorizada por país. Un video sobre un lugar no se presenta como grabado allí. VideoScope no pide la ubicación del usuario.

### Métodos propios
- **Términos frecuentes:** palabras y bigramas que aparecen en ≥2 títulos de la página consultada; se muestra «n/N títulos». No mide búsquedas.
- **Comparación dentro del canal:** vistas acumuladas del video / mediana de los demás videos del mismo canal en la página, mismo formato (≤3 min / >3 min), ≥14 días publicados; con <8 pares → «sin datos suficientes». Se calcula en memoria y no se almacena.
- **Totales de informes propios:** fila Total de Studio o consulta sin dimensiones de la API cuando existen; si no, suma de recuentos completos y medias ponderadas por su denominador (CTR por impresiones, duración media por **visualizaciones interesadas**); «usuarios únicos» y «% medio visto» no se agregan.
- **Comparación de periodos:** exige periodos indicados y no solapados; avisa de duraciones distintas, cobertura diaria incompleta, canales distintos y métricas presentes en un solo informe; los porcentajes cambian en puntos porcentuales.
- **Criterios de título y miniatura:** longitud, término principal al inicio, mayúsculas, puntuación, expresiones de promesa arriesgada, confirmación manual de cumplimiento; texto a tamaño de miniatura pequeña y contraste WCAG. Explican; no predicen.
- **Plantillas de título:** combinaciones por reglas del término principal, la promesa y los términos de la investigación, con origen «plantilla». No son generación ni predicción.
- **Revisión de guion:**
  - Supone 150 palabras por minuto, de modo que la apertura de 15 s son unas 38 palabras.
  - Detecta muletillas, afirmaciones que piden fuente (cifras, absolutos, superlativos) sin fuente cercana, frases repetidas (5-gramas) y la coherencia de los términos del título y la miniatura con el guion.
  - Es una ayuda editorial, no un juicio de calidad.
- **Progreso de objetivos:**
  - Las métricas de proceso (publicaciones, investigaciones, revisiones) se cuentan en los registros locales.
  - Las de resultado (vistas, suscriptores, horas) se leen sólo de **un** informe dentro del periodo del objetivo; los informes solapados nunca se suman.
  - Sin informe válido → «sin dato».
- **Asesor de crecimiento v1 (reglas):**
  - Cada recomendación indica evidencia con procedencia, inferencia, incertidumbre, acción, métrica y días hasta la revisión.
  - Las reglas de resultado comparan un video con la mediana de al menos 3 pares del mismo informe.
  - No hay puntuaciones de éxito ni garantías.

## Comparación con vidIQ
La matriz de capacidades (con fuentes oficiales de vidIQ consultadas el 2026-12-04) y el protocolo de las 8 tareas comparables están en [COMPETITIVE.md](COMPETITIVE.md).

**Ventajas comprobables hoy:**
- origen y método de cada cifra y cuota observada;
- recomendaciones con evidencia e incertidumbre;
- decisiones trazables hasta su resultado;
- analista que sólo cita herramientas reales;
- funcionamiento sin publicaciones;
- sin cuenta ni servidor, con datos en el dispositivo y respaldo portable;
- coste cero.

**Diferencias de cobertura, no de calidad:** VideoScope no tiene volumen de búsqueda, histórico de terceros ni generación de imágenes.

**No se declara «mejor que vidIQ»** hasta ejecutar y registrar las tareas comparables.

## Políticas y capacidades (fuentes oficiales consultadas 2026-12-04)
- [Cuota Data API](https://developers.google.com/youtube/data/determine_quota_cost): `search.list` con cupo propio (100 llamadas/día, 1 por llamada); resto 10.000 unidades/día. Se muestran sólo solicitudes observadas.
- [Developer Policies](https://developers.google.com/youtube/terms/developer-policies): datos de API almacenados deben actualizarse o borrarse en 30 días; al revocar, revocar el token y borrar los datos autorizados (≤7 días). Decisiones de esta versión: estadísticas públicas no se persisten; informes de Analytics se guardan sólo a petición y se purgan a los 30 días y al desconectar.
- [Analytics reports.query](https://developers.google.com/youtube/analytics/reference/reports/query) y [métricas](https://developers.google.com/youtube/analytics/metrics): `ids=channel==MINE`; la página exige `youtube.readonly`; dimensiones `day` (omite los días más recientes) y `video`.
- OAuth: [modelo de token de Google Identity Services](https://developers.google.com/identity/oauth2/web/guides/use-token-model) (el flujo implícito por redirección está desaconsejado para SPA). Scopes sensibles → verificación de Google para usuarios fuera de la lista de prueba. Configuración: [GOOGLE_CLOUD_SETUP.md](GOOGLE_CLOUD_SETUP.md).
- [Métricas derivadas](https://developers.google.com/youtube/terms/derived-metrics-policy): los cálculos propios se identifican como tales y no se presentan como datos de YouTube.

## Formato de exportación de Studio: evidencia
Estado del formato que muestra la aplicación: **coherente con una muestra pública y con documentación de terceros; sin comprobar con una exportación original**. Sólo el propietario puede cerrarlo, con `node scripts/check-studio-export.mjs "<carpeta exportada>"`. El script no envía nada, no imprime títulos y enmascara los IDs.

| Nivel | Estado | Evidencia |
| --- | --- | --- |
| Comportamiento del importador | Comprobado con fixtures sintéticos (sólo en `tests/`) | Separadores, decimales, fechas, unidades, Total, ausentes, mapeo manual, series diarias, filas por contenido y día, comprobación cruzada (`tests/fixtures/studio-export.js`) |
| Estructura de los tres archivos | **Coherente con una muestra pública; origen no verificable** | Ver «Muestra pública revisada» abajo. Sus filas no se copian al repositorio porque no tiene licencia. |
| Encabezados en español y formato de fecha | Documentado por terceros, **no contrastado** | Importador MIT `jaimebg/youtube-studio-mcp` (`src/studio/csvSchemas.ts`, «observed in a real export»), consultado el 2026-12-04. Encabezados: Contenido, Título del vídeo, Hora de publicación del vídeo, Duración, Visualizaciones, Tiempo de visualización (horas), Suscriptores, Impresiones, Porcentaje de clics de las impresiones (%), Fecha. Según esa documentación, el mes va en inglés («Apr 5, 2016») aunque los encabezados estén en español, y el periodo sólo figura en el nombre de la carpeta («Contenido AAAA-MM-DD_AAAA-MM-DD Canal»). Ya estaban entre los alias de VideoScope; no se copió código. |
| «Table data.csv» (fuente secundaria) | Corroborado, **no contrastado** | freeCodeCamp, A. R. Suleiman, 26-03-2025: mismas columnas en inglés, la fila Total primero y un ZIP con Table data, Chart data y Totals. |
| Datos de una cuenta | No disponibles | Canal sin publicaciones: la API devuelve informes vacíos, mostrados como tales |

### Muestra pública revisada (2026-12-04)
- **Fuente:** repositorio `deepthisreehanumandla/Content-Strategy-Recommender`, commit `aaacca8` del 2025-07-24, carpeta `Content Strategy Recommender/`.
- **Sin archivo de licencia.** Por eso los archivos sólo se leyeron en local y no se incluyen en VideoScope.
- **Contenido:** títulos públicos de un canal de terceros.
- **Origen:** su README dice «YouTube Studio Analytics Export» y «cleaned YouTube data with no personal information».
- **Qué no se puede comprobar:** si es una exportación original, ni si se modificó, porque no tiene metadatos.

**Estructura observada**
- UTF-8 sin BOM, saltos LF, coma como separador, decimales con punto y sin separador de miles.
- **Table data:**
  - 76 líneas: encabezado, fila `Total` y 74 videos;
  - columnas `Content, Video title, Video publish time, Duration, Views, Watch time (hours), Subscribers, Impressions, Impressions click-through rate (%)`;
  - fecha de publicación «Mar 18, 2025» y duración en segundos enteros;
  - dos IDs que empiezan por «-» llevan un espacio delante. Según la documentación de terceros, es el escape contra fórmulas de las hojas de cálculo.
- **Chart data:**
  - columnas `Date, Content, Video title, Video publish time, Duration, Views`;
  - 5 contenidos × 90 días (2025-02-27 a 2025-05-27), que son los 5 de más vistas en la tabla;
  - 165 filas valen 0 antes de la publicación.
- **Totals:** columnas `Date, Views`, con 90 días consecutivos.

**Coherencia comprobada**
- Coincide:
  - la suma de Totals (265 246) con la fila Total de la tabla;
  - la suma diaria de cada contenido de Chart data con su fila de la tabla.
- No coincide (y no es un error):
  - las filas de la tabla suman menos que Total (vistas 248 829, impresiones 299 475 frente a 301 043);
  - los suscriptores netos de las filas (208) superan el Total (184);
  - el CTR ponderado por impresiones da 10,14 % frente a 10,12 %.
- 14 videos tienen menos impresiones que vistas (contenidos cortos).

**Conclusión**
- Es coherente con una exportación de Studio en modo avanzado (inglés, 90 días) y declarada como «limpia».
- No permite declarar el formato validado contra una exportación original.

**Cambios del importador derivados de esta revisión** (`docs/js/analytics.js`)
- El tipo de archivo se deduce de las columnas: tabla, serie por contenido o serie del canal.
- Una serie por contenido sólo suma sus contenidos, que en la muestra eran el 61,4 % de las vistas del canal. Por eso ya no se presenta como total del canal ni se compara con él.
- Las fechas «MMM D, YYYY» se interpretan sin `Date.parse`. Las de publicación de las series diarias usan su propio formato.
- La tabla muestra cuánto suman sus filas frente a la fila Total. El periodo sigue saliendo de la fila Total.
- Se pueden importar a la vez los archivos de una exportación:
  - el periodo se deduce de las series;
  - se comprueba si las cifras coinciden entre archivos;
  - una coincidencia no prueba que el archivo sea original.
