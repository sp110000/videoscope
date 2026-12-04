# Acciones de VideoScope

Las acciones son la única vía para que los módulos y el analista IA cambien objetos. Desde la 0.8.0 ningún módulo escribe directamente en IndexedDB: todo cambio se valida, se serializa y queda anotado. Código: [`docs/js/actions.js`](docs/js/actions.js) (núcleo puro, probado en Node) y [`docs/js/action-runner.js`](docs/js/action-runner.js) (enlace con IndexedDB y eventos).

## Contrato de una acción
- **Criterios de envío:** funciones que devuelven un mensaje de fallo o nada. `checkAction()` devuelve **todos** los fallos y no escribe nada.
- **Actor:** `usuario` o `asistente-ia`. El asistente sólo puede ejecutar con `approval = { by: 'usuario', at, proposalId }`. Sin ella, la acción se rechaza aunque los parámetros sean válidos.
  - Una acción puede restringir quién la ejecuta con `actors`. El actor `sistema` existe sólo para lo que una política hace por sí sola: la conservación de 30 días de los informes de la API (`analytics-import.expire`). Ninguna otra acción lo acepta, y esa no la puede ejecutar ni una persona ni la IA.
- **Acciones sensibles:** exigen `confirmed: true` (borrar, borrar un proyecto, restaurar un respaldo). En la interfaz, esa confirmación es la respuesta de la persona al diálogo del navegador (`confirmAndDelete()` en `action-runner.js`); si cancela, no se escribe nada.
- **Auditoría:** cada ejecución añade un `action-log` con acción, actor, aprobador, propuesta, resumen, objetivo y hora. Se conservan las 500 entradas más recientes para no superar el límite del respaldo.
- **Serialización:** la secuencia leer-validar-escribir se ejecuta dentro de `exclusive()`, de modo que dos ediciones rápidas nunca se sobrescriben. Las ediciones parciales (`editorial-item.update`) sólo llevan el campo cambiado y se aplican sobre el registro guardado, no sobre la copia de la pantalla.
- **Aviso a los módulos:** cada ejecución emite `videoscope:objects-changed` con `{ action, ids, types, origin }`.
  - `types` son los tipos de registro escritos o borrados. Los módulos con formularios (investigación, laboratorio, decisiones) sólo se redibujan si les concierne algún tipo (`concerns()`), para no borrar lo que la persona está escribiendo.
  - `origin` identifica al módulo que ejecutó la acción. Decisiones y laboratorio ignoran sus propios avisos y deciden ellos si redibujan: un campo que se guarda al salir de él no redibuja la tarjeta, para no perder lo que se escribe en el siguiente.
  - Cada módulo encadena sus redibujados (uno tras otro): dos redibujados simultáneos duplicaban el formulario de evidencia.
- **Límites:** los mismos que aplica el validador del respaldo (longitudes, tipos y estados de producción, URL HTTPS). Lo que escribe una acción siempre cabe en un respaldo restaurable; hay una prueba que lo comprueba.

