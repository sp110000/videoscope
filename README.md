# VideoScope

Sistema operativo de inteligencia y crecimiento para creadores de video. Es una PWA local-first: los datos se quedan en el dispositivo y no requiere cuenta ni servidor.

- Versión publicada (0.7.1): [videoscope.historiasclinicas.net](https://videoscope.historiasclinicas.net/).

## Funciones (0.6.0)
- **Centro de mando:** selección actual y su contexto, decisiones abiertas, tareas próximas, acciones recientes, estado del canal, objetivos y recomendaciones prioritarias.
- **Globo 3D y mapa 2D:**
  - operan VideoScope por lugares, con expedientes, señales con fuente, fecha y certeza, y conexiones;
  - permiten crear hipótesis, decisiones y proyectos desde un país;
  - incluyen navegación sin mapa;
  - sincronizados con el grafo y el centro de mando ([GEO.md](GEO.md));
  - calles de OpenStreetMap (OpenFreeMap o VersaTiles, gratuitos y sin clave), cargadas sólo al pedirlas: con el motor MapLibre, como capa del propio globo y del Mapa 2D hasta el nivel de calle («Calles» es un atajo a esa capa); con el clásico, en la vista «Calles»;
  - departamentos, estados y provincias del país elegido (Natural Earth 1:10m, dominio público, servidos por este sitio), en los dos motores;
  - relieve: básico (Natural Earth, de este sitio, sin conexión) y, con el motor MapLibre, detallado al acercar (alturas de 30 m de Mapterhorn, gratuito y de código abierto, sólo al pedirlo), también bajo las calles, y terreno en 3D que se inclina y se gira (las mismas alturas);
  - motor MapLibre (WebGL) con la misma base propia y sin terceros, predeterminado («Automático») cuando el navegador dibuja WebGL con aceleración; el motor clásico (canvas, sin WebGL) sigue como respaldo automático y como opción.
- **Descubrir y Canales:**
  - YouTube Data API v3 con la clave del usuario: filtros enviados a la API, paginación, procedencia y cuota observada;
  - canales de referencia con notas;
  - comparación dentro del canal con su método visible.
- **Investigación:** tema → términos de muestra → ejemplos → evidencias a favor y en contra → oportunidad → propuesta. Cada investigación puede enlazarse a un objetivo.
- **Crecimiento:**
  - perfil del canal y objetivos medibles;
  - asesor por reglas con evidencia, inferencia, incertidumbre, acción, métrica y fecha de revisión;
  - funciona sin publicaciones.
- **Analítica:** CSV de YouTube Studio con mapeo manual, o OAuth con YouTube Analytics API (sólo lectura). Ofrece totales con método y comparación de periodos válida.
- **Laboratorio:** títulos (manuales, plantillas e IA local opcional) con criterios explicados, compositor de miniaturas con imágenes propias, revisión de guion y lista previa a la publicación.
- **Decisiones:**
  - marco de pregunta, opciones, razón, incertidumbres, responsable y seguimiento;
  - conversión en proyecto con tareas;
  - revisión con datos propios.
- **Grafo:** cada objeto con sus enlaces y su procedencia, incluidos los lugares.
- **Analista:** preguntas respondidas con herramientas autorizadas y citas verificadas. Las propuestas requieren aprobación. Funciona con Ollama, con LM Studio o sin IA.
- **Espacio de trabajo:** estudio, notas, radar RSS y respaldo JSON validado. Siguen operativos y sin nuevas ampliaciones.

Documentación: [producto](PRODUCT.md), [arquitectura](ARCHITECTURE.md), [ontología](ONTOLOGY.md), [acciones](ACTIONS.md), [inteligencia geográfica](GEO.md), [proveedores de IA](AI_PROVIDERS.md), [comparación con vidIQ](COMPETITIVE.md), [roadmap](ROADMAP.md), [continuidad](CONTINUITY.md) y [guía de prueba manual](PRUEBAS.md).

## Ejecutar localmente

Sirve `docs/` desde un origen HTTPS o `localhost`; un servidor estático de desarrollo es suficiente. Las búsquedas necesitan conexión y una clave propia de YouTube Data API v3, restringida a la API y a los referrers del sitio. No compartas la clave ni la guardes en archivos del proyecto.

## Desarrollo y pruebas

Pruebas de núcleos y contratos estáticos, con Node 22:

```bash
npm run test:web
```

Pruebas de navegador (Playwright y Chromium; recorrido de aceptación, migración, explorador, analítica, OAuth y analista con rutas simuladas). El proyecto `clasico` ejecuta todas con el motor clásico elegido; el proyecto `maplibre` repite las del globo, el mapa, «Calles», accesibilidad, aceptación y analítica propia con el motor predeterminado («Automático», que en ese Chromium es MapLibre):

```bash
npm ci && npx playwright install chromium && npx playwright test
```

Pruebas de la versión legacy en Python:

```bash
python -m pip install --require-hashes -r requirements.lock && python -m pytest -q
```

Los datos sintéticos existen sólo en `tests/`. El producto no incluye datos de ejemplo.

En CI también se ejecutan auditorías de dependencias, revisión de patrones de secretos en el árbol e historial accesible y verificación de SHA de Actions. Consulta [SECURITY.md](SECURITY.md) para alcance, limitaciones y cómo reportar vulnerabilidades.

La aplicación Python/Streamlit en `app.py` se conserva como legacy. La PWA es el producto activo.

La clave de YouTube se manda en `X-Goog-Api-Key`, nunca en URL; sólo se guarda en el navegador si el usuario marca «Recordar esta clave en este dispositivo» (desactivado por defecto). Sigue siendo visible en las herramientas de red del navegador: restringe la clave a YouTube Data API v3 y al referrer HTTPS exacto del sitio. Un preflight OPTIONS sin clave confirmó el 2026-12-04 que el endpoint de YouTube permite ese encabezado desde el dominio publicado; una búsqueda completa aún requiere prueba con la clave restringida del propietario. GitHub Pages no proporciona un backend para ocultar la clave ni cabeceras HTTP de servidor personalizadas en todas las configuraciones.

El respaldo puede cifrarse con una frase de contraseña (PBKDF2-HMAC-SHA256 con 600 000 iteraciones y AES-256-GCM, en el navegador; desde la 0.8.0). Protege el archivo descargado, no los datos guardados en el navegador, y sin la frase no se puede abrir.

Los modelos de IA son locales (Ollama o LM Studio) y opcionales. Los datos de YouTube Analytics API nunca se envían a un modelo. Vierordt no está integrado: ver [AI_PROVIDERS.md](AI_PROVIDERS.md). El respaldo JSON existente permanece disponible y compatible.

La suite de navegador usa Playwright/Chromium sólo en pruebas; se instala como herramienta de prueba y no forma parte de la aplicación publicada. La única biblioteca de runtime es MapLibre GL JS (BSD-3-Clause), copiada sin cambios en `docs/vendor/maplibre/` y descargada del propio sitio sólo al usar «Calles» o el motor MapLibre del globo. El lector RSS usa APIs nativas del navegador. El directorio y el radar requieren que cada feed permita CORS o que se abra un archivo local; no se emplean proxies. Los duplicados se detectan por igualdad de titulares normalizados, sin inferir equivalencias semánticas.

## Políticas y auditoría

Consulta [arquitectura](ARCHITECTURE.md), [roadmap](ROADMAP.md), [guía de auditoría YouTube](YOUTUBE_AUDIT.md), [políticas adicionales de métricas derivadas](https://developers.google.com/youtube/terms/derived-metrics-policy) y [cuotas/auditorías](https://developers.google.com/youtube/data/guides/quota_and_compliance_audits). La autorización ordinaria de Data API no activa métricas derivadas ni retención histórica avanzada.

## Documentación del sitio

La app incluye páginas de [ayuda](https://videoscope.historiasclinicas.net/help.html), [privacidad](https://videoscope.historiasclinicas.net/privacy.html), [términos](https://videoscope.historiasclinicas.net/terms.html) y [estado de auditoría](https://videoscope.historiasclinicas.net/audit-youtube.html). Los documentos legales necesitan revisión del responsable antes de tratar la vista previa como release estable.
