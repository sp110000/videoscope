// Script review: editorial checks with visible criteria. They describe the text; they do not predict retention.
export const WORDS_PER_MINUTE = 150; // assumption for spoken Spanish; the user's real pace may differ
const OPENING_WORDS = Math.round(WORDS_PER_MINUTE / 4); // ≈ first 15 seconds
const STOP = new Set('a al algo como con de del el ella ellos en entre era es esa ese eso esta este esto fue ha han hay la las le les lo los más me mi muy no nos o para pero por que qué se sí sin sobre su sus te tu un una uno unos unas y ya yo the of and to in'.split(' '));
const FILLER = /^(hola|buen(os|as)|bienvenid|qué tal|que tal|antes de empezar|antes de comenzar|no olvides|suscr[ií]bete|dale (a )?like|en el video de hoy|en este video)/i;
const CLAIM = /(\d|\b(el|la|los|las) (más|mayor(es)?|menor(es)?|mejor(es)?|peor(es)?|primer[oa]?s?|únic[oa]s?)\b|\bsiempre\b|\bnunca\b|\bjamás\b|\bnadie\b|\bdemostrad[oa]\b|\bprobad[oa]\b|\bestudios?\b|\bcient[ií]fic|\bexpertos\b|\bes un hecho\b)/i;
const SOURCED = /(https?:\/\/|\[fuente|\(fuente|\b[Ss]eg[uú]n ([Ee]l |[Ll]a |[Ll]os |[Ll]as )?[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+)/;

export const words = text => (String(text || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
const contentWords = text => [...new Set(words(text).filter(w => w.length >= 4 && !STOP.has(w)))];
export function sentences(text) {
  return String(text || '').replace(/\r/g, '').split(/(?<=[.!?…])\s+|\n+/).map(s => s.trim()).filter(s => words(s).length > 0);
}
const norm = s => words(s).join(' ');

function coverage(source, target) {
  const want = contentWords(source);
  if (!want.length) return null;
  const have = new Set(words(target));
  const missing = want.filter(w => !have.has(w));
  return { total: want.length, missing };
}

export function reviewScript(script, { title = '', promise = '', keyTerm = '', thumbnailText = '' } = {}) {
  const text = String(script || '');
  const all = words(text);
  const sents = sentences(text);
  const paragraphs = text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  const stats = { words: all.length, sentences: sents.length, paragraphs: paragraphs.length, minutes: all.length / WORDS_PER_MINUTE };
  const checks = [];
  const add = (group, criterion, status, explanation, items = []) => checks.push({ group, criterion, status, explanation, items });
  if (!all.length) {
    add('Guion', 'Texto', 'info', 'Pega o escribe el guion para revisarlo. Se guarda sólo en este dispositivo.');
    return { stats, checks, claims: [] };
  }
  add('Guion', 'Duración estimada', 'info', `${all.length} palabras ≈ ${stats.minutes.toFixed(1)} min a ${WORDS_PER_MINUTE} palabras/min (supuesto; tu ritmo real puede variar).`);

  // Opening
  const opening = all.slice(0, OPENING_WORDS).join(' ');
  if (FILLER.test(text.trim())) add('Apertura', 'Inicio', 'revisar', 'Empieza con saludo, petición de suscripción o anuncio del video; la promesa tarda en llegar.');
  else add('Apertura', 'Inicio', 'ok', 'No empieza con fórmulas de relleno.');
  const promiseCov = coverage(`${promise} ${keyTerm}`, opening);
  if (promiseCov) {
    const found = promiseCov.total - promiseCov.missing.length;
    add('Apertura', 'Promesa en los primeros ~15 s', found ? 'ok' : 'revisar', found ? `Aparecen ${found} de ${promiseCov.total} palabras clave de la promesa o el término principal en las primeras ${OPENING_WORDS} palabras.` : `Ninguna palabra clave de la promesa aparece en las primeras ${OPENING_WORDS} palabras.`);
  } else add('Apertura', 'Promesa en los primeros ~15 s', 'info', 'Escribe la promesa y el término principal de la ficha para comprobarlo.');

  // Structure
  if (all.length > 300 && paragraphs.length < 3) add('Estructura', 'Bloques', 'revisar', `${all.length} palabras en ${paragraphs.length} bloque(s). Separa partes (contexto, desarrollo, cierre) con líneas en blanco.`);
  else add('Estructura', 'Bloques', 'ok', `${paragraphs.length} bloque(s).`);
  const long = sents.filter(s => words(s).length > 35);
  add('Estructura', 'Frases largas', long.length ? 'revisar' : 'ok', long.length ? `${long.length} frase(s) de más de 35 palabras; difíciles de decir y de seguir.` : 'Ninguna frase supera 35 palabras.', long.slice(0, 5));
  const last = sents.slice(-3).join(' ');
  const closeCov = coverage(`${promise} ${keyTerm}`, last);
  if (closeCov) add('Estructura', 'Cierre', closeCov.missing.length < closeCov.total ? 'ok' : 'info', closeCov.missing.length < closeCov.total ? 'El cierre vuelve sobre la promesa.' : 'El cierre no menciona la promesa; comprueba que la respuesta prometida se entrega antes del final.');

  // Redundancy
  const seen = new Map();
  for (const s of sents) { const k = norm(s); if (words(s).length >= 4) seen.set(k, (seen.get(k) || 0) + 1); }
  const repeated = [...seen.entries()].filter(([, n]) => n > 1).map(([k, n]) => `«${k}» (${n} veces)`);
  const grams = new Map();
  for (let i = 0; i + 5 <= all.length; i += 1) {
    const g = all.slice(i, i + 5);
    if (g.filter(w => !STOP.has(w)).length < 3) continue;
    const k = g.join(' '); grams.set(k, (grams.get(k) || 0) + 1);
  }
  const repeatedGrams = [...grams.entries()].filter(([, n]) => n >= 3).map(([k, n]) => `«${k}» (${n} veces)`);
  const redundancy = [...repeated, ...repeatedGrams];
  add('Redundancia', 'Repeticiones', redundancy.length ? 'revisar' : 'ok', redundancy.length ? `${redundancy.length} repetición(es) literal(es). Algunas pueden ser intencionadas (estribillo, resumen).` : 'Sin frases repetidas ni secuencias de 5 palabras repetidas 3 veces.', redundancy.slice(0, 8));

  // Claims needing support
  const claims = sents.filter(s => CLAIM.test(s)).map(s => ({ text: s.slice(0, 300), sourced: SOURCED.test(s) }));
  const unsourced = claims.filter(c => !c.sourced);
  add('Afirmaciones', 'Datos y afirmaciones absolutas', unsourced.length ? 'revisar' : 'ok', unsourced.length
    ? `${unsourced.length} frase(s) con cifras, fechas, superlativos o absolutos sin fuente marcada. Añade «[fuente: …]», una URL o «según <fuente>», o matiza la afirmación.`
    : claims.length ? `${claims.length} afirmación(es) con fuente marcada.` : 'No se detectaron cifras ni afirmaciones absolutas.', unsourced.slice(0, 12).map(c => c.text));

  // Coherence title – thumbnail – script
  if (keyTerm) {
    const has = words(text).join(' ').includes(words(keyTerm).join(' '));
    add('Coherencia', 'Término principal en el guion', has ? 'ok' : 'revisar', has ? `El guion menciona «${keyTerm}».` : `El guion no menciona «${keyTerm}».`);
  }
  const titleCov = coverage(title, text);
  if (titleCov) add('Coherencia', 'Título ↔ guion', titleCov.missing.length <= titleCov.total / 2 ? 'ok' : 'revisar', titleCov.missing.length ? `Palabras del título que no aparecen en el guion: ${titleCov.missing.join(', ')}.` : 'Todas las palabras del título aparecen en el guion.');
  const thumbCov = coverage(thumbnailText, `${title} ${text}`);
  if (thumbCov) add('Coherencia', 'Miniatura ↔ título y guion', thumbCov.missing.length ? 'revisar' : 'ok', thumbCov.missing.length ? `El texto de la miniatura incluye palabras que no están en el título ni en el guion: ${thumbCov.missing.join(', ')}. Comprueba que el video las cumple.` : 'El texto de la miniatura se apoya en el título o el guion.');
  return { stats, checks, claims };
}

export const MANUAL_CHECKS = {
  rights: 'Tengo derechos o licencia de imágenes, música y fragmentos usados',
  disclosure: 'Declararé contenido alterado o sintético realista si corresponde',
  sources: 'La descripción incluye las fuentes citadas',
  captions: 'Subtítulos revisados'
};

/** Pre-publication checklist: automatic items computed from the content plan, plus the user's manual confirmations. */
export function prepublicationChecklist(lab, { decision = null, review = null } = {}) {
  const chosen = (lab.variants || []).find(v => v.chosen);
  const unsourced = review ? review.claims.filter(c => !c.sourced).length : null;
  const items = [
    { id: 'title', auto: true, label: 'Título elegido', done: !!chosen, detail: chosen ? chosen.text : 'Marca una variante como elegida.' },
    { id: 'keyterm', auto: true, label: 'El título elegido contiene el término principal', done: !!(chosen && lab.keyTerm && words(chosen.text).join(' ').includes(words(lab.keyTerm).join(' '))), detail: lab.keyTerm ? '' : 'Define el término principal.' },
    { id: 'promise', auto: true, label: 'El video cumple la promesa', done: lab.promiseConfirmed === true, detail: lab.promiseConfirmed === false ? 'Marcado como «no del todo».' : '' },
    { id: 'thumb', auto: true, label: 'Miniatura guardada', done: (lab.thumbnails || []).length > 0, detail: '' },
    { id: 'claims', auto: true, label: 'Guion revisado sin afirmaciones sin fuente', done: unsourced === 0, detail: unsourced === null ? 'Revisa el guion.' : unsourced ? `${unsourced} pendiente(s).` : '' },
    { id: 'expected', auto: true, label: 'Decisión vinculada con resultado esperado definido antes de publicar', done: !!(decision && decision.expected?.trim()), detail: decision ? '' : 'Vincula la ficha a una decisión.' },
    ...Object.entries(MANUAL_CHECKS).map(([id, label]) => ({ id, auto: false, label, done: lab.checklist?.[id] === true, detail: '' }))
  ];
  return { items, ready: items.every(i => i.done), pending: items.filter(i => !i.done).length };
}
