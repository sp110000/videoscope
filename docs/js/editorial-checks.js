// Editorial criteria for titles and thumbnails. They explain issues; they never predict performance.

const CLICKBAIT = ['no creerás', 'impactante', 'increíble', 'nadie te dice', 'te sorprenderá', 'lo que pasó después', 'shocking', "you won't believe"];

export function titleChecks(title, { keyTerm = '', promiseConfirmed = null } = {}) {
  const t = String(title || '').trim();
  const checks = [];
  const add = (criterion, status, explanation) => checks.push({ criterion, status, explanation });
  if (!t) return [{ criterion: 'Título', status: 'revisar', explanation: 'Escribe un título.' }];
  add('Longitud', t.length > 100 ? 'revisar' : t.length > 60 ? 'info' : 'ok',
    t.length > 100 ? `${t.length} caracteres: YouTube admite como máximo 100.` : t.length > 60 ? `${t.length} caracteres: en pantallas pequeñas puede mostrarse cortado; comprueba que lo esencial va al principio.` : `${t.length} caracteres.`);
  if (keyTerm.trim()) {
    const pos = t.toLocaleLowerCase('es').indexOf(keyTerm.trim().toLocaleLowerCase('es'));
    add('Término principal', pos === -1 ? 'revisar' : pos <= 40 ? 'ok' : 'info',
      pos === -1 ? `No contiene «${keyTerm.trim()}».` : pos <= 40 ? 'El término principal aparece al principio.' : 'El término aparece tarde; podría quedar fuera si el título se corta.');
  }
  const letters = t.replace(/[^\p{L}]/gu, '');
  const upper = letters.replace(/[^\p{Lu}]/gu, '').length;
  if (letters.length >= 10 && upper / letters.length > 0.6) add('Mayúsculas', 'revisar', 'Más del 60 % en mayúsculas: dificulta la lectura.');
  if (/[!?¡¿]{3,}/.test(t)) add('Puntuación', 'revisar', 'Signos repetidos: suele leerse como exageración.');
  const bait = CLICKBAIT.filter(w => t.toLocaleLowerCase('es').includes(w));
  if (bait.length) add('Promesa', 'revisar', `Expresiones de alto riesgo de decepción: ${bait.join(', ')}. Asegúrate de que el video lo cumple.`);
  if (promiseConfirmed === false) add('Cumplimiento', 'revisar', 'Indicaste que el video no cumple por completo lo que promete el título.');
  else if (promiseConfirmed === true) add('Cumplimiento', 'ok', 'Confirmaste que el video cumple lo que promete el título.');
  else add('Cumplimiento', 'info', 'Confirma si el video cumple la promesa del título (criterio editorial manual).');
  return checks;
}

/** WCAG relative luminance and contrast ratio of two sRGB colors [r,g,b] 0-255. */
export function luminance([r, g, b]) {
  const c = [r, g, b].map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrastRatio(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const PREVIEW_SIZES = [{ name: 'Grande', width: 1280 / 4, height: 720 / 4 }, { name: 'Lista lateral', width: 168, height: 94 }];

/** Legibility of thumbnail text: rendered height at the smallest preview and contrast against the background under it. */
export function thumbnailChecks({ text = '', fontSize = 96, textColor = '#ffffff', background = [0, 0, 0], canvasHeight = 720 }) {
  const checks = [];
  if (!text.trim()) return [{ criterion: 'Texto', status: 'info', explanation: 'Sin texto superpuesto: la imagen debe comunicar sola.' }];
  const words = text.trim().split(/\s+/).length;
  checks.push({ criterion: 'Cantidad de texto', status: words > 5 ? 'revisar' : 'ok', explanation: `${words} palabras${words > 5 ? ': a tamaño pequeño suele ser ilegible; reduce el mensaje.' : '.'}` });
  const small = Math.min(...PREVIEW_SIZES.map(p => p.height));
  const px = fontSize * small / canvasHeight;
  checks.push({ criterion: 'Tamaño en miniatura pequeña', status: px < 9 ? 'revisar' : 'ok', explanation: `≈${px.toFixed(1)} px de alto a ${small} px de miniatura${px < 9 ? ': probablemente ilegible.' : '.'}` });
  const rgb = hexToRgb(textColor);
  if (rgb) {
    const ratio = contrastRatio(rgb, background);
    checks.push({ criterion: 'Contraste', status: ratio < 3 ? 'revisar' : 'ok', explanation: `Relación ${ratio.toFixed(1)}:1 con el fondo medio bajo el texto (referencia WCAG para texto grande: 3:1).` });
  }
  return checks;
}

const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const QUESTION_START = /^(qué|que|cómo|como|por qué|cuándo|cuando|quién|quien|dónde|donde|cuál|cual)(?=\s)/i;

/**
 * Rule-based title templates from the user's own research (no AI, no prediction).
 * Each output is a draft the user must review; origin "plantilla".
 */
export function titleTemplates({ keyTerm = '', promise = '', proposalTitle = '', terms = [], existing = [] } = {}) {
  const k = keyTerm.trim(), p = promise.trim().replace(/[.。]+$/, ''), t = proposalTitle.trim();
  const out = [];
  if (t) out.push(t);
  if (k && p) out.push(`${cap(k)}: ${p.charAt(0).toLowerCase()}${p.slice(1)}`);
  if (p && QUESTION_START.test(p) && !p.endsWith('?')) out.push(`¿${cap(p)}?`);
  if (k) out.push(`${cap(k)}, explicado paso a paso`);
  const term = terms.map(x => String(x?.text ?? x).trim()).find(x => x && k && !x.toLowerCase().includes(k.toLowerCase()));
  if (k && term) out.push(`${cap(k)} y ${term}`);
  const seen = new Set(existing.map(e => e.toLowerCase()));
  return out.filter(x => x.length >= 8 && x.length <= 100).filter(x => { const key = x.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, 5);
}
