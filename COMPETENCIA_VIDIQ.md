# VideoScope frente a vidIQ (05/12/2026)

Fuentes: repositorio oficial `vid-io/vidiq-mcp` (README, leído el 05/12/2026) y reseñas de terceros de 2026, que no coinciden en precios ni en límites. No se ha probado vidIQ con una cuenta. Esto no prueba que VideoScope sea mejor: ver «Cómo demostrarlo».

## Qué es vidIQ
- Servicio en la nube de pago (Free, Boost y Max; Max cuesta unos 49 $/mes). La IA se consume con créditos.
- Usa su propia base de datos: no hace falta clave de Google.
- El código del producto es cerrado. En GitHub sólo publica `vid-io/vidiq-mcp`, que contiene los metadatos de conexión y los flujos de trabajo de su servidor MCP alojado en `mcp.vidiq.com`, no el motor.
- Herramientas MCP:
  - ideas y tendencias: outliers, vídeos en tendencia y vídeos similares;
  - investigación de palabras clave (volumen y competencia estimados);
  - competidores, canales similares y análisis de comentarios;
  - estadísticas, transcripción y «ver» un vídeo;
  - analítica del canal y retención;
  - puntuación de títulos y generación de miniaturas;
  - editar vídeos propios;
  - publicar y programar en YouTube, Instagram, TikTok, X, Facebook y Bluesky;
  - respuestas a comentarios, capítulos, estimación de ingresos y outliers de Instagram y TikTok.

## Comparación

| Área | vidIQ | VideoScope hoy |
|---|---|---|
| Coste | Freemium con créditos | 0 €, código abierto, sin servidor |
| Privacidad | Datos en su nube | Todo local (IndexedDB) y respaldo cifrado |
| Volumen de búsquedas y «puntuación SEO» | Sí, estimados con su metodología | No: no se inventan métricas |
| Outliers (vídeo frente a la mediana de su canal) | Sí | Parcial: comparación con la mediana en Descubrir |
| Tendencias | Su base de datos | «Lo más popular» oficial por país (API) |
| Competidores | Búsqueda y similares | Canales de referencia, títulos, señales de monetización |
| Comentarios y transcripciones | Sí | No |
| Analítica propia | Conexión a la cuenta | OAuth de solo lectura y CSV de Studio con comprobación |
| Títulos | Puntuación de IA | Estructura frente a las referencias, sin puntuación |
| Miniaturas | Generación con IA | Comparación local, sin una A/B real |
| Proceso editorial | Coach de IA | Hipótesis, decisión, proyecto, revisión y plan de 3 vídeos con auditoría |
| Geografía | No destacada | Globo 3D y mapa con la evidencia por país |
| Publicar o editar en YouTube | Sí | No (decisión de seguridad) |
| Multiplataforma (Shorts, TikTok, Instagram) | Sí | No |

## Dónde VideoScope ya se diferencia
1. **Honestidad verificable:** cada dato muestra su procedencia. No hay cifras estimadas presentadas como si fueran reales.
2. **Coste cero y privacidad.**
3. **Método de decisión:** el producto se ocupa de lo que el creador decide y de comprobar si funcionó, no sólo de qué palabra clave usar.
4. **Evidencia geográfica.**

## Huecos que se pueden cubrir sin coste ni terceros

**Estado:** los cinco están implementados en la versión 0.17.0 (05/12/2026) y se han probado con datos sintéticos; aún no se han validado con datos reales.
1. **Outliers propios:** por cada canal de referencia, vídeos que superan N veces la mediana de su canal, con el método visible. Usa la API, que ya se usa.
2. **Preguntas de la audiencia en comentarios:** `commentThreads.list` (1 unidad) y un análisis local de preguntas y temas, sin guardar los comentarios.
3. **Demanda observable sin volumen inventado** (sin el autocompletado de YouTube, que no forma parte de la API oficial): cuántos resultados recientes hay y la mediana de visitas de los 25 primeros, presentados como observación y no como «volumen».
4. **Capítulos y descripción** a partir de tu guion (local, IA opcional en localhost).
5. **Ritmo de vistas** de los vídeos guardados: instantáneas manuales de la API comparadas en el tiempo. Sin vigilancia en segundo plano.

## Cómo demostrarlo
Para afirmar que VideoScope es «mejor» que vidIQ hace falta una prueba con criterios fijados de antemano: las mismas 10 tareas de un creador (encontrar ideas, validar un tema, preparar un título y revisar resultados), cronometradas, comprobando la exactitud de cada dato contra YouTube. Mientras no exista esa prueba, no se debe decir.
