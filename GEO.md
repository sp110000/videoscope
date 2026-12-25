# Inteligencia geográfica de VideoScope (0.6.0, revisada 2026-12-05)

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

Límites asumidos entonces: no hay teselas, relieve, ciudades ni fronteras subnacionales (desde 0.34.0 hay divisiones de primer nivel y calles opcionales; ver «Calles y departamentos»). Si se necesitan, la ruta es MapLibre con estilo y glifos autoalojados.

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
- **Desde 0.34.0, con el motor MapLibre, «Calles» ya no es otro mapa:** es un atajo al Mapa 2D del mismo motor con la capa «Calles de OpenStreetMap» encendida (ver la sección siguiente). El mapa aparte de esta sección sólo se usa con el motor clásico, que no tiene WebGL.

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
- **Relieve:** la misma imagen de Natural Earth 1:50m, reproyectada una vez a Web Mercator (2048×2048, hasta ±85,05°) en el navegador y dibujada como fuente `canvas`. Es pequeña (unos 20 km por píxel): de cerca se ve borrosa. Para verlo nítido está el relieve detallado (0.35.0, abajo).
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

## Calles y departamentos sobre el Globo y el Mapa 2D (0.34.0)
Paso 3 del plan: las calles y las divisiones del país dejan de ser un mapa aparte y se dibujan como capas encima del globo y del mapa, con el motor MapLibre. No se ha quitado nada: la vista «Calles» y el motor clásico siguen.

### Capa «Calles de OpenStreetMap» (sólo motor MapLibre)
- **Dónde:** «☰ Capas, vista y lugares» › Capas › «Calles de OpenStreetMap (proveedor)». Apagada por defecto. Con el motor clásico aparece desactivada, con la nota «Necesita el motor MapLibre (WebGL). Con el motor clásico, usa la vista «Calles»».
- **Qué hace:** descarga el estilo del proveedor elegido (OpenFreeMap o VersaTiles, los mismos de «Calles», gratuitos y sin clave) y añade sus fuentes y capas **debajo** de las nuestras: fronteras, selección, conexiones, burbujas, puntos y textos de VideoScope siguen encima. Se ve sobre el globo 3D y, al acercar, hasta el nivel de calle (zoom máximo 18), y también en el Mapa 2D.
- **Transición:** al acercar, el relleno de los países pasa de opaco (zoom 3) a casi transparente (zoom 9), las fronteras 1:110m se desvanecen hacia el zoom 7 y el contorno del país elegido se aclara. El océano, la retícula y el relieve propios se ocultan mientras la capa está puesta (el estilo del proveedor ya tiene su suelo y su agua).
- **Filtro del estilo** (`providerStyle` en `globe-gl.js`):
  - sólo se aceptan fuentes vectoriales, ráster o de relieve cuyas teselas estén en el mismo host del proveedor;
  - sólo capas de fondo o de esas fuentes;
  - glifos e iconos sólo del mismo host;
  - todo se renombra con el prefijo `osm:` para no chocar con lo propio;
  - un estilo que no tenga esa forma se rechaza.
  
  Así la CSP no cambia: sigue permitiendo sólo `tiles.openfreemap.org` y `tiles.versatiles.org`.
- **Consentimiento y privacidad:**
  - nada se pide al proveedor hasta marcar la capa (o abrir «Calles» y aceptar el aviso);
  - la nota de la capa dice que el proveedor recibe la IP y la zona que se mira;
  - la petición del estilo va sin credenciales y con 30 s de límite;
  - marcar la capa cuenta como aceptar el aviso de «Calles».
- **Créditos:** mientras la capa está puesta, el pie muestra OpenStreetMap, el proveedor y «Reportar un error del mapa», escritos por VideoScope. Al quitarla, vuelven los de Natural Earth.
- **Accesibilidad:** el lienzo se anuncia como «Mapa de calles de OpenStreetMap (proveedor) sobre el Globo/Mapa 2D, con tus lugares», con las mismas teclas. Con la capa puesta, + y − cambian un nivel entero de zoom.
- **Fallos:**
  - sin conexión, error del proveedor o 30 s sin respuesta: la capa se apaga sola y el estado lo explica, con la sugerencia de probar el otro proveedor;
  - los errores de teselas se avisan como mucho una vez cada 30 s.
