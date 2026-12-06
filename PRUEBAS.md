# Guía de prueba manual de VideoScope y su ontología

Recorrido de punta a punta en https://videoscope.historiasclinicas.net. Cada paso crea un objeto de la ontología ([ONTOLOGY.md](ONTOLOGY.md)) que el siguiente usa. Al final, el grafo permite comprobar que todo quedó enlazado.

Las pruebas automáticas (`npm run test:web` y Playwright) usan datos sintéticos. Esta guía es para probar con datos reales.

## Antes de empezar
- Comprueba que el pie de página indica la versión actual. Si es anterior, recarga.
- Haz un respaldo antes de empezar (paso 17) para no mezclar las pruebas con tus datos.
- Marca con «[PRUEBA]» todo lo que crees, para borrarlo después.

## A. Acceso y datos
1. **Clave de YouTube**
   - Pulsa «YouTube: sin clave», pega tu clave de YouTube Data API v3 y acepta el consentimiento. ✅ El botón cambia de estado.
   - Prueba «Recordar la clave en este dispositivo»: recarga y comprueba que sigue. Después prueba «Olvidar».
   - Guardarla en el navegador no la cifra de forma segura.
2. **Descubrir**
   - Haz una búsqueda.
   - ✅ Salen publicaciones y canales, cada dato con su procedencia.
   - Prueba investigar, comparar y guardar desde una tarjeta.
3. **Canales de referencia**
   - Añade 2 o 3 canales. ✅ Se guardan sólo su ID y tus notas.
   - ✅ Aparecen la estructura de títulos, los videos que destacan, las preguntas de la audiencia y las señales de monetización.

## B. De la investigación a la decisión
4. **Crecimiento:** crea tu perfil de canal y un objetivo. Crea: ChannelProfile → GrowthGoal.
5. **Investigación**
   - Créala ligada al objetivo.
   - Añade videos examinados, evidencias (a favor o en contra) y una oportunidad.
   - Escribe una nota en la bitácora.
   - Crea: Research → sirve a → GrowthGoal. La nota es una Observation.
6. **Recomendaciones:** acepta, descarta o convierte una en «Centro de mando» o «Crecimiento». ✅ Sólo se guardan las que tocaste.
7. **Laboratorio**
   - Prepara un plan de contenido: títulos, hasta 6 miniaturas propias, hipótesis y capítulos y descripción desde el guion.
   - La «Prueba de título en YouTube Studio» es una guía: la prueba A/B real se hace en Studio.
8. **Decisiones**
   - Registra una decisión basada en la investigación. ✅ Confirmarla exige el marco completo.
   - Más adelante registra el veredicto: queda con procedencia «verificado».
9. **Espacio de trabajo:** crea el proyecto, sus tareas y sus fuentes. Opcional: el plan de lanzamiento de los primeros 3 videos.

## C. Analítica propia
10. **Analítica**
    - Importa los CSV de YouTube Studio: exportación completa, serie diaria y «Ubicación geográfica».
    - ✅ Aparecen gráficos, el periodo detectado y la comprobación cruzada.
    - Si configuraste Google Cloud ([GOOGLE_CLOUD_SETUP.md](GOOGLE_CLOUD_SETUP.md)), conecta el canal por OAuth. Esos datos se guardan 30 días como máximo y se borran al desconectar.

## D. Globo, mapa y noticias
11. **Globo 3D o Mapa 2D:** busca un país. ✅ El panel abre con las secciones cerradas. Ábrelas:
    - «Tu audiencia allí»: viene del CSV de ubicación.
    - «Qué se ve allí».
    - «Qué se cuenta allí»:
      - GDELT en sus dos opciones. Si falla, aparece el botón de los archivos de 15 minutos.
      - Archivos de 15 minutos, Bluesky, Mastodon y Wikipedia (últimos 7 días).
      - Pulsa «Usar como evidencia» y comprueba que la noticia aparece en tu investigación.
    - «Quién compite allí».
    - «Lo que sabes».
    - «Plan para llegar»: hipótesis con su criterio de refutación → decisión → proyecto. Crea: Hypothesis y Decision → se refiere a → `geo:country:XX`.
    - En «☰ Capas, vista y lugares» ✅ las señales del país aparecen como capas.
12. **Calles**
    - Pulsa «Calles». ✅ Aparece un aviso y no se descarga nada hasta pulsar «Cargar mapa de calles».
    - Carga el mapa con un país elegido. ✅ El mapa lo encuadra; con + y − llegas a las calles; abajo están los créditos y «Reportar un error del mapa».
    - Elige otro país en la búsqueda. ✅ El mapa se mueve a ese país.
    - En «☰ Capas, vista y lugares» cambia a VersaTiles y al estilo oscuro. ✅ Conserva la zona que mirabas.
    - Vuelve a «Mapa 2D». ✅ Reaparece el mapa propio de Natural Earth.
    - **Capa de calles en el globo (motor MapLibre):** vuelve al «Globo 3D» y, en «☰ Capas, vista y lugares» › Capas, marca «Calles de OpenStreetMap». ✅ Las calles aparecen sobre el globo, debajo de tus burbujas y conexiones. Abajo, los créditos de OpenStreetMap.
    - Con un país elegido (Colombia), acércate con + hasta ver calles. ✅ Las fronteras de los países se desvanecen; el país elegido sigue marcado.
    - Pulsa «Calles». ✅ Es el Mapa 2D con la misma capa, sin volver a preguntar ni cambiar de mapa.
    - Desmarca la capa. ✅ Vuelve el globo de siempre con los créditos de Natural Earth. Recarga. ✅ La capa vuelve a estar apagada.
