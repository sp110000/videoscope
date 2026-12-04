# VideoScope — roadmap hacia v1.0.0

> **Cambio de dirección (2026-12-04):** VideoScope ayuda a descubrir oportunidades en YouTube, comprender qué ocurre en un nicho y tomar decisiones de contenido con evidencia verificable. Ver [PRODUCT.md](PRODUCT.md). Las funciones editoriales (RSS, escaleta, biblioteca documental, estudio) siguen operativas pero **sin nuevas ampliaciones**.

## Bloques prioritarios

| Bloque | Estado |
| --- | --- |
| 1. Explorador sólido (filtros en API, paginación atómica, procedencia, cuota, errores) | Implementado en `security-hardening` |
| 2. Canales de referencia (grupos, notas, actualización manual fechada, subidas) | Implementado en `security-hardening`; histórico/alertas pendientes |
| 3. Analítica del canal propio (CSV oficial → OAuth) | Importación CSV implementada en `security-hardening`; compatibilidad pendiente de un archivo real; OAuth no implementado |
| 4. Temas y oportunidades / outliers con método | No implementado |
| 5. Títulos, miniaturas e IA con contexto | No implementado |

Fecha de revisión: 2026-12-03. La aplicación web es el producto activo. La aplicación Python permanece como legacy y no se desarrollará en paralelo salvo correcciones de seguridad o mantenimiento necesarias.

## Estado actual

| Versión | Estado | Alcance |
| --- | --- | --- |
| 0.2.0 Python | Legacy | Consulta de canales y videos con YouTube Data API v3. |
| 0.3.0 web | Vista previa publicada (2026-12-03) | PWA, búsquedas públicas, presentación adaptable, consentimiento y documentación básica. CI y despliegue comprobados; no es release estable. |
| 0.4.0 investigación y estudio | En implementación | Rediseño visual, métricas originales por recurso, filtros/paginación, RSS/Atom, proyectos, documentos, flujo editorial, notas y adaptador IA local con consentimiento. |
| 0.5.0 competencia | Parcial / sujeto a política | Mostrar estadísticas originales; comparar por separado, sin agregarlas ni calcular crecimiento. Revisar permisos antes de habilitar cualquier análisis. |
| 0.6.0 IA | Adaptador local experimental | Ollama/LM Studio por loopback, prompt propio y aceptación explícita; CORS/PNA puede impedir la conexión desde PWA. Sin datos YouTube. |
| 0.7.0 producción local | En implementación | Proyectos, calendario, ideas, guiones, tareas, bibliografía y documentos propios en IndexedDB. |
| 0.8.0 interoperabilidad | En implementación | Respaldo y restauración JSON versión 1, con validación estricta y exclusión de datos YouTube; faltan validar y publicar. |
| 0.8.1 radar editorial | En implementación | Directorio RSS/Atom local, categorías/país/idioma, deduplicación exacta, filtros, fichas y escaleta para TeleTreinta Noticias. Integración Vierordt futura y desacoplada. |
| 0.9.0 seguridad/calidad | Verificada en rama `security-hardening` (2026-12-04) | Locks reproducibles, auditoría de dependencias, permisos mínimos, Actions SHA, escaneo de secretos, validación de importaciones, CSP y caché limitada. GitHub Actions pasó; el cambio sigue sin integrar a `main`. |
| 1.0.0 estable | No declarar | Requiere pruebas en verde, revisión legal/políticas, API real, instalación y publicación verificadas, y aprobación del propietario. |

## Próximas tareas

1. Separar y verificar módulos web y cobertura automatizada en CI.
2. Completar importación/exportación JSON validada de proyectos y documentos propios.
3. Añadir pruebas browser-based, accesibilidad y responsive; verificar instalación PWA en navegadores objetivo.
4. Validar RSS remoto y modelos locales en navegadores reales, sin depender de proxies.
5. Validar búsquedas reales con credenciales del propietario y confirmar datos oficiales mostrados por recurso.
6. Obtener revisión humana de política de privacidad, términos, autorización de YouTube y titularidad/licencia.
7. Preparar y presentar el API Client a aceptación de enmienda/auditoría según [YOUTUBE_AUDIT.md](YOUTUBE_AUDIT.md); mantener cerrado el gate hasta autorización escrita.
8. GitHub Pages, dominio/DNS y HTTPS están configurados y verificados para la vista previa; volver a comprobar tras cada despliegue.
9. Completar metadatos, guía, ficha de tienda y capturas reales.

## Bloqueos externos conocidos

- Solicitud de métricas derivadas, sentimiento, históricos y retención ampliada pendiente de aceptación de enmienda y autorización/auditoría aplicable de YouTube.
- YouTube Analytics API para canales propios requiere OAuth y consentimiento; no está implementada.
- Conexión a feeds RSS/Atom depende de CORS del sitio de origen.
- Conexión directa PWA HTTPS a Ollama/LM Studio local depende de CORS, mixed content y controles PNA del navegador.
- Las búsquedas API reales deben probarse con la clave restringida del propietario y sin compartirla.
- GitHub Pages no oculta claves de API ni permite configurar libremente todos los encabezados HTTP de respuesta; una clave enviada desde el navegador siempre es visible a quien controle ese navegador.
- La invocación con `X-Goog-Api-Key` puede necesitar CORS preflight; la red local bloqueó la comprobación externa sin clave, por lo que se requiere verificarla desde CI o desde el origen publicado.
- En macOS 12 la versión fijada de Playwright no admite instalar Chromium; E2E se ejecuta en Ubuntu CI, donde la suite local de cinco casos ya pasó.
- La suite local reproducible de cinco casos Chromium pasó en el job `browser` de GitHub Actions para `efce30a`; el smoke E2E contra el dominio productivo y una búsqueda real con clave restringida del propietario no forman parte de ese resultado.
