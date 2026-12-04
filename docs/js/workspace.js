// Every change here goes through the action layer (validated, audited); this module only reads directly.
import { listAllRecords, listRecords } from './db.js';
import { confirmAndDelete, perform } from './action-runner.js';
import { httpsUrl } from './actions.js';
import { loadFeedFile, loadFeedFromUrl } from './rss.js';
import { AUTHORIZED_FEEDS } from './feed-sources.js';
import { createOpml, parseOpmlFile } from './opml.js';
import { generateLocalText } from './local-ai.js';
import { createBackup, encryptBackup, passphraseProblem, readBackupFile } from './backup.js';

const $ = id => document.getElementById(id);
const dateLabel = value => value ? new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium' }).format(new Date(value)) : '';
const objectUrls = new WeakMap();
let feedItems = [];

export function normalizeNewsTitle(title) {
  return String(title || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function deduplicateNews(items) {
  const seen = new Set();
  return items.filter(item => {
    const key = normalizeNewsTitle(item.title);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function csvCell(value) {
  let text = String(value ?? '');
  if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function downloadText(fileName, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function externalLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

function renderRecordList(root, records, emptyMessage, onDelete) {
  for (const url of objectUrls.get(root) || []) URL.revokeObjectURL(url);
  const urls = new Set();
  objectUrls.set(root, urls);
  root.replaceChildren();
  if (!records.length) {
    const p = document.createElement('p');
    p.className = 'notes-empty';
    p.textContent = emptyMessage;
    root.append(p);
    return;
  }
  for (const record of records) {
    const article = document.createElement('article');
    article.className = 'note-item';
    const head = document.createElement('div');
    head.className = 'note-item-head';
    const title = document.createElement('h4');
    title.textContent = record.title;
    const controls = document.createElement('div');
    const time = document.createElement('time');
    time.textContent = dateLabel(record.updatedAt || record.createdAt);
    const remove = document.createElement('button');
    remove.className = 'note-delete';
    remove.type = 'button';
    remove.textContent = 'Eliminar';
    remove.setAttribute('aria-label', `Eliminar ${record.title}`);
    remove.addEventListener('click', () => onDelete(record));
    controls.append(time, remove);
    head.append(title, controls);
    article.append(head);
    if (record.projectName) {
      const project = document.createElement('p');
      project.textContent = `Proyecto: ${record.projectName}`;
      article.append(project);
    }
    if (record.blob instanceof Blob) {
      const download = document.createElement('a');
      const objectUrl = URL.createObjectURL(record.blob);
      urls.add(objectUrl);
      download.href = objectUrl;
      download.download = record.fileName || record.title;
      download.textContent = `Descargar documento · ${record.fileName || 'archivo local'}`;
      article.append(download);
    } else if (record.url) {
      const href = externalLink(record.url);
      if (href) {
        const link = document.createElement('a');
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = record.url;
        article.append(link);
      }
    }
    if (record.body) {
      const body = document.createElement('p');
      body.textContent = record.body;
      article.append(body);
    }
    root.append(article);
  }
}

function renderKanban(root, records, onDelete) {
  root.replaceChildren();
  if (!records.length) {
    const empty = document.createElement('p');
    empty.className = 'notes-empty';
    empty.textContent = 'Las ideas, guiones y tareas aparecerán aquí.';
    root.append(empty);
    return;
  }
  const board = document.createElement('div');
  board.className = 'kanban-board';
  const statuses = ['Idea', 'Investigación', 'Guion', 'Grabación', 'Edición', 'Revisión', 'Publicación'];
  for (const status of statuses) {
    const column = document.createElement('section');
    column.className = 'kanban-column';
    const heading = document.createElement('h4');
    heading.textContent = `${status} · ${records.filter(item => item.status === status).length}`;
    column.append(heading);
    for (const record of records.filter(item => item.status === status)) {
      const card = document.createElement('article');
      card.className = 'kanban-card';
      const title = document.createElement('h5');
      title.textContent = record.title;
      const type = document.createElement('span');
      type.className = 'kanban-type';
      type.textContent = record.kind || 'tarea';
      card.append(type, title);
      if (record.projectName) {
        const project = document.createElement('p');
        project.textContent = record.projectName;
        card.append(project);
      }
      if (record.dueDate) {
        const due = document.createElement('time');
        due.dateTime = record.dueDate;
        due.textContent = `Fecha prevista: ${dateLabel(`${record.dueDate}T12:00:00`)}`;
        card.append(due);
      }
      if (record.body) {
        const body = document.createElement('p');
        body.textContent = record.body;
        card.append(body);
      }
      const remove = document.createElement('button');
      remove.className = 'note-delete';
      remove.type = 'button';
      remove.textContent = 'Eliminar';
      remove.setAttribute('aria-label', `Eliminar ${record.title}`);
      remove.addEventListener('click', () => onDelete(record));
      card.append(remove);
      column.append(card);
    }
    board.append(column);
  }
  root.append(board);
}

/** Asks for confirmation, deletes through the sensitive action and refreshes; errors go to the given status line. */
async function removeRecord(record, what, statusId, refresh, extra = '') {
  try {
    if (!(await confirmAndDelete(record, { what, extra }))) return;
    $(statusId).textContent = 'Borrado. Queda anotado en el registro de acciones.';
    await refresh();
  } catch (error) { $(statusId).textContent = error.message; }
}

async function reloadWorkspace() {
  const [projects, items, sources, documents] = await Promise.all([
    listRecords('project'), listRecords('work-item'), listRecords('source'), listRecords('document')
  ]);
  renderRecordList($('projects-list'), projects, 'Crea un proyecto para empezar.', deleteProject);
  renderKanban($('work-list'), items, record => removeRecord(record, 'el elemento', 'workspace-status', reloadWorkspace));
  // The library lists bibliography and documents; news sources live in the newsroom directory.
  const library = [...documents, ...sources.filter(source => source.subtype !== 'news')].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  renderRecordList($('sources-list'), library, 'Añade libros, artículos, archivos y referencias de investigación.',
    record => removeRecord(record, record.type === 'document' ? 'el documento' : 'la referencia', 'source-status', reloadWorkspace));
  const select = $('work-project');
  const selected = select.value;
  select.replaceChildren(new Option('Sin proyecto', ''));
  for (const project of projects) select.add(new Option(project.title, project.id));
  if (projects.some(project => project.id === selected)) select.value = selected;
  for (const selectId of ['source-project', 'document-project']) {
    const projectSelect = $(selectId);
    const previous = projectSelect.value;
    projectSelect.replaceChildren(new Option('Sin proyecto', ''));
    for (const project of projects) projectSelect.add(new Option(project.title, project.id));
    if (projects.some(project => project.id === previous)) projectSelect.value = previous;
  }
  await refreshHomeOverview();
}

function deleteProject(project) {
  return removeRecord(project, 'el proyecto', 'workspace-status', async () => { await reloadWorkspace(); await reloadSources(); },
    'Sus ideas, tareas, referencias, documentos y fichas no se borran: quedan sin proyecto.');
}

function initStudio() {
  $('project-form').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await perform('project.create', { title: $('project-title').value, body: $('project-description').value });
      event.target.reset();
      $('workspace-status').textContent = 'Proyecto guardado en este dispositivo.';
      await reloadWorkspace();
    } catch (error) { $('workspace-status').textContent = error.message; }
  });
  $('work-form').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await perform('work-item.create', {
        title: $('work-title').value, body: $('work-body').value, kind: $('work-kind').value,
        status: $('work-status').value, dueDate: $('work-date').value, projectId: $('work-project').value
      });
      event.target.reset();
      $('workspace-status').textContent = 'Elemento de producción guardado localmente.';
      await reloadWorkspace();
    } catch (error) { $('workspace-status').textContent = error.message; }
  });
  $('source-form').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await perform('library-source.create', { title: $('source-title').value, url: $('source-url').value, body: $('source-note').value, projectId: $('source-project').value });
      event.target.reset();
      $('source-status').textContent = 'Referencia guardada en tu biblioteca local.';
      await reloadWorkspace();
    } catch (error) { $('source-status').textContent = error.message; }
  });
  $('document-form').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await perform('document.store', { title: $('document-title').value, file: $('document-file').files[0], projectId: $('document-project').value });
      event.target.reset();
      $('source-status').textContent = 'Documento almacenado solo en IndexedDB de este dispositivo.';
      await reloadWorkspace();
    } catch (error) { $('source-status').textContent = error.message; }
  });
}

