const DB_NAME = 'videoscope-local';
const DB_VERSION = 1;
let opening;

export function openLocalDb() {
  if (!('indexedDB' in globalThis)) return Promise.reject(new Error('Este navegador no ofrece IndexedDB.'));
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('records')) {
        const store = db.createObjectStore('records', { keyPath: 'id' });
        store.createIndex('type', 'type', { unique: false });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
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

export async function saveRecord(record) {
  const db = await openLocalDb();
  const tx = db.transaction('records', 'readwrite');
  tx.objectStore('records').put({ ...record, updatedAt: new Date().toISOString() });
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
  for (const record of records) store.put(record);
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
