# Inteligencia geográfica de VideoScope (0.6.0, revisada 2026-12-04)

El globo y el mapa son otra forma de operar VideoScope, no una aplicación aparte:
- usan los mismos objetos de la ontología ([ONTOLOGY.md](ONTOLOGY.md));
- usan las mismas acciones auditadas ([ACTIONS.md](ACTIONS.md));
- comparten la selección con el grafo de inteligencia y el centro de mando.

El modo geográfico es opcional. Se carga sólo al abrir «Globo 3D» o «Mapa 2D», y si falla el resto de la aplicación sigue funcionando.

## Cuatro vistas sincronizadas
| Vista | Hash | Qué muestra | Código |
| --- | --- | --- | --- |
| Globo 3D | `#globe` | Proyección ortográfica giratoria con capas, puntos, conexiones y panel de contexto | `geo-ui.js` |
| Mapa 2D | `#map` | El mismo estado en proyección equirrectangular (zoom y desplazamiento) | `geo-ui.js` |
| Grafo de inteligencia | `#graph` | Relaciones entre objetos, con o sin ubicación; los lugares son nodos `geo:` | `graph-ui.js` |
| Centro de mando | `#overview` | La selección actual y su contexto, decisiones abiertas, tareas próximas y acciones recientes | `command-ui.js` |

`selection.js` guarda la selección actual (lugar u objeto). Cada cambio emite `videoscope:selection-changed` con `{key, origin}`.

Cada vista escucha ese evento y se redibuja. Ninguna vista tiene su propio modelo de datos: todas leen IndexedDB a través de `buildGraph()` y `collectRelations()`.

## Recorrido principal
1. Abrir el globo.
2. Seleccionar un país: clic, búsqueda por nombre (con alias como «EE. UU.» o «Holanda»), región, teclado o lista accesible.
3. Consultar el expediente (objetos asociados por el usuario) y las señales (fuentes, menciones, datos de YouTube). Cada una lleva fuente, tipo de relación, fecha y certeza.
4. Abrir la investigación, ya sea en el panel («Examinar evidencia y relaciones») o completa en «Investigación».
5. Examinar sus evidencias a favor y en contra, y sus enlaces del grafo.
6. Crear una hipótesis editorial (`hypothesis.create`). Exige una frase de hipótesis, un criterio de refutación y una justificación del lugar.
7. Registrar una decisión (`hypothesis.to-decision`), con pregunta, dos opciones, opción elegida y razón.
8. Convertirla en proyecto de contenido con 4 tareas (`decision.to-project`).

`tests/browser/geo.spec.js` recorre los 8 pasos con datos sintéticos marcados «[PRUEBA]», sobre la geometría real de Natural Earth. También usa la fuente piloto real EL PAÍS Colombia, cuyo país está declarado en el directorio de VideoScope. Después comprueba que el grafo y el centro de mando muestran los mismos objetos.

**No se ha verificado con datos reales de YouTube:** no hay clave de API en el entorno de pruebas. Las señales de YouTube están probadas sólo con respuestas simuladas.

## Integridad de los datos
Nunca se asigna una ubicación sin evidencia. Cada relación es un registro explícito con estos campos: lugar, tipo, sujeto, fuente, evidencia, fecha y certeza.

`relationProblems()` descarta la relación a la que le falta cualquiera de ellos. El panel cuenta las descartadas y lista los datos que no se pudieron situar.

| Tipo | Origen | Certeza | Se guarda | Qué **no** significa |
| --- | --- | --- | --- | --- |
| `tema`: asociación propia | Usuario o IA aprobada, con justificación obligatoria (≥ 3 caracteres) | Declarada | Sí (`record.places`) | No dice dónde se grabó nada |
| `mencion` | Nombre del país en un texto propio o en un título de YouTube | Baja; muy baja si el nombre es ambiguo (Georgia, Chad, Jordan…) | No, se recalcula | No implica que el contenido trate del país |
| `ubicacion-declarada` | `recordingDetails.location` de `videos.list` | Media | No (memoria) | No prueba el lugar de grabación |
| `pais-canal` | `snippet.country` de `channels.list` | Declarada | No (memoria) | No es el lugar de los videos ni de la audiencia |
| `disponibilidad` | `contentDetails.regionRestriction` | Alta | No (memoria) | No indica tema ni origen |
| `resultados-region` | `search.list` con `regionCode` | Alta | No (memoria) | Es lo que ven los espectadores de ese país, no tema ni origen |
| `audiencia` | YouTube Analytics API, dimensión `country`, con OAuth del propietario | Alta | Sólo si el propietario guarda el informe (30 días como máximo, se borra al desconectar) | Los códigos no asignables (`ZZ`) no se sitúan en el mapa |
| `pais-fuente` | Campo «País» del directorio de fuentes, resuelto por coincidencia exacta | Declarada | Sí (registro de la fuente) | Describe la fuente, no cada noticia |

