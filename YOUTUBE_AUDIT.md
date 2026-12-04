# Preparación de VideoScope para auditoría de YouTube

Estado: **no solicitado / no autorizado**. El nivel avanzado permanece apagado en código.

## Dos niveles de producto

### Nivel estándar

Usa YouTube Data API v3 según los permisos ordinarios. Presenta cada dato publicado por separado y con su procedencia. No calcula puntuaciones, sentimiento, relaciones, promedios, históricos o proyecciones a partir de API Data. Los resultados API no se guardan en IndexedDB ni se incluyen en prompts IA.

### Nivel avanzado (gate cerrado)

La arquitectura reserva una capacidad desactivada para métricas derivadas e históricos. La activación requiere que el titular de VideoScope acepte la enmienda oficial para analytics/reporting y obtenga las autorizaciones/auditoría que correspondan al caso de uso. El consentimiento del usuario de VideoScope por sí solo no activa permiso de YouTube. El gate `ADVANCED_YOUTUBE_ANALYTICS_ENABLED` permanece `false` hasta revisar evidencia de aprobación, condiciones, plazo y cuenta/proyecto aplicables.

YouTube publica como ejemplos de métricas aceptables scores/ratios personalizados, categorización aditiva, sentimiento agregado, rankings y curvas históricas, bajo sus políticas adicionales. La política prohíbe presentar un dato derivado como si fuera una cifra oficial. No permite perfilar personas con atributos sensibles. Si el caso es aceptado para almacenamiento ampliado, ciertos datos estadísticos y métricas derivadas pueden conservarse hasta 36 meses; títulos, nombres de creadores, descripciones y texto de comentarios siguen sujetos al régimen general de refresco/eliminación de 30 días. Implementar caducidad únicamente después de aprobación y de definir el tipo exacto de dato permitido.

## Ruta recomendada de solicitud

1. **Definir el API Client.** Mantener un único Google API Project para este cliente, con identidad, dominio, propietario, soporte y descripción exacta de VideoScope. No incluir una clave del propietario en el código distribuido.
2. **Completar la funcionalidad estándar.** Publicar privacidad y términos completos, pantalla accesible, consentimiento previo, borrado, medidas de seguridad, y demo de la aplicación. Mantener el nivel avanzado cerrado mientras se solicita.
3. **Especificar casos de uso.** Describir cada función avanzada por separado: score/ratio de canal, categorización propia, sentimiento agregado, comparaciones/históricos. Indicar entradas API, fórmulas propuestas, usuario beneficiario, interfaz, atribución, riesgos, mitigación contra hostigamiento, datos conservados, plazos y borrado. No inferir atributos sensibles.
4. **Aceptar la enmienda aplicable.** En el proceso de aceptación de Developer Policies, elegir `Section 5: Use Cases, API Integration, and Feature Implementation` y `Analytics & Reporting`, según indique la política publicada. Guardar evidencia, texto aceptado, fecha y cuenta/proyecto.
5. **Solicitar auditoría de cumplimiento y cuota.** Completar el formulario oficial de YouTube API Services Audit and Quota Extension para el proyecto; explicar el caso real, cuota esperada por endpoint, protección de cuota, pruebas, datos y experiencia. La guía oficial indica que la solicitud de cuota adicional requiere auditoría. Responder preguntas del equipo y no asumir aprobación por haber presentado el formulario.
6. **Esperar decisión escrita y acotar la implementación.** Registrar exactamente qué funciones, datos, períodos y proyectos fueron autorizados. Si se rechaza o se condiciona, mantener bloqueadas las funciones afectadas y presentar apelación/revisión según las instrucciones oficiales.
7. **Implementar solo el alcance aprobado.** Añadir almacenamiento versionado con expiración, refresco y borrado; disclosure visible para métricas derivadas; atribución; pruebas; audit trail administrativo sin API Data innecesarios; y gate de activación ligado al estado aprobado.
8. **Revisión antes de activar.** Revalidar políticas vigentes, privacidad, términos, retención y acceso. Obtener aprobación del propietario del producto. La llave/credencial no debe indicar por sí sola que la aplicación aprobó auditoría.

## Cuota y auditoría

La guía oficial consultada indica una asignación predeterminada de 100 llamadas `search.list` por día, y 10.000 unidades diarias combinadas para otros endpoints Data API; las cuotas se consultan en Google Cloud Console. Los valores pueden cambiar. Solicitar extensión mediante auditoría cuando el uso real lo justifique; el cliente no debe simular saldo ni sortear límites.

## YouTube Analytics API para canales propios

Es una integración aparte: requerirá OAuth, scopes mínimos, consentimiento contextual, verificación de identidad/propiedad y pantalla de desconexión/revocación. Los informes de Analytics solo se muestran al usuario autorizado correspondiente. No se mezclarán con datos públicos de canales ajenos. El módulo permanece futuro y no implementado hasta contar con un OAuth client configurado, revisión de verificación pertinente y pruebas con autorización del propietario.

## Fuentes oficiales

- [Políticas adicionales de métricas derivadas y almacenamiento](https://developers.google.com/youtube/terms/derived-metrics-policy)
- [Cuotas y auditorías de cumplimiento](https://developers.google.com/youtube/data/guides/quota_and_compliance_audits)
- [Políticas para desarrolladores](https://developers.google.com/youtube/terms/developer-policies)
- [Términos de YouTube API Services](https://developers.google.com/youtube/terms/api-services-terms-of-service)

Revisión de fuentes: 2026-12-03. La política puede cambiar; verificar antes de una solicitud y antes de activar cada función.
