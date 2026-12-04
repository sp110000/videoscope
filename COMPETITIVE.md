# VideoScope frente a vidIQ: capacidades y tareas comparables

Fuentes: páginas oficiales de vidIQ consultadas el 2026-12-04.
- [Pricing](https://vidiq.com/pricing/)
- [Features & credits by plan](https://support.vidiq.com/en/articles/13928456-features-credits-by-plan)
- [Keyword tools](https://vidiq.com/features/keyword-tools/)
- [Daily Ideas](https://vidiq.com/features/daily-ideas/)
- [Outliers](https://vidiq.com/features/outliers/)
- [Competitors](https://vidiq.com/features/competitors/)
- [Trend Alerts](https://vidiq.com/features/trend-alerts/)
- [AI Title Generator](https://vidiq.com/ai-title-generator/)
- [Thumbnail maker](https://vidiq.com/youtube-thumbnail-maker/)
- [Optimize](https://vidiq.com/features/optimize/)
- [Scorecard](https://vidiq.com/features/scorecard/)
- [Script Writer](https://vidiq.com/features/script-writer/)
- [Channel Audit](https://vidiq.com/features/channel-audit/)
- [AI Coach](https://vidiq.com/features/ai-youtube-coach/)
- [MCP](https://vidiq.com/mcp/)
- [VPH](https://support.vidiq.com/en/articles/108672-what-is-vph-views-per-hour)

Las páginas cambian y algunas se contradicen: según la tabla de soporte, Outliers muestra 8 resultados en el plan gratuito; según su FAQ, 6. No se infiere nada que no esté publicado.

## Capacidades según vidIQ
| Área | vidIQ (lo que publica) | Límites por plan (soporte) | Método publicado | VideoScope hoy |
| --- | --- | --- | --- | --- |
| Palabras clave | Volumen, competencia, tendencia, keyword score, rising keywords, seguimiento de ranking | Free 3 resultados/búsqueda; pagos ilimitado | Volumen «estimado»; score «señal direccional»; sin fórmula | Términos frecuentes en títulos de una muestra (n/N), sin volumen. No hay fuente oficial de volumen de búsqueda |
| Ideas diarias | Ideas IA personalizadas con «View Prediction» | Free 3/día; pagos 50/día | «Estima», «no garantías» | Asesor por reglas con evidencia, incertidumbre y métrica; sin predicción de vistas |
| Outliers | Videos muy por encima de su canal; Outlier Score | Free 6–8 resultados; pagos ilimitado | «vs. la base habitual del canal»; sin fórmula | Comparación dentro del canal: mediana del mismo formato, ≥14 días, n≥8, método visible |
| Competidores | Seguimiento, crecimiento 7/14/28 días, top videos por VPH | Free 3; Boost 20; Max 50 | VPH sin fórmula | Referencias con notas; estadísticas consultadas bajo demanda (sin histórico: política de 30 días) |
| Alertas de tendencia | Correos por umbral de VPH | No publicado | VPH | No: una PWA cerrada no vigila YouTube |
| Títulos | 15+15 generados, puntuación 0–100 | Créditos | «Hook, especificidad, keyword, longitud»; sin fórmula | Variantes propias, plantillas por reglas, IA local opcional; criterios explicados sin puntuación. Cada variante se sitúa frente a la estructura de los títulos de las referencias (longitud, patrones y términos con método visible), sin puntuación ni predicción |
| Miniaturas | Generación IA 1280×720 | 22 créditos por generación | «Patrones de top performers» | Compositor local con imágenes propias, legibilidad a 168 px y contraste WCAG; sin generación IA |
| Guion | Script Writer IA | 1 crédito/min | «Entrenado con millones de horas» | Revisión editorial: apertura, estructura, redundancia, afirmaciones sin fuente, coherencia; sin generación |
| Optimización previa | Puntuación SEO 0–100, etiquetas, descripción; aprobación antes de publicar | Free 1 video | «Factores probados»; sin fórmula | Lista previa a la publicación (automática y manual); sin escritura en YouTube |
| Auditoría de canal | 30/60/90 días: VPH, retención, tráfico, checklist | Free 3 secciones | Umbrales como reglas | CSV de Studio u OAuth (sólo lectura), totales con método, comparación de periodos válida |
| Coach IA | Chat con datos del canal; requiere ≥2 videos en 60 días | 10–50 créditos/mensaje | — | Analista con herramientas y citas verificadas; funciona sin IA y con 0 videos |
| MCP / agentes | Servidor MCP con más de 50 herramientas; escrituras aprobadas a YouTube y redes | 5 créditos/llamada | — | Analista local; propuestas con aprobación; sin escrituras externas |
| Seguimiento de resultados | Historial del Scorecard, ranking | Boost+ | — | Decisión → resultado esperado → revisión con datos propios → recomendación siguiente |
| Precio | Free; Boost 199 $/año; Max 468 $/año; Coaching y Enterprise | — | — | Gratis; sin cuenta ni servidor |

## Diferencias que no son de calidad del producto
- **Acceso a datos:** vidIQ publica volumen de búsqueda estimado, VPH histórico y datos agregados de muchos canales. VideoScope sólo usa fuentes oficiales con la clave del usuario y no guarda estadísticas de terceros más de lo permitido. Es una diferencia de **cobertura**, no de calidad.
- **Generación con IA:** vidIQ genera títulos, miniaturas y guiones. VideoScope sólo usa IA local opcional y criterios explicados.

## Tareas comparables y protocolo de medición
No se declara «mejor que vidIQ» hasta ejecutar estas tareas con el mismo canal y tema, y registrar resultados verificables.

| # | Tarea | Qué se mide | Estado en VideoScope |
| --- | --- | --- | --- |
| 1 | Investigar un tema concreto | Pasos y tiempo; trazabilidad de cada afirmación; evidencia en contra registrada | Recorrido automatizado (`acceptance.spec.js`). Sin medición frente a vidIQ |
| 2 | Encontrar canales comparables | Cobertura (n canales relevantes), corrección de datos, coste | Implementado. Sin medición |
| 3 | Identificar oportunidades justificadas | % de oportunidades con evidencia a favor y en contra y fuente | Implementado. Sin medición |
| 4 | Preparar varias alternativas de título | Nº de alternativas, coherencia con el guion, comprensibilidad del criterio | Implementado. Sin medición |
| 5 | Analizar una publicación con datos reales | Corrección de totales frente a Studio y métodos visibles | **Bloqueado:** falta exportación real y cliente OAuth |
| 6 | Detectar un problema de crecimiento | ¿El problema y la causa se sostienen con datos? | Reglas v1 de proceso y resultado. Sin medición |
| 7 | Elaborar un plan editorial con evidencias | Decisiones con pregunta, opciones, razón y revisión | Implementado. Sin medición |
| 8 | Revisar el resultado de una decisión | Veredicto con datos propios frente a lo esperado | Implementado. Sin medición con datos reales |

**Criterios por tarea:**
- capacidad de completarla;
- corrección de los datos;
- trazabilidad;
- cobertura;
- tiempo y pasos;
- comprensibilidad;
- calidad de la decisión (revisada a posteriori);
- coste;
- privacidad;
- portabilidad.

**Ejecución propuesta:** el propietario realiza las tareas 1–8 con un canal real en ambas herramientas y registra los resultados en una investigación de VideoScope. Las tareas 5 y 8 necesitan datos reales del canal.
