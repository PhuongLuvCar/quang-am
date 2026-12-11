import { formatError, MAX_LIBRARY, MAX_TEXT, mergeChapters, MiB } from './core.mjs';
import { getPosition, readLibrary, saveLibrary, storageTotals } from './db.mjs';
import { makeBackup, mergeBackup, parseBackup } from './backup.mjs';
import { parseFile } from './formats.mjs';
import { button, Reader } from './reader.mjs';

const e = id => document.getElementById(id);
const dialog = e('import-dialog');
const confirmButton = e('confirm-import');
const target = e('target-book');
const nameInput = e('new-book-name');
const reader = new Reader(message => {
  if (reader.dialog.open) reader.error(new Error(message));
  else status(message);
  if (!reader.dialog.open) refresh().catch(error => status(formatError(error)));
});
let operation = 0;
let pending;
let busy = false;
let library;
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('qa-personal-library') : null;

function status(message) { e('library-status').textContent = message; }

function item(text, tag = 'li') {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function numberText(number) { return new Intl.NumberFormat('vi-VN').format(number); }
function size(bytes) {
  const amount = bytes / MiB;
  return (amount > 999 ? (amount / 1024).toFixed(1) + ' GiB' : amount.toFixed(amount < 10 ? 1 : 0) + ' MiB').replace('.', ',');
}

async function showStorage() {
  try {
    if (!library) return;
    const { bytes } = storageTotals(library.books);
    let description = size(bytes) + ' tệp gốc';
    const estimate = await navigator.storage?.estimate?.();
    if (estimate?.quota) description += ' · còn khoảng ' + size(Math.max(0, estimate.quota - (estimate.usage ?? 0)));
    if (await navigator.storage?.persisted?.()) description += ' · lưu trữ bền vững';
    e('storage-status').textContent = description;
  } catch { e('storage-status').textContent = 'Trình duyệt chưa cung cấp thông tin dung lượng.'; }
}

async function refresh() {
  const loaded = await readLibrary();
  if (library && loaded.revision < library.revision) return;
  library = loaded;
  const shelf = document.createDocumentFragment();
  for (const book of library.books) {
    const card = document.createElement('article');
    card.className = 'book-card';
    const summary = `${numberText(book.chapters.length)} mục đọc · ${numberText(book.documents.length)} tài liệu`;
    card.append(item(book.name, 'h3'), item(summary, 'p'));
    const saved = await getPosition(book.id + '/resume');
    const chapter = book.chapters.find(chapter => saved?.kind === 'chapter' && chapter.id === saved.target);
    if (chapter) card.append(item(chapter.title + ' · ' + saved.percent + '%', 'p'));
    else if (saved?.kind === 'pdf') card.append(item('PDF · Trang ' + saved.page, 'p'));
    card.append(button(saved ? 'Đọc tiếp →' : 'Mở sách →', () => reader.open(book), 'btn btn-secondary'));
    shelf.append(card);
  }
  if (library !== loaded) return;
  if (!loaded.books.length) {
    const empty = item('Tủ sách đang trống. Chọn Nhập tài liệu để thêm PDF, DOCX, EPUB hoặc TXT.', 'p');
    empty.className = 'shelf-empty';
    shelf.append(empty);
  }
  e('books').replaceChildren(shelf);
  e('book-count').textContent = numberText(loaded.books.length) + ' sách';
  e('export-library').disabled = !loaded.books.length;
  showStorage();
}

function updateProgressCard() { refresh().catch(error => status(formatError(error))); }
reader.dialog.addEventListener('close', updateProgressCard);
channel?.addEventListener('message', updateProgressCard);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !reader.dialog.open) updateProgressCard();
});

function startPreview(title, importingDocuments) {
  pending = null;
  const generation = ++operation;
  confirmButton.disabled = true;
  e('import-title').textContent = title;
  e('import-message').textContent = 'Đang đọc tệp trên thiết bị…';
  e('import-items').replaceChildren();
  e('import-preview').replaceChildren();
  e('import-chapters').hidden = true;
  e('import-chapters').open = false;
  e('import-destination').hidden = !importingDocuments;
  if (!dialog.open) dialog.showModal();
  return generation;
}

function fillDestinations(books) {
  target.replaceChildren(new Option('Tạo sách mới', ''), ...books.map(book => new Option(book.name, book.id)));
  e('new-book-field').hidden = false;
}

