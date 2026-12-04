# Arquitectura de VideoScope

## Producto activo

La PWA estática vive en `docs/` y utiliza HTML, CSS y JavaScript nativo. GitHub Pages puede publicar ese directorio. La capa de interfaz (`docs/index.html`, `docs/styles.css`) se mantiene separada del cliente de API (`docs/js/youtube.js`) y del controlador/UI (`docs/js/app.js`). No hay servidor obligatorio ni clave API compartida por SP Technologies.

## Flujo de datos

El usuario aporta una clave de YouTube Data API v3 y acepta los términos/política. El navegador solicita directamente `googleapis.com/youtube/v3/`. La clave existe en el campo de contraseña y memoria durante la sesión; no se guarda en URL de navegación, almacenamiento persistente, logs ni cachés. Respuestas y metadatos de YouTube solo viven en memoria para presentar la vista actual. El Service Worker permite caché de archivos estáticos propios en el mismo origen y no interviene en solicitudes de Google.

## Persistencia local

Las preferencias propias de UI pueden guardarse en localStorage. Funciones futuras de proyectos, notas, guiones y tareas usarán IndexedDB y un esquema versionado. No guardar estadísticas públicas, títulos, descripciones, miniaturas ni otros API Data sin un diseño que cumpla las políticas actuales y su expiración/actualización. Los datos propios del usuario deben ser exportables y eliminables.

## Límites de API y cumplimiento

Los valores y estadísticas mostrados se presentan como datos originales de YouTube, con campos ausentes explícitos. La aplicación no calcula métricas derivadas, crecimiento, outliers, tendencias o puntuaciones SEO. Desde 2026-06-01, las políticas publicadas reservan métricas derivadas y almacenamiento estadístico extendido para casos de uso auditados con autorización expresa. Revalidar las políticas antes de cada lanzamiento.

Las herramientas de producción local son independientes de YouTube y deben funcionar offline. No habrá integración IA activa por defecto; nunca se deben enviar datos de YouTube a proveedores de IA sin una base permitida y consentimiento claro.

## Python legacy

`app.py` y `videoscope.py` son la versión Python/Streamlit 0.2.x conservada por compatibilidad. No son la base de despliegue web y no deben recibir funcionalidades duplicadas. `analyze` permanece sin métricas derivadas. El test histórico que las esperaba está obsoleto y se actualizará.
