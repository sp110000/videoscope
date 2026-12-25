# Changelog

Los cambios se documentan de forma cronológica. La fecha usa la zona horaria del proyecto, America/Bogota.

## Mantenimiento — 2026-12-25 (sin cambios en la web)

- **Seguridad:** retirada la aplicación antigua en Python/Streamlit con sus pruebas y dependencias. Exigía Pillow, con una vulnerabilidad sin versión corregida (GHSA-rr9w-vmjp-9cg9). El control de seguridad sigue revisando secretos, Actions fijadas y dependencias de Node.

## [0.40.1] — 2026-12-25 — Publicada en `main` (caché v64)

- **Corrección: océano verde con el relieve detallado en algunas tabletas y teléfonos.** El mar sólo era transparente a exactamente 0 m; una GPU que lee las alturas con 16 bits obtiene −0,5 m y lo pintaba como tierra. Ahora es transparente entre −1,5 y 0,6 m. Pendiente de confirmar en el dispositivo donde se vio.
- **Corrección: al activar «Terreno en 3D», el globo se hundía bajo el borde inferior.** Con el globo entero a la vista la inclinación es suave (20°) y crece hasta 60° al acercar; al alejar, vuelve a la que corresponde.
- **Corrección: la atmósfera quemaba en blanco la parte lejana del globo inclinado.** Con el terreno en 3D es más tenue.

## [0.40.0] — 2026-12-06 — Publicada en `main` (caché v63)

- **Vista de audiencia con cifras.** Con «Colorear por: Tu audiencia», la leyenda muestra ahora el informe que se usa (canal, periodo, días, fuente), el total de visualizaciones con país identificado, una escala de 0 % al máximo y los cinco países con más visualizaciones (cifra y porcentaje).
- **Nuevo «Colorear por: Cambio de tu audiencia (frente al periodo anterior)».** Verde donde hubo más visualizaciones y rojo donde hubo menos, con escala y listas «Más suben» y «Más bajan».
  - Sólo si existe un informe anterior comparable: mismo canal, mismo número de días y sin solaparse (la misma regla que ya usaba el panel del país). Si no, no se colorea nada y se dice por qué.
  - Un país que falta en uno de los dos informes no se compara: no se supone cero.
- **Corrección:** el porcentaje de un país se calcula sobre las visualizaciones con país identificado; antes las de «ZZ» (no identificado) también entraban en el total.
- Todo sale de informes autorizados (YouTube Analytics con tu OAuth, o importados); nada se estima ni se inventa.

## [0.39.0] — 2026-12-06 — Publicada en `main` (caché v62)

- **Buscar ciudades.** El buscador del globo («Buscar país o ciudad») encuentra también las 7342 ciudades y pueblos de Natural Earth, sin conexión una vez descargados (desde este mismo sitio, al escribir dos letras o al buscar).
  - Sugiere «Ciudad, País» mientras escribes. Sin acentos ni mayúsculas: «medellin» encuentra Medellín.
  - Al elegir una ciudad se selecciona su país, la vista se acerca a ella (lo más que permite el mapa) y queda marcada con un círculo amarillo y su nombre. El estado dice su población como estimación de Natural Earth.
  - El nombre exacto de un país sigue ganando («Perú», «México»); «Ciudad, País» busca siempre la ciudad de ese país («Cartagena, España»).

## [0.38.0] — 2026-12-06 — Publicada en `main` (caché v61)

- **Capa «Ciudades (Natural Earth)»** en «Capas y filtros», en los dos motores. Apagada por defecto: sólo al marcarla se descarga `data/cities.json` (400 KB; 160 KB comprimidos) desde este mismo sitio, y queda en la caché para usarla sin conexión.
  - 7342 ciudades y pueblos de Natural Earth 1:10m Populated Places (dominio público; versión, enlace y huella SHA-256 dentro del archivo; `scripts/build-cities.mjs` lo genera). Nombres en español cuando Natural Earth los trae.
  - Aparecen más al acercar, según el zoom que sugiere Natural Earth; las capitales, más grandes. Con un país elegido, sus capitales de departamento salen antes. Como mucho 40 nombres a la vez, para no recargar el globo.
  - Sólo ubican ciudades: no dicen nada de tu audiencia ni de dónde se grabó algo.
- **Pines: fijar una asociación en una ciudad.** En el panel del país, cada objeto que asociaste tiene «📍 Fijar en una ciudad».
  - Se elige una ciudad de ese país (lista de Natural Earth, por población). Hacen falta una justificación y una fuente: sin ellas no se fija nada. La ciudad nunca se adivina.
  - El pin se ve en el globo y el mapa (punto rojo con su nombre), y en el panel con su justificación, fuente y fecha. «Quitar la ciudad» lo retira y la asociación sigue en el país.
  - Acciones nuevas `place.pin` y `place.unpin` (registradas en el historial de acciones). El respaldo valida el pin (ciudad, coordenadas, justificación y fuente).

## [0.37.0] — 2026-12-06 — Publicada en `main` (caché v60)

- **«Recordar mis capas en este dispositivo»** (☰ Capas, vista y lugares › Vista). Apagado por defecto.
  - Activado, guarda en este navegador (localStorage, sin cuenta ni red) qué opciones de vista y capas dejaste: noche y día, relieve, relieve detallado, terreno en 3D, calles sobre el globo y las capas de «Capas y filtros». Al volver a abrir el globo las vuelve a marcar, exactamente como si lo hicieras a mano.
  - Las capas que descargan de terceros (Mapterhorn, el proveedor de calles) los contactan igual que al marcarlas; con el motor clásico esas opciones siguen desactivadas y no se restauran.
  - Desmarcarlo borra lo guardado. Datos guardados dañados o de otra versión se ignoran.
- **Polos sin círculo.** Más allá de 85° el globo MapLibre cerraba los polos con el color del océano (un disco oscuro con el relieve) o con un abanico de rayas con el terreno en 3D. Ahora una banda fina al borde del mundo continúa el color del relieve en cada polo (el de la imagen de Natural Earth, o el de la escala de alturas con el relieve detallado), y el casquete sale de un color uniforme. Se pierde a la vista una franja de unos 17 km junto a los 85°.
- **Más ligero, sin perder nada:**
  - La rotación automática (ambos motores) se detiene mientras el globo está fuera de la pantalla (al desplazarte por la página) y sigue al volver.
  - El paso del ratón sobre el globo MapLibre hace como mucho una consulta por fotograma.
  - Fronteras, retícula y divisiones dejan de generarse en teselas más finas de lo que su escala (1:110m, 1:10m) aporta: MapLibre amplía las ya hechas.

## [0.36.0] — 2026-12-06 — Publicada en `main` (caché v59)

- **Terreno en 3D (motor MapLibre).** Nueva opción en «☰ Capas, vista y lugares» › Vista, bajo el relieve detallado: «Terreno en 3D: inclinar y girar (Mapterhorn)».
  - Las montañas se levantan con las mismas alturas del relieve detallado (exageradas × 1,5), y encima se ven los países, las divisiones, las burbujas, los nombres y, con la capa, las calles y sus edificios.
  - Al activarlo la vista se inclina una vez. Se inclina y se gira con el nuevo botón «3D» (bajo + − ⟲), arrastrando con el botón derecho o con Ctrl, con dos dedos, o con Mayúsculas y las flechas. El botón y ⟲ vuelven a mirar desde arriba con el norte arriba.
  - Hasta 75° de inclinación: de cerca se ve el horizonte, con un cielo y una bruma en los azules del océano del globo.
  - Sin el terreno, todo sigue como antes: sin inclinación ni giro y con el mismo cielo.
- **Datos y privacidad:** las mismas teselas de Mapterhorn que el relieve detallado (el navegador reutiliza lo ya descargado), sin hosts nuevos ni cambios en la política de seguridad. Apagado por defecto, no se recuerda al recargar y necesita el relieve detallado: marcarlo lo activa y apagarlo apaga el terreno. Con el motor clásico aparece desactivado y explica por qué.
- **Arreglo:** al activar el relieve detallado (o el terreno) con el relieve básico aún sin cargar, el aviso «Relieve cargado» tapaba el del relieve detallado. Ahora sólo aparece si no se dijo nada después.
- **Accesibilidad:** el botón «3D» indica con `aria-pressed` si la vista está inclinada, con contraste suficiente (la auditoría detectó 3,3:1 en el primer color y se oscureció). El nombre accesible del mapa explica el teclado mientras el terreno está activo. El botón cambia de estado en cuanto se pulsa, sin esperar a que acabe el movimiento (en equipos lentos puede tardar unos segundos), y se ajusta a la vista real al terminar.
- **Pruebas:**
  - unitarias: fuente del terreno, exageración, límites de inclinación y el cielo con terreno y sin él;
  - de navegador, con alturas sintéticas (nunca el servicio real): nada se pide antes de activarlo, el botón y el teclado inclinan y giran, aparece el cielo al inclinar (color medido en pantalla), ⟲, Globo 3D, accesibilidad, apagado y estado en el clásico.
  - Pasan 229 unitarias y 147 de navegador. Las tres pruebas WebGL más pesadas (relieve detallado y terreno) corren al final, una tras otra (proyecto «webgl-pesado»): en los dos núcleos de la CI fallaban por tiempo, ellas y las que corrían a la vez.
  - Comprobado a mano con Mapterhorn real en Chromium: Andes colombianos, y Bogotá y Monserrate con las calles de OpenFreeMap.
- Ayuda, privacidad, GEO.md, SECURITY.md, README, PRUEBAS.md y CHANGELOG actualizados.

## [0.35.0] — 2026-12-06 — Publicada en `main` (caché v58)

- **Relieve detallado al acercar (motor MapLibre).** Nueva opción en «☰ Capas, vista y lugares» › Vista, bajo «Relieve».
  - En vez de una imagen, se descargan alturas del terreno (30 m en todo el mundo). El navegador calcula con ellas el color según la altura y el sombreado de las montañas, así que se ve nítido a cualquier zoom.
  - Con él, el Globo 3D y el Mapa 2D se acercan hasta el zoom 12 (antes 6), y las fronteras simplificadas se desvanecen al acercar.
  - Sobre la capa de calles sombrea las laderas por debajo de carreteras, edificios y nombres, como un mapa topográfico.
