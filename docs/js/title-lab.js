import { listRecords, saveRecord, deleteRecord, exclusive } from './db.js';
import { concerns } from './action-runner.js';
import { titleChecks, thumbnailChecks, PREVIEW_SIZES, titleTemplates } from './editorial-checks.js';
import { generateLocalText } from './local-ai.js';
import { prepublicationChecklist, reviewScript } from './script-review.js';
import { currentTitleProfile } from './references.js';
import { compareTitle } from './title-structure.js';

const TYPE = 'title-lab';
const MAX_THUMB_CHARS = 1_600_000; // ~1.2 MB PNG as data URL
const $ = id => document.getElementById(id);
const el = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; };
let initialized = false;
let image = null; // ImageBitmap of the user's own image, in memory only
const status = (m, err = false) => { $('lab-status').textContent = m; $('lab-status').classList.toggle('error', err); };
const active = async () => (await listRecords(TYPE)).find(r => r.id === $('lab-active').value) || null;

async function patch(mutator) {
  const r = await exclusive(async () => {
    const current = await active();
    if (!current) throw new Error('Crea o elige una ficha de publicación.');
    mutator(current); await saveRecord(current); return current;
  });
  await render();
  return r;
}

function checksList(checks) {
  const ul = el('ul', undefined, 'check-list');
  for (const c of checks) ul.append(el('li', `${c.status === 'ok' ? '✓' : c.status === 'revisar' ? '⚠' : 'ℹ'} ${c.criterion}: ${c.explanation}`, `check-${c.status}`));
  return ul;
}

// ---- Thumbnail composer (canvas 1280×720) ----
function composerState() {
  return { text: $('thumb-text').value, fontSize: Number($('thumb-size').value), textColor: $('thumb-color').value, position: $('thumb-position').value, shade: $('thumb-shade').checked };
}

