# Configurar Google Cloud para «Conectar mi canal»

VideoScope no tiene backend. La conexión usa el **modelo de token de Google Identity Services** en el navegador: no hay secreto de cliente ni redirecciones al servidor. El token vive sólo en la memoria de la pestaña.

Lo que el propietario debe hacer con **su** cuenta de Google (no puede hacerse desde el repositorio):

1. **Proyecto:** en https://console.cloud.google.com crea (o reutiliza) un proyecto, p. ej. «VideoScope».
2. **APIs:** en «APIs y servicios → Biblioteca» habilita **YouTube Analytics API** y **YouTube Data API v3**.
3. **Google Auth Platform → Branding (pantalla de consentimiento):**
   - Nombre: VideoScope · correo de asistencia: el tuyo.
   - Página principal: `https://videoscope.historiasclinicas.net/`
   - Política de privacidad: `https://videoscope.historiasclinicas.net/privacy.html`
   - Términos: `https://videoscope.historiasclinicas.net/terms.html`
   - Dominio autorizado: `historiasclinicas.net`
4. **Audience:** tipo **Externo**, estado **Testing**. Añade como *test users* las cuentas de Google que gestionan los canales (p. ej. la de TeleTreinta). En Testing pueden conectarse hasta 100 usuarios de prueba sin verificación.
5. **Data access:** añade los scopes
   - `https://www.googleapis.com/auth/yt-analytics.readonly`
   - `https://www.googleapis.com/auth/youtube.readonly`
6. **Clients → Crear cliente → Aplicación web:**
   - Orígenes autorizados de JavaScript: `https://videoscope.historiasclinicas.net`
   - (Opcional, sólo desarrollo) `http://localhost:4173`
   - URIs de redirección: ninguno (el modelo de token no los usa).
7. Copia el **ID de cliente** (`…apps.googleusercontent.com`) y pégalo en VideoScope → Canal propio → «ID de cliente OAuth». No es un secreto; se guarda en `localStorage` de ese navegador.
8. **Clave de API (explorador):** en «Credenciales», restringe la clave a «Sitios web» `https://videoscope.historiasclinicas.net/*` y a la API YouTube Data API v3.

## Para abrirlo a cualquier usuario (lanzamiento público)
Los scopes `youtube.readonly` y `yt-analytics.readonly` son **sensibles**: pasar de Testing a Production requiere la **verificación de la app por Google** (dominio verificado en Search Console, política de privacidad pública coherente, vídeo de demostración del uso de los scopes). Además, los YouTube API Services pueden requerir una auditoría de cumplimiento para cuotas ampliadas. Mientras tanto la función funciona para los usuarios de prueba.

## Coste
Ninguno: las APIs de YouTube no se facturan; se limitan por cuota (Data API 10.000 unidades/día y cupo propio de `search.list`; Analytics API con su propio límite).

## Comprobación
Con el ID pegado: «Conectar con Google» → aceptar → «Consultar informes». Un canal sin publicaciones devuelve informes vacíos (se indica como tal, no como ceros).