function describePlan(plan, count) {
  const messages = [
    `${count} tài liệu mới · ${plan.added} mục đọc mới`,
    plan.duplicates ? `${plan.duplicates} mục trùng nội dung và số chương` : '',
    plan.gaps.length ? 'Chưa có chương ' + plan.gaps.slice(0, 20).join(', ') + (plan.gaps.length > 20 ? '…' : '') : '',
    plan.partGaps?.length ? 'Thiếu phần của chương ' + plan.partGaps.slice(0, 15).join(', ') : '',
    plan.conflicts.length ? 'Cùng số chương, khác nội dung: ' + plan.conflicts.slice(0, 20).join(', ') + '. Giữ tất cả để đối chiếu.' : ''
  ];
  return messages.filter(Boolean).join(' · ');
}

function updateDocumentPreview() {
  e('new-book-field').hidden = Boolean(target.value);
  if (pending?.kind !== 'documents') return;
  const existing = pending.library.books.find(book => book.id === target.value);
  const oldDocuments = new Set(existing?.documents.map(doc => doc.id));
  const additions = pending.files.filter(file => !oldDocuments.has(file.document.id));
  const merged = mergeChapters(existing?.chapters ?? [], pending.files.flatMap(file => file.chapters));
  const documents = additions.map(file => file.document);
  const book = {
    id: existing?.id ?? pending.newId,
    name: existing?.name ?? nameInput.value.trim(),
    chapters: merged.chapters,
    documents: [...existing?.documents ?? [], ...documents.map(({ bytes, ...metadata }) => metadata)]
  };
  pending.plan = { previous: pending.library,
    books: existing ? pending.library.books.map(value => value.id === book.id ? book : value) : [...pending.library.books, book],
    documents
  };
  const tooLarge = storageTotals(pending.plan.books);
  const over = tooLarge.bytes > MAX_LIBRARY || tooLarge.text > MAX_TEXT;
  confirmButton.disabled = busy || !book.name || !documents.length || over;
  e('import-message').textContent = describePlan(merged, documents.length) +
    (over ? '. Vượt giới hạn dung lượng thư viện.' : !documents.length ? '. Sách đã có các tệp này.' : '');
  e('import-items').replaceChildren(
    ...pending.errors.map(error => item(error)),
    ...pending.files.map(file => item(`${file.document.name} · ${file.chapters.length} mục` +
      (oldDocuments.has(file.document.id) ? ' · đã lưu' : '') + (file.document.warning ? ' · ' + file.document.warning : '')))
  );
  const preview = merged.chapters.slice(0, 300).map((chapter, index) => {
    const row = item(chapter.title);
    if (index < 6) row.append(item(chapter.text.slice(0, 180) + (chapter.text.length > 180 ? '…' : ''), 'p'));
    return row;
  });
  if (merged.chapters.length > preview.length) preview.push(item('Còn ' + (merged.chapters.length - preview.length) + ' mục trong sách.'));
  e('import-preview').replaceChildren(...preview);
  e('import-chapters').hidden = !preview.length;
}

async function importDocuments(files) {
  if (!files.length || busy) return;
  const generation = startPreview('Xem trước tài liệu', true);
  try {
    const snapshot = await readLibrary();
    if (generation !== operation) return;
    fillDestinations(snapshot.books);
    if (files.length > 150 || files.reduce((sum, file) => sum + file.size, 0) > MAX_LIBRARY) {
      throw new Error('Mỗi lượt nhập hỗ trợ tối đa 150 tệp và 64 MiB tổng dung lượng.');
    }
    const seen = new Map();
    const extracted = [];
    const errors = [];
    let text = 0;
    for (const file of files) {
      if (generation !== operation) return;
      e('import-message').textContent = 'Đang đọc ' + file.name + '…';
      try {
        const value = await parseFile(file, seen);
        if (generation !== operation) return;
        if (value.duplicate) errors.push(file.name + ' · Trùng tệp trong lượt nhập.');
        else {
          const addedText = value.chapters.reduce((sum, chapter) => sum + chapter.text.length, 0);
          if (text + addedText > MAX_TEXT) throw new Error('Lượt nhập vượt giới hạn văn bản. Hãy chọn ít tệp hơn.');
          text += addedText;
          extracted.push(value);
          seen.set(value.document.id, value.document);
        }
      } catch (error) { errors.push(file.name + ' · ' + formatError(error)); }
    }
    if (generation !== operation) return;
    if (!extracted.length) {
      e('import-items').replaceChildren(...errors.map(error => item(error)));
      throw new Error('Không có tài liệu đọc được trong lượt nhập.');
    }
    const proposedName = extracted[0].title || extracted[0].document.name.replace(/\.[^.]+$/, '');
    nameInput.value = proposedName.slice(0, 150);
    pending = { kind: 'documents', files: extracted, errors, library: snapshot, newId: crypto.randomUUID() };
    updateDocumentPreview();
  } catch (error) {
    if (generation === operation) e('import-message').textContent = formatError(error);
  }
}

