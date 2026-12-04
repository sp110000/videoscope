# VideoScope — roadmap hacia v1.0.0

Fecha de revisión: 2026-12-03. La aplicación web es el producto activo. La aplicación Python permanece como legacy y no se desarrollará en paralelo salvo correcciones de seguridad o mantenimiento necesarias.

## Estado actual

| Versión | Estado | Alcance |
| --- | --- | --- |
| 0.2.0 Python | Legacy | Consulta de canales y videos con YouTube Data API v3. |
| 0.3.0 web | Vista previa publicada (2026-12-03) | PWA, búsquedas públicas, presentación adaptable, consentimiento y documentación básica. CI y despliegue comprobados; no es release estable. |
| 0.4.0 investigación | Pendiente | Proyectos y notas propias, sin métricas derivadas de YouTube. |
| 0.5.0 competencia | Parcial / sujeto a política | Mostrar estadísticas originales; comparar por separado, sin agregarlas ni calcular crecimiento. Revisar permisos antes de habilitar cualquier análisis. |
| 0.6.0 IA | No activada | Requiere evaluación de política, consentimiento expreso y diseño que no envíe API Data a modelos. |
| 0.7.0 producción local | Pendiente | Proyectos, calendario, Kanban, ideas, notas, tareas y guiones propios en IndexedDB. |
| 0.8.0 interoperabilidad | Pendiente | Importación/exportación JSON validada, copia y restauración de datos propios. |
| 0.9.0 seguridad/calidad | En progreso | CSP, pruebas JS/API, accesibilidad, almacenamiento, PWA, dependencia y seguridad. |
| 1.0.0 estable | No declarar | Requiere pruebas en verde, revisión legal/políticas, API real, instalación y publicación verificadas, y aprobación del propietario. |

## Próximas tareas

1. Separar y verificar módulos web y cobertura automatizada en CI.
2. Completar la investigación local-first con IndexedDB para datos propios y exportación/importación validada.
3. Endurecer CSP, caché y actualización PWA; ejecutar auditoría de accesibilidad y prueba responsive automatizada.
4. Validar búsquedas reales con credenciales del propietario en un navegador, sin registrar ni guardar claves.
5. Obtener revisión humana de política de privacidad, términos, autorización de YouTube y titularidad/licencia.
6. GitHub Pages, dominio/DNS y HTTPS están configurados y verificados para la vista previa; volver a comprobar tras cada despliegue.
7. Completar metadatos, guía, ficha de tienda, capturas reales y notas de versión.

## Bloqueos externos conocidos

- La sesión local no tiene `gh` autenticado ni acceso a configuración de repositorio, Pages, Actions o plan; el despliegue no se puede confirmar desde el checkout.
- No se conoce el plan vigente de la organización. GitHub Pages está disponible para repositorios privados con GitHub Pro, Team, Enterprise Cloud o Enterprise Server; GitHub Free requiere que el repositorio sea público. No cambiar la visibilidad sin autorización.
- DNS requiere al propietario del dominio y la validación del proveedor. Para este subdominio, el registro habitual es `CNAME videoscope -> sp110000.github.io`; confirmar primero el destino Pages asignado y eliminar conflictos en DNS.
- La API real requiere una clave de Google Cloud del propietario con API y referrer restringidos.
- Métricas derivadas y retención extendida quedan deshabilitadas mientras no exista aprobación de auditoría de YouTube aplicable al caso.