- **Datos:** Mapterhorn (código abierto BSD-3, datos abiertos), gratuito, sin clave ni límite de uso. Créditos en el pie del mapa con enlace a las fuentes de las alturas.
- **Privacidad:**
  - apagado por defecto y no se recuerda al recargar;
  - nada se pide a Mapterhorn hasta marcarlo, y la nota avisa de que recibe tu IP y la zona que miras;
  - la política de seguridad sólo añade `tiles.mapterhorn.com`;
  - sin conexión se ve el relieve básico de este sitio, como hasta ahora.
- **El relieve básico ya no se ve pixelado en el motor clásico:** se pinta sólo la parte visible del globo, a la resolución de la pantalla y con interpolación. De cerca sigue borroso, porque es una imagen de unos 20 km por píxel; el detallado necesita WebGL.
- **Arreglo:** el sombreado puesto antes que las calles quedaba debajo del mapa de calles hasta el siguiente redibujado. Una prueba lo comprueba y falla sin el arreglo.
- **Pruebas:**
  - unitarias: fuente de alturas, colores por altura, orden de capas con los esquemas de OpenFreeMap y VersaTiles, CSP, y pintura por ventana y bilineal del clásico;
  - de navegador, con alturas sintéticas (nunca el servicio real): nada se pide antes de activarlo, color medido en pantalla, créditos, sombreado sobre las calles y estado en el clásico.
  - Pasan 227 unitarias y 145 de navegador.
  - Comprobado a mano con Mapterhorn real en Chromium (Andes colombianos).
- Ayuda, privacidad, GEO.md, SECURITY.md, README, PRUEBAS.md y CHANGELOG actualizados.

## [0.34.1] — 2026-12-05 — Publicada en `main` (caché v57)

- **Los botones + − ⟲ ya no quedan debajo del panel del país.** En pantallas anchas, con un país elegido, el panel tapaba los botones de zoom y costaba acercarse hasta las calles. Ahora se colocan a la izquierda del panel, y vuelven a su sitio al cerrarlo. La prueba de las divisiones lo comprueba en los dos motores (falla sin el arreglo).

## [0.34.0] — 2026-12-05 — Publicada en `main` (caché v56)

- **Calles como capa del Globo 3D y del Mapa 2D (paso 3, motor MapLibre):**
  - en «☰ Capas, vista y lugares» › Capas, «Calles de OpenStreetMap» pone el mapa de calles del proveedor elegido (OpenFreeMap o VersaTiles, gratuitos y sin clave) **debajo** de tus lugares;
  - se ve sobre el globo y, al acercar, hasta el nivel de calle (zoom 18), y también en el Mapa 2D;
  - al acercar, los países se aclaran, las fronteras 1:110m se desvanecen y el país elegido sigue marcado;
  - burbujas, conexiones, puntos, textos, selección, búsqueda y teclado siguen funcionando encima.
- **«Calles» deja de ser otro mapa:** con el motor MapLibre es un atajo al Mapa 2D con esa capa puesta. Si ya aceptaste el aviso (o marcaste la capa), entra sin volver a preguntar. Con el motor clásico (sin WebGL) la capa aparece desactivada con una nota, y «Calles» sigue mostrando el mapa aparte de 0.31.0: no se quitó nada.
- **Privacidad de la capa:**
  - apagada por defecto y no se recuerda al recargar;
  - nada se pide al proveedor hasta marcarla, y su nota avisa de que el proveedor recibe tu IP y la zona que miras;
  - los créditos de OpenStreetMap y «Reportar un error del mapa» aparecen mientras está puesta.
- **Seguridad de la capa:** del estilo del proveedor sólo se usan fuentes, glifos e iconos servidos por su propio host, con nombres propios (`osm:`) que no pueden sustituir las capas de VideoScope. La política de seguridad no cambia. Si el proveedor falla, la capa se apaga sola y lo explica.
- **Nueva capa «Departamentos, estados y provincias del país elegido»** (encendida, en los dos motores):
  - al elegir un país se dibujan sus divisiones de primer nivel con línea discontinua y sus nombres donde caben, sin taparse entre sí ni tapar las burbujas;
  - al pasar el ratón, la etiqueta dice en qué división estás (p. ej. «división: Meta»);
  - **datos:** Natural Earth 1:10m Admin 1 v5.1.2 (dominio público), simplificados a unos 1 km con `scripts/build-regions.mjs`, un archivo por país (177 países, 4134 divisiones; Colombia pesa 12 KB comprimido), servidos por este sitio;
  - se descargan sólo al elegir un país y el Service Worker los guarda para usarlos sin conexión;
  - son dibujo y orientación: no son lugares de la ontología y no se les asocia nada.
- **Pruebas:**
  - unitarias:
    - filtro del estilo del proveedor;
    - opacidades al acercar;
    - los 177 archivos de divisiones;
    - divisiones con sus ciudades (Medellín → Antioquia, Múnich → Bayern, Los Ángeles → California);
    - datos dañados descartados;
    - textos sin solaparse.
  - de navegador:
    - la capa de calles en el globo con un proveedor simulado (píxeles, créditos, nombre accesible, «Calles» sin volver a preguntar);
    - su estado desactivado en el clásico;
    - las divisiones en los dos motores (sólo se piden al propio sitio y al elegir un país).
  - Pasan 222 unitarias y 142 de navegador.
  - Además se comprobó a mano con OpenFreeMap real en Chromium: calles sobre el globo y a nivel de calle en Antioquia, sin contactar otros hosts.
- **Límites:**
  - con la capa puesta y a partir del zoom 7, un clic no selecciona país (la búsqueda, la lista y el teclado sí);
  - el relieve propio se oculta mientras se ven las calles;
  - las divisiones tienen una precisión de alrededor de 1 km;
  - el relieve detallado (modelo de elevación) aún no existe;
  - probado sólo en Chromium.
- Ayuda, privacidad, GEO.md, SECURITY.md, README y PRUEBAS.md (pasos 12 y 13) actualizados.

## [0.33.0] — 2026-12-05 — Publicada en `main` (caché v55)

- **El motor MapLibre pasa a ser el principal, con el clásico de respaldo.** En «☰ Capas, vista y lugares» › Vista › «Motor del Globo y del Mapa 2D» hay tres opciones:
  - **Automático (recomendado, nuevo predeterminado):** MapLibre si el navegador dibuja WebGL con aceleración; si no, o si algo falla, el clásico, sin alarma. La nota del selector dice cuál se usa y por qué.
  - **MapLibre (WebGL):** también con WebGL por software (puede ir lento).
  - **Clásico (sin WebGL):** el de siempre, que no se ha quitado ni cambiado.
  - Quien eligió un motor en 0.32.0 lo conserva.
- **Paridad con el clásico (paso 2):** el motor MapLibre dibuja, con los mismos datos y reglas:
  - las conexiones entre lugares (continuas del expediente, discontinuas de canal a video, por el camino corto también a través del antimeridiano);
  - los puntos de ubicación declarada;
  - las burbujas con su tamaño y color (expediente o señales);
  - el número de relaciones al acercar (desde 1,4×), y «nombre · número» del país elegido;
  - las capas «Conexiones entre lugares» y «Puntos» los muestran u ocultan.
- **Textos sin glifos ni terceros:** son HTML con la fuente del sistema, se ocultan detrás del globo y la lista de lugares dice lo mismo para los lectores de pantalla.
- **Cambiar de motor conserva la vista:** el centro y el zoom pasan de uno a otro en los dos sentidos.
- **Accesibilidad:** el lienzo de MapLibre se anuncia como el clásico («globo interactivo» o «mapa interactivo», con sus teclas) y responde a flechas, +, −, Inicio, Intro y Escape.
- **Descarga:** con «Automático», MapLibre (unos 470 KB comprimidos) se descarga del propio sitio la primera vez que se abre el globo o el mapa, y queda guardado. Sigue sin pedirse nada a terceros y la política de seguridad no cambia.
- **Pruebas:**
  - el proyecto `clasico` de Playwright ejecuta todo con el motor clásico elegido; el proyecto `maplibre` repite globo, mapa, «Calles», accesibilidad, aceptación y analítica propia con el motor predeterminado;
  - pruebas nuevas, unitarias y de navegador: conexiones, puntos, burbujas y textos; capa de conexiones medida en pantalla; «Automático» con y sin aceleración (simulada); paso de la vista entre motores.
- **Límites:**
  - por la cámara en perspectiva, el centro del globo de MapLibre se ve como un tercio más grande que en el clásico con el mismo contorno;
  - su Mapa 2D usa Mercator (hasta ±85°);
  - probado sólo en Chromium sin GPU (que cuenta como acelerado, así que allí «Automático» usa MapLibre); no en Firefox, Safari ni móviles reales, y sin medir su rendimiento.
- Ayuda, privacidad, GEO.md, SECURITY.md, README y PRUEBAS.md (paso 13) actualizados.

## [0.32.0] — 2026-12-05 — Publicada en `main` (caché v54)

- **Nuevo motor del Globo 3D y del Mapa 2D, opcional y en pruebas: MapLibre (WebGL).** Es el paso 1 para poder añadir calles y relieve detallado sobre el globo. Se elige en «☰ Capas, vista y lugares» › Vista › «Motor del Globo y del Mapa 2D» y la elección se guarda en el dispositivo. El motor clásico (canvas, sin WebGL) sigue siendo el predeterminado; no se quitó nada.
- **Misma base, sin terceros:**
  - el motor nuevo dibuja con un estilo propio las fronteras de Natural Earth del sitio, la retícula, el relieve (reproyectado a Mercator en el navegador), noche y día, los mismos colores (una función compartida con el clásico) y los contornos de selección y paso del ratón;
  - no usa teselas, fuentes ni servicios externos, y la política de seguridad no cambia;
  - MapLibre se descarga del propio sitio sólo al elegir este motor.
