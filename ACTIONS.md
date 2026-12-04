# Acciones de VideoScope

Las acciones son la vía sancionada para que los módulos y el analista IA cambien objetos. Desde la 0.8.0 también escriben así el estudio, la redacción, la bitácora, los canales de referencia y la restauración del respaldo. Código: [`docs/js/actions.js`](docs/js/actions.js) (núcleo puro, probado en Node) y [`docs/js/action-runner.js`](docs/js/action-runner.js) (enlace con IndexedDB y eventos).

## Contrato de una acción
- **Criterios de envío:** funciones que devuelven un mensaje de fallo o nada. `checkAction()` devuelve **todos** los fallos y no escribe nada.
- **Actor:** `usuario` o `asistente-ia`. El asistente sólo puede ejecutar con `approval = { by: 'usuario', at, proposalId }`. Sin ella, la acción se rechaza aunque los parámetros sean válidos.
- **Acciones sensibles:** exigen `confirmed: true` (borrar, borrar un proyecto, restaurar un respaldo). En la interfaz, esa confirmación es la respuesta de la persona al diálogo del navegador (`confirmAndDelete()` en `action-runner.js`); si cancela, no se escribe nada.
- **Auditoría:** cada ejecución añade un `action-log` con acción, actor, aprobador, propuesta, resumen, objetivo y hora. Se conservan las 500 entradas más recientes para no superar el límite del respaldo.
- **Serialización:** la secuencia leer-validar-escribir se ejecuta dentro de `exclusive()`, de modo que dos ediciones rápidas nunca se sobrescriben. Las ediciones parciales (`editorial-item.update`) sólo llevan el campo cambiado y se aplican sobre el registro guardado, no sobre la copia de la pantalla.
- **Aviso a los módulos:** cada ejecución emite `videoscope:objects-changed` con `{ action, ids, types }`. `types` son los tipos de registro escritos o borrados. Los módulos con formularios (investigación, laboratorio, decisiones) sólo se redibujan si les concierne algún tipo (`concerns()`), para no borrar lo que la persona está escribiendo.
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
| `backup.restore` | **Sí** | Reemplaza **todos** los registros en una transacción | Lista ya validada por `backup.js`; 2000 registros como máximo. La entrada de auditoría se escribe después, así que el historial restaurado conserva la propia restauración |
| `object.delete` | **Sí** | — (borra) | Existe; no es un registro de auditoría |

## Lo que no existe a propósito
- No hay acciones que publiquen en YouTube, modifiquen un canal, envíen correos ni llamen a servicios externos.
- El analista IA no tiene ninguna herramienta de borrado.

## Quién escribe todavía directamente
Escriben mediante acciones: Crecimiento, recomendaciones, el globo y el mapa, el analista, el estudio, la redacción, la bitácora, los canales de referencia y la restauración del respaldo. Una prueba (`tests/workspace-actions.test.js`) falla si `workspace.js` o `references.js` vuelven a usar `saveRecord` o `deleteRecord`.

Todavía escriben directamente en IndexedDB, sin entrada de auditoría:
- la investigación (`research-ui.js`): crear, editar y borrar;
- las decisiones (`decisions.js`): crear, editar y borrar, salvo `decision.to-project`;
- el laboratorio de contenido (`title-lab.js`);
- las importaciones de analítica (`own-analytics.js`, `oauth-ui.js`), incluida la limpieza de informes caducados.

Migrarlos es la tarea 10 del roadmap.