function renderFeed(feed) {
  const source = { title: feed.title, category: 'Otra', country: '', language: '', url: '' };
  feedItems = deduplicateNews([...feedItems, ...feed.items.map(item => ({ ...item, sourceId: '', sourceName: source.title, category: source.category, country: source.country, language: source.language }))]);
  updateFeedFilterOptions();
  renderNews();
}

function renderSourceDirectory(sources) {
  const root = $('source-directory');
  root.replaceChildren();
  if (!sources.length) {
    const empty = document.createElement('p'); empty.className = 'notes-empty';
    empty.textContent = 'Agrega fuentes de noticias para construir el radar de TeleTreinta.'; root.append(empty); return;
  }
  for (const source of sources) {
    const row = document.createElement('article'); row.className = 'note-item';
    const title = document.createElement('h4'); title.textContent = source.title;
    const metadata = document.createElement('p'); metadata.textContent = [source.category, source.country, source.language, source.active === false ? 'Pausada' : 'Activa'].filter(Boolean).join(' · ');
    const url = document.createElement('p'); url.textContent = source.url;
    const project = document.createElement('p'); if (source.projectName) project.textContent = `Proyecto: ${source.projectName}`;
    const approved = AUTHORIZED_FEEDS.some(feed => feed.url === source.url);
    if (!approved) { const restriction = document.createElement('p'); restriction.textContent = 'Referencia local; lectura remota deshabilitada hasta revisar CSP y CORS. Puedes abrir el archivo descargado localmente.'; row.append(restriction); }
    const controls = document.createElement('div');
    const load = document.createElement('button'); load.className = 'button tertiary'; load.type = 'button'; load.textContent = 'Leer fuente';
    load.disabled = !approved || source.active === false;
    if (!approved) load.title = 'Dominio aún no incluido en la allowlist de CSP.';
    load.addEventListener('click', () => loadDirectorySource(source));
    const toggle = document.createElement('button'); toggle.className = 'button tertiary'; toggle.type = 'button'; toggle.textContent = source.active === false ? 'Activar' : 'Pausar';
    toggle.addEventListener('click', async () => {
      try { await perform('news-source.set-active', { id: source.id, active: source.active === false }); await reloadSources(); }
      catch (error) { $('feed-status').textContent = error.message; }
    });
    const remove = document.createElement('button'); remove.className = 'note-delete'; remove.type = 'button'; remove.textContent = 'Eliminar';
    remove.addEventListener('click', () => removeRecord(source, 'la fuente', 'feed-status', reloadSources));
    controls.append(load, toggle, remove); row.append(title, metadata, url); if (project.textContent) row.append(project); row.append(controls); root.append(row);
  }
}

