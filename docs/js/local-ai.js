const PROVIDERS = {
  ollama: { label: 'Ollama', defaultUrl: 'http://localhost:11434/api/generate' },
  lmstudio: { label: 'LM Studio', defaultUrl: 'http://localhost:1234/v1/chat/completions' }
};

export function localAiProvider(name) {
  if (!PROVIDERS[name]) throw new Error('Selecciona un proveedor local compatible.');
  return { ...PROVIDERS[name] };
}

export async function generateLocalText({ provider, endpoint, model, prompt, signal }) {
  const config = localAiProvider(provider);
  let url;
  try { url = new URL(endpoint || config.defaultUrl); } catch { throw new Error('La dirección del modelo local no es válida.'); }
  const expected = provider === 'ollama'
    ? { port: '11434', path: '/api/generate' }
    : { port: '1234', path: '/v1/chat/completions' };
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.port !== expected.port || url.pathname !== expected.path || url.username || url.password || url.search || url.hash) {
    throw new Error('Por privacidad, esta conexión directa solo permite un modelo en este dispositivo.');
  }
  if (!model?.trim() || !prompt?.trim()) throw new Error('Indica el modelo local y una instrucción propia.');
  const body = provider === 'ollama'
    ? { model: model.trim(), prompt: prompt.trim(), stream: false }
    : { model: model.trim(), messages: [{ role: 'user', content: prompt.trim() }], stream: false };
  let response;
  try {
    response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors' });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('No se pudo conectar. El navegador puede bloquear la red local o el modelo puede requerir CORS; consulta la guía antes de habilitar permisos.');
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`El modelo local respondió HTTP ${response.status}.`);
  const output = provider === 'ollama' ? payload.response : payload.choices?.[0]?.message?.content;
  if (typeof output !== 'string' || !output.trim()) throw new Error('El proveedor no devolvió texto. Comprueba el nombre del modelo.');
  return output.trim();
}

export const localAiProviders = Object.keys(PROVIDERS);