- **Selección y clic:**
  - un clic en un país lo selecciona y lo centra, y un clic fuera del globo quita la selección;
  - la búsqueda, la lista, la región, +, −, ⟲, la rotación automática y el teclado (Inicio, Intro, Escape) funcionan igual que en el clásico;
  - el globo se ve del mismo tamaño y los países se encuadran igual.
- **Respaldo automático:** sin WebGL, si el programa no se descarga, si no carga en 20 s o si el navegador retira el contexto WebGL, VideoScope vuelve solo al motor clásico y lo explica.
- **Pruebas en los dos motores:** un segundo proyecto de Playwright («maplibre») repite las pruebas del globo, el mapa, «Calles» y accesibilidad con el motor nuevo. Las 89 pruebas existentes no se tocaron salvo para pedir la superficie de dibujo de cada motor. Hay pruebas nuevas, unitarias y de navegador, para el motor (colores medidos en pantalla, clic, relieve, respaldo, móvil y accesibilidad). En total pasan 126 pruebas de navegador y 214 unitarias.
- **Límites:**
  - el motor nuevo aún no dibuja las conexiones, los puntos ni las burbujas con el número de relaciones y los nombres (paso 2);
  - su Mapa 2D usa Mercator;
  - probado sólo en Chromium sin GPU; no en Firefox, Safari ni móviles reales, y sin medir su rendimiento.
- Ayuda, privacidad, GEO.md, SECURITY.md, README y PRUEBAS.md (nuevo paso 13) actualizados.

## [0.31.0] — 2026-12-05 — Publicada en `main` (caché v53)

- **Nueva vista «Calles»:** mapa de calles, edificios, ríos y lugares de OpenStreetMap, junto a «Globo 3D» y «Mapa 2D» (menú y barra). Comparte la barra, los paneles, el panel del país y la selección: al elegir un país, el mapa lo encuadra dejando sitio al panel. Los botones +, − y ⟲ actúan sobre el mapa de calles. El Globo 3D y el Mapa 2D propios no cambian.
- **Sin coste, sin clave y bajo demanda:** el mapa viene de OpenFreeMap (predeterminado) o VersaTiles (alternativo), ambos gratuitos y de código abierto, con estilo claro (parecido a OpenStreetMap) u oscuro, elegibles en «☰ Capas, vista y lugares». Nada se pide al proveedor hasta pulsar «Cargar mapa de calles»; la opción «Cargar sin preguntar en este dispositivo» lo evita en adelante. Un aviso explica que el proveedor recibe la IP y la zona que se mira.
- **MapLibre GL JS 6.21.0 (BSD-3) servido desde este sitio**, copiado sin cambios y verificado con huellas SHA-256 en las pruebas. Se descarga sólo al usar «Calles» y queda guardado para la próxima vez. La política de seguridad sólo añade los dos proveedores: el programa del mapa no necesita `blob:` ni otros permisos.
- **Créditos y errores del mapa:** créditos de OpenStreetMap y del proveedor siempre visibles abajo, escritos por VideoScope, con «Reportar un error del mapa» (openstreetmap.org/fixthemap). Si el proveedor falla, no hay WebGL o no hay conexión, la vista lo explica, ofrece el otro proveedor y la vuelta al Mapa 2D. Cambiar de proveedor o estilo conserva la zona que mirabas.
- **Límites:** un clic en el mapa de calles no selecciona un país; no hay datos de tráfico (no existe una fuente mundial abierta y gratuita). Probado con respuestas sintéticas de los proveedores (pruebas unitarias y de navegador, también en móvil y con auditoría de accesibilidad) y, a mano, con OpenFreeMap y VersaTiles reales en Chromium. No se ha probado en Firefox ni Safari.
- Ayuda, privacidad y GEO.md actualizados.

## [0.30.2] — 2026-12-05 — Publicada en `main` (caché v52)

- **Corregido «can't access property "toLocaleString", cmp.ratio is undefined» al investigar las subidas de un canal:** la etiqueta de «Comparación en el canal» se preparaba para todos los casos a la vez, y un video sin proporción (publicado hace muy poco, sin duración o con pocos videos para comparar) detenía toda la lista. Ahora esos videos muestran «Muy reciente para comparar», «Sin datos suficientes» o «Sin datos para comparar», y los demás su proporción. Prueba de navegador nueva con un video de hoy y otro sin duración, que fallaba antes de la corrección.

## [0.30.1] — 2026-12-05 — Publicada en `main` (caché v51)

- **Wikipedia daba pocos o ningún resultado:** se leían 3 páginas diarias (3 consultas seguidas, que Wikipedia limita por ráfaga) y sólo se buscaba el nombre exacto del país. Ahora se lee el portal «Current events», que trae los últimos 7 días en una sola consulta, y se reconoce también el gentilicio en inglés en sus formas más comunes (Colombian, Ukrainian, Mexican, Pakistani…; los irregulares no). Si ningún acontecimiento nombra el país, el panel dice cuántos se revisaron y de cuántos días. Con el portal real del 5 de diciembre de 2026 (96 acontecimientos en 7 días): Colombia 1, Estados Unidos 6, Rusia 10, Ucrania 3, México 3.
- **GDELT sin resultados:** su API acepta una consulta cada 5 segundos por conexión y, cuando limita, el navegador sólo ve un fallo de conexión. Desde la red de pruebas responde casi siempre 429, así que no se pudo comprobar en vivo. Cuando la consulta falla, el bloque ofrece ahora «Ver en su lugar las noticias de los archivos de 15 minutos (sin límite)», que abre el respaldo y lo descarga sólo con ese clic.
- Probado con respuestas sintéticas (pruebas unitarias y de navegador) y el análisis de Wikipedia con el HTML real del portal.

## [0.30.0] — 2026-12-05 — Publicada en `main` (caché v50)

- **Panel del país con las secciones cerradas:** al abrir un país, sus seis secciones (Tu audiencia allí, Qué se ve allí, Qué se cuenta allí, Quién compite allí, Lo que sabes y Plan para llegar) y las fuentes de «Qué se cuenta allí» aparecen cerradas, a petición del propietario. Mientras el país sigue elegido, lo que abras se mantiene abierto aunque el panel se actualice (por ejemplo, al terminar una consulta o al cambiar entre «Medios del país» y «Sobre el país»). Al elegir otro país vuelven a cerrarse.

## [0.29.0] — 2026-12-05 — Publicada en `main` (caché v49)

- **Más noticias de GDELT y de más medios:** se piden hasta 250 artículos (antes 25). La lista indica cuántas fuentes distintas hay y cuáles aportan más; el selector «Fuente» filtra por medio y «Mostrar más» avanza de 50 en 50.
- **«Sobre el país, en medios del mundo»:** además de «Medios del país», una consulta de GDELT busca artículos de cualquier medio y en cualquier idioma cuyo texto nombra el país.
- **Lotes de 15 minutos con periodo:** el respaldo sin límite descarga los últimos 15 minutos (unos 7 MB), la última hora (unos 28 MB) o las últimas 3 horas (unos 85 MB), con progreso.
- **Bluesky, Mastodon y Wikipedia:** búsqueda pública de Bluesky (nombre del país en español y en inglés), etiqueta del país en mastodon.social y acontecimientos de los últimos 3 días del portal «Current events» de la Wikipedia en inglés, con su fuente. Abiertas, gratuitas y sin clave. El HTML de Mastodon y Wikipedia se lee en un documento inerte: sólo texto y enlaces.
- **En el grafo:** nuevas señales del país «Publicación que nombra el país» (Bluesky y Mastodon) y «Acontecimiento de Wikipedia que nombra el país», ambas de certeza baja y sólo en memoria. «Usar como evidencia» funciona en todas las fuentes.
- «Cargar al elegir un país» consulta GDELT, Bluesky, Mastodon y Wikipedia; los lotes, por su tamaño, sólo al pulsar.
- La política de seguridad permite `api.bsky.app`, `mastodon.social` y `en.wikipedia.org`. Privacidad y ayuda actualizadas.
- Probado con respuestas sintéticas (pruebas unitarias y de navegador) y con las fuentes reales desde un navegador: lotes de 1 hora con 66 noticias de 33 medios que nombran Colombia, 75 publicaciones de Bluesky de 59 autores y 40 de Mastodon de 28 cuentas, en 4,7 s. Wikipedia no se pudo validar en vivo porque limitó la conexión compartida del entorno de desarrollo.

## [0.28.0] — 2026-12-05 — Publicada en `main` (caché v48)

- **Respaldo de noticias sin límite de consultas:** en «Qué se cuenta allí», el bloque «Respaldo: último lote de 15 minutos» descarga, al pulsar, el último archivo GKG 2.1 que GDELT publica cada 15 minutos, de fuentes en inglés y de fuentes traducidas desde 65 idiomas (unos 7 MB). El navegador lo descomprime y muestra los artículos que nombran un lugar del país, con titular en el idioma original, medio, idioma, hora y lugar detectado. Una descarga sirve para todos los países durante 15 minutos. Si el último lote aún no está disponible, usa el anterior.
- **En el grafo:** estas noticias son señales «Noticia que menciona el país», de certeza baja (detección automática de lugares de GDELT). Se distinguen de «Noticia de un medio del país» (API DOC). «Usar como evidencia» funciona igual.
- Cuando la consulta normal falla, el panel remite al respaldo.
- La política de seguridad permite `https://data.gdeltproject.org`. Privacidad y ayuda actualizadas.
- Los archivos de fuentes traducidas se sirven por HTTPS con alrededor de una hora de retraso respecto a la lista (medido el 05/12/2026): el respaldo retrocede de 15 en 15 minutos, hasta 2 horas, hasta el último disponible.
- Probado con lotes sintéticos (pruebas unitarias y de navegador) y de punta a punta en un navegador con los archivos reales de GDELT: 472 artículos en inglés y 938 traducidos, descargados y leídos en 1,2 s; 45 nombran Colombia.

## [0.27.1] — 2026-12-05 — Publicada en `main` (caché v47)

- **Noticias del país:** cuando GDELT limita una conexión responde «429» sin la cabecera CORS, y el navegador lo ve como un fallo de red; antes VideoScope decía «No se pudo conectar con GDELT». Ahora también reintenta una vez en ese caso y explica la causa probable: el límite de una consulta cada 5 segundos por dirección IP, que con una VPN o una red compartida incluye las consultas de otras personas.

