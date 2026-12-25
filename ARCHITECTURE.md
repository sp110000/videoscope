# Arquitectura de VideoScope (0.7.0, revisada 2026-12-04)

## Decisión principal: PWA local-first sin backend
VideoScope es una PWA estática servida desde `docs/` por GitHub Pages. Está escrita con HTML, CSS y módulos JavaScript nativos, sin framework ni dependencias de runtime. Los datos del usuario viven en IndexedDB de su dispositivo.

No hay backend obligatorio. Ninguna capacidad actual lo necesita:
- YouTube Data API se usa con la clave del usuario.
- La analítica propia llega por CSV o por OAuth en el navegador (modelo de token de Google Identity Services).
- La IA es local.

Un backend sólo estaría justificado por:
1. ocultar secretos de cliente, cosa que el modelo de token no necesita;
2. tareas desatendidas, porque una PWA cerrada no vigila YouTube;
3. sincronización entre dispositivos.

Las tres son decisiones del propietario, con coste y tratamiento de datos.

| Capacidad | Local (hoy) | Requiere infraestructura |
| --- | --- | --- |
| Explorar YouTube, referencias, investigación, decisiones, laboratorio, asesor, grafo, analista sin IA | ✓ | — |
| Globo 3D y mapa 2D (fronteras Natural Earth incluidas en la app) | ✓ | Teselas o mapas detallados: servidor de teselas o estilo autoalojado ([GEO.md](GEO.md)) |
| Analítica propia por CSV u OAuth | ✓ | Cliente OAuth en Google Cloud (propietario); verificación de Google para uso público |
| IA | ✓ Ollama / LM Studio en el dispositivo | IA en la nube: claves fuera del frontend, coste, privacidad |
| Alertas o vigilancia con la app cerrada | ✗ | Servidor programado y retención conforme a políticas |
| Sincronización | ✗ (respaldo JSON manual) | Servidor con cuentas |

## Capas
1. **Fuentes:**
   - `youtube.js` (Data API, cuota observada, zona America/Bogota)
   - `youtube-analytics.js` y `oauth-ui.js` (Analytics API, token en memoria)
   - `title-structure.js`: longitud, patrones y términos de los títulos recientes de las referencias. Los títulos llegan de `fetchRecentUploads` (`youtube.js`), se guardan sólo en memoria (`references.js`) y el Laboratorio los lee con `currentTitleProfile()`.
   - `analytics.js` (importador de CSV de Studio):
     - deduce el tipo de archivo de las columnas (`layout`: `table`, `content-daily` o `channel-daily`);
     - guarda la suma del periodo de cada contenido de una serie en `contents`, separada de `videos`;
     - `crossCheckExport` contrasta los archivos de una misma exportación;
     - `scripts/check-studio-export.mjs` aplica las mismas funciones a la exportación del propietario, en su equipo;
     - los fixtures sintéticos están en `tests/fixtures/studio-export.js`.
2. **Ontología:** `ontology.js` define tipos de objeto, enlaces, procedencia y grafo. Ver [ONTOLOGY.md](ONTOLOGY.md).
3. **Almacenamiento:** `db.js`.
   - IndexedDB `videoscope-local` v2: store `records`, índices `type`, `updatedAt` y `refs` multiEntry.
   - `exclusive()` serializa las secuencias leer-modificar-escribir.
   - Migración v1→v2 probada.
4. **Acciones:** `actions.js` (criterios, sensibles, auditoría, aprobación humana para la IA) y `action-runner.js`. Ver [ACTIONS.md](ACTIONS.md).
   - Desde la 0.8.0 sólo `action-runner.js` escribe en `db.js`. Todos los módulos cambian objetos mediante acciones; una prueba revisa cada archivo de `docs/js/`.
   - Los borrados usan `confirmAndDelete()`: diálogo del navegador y acción sensible.
   - `perform(name, params, { actor, approval, confirmed, origin })`. El actor `sistema` sólo ejecuta la conservación de 30 días de los informes de la API.
5. **Motores (núcleos puros, probados en Node):**

   | Motor | Módulo |
   | --- | --- |
   | Descubrimiento y competencia | `research.js` |
   | Analítica | `analytics.js` |
   | Crecimiento (asesor v1) | `growth.js` |
   | Revisión de guion | `script-review.js` |
   | Criterios y plantillas | `editorial-checks.js` |
   | Decisiones | `decisions-core.js` |
   | Analista | `analyst.js` + `ai-providers.js`; ver [AI_PROVIDERS.md](AI_PROVIDERS.md) |
   | Geográfico (relaciones con evidencia, proyecciones, búsqueda de lugares) | `geo.js` + `geo-model.js`; observaciones de la API en memoria en `geo-observations.js`; ver [GEO.md](GEO.md) |

6. **Interfaz:** `views.js` es el router por hash.
   - Trece vistas: Centro de mando, Globo 3D, Mapa 2D, Grafo de inteligencia, Descubrir, Canales, Investigación, Crecimiento, Analítica, Laboratorio, Decisiones, Analista y Espacio de trabajo.
   - Cuatro vistas comparten la selección (`selection.js`): globo, mapa, grafo y centro de mando (`command-ui.js`).
   - El globo y el mapa (`geo-ui.js`) se cargan con `import()` sólo al abrirlos. Si fallan, el resto sigue funcionando.
   - Las anclas antiguas abren la vista que contiene el elemento.
   - Módulos de UI: `*-ui.js`, `decisions.js`, `title-lab.js`, `references.js`, `own-analytics.js`, `workspace.js`.

