// AI providers, decoupled behind one interface: chat({ model, messages, signal }) → string.
// Only on-device endpoints are reachable (CSP connect-src lists exactly these ports).
// The analyst works without any provider ("none"): it then answers only with tool results.

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

async function postJson(url, body, signal) {
  let response;
  try {
    response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors' });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('No se pudo conectar con el modelo local (servidor apagado, CORS o bloqueo de red privada del navegador).');
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`El modelo local respondió HTTP ${response.status}.`);
  return payload;
}

function localUrl(host, port, path) {
  if (!LOCAL_HOSTS.includes(host)) throw new Error('Por privacidad, el analista sólo se conecta a modelos en este dispositivo.');
  return `http://${host}:${port}${path}`;
}

export const PROVIDERS = {
  none: { label: 'Sin IA (sólo herramientas)', available: true, needsModel: false,
    note: 'Responde con los resultados de las herramientas y sus fuentes, sin redactar con un modelo.' },
  ollama: { label: 'Ollama (local)', available: true, needsModel: true, note: 'Servidor local en el puerto 11434 (API /api/chat).',
    async chat({ model, messages, signal, host = 'localhost' }) {
      const payload = await postJson(localUrl(host, 11434, '/api/chat'), { model, messages, stream: false, options: { temperature: 0.2 } }, signal);
      return payload?.message?.content;
    } },
  lmstudio: { label: 'LM Studio (local)', available: true, needsModel: true, note: 'Servidor local compatible con OpenAI en el puerto 1234.',
    async chat({ model, messages, signal, host = 'localhost' }) {
      const payload = await postJson(localUrl(host, 1234, '/v1/chat/completions'), { model, messages, stream: false, temperature: 0.2 }, signal);
      return payload?.choices?.[0]?.message?.content;
    } },
  vierordt: { label: 'Vierordt (no disponible desde el navegador)', available: false, needsModel: false,
    note: 'El servidor local de Vierordt (127.0.0.1:8765, compatible con OpenAI, desactivado por defecto) rechaza cualquier petición con cabecera Origin, y todo navegador la envía. Una PWA no puede usarlo sin que Vierordt admita orígenes autorizados o sin un puente local instalado por el usuario. VideoScope no lo elude.' }
};

export async function chatWith(providerId, { model, messages, signal, host }) {
  const provider = PROVIDERS[providerId];
  if (!provider) throw new Error('Proveedor de IA desconocido.');
  if (!provider.available || !provider.chat) throw new Error(provider.note);
  if (provider.needsModel && !String(model || '').trim()) throw new Error('Indica el nombre del modelo instalado.');
  const text = await provider.chat({ model: String(model).trim(), messages, signal, host });
  if (typeof text !== 'string' || !text.trim()) throw new Error('El proveedor no devolvió texto.');
  return text.slice(0, 20000);
}
