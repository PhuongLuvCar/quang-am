import { fold, formatError, mergeChapters } from './core.mjs';
import { documentBytes, getDocument, getPosition, getSettings, savePosition, saveSettings } from './db.mjs';
import { normalizeSettings } from './backup.mjs';
import { openPdf } from './formats.mjs';

const byId = id => document.getElementById(id);
const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
const FONT = { serif: 'Georgia, "Times New Roman", serif', sans: 'system-ui, sans-serif', mono: 'ui-monospace, monospace' };
const PARTS = /\S[\s\S]*?(?=\n[ \t]*\n|$)/g;

export function button(text, action, className = '') {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = className;
  node.textContent = text;
  node.addEventListener('click', action);
  return node;
}

function lineTop(block, offset) {
  const range = document.createRange();
  const length = block.node.length;
  const start = Math.max(0, Math.min(length - 1, offset));
  range.setStart(block.node, start);
  range.setEnd(block.node, start + 1);
  return range.getBoundingClientRect().top;
}

export class Reader {
  constructor(onError) {
    this.onError = onError;
    this.dialog = byId('reader-dialog');
    this.surface = byId('reader-surface');
    this.scroll = byId('reader-scroll');
    this.text = byId('reading-text');
    this.paper = byId('pdf-paper');
    this.toc = byId('reader-index');
    this.search = byId('chapter-search');
    this.settingsPanel = byId('reader-settings');
    this.settings = normalizeSettings();
    this.generation = 0;
    this.blocks = [];
    this.book = null;
    this.target = null;
    this.pdf = null;
    this.enabled = false;
    this.timer = 0;
    this.wire();
  }

