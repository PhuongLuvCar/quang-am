import { MAX_LIBRARY, MAX_TEXT } from './core.mjs';

const EMPTY = { id: 'books', revision: 0, books: [] };
export const STORES = ['library', 'documents', 'progress', 'settings'];
let connection;

function database() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open('qa-personal-library', 1);
      request.onupgradeneeded = () => {
        for (const name of STORES) request.result.createObjectStore(name, { keyPath: 'id' });
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); connection = null; };
        db.onclose = () => { connection = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => { connection = null; throw error; });
  }
  return connection;
}

function result(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function completed(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error ?? new Error('Không thể hoàn tất giao dịch lưu trữ.'));
  });
}

async function get(store, id) {
  const db = await database();
  return result(db.transaction(store).objectStore(store).get(id));
}

export async function readLibrary() {
  return await get('library', 'books') ?? structuredClone(EMPTY);
}

export function getDocument(id) { return get('documents', id); }
export async function documentBytes(record) {
  if (record?.bytes instanceof Uint8Array) return record.bytes;
  if (record?.blob instanceof Blob) return new Uint8Array(await record.blob.arrayBuffer());
  throw new Error('Thiếu tệp gốc hoặc dữ liệu tệp đã hỏng.');
}
export function getPosition(id) { return get('progress', id); }
export async function getSettings() { return (await get('settings', 'reader'))?.value; }

export async function saveSettings(value) {
  const db = await database();
  const tx = db.transaction('settings', 'readwrite');
  const done = completed(tx);
  tx.objectStore('settings').put({ id: 'reader', value });
  return done;
}

export async function savePosition(bookId, position) {
  const db = await database();
  const storeId = bookId + '/' + position.kind + '/' + position.target;
  const tx = db.transaction('progress', 'readwrite');
  const done = completed(tx);
  const store = tx.objectStore('progress');
  for (const id of [storeId, bookId + '/resume']) {
    const request = store.get(id);
    request.onsuccess = () => {
      if (!request.result || request.result.updated <= position.updated) store.put({ ...position, id, bookId });
    };
  }
  return done;
}

export function storageTotals(books) {
  const documents = new Map();
  let text = 0;
  for (const book of books) {
    for (const document of book.documents) documents.set(document.id, document.size);
    for (const chapter of book.chapters) text += chapter.text.length;
  }
  return { bytes: [...documents.values()].reduce((sum, size) => sum + size, 0), text };
}

export async function saveLibrary({ previous, books, documents, progress = [], settings }) {
  const totals = storageTotals(books);
  if (totals.bytes > MAX_LIBRARY || totals.text > MAX_TEXT || books.length > 500 ||
      books.some(book => book.chapters.length > 10000 || book.documents.length > 2000)) {
    throw new Error('Thư viện vượt giới hạn 64 MiB tệp gốc, 12 triệu ký tự hoặc số mục hỗ trợ.');
  }
  let estimate;
  try { estimate = await navigator.storage?.estimate?.(); } catch {}
  const previousTotals = storageTotals(previous.books);
  const added = Math.max(0, totals.bytes - previousTotals.bytes) + Math.max(0, totals.text - previousTotals.text) * 2;
  if (added && estimate?.quota > 0 && estimate.quota - (estimate.usage ?? 0) < added) {
    throw new Error('Dung lượng trình duyệt báo còn trống không đủ để nhập dữ liệu.');
  }
  const db = await database();
  const tx = db.transaction(STORES, 'readwrite');
  const done = completed(tx);
  const library = tx.objectStore('library');
  const current = library.get('books');
  let stale = false;
  current.onsuccess = () => {
    if ((current.result?.revision ?? 0) !== previous.revision) {
      stale = true;
      tx.abort();
      return;
    }
    library.put({ id: 'books', revision: previous.revision + 1, books });
    const originals = tx.objectStore('documents');
    for (const document of documents) originals.put(document);
    const positions = tx.objectStore('progress');
    for (const position of progress) {
      const stored = positions.get(position.id);
      stored.onsuccess = () => {
        if (!stored.result || stored.result.updated < position.updated) positions.put(position);
      };
    }
    if (settings) {
      const preferences = tx.objectStore('settings');
      const stored = preferences.get('reader');
      stored.onsuccess = () => {
        if (!stored.result) preferences.put({ id: 'reader', value: settings });
      };
    }
  };
  try { await done; } catch (error) {
    if (stale) throw new Error('Thư viện vừa thay đổi ở tab khác. Hãy xem trước lại trước khi lưu.');
    throw error;
  }
}

export async function readBackup() {
  const db = await database();
  const tx = db.transaction(STORES);
  const [library, documents, progress, settings] = await Promise.all([
    result(tx.objectStore('library').get('books')), result(tx.objectStore('documents').getAll()),
    result(tx.objectStore('progress').getAll()), result(tx.objectStore('settings').get('reader'))
  ]);
  return { books: library?.books ?? [], documents, progress, settings: settings?.value };
}