async function importSavedLibrary(file) {
  if (!file || busy) return;
  const generation = startPreview('Xem trước bản sao lưu', false);
  try {
    const [snapshot, incoming] = await Promise.all([readLibrary(), parseBackup(file)]);
    if (generation !== operation) return;
    if (!incoming.books.length) throw new Error('Bản sao lưu không có sách.');
    const books = mergeBackup(snapshot.books, incoming.books);
    const totals = storageTotals(books);
    if (totals.bytes > MAX_LIBRARY || totals.text > MAX_TEXT) throw new Error('Dữ liệu sau khi gộp vượt dung lượng thư viện.');
    pending = { kind: 'backup', plan: { previous: snapshot, books, documents: incoming.documents,
      progress: incoming.progress, settings: incoming.settings } };
    e('import-message').textContent = 'Sẽ gộp ' + incoming.books.length +
      ' sách vào thư viện. Nội dung đang có được giữ và mỗi dấu trang dùng mốc mới hơn.';
    e('import-items').replaceChildren(...incoming.books.map(book => item(book.name + ' · ' + book.chapters.length + ' mục')));
    confirmButton.disabled = false;
  } catch (error) {
    if (generation === operation) e('import-message').textContent = formatError(error);
  }
}

async function confirmImport() {
  if (busy || !pending?.plan) return;
  busy = true;
  confirmButton.disabled = true;
  e('cancel-import').disabled = true;
  target.disabled = true;
  nameInput.disabled = true;
  e('import-message').textContent = 'Đang lưu trên thiết bị…';
  if (navigator.storage?.persist) navigator.storage.persist().then(showStorage).catch(() => {});
  try {
    await saveLibrary(pending.plan);
    pending = null;
    dialog.close();
    status('Đã lưu vào thư viện trên thiết bị này.');
    channel?.postMessage('library-updated');
    await refresh();
  } catch (error) {
    const message = formatError(error);
    if (dialog.open) e('import-message').textContent = message;
    else status(message);
  } finally {
    busy = false;
    confirmButton.disabled = !pending;
    e('cancel-import').disabled = false;
    target.disabled = false;
    nameInput.disabled = false;
  }
}

async function exportLibrary() {
  const control = e('export-library');
  control.disabled = true;
  try {
    const blob = await makeBackup();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'quang-am-thu-vien-' + new Date().toISOString().slice(0, 10) + '.zip';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    status('Đã tạo bản sao lưu thư viện. Hãy giữ tệp ở nơi riêng tư.');
  } catch (error) { status(formatError(error)); }
  finally { control.disabled = false; }
}

e('choose-files').addEventListener('click', () => e('document-files').click());
e('document-files').addEventListener('change', event => {
  const files = [...event.target.files];
  event.target.value = '';
  importDocuments(files);
});
e('choose-backup').addEventListener('click', () => e('backup-library').click());
e('backup-library').addEventListener('change', event => {
  const file = event.target.files[0];
  event.target.value = '';
  importSavedLibrary(file);
});
e('export-library').addEventListener('click', exportLibrary);
target.addEventListener('change', updateDocumentPreview);
nameInput.addEventListener('input', updateDocumentPreview);
confirmButton.addEventListener('click', confirmImport);
e('cancel-import').addEventListener('click', () => { if (!busy) dialog.close(); });
dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
dialog.addEventListener('close', () => { operation++; pending = null; });
refresh().catch(error => {
  status('Không thể mở bộ nhớ thư viện. ' + formatError(error));
  e('choose-files').disabled = true;
  e('choose-backup').disabled = true;
  e('export-library').disabled = true;
});
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
}
