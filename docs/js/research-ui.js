import { listRecords, saveRecord, deleteRecord, exclusive } from './db.js';
import { concerns } from './action-runner.js';
import { researchSummary } from './research.js';

const TYPE = 'research';
const $ = id => document.getElementById(id);
const el = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; };
let hooks = { searchTopic: () => {}, saveReference: async () => {}, createDecision: async () => {}, currentTitles: () => [], currentTopic: () => '', notify: () => {} };
let initialized = false;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const STANCES = { favor: 'A favor', contra: 'En contra', neutral: 'Contexto' };

const status = (m, err = false) => { $('research-status').textContent = m; $('research-status').classList.toggle('error', err); };
export const activeResearchId = () => $('research-active')?.value || '';
let members = { videos: new Set(), channels: new Set() };
/** Whether a video or channel is already in the active research (Discover marks its cards with it). */
export const inActiveResearch = (id, isChannel = false) => (isChannel ? members.channels : members.videos).has(id);

async function load(id = activeResearchId()) { return (await listRecords(TYPE)).find(r => r.id === id) || null; }
async function update(mutator) {
  const r = await exclusive(async () => {
    const current = await load();
    if (!current) throw new Error('Elige o crea una investigación activa.');
    mutator(current);
    await saveRecord(current);
    return current;
  });
  await render();
  return r;
}

/** Opens a research file in the Research view (used by the globe, the map and the graph). */
export async function openResearch(id) {
  await render();
  if ($('research-active') && [...$('research-active').options].some(o => o.value === id)) { $('research-active').value = id; await render(); }
  location.hash = 'research';
}

/** Creates a research file and makes it the active one (Research form, Discover bar and result cards). */
export async function createResearch(topic) {
  const title = String(topic || '').trim().slice(0, 160);
  if (!title) throw new Error('Escribe un tema para la investigación.');
  const id = crypto.randomUUID();
  await saveRecord({ id, type: TYPE, title, terms: [], examples: [], channels: [], evidence: [], opportunity: '', proposal: {}, status: 'abierta', createdAt: new Date().toISOString() });
  await render();
  $('research-active').value = id;
  await render();
  return id;
}

export async function addExample(videoId) {
  if (!VIDEO_ID.test(videoId)) throw new Error('ID de video no válido.');
  return update(r => { r.examples = r.examples || []; if (!r.examples.some(e => e.videoId === videoId)) r.examples.push({ videoId, stance: 'neutral', note: '' }); });
}
export async function addChannel(channelId) {
  if (!CHANNEL_ID.test(channelId)) throw new Error('ID de canal no válido.');
  return update(r => { r.channels = r.channels || []; if (!r.channels.some(c => c.channelId === channelId)) r.channels.push({ channelId, note: '' }); });
}
export async function addTerms(terms, origin) {
  return update(r => { r.terms = r.terms || []; for (const t of terms) if (t && !r.terms.some(x => x.text === t)) r.terms.push({ text: String(t).slice(0, 80), origin }); });
}

function removable(label, onRemove, extra = []) {
  const row = el('div', undefined, 'record-item');
  row.append(...(Array.isArray(label) ? label : [el('span', label)]), ...extra);
  const b = el('button', 'Quitar', 'button tertiary'); b.type = 'button'; b.addEventListener('click', onRemove);
  row.append(b);
  return row;
}

