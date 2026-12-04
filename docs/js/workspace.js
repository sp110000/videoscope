import { deleteRecord, deleteRecordsByType, listAllRecords, listRecords, replaceAllRecords, saveRecord } from './db.js';
import { loadFeedFile, loadFeedFromUrl } from './rss.js';
import { AUTHORIZED_FEEDS } from './feed-sources.js';
import { createOpml, parseOpmlFile } from './opml.js';
import { generateLocalText } from './local-ai.js';
import { createBackup, parseBackupFile } from './backup.js';

const $ = id => document.getElementById(id);
const id = () => crypto.randomUUID();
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
    remove.addEventListener('click', () => onDelete(record.id));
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
      remove.addEventListener('click', () => onDelete(record.id));
      card.append(remove);
      column.append(card);
    }
    board.append(column);
  }
  root.append(board);
}

async function reloadWorkspace() {
  const [projects, items, sources, documents] = await Promise.all([
    listRecords('project'), listRecords('work-item'), listRecords('source'), listRecords('document')
  ]);
  renderRecordList($('projects-list'), projects, 'Crea un proyecto para empezar.', deleteProject);
  renderKanban($('work-list'), items, async recordId => {
    await deleteRecord(recordId);
    await reloadWorkspace();
  });
  renderRecordList($('sources-list'), [...documents, ...sources].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))), 'Añade libros, artículos, archivos y referencias de investigación.', async recordId => {
    await deleteRecord(recordId);
    await reloadWorkspace();
  });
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

async function deleteProject(projectId) {
  const related = await Promise.all(['work-item', 'source', 'document'].map(listRecords));
  await deleteRecord(projectId);
  const records = related.flat().filter(item => item.projectId === projectId);
  await Promise.all(records.map(item => saveRecord({ ...item, projectId: '', projectName: '' })));
  await reloadWorkspace();
}