- **Vista «Calles» con este motor:** es el Mapa 2D con la capa puesta. Si ya se aceptó el aviso (o «Cargar sin preguntar», o la capa ya estaba marcada), entra directamente; si no, muestra el aviso de siempre. Si el motor MapLibre falla, «Calles» vuelve al mapa aparte de 0.31.0.
- **Límites:**
  - a partir del zoom 7, con la capa puesta, un clic no selecciona país, porque las fronteras 1:110m no coinciden con el detalle de calle; la búsqueda, la lista y el teclado sí;
  - la calidad y la disponibilidad dependen del proveedor (servicios gratuitos sin garantía);
  - el relieve detallado (modelo de elevación) aún no existe: es el siguiente paso.

### Relieve detallado (0.35.0, sólo motor MapLibre)
- **Por qué:** el relieve básico es una imagen de 2048 px para todo el planeta. Al acercarse se veía borroso (MapLibre) o pixelado (clásico).
- **Dónde:** «☰ Capas, vista y lugares» › Vista › «Relieve detallado al acercar (Mapterhorn)», bajo «Relieve». Apagado por defecto; marcarlo enciende también el relieve básico, y apagar el relieve apaga los dos. No se recuerda al recargar.
- **Qué hace:** MapLibre descarga alturas (no imágenes) y en el navegador calcula, para cada píxel de la pantalla:
  - un color según la altura (verde en las tierras bajas, ocre y marrón en las montañas, blanco por encima de 5000 m; `color-relief`);
  - el sombreado de las laderas (`hillshade`, método «igor»).
  
  Por eso es nítido a cualquier zoom. Con él, el zoom del globo y del Mapa 2D llega a 12 (sin él, a 6), las fronteras 1:110m se desvanecen al acercar como con las calles, y la imagen de Natural Earth se desvanece entre los zooms 3 y 5. Mapterhorn pone el mar a 0 m: de −1,5 a 0,6 m es transparente (con margen, porque una GPU que lee las alturas con 16 bits obtiene −0,5 m) y se ve nuestro océano.