function updateFeedFilterOptions() {
  for (const [id, property] of [['news-country', 'country'], ['news-language', 'language']]) {
    const select = $(id); const selected = select.value;
    const values = [...new Set(feedItems.map(item => item[property]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    select.replaceChildren(new Option('Todos', ''));
    for (const value of values) select.add(new Option(value, value));
    if (values.includes(selected)) select.value = selected;
  }
}

async function reloadSources() {
  const [sources, projects] = await Promise.all([listRecords('source'), listRecords('project')]);
  const directorySources = sources.filter(source => source.subtype === 'news');
  renderSourceDirectory(directorySources);
  const select = $('directory-project'); const chosen = select.value;
  select.replaceChildren(new Option('Sin proyecto', ''));
  for (const project of projects) select.add(new Option(project.title, project.id));
  if (projects.some(project => project.id === chosen)) select.value = chosen;
  const rundown = $('rundown-project'); const prev = rundown.value;
  rundown.replaceChildren(new Option('Todos los proyectos', ''));
  for (const project of projects) rundown.add(new Option(project.title, project.id));
  if (projects.some(project => project.id === prev)) rundown.value = prev;
  renderEditorialItems();
  await refreshHomeOverview();
}

async function refreshHomeOverview() {
  const [projects, sources, cards] = await Promise.all([listRecords('project'), listRecords('source'), listRecords('editorial-item')]);
  $('home-project-count').textContent = projects.length.toLocaleString('es-CO');
  $('home-project-names').textContent = projects.slice(0, 3).map(project => project.title).join(' · ') || 'Aún no hay proyectos';
  $('home-source-count').textContent = sources.filter(source => source.subtype === 'news').length.toLocaleString('es-CO');
  $('home-editorial-count').textContent = cards.length.toLocaleString('es-CO');
  $('home-selected-count').textContent = `Seleccionadas para emisión: ${cards.filter(card => card.selectedForEmission).length.toLocaleString('es-CO')}`;
}

async function loadDirectorySource(source) {
  if (!AUTHORIZED_FEEDS.some(feed => feed.url === source.url)) { $('feed-status').textContent = `${source.title}: dominio no autorizado para lectura remota. Importa el XML local o espera su revisión CSP/CORS.`; return; }
  $('feed-status').textContent = `Leyendo ${source.title}…`;
  try {
    const feed = await loadFeedFromUrl(source.url);
    const tagged = feed.items.map(item => ({ ...item, sourceId: source.id, sourceName: source.title, category: source.category, country: source.country, language: source.language, projectId: source.projectId, projectName: source.projectName }));
    feedItems = deduplicateNews([...feedItems, ...tagged]);
    updateFeedFilterOptions();
    renderNews();
    $('feed-status').textContent = `${tagged.length} entradas recibidas. Deduplicación exacta por título normalizado; los textos externos solo permanecen en esta sesión.`;
  } catch (error) { $('feed-status').textContent = `${source.title}: ${error.message}`; }
}

function renderNews() {
  const root = $('feed-results'); root.replaceChildren();
  const search = $('news-search').value.trim().toLocaleLowerCase('es'); const category = $('news-category').value;
  const country = $('news-country').value; const language = $('news-language').value;
  const filtered = feedItems.filter(item => (!category || item.category === category) && (!country || item.country === country) && (!language || item.language === language) && (!search || [item.title, item.description, item.sourceName].join(' ').toLocaleLowerCase('es').includes(search)));
  const heading = document.createElement('p'); heading.className = 'feed-heading'; heading.textContent = `${filtered.length} noticias · ${feedItems.length} entradas únicas recibidas en esta sesión`; root.append(heading);
  if (!filtered.length) { const empty = document.createElement('p'); empty.className = 'notes-empty'; empty.textContent = 'No hay noticias que coincidan con estos filtros. Lee una fuente activa.'; root.append(empty); return; }
  const savedPromise = listRecords('editorial-item');
  savedPromise.then(saved => {
    const savedKeys = new Set(saved.map(item => item.canonicalUrl));
    const isSaved = item => savedKeys.has(httpsUrl(item.link));
    for (const item of filtered) {
      const article = document.createElement('article'); article.className = 'feed-item';
      const heading = document.createElement('h3'); const link = document.createElement('a'); link.href = item.link; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = item.title; heading.append(link);
      const meta = document.createElement('p'); meta.textContent = [item.sourceName, item.category, item.country, item.language, item.published].filter(Boolean).join(' · ');
      const description = document.createElement('p'); description.textContent = item.description;
      const actions = document.createElement('div'); actions.className = 'news-actions';
      const save = document.createElement('button'); save.type = 'button'; save.className = 'button tertiary'; save.textContent = isSaved(item) ? 'Ya está en fichas' : 'Crear ficha editorial'; save.disabled = isSaved(item);
      save.addEventListener('click', () => createEditorialItem(item));
      actions.append(save); article.append(heading, meta); if (item.description) article.append(description); article.append(actions); root.append(article);
    }
  }).catch(error => { $('feed-status').textContent = error.message; });
}

async function createEditorialItem(item) {
  try {
    await perform('editorial-item.create', { title: item.title, canonicalUrl: item.link, sourceName: item.sourceName, category: item.category, country: item.country,
      language: item.language, published: item.published, projectId: item.projectId });
    $('editorial-status').textContent = 'Ficha editorial guardada con referencia y campos propios. No se copia el texto del artículo.';
    renderEditorialItems(); renderNews(); await refreshHomeOverview();
  } catch (error) { $('editorial-status').textContent = error.message; }
}

/** One field of an editorial card. The action re-reads the stored card, so quick successive edits never undo each other. */
async function updateEditorialItem(id, changes, after) {
  try { await perform('editorial-item.update', { id, ...changes }); if (after) await after(); }
  catch (error) { $('editorial-status').textContent = error.message; }
}

async function renderEditorialItems() {
  const root = $('editorial-items'); if (!root) return;
  root.replaceChildren();
  const records = await listRecords('editorial-item');
  const q = $('editorial-search').value.trim().toLocaleLowerCase('es'); const projectId = $('rundown-project').value;
  const filtered = records.filter(item => (!projectId || item.projectId === projectId) && (!q || [item.title, item.category, item.country, item.notes, item.sourceName].join(' ').toLocaleLowerCase('es').includes(q)));
  if (!filtered.length) { const empty = document.createElement('p'); empty.className = 'notes-empty'; empty.textContent = 'Crea fichas desde las noticias del radar.'; root.append(empty); return; }
  for (const item of filtered) {
    const card = document.createElement('article'); card.className = 'note-item editorial-card';
    const title = document.createElement('h4'); title.textContent = item.title;
    const anchor = document.createElement('a'); anchor.href = item.canonicalUrl; anchor.target = '_blank'; anchor.rel = 'noopener noreferrer'; anchor.textContent = `${item.sourceName || 'Fuente'} · Abrir original`;
    const meta = document.createElement('p'); meta.textContent = [item.category, item.country, item.language, item.projectName].filter(Boolean).join(' · ');
    const readLabel = document.createElement('label'); readLabel.className = 'ai-consent'; const read = document.createElement('input'); read.type = 'checkbox'; read.checked = item.readState === 'read'; readLabel.append(read, document.createTextNode(' Leída')); read.addEventListener('change', () => updateEditorialItem(item.id, { readState: read.checked ? 'read' : 'unread' }));
    const selectedLabel = document.createElement('label'); selectedLabel.className = 'ai-consent'; const selected = document.createElement('input'); selected.type = 'checkbox'; selected.checked = Boolean(item.selectedForEmission); selectedLabel.append(selected, document.createTextNode(' Incluir en emisión')); selected.addEventListener('change', () => updateEditorialItem(item.id, { selectedForEmission: selected.checked }, refreshHomeOverview));
    const note = document.createElement('label'); note.className = 'form-label'; note.textContent = 'Notas editoriales propias'; const textarea = document.createElement('textarea'); textarea.maxLength = 3000; textarea.rows = 2; textarea.value = item.notes || ''; textarea.addEventListener('change', () => updateEditorialItem(item.id, { notes: textarea.value })); note.append(textarea);
    const projectLabel = document.createElement('label'); projectLabel.className = 'form-label'; projectLabel.textContent = 'Proyecto'; const projectSelect = document.createElement('select'); projectSelect.append(new Option('Sin proyecto', '')); for (const project of await listRecords('project')) projectSelect.add(new Option(project.title, project.id)); projectSelect.value = item.projectId || ''; projectSelect.addEventListener('change', () => updateEditorialItem(item.id, { projectId: projectSelect.value })); projectLabel.append(projectSelect);
    const remove = document.createElement('button'); remove.className = 'note-delete'; remove.type = 'button'; remove.textContent = 'Eliminar ficha'; remove.addEventListener('click', () => removeRecord(item, 'la ficha', 'editorial-status', async () => { renderEditorialItems(); renderNews(); await refreshHomeOverview(); }));
    card.append(title, anchor, meta, readLabel, selectedLabel, note, projectLabel, remove); root.append(card);
  }
}

function initNewsroom() {
  $('source-directory-form').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await perform('news-source.create', { title: $('directory-name').value, url: $('directory-url').value, category: $('directory-category').value,
        country: $('directory-country').value, language: $('directory-language').value, projectId: $('directory-project').value });
      event.target.reset(); await reloadSources(); $('feed-status').textContent = 'Fuente guardada localmente.';
    } catch (error) { $('feed-status').textContent = error.message; }
  });
  $('add-elpais-feed').addEventListener('click', async () => {
    const pilot = AUTHORIZED_FEEDS[0];
    const sources = await listRecords('source');
    if (sources.some(source => source.subtype === 'news' && source.url === pilot.url)) { $('feed-status').textContent = 'EL PAÍS Colombia ya está en tu directorio.'; return; }
    try {
      await perform('news-source.create', { title: pilot.title, url: pilot.url, category: pilot.category, country: pilot.country, language: pilot.language });
      await reloadSources(); $('feed-status').textContent = 'Fuente piloto añadida solo a tu directorio local.';
    } catch (error) { $('feed-status').textContent = error.message; }
  });
  $('opml-import-button').addEventListener('click', () => $('opml-file').click());
  $('opml-file').addEventListener('change', async event => {
    try {
      const imported = await parseOpmlFile(event.target.files[0]);
      const { saved } = await perform('news-source.import', { sources: imported });
      await reloadSources();
      $('feed-status').textContent = `OPML importado: ${saved.length} fuentes nuevas guardadas localmente y pausadas. Solo ${AUTHORIZED_FEEDS.length} fuente remota cuenta con autorización CSP; las demás requieren revisión.`;
    } catch (error) { $('feed-status').textContent = error.message; }
    finally { event.target.value = ''; }
  });
  $('opml-export').addEventListener('click', async () => {
    try { downloadText('videoscope-fuentes.opml', createOpml((await listRecords('source')).filter(source => source.subtype === 'news')), 'text/xml;charset=utf-8'); $('feed-status').textContent = 'Directorio exportado a OPML.'; }
    catch (error) { $('feed-status').textContent = error.message; }
  });
  $('load-all-feeds').addEventListener('click', async () => { const active = (await listRecords('source')).filter(source => source.subtype === 'news' && source.active !== false); if (!active.length) { $('feed-status').textContent = 'No hay fuentes activas en el directorio.'; return; } for (const source of active) await loadDirectorySource(source); });
  $('news-search').addEventListener('input', renderNews); $('news-category').addEventListener('change', renderNews);
  for (const [selectId, property] of [['news-country', 'country'], ['news-language', 'language']]) {
    $(selectId).addEventListener('change', renderNews);
  }
  $('editorial-search').addEventListener('input', renderEditorialItems); $('rundown-project').addEventListener('change', renderEditorialItems);
  $('export-rundown').addEventListener('click', async () => {
    const selected = (await listRecords('editorial-item')).filter(item => item.selectedForEmission);
    const header = ['Orden', 'Titular', 'Fuente', 'Categoría', 'País', 'Idioma', 'URL', 'Proyecto', 'Notas propias'];
    const rows = selected.map((item, index) => [index + 1, item.title, item.sourceName, item.category, item.country, item.language, item.canonicalUrl, item.projectName, item.notes]);
    downloadText(`videoscope-escaleta-${new Date().toISOString().slice(0, 10)}.csv`, `\uFEFF${[header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n')}`, 'text/csv;charset=utf-8');
    $('editorial-status').textContent = `Escaleta exportada con ${selected.length} noticias seleccionadas.`;
  });
  $('export-editorial').addEventListener('click', async () => {
    const records = await listRecords('editorial-item');
    downloadText(`videoscope-fichas-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ format: 'videoscope-editorial-cards', version: 1, exportedAt: new Date().toISOString(), records }, null, 2), 'application/json');
    $('editorial-status').textContent = `Exportación JSON de ${records.length} fichas editoriales.`;
  });
}

function initFeeds() {
  const showError = error => { $('feed-status').textContent = error.message; };
  $('feed-url-form').addEventListener('submit', async event => {
    event.preventDefault();
    $('feed-status').textContent = 'Leyendo el feed…';
    try { const feed = await loadFeedFromUrl($('feed-url').value.trim()); renderFeed(feed); $('feed-status').textContent = `${feed.items.length} noticias recibidas. Los artículos permanecen solo en esta sesión.`; }
    catch (error) { showError(error); }
  });
  $('feed-file-form').addEventListener('submit', async event => {
    event.preventDefault();
    $('feed-status').textContent = 'Abriendo XML local…';
    try { const feed = await loadFeedFile($('feed-file').files[0]); renderFeed(feed); $('feed-status').textContent = `Archivo leído localmente: ${feed.items.length} noticias; no se ha subido a ningún servidor.`; }
    catch (error) { showError(error); }
  });
}

function initAi() {
  $('ai-provider').addEventListener('change', () => {
    $('ai-endpoint').value = $('ai-provider').value === 'ollama'
      ? 'http://localhost:11434/api/generate'
      : 'http://localhost:1234/v1/chat/completions';
  });
  $('ai-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!$('ai-consent').checked) {
      $('ai-status').textContent = 'Confirma que quieres enviar únicamente el texto de esta instrucción al modelo local.';
      return;
    }
    $('ai-consent').checked = false;
    $('ai-run').disabled = true;
    $('ai-status').textContent = 'Enviando instrucción al servicio local…';
    try {
      const output = await generateLocalText({
        provider: $('ai-provider').value, endpoint: $('ai-endpoint').value.trim(),
        model: $('ai-model').value.trim(), prompt: $('ai-prompt').value.trim()
      });
      $('ai-output').textContent = output;
      $('ai-status').textContent = 'Respuesta recibida del proveedor local; no se guardó.';
    } catch (error) { $('ai-status').textContent = error.message; }
    finally { $('ai-run').disabled = false; }
  });
}

function initNotes() {
  $('note-form').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await perform('observation.create', { title: $('note-topic').value, body: $('note-body').value });
      event.target.reset();
      $('note-status').textContent = 'Nota guardada en este dispositivo.';
      await reloadNotes();
    } catch (error) { $('note-status').textContent = error.message; }
  });
}

function download(text, fileName) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function initBackup() {
  const setEncrypt = () => {
    const on = $('backup-encrypt').checked;
    $('backup-encrypt-fields').hidden = !on;
    $('backup-export').textContent = on ? 'Descargar respaldo cifrado' : 'Descargar respaldo JSON';
    if (!on) { $('backup-pass').value = ''; $('backup-pass-confirm').value = ''; }
  };
  $('backup-encrypt').addEventListener('change', setEncrypt);
  $('backup-export-form').addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('backup-export');
    const encrypt = $('backup-encrypt').checked;
    const pass = $('backup-pass').value;
    if (encrypt) {
      const problem = passphraseProblem(pass, $('backup-pass-confirm').value);
      if (problem) { $('backup-status').textContent = problem; $('backup-pass').focus(); return; }
    }
    button.disabled = true;
    $('backup-status').textContent = encrypt ? 'Preparando y cifrando el respaldo…' : 'Preparando respaldo local…';
    try {
      const json = await createBackup(await listAllRecords());
      const day = new Date().toISOString().slice(0, 10);
      if (encrypt) download(await encryptBackup(json, pass), `videoscope-respaldo-${day}-cifrado.json`);
      else download(json, `videoscope-respaldo-${day}.json`);
      const contents = 'Incluye tus registros locales: estudio, notas, canales de referencia (ID y notas propias) e importaciones de YouTube Studio que guardaste. Excluye claves API y respuestas de consultas a la API de YouTube.';
      $('backup-status').textContent = encrypt
        ? `Respaldo cifrado descargado (AES-256-GCM, clave derivada de tu frase). Sin la frase no se puede abrir. ${contents}`
        : `Respaldo descargado. ${contents}`;
    } catch (error) { $('backup-status').textContent = error.message; }
    finally {
      // The passphrase lives only in these fields while the backup is prepared.
      $('backup-pass').value = ''; $('backup-pass-confirm').value = '';
      button.disabled = false;
    }
  });
  $('backup-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!$('backup-replace-confirm').checked) {
      $('backup-status').textContent = 'Confirma que quieres reemplazar los registros locales actuales.';
      return;
    }
    const button = $('backup-import');
    const pass = $('backup-import-pass').value;
    button.disabled = true;
    $('backup-status').textContent = pass ? 'Descifrando y validando el respaldo completo…' : 'Validando respaldo completo…';
    let restored = false;
    try {
      const { records, encrypted } = await readBackupFile($('backup-file').files[0], pass);
      $('backup-import-pass').value = '';
      if (!window.confirm(`Se reemplazarán todos los registros locales de VideoScope con ${records.length} registros del archivo. ¿Continuar?`)) {
        $('backup-status').textContent = 'Restauración cancelada; tus registros actuales siguen intactos.';
        return;
      }
      // The person confirmed twice (checkbox and dialog): that is the confirmation the sensitive action requires.
      await perform('backup.restore', { records }, { confirmed: true });
      restored = true;
      await Promise.all([reloadWorkspace(), reloadNotes(), reloadSources()]);
      // Other modules (reference channels, own analytics) refresh their views and drop in-memory caches.
      window.dispatchEvent(new CustomEvent('videoscope:records-replaced'));
      $('backup-form').reset();
      $('backup-status').textContent = `Respaldo ${encrypted ? 'cifrado ' : ''}restaurado: ${records.length} registros. Puede incluir tus importaciones de YouTube Studio; no contiene claves ni respuestas de la API.`;
    } catch (error) {
      // The restore is one transaction: until it commits, nothing local has changed.
      $('backup-status').textContent = restored ? `Respaldo restaurado, pero no se pudo actualizar la vista: ${error.message} Recarga la página.` : `${error.message} Tus registros actuales siguen intactos.`;
      $('backup-import-pass').value = '';
      if (error.code === 'passphrase-required' || /descifrar/.test(error.message)) $('backup-import-pass').focus();
    }
    finally { button.disabled = false; }
  });
}

async function reloadNotes() {
  const notes = await listRecords('editorial-note');
  renderRecordList($('notes'), notes, 'Aún no hay notas.', record => removeRecord(record, 'la nota', 'note-status', reloadNotes));
}

export async function initWorkspace() {
  initStudio();
  initFeeds();
  initNewsroom();
  initAi();
  initNotes();
  initBackup();
  window.addEventListener('videoscope:workspace-changed', () => reloadWorkspace().catch(console.error));
  try {
    await Promise.all([reloadWorkspace(), reloadNotes(), reloadSources()]);
    $('workspace-status').textContent = 'Almacenamiento local listo. Los datos se quedan en este navegador.';
  } catch (error) {
    $('workspace-status').textContent = `${error.message} Los módulos locales no están disponibles.`;
    $('source-status').textContent = error.message;
  }
}