## [0.27.0] — 2026-12-05 — Publicada en `main` (caché v46)

- **Noticias del país (GDELT):** el panel de cada país tiene la sección «Qué se cuenta allí», con titulares de medios de ese país según la API DOC 2.0 del GDELT Project (gratis, sin cuenta ni clave). Se puede filtrar por tema y por periodo (24 h, 3 días o 7 días). La primera consulta se hace al pulsar; «Cargar noticias al elegir un país» las carga solas al elegir cada país.
- **En el grafo:** cada titular es una señal del país de tipo «Noticia de un medio del país», con fuente, fecha y certeza «atribuida por GDELT al medio». Es el país del medio, no el lugar del que trata la noticia. Las señales viven sólo en memoria. «Usar como evidencia» guarda el titular y su enlace en una investigación (a favor, en contra o de contexto), a través de la capa de acciones y con registro en la auditoría.
- **Límites:** GDELT acepta una consulta cada 5 segundos por conexión. VideoScope espacía las consultas, reintenta una vez y explica el límite (incluido el caso de una VPN o una red compartida). Las respuestas se guardan 15 minutos en memoria para no repetir la misma consulta.
- **Seguridad y privacidad:** la política de seguridad del sitio permite ahora `https://api.gdeltproject.org`. La política de privacidad explica qué se envía a GDELT: país, periodo, tema y la IP de tu conexión; nunca tu clave ni tus datos locales.
- Probado con respuestas sintéticas de GDELT (pruebas unitarias y de navegador). Desde el entorno de desarrollo, GDELT respondió con datos reales de medios colombianos, pero aún no se ha validado su frescura con uso real.

## [0.26.0] — 2026-12-05 — Publicada en `main` (caché v45)

- **Barra flotante del globo y del mapa más compacta** (pantallas anchas): unas 2 filas en lugar de 4 a 1280 px. Los botones y campos son más pequeños (siguen midiendo al menos 24 px), los nombres «Buscar lugar» y «Región» quedan sólo para lectores de pantalla y se quitan los enlaces Grafo y Centro de mando de la barra, que ya están en la fila de pantallas. El botón de la pantalla abierta queda resaltado sin animación.

## [0.25.0] — 2026-12-05 — Publicada en `main` (caché v44)

- **Paneles sobre el globo completos:** el panel empieza bajo la barra flotante aunque ésta ocupe 2 o 3 filas (se mide de nuevo cada vez que cambia de tamaño) y su altura máxima deja ver el final; el desplazamiento queda dentro del panel. Lo mismo para la tarjeta «Acceso a YouTube».
- **«Ver en el grafo» y «Ver en el centro de mando»** (panel del país, grafo y centro de mando) abren ahora su panel a la izquierda sobre el globo o el mapa, sin salir de la Tierra. Con el panel del país abierto, el panel izquierdo se estrecha para no taparlo. Fuera de la Tierra siguen cambiando de pantalla.

## [0.24.0] — 2026-12-05 — Publicada en `main` (caché v43)

