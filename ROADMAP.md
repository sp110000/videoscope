# VideoScope — roadmap (revisado 2026-12-04)

> **Dirección:** VideoScope es un sistema operativo de inteligencia y crecimiento para creadores de video. Ver [PRODUCT.md](PRODUCT.md).
>
> Las funciones editoriales siguen operativas pero **sin nuevas ampliaciones**: RSS, escaleta, biblioteca documental y estudio.

## Etapas de la directiva maestra

### A. Fundamentos
**Alcance:** ontología versionada, procedencia, índice de enlaces, migración de IndexedDB, capa de acciones con auditoría.
**Estado:** **Hecho** (b8fc56a, 1aac9ab).
**Criterios de aceptación:**
- `tests/ontology.test.js` y `tests/growth.test.js` pasan.
- `migration.spec.js` migra de v1 a v2 sin pérdida de datos.
- El respaldo hace el viaje de ida y vuelta con los tipos nuevos.

### B. Crecimiento
**Alcance:** perfil del canal, objetivos con progreso, asesor por reglas v1, vista Resumen.
**Estado:** **Hecho** (1aac9ab).
**Criterios de aceptación:**
- Las recomendaciones llevan evidencia, inferencia, incertidumbre, acción, métrica y revisión.
- El asesor funciona con 0 publicaciones.
- Los informes solapados nunca se suman.

### C. Decisiones y laboratorio
**Alcance:** marco de decisión, conversión en proyecto con tareas, revisión de guion, lista previa, plantillas.
**Estado:** **Hecho** (1aac9ab).
**Criterios de aceptación:**
- La decisión sólo se confirma con pregunta, al menos 2 opciones, opción elegida y razón.
- `acceptance.spec.js` cubre los pasos 9–12 y 16.

### D. Analista
**Alcance:** herramientas, citas verificadas, propuestas con aprobación, Ollama, LM Studio y modo sin IA.
**Estado:** **Hecho**, con modelo simulado.
**Criterios de aceptación:**
- `tests/analyst.test.js` cubre la inyección y los resultados inventados.
- Las propuestas sólo se ejecutan tras la aprobación.
- **Pendiente:** probar con un modelo local real en un navegador del propietario.

### E. Interfaz por vistas y grafo
**Alcance:** once vistas, grafo de inteligencia, enlaces antiguos compatibles.
**Estado:** **Hecho** (1aac9ab).
**Criterios de aceptación:**
- Las 20 pruebas E2E pasan.
- **Pendiente:** auditoría de accesibilidad y móvil en dispositivos reales.

### G. Inteligencia geográfica
**Alcance:** globo 3D, mapa 2D, grafo y centro de mando sincronizados; relaciones de lugar con evidencia; hipótesis editoriales; recorrido globo → proyecto.
**Estado:** **Hecho en la rama** (0.6.0), probado con datos sintéticos y geometría real.
**Criterios de aceptación:**
- `tests/geo.test.js` y `tests/browser/geo.spec.js` pasan.
- Ninguna ubicación sin evidencia; las señales de YouTube no se persisten.
- El modo geográfico se carga bajo demanda y su fallo no afecta al resto.
- **Pendiente:** comprobar las señales con datos reales de YouTube (clave del propietario) y medir en un móvil real de gama baja.

### H. Acceso y flujo de Descubrir
**Alcance:** recordar la clave de YouTube de forma opcional; tarjetas de Descubrir con acciones de investigar, comparar y guardar; barra de investigación activa; procedencia y filtros plegados; móvil.
**Estado:** **Hecho y publicado** (0.7.0, 6f1ac32). Probado con claves ficticias y API simulada, también en el dominio.
**Criterios de aceptación:**
- `tests/key-store.test.js` y `tests/browser/api-key.spec.js` cubren los 12 escenarios de la clave, incluidos el almacenamiento lleno, bloqueado o inexistente.
- `tests/browser/discover.spec.js` recorre búsqueda → investigación → comparación → decisión, también en Pixel 5 emulado.
- La clave no aparece en URL, respaldos, registros ni mensajes de error.
- **Pendiente:** comprobarlo en el dominio con la clave restringida del propietario.