function initStudio() {
  $('project-form').addEventListener('submit', async event => {
    event.preventDefault();
    const title = $('project-title').value.trim();
    if (!title) return;
    try {
      await saveRecord({ id: id(), type: 'project', title, body: $('project-description').value.trim(), createdAt: new Date().toISOString() });
      event.target.reset();
      $('workspace-status').textContent = 'Proyecto guardado en este dispositivo.';
      await reloadWorkspace();
    } catch (error) { $('workspace-status').textContent = error.message; }
  });
  $('work-form').addEventListener('submit', async event => {
    event.preventDefault();
    const title = $('work-title').value.trim();
    const body = $('work-body').value.trim();
    if (!title || !body) return;
    const projectId = $('work-project').value;
    const projects = await listRecords('project');
    const project = projects.find(item => item.id === projectId);
    try {
      await saveRecord({
        id: id(), type: 'work-item', kind: $('work-kind').value, title, body,
        status: $('work-status').value, dueDate: $('work-date').value,
        projectId: project?.id || '', projectName: project?.title || '', createdAt: new Date().toISOString()
      });
      event.target.reset();
      $('workspace-status').textContent = 'Elemento de producción guardado localmente.';
      await reloadWorkspace();
    } catch (error) { $('workspace-status').textContent = error.message; }
  });
  $('source-form').addEventListener('submit', async event => {
    event.preventDefault();
    const title = $('source-title').value.trim();
    const rawUrl = $('source-url').value.trim();
    const url = rawUrl ? externalLink(rawUrl) : '';
    if (!title || (rawUrl && !url)) {
      $('source-status').textContent = 'Indica un título y, si añades una URL, usa HTTPS sin credenciales.';
      return;
    }
    try {
      const project = (await listRecords('project')).find(item => item.id === $('source-project').value);
      await saveRecord({ id: id(), type: 'source', title, url, body: $('source-note').value.trim(), projectId: project?.id || '', projectName: project?.title || '', createdAt: new Date().toISOString() });
      event.target.reset();
      $('source-status').textContent = 'Referencia guardada en tu biblioteca local.';
      await reloadWorkspace();
    } catch (error) { $('source-status').textContent = error.message; }
  });
  $('document-form').addEventListener('submit', async event => {
    event.preventDefault();
    const file = $('document-file').files[0];
    const title = $('document-title').value.trim();
    if (!file || !title) return;
    if (file.size > 15 * 1024 * 1024) {
      $('source-status').textContent = 'El archivo supera el límite de 15 MB.';
      return;
    }
    try {
      const project = (await listRecords('project')).find(item => item.id === $('document-project').value);
      await saveRecord({
        id: id(), type: 'document', title, fileName: file.name,
        mimeType: file.type || 'application/octet-stream', blob: file,
        projectId: project?.id || '', projectName: project?.title || '',
        createdAt: new Date().toISOString()
      });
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
    toggle.addEventListener('click', async () => { await saveRecord({ ...source, active: source.active === false }); await reloadSources(); });
    const remove = document.createElement('button'); remove.className = 'note-delete'; remove.type = 'button'; remove.textContent = 'Eliminar';
    remove.addEventListener('click', async () => { await deleteRecord(source.id); await reloadSources(); });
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
    for (const item of filtered) {
      const article = document.createElement('article'); article.className = 'feed-item';
      const heading = document.createElement('h3'); const link = document.createElement('a'); link.href = item.link; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = item.title; heading.append(link);
      const meta = document.createElement('p'); meta.textContent = [item.sourceName, item.category, item.country, item.language, item.published].filter(Boolean).join(' · ');
      const description = document.createElement('p'); description.textContent = item.description;
      const actions = document.createElement('div'); actions.className = 'news-actions';
      const save = document.createElement('button'); save.type = 'button'; save.className = 'button tertiary'; save.textContent = savedKeys.has(item.link) ? 'Ya está en fichas' : 'Crear ficha editorial'; save.disabled = savedKeys.has(item.link);
      save.addEventListener('click', () => createEditorialItem(item));
      actions.append(save); article.append(heading, meta); if (item.description) article.append(description); article.append(actions); root.append(article);
    }
  }).catch(error => { $('feed-status').textContent = error.message; });
}

async function createEditorialItem(item) {
  const projects = await listRecords('project');
  const projectId = item.projectId || '';
  await saveRecord({ id: id(), type: 'editorial-item', title: item.title, canonicalUrl: item.link, sourceName: item.sourceName, category: item.category || '', country: item.country || '', language: item.language || '', published: item.published || '', projectId, projectName: projects.find(project => project.id === projectId)?.title || item.projectName || '', notes: '', selectedForEmission: false, readState: 'unread', createdAt: new Date().toISOString() });
  $('editorial-status').textContent = 'Ficha editorial guardada con referencia y campos propios. No se copia el texto del artículo.';
  renderEditorialItems(); renderNews(); await refreshHomeOverview();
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
    const readLabel = document.createElement('label'); readLabel.className = 'ai-consent'; const read = document.createElement('input'); read.type = 'checkbox'; read.checked = item.readState === 'read'; readLabel.append(read, document.createTextNode(' Leída')); read.addEventListener('change', async () => { await saveRecord({ ...item, readState: read.checked ? 'read' : 'unread' }); });
    const selectedLabel = document.createElement('label'); selectedLabel.className = 'ai-consent'; const selected = document.createElement('input'); selected.type = 'checkbox'; selected.checked = Boolean(item.selectedForEmission); selectedLabel.append(selected, document.createTextNode(' Incluir en emisión')); selected.addEventListener('change', async () => { await saveRecord({ ...item, selectedForEmission: selected.checked }); await refreshHomeOverview(); });
    const note = document.createElement('label'); note.className = 'form-label'; note.textContent = 'Notas editoriales propias'; const textarea = document.createElement('textarea'); textarea.maxLength = 3000; textarea.rows = 2; textarea.value = item.notes || ''; textarea.addEventListener('change', async () => { await saveRecord({ ...item, notes: textarea.value.trim() }); }); note.append(textarea);
    const projectLabel = document.createElement('label'); projectLabel.className = 'form-label'; projectLabel.textContent = 'Proyecto'; const projectSelect = document.createElement('select'); projectSelect.append(new Option('Sin proyecto', '')); for (const project of await listRecords('project')) projectSelect.add(new Option(project.title, project.id)); projectSelect.value = item.projectId || ''; projectSelect.addEventListener('change', async () => { const p = (await listRecords('project')).find(project => project.id === projectSelect.value); await saveRecord({ ...item, projectId: p?.id || '', projectName: p?.title || '' }); }); projectLabel.append(projectSelect);
    const remove = document.createElement('button'); remove.className = 'note-delete'; remove.type = 'button'; remove.textContent = 'Eliminar ficha'; remove.addEventListener('click', async () => { await deleteRecord(item.id); renderEditorialItems(); renderNews(); await refreshHomeOverview(); });
    card.append(title, anchor, meta, readLabel, selectedLabel, note, projectLabel, remove); root.append(card);
  }
}