  wire() {
    byId('close-reader').addEventListener('click', () => this.close());
    this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.close(); });
    byId('toggle-toc').addEventListener('click', () => {
      const open = this.toc.hidden;
      this.togglePanel(this.toc, 'toggle-toc', open);
      if (open) { this.renderIndex(); this.search.focus(); }
    });
    byId('toggle-settings').addEventListener('click', () => this.togglePanel(this.settingsPanel, 'toggle-settings', this.settingsPanel.hidden));
    this.search.addEventListener('input', () => {
      clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => this.renderIndex(), 170);
    });
    byId('toggle-fullscreen').addEventListener('click', () => this.fullscreen());
    document.addEventListener('fullscreenchange', () => this.updateFullscreen());
    byId('read-previous').addEventListener('click', () => this.move(-1));
    byId('read-next').addEventListener('click', () => this.move(1));
    for (const name of Object.keys(this.settings)) {
      byId('reader-' + name).addEventListener('change', () => this.changeSettings());
    }
    this.scroll.addEventListener('scroll', () => {
      if (!this.enabled) return;
      this.updateProgress();
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.save(), 160);
    }, { passive: true });
    window.addEventListener('pagehide', () => this.save());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.save();
    });
  }

  async open(book) {
    const generation = ++this.generation;
    try {
      const settings = await getSettings();
      if (generation !== this.generation) return;
      this.settings = normalizeSettings(settings);
      this.book = book;
      this.search.value = '';
      this.applySettings();
      byId('reader-book-name').textContent = book.name;
      byId('reader-gaps').textContent = this.gaps(book);
      this.dialog.showModal();
      const saved = await getPosition(book.id + '/resume');
      if (!this.dialog.open || generation !== this.generation) return;
      if (saved?.kind === 'chapter' && book.chapters.some(chapter => chapter.id === saved.target)) {
        await this.showChapter(saved.target, { position: saved });
      } else if (saved?.kind === 'pdf' && book.documents.some(doc => doc.id === saved.target && doc.pages)) {
        await this.showPdf(saved.target, saved.page, saved);
      } else if (book.chapters.length) await this.showChapter(book.chapters[0].id);
      else await this.showPdf(book.documents.find(doc => doc.pages)?.id, 1);
    } catch (error) { this.error(error); }
  }

  gaps(book) {
    const analysis = mergeChapters(book.chapters, []);
    return analysis.gaps.length ? 'Chưa có chương ' + analysis.gaps.slice(0, 20).join(', ') + (analysis.gaps.length > 20 ? '…' : '') : '';
  }

  snapshot() {
    if (!this.enabled || !this.target) return null;
    const total = Math.max(0, this.scroll.scrollHeight - this.scroll.clientHeight);
    const position = { ...this.target, updated: Date.now(), percent: total ? Math.round(this.scroll.scrollTop / total * 100) : 100 };
    position.percent = Math.max(0, Math.min(100, position.percent));
    if (position.kind === 'pdf') {
      position.offset = Math.max(0, this.scroll.scrollTop);
      return position;
    }
    const anchorY = this.scroll.getBoundingClientRect().top + 6;
    let low = 0;
    let high = this.blocks.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.blocks[middle].element.getBoundingClientRect().bottom < anchorY) low = middle + 1;
      else high = middle;
    }
    const block = this.blocks[Math.min(low, this.blocks.length - 1)];
    if (!block || this.scroll.scrollTop < 2) return { ...position, character: 0, offset: 0 };
    low = 0;
    high = block.node.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (lineTop(block, middle) < anchorY - 5) low = middle + 1;
      else high = middle;
    }
    return { ...position, character: block.start + low, offset: anchorY - lineTop(block, low) };
  }

  save() {
    clearTimeout(this.timer);
    const position = this.snapshot();
    if (position) return savePosition(this.book.id, position).catch(error => this.onError(formatError(error)));
  }

  restore(position) {
    this.scroll.scrollTop = 0;
    if (!position) return;
    if (position.kind === 'pdf') { this.scroll.scrollTop = position.offset; return; }
    if (!position.character && !position.offset) return;
    const block = this.blocks.find(item => item.start + item.node.length > position.character) ?? this.blocks.at(-1);
    if (block) this.scroll.scrollTop = lineTop(block, position.character - block.start) -
      this.scroll.getBoundingClientRect().top + position.offset - 6;
  }

  leaveTarget() {
    this.save();
    this.enabled = false;
    this.generation++;
    this.target = null;
    byId('reading-error').hidden = true;
    byId('read-previous').disabled = true;
    byId('read-next').disabled = true;
    byId('reading-progress').textContent = 'Đang mở…';
  }

  releasePdf() {
    if (!this.pdf) return;
    this.pdf.render?.cancel();
    this.pdf.handle.close().catch(() => {});
    this.pdf = null;
  }

  async showChapter(id, options = {}) {
    const chapter = this.book?.chapters.find(item => item.id === id);
    if (!chapter) return;
    this.leaveTarget();
    this.releasePdf();
    const generation = this.generation;
    const bookId = this.book.id;
    this.target = { kind: 'chapter', target: id };
    byId('reading-title').textContent = chapter.title;
    this.paper.hidden = true;
    this.paper.replaceChildren();
    this.text.hidden = false;
    const fragment = document.createDocumentFragment();
    this.blocks = [];
    for (const match of chapter.text.matchAll(PARTS)) {
      const element = document.createElement('p');
      const node = document.createTextNode(match[0]);
      element.append(node);
      fragment.append(element);
      this.blocks.push({ element, node, start: match.index });
    }
    this.text.replaceChildren(fragment);
    try {
      const position = options.character !== undefined
        ? { kind: 'chapter', character: options.character, offset: 5 }
        : options.position ?? await getPosition(bookId + '/chapter/' + id);
      await nextFrame();
      if (generation !== this.generation) return;
      this.restore(position);
      this.finishTarget();
    } catch (error) { if (generation === this.generation) this.error(error); }
  }

  async showPdf(id, requested, position) {
    if (!id) { this.error(new Error('Sách không có trang PDF đọc được.')); return; }
    this.leaveTarget();
    if (this.pdf?.id !== id) this.releasePdf();
    else this.pdf.render?.cancel();
    const generation = this.generation;
    const bookId = this.book.id;
    this.text.hidden = true;
    this.text.replaceChildren();
    this.paper.hidden = false;
    this.paper.replaceChildren();
    this.blocks = [];
    try {
      const metadata = this.book.documents.find(doc => doc.id === id);
      byId('reading-title').textContent = metadata.name;
      if (!this.pdf) {
        const source = await getDocument(id);
        const bytes = await documentBytes(source);
        const handle = await openPdf(new Blob([bytes], { type: 'application/pdf' }));
        if (generation !== this.generation) { await handle.close(); return; }
        this.pdf = { id, handle };
      }
      const saved = position ?? (!requested ? await getPosition(bookId + '/pdf/' + id) : null);
      if (generation !== this.generation) return;
      const count = this.pdf.handle.pdf.numPages;
      const number = Math.max(1, Math.min(count, requested ?? saved?.page ?? 1));
      const page = await this.pdf.handle.pdf.getPage(number);
      if (generation !== this.generation) return;
      this.target = { kind: 'pdf', target: id, page: number };
      const canvas = document.createElement('canvas');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `Trang ${number} trên ${count} của PDF`);
      this.paper.replaceChildren(canvas);
      const base = page.getViewport({ scale: 1 });
      const width = Math.max(280, Math.min(this.paper.clientWidth, 1000));
      const scale = Math.min(width * Math.min(devicePixelRatio || 1, 2) / base.width,
        Math.sqrt(6000000 / (base.width * base.height)), 4096 / base.width, 4096 / base.height);
      const viewport = page.getViewport({ scale });
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const task = page.render({ canvasContext: canvas.getContext('2d'), viewport, annotationMode: 0 });
      this.pdf.render = task;
      await task.promise;
      page.cleanup();
      if (generation !== this.generation) return;
      this.pdf.render = null;
      this.restore(saved?.page === number ? saved : null);
      this.finishTarget();
    } catch (error) {
      if (generation === this.generation) this.error(error);
    }
  }

  finishTarget() {
    this.enabled = true;
    this.updateProgress();
    if (!this.toc.hidden) this.renderIndex();
    this.save();
  }

  move(delta) {
    if (!this.target) return;
    if (this.target.kind === 'pdf') {
      const page = this.target.page + delta;
      if (page >= 1 && page <= this.pdf.handle.pdf.numPages) this.showPdf(this.target.target, page);
    } else {
      const index = this.book.chapters.findIndex(item => item.id === this.target.target) + delta;
      if (this.book.chapters[index]) this.showChapter(this.book.chapters[index].id);
    }
  }

  updateProgress() {
    if (!this.target) return;
    const isPdf = this.target.kind === 'pdf';
    const index = isPdf ? this.target.page : this.book.chapters.findIndex(chapter => chapter.id === this.target.target) + 1;
    const count = isPdf ? this.pdf.handle.pdf.numPages : this.book.chapters.length;
    const distance = this.scroll.scrollHeight - this.scroll.clientHeight;
    const percent = distance > 0 ? Math.round(Math.max(0, Math.min(1, this.scroll.scrollTop / distance)) * 100) : 100;
    byId('read-previous').disabled = index <= 1;
    byId('read-next').disabled = index >= count;
    byId('reading-progress').textContent = (isPdf ? 'Trang ' : 'Mục ') + index + '/' + count + (isPdf ? '' : ' · ' + percent + '%');
  }

  renderIndex() {
    if (!this.book) return;
    const query = fold(this.search.value.trim());
    const fragment = document.createDocumentFragment();
    let displayed = 0;
    let more = false;
    for (const chapter of this.book.chapters) {
      const titleMatch = !query || String(chapter.number ?? '') === query || fold(chapter.title).includes(query);
      const character = !titleMatch && query ? fold(chapter.text).indexOf(query) : -1;
      if (!titleMatch && character < 0) continue;
      if (displayed++ >= 250 && query) { more = true; break; }
      const item = button(chapter.title, () => {
        this.togglePanel(this.toc, 'toggle-toc', false);
        this.showChapter(chapter.id, character >= 0 ? { character } : {});
      });
      if (chapter.id === this.target?.target) item.setAttribute('aria-current', 'true');
      if (character >= 0) {
        const snippet = document.createElement('small');
        snippet.textContent = chapter.text.slice(Math.max(0, character - 18), character + 72);
        item.append(snippet);
      }
      fragment.append(item);
    }
    for (const doc of this.book.documents) {
      if (doc.format !== 'pdf' || (query && !fold(doc.name).includes(query))) continue;
      displayed++;
      const item = button('PDF nguyên bản · ' + doc.name, () => {
        this.togglePanel(this.toc, 'toggle-toc', false);
        this.showPdf(doc.id);
      });
      if (doc.id === this.target?.target) item.setAttribute('aria-current', 'true');
      fragment.append(item);
    }
    if (!displayed || more) {
      const message = document.createElement('p');
      message.className = 'reader-hint';
      message.textContent = more ? 'Đang hiện 250 kết quả. Hãy thu hẹp từ khóa.' : 'Không có mục phù hợp.';
      fragment.append(message);
    }
    byId('reader-toc').replaceChildren(fragment);
  }

  applySettings() {
    const settings = this.settings;
    this.dialog.dataset.theme = settings.theme;
    this.dialog.style.setProperty('--read-size', settings.size + 'px');
    this.dialog.style.setProperty('--read-width', settings.width + 'px');
    this.dialog.style.setProperty('--read-line-height', settings.line);
    this.dialog.style.setProperty('--read-font', FONT[settings.font]);
    for (const [key, value] of Object.entries(settings)) byId('reader-' + key).value = value;
  }

  changeSettings() {
    const position = this.snapshot();
    const updated = {};
    for (const key of Object.keys(this.settings)) {
      const box = byId('reader-' + key);
      updated[key] = box.type === 'range' ? Number(box.value) : box.value;
    }
    this.settings = normalizeSettings(updated);
    this.applySettings();
    this.restore(position);
    this.updateProgress();
    saveSettings(this.settings).catch(error => this.onError(formatError(error)));
  }

  togglePanel(panel, trigger, visible) {
    const position = this.snapshot();
    panel.hidden = !visible;
    byId(trigger).setAttribute('aria-expanded', String(visible));
    this.restore(position);
  }

  async fullscreen() {
    const position = this.snapshot();
    if (document.fullscreenElement === this.surface) await document.exitFullscreen().catch(() => {});
    else if (this.dialog.classList.contains('focus-reading')) this.dialog.classList.remove('focus-reading');
    else {
      try {
        if (!this.surface.requestFullscreen) throw new Error('Fullscreen unavailable');
        await this.surface.requestFullscreen();
      } catch {
        this.togglePanel(this.settingsPanel, 'toggle-settings', false);
        this.togglePanel(this.toc, 'toggle-toc', false);
        this.dialog.classList.add('focus-reading');
      }
    }
    this.updateFullscreen();
    this.restore(position);
  }

  updateFullscreen() {
    const active = document.fullscreenElement === this.surface || this.dialog.classList.contains('focus-reading');
    byId('toggle-fullscreen').setAttribute('aria-pressed', String(active));
    byId('toggle-fullscreen').textContent = active ? 'Thoát toàn màn hình' : 'Toàn màn hình';
  }

  error(error) {
    if (!this.dialog.open) { this.onError(formatError(error)); return; }
    const message = byId('reading-error');
    message.textContent = formatError(error);
    message.hidden = false;
    byId('reading-progress').textContent = '';
    this.togglePanel(this.toc, 'toggle-toc', true);
    this.renderIndex();
  }

  close() {
    this.leaveTarget();
    this.releasePdf();
    if (document.fullscreenElement === this.surface) document.exitFullscreen().catch(() => {});
    this.dialog.classList.remove('focus-reading');
    this.updateFullscreen();
    this.togglePanel(this.settingsPanel, 'toggle-settings', false);
    this.togglePanel(this.toc, 'toggle-toc', false);
    this.dialog.close();
    this.text.replaceChildren();
    this.paper.replaceChildren();
    this.book = null;
    this.blocks = [];
  }
}
