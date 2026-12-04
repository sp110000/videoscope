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
