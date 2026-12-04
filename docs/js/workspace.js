import { deleteRecord, listRecords, saveRecord } from './db.js';
import { loadFeedFile, loadFeedFromUrl } from './rss.js';
import { generateLocalText } from './local-ai.js';

const $ = id => document.getElementById(id);
const id = () => crypto.randomUUID();
const dateLabel = value => value ? new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium' }).format(new Date(value)) : '';
const objectUrls = new WeakMap();

function externalLink(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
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
      $('source-status').textContent = 'Indica un título y, si añades una URL, usa HTTP/HTTPS.';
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
  const root = $('feed-results');
  root.replaceChildren();
  const heading = document.createElement('p');
  heading.className = 'feed-heading';
  heading.textContent = `${feed.title} · ${feed.items.length} entradas leídas en memoria`;
  root.append(heading);
  if (!feed.items.length) {
    const empty = document.createElement('p');
    empty.textContent = 'El feed no contiene entradas legibles.';
    root.append(empty);
  }
  for (const item of feed.items) {
    const article = document.createElement('article');
    article.className = 'feed-item';
    const title = document.createElement('h3');
    const link = document.createElement('a');
    link.href = item.link;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = item.title;
    title.append(link);
    const meta = document.createElement('p');
    meta.textContent = [item.author, item.published].filter(Boolean).join(' · ');
    article.append(title, meta);
    if (item.description) {
      const description = document.createElement('p');
      description.textContent = item.description;
      article.append(description);
    }
    root.append(article);
  }
}

function initFeeds() {
  const showError = error => { $('feed-status').textContent = error.message; };
  $('feed-url-form').addEventListener('submit', async event => {
    event.preventDefault();
    $('feed-status').textContent = 'Leyendo el feed…';
    try { renderFeed(await loadFeedFromUrl($('feed-url').value.trim())); $('feed-status').textContent = 'Feed leído. Los resultados permanecen solo en esta sesión.'; }
    catch (error) { showError(error); }
  });
  $('feed-file-form').addEventListener('submit', async event => {
    event.preventDefault();
    $('feed-status').textContent = 'Abriendo XML local…';
    try { renderFeed(await loadFeedFile($('feed-file').files[0])); $('feed-status').textContent = 'Archivo leído localmente; no se ha subido a ningún servidor.'; }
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
  initAi();
  initNotes();
  try {
    await Promise.all([reloadWorkspace(), reloadNotes()]);
    $('workspace-status').textContent = 'Almacenamiento local listo. Los datos se quedan en este navegador.';
  } catch (error) {
    $('workspace-status').textContent = `${error.message} Los módulos locales no están disponibles.`;
    $('source-status').textContent = error.message;
  }
}
