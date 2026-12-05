// «Prueba de título en YouTube Studio»: the user runs the real experiment in Studio («Probar y comparar») and records
// here what Studio reported. VideoScope does not run, read or infer the experiment: every value is typed by the user.
import { STUDIO_OUTCOMES, STUDIO_TEST_MAX } from './actions.js';

const el = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; };
const labelled = (text, control) => { const l = el('label', text, 'form-label'); l.append(control); return l; };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const STATUS_TEXT = {
  preparada: 'Preparada: lánzala en YouTube Studio cuando el video esté publicado.',
  'en curso': 'En curso en YouTube Studio. Cuando Studio muestre el resultado (suele tardar de unos días a 2 semanas), regístralo aquí.',
  terminada: 'Terminada. Resultado copiado de YouTube Studio.'
};

/** Steps in Studio, as documented by YouTube (support.google.com/youtube/answer/16391400, consulted 2026-12-05). */
const STEPS = ['Publica el video (o abre uno ya publicado) en YouTube Studio → Contenido → Detalles.', 'Junto al título, abre la opción de prueba A/B («Test & compare»; el nombre en español puede variar) y escribe las variantes de abajo tal cual (hasta 3; YouTube permite combinarlas con miniaturas).',
  'Inicia la prueba y anota aquí el ID del video y la fecha.', 'YouTube reparte las impresiones y decide por cuota de tiempo de visualización, no por CTR. Copia su resultado aquí cuando termine.'];

