# Acciones de VideoScope

Las acciones son la vía sancionada para que los módulos nuevos y el analista IA cambien objetos. Código: [`docs/js/actions.js`](docs/js/actions.js) (núcleo puro, probado en Node) y [`docs/js/action-runner.js`](docs/js/action-runner.js) (enlace con IndexedDB y eventos).

## Contrato de una acción
- **Criterios de envío:** funciones que devuelven un mensaje de fallo o nada. `checkAction()` devuelve **todos** los fallos y no escribe nada.
- **Actor:** `usuario` o `asistente-ia`. El asistente sólo puede ejecutar con `approval = { by: 'usuario', at, proposalId }`. Sin ella, la acción se rechaza aunque los parámetros sean válidos.
- **Acciones sensibles:** exigen `confirmed: true` (p. ej. borrar).
- **Auditoría:** cada ejecución añade un `action-log` con acción, actor, aprobador, propuesta, resumen, objetivo y hora. Se conservan las 500 entradas más recientes para no superar el límite del respaldo.
- **Serialización:** la secuencia leer-validar-escribir se ejecuta dentro de `exclusive()`, de modo que dos ediciones rápidas nunca se sobrescriben.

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
| `object.delete` | **Sí** | — (borra) | Existe; no es un registro de auditoría |

## Lo que no existe a propósito
- No hay acciones que publiquen en YouTube, modifiquen un canal, envíen correos ni llamen a servicios externos.
- El analista IA no tiene ninguna herramienta de borrado.

El globo y el mapa sólo escriben mediante estas acciones. Los módulos anteriores (investigación, estudio, analítica) todavía escriben directamente en IndexedDB. Migrarlos a acciones está en el roadmap.
