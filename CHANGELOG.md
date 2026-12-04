# Changelog

Los cambios se documentan de forma cronológica. La fecha usa la zona horaria del proyecto, America/Bogota.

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