Reglas adicionales:
- **Grabación frente a tema.** Un video *sobre* un lugar nunca se presenta como grabado allí. El único dato de grabación es la ubicación declarada. La documentación oficial marca obsoletas latitud y longitud desde el 1 de junio de 2017 y explica que el campo se vacía al subir o editar un video, por lo que sólo pueden aparecer coordenadas heredadas.
  - Las coordenadas 0,0 se descartan.
  - Si las coordenadas caen fuera de los polígonos 1:110m (mar, islas pequeñas), se listan sin país asignado.
- **Menciones.** Distinguen mayúsculas y priorizan el nombre más largo: «Guinea Ecuatorial» gana a «Guinea». «chile» en minúscula no cuenta. Una mención sólo entra en el expediente si el usuario la confirma, y entonces se registra la justificación.
- **País escrito a mano.** Si un país escrito por el usuario no coincide exactamente con uno conocido, no se adivina: aparece en «Datos sin ubicación asignable».
- **Lo que no se inventa.** VideoScope no pide la ubicación del usuario (no usa la API de geolocalización). No inventa acontecimientos actuales ni datos de audiencia. Sin consultas reales, el globo sólo muestra lo que el usuario registró.
- **Fronteras.** Natural Earth representa fronteras *de facto* (quién controla el territorio), no *de jure*. VideoScope no expresa una posición política. Las unidades sin código ISO usan claves `geo:area:<A3>`.

## Evaluación de tecnología
Medido el 2026-12-04 sobre los paquetes de npm. Los tamaños son de los archivos de distribución, comprimidos con gzip -9.

| Opción | Versión | Licencia | Tamaño | Requisitos | Encaje con la PWA |
| --- | --- | --- | --- | --- | --- |
| **CesiumJS** | 1.148.1 | Apache-2.0 (biblioteca) | `Cesium.js` 5.97 MB (1.74 MB gz) + ~7.7 MB de Assets, Workers, ThirdParty y Widgets | WebGL. El contenido global (imágenes, terreno) viene de Cesium ion con token. La cuenta gratuita de ion es para uso personal o no comercial; ion exige cuenta de pago si la empresa supera 50 000 USD de ingresos anuales o de financiación. | Descartado: tamaño excesivo para móviles modestos, dependencia de un servicio externo con token y posible coste comercial. |
| **Globe.gl** | 2.46.2 (three.js 0.187) | MIT | `globe.gl.min.js` 1.84 MB (511 KB gz) | WebGL. Sin textura, el globo es una esfera negra; no necesita teselas. | Viable, pero cuadruplica el peso del módulo propio, exige WebGL y añade un árbol de dependencias de terceros. Queda como alternativa. |
| **MapLibre GL JS** | 6.20.0 | BSD-3-Clause | `maplibre-gl.mjs` 1.09 MB (294 KB gz) + worker 543 KB (155 KB gz) + CSS 9 KB gz | WebGL. Su documentación pide `worker-src 'self'` e `img-src data: blob:`; con CSP estricta, worker propio vía `setWorkerUrl`. Proyección globo disponible. Los ejemplos usan un estilo remoto; el texto necesita glifos. | Mejor vía de evolución si se necesitan teselas vectoriales o mucho detalle: exige ampliar la CSP y alojar estilo y glifos propios. |
| **Propio (elegido)** | — | Propio | Módulos geo ~75 KB (~25 KB gz; `geo-ui`, `geo` y `geo-model` bajo demanda) + datos 103 KB (36 KB gz) | Canvas 2D, sin WebGL y sin peticiones a terceros. No cambia la CSP. | Se carga bajo demanda y funciona sin conexión (precacheado). |