- **Con la capa de calles:** sólo el sombreado, más suave, encima del suelo, la vegetación y el agua del proveedor, y debajo de sus carreteras, edificios, fronteras y nombres (`demBefore` en `globe-gl.js`, para los esquemas de OpenFreeMap y VersaTiles). El resultado parece un mapa topográfico.
- **Datos:** [Mapterhorn](https://mapterhorn.com), proyecto de código abierto (BSD-3) de datos abiertos de elevación: 30 m en todo el mundo y más detalle en algunos países.
  - Teselas Terrarium en WebP de 512 px en `https://tiles.mapterhorn.com/{z}/{x}/{y}.webp`, hasta el zoom 12 en todo el mundo (por encima, MapLibre amplía el 12).
  - Gratuito, sin clave y, según su FAQ, sin límite de uso; permite uso comercial y guardar las teselas. Funciona gracias a donaciones y a Cloudflare: no garantiza disponibilidad.
  - Las fuentes de las alturas piden atribución: el pie del mapa enlaza a [mapterhorn.com/attribution](https://mapterhorn.com/attribution).
- **Privacidad:** nada se pide a Mapterhorn hasta marcar la opción, cuya nota lo dice. Su política de privacidad indica que guarda hasta 30 días la IP, la página de origen, el navegador y la ruta de cada petición (la zona que se mira).
- **CSP:** sólo se añadió `https://tiles.mapterhorn.com` a `connect-src`. Comprobado en Chromium: ninguna violación.
- **Fallos:** sin conexión, el estado lo dice y se ve el relieve básico (vuelve solo al recuperar la conexión). Un error de Mapterhorn se avisa como mucho una vez cada 30 s. Un 404 es mar abierto sin tesela, y no se avisa.
- **Aviso:** con el relieve básico y el motor MapLibre, al pasar del zoom 5 el estado sugiere una vez activar el detallado.
- **Clic:** con el relieve detallado y a partir del zoom 7, un clic no selecciona país, igual que con las calles.

### Terreno en 3D (0.36.0, sólo motor MapLibre)
- **Dónde:** «☰ Capas, vista y lugares» › Vista › «Terreno en 3D: inclinar y girar (Mapterhorn)», bajo el relieve detallado. Apagado por defecto y no se recuerda al recargar. Marcarlo enciende también el relieve detallado (y el básico), porque usa sus mismas alturas; apagar cualquiera de los dos lo apaga.
- **Qué hace:** MapLibre levanta el suelo con esas alturas (`setTerrain`, exageración × 1,5) y todo lo nuestro se dibuja encima: países, fronteras, divisiones, conexiones, burbujas, nombres y, si está la capa, las calles con sus edificios. Al activarlo la vista se inclina una vez (en el Mapa 2D, 60°; en el globo, de 20° con el globo entero a 60° desde el zoom 5, para que no se hunda bajo el borde) para que se note. Las montañas se ven a partir de la vista de un país; de lejos el planeta es casi liso, incluso exagerado.
- **Inclinar y girar** (sólo con el terreno activo; sin él, el mapa sigue mirando desde arriba con el norte arriba, como siempre):
  - botón «3D» bajo + − ⟲: inclina la vista o vuelve a mirar desde arriba con el norte arriba (`aria-pressed` dice si está inclinada);
  - ratón: arrastrar con el botón derecho, o con Ctrl;
  - pantalla táctil: dos dedos;
  - teclado, con el mapa enfocado: Mayúsculas y ↑ ↓ inclinan, Mayúsculas y ← → giran (el nombre accesible del mapa lo dice);
  - ⟲ y el cambio entre Globo 3D y Mapa 2D vuelven a la vista inicial, sin inclinación.
- **Hasta dónde:** 75° como máximo. Inclinado y cerca se ve el horizonte; el cielo y la bruma lejana van en los azules de nuestro océano (`skyStyle(true)` en `globe-gl.js`). Al apagar el terreno se reponen exactamente el cielo y la atmósfera de antes (`skyStyle(false)`).
- **Datos:** las mismas teselas de Mapterhorn que el relieve detallado, en una segunda fuente (`dem-terrain`), como recomienda MapLibre para no mezclar el sombreado con el terreno. Mapterhorn permite guardarlas una semana en caché (`Cache-Control: public, max-age=604800`), así que el navegador reutiliza lo ya descargado. No hay hosts nuevos ni cambios en la CSP.
- **Coste:** exige más a la tarjeta gráfica que la vista plana, sobre todo muy inclinado (se ven y descargan más zonas hacia el horizonte).
- **Sin conexión:** como el relieve detallado, se apaga (vuelve a mirar desde arriba) y vuelve solo al recuperar la conexión.
- **Clic:** igual que con el relieve detallado: a partir del zoom 7 un clic no selecciona país.

### Relieve básico en el motor clásico (0.35.0)
El motor clásico no puede usar las alturas (no tiene WebGL), pero ya no se ve pixelado. Antes pintaba el disco entero a 900 px como máximo y lo ampliaba. Ahora pinta sólo la parte visible del globo, a la resolución de la pantalla (hasta 1100×1100 en reposo y 480×480 en movimiento), con interpolación bilineal (`paintOrthographic` con ventana y `smooth`). De cerca sigue borroso, porque la imagen tiene unos 20 km por píxel, pero ya no hay bloques.

### Capa «Departamentos, estados y provincias» (los dos motores)
- **Dónde:** «☰ Capas» › «Departamentos, estados y provincias del país elegido». Encendida por defecto.
- **Qué hace:** al elegir un país, dibuja sus divisiones de primer nivel (departamentos de Colombia, estados de EE. UU., provincias, regiones…) con línea discontinua fina y sus nombres donde caben sin solaparse entre sí, con las burbujas ni con el nombre del país. Al pasar el ratón por el país elegido, la etiqueta añade «· división: nombre».
- **Datos:** Natural Earth 1:10m Admin 1 – States, Provinces, v5.1.2 (dominio público, «Made with Natural Earth»). SHA-256 del GeoJSON de origen: `22d0e3ad85eb3e27f17cabf8ba2d50e554fbc27a87796ff891d958185da62fb5`.
  - `scripts/build-regions.mjs` (sólo desarrollo, sin dependencias) los simplifica con Douglas–Peucker (tolerancia 0,01°, unos 1 km), cuantiza a milésimas de grado y codifica en diferencias.
  - Sale un archivo por país en `docs/data/regions/` (177 países, 4134 divisiones, 3,1 MB en total; 1,1 MB comprimidos) más `index.json`.
  - Colombia ocupa 30 KB (12 KB comprimidos); Rusia, el mayor, 267 KB.
- **Nombres:** el campo `name` de Natural Earth (nombre local habitual, p. ej. «Bayern», «Antioquia»), no `name_es`: en esta versión algunos nombres en español son erróneos (Prizren aparece como «Municipio de Plužine», Tolima como «del Tolima»). Tampoco se usa el tipo de división, que está desactualizado (Amazonas, en Colombia, figura como «Comisaría»).
- **Bajo demanda y sin terceros:** se descarga `index.json` y el archivo del país sólo al elegir un país con la capa encendida. Ambos son del propio sitio. Quedan en memoria y el Service Worker los guarda al usarlos, así que funcionan sin conexión los países ya vistos. Si falla la descarga, el estado lo dice y no se reintenta en bucle.
- **Sólo dibujo y orientación:** las divisiones no son lugares de la ontología, no se les asocia nada y no cambian ninguna relación. Las fronteras son *de facto*, como las de los países.
- **Precisión:** del orden de 1 km. Sirven para orientarse, no para decidir si un punto concreto cae a un lado u otro de un límite.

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

## Recordar capas, polos y ligereza (0.37.0)
- **Recordar mis capas** (opcional, apagado por defecto): `geo-prefs.js` guarda en `localStorage` (`videoscope:geo-layers`, versión 1) qué interruptores de «Vista» y capas quedaron marcados. Al cargar se vuelven a marcar disparando el mismo evento `change`, así cada capa se comporta como al marcarla a mano (las de terceros los contactan entonces). Lo dañado se ignora; desmarcar la opción lo borra.
- **Casquetes polares:** MapLibre cierra cada polo (más allá de 85,05°) con el color de los rellenos que tocan el borde del mundo o, si no hay, con el fondo. Dos capas `polar-caps-n` y `polar-caps-s` (banda de 84,9° al borde, color constante por capa) continúan el relieve: el color medio de la fila de la imagen en ese borde, o el de la escala de alturas con el relieve detallado. Van sobre el relieve y bajo la retícula; con el terreno en 3D la orilla de la textura es uniforme y el casquete ya no sale en abanico.
- **Ligereza:** rotación en pausa fuera de pantalla (`IntersectionObserver`), consulta del ratón limitada a un fotograma y `maxzoom` en las fuentes GeoJSON (países 6, retícula 4, divisiones 10).

## Ciudades y pines (0.38.0)
- **Datos:** Natural Earth 1:10m Populated Places (dominio público), reducido por `scripts/build-cities.mjs` a id, nombre (NAME_ES o NAME), longitud y latitud (milésimas de grado), MIN_ZOOM, ISO alfa-2, tipo de capital y POP_MAX. Fuente, versión y SHA-256 del GeoJSON de origen van en `docs/data/cities.json`. Se carga sólo con la capa o el formulario de pin (`cities.js`).
- **Dibujo:** capa `cities` (círculos, filtro por zoom) y nombres en HTML como el resto (máximo 40, los más grandes a la vista) en MapLibre; en el clásico, el mismo criterio con el zoom traducido a la escala de MapLibre.
- **Pines:** un campo opcional `pin` en la asociación de un objeto con un país (`places[]`): ciudad de Natural Earth de ese país, coordenadas, justificación, fuente, fecha y autor. La relación sigue siendo con el país; el pin sólo la precisa. `validPin` descarta pines incompletos (se dibuja sólo el país). Acciones `place.pin` (exige asociación previa, ciudad del mismo país, justificación y fuente) y `place.unpin`.

## Búsqueda de ciudades (0.39.0)
- `searchCities` (en `cities.js`): sin acentos ni mayúsculas; exacta, comienzo, comienzo de palabra o (3+ letras) contenida; desempate por población. «Ciudad, País» filtra por los nombres del país.
- Orden en el buscador: nombre exacto de país → nombre exacto de ciudad → mejor país → mejor ciudad. La ciudad elegida selecciona su país y queda en `S.found` (círculo amarillo en el clásico, «◉ nombre» en MapLibre).
- Los datos son los de la capa «Ciudades» (`data/cities.json`, en la caché del Service Worker): funciona sin conexión.

## Audiencia: cifras y cambio (0.40.0)
- `audienceSummary` (geo-model.js) resume el informe de país más reciente: periodo, total identificado (sin «ZZ»), los países con más visualizaciones y, sólo con un informe anterior comparable (mismo canal, mismos días, sin solaparse; regla de `audienceInCountry`), el cambio por país. Los países ausentes en un informe no se comparan.
- Modo `cambio` de «Colorear por»: escala divergente (verde sube, rojo baja) por el cambio absoluto; sin informe comparable no se colorea nada.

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
- Calles y departamentos (0.34.0):
  - `tests/globe-gl.test.js`:
    - filtro del estilo del proveedor (hosts, capas, prefijo `osm:`) y opacidades al acercar;
    - los 177 archivos de divisiones existen y pesan menos de 400 KB;
    - decodificación y punto en división (Medellín → Antioquia, Cali → Valle del Cauca, Múnich → Bayern, Los Ángeles → California);
    - textos sin solaparse.
  - `tests/browser/streets.spec.js`:
    - con MapLibre, la capa pinta las calles (proveedor simulado) sobre el globo, cambia créditos y nombre accesible, y «Calles» entra sin volver a preguntar;
    - con el clásico, la capa aparece desactivada con su nota.
  - `tests/browser/globe-gl.spec.js` comprueba en los dos motores que las divisiones se piden sólo al elegir un país, sólo al propio sitio, que la etiqueta dice «división: Meta» en el centro de Colombia y que la capa las quita.
  - Además se comprobó a mano con OpenFreeMap real en Chromium: calles sobre el globo y a nivel de calle en Antioquia, sin otros hosts.
- Relieve detallado (0.35.0):
  - `tests/globe-gl.test.js`: fuente de alturas (sólo el host de Mapterhorn, Terrarium, 512 px, zoom 12), colores por altura (el mar transparente), capas con y sin calles, posición bajo las carreteras de los dos esquemas de proveedor, desvanecimiento de la imagen básica;
  - `tests/streets.test.js`: la CSP incluye Mapterhorn y ningún comodín;
  - `tests/geo.test.js`: la pintura por ventana del clásico coincide con la del disco entero y el muestreo bilineal mezcla texeles (también a través del antimeridiano);
  - `tests/browser/globe-gl.spec.js`, con alturas sintéticas generadas por la prueba (nunca el servicio real):
    - nada se pide a Mapterhorn hasta marcarlo;
    - sólo teselas de su host hasta el zoom 12;
    - el color medido en pantalla es el de la altura servida;
    - créditos y vuelta al relieve básico, sin violaciones de CSP;
    - sobre las calles, la sombra de una ladera se ve encima del suelo del proveedor (la prueba falla sin el arreglo);
    - con el clásico, la opción está desactivada y lo explica.
  - Comprobado a mano con Mapterhorn real en Chromium: Andes colombianos y sierra de Perijá desde el globo hasta el zoom 12, y sobre el mapa de calles de OpenFreeMap.
- Terreno en 3D (0.36.0):
  - `tests/globe-gl.test.js`: segunda fuente con las mismas teselas (y distinta de la del sombreado), exageración e inclinación dentro de límites, y el cielo con terreno y sin él (sin él, el mismo de antes, con las mismas propiedades para poder reponerlo);
  - `tests/browser/globe-gl.spec.js`, con alturas sintéticas (nunca el servicio real):
    - nada se pide hasta marcarlo, y marcarlo enciende el relieve detallado y el básico;
    - sólo teselas de Mapterhorn hasta el zoom 12, sin violaciones de CSP;
    - el botón «3D» aparece, la vista se inclina una vez y el nombre accesible explica el teclado;
    - mirando desde arriba, la esquina superior es suelo; inclinada al máximo con Mayúsculas y ↑, aparece el cielo (color medido en pantalla);
    - ⟲, el Globo 3D y la auditoría de accesibilidad (que obligó a oscurecer el botón activo, por contraste);
    - al apagar el relieve detallado se apagan el terreno, el botón y la ayuda de teclado;
    - con el clásico, la opción está desactivada y lo explica.
  - Esa prueba y las dos del relieve detallado con MapLibre corren al final, una tras otra y sin nada más a la vez (proyecto «webgl-pesado» de `playwright.config.js`): dibujadas por la WebGL por software de la CI, cargan tanto sus dos núcleos que ellas y las pruebas que corrían a la vez fallaban por tiempo.
  - Comprobado a mano con Mapterhorn real en Chromium: Andes colombianos inclinados desde el globo, Bogotá y Monserrate con las calles y edificios de OpenFreeMap, giro con el teclado.

## Límites conocidos
- La resolución 1:110m omite microestados e islas pequeñas: las coordenadas que caen ahí no se asignan a ningún país.
- Las coordenadas de grabación son un campo obsoleto de YouTube y pocos videos las tienen.
- `search.list` con `regionCode` gasta el cupo de búsqueda (100 llamadas al día por defecto).
- Las señales de YouTube viven en memoria: se pierden al recargar, por diseño (políticas de retención).
- Los módulos de investigación anteriores todavía escriben directamente en IndexedDB. Las asociaciones de lugar, las hipótesis y las decisiones creadas desde el globo sí pasan por acciones.

## Relieve básico (0.11.0)
- **Origen:** Natural Earth 1:50m «Natural Earth I with Shaded Relief and Water» (`NE1_50M_SR_W.zip`, descargado de naciscdn.org el 2026-12-04). SHA-256 del zip: `9e85417223414bbed425aea5dca0f0b4c5661fc94d4f14494140a21a08dfa450`; del TIFF 10800×5400: `22a4d66193002df6d4f1fa59655196cde48eba232fd7f60ed2f3bba5004a65ee`.
- **Transformación:** reducido con Lanczos a 2048×1024 y guardado como JPEG de calidad 82 (`docs/data/relief-ne1-50m-2048.jpg`, 250 KB).
- **Licencia:** dominio público. Se atribuye igualmente en el pie del mapa.
- **Uso:** opcional, sin servicios externos en ejecución. Es una ilustración cartográfica, no una imagen de satélite. Para el detalle al acercar, ver «Relieve detallado» (0.35.0).

## Rendimiento del relieve (0.13.1)
- La textura se proyecta en `relief-worker.js` (Web Worker de módulo). El hilo principal sólo dibuja el último disco calculado. Se pide un cálculo cada vez: a 480 px mientras el globo se mueve y a 900 px cuando para.
- **Medición** (Chromium sin interfaz, CPU frenada 4×, rotación automática durante 3 s): sin worker, 28 tareas largas de unos 105 ms; con worker, ninguna. Es una medida de laboratorio, no de un dispositivo real concreto.
