# VideoScope

Plataforma local-first de SP Technologies para investigación audiovisual y producción de contenidos. La PWA pública está en [videoscope.historiasclinicas.net](https://videoscope.historiasclinicas.net/).

## Funciones

- Búsqueda de videos, canales y publicaciones de canales con YouTube Data API v3.
- Presentación de estadísticas oficiales por recurso, filtros y paginación. El nivel estándar no calcula métricas derivadas.
- Investigación RSS/Atom mediante feeds que permitan CORS o archivos XML elegidos desde el dispositivo.
- Radar local para TeleTreinta Noticias: directorio de fuentes clasificables, búsqueda/filtros, deduplicación exacta de titulares, lectura, fichas editoriales, selección para emisiones y exportación de escaletas CSV/fichas JSON.
- Estudio offline para proyectos, fuentes, documentos, ideas, guiones, calendario y tareas; los registros propios se guardan en IndexedDB.
- Respaldo JSON local con validación antes de restaurar. Incluye registros propios y metadatos editoriales; no incluye respuestas de YouTube ni el texto completo de feeds externos.
- Adaptador de exportación editorial desacoplado que prepara el flujo para una integración futura con Vierordt; no existe conexión externa todavía.
- Adaptador experimental opcional a Ollama/LM Studio. Requiere aceptación en cada envío; solo transmite el prompt escrito por el usuario a una dirección local configurada. El navegador puede bloquear el acceso de una PWA HTTPS a localhost.
- Nivel avanzado de YouTube y YouTube Analytics API para canales propios permanecen desactivados hasta obtener las autorizaciones necesarias.

## Ejecutar localmente

Sirve `docs/` desde un origen HTTPS o `localhost`; un servidor estático de desarrollo es suficiente. Las búsquedas necesitan conexión y una clave propia de YouTube Data API v3, restringida a la API y a los referrers del sitio. No compartas la clave ni la guardes en archivos del proyecto.

## Desarrollo y pruebas

```sh
node --test tests/web.test.js
 npx playwright test
node --check docs/js/app.js
python -m pip install -r requirements.txt
python -m pytest -q
```

La aplicación Python/Streamlit en `app.py` se conserva como legacy. La PWA es el producto activo.

La suite de navegador usa Playwright/Chromium solo en CI; se instala como herramienta de prueba y no forma parte de la aplicación publicada. No se incorporaron bibliotecas de runtime: el lector RSS usa APIs nativas del navegador. El directorio y el radar requieren que cada feed permita CORS o que se abra un archivo local; no se emplean proxies. Los duplicados se detectan por igualdad de titulares normalizados, sin inferir equivalencias semánticas.

## Políticas y auditoría

Consulta [arquitectura](ARCHITECTURE.md), [roadmap](ROADMAP.md), [guía de auditoría YouTube](YOUTUBE_AUDIT.md), [políticas adicionales de métricas derivadas](https://developers.google.com/youtube/terms/derived-metrics-policy) y [cuotas/auditorías](https://developers.google.com/youtube/data/guides/quota_and_compliance_audits). La autorización ordinaria de Data API no activa métricas derivadas ni retención histórica avanzada.

## Documentación del sitio

La app incluye páginas de [ayuda](https://videoscope.historiasclinicas.net/help.html), [privacidad](https://videoscope.historiasclinicas.net/privacy.html), [términos](https://videoscope.historiasclinicas.net/terms.html) y [estado de auditoría](https://videoscope.historiasclinicas.net/audit-youtube.html). Los documentos legales necesitan revisión del responsable antes de tratar la vista previa como release estable.
