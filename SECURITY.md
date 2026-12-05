# Seguridad de VideoScope

## Alcance y postura

VideoScope es una PWA estática, local-first y de código abierto. No tiene autenticación de cuentas ni servidor propio. Esta política describe controles observados en el repositorio y no constituye certificación, garantía de seguridad ni revisión legal.

## Modelo de amenazas

Activos: clave de YouTube que el usuario aporta, proyectos/notas/documentos en IndexedDB, archivos de respaldo y recursos de la aplicación.

Adversarios y fallos considerados: contenido malicioso en feeds o archivos importados, página remota comprometida, extensión o script con acceso al mismo origen, dispositivo/perfil de navegador compartido, clave API filtrada desde herramientas de red, dependencia o Action comprometida, respuesta externa de gran tamaño/redirección/CORS, y corrupción o incompatibilidad de respaldo.

Fuera del modelo: protección frente a malware o administrador del dispositivo, cifrado del navegador/IndexedDB, confidencialidad de datos frente a una persona que controla el perfil, disponibilidad continua de terceros, y aislamiento de secretos que una PWA sin backend envía al proveedor.

## Controles

- La clave API vive en el campo de la pestaña y no se escribe a IndexedDB, URL de navegación ni caché del Service Worker. Sólo se escribe en localStorage (`videoscope.youtubeApiKey.v1`) si el usuario marca «Recordar esta clave en este dispositivo»; la opción está desactivada por defecto, desmarcarla o pulsar «Borrar clave» elimina la copia de inmediato, y únicamente `docs/js/key-store.js` accede a ese elemento (lo comprueba `tests/key-store.test.js`). Una clave recordada **no está protegida** frente a código del mismo origen, extensiones con acceso a la página ni personas con acceso al perfil del navegador; cifrarla con un secreto guardado en el mismo navegador no cambiaría ese riesgo, por eso no se presenta como cifrada. La mitigación real es la restricción de la clave por sitio web y por API en Google Cloud, y no activar la opción en dispositivos compartidos. Se envía directamente al endpoint oficial de Google en `X-Goog-Api-Key`; quien inspeccione la red del navegador puede verla. El uso del encabezado evita que aparezca en URL/logs ordinarios, pero no la oculta del usuario. El 2026-12-04 una solicitud OPTIONS sin clave al endpoint YouTube desde el origen publicado devolvió `Access-Control-Allow-Origin` coincidente y permitió `x-goog-api-key`; falta probar una búsqueda completa con la clave restringida del propietario.
- Los workflows solicitan `contents: read` en pruebas y en smoke externo; el job de despliegue Pages requiere `pages: write` e `id-token: write`. Las Actions se fijan a commits completos cuyas páginas oficiales de release muestran firma verificada; revisa el SHA al actualizar cada versión.
- Restringe cada clave de Google Cloud a **YouTube Data API v3** como restricción de API. Configura restricciones de aplicación de tipo **sitios web / HTTP referrers**, limitadas a los orígenes exactos usados (por ejemplo `https://videoscope.historiasclinicas.net/*` y, solo si se usa, el host de Pages). No uses `*`, evita referrers amplios, no reutilices claves con permisos sensibles, revisa cuota/uso y rota una clave si sospechas exposición. Las restricciones reducen abuso; no convierten una clave en secreto.
- Google documenta `X-Goog-Api-Key` como encabezado genérico de clave para APIs REST. VideoScope lo usa para no incluir la credencial en query strings. No es una medida para ocultar una clave usada desde el navegador; el request directo aún la expone a herramientas de red y extensiones autorizadas.
- CSP del documento principal mantiene una lista explícita de conexiones. El feed piloto queda restringido al origen `https://feeds.elpais.com`; CSP no concede CORS. Las URLs remotas deben estar permitidas también por allowlist en código y usar HTTPS. No hay proxy.
- La vista «Calles» añade a `connect-src` sólo `https://tiles.openfreemap.org` y `https://tiles.versatiles.org` (mapa de OpenStreetMap, sin clave), con los estilos fijados en `docs/js/streets.js`. MapLibre GL JS 6.21.0 (BSD-3-Clause) se sirve desde `docs/vendor/maplibre/`, copiado sin cambios; las pruebas comprueban sus huellas SHA-256. Los créditos del mapa los escribe VideoScope: no se inserta HTML del proveedor.
- El motor MapLibre del Globo y del Mapa 2D (0.32.0; predeterminado con «Automático» desde 0.33.0, si el navegador dibuja WebGL con aceleración) usa esa misma copia de MapLibre con un estilo propio (`docs/js/globe-gl.js`) cuyos datos están en memoria. No añade hosts a la CSP ni pide nada a terceros: lo comprueban `tests/globe-gl.test.js` y `tests/browser/globe-gl.spec.js`. La elección de motor (`videoscope:globe-engine` en localStorage) se valida al leerla. Los textos del globo son elementos HTML creados con `textContent` (nombres de Natural Earth y números), sin insertar HTML.
- La capa «Calles de OpenStreetMap» del motor MapLibre (0.34.0) no amplía la CSP: usa los mismos dos proveedores. Del estilo descargado (`fetch` sin credenciales, 30 s de límite) `providerStyle()` en `docs/js/globe-gl.js` sólo conserva fuentes vectoriales, ráster o de relieve cuyas URL están **todas** en el host del proveedor (comparando el prefijo `https://host/`, así que `host.otro.dominio` no pasa), capas de fondo o de esas fuentes, y glifos e iconos del mismo host. Renombra todo con el prefijo `osm:` para que no pueda sustituir capas propias, y rechaza un estilo con otra forma. Lo prueba `tests/globe-gl.test.js`. La capa está apagada por defecto, no se guarda al recargar y, si falla, se apaga sola.
- Las divisiones de primer nivel (0.34.0) son archivos JSON del propio sitio (`docs/data/regions/`, Natural Earth, dominio público), generados por `scripts/build-regions.mjs` desde un GeoJSON con SHA-256 registrado en el propio archivo y en GEO.md. Se validan (`format`, `scale`, anillos numéricos) al decodificarlos. Sus nombres se escriben con `textContent` (MapLibre) o `fillText` (canvas). El Service Worker sólo acepta en esa carpeta nombres `[A-Za-z0-9]+.json` y, sin conexión, responde con un error en vez de con la página.
- El parser RSS/OPML limita tamaño y elementos, rechaza DTD/entidades, deshabilita redirecciones fetch, valida URL/origen final, construye contenido como texto y no inserta HTML recibido.
- Respaldos JSON validan estructura, tipos, referencias, URLs y límites antes de restaurar. La restauración reemplaza todos los registros locales y exige confirmación de UI. Conserva una copia previa antes de restaurar.
- El Service Worker solo cachea recursos GET del shell enumerados en `CORE`; no cachea URLs con query, tráfico cross-origin, API YouTube, RSS, modelos locales ni `sw.js`.
- IA opcional limita destinos a loopback, rechaza credenciales/query/fragmento y requiere consentimiento para cada envío. El navegador puede bloquear PWA HTTPS a localhost por contenido mixto, CORS o acceso a red privada.