export function drawThumbnail(canvas, img, opts) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.fillStyle = '#1b1f27'; ctx.fillRect(0, 0, W, H);
  if (img) {
    const scale = Math.max(W / img.width, H / img.height);
    const w = img.width * scale, h = img.height * scale;
    ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  }
  const lines = wrap(ctx, opts.text.trim(), opts.fontSize, W * 0.9);
  const blockH = lines.length * opts.fontSize * 1.1;
  const y0 = opts.position === 'top' ? H * 0.06 : opts.position === 'middle' ? (H - blockH) / 2 : H * 0.94 - blockH;
  if (opts.shade && lines.length) {
    const g = ctx.createLinearGradient(0, y0 - 40, 0, y0 + blockH + 40);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,0.65)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, Math.max(0, y0 - 40), W, blockH + 80);
  }
  // Average background color under the text block, for the contrast check.
  let background = [27, 31, 39];
  if (lines.length) {
    const y = Math.max(0, Math.floor(y0)), h = Math.max(1, Math.min(H - y, Math.ceil(blockH)));
    const data = ctx.getImageData(Math.floor(W * 0.05), y, Math.floor(W * 0.9), h).data;
    let r = 0, gS = 0, b = 0, n = 0;
    for (let i = 0; i < data.length; i += 64) { r += data[i]; gS += data[i + 1]; b += data[i + 2]; n += 1; }
    background = [r / n, gS / n, b / n];
  }
  ctx.font = `800 ${opts.fontSize}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.lineWidth = Math.max(2, opts.fontSize / 12); ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.fillStyle = opts.textColor;
  lines.forEach((line, i) => { const y = y0 + i * opts.fontSize * 1.1; ctx.strokeText(line, W / 2, y); ctx.fillText(line, W / 2, y); });
  return { background };
}

function wrap(ctx, text, size, max) {
  if (!text) return [];
  ctx.font = `800 ${size}px system-ui, sans-serif`;
  const lines = []; let line = '';
  for (const word of text.split(/\s+/)) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > max && line) { lines.push(line); line = word; } else line = test;
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);
}

function redraw() {
  const canvas = $('thumb-canvas');
  const opts = composerState();
  const { background } = drawThumbnail(canvas, image, opts);
  const previews = $('thumb-previews');
  previews.replaceChildren();
  for (const p of PREVIEW_SIZES) {
    const fig = el('figure', undefined, 'thumb-preview');
    const img = el('img'); img.src = canvas.toDataURL('image/png'); img.width = p.width; img.height = p.height; img.alt = `Vista previa ${p.name}`;
    fig.append(img, el('figcaption', `${p.name} (${p.width}×${Math.round(p.height)})`));
    previews.append(fig);
  }
  $('thumb-checks').replaceChildren(checksList(thumbnailChecks({ ...opts, background })));
}

// ---- Rendering of the active publication sheet ----
async function render() {
  const records = await listRecords(TYPE);
  const sel = $('lab-active'), current = sel.value;
  sel.replaceChildren(new Option('— Ninguna —', ''), ...records.map(r => new Option(r.title, r.id)));
  sel.value = records.some(r => r.id === current) ? current : '';
  const r = records.find(x => x.id === sel.value);
  $('lab-detail').hidden = !r;
  if (!r) return;
  $('lab-promise').value = r.promise || '';
  $('lab-keyterm').value = r.keyTerm || '';
  $('lab-fulfils').value = r.promiseConfirmed === true ? 'yes' : r.promiseConfirmed === false ? 'no' : '';
  const decisions = await listRecords('decision');
  $('lab-decision').replaceChildren(new Option('— Sin vincular —', ''), ...decisions.map(d => new Option(d.title || 'Decisión', d.id)));
  $('lab-decision').value = decisions.some(d => d.id === r.decisionId) ? r.decisionId : '';
  if (document.activeElement !== $('lab-script')) $('lab-script').value = r.script || '';
  renderReview(r, decisions.find(d => d.id === r.decisionId) || null);
  const list = $('lab-variants');
  list.replaceChildren();
  for (const v of r.variants || []) {
    const card = el('div', undefined, 'module-card variant-card');
    card.append(el('h5', `${v.chosen ? '★ ' : ''}${v.text}`), el('p', v.origin === 'ia' ? 'Origen: sugerencia de IA local (revisada por ti)' : v.origin === 'plantilla' ? 'Origen: plantilla por reglas a partir de tu investigación (revísala)' : 'Origen: escrita por ti', 'module-help'));
    card.append(checksList(titleChecks(v.text, { keyTerm: r.keyTerm || '', promiseConfirmed: r.promiseConfirmed ?? null })));
    const profile = currentTitleProfile();
    if (profile?.summary.count) {
      // Descriptive comparison with the titles of the reference channels analysed in «Canales» (memory only).
      const box = el('details', undefined, 'card-provenance title-vs-references');
      box.append(el('summary', `Frente a tus referencias (${profile.summary.count} títulos)`));
      const ul = el('ul');
      for (const item of compareTitle(v.text, profile.summary)) ul.append(el('li', `${item.criterion}: ${item.text}`));
      box.append(ul);
      card.append(box);
    }
    const note = el('input'); note.maxLength = 300; note.value = v.note || ''; note.placeholder = 'Enfoque / por qué esta variante'; note.setAttribute('aria-label', 'Nota de la variante');
    note.addEventListener('change', () => patch(x => { x.variants.find(y => y.id === v.id).note = note.value; }));
    const result = el('input'); result.maxLength = 300; result.value = v.result || ''; result.placeholder = 'Resultado posterior observado (con fuente)'; result.setAttribute('aria-label', 'Resultado posterior');
    result.addEventListener('change', () => patch(x => { x.variants.find(y => y.id === v.id).result = result.value; }));
    const choose = el('button', v.chosen ? 'Elegida' : 'Elegir', 'button secondary'); choose.type = 'button';
    choose.addEventListener('click', () => patch(x => { x.variants.forEach(y => { y.chosen = y.id === v.id; }); }));
    const del = el('button', 'Quitar', 'button tertiary'); del.type = 'button';
    del.addEventListener('click', () => patch(x => { x.variants = x.variants.filter(y => y.id !== v.id); }));
    const actions = el('div', undefined, 'card-actions'); actions.append(choose, del);
    card.append(note, result, actions);
    list.append(card);
  }
  const hyps = $('lab-hypotheses');
  hyps.replaceChildren();
  for (const h of r.hypotheses || []) {
    const row = el('div', undefined, 'record-item');
    row.append(el('span', `${h.text} → ${h.outcome || 'sin resultado aún'}`));
    const outcome = el('input'); outcome.maxLength = 300; outcome.placeholder = 'Resultado y fuente'; outcome.setAttribute('aria-label', 'Resultado de la hipótesis');
    outcome.addEventListener('change', () => patch(x => { x.hypotheses.find(y => y.id === h.id).outcome = outcome.value; }));
    row.append(outcome);
    hyps.append(row);
  }
  const thumbs = $('lab-thumbs');
  thumbs.replaceChildren();
  for (const t of r.thumbnails || []) {
    const fig = el('figure', undefined, 'thumb-preview');
    const img = el('img'); img.src = t.dataUrl; img.width = 168; img.height = 94; img.alt = `Miniatura ${t.name}`;
    const del = el('button', 'Quitar', 'button tertiary'); del.type = 'button';
    del.addEventListener('click', () => patch(x => { x.thumbnails = x.thumbnails.filter(y => y.id !== t.id); }));
    const result = el('input'); result.maxLength = 300; result.value = t.result || ''; result.placeholder = 'Resultado posterior (con fuente)'; result.setAttribute('aria-label', 'Resultado de la miniatura');
    result.addEventListener('change', () => patch(x => { x.thumbnails.find(y => y.id === t.id).result = result.value; }));
    fig.append(img, el('figcaption', t.name), result, del);
    thumbs.append(fig);
  }
}

function renderReview(r, decision) {
  const chosen = (r.variants || []).find(v => v.chosen);
  const review = r.script?.trim() ? reviewScript(r.script, { title: chosen?.text || r.title, promise: r.promise, keyTerm: r.keyTerm, thumbnailText: $('thumb-text').value || r.thumbnails?.[0]?.name || '' }) : null;
  const box = $('lab-script-review');
  box.replaceChildren();
  if (review) {
    box.append(el('p', `${review.stats.words} palabras · ${review.stats.sentences} frases · ${review.stats.paragraphs} bloques`, 'module-help'));
    for (const c of review.checks) {
      const li = el('li', `${c.status === 'ok' ? '✓' : c.status === 'revisar' ? '⚠' : 'ℹ'} ${c.group} · ${c.criterion}: ${c.explanation}`, `check-${c.status}`);
      if (c.items.length) { const ul = el('ul'); for (const i of c.items) ul.append(el('li', i)); li.append(ul); }
      box.append(li);
    }
  } else box.append(el('p', 'Sin guion todavía.', 'notes-empty'));
  const list = prepublicationChecklist(r, { decision, review });
  const root = $('lab-checklist');
  root.replaceChildren(el('p', list.ready ? 'Lista completa.' : `${list.pending} punto(s) pendiente(s). Es una ayuda editorial; no sustituye las políticas de YouTube.`, list.ready ? 'module-status' : 'module-help'));
  const ul = el('ul', undefined, 'check-list');
  for (const item of list.items) {
    const li = el('li', undefined, `check-${item.done ? 'ok' : 'revisar'}`);
    if (item.auto) li.textContent = `${item.done ? '✓' : '○'} ${item.label}${item.detail ? ` — ${item.detail}` : ''} (automático)`;
    else {
      const label = el('label'); const box2 = el('input'); box2.type = 'checkbox'; box2.checked = item.done;
      box2.addEventListener('change', () => patch(x => { x.checklist = { ...(x.checklist || {}), [item.id]: box2.checked }; }).catch(e => status(e.message, true)));
      label.append(box2, document.createTextNode(` ${item.label}`)); li.append(label);
    }
    ul.append(li);
  }
  root.append(ul);
}

/** Creates a content plan linked to a decision (and its research) and makes it the active one. */
export async function createLabForDecision(decision) {
  const id = crypto.randomUUID();
  await saveRecord({ id, type: TYPE, title: (decision.title || 'Contenido').slice(0, 160), promise: (decision.hypothesis || '').slice(0, 1000), keyTerm: '', promiseConfirmed: null,
    variants: [], hypotheses: [], thumbnails: [], script: '', checklist: {}, decisionId: decision.id, researchId: decision.researchId || '', createdAt: new Date().toISOString() });
  if ($('lab-active')) { await render(); $('lab-active').value = id; await render(); }
  return id;
}

async function proposeFromResearch() {
  const r = await active();
  if (!r) return status('Crea o elige una ficha.', true);
  const research = r.researchId ? (await listRecords('research')).find(x => x.id === r.researchId) : null;
  const drafts = titleTemplates({ keyTerm: r.keyTerm || '', promise: r.promise || '', proposalTitle: research?.proposal?.title || '', terms: research?.terms || [], existing: (r.variants || []).map(v => v.text) });
  if (!drafts.length) return status('Escribe la promesa y el término principal (o vincula una investigación con propuesta) para generar plantillas.', true);
  await patch(x => { x.variants = [...(x.variants || []), ...drafts.map(text => ({ id: crypto.randomUUID(), text: text.slice(0, 150), origin: 'plantilla', note: '', result: '', chosen: false }))].slice(0, 100); });
  status(`${drafts.length} plantilla(s) añadidas. Son borradores por reglas, no predicciones: edítalas o quítalas.`);
}

async function suggestWithAi() {
  const r = await active();
  if (!r) return status('Crea o elige una ficha.', true);
  if (!$('lab-ai-consent').checked) return status('Marca el consentimiento para enviar tu texto al modelo local.', true);
  const prompt = `Propón 5 títulos alternativos en español para un video. Uno por línea, sin numerar ni comillas.\nPromesa del video (lo que realmente cumple): ${r.promise || '(sin indicar)'}\nTérmino principal: ${r.keyTerm || '(sin indicar)'}\nTítulos actuales: ${(r.variants || []).map(v => v.text).join(' | ') || '(ninguno)'}\nNo exageres ni prometas nada que el video no cumpla.`;
  status('Consultando el modelo local…');
  try {
    const output = await generateLocalText({ provider: $('ai-provider').value, endpoint: $('ai-endpoint').value, model: $('ai-model').value, prompt });
    const lines = output.split('\n').map(l => l.replace(/^[\s\-*\d.)"]+|["]+$/g, '').trim()).filter(l => l.length > 3).slice(0, 8);
    const box = $('lab-ai-output'); box.replaceChildren(el('p', 'Sugerencias de IA (no evaluadas ni predictivas). Añade sólo las que te sirvan:', 'module-help'));
    for (const line of lines) {
      const b = el('button', `+ ${line}`, 'button tertiary'); b.type = 'button';
      b.addEventListener('click', () => patch(x => { x.variants = x.variants || []; x.variants.push({ id: crypto.randomUUID(), text: line.slice(0, 150), origin: 'ia', note: '', result: '', chosen: false }); }));
      box.append(b);
    }
    status(`${lines.length} sugerencias recibidas del modelo local.`);
  } catch (error) { status(error.message, true); }
  $('lab-ai-consent').checked = false;
}

export async function initTitleLab() {
  if (!$('lab-form') || initialized) return;
  initialized = true;
  $('lab-form').addEventListener('submit', async e => {
    e.preventDefault();
    const id = crypto.randomUUID();
    await saveRecord({ id, type: TYPE, title: $('lab-title').value.trim().slice(0, 160), promise: '', keyTerm: '', promiseConfirmed: null, variants: [], hypotheses: [], thumbnails: [], script: '', checklist: {}, decisionId: '', researchId: '', createdAt: new Date().toISOString() });
    e.target.reset(); await render(); $('lab-active').value = id; await render();
    status('Ficha creada.');
  });
  $('lab-active').addEventListener('change', () => render());
  window.addEventListener('videoscope:title-profile-changed', () => { render().catch(console.error); });
  $('lab-decision').addEventListener('change', async () => {
    const d = (await listRecords('decision')).find(x => x.id === $('lab-decision').value);
    patch(x => { x.decisionId = d?.id || ''; x.researchId = d?.researchId || x.researchId || ''; }).catch(e => status(e.message, true));
  });
  $('lab-script').addEventListener('change', () => patch(x => { x.script = $('lab-script').value.slice(0, 50000); }).catch(e => status(e.message, true)));
  $('lab-review').addEventListener('click', () => patch(x => { x.script = $('lab-script').value.slice(0, 50000); }).then(() => status('Guion revisado.')).catch(e => status(e.message, true)));
  $('lab-promise').addEventListener('change', () => patch(x => { x.promise = $('lab-promise').value.slice(0, 1000); }).catch(e => status(e.message, true)));
  $('lab-keyterm').addEventListener('change', () => patch(x => { x.keyTerm = $('lab-keyterm').value.slice(0, 80); }).catch(e => status(e.message, true)));
  $('lab-fulfils').addEventListener('change', () => patch(x => { x.promiseConfirmed = $('lab-fulfils').value === 'yes' ? true : $('lab-fulfils').value === 'no' ? false : null; }).catch(e => status(e.message, true)));
  $('lab-variant-form').addEventListener('submit', e => {
    e.preventDefault();
    const text = $('lab-variant').value.trim();
    if (!text) return;
    patch(x => { x.variants = x.variants || []; x.variants.push({ id: crypto.randomUUID(), text: text.slice(0, 150), origin: 'propia', note: '', result: '', chosen: false }); })
      .then(() => { $('lab-variant').value = ''; }).catch(err => status(err.message, true));
  });
  $('lab-hypothesis-form').addEventListener('submit', e => {
    e.preventDefault();
    const text = $('lab-hypothesis').value.trim();
    if (!text) return;
    patch(x => { x.hypotheses = x.hypotheses || []; x.hypotheses.push({ id: crypto.randomUUID(), text: text.slice(0, 500), outcome: '' }); })
      .then(() => { $('lab-hypothesis').value = ''; }).catch(err => status(err.message, true));
  });
  $('lab-ai').addEventListener('click', () => suggestWithAi());
  $('lab-templates').addEventListener('click', () => proposeFromResearch().catch(e => status(e.message, true)));
  $('thumb-file').addEventListener('change', async () => {
    const file = $('thumb-file').files[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 10 * 1024 * 1024) return status('Usa una imagen PNG, JPEG o WebP de hasta 10 MB.', true);
    try { image = await createImageBitmap(file); redraw(); status('Imagen cargada en memoria (no se sube a ningún sitio).'); }
    catch { status('No se pudo leer la imagen.', true); }
  });
  for (const id of ['thumb-text', 'thumb-size', 'thumb-color', 'thumb-position', 'thumb-shade']) $(id).addEventListener('input', redraw);
  $('thumb-export').addEventListener('click', () => {
    const a = document.createElement('a'); a.href = $('thumb-canvas').toDataURL('image/png'); a.download = 'miniatura-1280x720.png'; a.click();
  });
  $('thumb-save').addEventListener('click', () => {
    const dataUrl = $('thumb-canvas').toDataURL('image/jpeg', 0.85);
    if (dataUrl.length > MAX_THUMB_CHARS) return status('La miniatura es demasiado grande para guardarla.', true);
    patch(x => { x.thumbnails = x.thumbnails || []; if (x.thumbnails.length >= 6) throw new Error('Máximo 6 miniaturas por ficha.'); x.thumbnails.push({ id: crypto.randomUUID(), name: $('thumb-text').value.trim().slice(0, 60) || `Alternativa ${x.thumbnails.length + 1}`, dataUrl, result: '' }); })
      .then(() => status('Miniatura guardada como alternativa.')).catch(err => status(err.message, true));
  });
  $('lab-delete').addEventListener('click', async () => { const r = await active(); if (r) { await deleteRecord(r.id); await render(); } });
  for (const event of ['videoscope:records-replaced', 'videoscope:decision-saved']) window.addEventListener(event, () => render().catch(console.error));
  window.addEventListener('videoscope:objects-changed', event => { if (concerns(event, ['title-lab', 'decision', 'research'])) render().catch(console.error); });
  redraw();
  await render();
}