Fuentes:
- CesiumJS: [quickstart](https://cesium.com/learn/cesiumjs-learn/cesiumjs-quickstart/), [precios de Cesium ion](https://cesium.com/platform/cesium-ion/pricing/) y [repositorio](https://github.com/CesiumGS/cesium).
- Globe.gl: [sitio](https://globe.gl/) y [repositorio](https://github.com/vasturiano/globe.gl).
- MapLibre GL JS: [documentación (directivas CSP)](https://maplibre.org/maplibre-gl-js/docs/) y [repositorio](https://github.com/maplibre/maplibre-gl-js).

Por qué la opción propia:
1. Las funciones exigidas (globo giratorio, selección, capas, puntos, arcos, zoom, mapa 2D) caben en una proyección ortográfica y otra equirrectangular a escala de país.
2. No añade dependencias ni hosts a la CSP.
3. Pesa menos que cualquiera de las alternativas.

Límites asumidos: no hay teselas, relieve, ciudades ni fronteras subnacionales. Si se necesitan, la ruta es MapLibre con estilo y glifos autoalojados.

Desde 0.32.0 esa ruta empezó: MapLibre es un segundo motor (ver «Motor MapLibre»). Desde 0.33.0 es el principal cuando el navegador dibuja WebGL con aceleración («Automático»). El motor propio sigue como respaldo automático y como opción, sin cambios.

## Vista «Calles» (0.31.0)
Mapa de calles de OpenStreetMap, opcional. El Globo 3D y el Mapa 2D no dependen de esta vista y siguen sin terceros.

- **Ruta:** `#streets` es la vista `map` con `data-basemap="streets"` (alias en `views.js`). Comparte la barra, los paneles, el panel del país y la selección; el canvas propio queda oculto debajo y vuelve con «Mapa 2D».
- **Biblioteca:** MapLibre GL JS 6.21.0 (BSD-3) copiada sin cambios en `docs/vendor/maplibre/`, con huellas SHA-256 comprobadas por las pruebas ([README](docs/vendor/maplibre/README.md)). Se importa sólo al cargar el mapa de calles; el Service Worker la guarda tras el primer uso, no al instalar.
- **CSP:** sólo se añadieron `https://tiles.openfreemap.org` y `https://tiles.versatiles.org` a `connect-src`. El worker de MapLibre 6 es un módulo del mismo sitio, así que no hace falta `blob:` ni `worker-src`. Comprobado en Chromium con los estilos reales de ambos proveedores: ninguna violación de CSP. No se ha comprobado en Firefox ni Safari.
- **Proveedores** (`streets.js`), gratuitos, sin clave ni cuenta, con sus propios estilos:
  - **OpenFreeMap** (predeterminado): código MIT, esquema OpenMapTiles, estilos «liberty» (claro, parecido a OpenStreetMap) y «dark». Declara no tener límite de uso; se sostiene con donaciones y no garantiza disponibilidad.
  - **VersaTiles** (alternativo): código MIT, esquema Shortbread, estilos CC0 «colorful» y «colorful-dark». Servidor de demostración sin garantía. Su estilo pide proyección de globo; «Calles» lo muestra plano.
- **Privacidad:** nada se pide al proveedor hasta pulsar «Cargar mapa de calles» (o haber elegido «Cargar sin preguntar»). El proveedor recibe la IP y la zona que se mira.
- **Créditos:** escritos por VideoScope (no se inserta el HTML de atribución del proveedor), siempre visibles abajo, con el enlace «Reportar un error del mapa» a openstreetmap.org/fixthemap.
- **Fallos:** sin WebGL, sin conexión, error del proveedor o 30 s sin respuesta: se explica, se ofrece el otro proveedor y la vuelta al Mapa 2D.
- **Encuadre:** al elegir un país, el mapa se ajusta a su recuadro de Natural Earth, dejando sitio al panel. Los países que cruzan el antimeridiano se centran en su punto de etiqueta.
- **Límites:** un clic en el mapa de calles no selecciona un país (las fronteras 1:110m no coinciden con el detalle de calle). No hay tráfico: no existe una fuente mundial abierta y gratuita. La autonomía sin terceros (archivo PMTiles propio) es la fase 3.

## Motor MapLibre del Globo y del Mapa 2D (0.32.0; principal desde 0.33.0)
Motor de dibujo con WebGL, para poder añadir más adelante calles y relieve detallado sobre el globo (paso 3). Se elige en «☰ Capas, vista y lugares» › Vista › «Motor del Globo y del Mapa 2D». No se ha quitado nada: el motor clásico (canvas, sin WebGL) sigue entero, como respaldo y como opción.

- **Opciones:**
  - **Automático (recomendado, predeterminado desde 0.33.0):** MapLibre si el navegador dibuja WebGL con aceleración. Se comprueba con `failIfMajorPerformanceCaveat`, al probar WebGL y al crear el mapa. Si no hay aceleración o algo falla, se usa el clásico sin alarma; la nota del selector dice por qué.
  - **MapLibre (WebGL):** también con WebGL por software, que puede ir lento. Si falla, se usa el clásico y el estado lo explica como error.
  - **Clásico (sin WebGL):** el de siempre. MapLibre no se descarga.
  - Quien eligió un motor en 0.32.0 lo conserva. Quien no eligió ninguno pasa a «Automático».
- **Mismos datos y reglas:**
  - fronteras de Natural Earth 1:110m del sitio (GeoJSON en memoria), retícula, relieve, noche y día, colores y selección;
  - el color y la opacidad de cada país salen de la misma función que usa el canvas (`countryLook` en `geo-render.js`); MapLibre los recibe como `feature-state`.
- **Lo que dibuja encima (0.33.0), con los mismos datos y reglas que el clásico:**
  - **Conexiones:** arcos de gran círculo entre los puntos de etiqueta de los países. Continuas si un objeto está asociado a los dos lugares; discontinuas (5 px, 4 px) del canal al video. Cruzan el antimeridiano por el camino corto.
  - **Puntos:** ubicaciones declaradas de los videos, con coordenadas válidas.
  - **Burbujas:** una por lugar con relaciones, más grande cuantas más tiene (4 + mín(10, 2·√n) px). Verde azulado si el lugar está en el expediente; violeta si sólo hay señales.
  - **Textos:**
    - desde 1,4× la vista inicial, el número de relaciones junto a cada burbuja;
    - el país seleccionado muestra «nombre · número»;
    - un país seleccionado sin relaciones muestra su nombre.
  - Las capas «Conexiones entre lugares» y «Puntos» de «☰ Capas» los muestran u ocultan, como en el clásico.
- **Textos sin glifos:** son elementos HTML sobre el mapa (`Marker` de MapLibre), con la fuente del sistema. MapLibre los oculta cuando quedan detrás del globo. Son `aria-hidden`: la lista de lugares y el panel del país dicen lo mismo.
- **Estilo propio** (`docs/js/globe-gl.js`):
  - sin teselas, fuentes, iconos ni servicios de terceros, y la CSP no cambia;
  - MapLibre (la misma copia de `docs/vendor/maplibre/` que usa «Calles») se descarga de este sitio la primera vez que se abre el globo o el mapa con este motor (unos 470 KB comprimidos, 1,7 MB sin comprimir, contando el programa, su worker y su hoja de estilos);
  - el Service Worker lo guarda entonces para la próxima vez.
- **Relieve:** la misma imagen de Natural Earth 1:50m, reproyectada una vez a Web Mercator (2048×2048, hasta ±85,05°) en el navegador y dibujada como fuente `canvas`.
- **Interacción:**
  - un clic selecciona el país y un clic fuera del globo quita la selección;
  - al pasar el ratón, el país se resalta y aparece la misma etiqueta que en el clásico;
  - arrastre, rueda y pellizco de MapLibre (sin giro ni inclinación);
  - +, − y ⟲ de la barra, búsqueda, región y rotación automática actúan sobre este motor.
- **Encuadre igual que el clásico:**
  - punto de etiqueta del país en el centro y zoom según su extensión;
  - el tamaño del globo tiene en cuenta la cámara en perspectiva de MapLibre (`globeZoom`), para que su contorno mida lo mismo que en el clásico;
  - por la perspectiva, el centro del globo se ve como un tercio más grande. No se pueden igualar las dos cosas a la vez.
- **Cambiar de motor conserva la vista:** el centro y el zoom pasan de un motor al otro en los dos sentidos, o el país seleccionado vuelve a encuadrarse.
- **Mapa 2D:** usa la proyección de Mercator, como «Calles» (hasta ±85°). El clásico usa la equirrectangular.
- **Respaldo automático:**
  - se muestra el clásico si no hay WebGL (o, en «Automático», si no hay aceleración);
  - también si MapLibre no se descarga, si no termina de cargar en 20 s o si el navegador retira el contexto WebGL;
  - la elección se conserva, porque otro navegador del mismo dispositivo puede tener WebGL.
- **Teclado y accesibilidad:**
  - el lienzo de MapLibre se anuncia como el clásico: `role="application"`, «globo interactivo» o «mapa interactivo», con las instrucciones en su nombre y el estado como descripción;
  - flechas para desplazar (las gestiona MapLibre), + y −, Inicio, Intro (seleccionar el país del centro) y Escape (quitar la selección).
- **Probado en:** Chromium sin GPU (SwiftShader), escritorio y móvil emulado. Ese Chromium da contexto WebGL aun con `failIfMajorPerformanceCaveat`, así que allí «Automático» usa MapLibre; el caso sin aceleración se prueba simulándolo. No se ha probado en Firefox ni Safari ni en móviles reales, y su rendimiento no se ha medido.

## Datos geográficos
`docs/data/countries-110m.json` contiene 177 unidades y se genera con `scripts/build-geo.mjs` (sólo para desarrollo):
- **Origen:** Natural Earth 1:110m Admin 0 Countries, versión v5.1.2 (la página de descarga la anuncia como 5.1.1). SHA-256 del GeoJSON de origen: `6866c877d39cba9c357620878839b336d569f8c662d3cfab4cb1dbe2d39c977f`.
- **Licencia:** dominio público ([condiciones de uso](https://www.naturalearthdata.com/about/terms-of-use/)). Se atribuye igualmente: «Made with Natural Earth».
- **Formato:** coordenadas cuantizadas a 0,01° y codificadas en deltas.
- **Nombres:** `Intl.DisplayNames('es')`, con el nombre en español de Natural Earth como respaldo.

## Rendimiento
| Medida (Chromium sin GPU, 2026-12-04) | Resultado |
| --- | --- |
| Globo listo, escritorio | ≈ 250 ms |
| Globo listo, Pixel 5 emulado con CPU ×4 | ≈ 850 ms |
| Rotación continua, escritorio | 60 fps |
| Rotación continua, Pixel 5 emulado con CPU ×4 | ≈ 55 fps (≈ 20 fps antes de la resolución adaptativa) |

Técnicas aplicadas:
- **Resolución adaptativa:** 1× mientras el globo se mueve y la densidad de píxeles del dispositivo (máximo 2) en reposo. En móviles el coste lo marca el relleno de píxeles.
- **Dibujo bajo demanda:** sólo con `requestAnimationFrame` cuando algo cambia. Una pestaña oculta no dibuja.
- **Descarte de la cara oculta** para países compactos.
- **Accesibilidad del movimiento:** la rotación automática viene apagada y se respeta `prefers-reduced-motion`.

## Accesibilidad y navegación sin mapa
- **«Ver sin mapa»** oculta el lienzo. Toda la funcionalidad sigue disponible en la tabla «Lugares con relaciones» (botones con `aria-pressed`) y en el panel de contexto.
- **Teclado en el lienzo:**
  - flechas: girar o desplazar;
  - `+` y `−`: zoom;
  - Inicio: vista inicial;
  - Intro: seleccionar el país del centro;
  - Escape: quitar la selección.
- **Estado anunciado:** el estado se anuncia en una región `aria-live`.
- **Móvil:** el diseño se adapta a partir de 760 px y no hay desbordes horizontales (probado en Pixel 5 emulado).

## Pruebas
- `tests/geo.test.js` (Node) cubre:
  - procedencia de los datos y país por punto (Bogotá, Madrid, París, Kinsasa, océano);
  - proyecciones, gran círculo, búsqueda y menciones (incluidas las ambiguas);
  - rechazo por falta de evidencia y todos los tipos de relación;
  - ontología v2, la cadena de acciones y el respaldo.
- `tests/browser/geo.spec.js` cubre:
  - el recorrido de 8 pasos;
  - las señales de YouTube simuladas (ubicación declarada, mención y restricción no se confunden; 0,0 descartado; nada persiste tras recargar);
  - la carga bajo demanda y el fallo aislado;
  - móvil con teclado y la lista sin mapa.
- Los dos motores pasan las mismas pruebas:
  - el proyecto `clasico` de Playwright ejecuta todas con el motor clásico elegido;
  - el proyecto `maplibre` repite `geo`, `earth`, `geo-audience`, `geo-news`, `streets`, `a11y`, `acceptance` y `own-analytics` con el motor predeterminado («Automático», que en ese Chromium es MapLibre). Para ello, `tests/helpers/geo.js` ofrece la superficie de dibujo de cada motor y la lectura de sus píxeles.
- `tests/globe-gl.test.js` (Node) y `tests/browser/globe-gl.spec.js` cubren el motor MapLibre:
  - elección guardada y validada;
  - GeoJSON de los 177 países y reproyección del relieve;
  - zoom equivalente al del clásico y estilo sin terceros;
  - colores de selección y de expediente medidos en pantalla;
  - clic, paso del ratón, relieve, Mapa 2D, recarga y vuelta al clásico;
  - conexiones, puntos, burbujas y textos (GeoJSON, antimeridiano, tamaño y umbral de zoom);
  - en pantalla: la conexión aparece y desaparece con su capa, la burbuja tiene el color de las señales y los números salen al acercar;
  - «Automático» con y sin aceleración, y el paso de la vista entre motores;
  - respaldo sin WebGL o sin el programa, móvil y accesibilidad.

## Límites conocidos
- La resolución 1:110m omite microestados e islas pequeñas: las coordenadas que caen ahí no se asignan a ningún país.
- Las coordenadas de grabación son un campo obsoleto de YouTube y pocos videos las tienen.
- `search.list` con `regionCode` gasta el cupo de búsqueda (100 llamadas al día por defecto).
- Las señales de YouTube viven en memoria: se pierden al recargar, por diseño (políticas de retención).
- Los módulos de investigación anteriores todavía escriben directamente en IndexedDB. Las asociaciones de lugar, las hipótesis y las decisiones creadas desde el globo sí pasan por acciones.

## Relieve (0.11.0)
- **Origen:** Natural Earth 1:50m «Natural Earth I with Shaded Relief and Water» (`NE1_50M_SR_W.zip`, descargado de naciscdn.org el 2026-12-04). SHA-256 del zip: `9e85417223414bbed425aea5dca0f0b4c5661fc94d4f14494140a21a08dfa450`; del TIFF 10800×5400: `22a4d66193002df6d4f1fa59655196cde48eba232fd7f60ed2f3bba5004a65ee`.
- **Transformación:** reducido con Lanczos a 2048×1024 y guardado como JPEG de calidad 82 (`docs/data/relief-ne1-50m-2048.jpg`, 250 KB).
- **Licencia:** dominio público. Se atribuye igualmente en el pie del mapa.
- **Uso:** opcional, sin servicios externos en ejecución. Es una ilustración cartográfica, no una imagen de satélite.

## Rendimiento del relieve (0.13.1)
- La textura se proyecta en `relief-worker.js` (Web Worker de módulo). El hilo principal sólo dibuja el último disco calculado. Se pide un cálculo cada vez: a 480 px mientras el globo se mueve y a 900 px cuando para.
- **Medición** (Chromium sin interfaz, CPU frenada 4×, rotación automática durante 3 s): sin worker, 28 tareas largas de unos 105 ms; con worker, ninguna. Es una medida de laboratorio, no de un dispositivo real concreto.