## Datos locales y cifrado

IndexedDB y localStorage no son llaveros seguros y no están cifrados por VideoScope. Los datos son accesibles a scripts ejecutados en el mismo origen y a usuarios con acceso al perfil del navegador. Protege el dispositivo y los archivos exportados. La recuperación depende de la copia de respaldo que conserva el usuario.

Respaldo cifrado (desde la 0.8.0). Al descargar el respaldo se puede elegir cifrarlo con una frase de contraseña:
- **Derivación:** PBKDF2-HMAC-SHA256 con 600 000 iteraciones, la cifra de la guía de OWASP sobre almacenamiento de contraseñas consultada el 2026-12-04. Web Crypto no ofrece Argon2id. Sal aleatoria de 16 bytes por archivo.
- **Cifrado:** AES-256-GCM con IV aleatorio de 12 bytes. El sobre JSON declara formato, versión, derivación, iteraciones y cifrado; al restaurar se rechaza cualquier otro valor o campo antes de descifrar.
- **Frase:** 12 caracteres como mínimo, escrita dos veces. Sólo existe en los campos del formulario mientras se prepara el archivo y se borra después; VideoScope no la guarda. Si se olvida, el respaldo no se puede recuperar.
- **Restauración:** una frase incorrecta y un archivo alterado fallan igual (la etiqueta GCM no coincide) y no cambian nada. Lo descifrado pasa por la misma validación que un respaldo sin cifrar y por la acción sensible `backup.restore`.
- **Límites de lo que protege:** cifra el archivo descargado. Los datos dentro del navegador (IndexedDB, localStorage) siguen sin cifrar, y un código malicioso que se ejecutara en este sitio podría leer la frase mientras se escribe. La fuerza de la protección depende de la frase.
- **Compatibilidad:** el respaldo sin cifrar sigue siendo el predeterminado y se lee como antes. La 0.7.1 no puede abrir un respaldo cifrado.

