// Every change goes through the action layer; this module only reads directly.
import { listRecords } from './db.js';
import { ACTORS } from './actions.js';
import { perform } from './action-runner.js';
import { expiredApiRecords, fetchOwnReports, loadGis, SCOPES, validClientId } from './youtube-analytics.js';
import { clearAudience, observeAudience } from './geo-observations.js';
import { setApiDatasets, renderImports } from './own-analytics.js';
import { fingerprint } from './analytics.js';

const $ = id => document.getElementById(id);
const CLIENT_KEY = 'videoscope.oauthClientId';
let session = null; // { token, expiresAt, scope }
let current = [];
let initialized = false;

const status = (m, err = false) => { $('yta-status').textContent = m; $('yta-status').classList.toggle('error', err); };

function render() {
  const connected = Boolean(session && session.expiresAt > Date.now());
  $('yta-connect').hidden = connected;
  $('yta-disconnect').hidden = !connected;
  $('yta-fetch').disabled = !connected;
  $('yta-save').hidden = !current.length;
  $('yta-state').textContent = connected ? `Conectado · el permiso caduca ${new Date(session.expiresAt).toLocaleTimeString('es-CO')}` : 'No conectado';
}

/** 30-day retention of API reports. It runs on its own when the app opens, so the log names the system as the actor. */
async function purgeExpired() {
  if (!expiredApiRecords(await listRecords('analytics-import')).length) return 0;
  const { removed } = await perform('analytics-import.expire', {}, { actor: ACTORS.system });
  return removed.length;
}

async function connect() {
  const clientId = $('yta-client').value.trim();
  if (!validClientId(clientId)) return status('Introduce un ID de cliente OAuth válido (termina en .apps.googleusercontent.com). Ver la guía de configuración.', true);
  if (!$('consent').checked) return status('Acepta la política de privacidad y los términos en «Acceso a YouTube».', true);
  try { localStorage.setItem(CLIENT_KEY, clientId); } catch { /* optional */ }
  status('Abriendo la autorización de Google…');
  try {
    const oauth2 = await loadGis();
    const client = oauth2.initTokenClient({
      client_id: clientId, scope: SCOPES.join(' '),
      callback: response => {
        if (response.error) return status(`Google no concedió el acceso: ${response.error}.`, true);
        if (!oauth2.hasGrantedAllScopes(response, ...SCOPES)) return status('Faltan permisos: concede la lectura de YouTube Analytics y de YouTube para continuar.', true);
        session = { token: response.access_token, expiresAt: Date.now() + Number(response.expires_in || 3600) * 1000 };
        status('Canal autorizado. Elige un periodo y consulta los informes.');
        render();
      },
      error_callback: error => status(error?.type === 'popup_closed' ? 'Se cerró la ventana de Google sin autorizar.' : 'No se pudo abrir la ventana de Google (¿bloqueador de ventanas emergentes?).', true)
    });
    client.requestAccessToken({ prompt: 'consent' });
  } catch (error) { status(error.message, true); }
}

async function disconnect() {
  const token = session?.token;
  session = null; current = [];
  clearAudience();
  // Policy: revoke programmatically and delete authorized data. Saved API reports are deleted at once.
  const saved = (await listRecords('analytics-import')).filter(r => r.source === 'youtube-analytics-api');
  if (saved.length) await perform('analytics-import.remove-api', {});
  await setApiDatasets([]);
  if (token) {
    try { (await loadGis()).revoke(token, () => {}); } catch { /* token expires anyway */ }
  }
  status(`Desconectado. Permiso revocado y ${saved.length} informe(s) de la API eliminados de este dispositivo.`);
  render();
}

async function fetchReports() {
  if (!session || session.expiresAt <= Date.now()) { session = null; render(); return status('La autorización caducó. Vuelve a conectar.', true); }
  const startDate = $('yta-start').value, endDate = $('yta-end').value;
  status('Consultando YouTube Analytics…');
  try {
    const fetched = await fetchOwnReports({ token: session.token, startDate, endDate });
    const geoProblem = fetched.find(d => d.unavailable)?.unavailable;
    current = fetched.filter(d => !d.unavailable);
    await setApiDatasets(current);
    observeAudience(current);
    const empty = current.every(d => !(d.days.length || d.videos.length || (d.countries || []).length));
    status(`${empty ? 'Consulta correcta: el canal no tiene actividad registrada en ese periodo (informe vacío, no cero inventado). YouTube omite los días más recientes.' : 'Informes recibidos. Se muestran en memoria; guárdalos si quieres conservarlos (se borran a los 30 días).'}${geoProblem ? ` El informe de audiencia por país no está disponible: ${geoProblem}` : ''}`);
  } catch (error) {
    if (error.category === 'auth') session = null;
    status(error.message, true);
  }
  render();
}

async function saveCurrent() {
  const records = [];
  for (const d of current) {
    const fp = await fingerprint(JSON.stringify({ c: d.channelLabel, s: d.periodStart, e: d.periodEnd, t: d.reportType, a: d.importedAt }));
    records.push({ ...d, type: 'analytics-import', fileName: 'youtube-analytics-api', fingerprint: fp, createdAt: d.importedAt });
  }
  await perform('analytics-import.save', { records });
  current = [];
  await setApiDatasets([]);
  observeAudience([]);
  status('Informes guardados en este dispositivo. Se eliminarán automáticamente a los 30 días o al desconectar.');
  render();
}

export async function initOAuth() {
  if (!$('yta-connect') || initialized) return;
  initialized = true;
  try { if (!$('yta-client').value) $('yta-client').value = localStorage.getItem(CLIENT_KEY) || ''; } catch { /* ignore */ }
  const today = new Date(); const past = new Date(today.getTime() - 28 * 86400000);
  $('yta-end').value = today.toISOString().slice(0, 10); $('yta-start').value = past.toISOString().slice(0, 10);
  $('yta-connect').addEventListener('click', connect);
  $('yta-disconnect').addEventListener('click', () => disconnect().catch(e => status(e.message, true)));
  $('yta-fetch').addEventListener('click', () => fetchReports());
  $('yta-save').addEventListener('click', () => saveCurrent().catch(e => status(e.message, true)));
  const purged = await purgeExpired();
  if (purged) { status(`${purged} informe(s) de la API con más de 30 días se eliminaron.`); await renderImports(); }
  render();
}
