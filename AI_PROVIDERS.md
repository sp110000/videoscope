# Analista IA y proveedores

Código: [`docs/js/analyst.js`](docs/js/analyst.js) (núcleo, probado con un proveedor simulado), [`docs/js/ai-providers.js`](docs/js/ai-providers.js) (proveedores) y [`docs/js/analyst-ui.js`](docs/js/analyst-ui.js).

## Proveedores
| Proveedor | Estado | Destino | Notas |
| --- | --- | --- | --- |
| Sin IA | Disponible | — | Planificador por reglas visibles. Responde con los resultados de las herramientas y sus citas. |
| Ollama | Disponible (depende del navegador) | `http://localhost:11434/api/chat` | El navegador puede bloquearlo por CORS o por la protección de red privada. |
| LM Studio | Disponible (depende del navegador) | `http://localhost:1234/v1/chat/completions` | Servidor compatible con OpenAI. |
| Vierordt | **No disponible desde el navegador** | `127.0.0.1:8765` (sólo escritorio) | Ver abajo. |

La CSP `connect-src` sólo admite esos puertos locales. No hay proveedores en la nube: añadir uno exigiría autorización del propietario, gestión de claves fuera del frontend y una revisión de privacidad.

### Vierordt: interfaz real inspeccionada
Inspección de sólo lectura de `sp110000/vierordt`, archivo `lib/services/server/local_api_server_io.dart`:
- Servidor local compatible con OpenAI, desactivado por defecto y sólo en escritorio:
  - `GET /v1/models`
  - `POST /v1/chat/completions`, con y sin streaming
  - modelo `vierordt`
- Exige `Authorization: Bearer vierordt-…`. El token se muestra en los ajustes de Vierordt.
- Comprueba que `Host` sea local.
- **Rechaza con 403 cualquier petición que incluya la cabecera `Origin`** («Peticiones desde páginas web no permitidas.»). Todo `fetch` de un navegador envía `Origin`, así que una PWA no puede usarlo, y VideoScope no intenta eludirlo.

Para habilitarlo hace falta una de estas dos opciones:
1. Que Vierordt admita una lista de orígenes autorizados (p. ej. `https://videoscope.historiasclinicas.net`) y responda a CORS.
2. Un puente local instalado y controlado por el usuario.

En ambos casos el adaptador necesitaría además:
- añadir `http://127.0.0.1:8765` a la CSP;
- pedir el token al usuario y guardarlo sólo en memoria.

VideoScope sigue desacoplado: el adaptador es una entrada más en `PROVIDERS`.

## Garantías del analista (aplicadas por el código, no por el prompt)
1. **Herramientas autorizadas:**
   - Sólo se ejecutan las registradas en `TOOLS`, con argumentos validados (claves permitidas, tipos y longitudes).
   - Una herramienta desconocida se rechaza y se informa en el plan.
2. **Sin efectos peligrosos:**
   - Ninguna herramienta borra, publica ni contacta servicios externos.
   - Las herramientas de escritura (`propose_task`, `propose_observation`) sólo crean **propuestas** pendientes.
   - Una persona las aprueba y entonces se ejecuta la acción validada con `actor = asistente-ia` y la aprobación registrada.
   - Máximo 3 propuestas por pregunta.
3. **Sin resultados inventados:**
   - Sólo el runtime produce resultados de herramientas.
   - Si el modelo escribe un supuesto `RESULTADO_HERRAMIENTA`, se ignora y se avisa.
4. **Citas verificadas:**
   - Cada cita debe ser el ID de una llamada ejecutada (`t1`, `t2`…) o de un objeto devuelto por ella.
   - Las demás se eliminan con aviso.
   - Una respuesta sin citas válidas se marca «sin fuentes verificables».
5. **Inyección de instrucciones:**
   - Los resultados de herramientas se envían delimitados como «datos no confiables».
   - Un texto con forma de instrucción dentro de los datos se señala.
   - Las propuestas posteriores a ese aviso se marcan para revisión.
   - La respuesta se muestra como texto, nunca como HTML.
6. **Límites:** 6 pasos, 3 propuestas, resultados truncados a 6000 caracteres, tiempo máximo de 120 s y botón de cancelar.
7. **Privacidad:**
   - El envío a un modelo requiere consentimiento explícito.
   - Los informes obtenidos con la API de YouTube Analytics **no se envían nunca** a un modelo de IA. En modo sin IA sí se consultan, porque todo es local.
   - Los CSV de Studio son archivos del propietario y se envían sólo con su consentimiento.
8. **Funciona sin IA:** el modo «Sin IA» planifica con palabras clave y responde con los resultados de las herramientas y sus citas.

## Herramientas
**Lectura:**
- `channel_overview`
- `list_recommendations`
- `list_research`
- `list_decisions`
- `analytics_summary`
- `get_object(id)`
- `object_links(id)`
- `script_review(labId)`

**Propuesta:**
- `propose_task(title, dueDate?, body?)`
- `propose_observation(title, body)`

## Pruebas
- `tests/analyst.test.js` cubre con un proveedor simulado:
  - modo sin IA;
  - llamadas a herramientas y citas verificadas;
  - inyección en los datos;
  - herramienta no autorizada;
  - resultados fabricados;
  - límites de pasos y propuestas;
  - cancelación;
  - formato inesperado;
  - exclusión de datos de la API;
  - proveedores y Vierordt.
- `tests/browser/acceptance.spec.js` ejecuta el analista contra Ollama simulado con `page.route`: consentimiento, plan, cita eliminada y aprobación humana de una propuesta, que queda en el registro de acciones.
