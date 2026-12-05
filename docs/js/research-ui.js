// Every change goes through the action layer (validated, audited); this module only reads directly.
import { listRecords } from './db.js';
import { concerns, confirmAndDelete, perform } from './action-runner.js';
import { researchSummary } from './research.js';
import { snapshotResearchViews, viewRateText } from './insights-ui.js';

const TYPE = 'research';
const $ = id => document.getElementById(id);
const el = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; };
let hooks = { searchTopic: () => {}, saveReference: async () => {}, createDecision: async () => {}, currentTitles: () => [], currentTopic: () => '', notify: () => {} };
let initialized = false;
const STANCES = { favor: 'A favor', contra: 'En contra', neutral: 'Contexto' };

const status = (m, err = false) => { $('research-status').textContent = m; $('research-status').classList.toggle('error', err); };
export const activeResearchId = () => $('research-active')?.value || '';
let members = { videos: new Set(), channels: new Set() };
/** Whether a video or channel is already in the active research (Discover marks its cards with it). */
export const inActiveResearch = (id, isChannel = false) => (isChannel ? members.channels : members.videos).has(id);

/** Runs a research action on the active file and re-renders, so Discover sees the new members at once. */
async function act(name, params = {}) {
  const result = await perform(name, { id: activeResearchId(), ...params });
  await render();
  return result.saved[0];
}
/** For handlers bound to inputs: the failure goes to the status line instead of an unhandled rejection. */
const actOrSay = (name, params) => act(name, params).catch(err => status(err.message, true));

/** Opens a research file: as a panel on the globe and the map, otherwise in the Research view (e.g. from the graph). */
export async function openResearch(id) {
  await render();
  if ($('research-active') && [...$('research-active').options].some(o => o.value === id)) { $('research-active').value = id; await render(); }
  // On the globe or the map the same section opens as a panel, without leaving the Earth.
  const toggle = $('geo-research-toggle');
  if (toggle && ['globe', 'map'].includes(document.body.dataset.view)) {
    if (!document.body.hasAttribute('data-geo-research-open')) toggle.click();
    return;
  }
  location.hash = 'research';
}

/** Creates a research file and makes it the active one (Research form, Discover bar and result cards). */
export async function createResearch(topic) {
  const { saved: [{ id }] } = await perform('research.create', { title: topic });
  await render();
  $('research-active').value = id;
  await render();
  return id;
}

