# Ontología de VideoScope (v2)

Capa de objetos tipados sobre el almacenamiento local. Código: [`docs/js/ontology.js`](docs/js/ontology.js). Inspiración conceptual: tipos de objeto, propiedades, tipos de enlace y acciones como en una ontología operacional. Es una implementación propia y ligera, no una copia de ningún producto.

## Principios
- **IDs estables:** cada objeto local usa un UUID (`crypto.randomUUID()`) que no cambia. Los objetos externos de YouTube se referencian con claves estables `yt:video:<ID de 11 caracteres>` y `yt:channel:UC…`. Sus títulos y estadísticas **no** se guardan (política de 30 días de YouTube).
- **Lugares como claves externas:** un país se referencia con `geo:country:<ISO 3166-1 alfa-2>` y una unidad sin código ISO con `geo:area:<A3 de Natural Earth>`. Los lugares no se guardan como objetos: existen porque un objeto los cita en `places[]`. Cada entrada lleva relación `tema`, justificación obligatoria, fecha y autor. Las señales de YouTube y las menciones se calculan; no se guardan. Ver [GEO.md](GEO.md).
- **Procedencia explícita:** todo objeto declara una clase de procedencia. Las clases no son intercambiables y la interfaz siempre las muestra.
- **Enlaces derivados de propiedades:** los enlaces se calculan a partir de campos (`researchId`, `goalId`…). No hay dos fuentes de verdad. El campo `refs` es un índice derivado: se recalcula en cada guardado y nunca se exporta.
- **Validación:** los esquemas se validan al restaurar respaldos ([`backup.js`](docs/js/backup.js): lista de campos permitidos y validadores de forma por tipo) y al escribir mediante acciones ([ACTIONS.md](ACTIONS.md)).

## Clases de procedencia
| Clave | Significado |
| --- | --- |
| `official` | Dato oficial de YouTube consultado en vivo (no se persiste) |
| `authorized` | Dato autorizado por el propietario vía OAuth (YouTube Analytics API) |
| `imported` | Archivo del propietario (CSV de YouTube Studio) |
| `observation` | Observación propia del usuario |
| `calculation` | Cálculo propio con método visible |
| `estimate` | Estimación (reservado; hoy no se produce ninguna) |
| `hypothesis` | Hipótesis |
| `ai` | Sugerencia de IA |
| `verified` | Resultado comprobado (veredicto registrado de una decisión) |
| `plan` | Plan o decisión del usuario |

## Tipos de objeto
| Tipo | `type` almacenado | Procedencia | Enlaces salientes | Persistencia |
| --- | --- | --- | --- | --- |
| ChannelProfile | `channel-profile` | plan | describes → `yt:channel` | Local, indefinida |
| GrowthGoal | `growth-goal` | plan | for → ChannelProfile | Local |
| Research | `research` | observation | serves → GrowthGoal; examines → `yt:video`; considers → `yt:channel`; concerns → `geo:` | Sólo IDs de YouTube y notas propias |
| Recommendation | `recommendation` | calculation | for → GrowthGoal; becameDecision → Decision; createdTask → ActionTask; cites → objetos | Sólo las aceptadas, convertidas o descartadas; el resto se recalcula |
| Decision | `decision` | plan | basedOn → Research; serves → GrowthGoal; respondsTo → Recommendation; executedBy → ActionTask; executedIn → ContentProject; published → `yt:video`; cites → evidencias; tests → Hypothesis; concerns → `geo:` | Local |
| ContentPlan | `title-lab` | plan | prepares → Decision; basedOn → Research | Local; hasta 6 miniaturas propias |
| ContentProject | `project` | plan | concerns → `geo:` | Local |
| Hypothesis | `hypothesis` | hypothesis | basedOn → Research; becameDecision → Decision; concerns → `geo:` | Local; estados `abierta`, `en decisión`, `confirmada`, `refutada` |
| ActionTask | `work-item` | plan | partOf → ContentProject; from → Recommendation | Local |
| Observation | `editorial-note` | observation | about → Research; concerns → `geo:` | Local |
| ReferenceChannel | `reference-channel` | observation | tracks → `yt:channel` | Sólo ID y notas |
| AnalyticsReport | `analytics-import` | imported / authorized | covers → `yt:video` | CSV: hasta que el usuario lo borre. API: guardado opcional, 30 días máximo, borrado al desconectar |
| Source | `source` | observation | partOf → ContentProject | Local |
| ActionLog | `action-log` | plan | affected → objeto | Local; máximo 500 entradas |

Objetos de la directiva que se modelan dentro de otros: **Evidence** (`Research.evidence[]`), **Opportunity** (`Research.opportunity`), **hipótesis de experimento** (`Decision.hypothesis`, `ContentPlan.hypotheses[]`; la hipótesis editorial ya es un tipo propio, `Hypothesis`), **TitleVariant** y **Thumbnail** (`ContentPlan.variants[]`, `thumbnails[]`), **Script** (`ContentPlan.script`), **Outcome** (`Decision.outcome`), **Experiment** (decisión con resultado esperado y revisión), **Publication** (`Decision.publishedVideoId` y `publishedAt`), **Keyword** y **Topic** (`Research.terms[]`, `Research.title`), **Audience** y **Niche** (`ChannelProfile`). Pasarán a tipos propios cuando necesiten identidad y relaciones independientes.

## Grafo
`buildGraph(records)` construye en memoria los enlaces salientes y entrantes y `neighbourhood(id, profundidad)`. La vista «Grafo de inteligencia» lo usa para mostrar la cadena de un objeto a 3 saltos: por qué existe y qué produjo. Los lugares `geo:` aparecen como nodos con sus enlaces entrantes, y el globo, el mapa y el centro de mando usan el mismo grafo. En IndexedDB, `listByRef(destino)` resuelve búsquedas inversas con el índice `refs`.

## Versiones de la ontología
| Versión | Cambio |
| --- | --- |
| 1 | Tipos, enlaces, procedencia y grafo |
| 2 | Tipo `Hypothesis`; `places[]` en investigación, decisión, observación, proyecto e hipótesis; enlaces `concerns` (se refiere al lugar) y `tests` (pone a prueba); claves `geo:`. No requiere migración de IndexedDB: los registros anteriores no tienen lugares y el índice `refs` se recalcula en cada guardado |

## Migraciones de IndexedDB
| Versión | Cambio | Prueba |
| --- | --- | --- |
| 1 | Store `records` (keyPath `id`), índices `type` y `updatedAt` | — |
| 2 | Índice multiEntry `refs` y relleno de los registros existentes sin tocar `updatedAt` ni campos del usuario | `tests/browser/migration.spec.js` siembra una base v1 real y comprueba datos, versión e índice |

Reglas para futuras migraciones:
- Sólo aditivas.
- Ejecutadas dentro de `onupgradeneeded`.
- Con prueba que siembre la versión anterior.
- Una pestaña antigua abierta recibe `versionchange` y cierra su conexión para no bloquear la actualización.