## Catálogo
| Acción | Sensible | Escribe | Criterios principales |
| --- | --- | --- | --- |
| `channel-profile.save` | No | ChannelProfile | Nombre; etapa válida; ID `UC…` válido o vacío; cadencia 0–60; horas 0–100 |
| `growth-goal.save` | No | GrowthGoal | Enunciado; métrica medible conocida; meta > 0; fecha límite futura; perfil existente |
| `growth-goal.close` | No | GrowthGoal | Existe; estado de cierre válido |
| `recommendation.accept` | No | Recommendation + ActionTask | Clave y título; plazo de revisión 1–365 días |
| `recommendation.to-decision` | No | Recommendation + Decision (`propuesta`) | Clave y título |
| `recommendation.dismiss` | No | Recommendation (`descartada`, 30 días) | Clave |
| `decision.to-project` | No | ContentProject + 4 ActionTask + Decision | Decisión existente, confirmada y sin proyecto |
| `place.link` | No | Objeto con `places[]` | Objeto existente de tipo asociable (investigación, decisión, observación, hipótesis, proyecto); clave `geo:` válida; justificación de al menos 3 caracteres; sin duplicados; 30 lugares como máximo |
| `place.unlink` | No | Objeto con `places[]` | Objeto existente; lugar asociado |
| `hypothesis.create` | No | Hypothesis (`abierta`) | Hipótesis de al menos 10 caracteres; criterio de refutación; investigación existente si se indica; cada lugar con justificación |
| `hypothesis.to-decision` | No | Decision + Hypothesis (`en decisión`) | Hipótesis existente y sin decisión; pregunta; 2 opciones o más; la elegida debe ser una de ellas y llevar razón. Sin elección queda `propuesta`. La decisión hereda la investigación, los lugares (con la justificación «Heredado de la hipótesis») y un seguimiento con el criterio de refutación |
| `task.create` | No | ActionTask | Título; fecha AAAA-MM-DD |
| `observation.create` | No | Observation | Título y texto |
| `project.create` | No | ContentProject | Nombre |
| `project.delete` | **Sí** | Borra el proyecto; sus elementos quedan sin proyecto | Proyecto existente. No borra tareas, referencias, documentos ni fichas: sólo les quita el vínculo |
| `work-item.create` | No | ActionTask (idea, guion, tarea o publicación prevista) | Título y contenido; tipo y estado de producción conocidos; fecha AAAA-MM-DD o vacía; proyecto existente o ninguno |
| `library-source.create` | No | Referencia bibliográfica (`source`) | Título; URL vacía o HTTPS sin usuario ni contraseña; proyecto existente o ninguno |
| `document.store` | No | Documento local (`document`, con el archivo) | Nombre; archivo de 15 MB como máximo; proyecto existente o ninguno |
| `news-source.create` | No | Fuente de noticias (`source`, `subtype: news`) | Nombre; feed HTTPS sin usuario, contraseña, parámetros ni fragmento; que no esté ya en el directorio |
| `news-source.import` | No | Varias fuentes de noticias, **pausadas** | 1–500 fuentes con nombre y feed válido; omite las que ya están; falla si todas estaban |
| `news-source.set-active` | No | Fuente de noticias | Fuente existente; activa o pausada |
| `editorial-item.create` | No | Ficha editorial (referencia y campos propios; no copia el artículo) | Titular; enlace HTTPS; sin otra ficha para el mismo enlace |
| `editorial-item.update` | No | Ficha editorial | Ficha existente; al menos un cambio; lectura `read`/`unread`; selección booleana; notas ≤ 3000 caracteres; proyecto existente o ninguno |
| `reference-channel.save` | No | ReferenceChannel (sólo ID, grupo y notas propias) | ID `UC…` válido. Un registro por canal: si ya existe, se actualiza; grupo o nota vacíos conservan los guardados |
| `research.create` | No | Research (`abierta`) | Tema |
| `research.add` | No | Research | Investigación existente; IDs de video y canal válidos; términos no vacíos; algo nuevo que añadir; 200 términos, 500 ejemplos, 200 canales como máximo |
| `research.remove` | No | Research | Investigación existente; término, ejemplo, canal o evidencia que siga en ella |
| `research.annotate-example` | No | Research | Ejemplo presente; postura (a favor, en contra, contexto) o nota; al menos un cambio |
| `research.add-evidence` | No | Research | Texto; postura válida; 500 evidencias como máximo |
| `research.edit` | No | Research | Al menos un cambio entre oportunidad, propuesta, estado y objetivo; estado y formato conocidos; objetivo existente o ninguno |
| `decision.create` | No | Decision (`propuesta`) | Título |
| `decision.from-research` | No | Decision (`propuesta`, con «producir la propuesta» marcada) con la evidencia y los ejemplos de la investigación | Investigación existente con tema o título de propuesta. Para convertirla en proyecto hay que escribir la razón y confirmarla (`decision.confirm`) |
| `decision.edit` | No | Decision | Al menos un cambio; textos; la opción elegida debe ser una de las opciones; revisión AAAA-MM-DD o vacía |
| `decision.add-option` / `decision.remove-option` | No | Decision | Texto; 10 opciones como máximo / opción presente (si era la elegida, deja de estarlo) |
| `decision.add-follow-up` / `decision.set-follow-up` | No | Decision | Texto; 30 seguimientos como máximo / seguimiento presente; hecho o pendiente |
| `decision.confirm` | No | Decision (`decidida`) | Propuesta; con pregunta, 2 opciones o más, la elegida y la razón |
| `decision.publish` | No | Decision | ID de video de 11 caracteres |
| `decision.review` | No | Decision (`revisada`) | Veredicto: confirmada, refutada o no concluyente |
| `lab.create` | No | Ficha de publicación (`title-lab`) | Título, o decisión existente (la ficha hereda su título, su hipótesis como promesa y su investigación) |
| `lab.edit` | No | Ficha | Al menos un cambio entre promesa, término clave, cumplimiento de la promesa, guion (50 000 caracteres) y decisión; decisión existente o ninguna |
| `lab.add-variants` / `lab.choose-variant` | No | Ficha | Texto y origen (`propia`, `plantilla`, `ia`) de cada variante; 100 como máximo / variante presente |
| `lab.add-hypothesis` | No | Ficha | Texto; 100 como máximo |
| `lab.add-thumbnail` | No | Ficha | Imagen PNG o JPEG; 6 miniaturas como máximo. Es una comparación propia, no una prueba A/B de YouTube |
| `lab.annotate` / `lab.remove` | No | Ficha | Variante, hipótesis o miniatura presente; nota o resultado / qué quitar |
| `lab.set-check` | No | Ficha | Punto conocido de la lista previa a la publicación; hecho o pendiente |
| `analytics-import.save` | No | Informes de analítica (CSV de Studio o API) | 1–50 informes; mismas reglas que la restauración del respaldo (campos permitidos, formato, título); sin huellas repetidas. El registro sólo anota nombres y periodos, no las cifras |
| `analytics-import.remove-api` | No | — (borra los informes de la API) | Hay informes de la API. Se ejecuta al desconectar el canal: la política obliga a borrar los datos autorizados, así que no hay nada que confirmar. Los CSV de Studio se conservan |
| `analytics-import.expire` | No | — (borra los informes de la API caducados) | Sólo actor `sistema`; hay informes de más de 30 días. Se ejecuta al abrir la aplicación |
| `backup.restore` | **Sí** | Reemplaza **todos** los registros en una transacción | Lista ya validada por `backup.js`; 2000 registros como máximo. La entrada de auditoría se escribe después, así que el historial restaurado conserva la propia restauración |
| `object.delete` | **Sí** | — (borra) | Existe; no es un registro de auditoría |

## Lo que no existe a propósito
- No hay acciones que publiquen en YouTube, modifiquen un canal, envíen correos ni llamen a servicios externos.
- El analista IA no tiene ninguna herramienta de borrado.

## Quién escribe directamente
Nadie más que `action-runner.js`, que es quien aplica las acciones, y `db.js`, que es el almacén. Escriben mediante acciones Crecimiento, las recomendaciones, el globo y el mapa, el analista, el estudio, la redacción, la bitácora, los canales de referencia, la investigación, las decisiones, el laboratorio de contenido, las importaciones de analítica y la restauración del respaldo.

Una prueba (`tests/workspace-actions.test.js`) revisa todos los módulos de `docs/js/`, también los que se añadan, y falla si alguno distinto de esos dos usa `saveRecord`, `deleteRecord`, `deleteRecordsByType`, `replaceAllRecords` o IndexedDB.

Lo que no pasa por aquí porque no son objetos del espacio de trabajo: las preferencias del navegador en `localStorage` (clave de API recordada, tema, ID de cliente OAuth), la caché del service worker y los datos en memoria de la sesión (resultados de YouTube, observaciones de la API, títulos de referencia).