Eventos entre módulos (`CustomEvent` en `window`):
- `videoscope:records-replaced` (restauración)
- `videoscope:objects-changed` (acciones; `detail.types` lista los tipos afectados y `concerns()` evita redibujar formularios por cambios ajenos; `detail.origin` permite a decisiones y laboratorio ignorar sus propios avisos)
- `videoscope:analytics-changed`
- `videoscope:workspace-changed`
- `videoscope:view-changed`
- `videoscope:selection-changed` (lugar u objeto seleccionado, con su vista de origen)
- `videoscope:geo-observations` (datos de YouTube en memoria para el globo)
- `videoscope:active-research-changed` (Descubrir marca los resultados que ya están en la investigación activa; `research-ui.js` es quien la conoce)

Cada `init*` se protege contra doble registro.

## Datos de YouTube y políticas
- La clave se envía en `X-Goog-Api-Key` y no aparece en URL, IndexedDB, respaldos ni caché. Por defecto vive sólo en memoria.
- Persistencia opcional: con «Recordar esta clave en este dispositivo» se guarda en localStorage (`key-store.js`, el único módulo que accede a ella; UI en `key-ui.js`). El campo queda bloqueado (`readOnly`) y enmascarado. Desmarcar o «Borrar clave» la elimina. Si el almacenamiento está bloqueado, lleno o no existe, se informa y la clave funciona sólo en la sesión. No se cifra porque una clave que JavaScript recupera sola no quedaría protegida; ver [SECURITY.md](SECURITY.md).
- Las respuestas de Data API viven en memoria. Se persisten sólo IDs y notas propias.
- Los informes de Analytics API se guardan sólo si el usuario lo pide, con purga a 30 días y borrado más revocación al desconectar.
- Los cálculos propios se etiquetan como tales (política de métricas derivadas).
- Los datos de Analytics API nunca se envían a modelos de IA.
- El Service Worker no intercepta orígenes externos.
- Detalle y fuentes en [PRODUCT.md](PRODUCT.md).

## Service Worker y PWA
- Lista cerrada de recursos del shell; una prueba exige que todos los módulos de `docs/js` estén precacheados.
- Caché versionada (`videoscope-shell-v16`), con actualización controlada por el usuario. La página sólo se recarga al sustituir un Service Worker activo, nunca en la primera visita. Incluye `data/countries-110m.json`, así que el globo funciona sin conexión.
- La migración de IndexedDB conserva los datos al actualizar. La prueba de producción comprueba la versión 2 y la persistencia tras actualizar el SW.
- La CSP se entrega por `<meta>`:
  - `connect-src` limitado a Google APIs, el piloto RSS y los puertos locales de Ollama y LM Studio;
  - scripts propios más Google Identity Services.
  - El modo geográfico no añade ningún host: los datos son del mismo origen y no hay teselas.

## Respaldo
- JSON v1 con lista de campos permitidos y validadores de forma por tipo, incluidos los nuevos objetos (perfil, objetivos, recomendaciones, auditoría, marco de decisión, guion).
- `refs` no se exporta: se recalcula al restaurar.
- Se excluyen claves y respuestas de API.

## Pruebas
- `npm run test:web`: núcleos y contratos estáticos con `node --test`.
- Playwright (`playwright.config.js`) con rutas simuladas, sólo en pruebas:
  - recorrido de aceptación de 16 pasos;
  - recorrido geográfico de 8 pasos, señales de YouTube, carga bajo demanda y móvil;
  - analista con modelo simulado;
  - migración de IndexedDB;
  - explorador, analítica, OAuth y radar;
  - clave recordada (12 escenarios, almacenamiento lleno, bloqueado o inexistente, otra pestaña);
  - Descubrir: búsqueda → investigación → comparación en el canal → decisión, y móvil.
- CI (`tests.yml`): web más `node --check` de cada módulo, navegador y seguridad (secretos, pins, licencias, auditorías).
- `pages.yml` despliega al integrar en `main` y ejecuta las pruebas contra el dominio.

## Python (retirado)

La versión Streamlit anterior (`app.py`, `videoscope.py`) se retiró el 2026-12-25 por decisión del propietario: exigía Pillow, con una vulnerabilidad sin versión corregida (GHSA-rr9w-vmjp-9cg9). Sigue en el historial de Git (`0ab7c69`). Los scripts de `scripts/*.py` sólo usan la biblioteca estándar.

`docs/js/backup.js` define el formato portable JSON versión 1. Solo incluye registros locales mediante listas de campos permitidos: estudio, notas, canales de referencia (ID y notas propias) e importaciones de CSV de YouTube Studio guardadas por el usuario (`analytics-import`). Excluye por diseño las claves API y las respuestas de consultas a la API de YouTube. La restauración valida el archivo entero y referencias de proyecto antes de reemplazar el store en una transacción IndexedDB. Los documentos se codifican en Base64 (15 MB por archivo; 32 MB por respaldo). El archivo descargado deja de estar bajo el límite de privacidad local de la PWA y el usuario debe protegerlo. Desde la 0.8.0 el archivo puede cifrarse con una frase de contraseña: `encryptBackup` y `decryptBackup` (PBKDF2-HMAC-SHA256, 600 000 iteraciones; AES-256-GCM) y `readBackupFile`, que lee respaldos cifrados o no y pide la frase sólo si hace falta. Detalle en [SECURITY.md](SECURITY.md#datos-locales-y-cifrado). RSS y resultados de búsqueda no se conservan en respaldos.

El radar reutiliza DOMParser, Fetch y URL nativos. Se evaluó `rss-parser` (MIT, ver repositorio upstream) pero no se incorpora porque duplicaría el lector RSS/Atom del navegador y no elimina los bloqueos CORS. Playwright Test (Apache-2.0 según el proyecto upstream) se instala únicamente en CI para navegador E2E, fuera del producto estático. La salida de escaleta CSV y fichas JSON es el adaptador desacoplado para futura interoperabilidad con Vierordt; no se presupone un protocolo remoto.