export async function addExample(videoId) {
  return act('research.add', { videoIds: [videoId] });
}
export async function addChannel(channelId) {
  return act('research.add', { channelIds: [channelId] });
}
export async function addTerms(terms, origin) {
  return act('research.add', { terms: terms.map(text => ({ text, origin })) });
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

// One render at a time: render() empties the detail and awaits a read half-way, so two overlapping renders
// (the one after an action and the one triggered by its objects-changed event) would duplicate the form.
let renderQueue = Promise.resolve();
function render() {
  const run = renderQueue.then(renderNow, renderNow);
  renderQueue = run.catch(() => {});
  return run;
}

async function renderNow() {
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
    root.append(removable(`${t.text} · ${t.origin === 'muestra' ? 'frecuente en títulos de una muestra' : 'propio'}`, () => actOrSay('research.remove', { part: 'term', key: t.text }), [search]));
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
    note.addEventListener('change', () => actOrSay('research.annotate-example', { videoId: ex.videoId, note: note.value }));
    root.append(removable([link(`https://www.youtube.com/watch?v=${encodeURIComponent(ex.videoId)}`, ex.videoId)], () => actOrSay('research.remove', { part: 'example', key: ex.videoId }),
      [stanceSelect(ex.stance, v => actOrSay('research.annotate-example', { videoId: ex.videoId, stance: v })), note]));
    root.append(el('p', viewRateText(ex.views || []), 'module-help view-rate'));
  }
  if ((r.examples || []).length) {
    const measure = el('button', 'Medir vistas ahora', 'button secondary'); measure.type = 'button';
    measure.title = 'Consulta las vistas públicas actuales (1 unidad de cuota por cada 50 ejemplos) y las anota para calcular el ritmo entre tus mediciones';
    measure.addEventListener('click', () => snapshotResearchViews(r, status).then(() => render()).catch(err => status(err.message, true)));
    root.append(measure);
  }

  // 3. Channels
  root.append(el('h4', '3. Canales relevantes'));
  for (const ch of r.channels || []) {
    const save = el('button', 'Guardar como referencia', 'button tertiary'); save.type = 'button';
    save.addEventListener('click', () => hooks.saveReference(ch.channelId).then(() => status('Canal guardado en referencias.')).catch(e => status(e.message, true)));
    root.append(removable([link(`https://www.youtube.com/channel/${encodeURIComponent(ch.channelId)}`, ch.channelId)], () => actOrSay('research.remove', { part: 'channel', key: ch.channelId }), [save]));
  }

  // 4. Evidence
  root.append(el('h4', '4. Evidencias'));
  for (const ev of r.evidence || []) root.append(removable(`${STANCES[ev.stance]}: ${ev.text}${ev.ref ? ` (fuente: ${ev.ref})` : ''}`, () => actOrSay('research.remove', { part: 'evidence', key: ev.id })));
  const evForm = el('form', undefined, 'inline-fields');
  const evText = el('input'); evText.maxLength = 500; evText.placeholder = 'Observación verificable'; evText.setAttribute('aria-label', 'Texto de la evidencia'); evText.required = true;
  const evRef = el('input'); evRef.maxLength = 200; evRef.placeholder = 'Fuente (URL, video, informe)'; evRef.setAttribute('aria-label', 'Fuente de la evidencia');
  let evStance = 'favor'; const evSel = stanceSelect('favor', v => { evStance = v; });
  const evBtn = el('button', 'Registrar evidencia', 'button secondary'); evBtn.type = 'submit';
  evForm.append(evText, evSel, evRef, evBtn);
  evForm.addEventListener('submit', e => { e.preventDefault(); actOrSay('research.add-evidence', { text: evText.value, stance: evStance, ref: evRef.value }); });
  root.append(evForm);

  // 5-6. Opportunity and proposal
  root.append(el('h4', '5. Oportunidad editorial'));
  const opp = el('textarea'); opp.rows = 3; opp.maxLength = 3000; opp.value = r.opportunity || ''; opp.setAttribute('aria-label', 'Oportunidad editorial');
  opp.placeholder = 'Qué hueco, enfoque o audiencia no está bien atendida y por qué crees que lo está';
  opp.addEventListener('change', () => actOrSay('research.edit', { opportunity: opp.value }));
  root.append(opp, el('h4', '6. Propuesta de video'));
  const prop = r.proposal || {};
  const pTitle = el('input'); pTitle.maxLength = 150; pTitle.value = prop.title || ''; pTitle.placeholder = 'Título de trabajo'; pTitle.setAttribute('aria-label', 'Título de trabajo');
  const pAngle = el('textarea'); pAngle.rows = 2; pAngle.maxLength = 2000; pAngle.value = prop.angle || ''; pAngle.placeholder = 'Enfoque y promesa que el video cumplirá'; pAngle.setAttribute('aria-label', 'Enfoque de la propuesta');
  const pFormat = el('select'); pFormat.setAttribute('aria-label', 'Formato');
  for (const f of ['Video largo', 'Short', 'Directo', 'Serie']) pFormat.append(new Option(f, f));
  pFormat.value = prop.format || 'Video largo';
  for (const n of [pTitle, pAngle, pFormat]) n.addEventListener('change', () => actOrSay('research.edit', { proposal: { title: pTitle.value, angle: pAngle.value, format: pFormat.value } }));
  const statusSel = el('select'); statusSel.setAttribute('aria-label', 'Estado de la investigación');
  for (const st of ['abierta', 'propuesta', 'descartada']) statusSel.append(new Option(st, st));
  statusSel.value = r.status || 'abierta';
  statusSel.addEventListener('change', () => actOrSay('research.edit', { status: statusSel.value }));
  const goalSel = el('select'); goalSel.setAttribute('aria-label', 'Objetivo al que sirve');
  goalSel.append(new Option('— Sin objetivo —', ''));
  for (const g of (await listRecords('growth-goal')).filter(g => g.status === 'activa' || g.id === r.goalId)) goalSel.append(new Option(g.title, g.id));
  goalSel.value = r.goalId || '';
  goalSel.addEventListener('change', () => actOrSay('research.edit', { goalId: goalSel.value }));
  const decide = el('button', 'Registrar decisión con esta evidencia', 'button primary'); decide.type = 'button';
  decide.addEventListener('click', () => hooks.createDecision(r).then(() => status('Decisión creada en «Decisiones y seguimiento».')).catch(e => status(e.message, true)));
  const del = el('button', 'Borrar investigación', 'button tertiary'); del.type = 'button';
  del.addEventListener('click', async () => {
    try {
      if (!(await confirmAndDelete(r, { what: 'la investigación', extra: 'Las decisiones creadas desde ella se conservan.' }))) return;
      select.value = ''; await render(); status('Investigación borrada. Queda anotado en el registro de acciones.');
    } catch (err) { status(err.message, true); }
  });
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
