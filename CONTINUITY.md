# Continuidad del desarrollo

## Estado inicial (2026-12-04)
- `main` = bf25aa5 (publicado en GitHub Pages). `security-hardening` = 2e810be, CI verde (tests, web, browser, security), [PR #1](https://github.com/sp110000/videoscope/pull/1) abierto sin integrar.
- Trabajo de Codex: PWA con búsqueda YouTube, radar RSS, estudio, respaldo, IA local, endurecimiento de seguridad. Desplazado hacia gestión editorial.
- Problemas confirmados en el explorador: filtros de fecha/duración aplicados sólo a la página local (no a la API); el índice de página avanzaba antes de que la consulta tuviera éxito (un fallo dejaba «Página 2» con datos de la página 1); los filtros del formulario cambiados tras la búsqueda contaminaban la paginación; texto sin @ en «subidas» producía un error engañoso sobre URL; 404/rateLimit/ipRefererBlocked sin mensaje; canal exacto inexistente sin aviso; sin procedencia, hora ni cuota; el orden de `videos.list` no se garantizaba igual al de `search.list`.

## Cambios terminados
- Explorador: filtros del conjunto enviados a `search.list` (fecha, duración, orden, región, idioma) separados de filtros de página; consulta congelada para paginar; paginación atómica; errores clasificados (cuota, autorización, no encontrado, red); panel de procedencia; orden de la API conservado; vídeos no disponibles contados.
- Canales de referencia: grupos, notas, actualización manual con fecha, subidas recientes; sólo se persisten ID y notas (política de 30 días). Incluidos en respaldo JSON.
- Documentos: PRODUCT.md (dirección, matriz vidIQ, contrato de datos, políticas), ROADMAP actualizado.
- Service worker v8 con los nuevos módulos.

## Pruebas
- `npm run test:web`: 35/35. Playwright local (Chromium preinstalado): 7/7, incluidos 2 E2E nuevos del explorador.

## Bloqueos reales
- Integración en `main`: el PR #1 requiere aprobación/merge del propietario; esta sesión sólo puede subir a `security-hardening`. Publicación en el dominio ocurre al integrar en `main` (workflow pages.yml).
- Búsqueda real con clave del propietario no verificada (sin clave en el entorno).

## Siguiente acción exacta
1. Propietario: revisar y fusionar el PR #1 → despliegue automático; verificar el dominio y que los datos locales persisten tras actualizar el SW.
2. Bloque 3: importación de CSV exportado de YouTube Studio (comparación de periodos/publicaciones) sin backend.

## Fase 2 (2026-12-04) — cierre de explorador y canales
Revisión de f579930 confirmó y se corrigieron: CI sólo ejecutaba tests/web.test.js; resolución de @handle sin consentimiento; modelo de cuota obsoleto (search.list tiene cupo propio, 1 por llamada); fechas UTC vs. presentación local; paginación oculta si videos.list omitía todos los detalles; tabla de referencias sin refrescar tras restaurar respaldo.

### Bloque 3 — analítica del canal propio (CSV)
- `docs/js/analytics.js` (núcleo puro), `docs/js/own-analytics.js` (UI), tipo `analytics-import` en IndexedDB y respaldo.
- Pruebas: unitarias en `tests/analytics.test.js`; E2E en `tests/browser/own-analytics.spec.js` (importación, duplicado, periodo faltante, comparación, borrado, restauración, cero tráfico externo).

### Bloqueos reales
- Fusión del PR #1 en `main` (publicación): requiere acción del propietario.
- Compatibilidad del CSV: requiere un «Table data.csv» real anonimizado (encabezados + 2–3 filas con números cambiados, y la fila Total).
- Búsqueda real con clave del propietario: no verificada.

### Siguiente acción exacta
1. Con el CSV real: ajustar alias/formato numérico y cambiar FORMAT_STATUS a «comprobado (fecha, idioma)».
2. Importar «Chart data.csv» para series diarias; registro de decisiones con fecha de revisión.

### Revisión de e25db9c (2026-12-04)
- Duración media: se pondera por **visualizaciones interesadas** (support.google.com/youtube/answer/12220281), no por vistas. Prioridad: fila Total de Studio; sin ella y sin esa columna → «No agregable con las columnas disponibles». La columna `engagedViews` existe en el modelo pero **sin alias de encabezado** hasta verificar la etiqueta exacta en un CSV real.
- Periodo: se distingue el periodo detectado del escrito a mano; un periodo detectado de un archivo anterior nunca se arrastra; un manual que contradice el nombre del nuevo archivo se mantiene con aviso de conflicto. Cambiar el archivo invalida la vista previa.
- Respaldo/privacidad: interfaz, privacy.html y ARCHITECTURE.md indican que el respaldo incluye canales de referencia e importaciones de Studio y excluye claves y respuestas de la API.

### Integración y verificación posterior (preparadas)
1. Propietario: fusionar el PR #1 en `main` → `pages.yml` despliega y ejecuta `playwright.production.config.js`.
2. `tests/browser/production-update.spec.js` comprueba en el dominio: caché del SW igual a la versión de `docs/sw.js`, nuevos módulos servidos y un registro IndexedDB que sobrevive a `registration.update()` + recarga.
3. Comprobación manual con un navegador que ya tenía la versión anterior: abrir el dominio, pulsar «Actualizar aplicación» y confirmar que notas/proyectos siguen ahí (la base `videoscope-local` v1 no cambia de versión; no hay migración).

### Validación del CSV real (pendiente de muestra)
Con el archivo: comprobar encabezados, separador, decimales, fila Total, periodo (nombre del archivo/zip) y valores interpretados; añadir alias verificados (incl. visualizaciones interesadas); fijar FORMAT_STATUS a «comprobado: <idioma>, <fecha>» y documentarlo en PRODUCT.md.

## Fase 3 (2026-12-04) — alcance completo de v1.0
Rectificación del propietario: el primer lanzamiento incluye los cinco bloques. HEAD inicial: fa332c0.

Commits: eed80af (importador: mapeo manual, opciones, series diarias, gráfico) · 47d37cd (OAuth GIS + YouTube Analytics) · eb33044 (filas por video y día; evidencia de formato) · 2d61c60 (temas, títulos/miniaturas, decisiones) · siguiente commit (estados de funciones, privacidad, documentación).

Decisiones técnicas:
- OAuth con modelo de token de Google Identity Services, script cargado sólo al conectar; token en memoria; scopes `yt-analytics.readonly` + `youtube.readonly`. Sin backend ni coste. CSP ampliada sólo a `accounts.google.com/gsi/*` y `youtubeanalytics.googleapis.com`; `img-src data:` para vistas previas locales.
- Informes de la API: en memoria; guardado opcional con purga a 30 días y borrado + revocación al desconectar.
- Gráficos SVG propios (sin dependencias); compositor de miniaturas con canvas.
- Sin nuevas dependencias de npm en producción.

Pruebas: `npm run test:web` 72/72; Playwright 17/17 (local, Chromium). Controles de secretos, pins y licencias: OK.

Requisitos externos:
1. Fusionar el PR #1 (propietario) → despliegue y `production-update.spec.js`.
2. Google Cloud: proyecto, APIs habilitadas, pantalla de consentimiento en Testing con usuarios de prueba, cliente OAuth web con origen `https://videoscope.historiasclinicas.net` (ver GOOGLE_CLOUD_SETUP.md). Pegar el ID en la app.
3. Exportación real anonimizada de Studio (ZIP con Table data, Chart data y Totals) para contrastar el formato.

Siguiente acción exacta: con el cliente OAuth creado, conectar el canal de TeleTreinta y confirmar respuestas reales (aunque vacías); con el ZIP real, ajustar alias y marcar el formato como contrastado.

## Fase 4 (2026-12-04): sistema de inteligencia y crecimiento (0.5.0)
**Directiva:** «Directiva maestra». HEAD inicial: f4148ad.

**Commits:**
- b8fc56a: ontología v1 e IndexedDB v2 con migración.
- 1aac9ab: crecimiento, decisiones, laboratorio, analista y vistas.
- Siguiente: documentación.

**Nota:** sustituye lo que dice la fase 2 («la base v1 no cambia de versión; no hay migración»). Ahora `videoscope-local` es la **v2**: añade el índice `refs` y rellena los registros existentes. `migration.spec.js` lo prueba en el navegador y `production-update.spec.js` comprueba la versión 2 en el dominio.

### Estado
| Motor o etapa | Estado |
| --- | --- |
| A. Ontología y acciones | Hecho |
| B. Crecimiento | Hecho (reglas v1) |
| C. Decisiones y laboratorio | Hecho |
| D. Analista | Hecho con modelo simulado; falta probarlo con un modelo local real |
| E. Vistas y grafo | Hecho; falta la auditoría de accesibilidad y móvil |
| F. Datos reales y publicación | Bloqueada (ver abajo) |

Detalle en [ROADMAP.md](ROADMAP.md).

### Decisiones técnicas
- **Acciones:** son el único camino de escritura. Desde la 0.8.0 ningún módulo distinto de `action-runner.js` escribe en IndexedDB, y una prueba lo comprueba en todos los archivos de `docs/js/`.
- **Decisión a proyecto:** el campo se llama `projectRef` para no disparar la comprobación de referencias a proyectos del respaldo.
- **Analista:** los resultados de herramientas se envían al modelo marcados como datos no confiables. Las citas que no corresponden a una llamada real se descartan y se avisa de ello. Los informes de Analytics API se excluyen cuando el proveedor es un modelo.
- **Vierordt:**
  - Se inspeccionó su repositorio en sólo lectura. Su servidor responde 403 a un `Origin` ajeno, así que el proveedor aparece como «no disponible».
  - Se documentan dos opciones: que el propietario añada el origen a una lista permitida, o un puente local.
- **Vistas:** cada sección declara `data-view`. Un hash con el ID de un elemento abre la vista que lo contiene.

### Pruebas
- `npm run test:web`: 109/109.
- Playwright local: 20/20, incluidos `acceptance.spec.js` (16 pasos y analista con Ollama simulado) y `migration.spec.js`.
- Secretos, pins y licencias: OK.
- CI de 1aac9ab: tests, web, browser y security en verde.

### Bloqueos reales (requieren al propietario)
1. **Fusionar el PR #1.** Despliega en el dominio y ejecuta `production-update.spec.js`.
2. **Cliente OAuth de Google Cloud.** Ver GOOGLE_CLOUD_SETUP.md.
3. **Exportación real anonimizada de Studio.** Un ZIP con Table data, Chart data y Totals, indicando el idioma de Studio.
4. **Búsqueda real** con la clave restringida.
5. **Vierordt:** permitir el origen `https://videoscope.historiasclinicas.net` o aprobar un puente local.
6. **Tareas comparables 1–8** frente a vidIQ (COMPETITIVE.md), ejecutadas con un canal real.

### Siguiente acción exacta
1. Tras la fusión, abrir el dominio, pulsar «Actualizar aplicación» y confirmar que los registros anteriores siguen y aparecen en el Grafo.
2. Con el CSV real, ajustar alias, marcar el formato como contrastado y repetir los pasos 13–16 con datos reales.
3. **Técnico:** migrar los módulos antiguos a acciones; analizar la estructura de títulos de las referencias; auditar la accesibilidad.

## Fase 5 (2026-12-04): inteligencia geográfica (0.6.0)
**Directiva:** «VideoScope Geospatial Intelligence — interfaz global». HEAD inicial: bfe66db. `main` sigue en bf25aa5 (0.4.0).

### Qué se hizo
- **Vistas:** cuatro vistas sincronizadas (globo 3D, mapa 2D, grafo y centro de mando) que comparten selección, objetos y acciones. Detalle en [GEO.md](GEO.md).
- **Ontología v2:** tipo Hypothesis, `places[]` y enlaces `concerns` y `tests`. No hay migración de IndexedDB.
- **Acciones:** `place.link`, `place.unlink`, `hypothesis.create` y `hypothesis.to-decision`.
- **Relaciones geográficas:** ocho tipos con evidencia, cada uno con fuente, fecha y certeza. Las señales de YouTube viven sólo en memoria:
  - `recordingDetails`, a 1 unidad por llamada como antes;
  - `snippet.country`;
  - `regionRestriction`;
  - `regionCode`;
  - Analytics por país.
- **Tecnología:** renderizador Canvas 2D propio y datos Natural Earth 1:110m (dominio público) incluidos en la app. Se evaluaron CesiumJS, Globe.gl y MapLibre GL JS con tamaños medidos. La CSP no cambia.
- **Correcciones al paso:**
  - Desbordamiento horizontal de 248 px en todas las vistas (`.main`).
  - Animaciones del globo que quedaban a medias con el lienzo oculto.
  - Reintento tras un fallo de carga de los datos geográficos.

### Decisiones técnicas
- **Lugares:** son claves externas (`geo:country:XX`, `geo:area:XXX`), no objetos guardados. Sólo `tema` (con justificación) y `pais-fuente` persisten.
- **Mención frente a tema:** una mención nunca entra en el expediente sin confirmación del usuario.
- **«ZZ»:** el país no identificado de Analytics se conserva como dato, pero no se dibuja.
- **Resolución adaptativa del lienzo:** 1× en movimiento y la densidad del dispositivo en reposo. Rotación en Pixel 5 emulado con CPU ×4: de ≈20 a ≈55 fps.

### Pruebas
- `npm run test:web`: 121/121.
- Playwright local: 24/24, incluido `geo.spec.js` (recorrido de 8 pasos, señales simuladas, carga bajo demanda, móvil).

### Bloqueos reales (requieren al propietario)
1. ~~**Fusionar el PR #1.**~~ Hecho; ver «Despliegue».
2. **Clave de YouTube:** comprobar las señales geográficas con datos reales.
3. **Móvil real de gama baja:** medir el rendimiento.
4. Los bloqueos de la fase 4 siguen vigentes.

### Siguiente acción exacta
Tras la fusión:
1. Abrir `#globe` en el dominio.
2. Buscar un tema en «Descubrir» con la clave restringida.
3. Comprobar en el globo:
   - el país del canal (desde «Canales»);
   - las restricciones regionales;
   - los resultados por región desde el panel de un país.

### Despliegue (2026-12-04)
- **Fusión:** el PR #1 se fusionó en `main` por petición expresa del propietario, con un commit de fusión (f7fd3b5) para conservar los SHA citados en esta documentación.
- **CI en `main`:**
  - Tests: verde.
  - Deploy VideoScope PWA: verde; `external-rss-smoke` ejecuta `production-rss.spec.js` y `production-update.spec.js` contra el dominio.
- **Verificado a mano en el dominio:**
  - versión 0.6.0, SW `videoscope-shell-v15`;
  - módulos geo y `data/countries-110m.json` responden 200;
  - el globo carga en escritorio y en Pixel 5 emulado, sin errores de consola, sin hosts externos y sin desbordes.
- **Fallo encontrado al verificar (anterior a esta fase, desde d6725d8):** en la primera visita la página se recargaba cuando el Service Worker tomaba el control, y se perdía lo que vive en memoria.
  - Corregido en 0.6.1 (rama `security-hardening`).
  - Se reprodujo y verificó con HTTPS local.
  - Necesita un PR nuevo y su fusión: los commits posteriores a la fusión no están en el PR #1.
- **0.6.1 desplegada:** PR #2 fusionado por petición del propietario (02333e9).
  - CI de `main` (Tests y Deploy, incluido `production-update.spec.js` con la comprobación de la primera visita): verde.
  - En el dominio, 4 primeras visitas (3 de escritorio y 1 de Pixel 5 emulado) muestran la versión 0.6.1 y la caché v16, una sola carga de página, la selección conservada tras el control del Service Worker y ningún error.

## Fase 6 (2026-12-04): clave recordada y Descubrir (0.7.0)
**Directiva:** «VideoScope — continuidad del desarrollo y gestión de clave API». Punto de partida: `main` = 02333e9 (0.6.1, desplegada); `security-hardening` = 2ce1bcb.

### Qué se hizo
- **Recordar la clave (18ed525):**
  - casilla opcional y desactivada por defecto;
  - «Borrar clave»;
  - campo bloqueado y enmascarado mientras está recordada;
  - mensajes para almacenamiento lleno, bloqueado o inexistente;
  - sincronización entre pestañas.

  `key-store.js` es el único módulo que toca la clave persistida; las pruebas lo comprueban.
- **Descubrir (44acdb9, 8f71f5e, 2c7870e y el commit siguiente):**
  - tarjetas con marco de miniatura y duración;
  - una línea de metadatos;
  - acciones visibles (investigar, comparar en el canal, guardar el canal);
  - resultados ya incluidos en la investigación marcados como tales;
  - barra de investigación activa que lleva a la decisión;
  - procedencia y filtros plegados;
  - móvil.
- **Corregido al paso:**
  - el selector de tema se bloqueaba con el almacenamiento bloqueado;
  - el pie de la búsqueda decía que la clave «no se guarda»;
  - las tarjetas de canal sin imagen se estrechaban en la columna del avatar.

### Decisiones técnicas
- **Dónde se guarda:** `localStorage` y no IndexedDB. Es síncrono, de modo que el campo queda listo antes de la primera interacción. Además, la clave nunca entra en los registros de IndexedDB que viajan en los respaldos. La prueba de respaldo lo comprueba.
- **Sin cifrado:** cifrar con una clave guardada en el mismo origen no protege frente a quien puede leer ese origen. Sólo daría una falsa sensación de seguridad. Las salvaguardas reales son otras:
  - la opción es voluntaria y se activa en cada dispositivo;
  - el borrado es inmediato;
  - Google Cloud restringe la clave por sitio y por API.
- **Escritura verificada:** el guardado se lee de vuelta. Si el navegador acepta la escritura y la descarta, no se afirma haberla guardado.
- **Consentimiento:** se sigue pidiendo en cada sesión aunque la clave esté recordada.
- **Comparar en el canal:** usa la página más reciente de subidas (50 videos). Si el video no está en ella, se dice cómo seguir («Siguiente →») y cuánta cuota consumió la página; el video se sigue resaltando en las páginas anteriores del canal. No se pagina automáticamente para no gastar cuota sin avisar.
- **Investigación desde Descubrir:** se crea con el tema de la búsqueda (o con el título del resultado en los otros modos). Registrar la decisión desde la barra usa el mismo `createDecisionFromResearch` que la vista Investigación. El hallazgo incluye «Aún no hay base suficiente» cuando falta evidencia.

### Pruebas
- `npm run test:web`: 131/131.
- Playwright local: 34/34:
  - `api-key.spec.js`: 5 pruebas con los 12 escenarios;
  - `discover.spec.js`: 5 pruebas, una en Pixel 5 emulado.
- Comprobación de secretos limpia. Las claves de las pruebas son ficticias («FAKE-…»).
- CI de 18ed525, 44acdb9, 2c7870e, 1a66a5d y 92bc38e: verde (tests, security, web, browser), en `push` y en el PR.

### Despliegue (2026-12-04)
- **Fusión:** el propietario lo pidió expresamente. [PR #3](https://github.com/sp110000/videoscope/pull/3) se fusionó con un commit de fusión (6f1ac32) tras pasar el CI del PR.
- **Incidencia de GitHub Pages:** el primer intento de despliegue falló sin relación con el código.
  - `deploy-pages` no encontró el artefacto recién subido (0 artefactos un segundo después de subirlo).
  - La repetición del trabajo falló porque entonces la ejecución tenía 2 artefactos con el mismo nombre.
  - Se lanzó una ejecución nueva del mismo flujo con `workflow_dispatch` sobre `main` (6f1ac32): `build` y `external-rss-smoke` en verde, con `production-rss.spec.js` y `production-update.spec.js` contra el dominio.
  - Nada se publicó a medias: el dominio sirvió 0.6.1 hasta el despliegue correcto.
- **Verificado en el dominio** (escritorio y Pixel 5 emulado), con una clave ficticia y la API de YouTube simulada; ninguna petición llegó a Google:
  - versión 0.7.0 y caché `videoscope-shell-v17`;
  - primera visita con una sola carga de página;
  - pie de la búsqueda nuevo y filtros plegados;
  - «Recordar» desmarcado por defecto;
  - tras guardar y recargar: clave presente, `readOnly`, enmascarada, casilla marcada y «Clave guardada en este dispositivo»;
  - búsqueda con la clave recordada: la clave va en la cabecera `X-Goog-Api-Key` y nunca en la URL;
  - investigación creada desde una tarjeta y la tarjeta marcada «Ya en la investigación»;
  - «Borrar clave»: nada guardado, campo vacío y casilla desmarcada;
  - sin desbordes ni errores de consola.

### Bloqueos reales (requieren al propietario)
1. **Clave restringida del propietario:** comprobar en el dominio, con la clave real, que se recuerda, se bloquea, se usa tras recargar y se borra. También comprobar una búsqueda y «Comparar en su canal» con datos reales.
2. Siguen vigentes los bloqueos de las fases 4 y 5.

### Siguiente acción exacta
1. Propietario: en el dominio, recordar la clave real, recargar, hacer una búsqueda real y probar «Comparar en su canal»; después decidir si la deja recordada.
2. Siguiente trabajo de producto: tarea 8 de «Siguientes tareas técnicas» en [ROADMAP.md](ROADMAP.md) (acortar los textos del panel de acceso sin ocultar los controles de la clave) y la auditoría de accesibilidad (tarea 3).


## Fase 7 (2026-12-04): accesibilidad, importador de Studio y estructura de títulos (0.7.1, publicada)
Punto de partida: `main` = 6f1ac32 (0.7.0, en producción). Publicada con el PR #4 (bb41091); ver «Despliegue».

### Qué se hizo
- **Roadmap 8 y 3 (4286aa9):**
  - panel de acceso más ligero;
  - auditoría automatizada de accesibilidad de las 13 vistas, en claro, oscuro y Pixel 5;
  - correcciones: tema automático, «Saltar al contenido», foco al cambiar de vista, contraste, foco en las fechas y objetivos de 24 px.

  Detalle en CHANGELOG 0.7.1.
- **Importador de Studio frente a evidencia externa:**
  - El propietario señaló una muestra pública (`deepthisreehanumandla/Content-Strategy-Recommender`) y la documentación de `jaimebg/youtube-studio-mcp`.
  - Se clonaron en un directorio aparte, sólo para leerlos; no se ejecutó nada de ellos.
  - **Muestra pública:** se analizaron su estructura y su coherencia (ver PRODUCT.md). No tiene licencia y contiene títulos de terceros, así que no entra en el repositorio.
  - **Uso local:** se pasaron los tres archivos por el importador y por `scripts/check-studio-export.mjs` con resultado compatible y coherente. Las pruebas del repositorio usan fixtures sintéticos con la misma forma.
  - **Cambios resultantes:**
    - tipo de archivo deducido de las columnas;
    - una serie por contenido no se presenta como total del canal;
    - fechas «MMM D, YYYY» explícitas;
    - filas frente a Total;
    - importación de la exportación completa con comprobación cruzada;
    - script local para el propietario;
    - contraste del texto de validación en el tema oscuro.

- **Tarea 2 del roadmap: estructura de títulos de las referencias.**
  - `title-structure.js` (funciones puras) y `fetchRecentUploads` en `youtube.js`.
  - Tarjeta en Canales y comparación bajo cada variante del Laboratorio.

### Decisiones técnicas
- **Títulos: sólo descripción.** No se usan vistas ni se dice qué patrón «funciona». Con 50 títulos por canal y sin control de tema, formato o antigüedad, una asociación con vistas sería engañosa. Si se añade, debe ir dentro del canal y con n mínimo, como en «Comparar en su canal».
- **Títulos en memoria:** igual que las estadísticas de las referencias. Son datos de la API y no se persisten (política de 30 días). El Laboratorio los lee del módulo, no de IndexedDB.
- **Duración:** «hasta 3 min» y no «Shorts». La API no lo indica y la duración sola clasifica mal; la documentación de terceros revisada en esta fase lo documenta con un canal anterior a 2020.
- **Estado del formato:** `FORMAT_STATUS` pasa a «coherente con una muestra pública y con documentación de terceros; sin comprobar con una exportación original». La muestra no prueba su origen (dice estar «limpia») y la documentación de terceros no es una exportación. Por eso la etapa F sigue abierta.
- **Serie por contenido («Chart data»):** los días se siguen sumando, ahora con la etiqueta «Suma de los N contenidos del archivo, no del canal». Además se guarda la suma del periodo de cada contenido en `contents`, separada de `videos`. Así ni el crecimiento ni las decisiones la toman como la tabla del canal (sus pares serían sólo los contenidos con más vistas).
- **Comprobación cruzada:** sólo informa. Una discrepancia no impide guardar, porque el propietario puede tener motivos. Sí lo impiden dos archivos del mismo tipo o series de periodos distintos, porque mezclarían exportaciones.
- **Tolerancias:** los recuentos deben coincidir exactamente. Las horas admiten el redondeo de cada valor (0,0005 por fila).
- **Script local:** no imprime títulos y enmascara los tokens con forma de ID. Así su salida puede compartirse para informar de una diferencia sin exponer el catálogo.

### Pruebas
- `npm run test:web`: 149/149 (10 nuevas en `analytics.test.js` y 8 en `title-structure.test.js`).
- Playwright local: 45/45 (nuevas: exportación completa en `own-analytics.spec.js` y `titles.spec.js`).
- Comprobación de secretos limpia.
- La auditoría de accesibilidad de la prueba nueva detectó el contraste de «Discrepancia» en oscuro (2,36:1). Se verificó que falla sin la corrección.

### Despliegue (2026-12-04)
- **Fusión:** el propietario lo pidió expresamente. [PR #4](https://github.com/sp110000/videoscope/pull/4) se fusionó con un commit de fusión (bb41091), fijado al commit probado (75785fb), tras pasar el CI del PR (tests, web, browser y security).
- **Incidencia de GitHub Pages, igual que en 0.7.0:**
  - El despliegue por `push` falló: `deploy-pages` buscó el artefacto una décima de segundo después de subirlo y encontró 0.
  - No se publicó nada a medias: el dominio siguió sirviendo 0.7.0 con `videoscope-shell-v17`.
  - Se lanzó una ejecución nueva con `workflow_dispatch` sobre `main`. `build` y `external-rss-smoke` (con `production-rss.spec.js` y `production-update.spec.js` contra el dominio) quedaron en verde.
  - Si se repite, conviene separar en el flujo un trabajo de construcción y otro de despliegue. Ese cambio sólo se puede probar fusionándolo, así que requiere autorización.
- **Verificado en el dominio** (escritorio y Pixel 5 emulado), con clave ficticia, API de YouTube simulada y los CSV sintéticos de las pruebas; ninguna petición llegó a Google:
  - versión 0.7.1, caché `videoscope-shell-v18` con `title-structure.js`, y pie de la ayuda en 0.7.1;
  - primera visita con una sola carga;
  - «Saltar al contenido» enfoca `#main` sin cambiar de vista;
  - tema «Automático» con el sistema en oscuro: fondo oscuro;
  - exportación completa (3 archivos): 3 coincidencias y periodo 2025-03-17 a 2025-03-19 deducido de las series; el estado del formato dice «sin comprobar con una exportación original»;
  - estructura de títulos: llamadas `channels`, `playlistItems` y `videos`, con la clave sólo en la cabecera; 5 unidades observadas y título propio situado;
  - auditoría de accesibilidad de Analítica y Canales sin hallazgos (con objetivos táctiles en Pixel 5);
  - sin desbordes ni errores de consola, y ninguna clave guardada.

### Bloqueos reales (requieren al propietario)
1. **Exportación original:** ejecutar `node scripts/check-studio-export.mjs "<carpeta descomprimida de Studio>"` y compartir la salida (no incluye títulos ni IDs). Si sale «Resultado: estructura compatible…» con la configuración regional en español, el formato puede declararse contrastado para ese idioma. Si sale una diferencia, la salida dice cuál.
2. Siguen vigentes los bloqueos de la fase 6 (clave real en el dominio) y de las fases 4 y 5.

### Siguiente acción exacta
1. Propietario: ejecutar el script con una exportación propia y compartir la salida.
2. Propietario: con la clave real, analizar los títulos de sus canales de referencia y decir si las cifras y los términos le resultan útiles o confusos.
3. Siguiente trabajo de producto: tarea 1 de «Siguientes tareas técnicas» (migrar los módulos antiguos a la capa de acciones).

## Fase 8 (2026-12-04): todo cambio pasa por acciones auditadas (0.8.0, publicada)
Punto de partida: `main` = bb41091 (0.7.1, en producción). Publicada con el PR #5 (210be4e); ver «Despliegue».

### Qué se hizo
- **Tarea 1 del roadmap (9b9fdf9):**
  - `workspace.js` y `references.js` ya no escriben directamente en IndexedDB.
  - 12 acciones nuevas en `actions.js`. Los borrados piden confirmación (`confirmAndDelete()` en `action-runner.js`) y ejecutan la acción sensible.
  - La restauración del respaldo es una acción sensible: reemplaza todo en una transacción y se anota después.
- **Correcciones encontradas al migrar:**
  - pérdida de cambios en las fichas editoriales;
  - elemento sin contenido descartado sin aviso;
  - feeds con parámetros que luego rompían la restauración;
  - fuentes de noticias mezcladas en la biblioteca;
  - restauración que no refrescaba la redacción;
  - errores de la bitácora en la vista equivocada.

  Detalle en CHANGELOG 0.8.0.
- **Redibujado selectivo:** el aviso `objects-changed` lleva `types`. Investigación, laboratorio y decisiones sólo se redibujan si les concierne.
- **Tarea 10 del roadmap (c8d9566, 0ff1632, 3ce1270, 4023f06):** investigación, decisiones, laboratorio e importaciones de analítica, con 28 acciones nuevas. Ya no queda ningún módulo que escriba directamente.
  - Correcciones: formulario de evidencia duplicado (redibujados simultáneos), texto perdido al pasar al campo siguiente en decisiones y laboratorio, falso éxito al añadir algo repetido a una investigación, fecha de revisión en UTC.
  - Actor `sistema` para la conservación de 30 días de los informes de la API.
- **Tarea 5 del roadmap (9956713):** respaldo cifrado conectado a la interfaz. PBKDF2-HMAC-SHA256 con 600 000 iteraciones y AES-256-GCM; la frase se escribe dos veces y no se guarda.

### Decisiones técnicas
- **Confirmación de borrados:** diálogo nativo del navegador (`window.confirm`), como ya hacía la restauración. Es accesible sin trabajo adicional y bloquea la página hasta responder. La respuesta es lo que se pasa como `confirmed: true`; nada la presupone.
- **Borrar un proyecto** es su propia acción, porque escribe varios registros (desvincular) además de borrar. Desvincula tareas, referencias, documentos y fichas; antes las fichas quedaban apuntando a un proyecto inexistente. No toca `decision.projectRef`: cambiar el estado de una decisión al borrar su proyecto sería una decisión de producto que nadie ha pedido.
- **Ediciones parciales:** `editorial-item.update` recibe sólo el campo cambiado y lo aplica sobre el registro leído dentro de `exclusive()`. Así se corrige la pérdida de cambios sin bloquear la interfaz.
- **Validación:** los mismos límites que `backup.js`. Se eligió así para que nada guardado pueda romper una restauración, y una prueba lo comprueba. Consecuencia visible: un feed con `?…` o `#…` ya no se acepta en el directorio (el respaldo y el OPML ya lo rechazaban).
- **Notas de la bitácora:** usan `observation.create`, la misma acción que propone el analista. El tipo de registro y los límites son los mismos; el registro distingue al actor (`usuario` o `asistente-ia`).
- **Redibujado:** el problema apareció en la prueba de aceptación. Guardar un canal de referencia ahora emite `objects-changed`, la investigación se redibujaba y borraba el texto de la evidencia. Se filtró por tipo en los módulos que redibujan formularios. Crecimiento, el globo, el grafo y el centro de mando siguen redibujándose con cualquier acción porque muestran el registro de acciones o todos los objetos.
- **Origen del aviso:** filtrar por tipo no bastaba en decisiones y laboratorio, porque su propio guardado concierne a su tipo. `perform()` acepta `origin` y cada módulo ignora sus avisos; decide él si redibuja. Los campos que se guardan al salir de ellos no redibujan.
- **Redibujados encadenados:** cada módulo con formularios encadena sus redibujados (`renderQueue`). Un redibujado asíncrono interrumpido en un `await` por otro duplicaba el formulario.
- **Actor `sistema`:** la caducidad de 30 días se ejecuta sola al abrir la aplicación. Anotarla como `usuario` sería falso y como `asistente-ia` exigiría una aprobación que nadie da. `sistema` sólo puede ejecutar `analytics-import.expire` (`actors` en la definición de la acción). Consecuencia: un respaldo de la 0.8.0 con esas entradas no se restaura en la 0.7.1.
- **Borrar los informes de la API al desconectar** no es sensible: lo exige la política de la API y no hay nada que la persona pueda decidir. Sí queda anotado.
- **Decisión desde una investigación:** se conservó el comportamiento anterior (nace `decidida`, sin razón). Cambiarlo es una decisión de producto; está propuesto como tarea 11.
- **Iteraciones de PBKDF2:** 600 000, la cifra de la guía de OWASP consultada. El prototipo usaba 310 000, pero nunca estuvo en la interfaz, así que el formato versión 1 se fijó directamente con la cifra nueva y el descifrado rechaza cualquier otra. Web Crypto no ofrece Argon2id.
- **Respaldo cifrado opcional, no predeterminado:** perder la frase significa perder el respaldo. El sin cifrar sigue siendo el predeterminado y la tarjeta explica qué protege cada uno.
- **Tamaño:** el Base64 aumenta el archivo un tercio. Un respaldo cifrado puede llegar a unos 43 MB; uno sin cifrar de más de 32 MB se rechaza antes de leerlo (se mira el principio del archivo).
- **Versión 0.8.0 y caché v19:** cambia el comportamiento (confirmaciones y validaciones nuevas), no sólo corrige. Los archivos en caché son los mismos.

### Pruebas
- `npm run test:web`: 168/168 al cerrar la tarea 5; 165/165 al cerrar la tarea 10 (161 al cerrar la tarea 1). `tests/workspace-actions.test.js` tiene 16 pruebas; `web.test.js` comprueba que los tipos del estudio se escriben en el catálogo de acciones y que `workspace.js` usa esas acciones.
- Playwright local: 53/53 al cerrar la tarea 5; 52/52 al cerrar la tarea 10 (49/49 al cerrar la tarea 1). `workspace-actions.spec.js` tiene 8 pruebas.
- Las pruebas de navegador de investigación y decisiones fallan sin las correcciones de redibujado (3 de 3 y de forma determinista, respectivamente).
- La prueba de aceptación y la nueva, repetidas 5 veces con 3 trabajadores: 25/25.
- Se comprobó que la prueba de la bitácora falla con el redibujado anterior: el campo de la evidencia queda vacío.
- Comprobación de secretos limpia.

### Despliegue (2026-12-04)
- **Fusión:** el propietario lo pidió expresamente («Publica»). [PR #5](https://github.com/sp110000/videoscope/pull/5) se fusionó con un commit de fusión (210be4e), fijado al commit probado (6b8f183), tras pasar el CI del PR (tests, web, browser y security).
- **GitHub Pages:** el despliegue por `push` salió bien a la primera (`build` y `external-rss-smoke` en verde); esta vez no se repitió la incidencia del artefacto.
- **Verificación en el dominio:** `production-update.spec.js` y `production-rss.spec.js` en verde. El dominio sirve `videoscope-shell-v19`, la versión 0.8.0 en la ayuda y el formulario del respaldo cifrado.

### Bloqueos reales (requieren al propietario)
- Los de la fase 7: exportación original de Studio y clave real en el dominio.

### Siguiente acción exacta
1. Propietario: decidir la tarea 11 (si una decisión registrada desde una investigación debe nacer `propuesta` y exigir la razón para confirmarse).
2. Siguiente trabajo técnico sin bloqueo: tarea 7 del roadmap (audiencia por país en el globo sólo con un informe autorizado). Las tareas 4 y 9 esperan datos reales; la 6 sólo si hace falta detalle subnacional.

## Fase 9 (2026-12-04): trabajo directo en `main` (0.8.1 y 0.8.2)
Por indicación expresa del propietario, desde aquí se trabaja sólo en `main`. Cada push a `main` despliega: por eso cada cambio de la aplicación sube versión y caché.
- **0.8.1 (52f3686), tarea 11:** una decisión registrada desde una investigación nace `propuesta`; convertirla en proyecto exige la razón y confirmarla.
- **0.8.2, tarea 12:** señales de monetización de los canales de referencia. Reglas en `monetization-signals.js` (`METHOD`), descripciones en memoria (`fetchRecentUploads` las devuelve recortadas a 5000 caracteres), promociones declaradas con `fetchDeclaredPaidPromotion`.
- Decisión: no se estima ningún ingreso ni se puntúa, porque no hay datos que lo sostengan; la línea de lo que no se puede saber es fija.
- **Visión final (decisión del propietario):** la app girará en torno a la Tierra, al estilo de Google Earth, sin eliminar nada existente. Tareas 13–18 del roadmap.
- Siguiente: tarea 7 (audiencia por país en el globo con informe autorizado), que también es una capa de la visión; después, tareas 13–18 en orden.

## Fase 10 (2026-12-04): la Tierra como centro (0.8.3 a 0.10.0)
- **Tarea 7 (0.8.3):** «Tu audiencia en este país» con comparación válida (`audienceInCountry` en `geo-model.js`).
- **Tareas 13–15 (0.9.0):** el globo es la vista de inicio (`HOME` en `views.js`); informe de región con cinco secciones; lo más popular por país (`fetchMostPopular`, `describePopular`).
- **Tareas 16–18 (0.10.0):** «Colorear por» (`shading()`); fundamento de hipótesis desde lo observado (`regionEvidence()`); halo y noche aproximada (`subsolarPoint`, `isNightAt` en `geo.js`).
- **Decisiones:** las «oportunidades» son las hipótesis abiertas que el propietario asoció al país, para no inventar un tipo de dato sin evidencia. La noche es una orientación visual, no un dato. No se añadieron imágenes de satélite (licencia y coste requieren autorización).
- **Límite conocido:** el globo empieza bajo la cabecera de la vista y su barra de herramientas; no es pantalla completa absoluta, para no quitar interfaz existente.
- **Siguiente:** quedan las tareas 4, 6 y 9 (bloqueadas por datos reales o sin necesidad todavía). Bloqueos del propietario: exportación original de Studio, clave real en el dominio, probar señales y audiencia con datos reales, y decidir sobre imágenes de satélite.

- **0.11.0:** relieve autoalojado de Natural Earth (opción `#geo-relief`, `paintOrthographic`). Regla del propietario: nada que dependa de terceros; sólo coste 0, dominio público o código abierto. El propietario va a exportar sus datos de Studio para cerrar la tarea 9 (y después la 4).

## Fase 11 (2026-12-04): sin datos reales todavía (0.11.0 a 0.13.2)
- **0.11.x–0.12.0:** relieve de Natural Earth autoalojado. Importador de Studio contrastado con la exportación original del propietario: canal sin datos, sólo estructura.
- **0.13.0:** plan de lanzamiento de los primeros 3 videos (`launch-plan.js`). Se deriva de los registros existentes y no guarda nada propio.
- **0.13.1:** relieve en un Web Worker (`relief-worker.js`), medido con la CPU frenada 4×.
- **0.13.2:** división de `geo-ui.js` en `geo-state`, `geo-render`, `geo-panel` y `geo-ui`. Enlaces a YouTube codificados, con prueba de guarda.
- **Pendiente con datos reales:** tarea 9 (valores de Studio: nombres de país, duraciones) y tarea 4 (reglas v2 del asesor). Pendiente con la clave real en el dominio: seguimiento de canales de referencia.