export function renderStudioTest(root, r, { act, status }) {
  root.replaceChildren();
  const t = r.studioTest;
  const variants = r.variants || [];
  const byId = id => variants.find(v => v.id === id);
  root.append(el('p', 'El experimento lo hace YouTube Studio con tu audiencia real; VideoScope sólo guarda lo que tú copias de su resultado. Compararlas aquí no es una prueba.', 'module-help'));

  if (!t || t.status === 'preparada') {
    if (variants.length < 2) { root.append(el('p', 'Añade al menos 2 variantes de título para preparar la prueba.', 'module-help')); return; }
    const box = el('fieldset', undefined, 'studio-pick');
    box.append(el('legend', `Variantes para la prueba (2 a ${STUDIO_TEST_MAX})`));
    const picks = variants.map(v => { const c = el('input'); c.type = 'checkbox'; c.value = v.id; c.checked = Boolean(t?.variantIds?.includes(v.id)); const l = el('label', undefined, 'check'); l.append(c, document.createTextNode(` ${v.text}`)); box.append(l); return c; });
    const plan = el('button', t ? 'Actualizar variantes' : 'Preparar prueba', 'button secondary'); plan.type = 'button';
    plan.addEventListener('click', () => act('lab.plan-studio-test', { variantIds: picks.filter(c => c.checked).map(c => c.value) }).then(() => status('Prueba preparada.')).catch(e => status(e.message, true)));
    root.append(box, plan);
  }
  if (!t) return;
  root.append(el('p', `Estado: ${STATUS_TEXT[t.status]}`, 'studio-state'));
  const list = el('ol', undefined, 'studio-variants');
  for (const id of t.variantIds) {
    const share = (t.shares || []).find(s => s.variantId === id);
    list.append(el('li', `${id === t.winnerId ? '★ ' : ''}${byId(id)?.text || '(variante quitada)'}${share ? ` · ${share.share} % del tiempo de visualización` : ''}`));
  }
  root.append(list);

  if (t.status === 'preparada') {
    const steps = el('ol', undefined, 'module-help'); for (const s of STEPS) steps.append(el('li', s));
    const copy = el('button', 'Copiar variantes', 'button tertiary'); copy.type = 'button';
    copy.addEventListener('click', () => navigator.clipboard?.writeText(t.variantIds.map(id => byId(id)?.text || '').join('\n')).then(() => status('Variantes copiadas.'), () => status('No se pudo copiar; selecciónalas a mano.', true)));
    const video = el('input'); video.maxLength = 11; video.placeholder = 'ID del video (11 caracteres)';
    const date = el('input'); date.type = 'date'; date.value = today(); date.max = today();
    const start = el('button', 'Anotar inicio de la prueba', 'button secondary'); start.type = 'button';
    start.addEventListener('click', () => act('lab.start-studio-test', { videoId: video.value.trim(), startedAt: date.value }).then(() => status('Prueba en curso.')).catch(e => status(e.message, true)));
    const row = el('div', undefined, 'inline-fields'); row.append(labelled('Video', video), labelled('Inicio', date), start);
    root.append(steps, copy, row);
  }

  if (t.status === 'en curso') {
    const link = el('a', `Ver el video ${t.videoId} en YouTube`); link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(t.videoId)}`; link.target = '_blank'; link.rel = 'noopener noreferrer';
    root.append(el('p', `Desde el ${t.startedAt}. `), link);
    const outcome = el('select'); outcome.append(new Option('— Resultado en Studio —', ''), ...STUDIO_OUTCOMES.map(o => new Option(o, o)));
    const winner = el('select'); winner.append(new Option('— Variante ganadora —', ''), ...t.variantIds.map(id => new Option(byId(id)?.text || id, id)));
    const shares = t.variantIds.map(id => { const i = el('input'); i.type = 'number'; i.min = '0'; i.max = '100'; i.step = '0.1'; i.dataset.variant = id; i.setAttribute('aria-label', `Tiempo de visualización (%) de «${byId(id)?.text || id}»`); return i; });
    const end = el('input'); end.type = 'date'; end.value = today(); end.max = today(); end.min = t.startedAt;
    const note = el('textarea'); note.rows = 2; note.maxLength = 1000; note.placeholder = 'Qué crees que explica el resultado (opcional)';
    const save = el('button', 'Registrar resultado', 'button primary'); save.type = 'button';
    save.addEventListener('click', () => {
      const filled = shares.filter(i => i.value !== '');
      if (filled.length && filled.length !== shares.length) return status('Escribe el porcentaje de todas las variantes o de ninguna.', true);
      const payload = { outcome: outcome.value, winnerId: winner.value, endedAt: end.value, note: note.value,
        shares: filled.length ? Object.fromEntries(shares.map(i => [i.dataset.variant, Number(i.value)])) : undefined };
      act('lab.record-studio-result', payload).then(() => status('Resultado registrado.')).catch(e => status(e.message, true));
    });
    const shareBox = el('div', undefined, 'inline-fields');
    shares.forEach((i, n) => shareBox.append(labelled(`% variante ${n + 1}`, i)));
    root.append(labelled('Resultado', outcome), labelled('Ganadora (si Studio indica ganadora o preferida)', winner), shareBox, labelled('Fin', end), labelled('Nota', note), save);
  }
  if (t.status === 'terminada') root.append(el('p', `Video ${t.videoId} · ${t.startedAt} a ${t.endedAt} · ${t.outcome}${t.note ? ` · ${t.note}` : ''}`, 'module-help'));
}

/** Every finished test across the sheets: what won and what lost. Patterns need several tests; one test is one video. */
export function renderLearned(root, records) {
  root.replaceChildren();
  const done = records.filter(r => r.studioTest?.status === 'terminada').sort((a, b) => (b.studioTest.endedAt || '').localeCompare(a.studioTest.endedAt || ''));
  if (!done.length) { root.append(el('p', 'Aún no hay pruebas terminadas. Cada una enseña qué funcionó en un video concreto; con varias podrás ver patrones en tu canal.', 'module-help')); return; }
  const decided = done.filter(r => r.studioTest.winnerId).length;
  root.append(el('p', `${done.length} prueba(s) terminada(s), ${decided} con ganadora. Un resultado vale para ese video y ese momento: busca patrones que se repitan antes de generalizar.`, 'module-help'));
  const ul = el('ul');
  for (const r of done) {
    const t = r.studioTest, text = id => (r.variants || []).find(v => v.id === id)?.text || '(variante quitada)';
    const share = id => { const s = (t.shares || []).find(x => x.variantId === id); return s ? ` (${s.share} %)` : ''; };
    ul.append(el('li', t.winnerId
      ? `${r.title}: ganó «${text(t.winnerId)}»${share(t.winnerId)} frente a ${t.variantIds.filter(id => id !== t.winnerId).map(id => `«${text(id)}»${share(id)}`).join(' y ')} · ${t.endedAt}`
      : `${r.title}: ${t.outcome} entre ${t.variantIds.map(id => `«${text(id)}»`).join(', ')} · ${t.endedAt}`));
  }
  root.append(ul);
}