13. **Motor del globo: Automático (MapLibre) y Clásico**
    - En «☰ Capas, vista y lugares» › Vista, mira «Motor del Globo y del Mapa 2D». ✅ Pone «Automático (recomendado)» y la nota acaba en «Ahora: MapLibre.». Si tu navegador no dibuja WebGL con aceleración, la nota dice que se usa el clásico y por qué.
    - Mira el globo con los lugares de los pasos anteriores. ✅ Hay burbujas en los países con relaciones: verde azulado si están en el expediente, violeta si sólo hay señales. Hay conexiones entre los lugares que comparten un objeto.
    - Pulsa + una vez. ✅ Aparece el número de relaciones junto a cada burbuja. El país elegido muestra «nombre · número».
    - En «☰ Capas», desmarca «Conexiones entre lugares». ✅ Las conexiones desaparecen; al marcarla, vuelven.
    - Haz clic en un país. ✅ Se selecciona, se centra y se abre su panel. Un clic fuera del globo quita la selección.
    - Activa «Relieve» y «Noche y día». ✅ El relieve encaja con las fronteras (los Andes en Colombia).
    - Con el teclado, llega al globo con Tab y usa las flechas, + y −, Intro y Escape. ✅ Funcionan como en el clásico.
    - Pasa a «Mapa 2D». ✅ Mismo motor, en proyección de Mercator, con el país elegido.
    - En «☰ Capas, vista y lugares» › Vista, marca «Relieve detallado al acercar (Mapterhorn)». ✅ Se marca también «Relieve»; el terreno se colorea por altura y las montañas se sombrean. Acércate a los Andes con + (hasta el zoom 12). ✅ El sombreado sigue nítido y abajo aparece «Relieve detallado: Mapterhorn». Con «Calles de OpenStreetMap» marcada. ✅ Las laderas se sombrean bajo las carreteras. Desmarca «Relieve». ✅ Se apagan los dos.
    - Marca «Terreno en 3D: inclinar y girar (Mapterhorn)». ✅ Se marcan también los dos relieves, la vista se inclina y aparece el botón «3D» bajo + − ⟲. Elige Colombia y acércate a los Andes. ✅ Las montañas se levantan, con los departamentos y los nombres encima. Arrastra con el botón derecho (o Ctrl y arrastrar), o con el mapa enfocado pulsa Mayúsculas y las flechas. ✅ La vista se inclina y gira; muy inclinada y de cerca se ve el horizonte con el cielo. Pulsa «3D» (o ⟲). ✅ Vuelve a mirar desde arriba con el norte arriba. Con «Calles de OpenStreetMap» y Bogotá. ✅ Calles y edificios sobre los cerros. Desmarca «Relieve detallado». ✅ El terreno se apaga, la vista vuelve a plana y el botón «3D» desaparece.
    - Elige Colombia. ✅ Aparecen sus departamentos con línea discontinua y sus nombres donde caben. Al pasar el ratón por el centro del país, la etiqueta dice «división: Meta». En «☰ Capas», desmarca «Departamentos, estados y provincias del país elegido». ✅ Desaparecen.
    - Cambia a «Clásico». ✅ Ves lo mismo en el mismo sitio (también los departamentos); el centro del globo se ve algo más pequeño. En «☰ Capas», «Calles de OpenStreetMap» aparece desactivada y explica que con el clásico se usa la vista «Calles»; «Relieve detallado» y «Terreno en 3D» también aparecen desactivados, y no hay botón «3D». Con «Relieve» y acercándote, el terreno se ve suave, sin bloques. Recarga. ✅ Sigue el clásico. Vuelve a «Automático».
14. **Botones de la barra:** con el globo abierto, cada botón abre su panel a la izquierda. ✅ «Ver en el grafo» abre el grafo sin salir del globo.

## E. Comprobar la ontología
15. **Grafo**
    - Elige la decisión del paso 8.
    - ✅ Se ve la cadena a 3 saltos: basada en → Investigación, sirve a → Objetivo, ejecutada en → Proyecto, cita → evidencias, se refiere a → país.
    - ✅ Cada nodo muestra su procedencia.
16. **Analista IA:** hazle una pregunta. ✅ Lo que sugiere aparece como «IA», separado de los datos.
17. **Respaldo**
    - Exporta un respaldo cifrado con una frase.
    - Restáuralo. ✅ Con una frase incorrecta no cambia nada; con la correcta vuelve todo.
    - ✅ La restauración queda anotada.
18. **Borrado y registro:** borra algo marcado «[PRUEBA]». ✅ Pide confirmación (cancelable), lo desvincula de lo que lo citaba y lo anota en el registro de acciones.
19. **App instalada:** instálala y ábrela sin conexión. ✅ La interfaz carga. Las consultas a YouTube y a las noticias necesitan conexión.

## Si algo falla
Anota:
- el paso;
- el país o el dato que usaste;
- el mensaje exacto que aparece.