function link(href, text) { const a = el('a', text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; }

function stanceSelect(value, onChange) {
  const s = el('select'); s.setAttribute('aria-label', 'Postura de la evidencia');
  for (const [k, v] of Object.entries(STANCES)) s.append(new Option(v, k));
  s.value = value || 'neutral'; s.addEventListener('change', () => onChange(s.value));
  return s;
}

// Discover keeps the active research in view, so a search can become research and research a decision.
function renderBar(records, r) {
  const bar = $('discover-research');
  if (!bar) return;
  bar.replaceChildren();
  bar.classList.toggle('is-active', Boolean(r));
  const pick = el('select'); pick.id = 'discover-research-select';
  pick.append(new Option('— Ninguna —', ''), ...records.map(x => new Option(x.title, x.id)));
  pick.value = r ? r.id : '';
  pick.addEventListener('change', async () => { $('research-active').value = pick.value; await render(); });
  const label = el('label', 'Investigación activa', 'form-label'); label.append(pick);
  const info = el('div', undefined, 'discover-research-info');
  const actions = el('div', undefined, 'card-actions');
  if (!r) {
    info.append(el('p', 'Sin investigación activa. Crea una con el tema de tu búsqueda para guardar videos, canales y términos de estos resultados.', 'module-help'));
    const create = el('button', 'Crear investigación con esta búsqueda', 'button secondary'); create.type = 'button'; create.id = 'discover-research-create';
    create.addEventListener('click', async () => {
      const topic = hooks.currentTopic();
      if (!topic) { hooks.notify('Escribe primero un tema en «Consulta» (videos por tema) para crear la investigación.', true); return; }
      try { await createResearch(topic); hooks.notify(`Investigación «${topic.slice(0, 160)}» creada y activa. Añade ejemplos desde las tarjetas.`); }
      catch (e) { hooks.notify(e.message, true); }
    });
    actions.append(create);
  } else {
    const s = researchSummary(r);
    info.append(el('p', `${s.examples} ejemplo(s) · ${s.channels} canal(es) · ${(r.terms || []).length} término(s) · ${s.favor + s.contra} evidencia(s)`, 'discover-research-counts'));
    info.append(el('p', s.ready ? 'Hay base registrada para decidir (valoración editorial, no predicción).' : `Falta: ${s.gaps[0]}.`, 'module-help'));
    const open = el('button', 'Abrir investigación', 'button secondary'); open.type = 'button';
    open.addEventListener('click', () => openResearch(r.id));
    const decide = el('button', 'Registrar decisión', 'button tertiary'); decide.type = 'button';
    decide.title = 'Crea una decisión con la evidencia registrada hasta ahora';
    decide.addEventListener('click', () => hooks.createDecision(r).catch(e => hooks.notify(e.message, true)));
    actions.append(open, decide);
  }
  bar.append(label, info, actions);
}

async function render() {
  const records = await listRecords(TYPE);
  const select = $('research-active'), current = select.value;
  select.replaceChildren(new Option('— Ninguna —', ''), ...records.map(r => new Option(`${r.title} (${r.status || 'abierta'})`, r.id)));
  select.value = records.some(r => r.id === current) ? current : '';
  document.body.dataset.activeResearch = select.value ? 'yes' : '';
  const active = records.find(x => x.id === select.value) || null;
  members = { videos: new Set((active?.examples || []).map(e => e.videoId)), channels: new Set((active?.channels || []).map(c => c.channelId)) };
  window.dispatchEvent(new CustomEvent('videoscope:active-research-changed'));
  renderBar(records, active);
  const root = $('research-detail');
  root.replaceChildren();
  const r = records.find(x => x.id === select.value);
  root.hidden = !r;
  if (!r) return;
  const summary = researchSummary(r);
  root.append(el('p', summary.text, summary.ready ? 'module-status' : 'module-status error'));

  // 1. Terms
  root.append(el('h4', '1. Términos relacionados'));
  root.append(el('p', 'Términos que escribes o que se repiten en los títulos de una muestra de resultados. No indican volumen de búsqueda.', 'module-help'));
  for (const t of r.terms || []) {
    const search = el('button', 'Buscar', 'button tertiary'); search.type = 'button'; search.addEventListener('click', () => hooks.searchTopic(t.text));
    root.append(removable(`${t.text} · ${t.origin === 'muestra' ? 'frecuente en títulos de una muestra' : 'propio'}`, () => update(x => { x.terms = x.terms.filter(y => y.text !== t.text); }), [search]));
  }
  const termForm = el('form', undefined, 'inline-fields');
  const termInput = el('input'); termInput.maxLength = 80; termInput.placeholder = 'Añadir término'; termInput.setAttribute('aria-label', 'Nuevo término');
  const termBtn = el('button', 'Añadir', 'button secondary'); termBtn.type = 'submit';
  termForm.append(termInput, termBtn);
  termForm.addEventListener('submit', e => { e.preventDefault(); if (termInput.value.trim()) addTerms([termInput.value.trim()], 'propio').catch(err => status(err.message, true)); });
  const searchTopic = el('button', `Buscar «${r.title}» en el explorador`, 'button secondary'); searchTopic.type = 'button'; searchTopic.addEventListener('click', () => hooks.searchTopic(r.title));
  root.append(termForm, searchTopic);

  // 2. Examples
  root.append(el('h4', '2. Ejemplos públicos revisados'));
  if (!(r.examples || []).length) root.append(el('p', 'Añade videos desde los resultados del explorador con «Añadir a investigación».', 'module-help'));
  for (const ex of r.examples || []) {
    const note = el('input'); note.maxLength = 300; note.value = ex.note || ''; note.placeholder = 'Qué observas'; note.setAttribute('aria-label', 'Nota del ejemplo');
    note.addEventListener('change', () => update(x => { x.examples.find(y => y.videoId === ex.videoId).note = note.value; }));
    root.append(removable([link(`https://www.youtube.com/watch?v=${ex.videoId}`, ex.videoId)], () => update(x => { x.examples = x.examples.filter(y => y.videoId !== ex.videoId); }),
      [stanceSelect(ex.stance, v => update(x => { x.examples.find(y => y.videoId === ex.videoId).stance = v; })), note]));
  }

  // 3. Channels
  root.append(el('h4', '3. Canales relevantes'));
  for (const ch of r.channels || []) {
    const save = el('button', 'Guardar como referencia', 'button tertiary'); save.type = 'button';
    save.addEventListener('click', () => hooks.saveReference(ch.channelId).then(() => status('Canal guardado en referencias.')).catch(e => status(e.message, true)));
    root.append(removable([link(`https://www.youtube.com/channel/${ch.channelId}`, ch.channelId)], () => update(x => { x.channels = x.channels.filter(y => y.channelId !== ch.channelId); }), [save]));
  }

  // 4. Evidence
  root.append(el('h4', '4. Evidencias'));
  for (const ev of r.evidence || []) root.append(removable(`${STANCES[ev.stance]}: ${ev.text}${ev.ref ? ` (fuente: ${ev.ref})` : ''}`, () => update(x => { x.evidence = x.evidence.filter(y => y.id !== ev.id); })));
  const evForm = el('form', undefined, 'inline-fields');
  const evText = el('input'); evText.maxLength = 500; evText.placeholder = 'Observación verificable'; evText.setAttribute('aria-label', 'Texto de la evidencia'); evText.required = true;
  const evRef = el('input'); evRef.maxLength = 200; evRef.placeholder = 'Fuente (URL, video, informe)'; evRef.setAttribute('aria-label', 'Fuente de la evidencia');
  let evStance = 'favor'; const evSel = stanceSelect('favor', v => { evStance = v; });
  const evBtn = el('button', 'Registrar evidencia', 'button secondary'); evBtn.type = 'submit';
  evForm.append(evText, evSel, evRef, evBtn);
  evForm.addEventListener('submit', e => { e.preventDefault(); update(x => { x.evidence = x.evidence || []; x.evidence.push({ id: crypto.randomUUID(), text: evText.value.trim(), stance: evStance, ref: evRef.value.trim() }); }).catch(err => status(err.message, true)); });
  root.append(evForm);

  // 5-6. Opportunity and proposal
  root.append(el('h4', '5. Oportunidad editorial'));
  const opp = el('textarea'); opp.rows = 3; opp.maxLength = 3000; opp.value = r.opportunity || ''; opp.setAttribute('aria-label', 'Oportunidad editorial');
  opp.placeholder = 'Qué hueco, enfoque o audiencia no está bien atendida y por qué crees que lo está';
  opp.addEventListener('change', () => update(x => { x.opportunity = opp.value; }));
  root.append(opp, el('h4', '6. Propuesta de video'));
  const prop = r.proposal || {};
  const pTitle = el('input'); pTitle.maxLength = 150; pTitle.value = prop.title || ''; pTitle.placeholder = 'Título de trabajo'; pTitle.setAttribute('aria-label', 'Título de trabajo');
  const pAngle = el('textarea'); pAngle.rows = 2; pAngle.maxLength = 2000; pAngle.value = prop.angle || ''; pAngle.placeholder = 'Enfoque y promesa que el video cumplirá'; pAngle.setAttribute('aria-label', 'Enfoque de la propuesta');
  const pFormat = el('select'); pFormat.setAttribute('aria-label', 'Formato');
  for (const f of ['Video largo', 'Short', 'Directo', 'Serie']) pFormat.append(new Option(f, f));
  pFormat.value = prop.format || 'Video largo';
  for (const n of [pTitle, pAngle, pFormat]) n.addEventListener('change', () => update(x => { x.proposal = { title: pTitle.value, angle: pAngle.value, format: pFormat.value }; }));
  const statusSel = el('select'); statusSel.setAttribute('aria-label', 'Estado de la investigación');
  for (const st of ['abierta', 'propuesta', 'descartada']) statusSel.append(new Option(st, st));
  statusSel.value = r.status || 'abierta';
  statusSel.addEventListener('change', () => update(x => { x.status = statusSel.value; }));
  const goalSel = el('select'); goalSel.setAttribute('aria-label', 'Objetivo al que sirve');
  goalSel.append(new Option('— Sin objetivo —', ''));
  for (const g of (await listRecords('growth-goal')).filter(g => g.status === 'activa' || g.id === r.goalId)) goalSel.append(new Option(g.title, g.id));
  goalSel.value = r.goalId || '';
  goalSel.addEventListener('change', () => update(x => { x.goalId = goalSel.value; }));
  const decide = el('button', 'Registrar decisión con esta evidencia', 'button primary'); decide.type = 'button';
  decide.addEventListener('click', () => hooks.createDecision(r).then(() => status('Decisión creada en «Decisiones y seguimiento».')).catch(e => status(e.message, true)));
  const del = el('button', 'Borrar investigación', 'button tertiary'); del.type = 'button';
  del.addEventListener('click', async () => { await deleteRecord(r.id); select.value = ''; await render(); status('Investigación borrada.'); });
  root.append(pTitle, pAngle, pFormat, el('h4', 'Estado y objetivo'), statusSel, goalSel, el('div', undefined, 'card-actions'));
  root.lastChild.append(decide, del);
}

export async function initResearch(config) {
  hooks = { ...hooks, ...config };
  if (!$('research-form') || initialized) return;
  initialized = true;
  $('research-form').addEventListener('submit', async e => {
    e.preventDefault();
    try { await createResearch($('research-topic').value); } catch (err) { status(err.message, true); return; }
    e.target.reset();
    status('Investigación creada y activa. Usa el explorador para añadir ejemplos y canales.');
  });
  $('research-active').addEventListener('change', () => render());
  window.addEventListener('videoscope:records-replaced', () => render().catch(console.error));
  window.addEventListener('videoscope:objects-changed', event => { if (concerns(event, ['research', 'growth-goal'])) render().catch(console.error); });
  await render();
}
