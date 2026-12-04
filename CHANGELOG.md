# Changelog

Los cambios se documentan de forma cronológica. La fecha usa la zona horaria del proyecto, America/Bogota.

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