function initNewsroom() {
  $('source-directory-form').addEventListener('submit', async event => {
    event.preventDefault(); const raw = $('directory-url').value.trim(); const url = externalLink(raw);
    if (!url || new URL(url).protocol !== 'https:') { $('feed-status').textContent = 'Usa una URL de feed HTTPS sin usuario ni contraseña.'; return; }
    const projects = await listRecords('project'); const project = projects.find(item => item.id === $('directory-project').value);
    try {
    await saveRecord({ id: id(), type: 'source', subtype: 'news', title: $('directory-name').value.trim(), url, category: $('directory-category').value, country: $('directory-country').value.trim(), language: $('directory-language').value.trim(), projectId: project?.id || '', projectName: project?.title || '', active: true, createdAt: new Date().toISOString() });
      event.target.reset(); await reloadSources(); $('feed-status').textContent = 'Fuente guardada localmente.';
    } catch (error) { $('feed-status').textContent = error.message; }
  });
  $('add-elpais-feed').addEventListener('click', async () => {
    const pilot = AUTHORIZED_FEEDS[0];
    const sources = await listRecords('source');
    if (sources.some(source => source.subtype === 'news' && source.url === pilot.url)) { $('feed-status').textContent = 'EL PAÍS Colombia ya está en tu directorio.'; return; }
    await saveRecord({ id: id(), type: 'source', subtype: 'news', title: pilot.title, url: pilot.url, category: pilot.category, country: pilot.country, language: pilot.language, active: true, createdAt: new Date().toISOString() });
    await reloadSources(); $('feed-status').textContent = 'Fuente piloto añadida solo a tu directorio local.';
  });
  $('opml-import-button').addEventListener('click', () => $('opml-file').click());
  $('opml-file').addEventListener('change', async event => {
    try {
      const imported = await parseOpmlFile(event.target.files[0]);
      const current = await listRecords('source'); const existing = new Set(current.map(source => source.url));
      const records = imported.filter(source => !existing.has(source.url)).map(source => ({ ...source, id: id(), type: 'source', subtype: 'news', createdAt: new Date().toISOString() }));
      await Promise.all(records.map(saveRecord)); await reloadSources();
      $('feed-status').textContent = `OPML importado: ${records.length} fuentes nuevas guardadas localmente y pausadas. Solo ${AUTHORIZED_FEEDS.length} fuente remota cuenta con autorización CSP; las demás requieren revisión.`;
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
    const title = $('note-topic').value.trim();
    const body = $('note-body').value.trim();
    if (!title || !body) return;
    try {
      await saveRecord({ id: id(), type: 'editorial-note', title, body, createdAt: new Date().toISOString() });
      event.target.reset();
      await reloadNotes();
    } catch (error) { $('workspace-status').textContent = error.message; }
  });
}

function initBackup() {
  $('backup-export').addEventListener('click', async () => {
    const button = $('backup-export');
    button.disabled = true;
    $('backup-status').textContent = 'Preparando respaldo local…';
    try {
      const json = await createBackup(await listAllRecords());
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `videoscope-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      $('backup-status').textContent = 'Respaldo descargado. Incluye tus registros locales: estudio, notas, canales de referencia (ID y notas propias) e importaciones de YouTube Studio que guardaste. Excluye claves API y respuestas de consultas a la API de YouTube.';
    } catch (error) { $('backup-status').textContent = error.message; }
    finally { button.disabled = false; }
  });
  $('backup-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!$('backup-replace-confirm').checked) {
      $('backup-status').textContent = 'Confirma que quieres reemplazar los registros locales actuales.';
      return;
    }
    const button = $('backup-import');
    button.disabled = true;
    $('backup-status').textContent = 'Validando respaldo completo…';
    try {
      const records = await parseBackupFile($('backup-file').files[0]);
      if (!window.confirm(`Se reemplazarán todos los registros locales de VideoScope con ${records.length} registros del archivo. ¿Continuar?`)) {
        $('backup-status').textContent = 'Restauración cancelada; tus registros actuales siguen intactos.';
        return;
      }
      await replaceAllRecords(records);
      await Promise.all([reloadWorkspace(), reloadNotes()]);
      // Other modules (reference channels, own analytics) refresh their views and drop in-memory caches.
      window.dispatchEvent(new CustomEvent('videoscope:records-replaced'));
      $('backup-form').reset();
      $('backup-status').textContent = `Respaldo restaurado: ${records.length} registros. Puede incluir tus importaciones de YouTube Studio; no contiene claves ni respuestas de la API.`;
    } catch (error) { $('backup-status').textContent = error.message; }
    finally { button.disabled = false; }
  });
}

async function reloadNotes() {
  const notes = await listRecords('editorial-note');
  renderRecordList($('notes'), notes, 'Aún no hay notas.', async recordId => {
    await deleteRecord(recordId);
    await reloadNotes();
  });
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