### F. Validación con datos reales y publicación
**Alcance:** fusión, despliegue, CSV real, OAuth real, búsqueda real, tareas frente a vidIQ.
**Estado:** **En curso.** Fusión y despliegue hechos (f7fd3b5, 02333e9, 6f1ac32, bb41091 y 210be4e) y `production-update.spec.js` en verde en el dominio. El resto sigue bloqueado por el propietario.
**Criterios de aceptación:**
- `production-update.spec.js` en el dominio.
- Formato de Studio contrastado. Avance: la estructura es coherente con una muestra pública sin licencia (revisada en local) y con documentación de terceros. Hay comprobación cruzada de la exportación completa y un script local para el propietario. **Falta la exportación original.**
- Canal conectado.
- Tareas 1–8 de [COMPETITIVE.md](COMPETITIVE.md) registradas.

**Dependencias:**
- La tarea 5 de COMPETITIVE.md depende de la exportación real o del cliente OAuth.
- Vierordt depende de que su servidor admita el origen de la PWA o de un puente local (ver [AI_PROVIDERS.md](AI_PROVIDERS.md)).

## Versiones
| Versión | Estado | Alcance |
| --- | --- | --- |
| 0.2.0 Python | Retirada (2026-12-25) | Consulta de canales y videos con Data API v3 |
| 0.3.0 | Vista previa publicada (2026-12-03) | PWA, búsqueda pública, consentimiento |
| 0.4.0 | Publicada en `main` (bf25aa5, SW v6) | Estudio, RSS, respaldo, IA local experimental |
| 0.5.0 | Publicada en `main` (f7fd3b5, SW v15) | Siete motores, ontología, acciones, analista, once vistas |
| 0.6.0 | Publicada en `main` (f7fd3b5, SW v15); `production-update.spec.js` en verde en el dominio | Inteligencia geográfica: globo 3D, mapa 2D, centro de mando, ontología v2 con lugares e hipótesis |
| 0.6.1 | Publicada en `main` (02333e9, SW v16); `production-update.spec.js` en verde en el dominio | Corrección: la primera visita ya no recarga la página |
| 0.7.0 | Publicada en `main` (6f1ac32, PR #3, SW v17); `production-update.spec.js` en verde en el dominio | Recordar la clave (opcional); Descubrir: tarjetas con acciones, barra de investigación activa, procedencia plegada, móvil |
| 0.7.1 | **Publicada en `main` (bb41091, PR #4, SW v18)**; `production-update.spec.js` en verde en el dominio | Auditoría de accesibilidad de las 13 vistas; panel de acceso más ligero; importador de Studio: tipo de archivo, serie por contenido, exportación completa con comprobación cruzada y script local; estructura de títulos de las referencias |
| 0.8.0 | **Publicada en `main` (210be4e, PR #5, SW v19)**; `production-update.spec.js` y `production-rss.spec.js` en verde en el dominio | Ningún módulo escribe directamente: estudio, redacción, bitácora, canales de referencia, investigación, decisiones, laboratorio, analítica y restauración del respaldo pasan por acciones auditadas; borrados con confirmación; respaldo cifrado opcional |
| 1.0.0 | No declarar | Requiere la etapa F completa y la aprobación del propietario |

## Visión de la aplicación final: la Tierra como centro (decidida por el propietario, 2026-12-04)
La aplicación final debe verse y manejarse de forma parecida a Google Earth: **toda la app gira en torno a la Tierra**. El propietario selecciona una región del planeta y hace inteligencia sobre ella para decidir **cómo llegar a sus pantallas** (qué publicar, en qué idioma, con qué formato y frente a qué competencia).

**Condiciones:**
- **No se elimina ninguna funcionalidad ni interfaz existente.** Descubrir, Canales, Investigación, Crecimiento, Analítica, Laboratorio, Decisiones, Analista, Espacio de trabajo, el grafo y el centro de mando siguen existiendo. Se reorganizan como paneles y capas alrededor del globo, a los que se llega desde la región seleccionada, y siguen accesibles desde el menú.
- **Parecido, no copia.** Inspiración en la experiencia (globo a pantalla completa, búsqueda de lugares, capas, panel lateral contextual). No se usan la marca, los iconos, las imágenes ni los datos de Google Earth.
- **Mismas reglas de evidencia:**
  - cada dato de una región lleva fuente, fecha y certeza;
  - no se asignan ubicaciones sin evidencia, y un video sobre un lugar no se da por grabado allí;
  - no se inventan acontecimientos, ubicaciones de usuarios ni datos de audiencia;
  - la audiencia por país sólo aparece con un informe autorizado del canal propio.

**Qué inteligencia puede dar una región con las fuentes autorizadas:**
- **Qué se ve allí:** los videos más populares por país (`videos.list` con `chart=mostPopular` y `regionCode`) y las búsquedas filtradas por región e idioma (`regionCode`, `relevanceLanguage`).
- **Quién compite allí:** los canales de referencia que declaran ese país y sus señales (títulos, monetización).
- **Tu audiencia allí:** el informe de país de YouTube Analytics del canal propio, con comparación de periodos.
- **Lo que tú sabes de la región:** investigaciones, hipótesis, decisiones y proyectos asociados con su justificación.
- **Plan para llegar:** hipótesis, decisión y proyecto con tareas, que ya existen como acciones auditadas.

**Límites:**
- La unidad es el **país**, porque es lo que dan las APIs; el detalle por ciudades o subregiones exige datos con evidencia (ver tarea 6).
- Imágenes de satélite o relieve reales requieren un proveedor con licencia, ampliar la CSP y posiblemente coste: no se añaden sin autorización del propietario. Mientras tanto, el globo es vectorial y se sirve desde este mismo sitio (Natural Earth, dominio público).
- «Cómo llegar a sus pantallas» son recomendaciones con evidencia e incertidumbre, nunca predicciones de alcance.

**Tareas (en orden):**
13. ~~**Globo como pantalla principal**~~ **Hecho (0.9.0):** `/` abre el globo, primero en el menú; el lienzo ocupa casi toda la altura; las 13 vistas siguen y un ancla desconocida vuelve al globo.
14. ~~**Selección de región e informe de región**~~ **Hecho (0.9.0):** el panel del país tiene cinco secciones plegables (Tu audiencia allí, Qué se ve allí, Quién compite allí, Lo que sabes, Plan para llegar), con lo que ya mostraba repartido en ellas.
15. ~~**Qué se ve en la región**~~ **Hecho (0.9.0):** «Lo más popular en <país>» (`videos.list` con `chart=mostPopular`, 1 unidad): idiomas de audio declarados, cortos frente a largos y la lista con su cifra pública de vistas; en memoria. La búsqueda por región ya existía.
16. ~~**Capas del globo**~~ **Hecho (0.10.0):** «Colorear por»: relaciones, tu audiencia (porcentaje en el último informe de país; sin informe no colorea nada) u oportunidades (hipótesis abiertas que asociaste al país). La leyenda explica cada modo. Las capas de relaciones ya existían.
17. ~~**Del informe a la acción**~~ **Hecho (0.10.0):** «Usar lo observado en la región como fundamento» rellena la hipótesis sólo con datos observados (audiencia, lo más popular, canales que declaran el país, búsquedas por región), con fuente y fecha; desactivado si no hay ninguno. Hipótesis → decisión → proyecto ya existían en el panel.
18. ~~**Acabado visual**~~ **Hecho (0.10.0):** halo de atmósfera dibujado; «Noche y día (aproximado)» opcional, calculado con el punto subsolar (fórmulas simplificadas de NOAA) y la hora del dispositivo; transiciones de cámara existentes. Sin imágenes ni servicios externos. Pendiente si el propietario lo autoriza: relieve o satélite con proveedor con licencia.

## Siguientes tareas técnicas
1. ~~Migrar los módulos antiguos (estudio, notas, referencias) a la capa de acciones para que todo cambio quede auditado.~~ **Hecho (9b9fdf9, publicado en 0.8.0):** 12 acciones nuevas (ver [ACTIONS.md](ACTIONS.md)); borrados con confirmación; prueba que impide volver a escribir directamente desde esos módulos.
2. ~~Analizar la estructura de títulos de los canales de referencia (patrones, longitud y términos) con su método visible.~~ **Hecho (publicado en 0.7.1):** `title-structure.js`, en Canales y en el Laboratorio. Pendiente: probarlo con canales reales.
3. ~~Auditar accesibilidad y uso en móvil en cada vista.~~ **Hecho (4286aa9, publicado en 0.7.1):** `tests/helpers/a11y.js` y `a11y.spec.js`. Pendiente: probar con un lector de pantalla real.
4. Añadir reglas v2 al asesor cuando haya datos reales que permitan contrastar las reglas v1.
5. ~~Conectar el respaldo cifrado (prototipo Web Crypto) a la interfaz.~~ **Hecho (9956713, publicado en 0.8.0):** casilla al descargar, frase al restaurar; PBKDF2-HMAC-SHA256 con 600 000 iteraciones y AES-256-GCM. Ver [SECURITY.md](SECURITY.md#datos-locales-y-cifrado).
6. **Revisada (2026-12-04), sin cambios:** ninguna fuente que usa VideoScope da datos por región o ciudad (Analytics, país del canal y búsqueda por región son por país). Dibujar fronteras subnacionales sin datos sería decorativo. Se reabre cuando haya datos subnacionales. Si se hace, sólo con datos de dominio público autoalojados (Natural Earth) y código abierto, sin servicios de terceros en ejecución ni coste.
7. ~~Geografía: mostrar en el globo la audiencia por país sólo cuando exista un informe autorizado, con comparación de periodos válida.~~ **Hecho (0.8.3):** «Tu audiencia en este país» en el panel del globo y del mapa: visualizaciones del último informe de país, su porcentaje sobre las visualizaciones con país identificado y el cambio frente a un periodo anterior sólo si es del mismo canal, tiene los mismos días y no se solapa; si no, dice por qué. Sin informe no aparece nada. Pendiente: probarlo con un informe real.
8. ~~Acceso: acortar los textos de ayuda del panel «Acceso a YouTube» cuando la clave está recordada.~~ **Hecho (4286aa9).** Deben seguir visibles el campo bloqueado, la casilla marcada, «Clave guardada en este dispositivo», el aviso de riesgo y «Borrar clave», porque lo exigen los requisitos B y E de la directiva.
9. Importador de Studio: **estructura cerrada (0.12.0).** Contrastado con una exportación original del propietario (es, canal sin datos): Contenido y Ubicación geográfica se importan. Queda contrastar los **valores** (formato de los nombres de país, duraciones) cuando el canal tenga visualizaciones: repetir `scripts/check-studio-export.mjs`.
10. ~~Migrar a acciones lo que todavía escribe directamente: investigación, decisiones (salvo `decision.to-project`), laboratorio de contenido e importaciones de analítica.~~ **Hecho (c8d9566, 0ff1632, 3ce1270, 4023f06; publicado en 0.8.0):** 28 acciones nuevas; la caducidad de 30 días la ejecuta el actor `sistema`; una prueba revisa todos los módulos y falla si alguno distinto de `db.js` y `action-runner.js` escribe en IndexedDB. Ver [ACTIONS.md](ACTIONS.md#quién-escribe-directamente).
11. ~~Decisiones: «Registrar decisión» desde una investigación creaba la decisión ya `decidida` y sin razón.~~ **Hecho (aprobado por el propietario):** nace `propuesta` con «producir la propuesta» marcada; convertirla en proyecto exige escribir la razón y confirmarla. Las decisiones existentes no cambian.
12. ~~Señales de monetización en la ficha de un canal de referencia.~~ **Hecho (0.8.2):** en Canales, «Señales de monetización» (`monetization-signals.js`):
    - videos declarados como promoción pagada (`search.list` con `videoPaidProductPlacement=true`; 1 búsqueda por canal del cupo de búsquedas, opcional);
    - enlaces y menciones de las 50 descripciones más recientes, clasificados por reglas visibles (donaciones, afiliado, tienda, cursos, patrocinio mencionado, código de descuento), cada uno con el video del que sale;
    - una línea fija con lo que no se puede saber desde fuera.
    Sin puntuación ni estimación de ingresos; en memoria y sin guardar. No se lee la página del canal. Pendiente: probarlo con canales reales.

## Bloqueos externos conocidos
- **Cliente OAuth de Google Cloud:** ver [GOOGLE_CLOUD_SETUP.md](GOOGLE_CLOUD_SETUP.md). Para el uso público hace falta la verificación de Google.
- **Exportación real anonimizada de Studio:** necesaria para contrastar el formato.
- **Búsqueda real con la clave restringida del propietario:** no verificada. Incluye las señales geográficas de YouTube (país del canal, restricciones, resultados por región).
- **Vierordt:** su servidor rechaza con 403 el encabezado `Origin` de otro sitio.
- **Conexión de la PWA HTTPS a modelos locales:** depende de CORS y de los controles de red privada del navegador.
- **Feeds RSS:** dependen del CORS de cada origen.
- **Nivel avanzado de YouTube:** métricas derivadas e históricos siguen cerrados hasta la autorización y auditoría según [YOUTUBE_AUDIT.md](YOUTUBE_AUDIT.md).


**Decisión del propietario (2026-12-04):** nada que dependa de terceros. Sólo coste 0 o código abierto. Quedan descartadas las imágenes de satélite de proveedores. Relieve: **hecho (0.11.0)** con el ráster de dominio público de Natural Earth 1:50m alojado en el propio sitio, a petición del propietario.
