import { refsOf } from './ontology.js';

const DB_NAME = 'videoscope-local';
// v1: store "records" with indexes type/updatedAt. v2: multiEntry index "refs" (ontology links) with backfill.
export const DB_VERSION = 2;
let opening;

/** Adds the derived link index field. refs is never exported in backups (allowlisted fields). */
export const withRefs = record => ({ ...record, refs: refsOf(record) });

export function upgradeRecords(db, tx, oldVersion) {
  const store = db.objectStoreNames.contains('records') ? tx.objectStore('records') : db.createObjectStore('records', { keyPath: 'id' });
  if (!store.indexNames.contains('type')) store.createIndex('type', 'type', { unique: false });
  if (!store.indexNames.contains('updatedAt')) store.createIndex('updatedAt', 'updatedAt', { unique: false });
  if (!store.indexNames.contains('refs')) store.createIndex('refs', 'refs', { unique: false, multiEntry: true });
  if (oldVersion > 0 && oldVersion < 2) {
    // Backfill: compute refs for every existing record without touching updatedAt or any user field.
    const cursorRequest = store.openCursor();
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (!cursor) return;
      cursor.update(withRefs(cursor.value));
      cursor.continue();
    };
  }
}

export function openLocalDb() {
  if (!('indexedDB' in globalThis)) return Promise.reject(new Error('Este navegador no ofrece IndexedDB.'));
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = event => upgradeRecords(request.result, request.transaction, event.oldVersion);
    request.onsuccess = () => {
      const db = request.result;
      // A newer version opened in another tab: release this connection so its migration is not blocked.
      db.onversionchange = () => { db.close(); opening = null; };
      resolve(db);
    };
    request.onerror = () => { opening = null; reject(new Error('No se pudo abrir el almacenamiento local.')) };
    request.onblocked = () => { opening = null; reject(new Error('Cierra otras pestañas de VideoScope y vuelve a intentar.')) };
  });
  return opening;
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Falló la operación local.'));
    tx.onabort = () => reject(tx.error || new Error('Se canceló la operación local.'));
  });
}

let writeQueue = Promise.resolve();
/**
 * Runs read-modify-write sequences one after another, so two quick edits of the same object never
 * overwrite each other (lost update). Never call exclusive() from inside an exclusive task.
 */
export function exclusive(task) {
  const run = writeQueue.then(task, task);
  writeQueue = run.catch(() => {});
  return run;
}

export async function saveRecord(record) {
  const db = await openLocalDb();
  const tx = db.transaction('records', 'readwrite');
  tx.objectStore('records').put(withRefs({ ...record, updatedAt: new Date().toISOString() }));
  await transactionDone(tx);
  return record;
}

export async function listRecords(type) {
  const db = await openLocalDb();
  const tx = db.transaction('records', 'readonly');
  const request = tx.objectStore('records').index('type').getAll(type);
  const records = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await transactionDone(tx);
  return records.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

/** Reverse lookup: every stored object that links to target (an object id or a yt:… key). */
export async function listByRef(target) {
  const db = await openLocalDb();
  const tx = db.transaction('records', 'readonly');
  const request = tx.objectStore('records').index('refs').getAll(target);
  const records = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await transactionDone(tx);
  return records;
}

export async function listAllRecords() {
  const db = await openLocalDb();
  const tx = db.transaction('records', 'readonly');
  const request = tx.objectStore('records').getAll();
  const records = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await transactionDone(tx);
  return records.sort((a, b) => String(a.type).localeCompare(String(b.type)) || String(a.updatedAt).localeCompare(String(b.updatedAt)));
}

export async function replaceAllRecords(records) {
  if (!Array.isArray(records)) throw new TypeError('Los registros deben ser una lista validada.');
  const db = await openLocalDb();
  const tx = db.transaction('records', 'readwrite');
  const store = tx.objectStore('records');
  store.clear();
  for (const record of records) store.put(withRefs(record));
  await transactionDone(tx);
}

export async function deleteRecord(id) {
  const db = await openLocalDb();
  const tx = db.transaction('records', 'readwrite');
  tx.objectStore('records').delete(id);
  await transactionDone(tx);
}

export async function deleteRecordsByType(type) {
  const db = await openLocalDb();
  const tx = db.transaction('records', 'readwrite');
  const store = tx.objectStore('records');
  const request = store.index('type').openCursor(type);
  request.onsuccess = () => {
    const cursor = request.result;
    if (cursor) { cursor.delete(); cursor.continue(); }
  };
  await transactionDone(tx);
}