- **Menú lateral sólo con la Tierra:** Globo 3D y Mapa 2D. Las otras 11 pantallas, que ya están en la fila de botones del globo y del mapa, se retiran del menú, a petición del propietario.
- Ninguna pantalla desaparece: siguen abriéndose desde el globo, desde los enlaces del asesor, el centro de mando y el grafo, y por su dirección (#discover, #channels, #research…).

## [0.23.0] — 2026-12-05 — Publicada en `main` (caché v42)

- **Todas las pantallas desde el globo:** una fila de botones en la barra flotante de Globo 3D y Mapa 2D abre cada pantalla del menú como panel: Centro de mando, Grafo, Descubrir, Canales, Investigación, Crecimiento, Analítica, Laboratorio, Decisiones, Analista IA y Espacio de trabajo. Son las mismas secciones, con todas sus funciones. Un panel a la vez; Escape o «Cerrar …» lo cierran. Centro de mando y Grafo se dibujan también al abrirse como panel.
- **Menú:** se retira el grupo «Explorar». Descubrir, Canales e Investigación vuelven a ser botones normales del menú.
- En Espacio de trabajo, el resumen pasa a estar junto a fuentes y estudio (mismo orden en la vista).
- Accesibilidad: la casilla de confirmación al restaurar un respaldo medía 22 px de alto; ahora 24 px.
- Corrección: el botón de cerrar de estos paneles usaba la misma clase CSS que «✕ Cerrar» del panel de país; ahora tiene una propia.

## [0.22.0] — 2026-12-05 — Publicada en `main` (caché v41)

- **Descubrir desde el globo:** botón «Descubrir» en la barra flotante de Globo 3D y Mapa 2D. Abre la búsqueda, la investigación activa y los resultados (con la demanda observada) como panel desplegable. Un panel a la vez.
- Estando en el globo, «Buscar en el explorador» desde una investigación y «Comparar en su canal» o «Ver subidas» abren el panel de Descubrir en lugar de salir a la vista. La vista Descubrir no cambia.
- Pruebas: la de audiencia por país fallaba de forma intermitente (buscaba un país antes de que el globo terminara de cargar); ahora espera a que esté listo.

## [0.21.0] — 2026-12-05 — Publicada en `main` (caché v40)

- **Menú «Explorar»:** Descubrir, Canales e Investigación se agrupan en un apartado plegable del menú lateral. Se abre solo cuando estás en una de esas vistas (también al llegar por un enlace del asesor, el centro de mando o el grafo). En pantallas estrechas queda abierto, para que ninguna vista quede escondida.
- **Bitácora en el panel de Investigación:** la bitácora pasa a formar parte de la sección Investigación, así que el panel del globo la incluye. En la vista Investigación sigue debajo de la investigación de temas.

## [0.20.0] — 2026-12-05 — Publicada en `main` (caché v39)

- **Investigación desde el globo:** botón «Investigación» en la barra flotante de Globo 3D y Mapa 2D; abre la misma investigación de temas como panel desplegable. «Abrir la investigación completa» desde el panel de un país la abre ahí, sin salir del globo. Un panel a la vez. La bitácora sigue en la vista Investigación.
- Los menús Canales e Investigación se mantienen: el asesor, el centro de mando, el grafo y las pantallas estrechas llevan a esas vistas.
- Accesibilidad: los selectores de la ficha de investigación tenían 21 px de alto; ahora 37 px.

## [0.19.0] — 2026-12-05 — Publicada en `main` (caché v38)

- **Canales desde el globo:** el botón «Canales» de la barra flotante de Globo 3D y Mapa 2D abre la misma pantalla Canales como panel desplegable a la izquierda, con todas sus funciones. «Cerrar Canales» o Escape lo cierran. La tarjeta de acceso a YouTube se abre por encima si hace falta. La vista Canales no cambia.

## [0.18.0] — 2026-12-05 — Publicada en `main` (caché v37)

- **Prueba de título en YouTube Studio** (Laboratorio): preparar 2 o 3 variantes (el máximo de «Probar y comparar», según la ayuda de YouTube consultada el 05/12/2026), anotar el video y la fecha de inicio y registrar el resultado que muestra Studio (ganadora, preferida, diferencia mínima o sin conclusión, con la cuota de tiempo de visualización de cada variante, que debe sumar 100).
- La ganadora pasa a ser el título elegido y cada variante guarda su resultado. No se puede cambiar una prueba en curso ni rehacer una terminada.
- **Lo aprendido de tus pruebas:** todas las pruebas terminadas, con lo que ganó y lo que no.
- Acciones `lab.plan-studio-test`, `lab.start-studio-test` y `lab.record-studio-result`, auditadas e incluidas en el respaldo. VideoScope no ejecuta ni lee la prueba: guarda lo que el usuario copia de Studio.

## [0.17.0] — 2026-12-05 — Publicada en `main` (caché v36)

Mejoras propuestas en `COMPETENCIA_VIDIQ.md`, con la API oficial de YouTube y cálculo local, sin servicios de terceros:
- **Videos que destacan** (Canales): cada subida reciente frente a la mediana de vistas de su propio canal (×2, ×3, ×5 o ×10), con edad y vistas por día. Excluye videos de menos de 7 días y canales con menos de 5 subidas comparables.
- **Preguntas de la audiencia** (Canales): hasta 100 comentarios principales (commentThreads.list, 1 unidad), las preguntas y sus temas repetidos. En memoria.
- **Demanda observada** (Descubrir): mediana de vistas y de vistas por día y recencia de la página de resultados. No es el volumen de búsquedas y no cuesta cuota adicional.
- **Ritmo de vistas** (Investigación): «Medir vistas ahora» anota las vistas públicas de los ejemplos (acción `research.snapshot-views`, hasta 20 por video, incluidas en el respaldo). El ritmo se calcula sólo entre tus mediciones.
- **Capítulos y descripción** (Laboratorio): desde las secciones «# Título» del guion, con tiempos estimados por palabras y las reglas de YouTube (3 capítulos, 10 s).
- Las subidas de las referencias se piden ahora con `statistics` (misma llamada y coste).

## [0.16.0] — 2026-12-05 — Publicada en `main` (caché v35)

- **Clave de API y consentimiento en Globo 3D:** un botón de estado en la barra flotante («YouTube: sin clave», «falta consentimiento», «listo · clave recordada / sólo en esta sesión») abre la misma tarjeta de Descubrir y Canales como panel izquierdo sobre el globo. Escape la cierra.
- Si «Lo más popular» o la búsqueda por región necesitan acceso, la tarjeta se abre sola, enfoca lo que falta y la consulta continúa al completarlo. No se retiró ninguna función; Descubrir, Canales y Analítica no cambian.
- Prueba de aceptación: las fechas usan la zona America/Bogota del navegador (antes fallaba por la noche, cuando en UTC ya es el día siguiente).

## [0.15.1] — 2026-12-04 — Publicada en `main` (caché v34)

- Privacidad y términos nombran como responsable y proveedor al **Dr. Santiago Polo**, a petición suya. También SECURITY.md y YOUTUBE_AUDIT.md. Sigue pendiente revisar la dirección de contacto y las obligaciones legales antes del lanzamiento público.

## [0.15.0] — 2026-12-04 — Publicada en `main` (caché v33)

**Logo oficial de VideoScope** (proporcionado por el propietario).
- **Icono de pestaña:** `favicon.ico` (16/32/48) e `icons/logo-32.png`, `logo-192.png`, más `logo-180.png` para iOS.
- **Icono de la aplicación instalada:** `logo-192.png` y `logo-512.png`, más versiones «maskable» con fondo oscuro y el logo dentro de la zona segura.
- **Logo de página:** el logo sustituye a la «V» del menú en todas las páginas.
- El fondo blanco exterior se volvió transparente sin tocar el triángulo ni las barras blancas. Se retiraron los iconos SVG anteriores.
- **Se eliminan las referencias a «SP Technologies»** en la app, las páginas legales, la documentación y los metadatos. En privacidad y términos, el responsable y el proveedor pasan a «titular de VideoScope (identidad legal pendiente de confirmar antes del lanzamiento público)». El historial del CHANGELOG no se reescribe.

## [0.14.1] — 2026-12-04 — Publicada en `main` (caché v32)

- El mensaje de estado del globo se desplaza a la derecha cuando el panel «Capas, vista y lugares» está abierto, para que no quede tapado.

## [0.14.0] — 2026-12-04 — Publicada en `main` (caché v31)

**Globo a pantalla completa** (petición del propietario, con capturas de referencia). En pantallas de 900 px o más, en las vistas Globo 3D y Mapa 2D:
- La Tierra ocupa toda la pantalla salvo el menú, que pasa al lado derecho junto con el tema y el pie.
- Sobre el globo flotan las vistas, la búsqueda, la región, la rotación y el zoom.
- «☰ Capas, vista y lugares» abre a la izquierda un panel con todo lo demás: sin mapa, noche y día, relieve, colorear por, capas y filtros, leyenda, lista de lugares y datos sin ubicación. Escape lo cierra.
- El panel del país aparece sobre el globo al seleccionar un lugar y tiene un botón «Cerrar».
- **No se quitó ninguna función.** Son los mismos elementos y los mismos identificadores, reorganizados.
- En móvil y en las demás vistas, la disposición no cambia. «Ver sin mapa» vuelve a la disposición normal.
- El título de la vista sigue disponible para lectores de pantalla.
- Prueba nueva de la disposición; las pruebas del globo abren el panel lateral antes de usar sus controles.

## [0.13.2] — 2026-12-04 — Publicada en `main` (caché v30)

**Calidad y seguridad, sin cambios de comportamiento.**
- `geo-ui.js` (956 líneas) se divide en cuatro módulos: `geo-state.js` (estado y utilidades), `geo-render.js` (lienzo, relieve, cámara y entrada), `geo-panel.js` (panel del lugar y lista) y `geo-ui.js` (datos, controles, leyenda e inicio). Ningún nombre queda sin definir (análisis estático) y las 67 pruebas de navegador pasan sin cambios. Los módulos nuevos están en la caché sin conexión.
- **Revisión de seguridad** del código de las fases 9 y 10 (importador de Studio, relieve y worker, señales de monetización, plan de lanzamiento, panel geográfico):
  - No hay inserción de HTML: todo usa `textContent`.
  - El worker sólo recibe mensajes de la propia página.
  - Los CSV están limitados a 5 MB y nunca se ejecutan.
- **Corregido:** cuatro enlaces a YouTube (panel geográfico, grafo, investigación) insertaban el identificador sin codificar. Un respaldo manipulado podía añadir rutas o parámetros dentro de youtube.com. Ahora usan `encodeURIComponent`, y una prueba lo vigila en todo `docs/js`.

## [0.13.1] — 2026-12-04 — Publicada en `main` (caché v29)

**Rendimiento del relieve.** La proyección del relieve sobre el globo se calcula en un Web Worker de módulo propio (`relief-worker.js`), con la misma función pura `paintOrthographic`. Si el navegador no admite workers, se usa el camino síncrono anterior.
- **Medición:** Chromium sin interfaz, 1280×900, rotación automática con relieve durante 3 s, CPU frenada 4× (CDP) para aproximar un móvil modesto.
  - Antes: 28 tareas largas de 99–116 ms en el hilo principal.
  - Después: ninguna.
- Sin la CPU frenada, `paintOrthographic` tarda 9,8 ms a 480 px y 30,9 ms a 900 px (Node, mismo servidor).
- Mientras el globo se mueve, el disco dibujado puede ir una petición por detrás; al parar vuelve a ser exacto.
- Sin dependencias ni cambios de CSP: el worker se sirve desde el propio sitio (`script-src 'self'`).

## [0.13.0] — 2026-12-04 — Publicada en `main` (caché v28)

**Plan de lanzamiento: primeros 3 videos** (Crecimiento).
- Cada uno de los 3 primeros videos sigue seis pasos: hipótesis con resultado esperado, decisión confirmada, proyecto, ficha con título elegido, publicación registrada y revisión con veredicto.
- Un paso sólo cuenta como hecho si existe el registro que lo prueba. El plan no guarda nada propio: se calcula desde las decisiones, los proyectos y las fichas (`launch-plan.js`).
- Los huecos se ocupan con las decisiones confirmadas, por orden de creación. Las propuestas se listan aparte para que las confirmes. Cada video enlaza a su siguiente paso y avisa si una revisión venció.
- No predice resultados ni puntúa.

## [0.12.0] — 2026-12-04 — Publicada en `main` (caché v27)

**Tarea 9: informe «Ubicación geográfica» de Studio.**
- Se reconoce la columna «Área geográfica», según los encabezados de la exportación original del propietario. Se importa como informe de audiencia por país, la misma forma que el de la API, y el globo lo usa en «Tu audiencia en este país» y en «Colorear por».
- Sus valores todavía no se han visto (el canal no tenía visualizaciones). Por eso sólo se aceptan códigos ISO o nombres de país en español exactos (`countryCode`, sin distinguir mayúsculas ni tildes). Cualquier otra fila se omite con aviso: no se adivina.
- Alias nuevo: «Duración media de las visualizaciones».
- El estado del formato pasa a: encabezados y estructura contrastados con una exportación original; valores aún sin contrastar.
- Prueba de navegador estabilizada: el alto del globo en móvil se mide cuando el globo está listo.

## [0.11.1] — 2026-12-04 — Publicada en `main` (caché v26)

**Tarea 9, primer contraste con una exportación original del propietario** (Studio en español, canal sin videos todavía: 0 visualizaciones). Sólo se contrastó la **estructura**; los valores eran todos cero.
- Cabeceras nuevas reconocidas: «Impresiones de la miniatura» → impresiones y «Porcentaje de clics de las miniaturas (%)» → CTR.
- Studio exporta archivos con sólo encabezados cuando no hay datos («Datos del gráfico.csv»). Ahora se omiten con aviso si se eligen junto a otros, y el script los informa sin marcarlos como error.
- **Periodo:** la carpeta «… 2026-11-06_2026-12-04 …» contenía series del 2026-11-06 al 2026-12-03. La segunda fecha del nombre es el día siguiente al último con datos. Antes se guardaba un día de más; ahora mandan las fechas de los archivos y, si no las hay, el nombre menos un día (`studioNamePeriod`).
- Pendiente: el informe «Ubicación geográfica» no se reconoce (su tabla no tiene columna de fecha ni de contenido). Falta su línea de encabezados.

## [0.11.0] — 2026-12-04 — Publicada en `main` (caché v25)

**Relieve autoalojado (decisión del propietario: sin terceros, coste 0, dominio público o código abierto).**
- Opción «Relieve (Natural Earth)» en el globo y el mapa: relieve sombreado con hipsometría Natural Earth 1:50m (NE1_50M_SR_W, dominio público), reducido a 2048×1024 JPEG (250 KB) y servido desde el propio sitio. Desactivado por defecto: no se descarga hasta que se activa. No cambia la CSP.
- `paintOrthographic` (geo.js) proyecta la textura sobre el globo píxel a píxel, con la misma geometría que `orthographic().invert` (prueba unitaria); resolución reducida mientras gira o se arrastra.
- La leyenda dice que es una ilustración del terreno, no una imagen de satélite ni de una fecha.

## [0.10.0] — 2026-12-04 — Publicada en `main` (caché v24)

**La Tierra como centro, tareas 16–18.**
- **Colorear por:** relaciones (como antes), tu audiencia (porcentaje de tus visualizaciones en el último informe de país) u oportunidades (hipótesis abiertas que asociaste a cada país). Sólo se colorean países con evidencia para ese modo, y la leyenda lo explica.
- **Del informe a la acción:** «Usar lo observado en la región como fundamento» rellena el fundamento de la hipótesis con los datos observados de la región, cada uno con su fuente y fecha. No añade nada que no se haya consultado; sin datos, el botón está desactivado y dice qué falta.
- **Acabado visual:** halo de atmósfera y una opción «Noche y día (aproximado)» calculada con el punto subsolar y la hora del dispositivo. Sin imágenes ni servicios externos.
- Pruebas: 4 de navegador más en `earth.spec.js` y 1 unitaria (punto subsolar en equinoccio y solsticio).

## [0.9.0] — 2026-12-04 — Publicada en `main` (caché v23)

**La Tierra como centro (visión del propietario, tareas 13–15).** No se elimina ninguna vista.
- **Inicio en el globo:** `/` abre el Globo 3D, que pasa a ser el primero del menú y ocupa casi toda la altura de la pantalla. Un ancla desconocida también lleva al globo.
- **Informe de región:** el panel de un país se organiza en cinco secciones plegables: Tu audiencia allí, Qué se ve allí, Quién compite allí, Lo que sabes y Plan para llegar. Todo lo que ya mostraba sigue, repartido en ellas.
- **Lo más popular en el país:** `videos.list` con `chart=mostPopular` (1 unidad del cupo general). Muestra los idiomas de audio declarados, cuántos son de hasta 3 minutos y la lista con la cifra pública de vistas. Se guarda sólo en memoria y aclara que el orden lo decide YouTube.
- **Corrección:** al salir del buscador de lugares se volvía a seleccionar el mismo país y se borraba el último mensaje (por ejemplo, el aviso de que falta la clave).
- Pruebas: `earth.spec.js` (inicio, todas las vistas, Pixel 5, informe de región y lista popular con API simulada) y 1 unitaria.

## [0.8.3] — 2026-12-04 — Publicada en `main` (caché v22)

- **Tu audiencia en este país** (globo y mapa, tarea 7 del roadmap). Con un informe de país autorizado (API de YouTube Analytics) o importado, el panel del país muestra sus visualizaciones en el último periodo y su porcentaje sobre las visualizaciones con país identificado.
- **Comparación sólo si es válida:** frente a un periodo anterior del mismo canal, con los mismos días y sin solaparse. Si no se puede comparar, explica por qué. Sin informe no aparece ningún dato. Aclara que es la audiencia de tu canal, no la de YouTube en el país, y que un cambio no explica su causa.
- Pruebas: 1 unitaria y 2 de navegador (`geo-audience.spec.js`) con informes sintéticos. No se ha probado con un informe real.

## [0.8.2] — 2026-12-04 — Publicada en `main` (caché v21)

- **Señales de monetización** (Canales, tarea 12 del roadmap). Para cada canal del grupo elegido muestra qué promociona según sus datos públicos, no lo que gana:
  - videos que el creador declaró como promoción pagada (opcional, 1 búsqueda por canal);
  - enlaces y menciones en las descripciones de sus 50 subidas más recientes, clasificados con reglas visibles en «Método», cada uno con el video del que sale;
  - una línea fija con lo que no se puede saber desde fuera (Programa de Socios, ingresos, RPM/CPM, miembros, patrocinios no declarados e importes).
- Sin puntuación ni estimación de ingresos. Las descripciones se analizan en memoria y no se guardan ni van al respaldo. No se lee la página del canal.
- Pruebas: 3 unitarias (`tests/monetization-signals.test.js`) y 2 de navegador (`monetization.spec.js`, escritorio y Pixel 5, con API simulada y clave ficticia). No se ha probado con canales reales.

## [0.8.1] — 2026-12-04 — Publicada en `main` (caché v20)

- **Decisión desde una investigación:** nace `propuesta` con «producir la propuesta» marcada. Para convertirla en proyecto hay que escribir la razón y pulsar «Confirmar decisión» (tarea 11, aprobada por el propietario). Las decisiones ya guardadas no cambian.

## [0.8.0] — 2026-12-04 — Publicada en `main` (210be4e, PR #5)

**Ningún módulo escribe ya directamente en IndexedDB.** Todo cambio pasa por una acción que lo valida, lo serializa y lo anota en el registro de acciones.

**Respaldo cifrado (9956713)**
- Al descargar el respaldo puedes cifrarlo con una frase de contraseña escrita dos veces (12 caracteres o más). Restaurar lee respaldos cifrados y sin cifrar, y pide la frase sólo cuando el archivo la necesita.
- PBKDF2-HMAC-SHA256 con 600 000 iteraciones (la cifra de la guía de OWASP; el prototipo, nunca expuesto, usaba 310 000) y AES-256-GCM con sal e IV aleatorios por archivo.
- Una frase incorrecta o un archivo alterado no cambian nada y lo dicen. Lo descifrado pasa por la misma validación que un respaldo sin cifrar; si no es válido, se muestra el motivo del validador en vez de un mensaje genérico.
- Un respaldo cifrado puede superar 32 MB por la codificación Base64; uno sin cifrar de más de 32 MB se sigue rechazando antes de leerlo.
- La frase sólo existe en los campos mientras se prepara el archivo y se borra después de cada intento. El cifrado protege el archivo descargado, no los datos del navegador. La 0.7.1 no puede abrir un respaldo cifrado.
- La auditoría de accesibilidad detectó la casilla nueva con 22 px de alto en móvil; se corrigió.
- Pruebas: 3 unitarias (lectura desde archivo, frase pedida, frase incorrecta, archivo alterado, parámetros rechazados, validación tras descifrar, límites de tamaño) y 1 de navegador (descarga, frase incorrecta, frase correcta, anotación). Totales: `npm run test:web` 168/168; Playwright local 53/53.

**Investigación, decisiones, laboratorio e importaciones de analítica**
- 28 acciones nuevas, documentadas en [ACTIONS.md](ACTIONS.md):
  - investigación (c8d9566): `research.create`, `research.add`, `research.remove`, `research.annotate-example`, `research.add-evidence` y `research.edit`;
  - decisiones (0ff1632): `decision.create`, `decision.from-research`, `decision.edit`, `decision.add-option`, `decision.remove-option`, `decision.add-follow-up`, `decision.set-follow-up`, `decision.confirm`, `decision.publish` y `decision.review`;
  - laboratorio (3ce1270): `lab.create`, `lab.edit`, `lab.add-variants`, `lab.choose-variant`, `lab.add-hypothesis`, `lab.add-thumbnail`, `lab.annotate`, `lab.remove` y `lab.set-check`;
  - analítica (4023f06): `analytics-import.save`, `analytics-import.remove-api` y `analytics-import.expire`.
- **Borrar** una investigación, una decisión, una ficha del laboratorio o un informe de analítica pide confirmación.
- **Informes de analítica:** se validan al guardarse con las mismas reglas que la restauración del respaldo, así que un informe guardado siempre se puede restaurar. El registro anota los nombres y los periodos, no las cifras.
- **Actor `sistema`:** la conservación de 30 días de los informes de la API borra lo caducado al abrir la aplicación sin que nadie lo pida. Se anota con el actor `sistema`, que sólo puede ejecutar esa acción; ni una persona ni la IA pueden ejecutarla. Borrar los informes de la API al desconectar el canal es una acción de la persona que no pide confirmación, porque la política obliga a borrarlos.
- **Compatibilidad del respaldo:** un respaldo hecho con la 0.8.0 puede incluir entradas del registro con el actor `sistema`. La 0.7.1 rechaza ese respaldo al restaurarlo; la 0.8.0 restaura los de la 0.7.1 sin cambios.

**Correcciones encontradas en esta parte**
- **Investigación:** el formulario de evidencia aparecía duplicado cuando una acción y su aviso redibujaban a la vez. Los redibujados de cada módulo ahora se encadenan. La prueba falla tres veces de tres sin el cambio.
- **Decisiones y laboratorio:** al pasar de un campo al siguiente se perdía lo escrito en el segundo, porque guardar el primero redibujaba la tarjeta (en el laboratorio ya ocurría antes de la migración). `perform()` acepta `origin`, el aviso lo incluye y cada módulo ignora los suyos. Elegir una opción o marcar un seguimiento tampoco redibuja la tarjeta.
- **Investigación:** añadir algo que ya estaba respondía como si se hubiera añadido. Ahora dice «Ya está en la investigación.».
- **Decisiones:** la fecha de revisión tras publicar usaba la fecha UTC. Ahora usa la fecha de Bogotá, como el resto de las acciones.
- El evento `videoscope:decision-saved` desaparece: `objects-changed` lo cubre.

**Estudio, redacción, bitácora y referencias**
- Estos módulos ya no escriben directamente en IndexedDB. Cada cambio pasa por una acción: se valida antes de escribir, se serializa y deja una entrada en el registro de acciones (Crecimiento → «Registro de acciones (auditoría)»).
- 12 acciones nuevas, documentadas en [ACTIONS.md](ACTIONS.md):
  - proyectos: `project.create` y `project.delete`;
  - producción y biblioteca: `work-item.create`, `library-source.create` y `document.store`;
  - redacción: `news-source.create`, `news-source.import` (OPML), `news-source.set-active`, `editorial-item.create` y `editorial-item.update`;
  - `reference-channel.save` y `backup.restore`.

  Las notas de la bitácora usan `observation.create`.
- **Borrados:** piden confirmación en el diálogo del navegador y ejecutan la acción sensible `object.delete`. Si cancelas, no cambia nada. Afecta a proyectos, tareas, referencias, documentos, fuentes, fichas, notas y canales de referencia.
- **Borrar un proyecto** es una acción sensible propia. Sus tareas, referencias, documentos y fichas no se borran: quedan sin proyecto. Antes, las fichas editoriales conservaban un vínculo a un proyecto inexistente.
- **Restaurar un respaldo** es una acción sensible. Reemplaza todo en una transacción y después anota la restauración, de modo que el historial restaurado la incluye.
- Los límites son los mismos que aplica el validador del respaldo: lo que se guarda siempre se puede restaurar.

**Correcciones encontradas durante la migración**
- **Fichas editoriales:** marcar «Leída» y después «Incluir en emisión» deshacía el primer cambio, porque se guardaba la copia de la pantalla. Ahora cada cambio se aplica sobre la ficha guardada.
- **Estudio:** un elemento sin contenido se descartaba sin aviso. Ahora se indica el motivo.
- **Directorio de fuentes:** aceptaba feeds con parámetros o fragmento que después impedían restaurar el respaldo. Ahora se rechazan al guardar, como ya hacían el respaldo y el OPML.
- **Biblioteca:** mezclaba las fuentes de noticias con la bibliografía. Ahora sólo aparecen en el directorio de la redacción.
- **Restauración:** ahora refresca también el directorio de fuentes y las fichas.
- **Bitácora:** tiene su propia línea de estado. Antes los errores aparecían en la vista Estudio.
- **Redibujado:** el aviso `objects-changed` incluye los tipos de registro afectados. Investigación, laboratorio y decisiones sólo se redibujan si les concierne. Sin esto, guardar una nota borraba la evidencia que se estaba escribiendo en la misma vista; lo detectó la prueba de aceptación.

**Pruebas**
- `tests/workspace-actions.test.js` (12 pruebas):
  - criterios de cada acción, confirmación de las sensibles;
  - ediciones parciales sin pérdida;
  - un respaldo con lo que escriben las acciones nuevas pasa la validación;
  - ningún módulo distinto de `db.js` y `action-runner.js` escribe en IndexedDB (revisa todos los de `docs/js/`, también los futuros).
- Desde la tarea 10: una prueba unitaria y una de navegador por cada parte migrada. `own-analytics.spec.js` comprueba ahora que cancelar el borrado conserva el informe.
- Totales: `npm run test:web` 165/165; Playwright local 52/52.
- `tests/browser/workspace-actions.spec.js` (4 pruebas):
  - borrar con cancelación y con aceptación; borrar un proyecto;
  - dos cambios seguidos en una ficha;
  - fuente duplicada; nota con investigación abierta;
  - restaurar un respaldo y su anotación.

**Sin cambios**
- «Registrar decisión» desde una investigación sigue creando la decisión ya `decidida` y sin razón, como antes. Queda como tarea 11 del roadmap porque cambiarlo modifica el flujo.
- Service worker `videoscope-shell-v19`; mismos archivos en caché.

## [0.7.1] — 2026-12-04 — Publicada en `main` (bb41091, PR #4)

**Accesibilidad y móvil (auditoría automatizada de las 13 vistas)**
- Auditoría propia en `tests/helpers/a11y.js`, con cobertura parcial de WCAG 2.2 AA:
  - nombres accesibles leídos del árbol de accesibilidad de Chromium;
  - contraste del texto y de los marcadores de posición;
  - objetivos de al menos 24 px en móvil;
  - saltos de encabezado, ids duplicados y desbordes;
  - foco visible con Tab.

  No sustituye una prueba con lector de pantalla. No se usa axe-core porque su licencia MPL-2.0 no está en la lista aprobada del repositorio.
- Se ejecuta:
  - en `tests/browser/a11y.spec.js` (todas las vistas en claro, oscuro y Pixel 5);
  - al final de los recorridos de aceptación (con datos, en ambos temas), geográfico y del laboratorio.
- Correcciones:
  - **Tema «Automático» con el sistema en oscuro:** la página seguía clara y los controles se pintaban oscuros. El atributo `data-theme` se borraba.
  - **«Saltar al contenido»:** abría el Centro de mando, porque el enrutador trataba `#main` como una vista. Ahora enfoca el contenido sin cambiar de vista.
  - **Al cambiar de vista:** el foco pasa al título de la nueva vista.
  - **Contraste:** el texto secundario quedaba en 4,44:1 sobre el fondo claro (ahora `#5d6a80`, ≥4,8:1). Los botones principales del tema oscuro tenían texto blanco sobre azul claro (2,07:1). Los marcadores de posición tenían 2,6:1 en claro y 3,8:1 en oscuro.
  - **Foco:** los campos de fecha perdían el indicador de foco al pasar al botón de calendario.
  - **Objetivos táctiles:** casillas, desplegables, enlaces del pie y títulos de tarjeta ya miden al menos 24 px.
- Panel «Acceso a YouTube»: la explicación general queda plegada y el estado de la clave guardada es más corto. La casilla, el aviso de riesgo y «Borrar clave» siguen visibles.
- Contraste del texto de validación «Incompatible» y «Discrepancia» en el tema oscuro: 2,36:1 → color propio.
- Service Worker `videoscope-shell-v18`.

**Estructura de títulos de los canales de referencia (tarea 2 del roadmap)**
- En Canales, «Analizar títulos recientes» lee los títulos de las 50 últimas subidas de cada canal del grupo elegido. Cuesta 2 unidades por canal más 1 por cada 50 canales, y se muestra la cuota observada.
- Para cada canal y para el conjunto muestra:
  - la longitud en caracteres visibles (mediana y mitad central) y las palabras;
  - 10 patrones con su definición (cifras, pregunta, separador, paréntesis, mayúsculas, emoji, hashtag, año…);
  - los términos que se repiten, con en cuántos títulos y canales aparecen.
- Filtro por duración («hasta 3 min» no se presenta como Shorts).
- Avisos de muestra pequeña y de un canal que pesa más que otro.
- El método está a un clic.
- «Situar un título propio» describe la longitud del título frente a la mitad central, los patrones que usa o no y los términos compartidos.
  - Las mismas frases aparecen bajo cada variante del Laboratorio mientras el análisis está en memoria.
  - Sin puntuación ni predicción: no se usan vistas.
- Los títulos y el análisis no se guardan ni viajan en los respaldos, y desaparecen al recargar. La clave va en la cabecera.
- Pruebas: 8 unitarias (`title-structure.test.js`, también de `fetchRecentUploads` con `fetch` simulado) y 2 de navegador (`titles.spec.js`, escritorio y Pixel 5 con auditoría de accesibilidad).

**Importador de Studio contrastado con una muestra pública (sin declararlo validado)**
- Revisión de los tres archivos de una muestra pública. No tiene licencia, así que se leyó sólo en local y no se copió. También se revisó la documentación de un importador con licencia MIT. Detalle en PRODUCT.md, «Formato de exportación de Studio: evidencia».
- El tipo de archivo se deduce de las columnas:
  - tabla por video;
  - serie por contenido y día («Chart data»): guarda la suma del periodo de cada contenido y no se presenta como total del canal;
  - serie diaria del canal («Totals»).
- Comparar periodos rechaza:
  - una serie por contenido frente al canal;
  - dos series con contenidos distintos.
- Fechas «Mar 18, 2025» interpretadas de forma explícita (antes con `Date.parse`, que varía entre navegadores). Las fechas de publicación de una serie diaria usan su propio formato; antes quedaban como texto.
- La tabla muestra lo que suman sus filas frente a la fila Total.
- La duración ya no figura como «no se promedian porcentajes»: es una propiedad de cada video.
- **Exportación completa:**
  - se pueden elegir a la vez los archivos de una exportación (hasta 3);
  - el periodo se deduce de las series;
  - una comprobación cruzada indica coincidencias y discrepancias;
  - no se guardan juntos archivos de periodos distintos ni dos del mismo tipo;
  - los archivos ya importados no se duplican.
- **`scripts/check-studio-export.mjs`:**
  - el propietario comprueba su exportación original en local;
  - imprime la estructura y las coincidencias, sin títulos y con los IDs enmascarados;
  - termina con código 1 si hay diferencias.
- **Pruebas:**
  - fixtures sintéticos con la forma de la muestra en `tests/fixtures/studio-export.js` (IDs con espacio de escape, fila Total, ceros antes de publicar, encabezados en español documentados);
  - 10 pruebas unitarias nuevas, incluida la del script;
  - un recorrido de navegador con auditoría de accesibilidad en ambos temas.
- Los respaldos aceptan y validan `layout` y `contents`.

## [0.7.0] — 2026-12-04 — Publicada en `main` (6f1ac32, PR #3)

**Recordar la clave de YouTube (opcional)**
- Casilla «Recordar esta clave en este dispositivo», desactivada por defecto, junto a un botón «Borrar clave».
  - Al marcarla, la clave se guarda en localStorage (`key-store.js`). El campo queda bloqueado (`readOnly`) y enmascarado y se indica «Clave guardada en este dispositivo».
  - Al desmarcarla, la copia guardada se elimina al instante y la clave sigue en la sesión hasta recargar.
  - «Borrar clave» elimina la copia guardada y la de la sesión, y vacía y desbloquea el campo.
  - «Limpiar» en Descubrir ya no borra una clave recordada.
- No se guarda nunca una clave vacía o con formato imposible. Un valor dañado se descarta.
- Con el almacenamiento bloqueado, lleno o inexistente, se explica el problema y la clave funciona sólo en la sesión.
- Otra pestaña que borra la clave desbloquea el campo en esta.
- El consentimiento se sigue pidiendo en cada sesión. La clave nunca va en la URL, los respaldos, los registros ni los mensajes de error.
- Aviso de riesgo en la interfaz, la privacidad, la ayuda y SECURITY.md: una clave recordada no está cifrada ni protegida frente a quien use este navegador.
- Corrección: con el almacenamiento bloqueado, el selector de tema dejaba de responder.
- Pruebas:
  - `tests/key-store.test.js`: 9 pruebas, incluidas la de almacenamiento lleno o bloqueado y la de que sólo `key-store.js` accede a la clave;
  - `tests/browser/api-key.spec.js`: 5 pruebas que cubren los 12 escenarios de aceptación.
- Service Worker `videoscope-shell-v17`.

**Descubrir**
- Tarjetas de video:
  - marco fijo 16:9 con la duración, también sin miniatura;
  - una línea con canal, fecha y duración;
  - cifras oficiales y descripción en 2 líneas;
  - procedencia de la tarjeta plegada en «Procedencia».
- Acciones siempre visibles en cada tarjeta:
  - «Añadir a investigación», o «Nueva investigación con este video/canal» si no hay ninguna activa, que la crea con el tema de la búsqueda;
  - «Comparar en su canal»: abre las subidas del canal con la comparación propia frente a su mediana y resalta el video. Si no está en esa página, indica que «Siguiente →» lo busca en subidas anteriores y cuánta cuota consumió la página; el video se sigue resaltando al paginar;
  - «Guardar canal como referencia»: sólo guarda el ID.
- Un resultado que ya está en la investigación activa lo indica («Ya en la investigación») en lugar de ofrecer añadirlo otra vez.
- Barra «Investigación activa»: elegir o crear la investigación, recuentos y primer hueco según `researchSummary`, «Abrir investigación» y «Registrar decisión».
- Procedencia de la página plegada en una línea (`summarizeResultMeta`); fuente, alcance, cuota y límites a un clic.
- Filtros de YouTube plegados, con el número de filtros activos, y ocultos en los modos donde no se aplican.
- El pie de la búsqueda ya no dice que la clave «no se guarda»: ahora indica que la consulta va del navegador a Google con la clave en una cabecera, nunca en la URL.
- Móvil: miniatura junto al título y acciones en dos columnas de 40 px de alto.
- Corrección: una tarjeta de canal sin imagen metía su contenido en la columna de 70 px del avatar; ahora conserva el marco con la inicial.
- Pruebas: `tests/browser/discover.spec.js` (5 pruebas, incluida una en Pixel 5) y una prueba unitaria del resumen de procedencia.

## [0.6.1] — 2026-12-04 — Publicada en `main` (02333e9, PR #2)

**Corrección**
- En la primera visita, la página se recargaba sola unos segundos después de abrirse, cuando el Service Worker tomaba el control. Se perdía lo que vive sólo en memoria: la clave de API, los resultados y la selección. Ahora sólo se recarga cuando se sustituye un Service Worker activo, es decir, al aceptar una actualización. El fallo existía desde d6725d8.
- Se reprodujo y se verificó con un servidor HTTPS local:
  - antes: 2 navegaciones en la primera visita;
  - después: 1;
  - la actualización aceptada sigue recargando a la nueva versión.
- `production-update.spec.js` lo comprueba en el dominio.
- Service Worker `videoscope-shell-v16`.

## [0.6.0] — 2026-12-04 — Publicada en `main` (f7fd3b5)

**Inteligencia geográfica** (ver [GEO.md](GEO.md))
- Globo 3D y mapa 2D (`geo-ui.js`):
  - Canvas 2D propio, sin dependencias ni teselas;
  - se carga bajo demanda y funciona sin conexión;
  - capas, búsqueda de lugares con alias, regiones y filtros por tema, fecha, tipo de fuente y cobertura;
  - panel de contexto con expediente, señales, evidencias y acciones;
  - conexiones entre lugares y puntos de ubicación declarada.
- Centro de mando (`command-ui.js`) como pantalla inicial: selección actual, decisiones abiertas, tareas próximas y acciones recientes.
- Selección compartida (`selection.js`) entre globo, mapa, grafo y centro de mando. El grafo muestra los lugares como nodos.
- Recorrido globo → país → expediente y fuentes → investigación → evidencias → hipótesis → decisión → proyecto.
- Datos Natural Earth 1:110m (dominio público, fronteras de facto) con procedencia y SHA-256 (`scripts/build-geo.mjs`).

**Ontología y acciones**
- Ontología v2: tipo Hypothesis, `places[]` con justificación obligatoria y enlaces `concerns` y `tests`.
- Acciones `place.link`, `place.unlink`, `hypothesis.create` y `hypothesis.to-decision`.
- Respaldo: hipótesis, lugares e informes de audiencia por país validados.

**Datos con evidencia**
- Ocho tipos de relación de lugar, cada uno con fuente, fecha y certeza. Las relaciones sin evidencia se descartan y se cuentan.
- Las señales de YouTube se guardan sólo en memoria:
  - `recordingDetails` en `videos.list`, sin coste adicional de cuota;
  - `snippet.country`;
  - `regionRestriction`;
  - búsqueda con `regionCode`.
- YouTube Analytics: informe opcional de audiencia por país (`views`, `estimatedMinutesWatched`). Si falla, no bloquea los demás informes.
- Nunca se pide la ubicación del usuario.

**Accesibilidad y rendimiento**
- Modo «Ver sin mapa» con lista accesible.
- Teclado en el lienzo: flechas, + y −, Inicio, Intro y Escape.
- Respeta `prefers-reduced-motion`.
- Resolución adaptativa en movimiento.

**Correcciones**
- Desbordamiento horizontal de 248 px en todas las vistas.
- Con el lienzo oculto, una animación a medias del globo anulaba el teclado y el zoom.

**Pruebas**
- Unitarias: `tests/geo.test.js`.
- Navegador: `tests/browser/geo.spec.js` (recorrido de 8 pasos, señales simuladas, carga bajo demanda y fallo aislado, móvil).
- Service Worker `videoscope-shell-v15`.

## [0.5.0] — 2026-12-04 — Publicada en `main` (f7fd3b5)

**Fundamentos**
- Ontología v1 (`ontology.js`): tipos de objeto, enlaces, claves externas de YouTube, diez clases de procedencia y grafo.
- IndexedDB v2 con índice `refs` multiEntry. La migración desde v1 está probada.
- `exclusive()` evita las actualizaciones perdidas.
- Capa de acciones (`actions.js`, `action-runner.js`):
  - criterios de envío;
  - confirmación de las acciones sensibles;
  - aprobación humana de las propuestas de IA;
  - registro de auditoría de hasta 500 entradas.

**Motores**
- Crecimiento: perfil del canal, objetivos con progreso (los informes solapados nunca se suman) y asesor por reglas v1 con evidencia, inferencia, incertidumbre, acción, métrica y revisión. Funciona con 0 publicaciones.
- Decisiones:
  - marco con pregunta, opciones, opción elegida, razón, incertidumbres, responsable y seguimiento;
  - estado «propuesta»;
  - conversión en proyecto con 4 tareas.
- Laboratorio:
  - revisión de guion (apertura, estructura, redundancia, afirmaciones sin fuente, coherencia);
  - lista previa a la publicación;
  - plantillas de título por reglas.
- Analista:
  - herramientas de lectura y de propuesta, con protocolo JSON;
  - resultados de herramientas marcados como no confiables y detección de inyección;
  - citas validadas y límites de pasos, tiempo y cancelación;
  - modo sin IA.
  - Proveedores: Ollama y LM Studio. Vierordt no está disponible porque su servidor rechaza otros orígenes.

**Interfaz**
- Interfaz con once vistas y router por hash compatible con los enlaces antiguos.
- Vistas Resumen, Crecimiento y Grafo.
- Sección compartida «Acceso a YouTube».
- Service Worker v14.

**Pruebas y documentación**
- Pruebas: `npm run test:web` 109/109 y Playwright 20/20, incluido el recorrido de aceptación de 16 pasos y la migración.
- CI en verde en 1aac9ab (tests, web, browser, security).
- Documentos nuevos: ONTOLOGY, ACTIONS, AI_PROVIDERS y COMPETITIVE.
- Documentos actualizados: PRODUCT, ARCHITECTURE, ROADMAP, CONTINUITY, README, privacidad y ayuda.

**Límites**
- Nada se ha validado con datos reales del canal: el CSV real y el cliente OAuth están pendientes.
- No se declara superioridad frente a vidIQ.

## [Seguridad] — 2026-12-04 — Verificada en rama de endurecimiento

- Se agregan locks pip/npm con versiones y hashes; las dependencias vulnerables reportadas durante la auditoría se actualizaron a versiones fijas.
- CI instala desde lockfiles, ejecuta `pip-audit`, `npm audit`, informe de licencias Python y allowlist de licencias npm.
- Se reducen permisos por job y se fijan Actions a SHA completos verificados contra sus releases oficiales.
- Se actualizaron Actions compatibles con Node 24 y se eliminaron avisos deprecación detectados en la primera ejecución de CI.
- Se agrega escáner local de patrones comunes de secretos sin imprimir valores y sobre el historial accesible; no sustituye una herramienta DLP exhaustiva.
- Se endurecen URLs y límites de importación, se rechazan redirecciones RSS, se requiere HTTPS para fuentes y referencias, y se comprueba XML/OPML contra DTD/ENTITY.
- Las solicitudes RSS usan `redirect: error`, además de validar la URL final cuando el navegador entrega una respuesta.
- Se elimina `innerHTML` de los puntos revisados; se conserva CSP explícita y caché del Service Worker limitada al shell estático.
- Se añade prototipo Web Crypto de respaldo cifrado sin reemplazar el formato JSON ni cambiar el flujo de restauración existente.
- E2E separa RSS local, una fixture local con CSP denegando un origen y otra fixture probando fallo CORS. El smoke externo del feed autorizado de EL PAÍS es una verificación separada.
- Se corrigió en E2E que los enlaces absolutos de entradas RSS importadas desde un archivo local fueran descartados al no tener URL base.
- GitHub Actions `47272464754` aprobó jobs Python, web, browser y security para `efce30a`; los cinco E2E de Chromium pasaron. `pip-audit` y `npm audit` informaron cero vulnerabilidades conocidas.
- Preflight OPTIONS real de YouTube permitió `X-Goog-Api-Key` para el dominio publicado; falta una búsqueda completa con clave restringida del propietario.
- La rama `security-hardening` no se ha integrado en `main`; no se desplegó este cambio. No se declara v1.0.0.

## [0.3.0] — 2026-12-03 — Vista previa publicada

- Se inició la consolidación de la PWA en módulos HTML/CSS/JavaScript.
- Se añadieron interfaz responsive, tema claro/oscuro/automático, soporte teclado y estados de resultados.
- Se añadieron búsquedas web de videos, canales, referencias exactas de canal y publicaciones recientes.
- Se añadió aceptación visible de privacidad y términos antes de consultar YouTube.
- Se añadieron páginas de ayuda, privacidad y términos, pendientes de revisión legal humana.
- Se configuraron recursos PWA y caché limitada al shell local; las llamadas de YouTube quedan excluidas.
- Los datos oficiales de YouTube no se persisten localmente; las métricas derivadas permanecen desactivadas.
- Publicada como vista previa en https://videoscope.historiasclinicas.net el 2026-12-03; el dominio, HTTPS y workflow de Pages fueron comprobados.
- CI pasó en el commit d6725d8: 11 pruebas Python y 7 pruebas web. Este release no se considera v1.0.0 estable.

## [0.4.0] — 2026-12-03 — En implementación

- Se corrigió la regresión de estilos que dejaba la interfaz sin el diseño responsive.
- Se preparan métricas oficiales por recurso, filtros de investigación y paginación.
- Se preparan proyectos, planificación, ideas, guiones, documentos y notas propias en IndexedDB.
- Se añaden lectores RSS/Atom con URL HTTPS (CORS del origen requerido) y archivo XML local.
- Se añade un adaptador experimental de IA local, consentido por envío, limitado a loopback y sin API Data.
- Se mantiene cerrado el nivel avanzado de métricas YouTube y se documenta el proceso de aceptación/auditoría.
- Se añade en curso respaldo JSON de proyectos, ideas, fuentes, documentos y notas propias; la restauración exige confirmación y excluye datos y claves de YouTube.
- Se incorpora en curso el radar de TeleTreinta Noticias: directorio local, clasificación y filtros por categoría, país e idioma, fichas editoriales, marcadores, selección para emisión y exportación CSV/JSON.
- Se añade deduplicación determinista por título normalizado, sin deduplicación semántica ni métricas inferidas.
- Se prepara una salida de exportación desacoplada para evaluar Vierordt; la integración aún no está conectada.
