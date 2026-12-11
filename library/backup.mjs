import { unzipSync, zipSync } from '../vendor/fflate.mjs';
import { chapterId, FORMATS, hash, MAX_BACKUP, MAX_FILE, MAX_LIBRARY, MAX_TEXT, mergeChapters, MiB } from './core.mjs';
import { documentBytes, readBackup, storageTotals } from './db.mjs';

const digestFormat = /^[a-f0-9]{64}$/;
const bookIdFormat = /^[a-f0-9-]{36}$/;
const asArray = (value, max) => {
  if (!Array.isArray(value) || value.length > max) throw new Error('Danh sách trong bản sao lưu không hợp lệ.');
  return value;
};
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const validText = (value, max) => typeof value === 'string' && value.length <= max;
const validDigest = value => typeof value === 'string' && digestFormat.test(value);
const badBackup = () => new Error('Bản sao lưu bị hỏng hoặc không đúng định dạng Tủ Đọc.');
export const DEFAULT_SETTINGS = { font: 'serif', size: 21, width: 660, line: 1.8, theme: 'paper' };

export function normalizeSettings(value) {
  if (!value || typeof value !== 'object') return { ...DEFAULT_SETTINGS };
  return {
    font: ['serif','sans','mono'].includes(value.font) ? value.font : DEFAULT_SETTINGS.font,
    size: integer(value.size, 16, 32) ? value.size : DEFAULT_SETTINGS.size,
    width: integer(value.width, 420, 900) ? value.width : DEFAULT_SETTINGS.width,
    line: Number.isFinite(value.line) && value.line >= 1.4 && value.line <= 2.4 ? value.line : DEFAULT_SETTINGS.line,
    theme: ['paper','light','dark'].includes(value.theme) ? value.theme : DEFAULT_SETTINGS.theme
  };
}

export async function makeBackup() {
  const snapshot = await readBackup();
  const files = {
    'library.json': new TextEncoder().encode(JSON.stringify({
      type: 'quang-am-library', version: 1, books: snapshot.books,
      progress: snapshot.progress, settings: snapshot.settings
    }))
  };
  for (const original of snapshot.documents) {
    files['documents/' + original.id] = await documentBytes(original);
  }
  return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' });
}

export async function parseBackup(file) {
  if (!file.size || file.size > MAX_BACKUP) throw new Error('Bản sao lưu vượt giới hạn 180 MiB hoặc bị rỗng.');
  let total = 0;
  let count = 0;
  let files;
  let data;
  try {
    files = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: entry => {
      if (++count > 4001) throw badBackup();
      if (entry.name !== 'library.json' && !/^documents\/[a-f0-9]{64}$/.test(entry.name)) return false;
      total += entry.originalSize;
      if (entry.originalSize > (entry.name === 'library.json' ? 112 * MiB : MAX_FILE) || total > MAX_BACKUP) throw badBackup();
      return true;
    } });
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(files['library.json']));
  } catch { throw badBackup(); }
  if (data?.type !== 'quang-am-library' || data.version !== 1) throw badBackup();
  const originals = new Map();
  const books = [];
  const bookIds = new Set();
  let chapterTextSize = 0;
  let documentSize = 0;
  for (const source of asArray(data.books, 500)) {
    if (!source || typeof source.id !== 'string' || !bookIdFormat.test(source.id) || bookIds.has(source.id) ||
        !validText(source.name, 150) || !source.name.trim()) throw badBackup();
    bookIds.add(source.id);
    const documents = [];
    const documentIds = new Set();
    for (const item of asArray(source.documents, 2000)) {
      if (!item || !validDigest(item.id) || documentIds.has(item.id) || !FORMATS.has(item.format) ||
          !validText(item.name, 240) || !validText(item.warning, 1000) || !integer(item.pages, 0, 100000) ||
          !integer(item.size, 1, MAX_FILE) || (item.format === 'pdf') !== (item.pages > 0)) throw badBackup();
      documentIds.add(item.id);
      const metadata = { id:item.id, format:item.format, name:item.name, warning:item.warning, pages:item.pages, size:item.size };
      if (!originals.has(item.id)) {
        documentSize += item.size;
        const bytes = files['documents/' + item.id];
        if (documentSize > MAX_LIBRARY || bytes?.length !== item.size || await hash(bytes) !== item.id) throw badBackup();
        originals.set(item.id, { ...metadata, bytes });
      } else if (originals.get(item.id).size !== item.size || originals.get(item.id).format !== item.format) throw badBackup();
      documents.push(metadata);
    }
    const chapters = [];
    const chapterIds = new Set();
    for (const item of asArray(source.chapters, 10000)) {
      if (!item || !validDigest(item.hash) || (item.number !== null && !integer(item.number, 1, 999999)) ||
          (item.part !== null && !integer(item.part, 1, 999999)) ||
          !documentIds.has(item.documentId) || !validText(item.title, 180) || !validText(item.text, MAX_TEXT) ||
          !item.text.trim() || !integer(item.order, 0, 1000000) ||
          item.id !== chapterId(item.number, item.part, item.hash) || chapterIds.has(item.id)) throw badBackup();
      chapterTextSize += item.text.length;
      if (chapterTextSize > MAX_TEXT || await hash(item.text.replace(/\s+/gu, ' ').trim()) !== item.hash) throw badBackup();
      chapterIds.add(item.id);
      chapters.push({ id:item.id, number:item.number, part:item.part, hash:item.hash, title:item.title,
        text:item.text, order:item.order, documentId:item.documentId });
    }
    if (!documents.length) throw badBackup();
    books.push({ id: source.id, name: source.name, documents, chapters: mergeChapters(chapters, []).chapters });
  }
  if (storageTotals(books).bytes > MAX_LIBRARY) throw badBackup();
  const byBook = new Map(books.map(book => [book.id, book]));
  const progress = [];
  const positions = new Set();
  for (const item of asArray(data.progress, 15000)) {
    const book = byBook.get(item?.bookId);
    if (!book || !integer(item.updated, 0, 8640000000000000) || !Number.isFinite(item.offset) ||
        item.offset < -1000 || item.offset > 100000 || !Number.isFinite(item.percent) || item.percent < 0 || item.percent > 100) throw badBackup();
    const ref = item.kind === 'chapter' ? book.chapters.find(chapter => chapter.id === item.target) :
      item.kind === 'pdf' ? book.documents.find(document => document.id === item.target && document.format === 'pdf') : null;
    const key = book.id + '/' + item.kind + '/' + item.target;
    if (!ref || (item.id !== key && item.id !== book.id + '/resume') || positions.has(item.id) ||
        (item.kind === 'chapter' ? !integer(item.character, 0, ref.text.length) : !integer(item.page, 1, ref.pages))) throw badBackup();
    positions.add(item.id);
    progress.push({ id:item.id, bookId:book.id, kind:item.kind, target:item.target, updated:item.updated,
      offset:item.offset, percent:item.percent, ...(item.kind === 'chapter' ? {character:item.character} : {page:item.page}) });
  }
  return { books, documents: [...originals.values()], progress,
    settings: data.settings ? normalizeSettings(data.settings) : undefined };
}

export function mergeBackup(current, incoming) {
  const books = new Map(current.map(book => [book.id, book]));
  for (const book of incoming) {
    const match = books.get(book.id);
    if (!match) books.set(book.id, book);
    else {
      const documents = new Map(book.documents.map(document => [document.id, document]));
      for (const document of match.documents) documents.set(document.id, document);
      books.set(book.id, { ...match, documents: [...documents.values()], chapters: mergeChapters(match.chapters, book.chapters).chapters });
    }
  }
  return [...books.values()];
}