## GitHub Actions y cadena de suministro

Los workflows deben usar permisos mínimos por job, dependencias bloqueadas y auditadas y Actions fijadas a SHA completos cuya procedencia se haya verificado contra upstream. Un SHA por sí solo no demuestra que una acción sea confiable. Revisar cambios de workflows, lockfiles y acciones antes de integrar. No incluir claves ni archivos de credenciales en commits, issues o logs. CI usa `pip-audit`, `npm audit`, genera un informe de licencias Python y valida una lista explícita de licencias npm; las herramientas Python y npm se fijan mediante lockfiles. El escáner del repositorio detecta patrones conocidos y no garantiza descubrir todos los secretos.

GitHub Pages sirve archivos estáticos y no ofrece backend propio para ocultar claves, autorizar usuarios, añadir cabeceras arbitrarias del servidor en todos los planes o cifrar IndexedDB. Una CSP meta es una defensa adicional y no sustituye cabeceras HTTP de seguridad; algunas directivas solo son efectivas en cabeceras. HTTPS protege transporte, no datos guardados en el dispositivo. Ningún usuario debe tratar la PWA como una bóveda segura.

## Notificación responsable

Notifica vulnerabilidades de forma privada al propietario del repositorio mediante la función **Report a vulnerability** de GitHub Security Advisories si está habilitada. Si no aparece, solicita al propietario un canal privado mediante la información de contacto publicada en `historiasclinicas.net/contacto`. No publiques secretos, exploits funcionales ni datos de usuarios en issues públicos. Incluye versión/commit afectado, impacto, pasos mínimos reproducibles y mitigación sugerida. No adjuntes claves API ni datos privados. El equipo acusará recibo y coordinará una corrección y divulgación responsable; no se promete un SLA hasta que el Dr. Santiago Polo lo establezca formalmente.

## Verificación y limitaciones

Las pruebas automatizadas reducen regresiones, pero no prueban ausencia de vulnerabilidades. Las comprobaciones remotas dependen de disponibilidad, CORS y políticas de proveedores. Las auditorías de dependencias deben ejecutarse en CI con red y dependencias bloqueadas. Las evaluaciones locales no confirman configuración de Google Cloud, permisos efectivos del repositorio, cabeceras live ni seguridad del dispositivo.

## Historial Git y respuesta a secretos

La revisión de secretos debe escanear tanto el árbol actual como todos los refs/historial accesibles sin imprimir valores ni enviarlos a terceros. Un secreto detectado se considera comprometido: revócalo/rotalo primero en el proveedor. No borres ni reescribas historial compartido sin autorización explícita; coordina la limpieza tras rotación y preserva las pruebas necesarias.
