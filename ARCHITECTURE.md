# Arquitectura de VideoScope

## Producto y módulos

VideoScope es una PWA estática servida desde `docs/` por GitHub Pages. El cliente está escrito en HTML, CSS y módulos JavaScript nativos. No necesita un servidor propio. El shell incluye módulos para YouTube, IndexedDB, RSS/Atom y adaptadores opcionales para IA local. La interfaz y los registros creados por el usuario siguen disponibles sin conexión después de cargar los recursos.

La aplicación tiene dos niveles:

- **Estándar:** lecturas ordinarias de YouTube Data API, con cifras originales presentadas por recurso, sin sumas, promedios, puntuaciones, sentimiento ni históricos.
- **Avanzado:** interfaz/capacidad reservada con `ADVANCED_YOUTUBE_ANALYTICS_ENABLED = false`. Requiere aceptación de la enmienda aplicable, autorización/auditoría escrita para los usos correspondientes, controles de retención y aprobación de SP Technologies. Una clave válida no abre este gate.

YouTube Analytics API para canales propios es una integración aparte y futura: requiere OAuth, scopes mínimos, consentimiento, revocación y aislamiento de datos autorizados por dueño.

## Flujo de datos de YouTube

El usuario proporciona su propia clave de YouTube Data API v3 y acepta los términos/política. El navegador envía requests directamente a `googleapis.com/youtube/v3/`. La clave se mantiene en memoria del campo durante la sesión y no se persiste en IndexedDB/localStorage, URL de navegación ni caché del Service Worker. La clave se envía en el encabezado `X-Goog-Api-Key`, parámetro HTTP reconocido por Google Cloud REST; así no aparece en la URL, pero sigue siendo visible a quien inspeccione las solicitudes del navegador. Un OPTIONS sin clave del 2026-12-04 confirmó que el endpoint permite este encabezado para el origen publicado; aún se requiere probar una búsqueda completa con la clave restringida del propietario. El Service Worker no intercepta ese origen ni sus respuestas. Las métricas mostradas son campos originales por video o canal y se identifican como tales.

Títulos, descripciones, estadísticas y miniaturas API solo viven en memoria para presentar la página actual. No se usan en notas persistentes ni prompts IA. Los datos no autorizados no deben almacenarse más de 30 días; la aplicación evita persistirlos. El nivel avanzado requerirá refresco y borrado según el alcance escrito aprobado.

## Datos de usuario y almacenamiento

`docs/js/db.js` ofrece IndexedDB versionado (`videoscope-local`, store `records`) para proyectos, ideas, guiones, tareas, fechas editoriales, referencias, documentos importados y observaciones del usuario. Estos son registros propios y funcionan offline; el usuario puede borrar cada elemento y el almacenamiento del sitio. Se establece un límite de 15 MB para cada documento. No se sincronizan ni salen del dispositivo por defecto.

RSS/Atom se puede leer desde URLs HTTPS que permitan CORS o desde XML local. El parser limita lecturas a 2 MB y 100 entradas, construye texto con APIs DOM seguras y no cachea ni persiste resultados del feed.

## Inteligencia artificial local opcional

El adaptador experimental admite formatos de Ollama y LM Studio apuntados a loopback. Solo envía el prompt escrito por el usuario tras confirmación explícita; nunca adjunta API Data. PWA HTTPS a HTTP local puede fallar por CORS, mixed content o Private Network Access. No hay proxy, puente ni promesa de compatibilidad universal. No se permite seleccionar hosts remotos mediante este adaptador.

## Service Worker y PWA

El Service Worker usa una lista cerrada de recursos estáticos same-origin, elimina cachés de versiones anteriores y ofrece una actualización controlada. Ignora requests con query string, requests no GET, `sw.js`, otros orígenes y, especialmente, YouTube API. Solo se cachea el shell de la aplicación y páginas/documentación locales.

La CSP se entrega mediante `<meta>` porque GitHub Pages no permite configurar headers HTTP arbitrarios en este workflow. La directiva `frame-ancestors` no funciona en una CSP meta; si el hosting pasa a admitir headers, se debe añadir allí junto con `X-Content-Type-Options` y una política de referrer. La aplicación no incrusta contenido en frames.

## Cumplimiento y gates

La guía [YOUTUBE_AUDIT.md](YOUTUBE_AUDIT.md) recoge la ruta de aceptación de la enmienda, auditoría, solicitud de cuota y evidencia necesaria. La política adicional permite categorías de métricas derivadas bajo sus condiciones y, si el caso es aceptado, ciertos datos estadísticos/derivados hasta 36 meses; títulos, nombres, descripciones y comentario mantienen el período general de 30 días. El gate avanzado no se activa por configuración de usuario.

## Python legacy

`app.py` y `videoscope.py` conservan la versión Streamlit anterior por compatibilidad histórica. La PWA es el único producto activo; los archivos Python se mantienen en CI hasta que el propietario decida retirar la versión legacy.

`docs/js/backup.js` define el formato portable JSON versión 1. Solo incluye registros locales mediante listas de campos permitidos: estudio, notas, canales de referencia (ID y notas propias) e importaciones de CSV de YouTube Studio guardadas por el usuario (`analytics-import`). Excluye por diseño las claves API y las respuestas de consultas a la API de YouTube. La restauración valida el archivo entero y referencias de proyecto antes de reemplazar el store en una transacción IndexedDB. Los documentos se codifican en Base64 (15 MB por archivo; 32 MB por respaldo). El archivo descargado deja de estar bajo el límite de privacidad local de la PWA y el usuario debe protegerlo. Existe un helper experimental para un sobre AES-GCM derivado con PBKDF2; aún no está conectado a la interfaz ni altera importación/exportación JSON, por lo que no se presenta como recuperación lista para usuarios. RSS y resultados de búsqueda no se conservan en respaldos.

El radar reutiliza DOMParser, Fetch y URL nativos. Se evaluó `rss-parser` (MIT, ver repositorio upstream) pero no se incorpora porque duplicaría el lector RSS/Atom del navegador y no elimina los bloqueos CORS. Playwright Test (Apache-2.0 según el proyecto upstream) se instala únicamente en CI para navegador E2E, fuera del producto estático. La salida de escaleta CSV y fichas JSON es el adaptador desacoplado para futura interoperabilidad con Vierordt; no se presupone un protocolo remoto.
