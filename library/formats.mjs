import { unzipSync } from '../vendor/fflate.mjs';
import { FORMATS, MAX_FILE, MAX_TEXT, MiB, cleanText, hash, splitChapters } from './core.mjs';

function decodeText(bytes, fallback = false) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (error) {
    if (fallback) return new TextDecoder('windows-1258').decode(bytes);
    throw error;
  }
}

function unpack(bytes, select) {
  let total = 0;
  let count = 0;
  return unzipSync(bytes, { filter: entry => {
    if (++count > 12000) throw new Error('Gói tài liệu có quá nhiều mục.');
    if (!select(entry.name)) return false;
    total += entry.originalSize;
    if (entry.originalSize > 12 * MiB || total > 48 * MiB) throw new Error('Dữ liệu giải nén vượt giới hạn an toàn.');
    return true;
  } });
}

function xml(bytes) {
  if (!bytes) throw new Error('Gói tài liệu thiếu tệp cần thiết.');
  const text = decodeText(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('Tài liệu XML chứa khai báo ngoài phạm vi hỗ trợ.');
  const parsed = new DOMParser().parseFromString(text, 'application/xml');
  if (parsed.getElementsByTagNameNS('*', 'parsererror').length) throw new Error('Cấu trúc XML không hợp lệ.');
  return parsed;
}

const nodes = (root, name) => [...root.getElementsByTagNameNS('*', name)];

function docx(bytes) {
  const files = unpack(bytes, name => name === 'word/document.xml');
  const tree = xml(files['word/document.xml']);
  const ns = tree.documentElement.namespaceURI;
  if (!['http://schemas.openxmlformats.org/wordprocessingml/2006/main',
        'http://purl.oclc.org/ooxml/wordprocessingml/main'].includes(ns)) throw new Error('Tệp không có nội dung DOCX hợp lệ.');
  function readRun(node) {
    if (node.namespaceURI !== ns) return '';
    if (node.localName === 't') return node.textContent;
    if (node.localName === 'tab') return '\t';
    if (['br','cr'].includes(node.localName)) return '\n';
    if (['del', 'instrText', 'p'].includes(node.localName)) return '';
    return [...node.children].map(readRun).join('');
  }
  const paragraphs = [...tree.getElementsByTagNameNS(ns, 'p')].filter(p => {
    for (let ancestor = p.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (ancestor.namespaceURI === ns && ['p','del'].includes(ancestor.localName)) return false;
    }
    return true;
  });
  return { sections: [{ text: paragraphs.map(p => [...p.children].map(readRun).join('')).join('\n\n') }] };
}

function archivePath(base, href) {
  try {
    const origin = 'https://epub.invalid/';
    const url = new URL(href, new URL(base, origin));
    if (url.origin !== 'https://epub.invalid' || url.search) return null;
    return decodeURIComponent(url.pathname.slice(1));
  } catch { return null; }
}

const OMIT = 'script, style, link, meta, base, iframe, object, embed, img, video, audio, source, svg, math, template, noscript, form, input, button, canvas, head, title, nav, [hidden], [aria-hidden="true"]';
const BLOCK = new Set(['address','article','aside','blockquote','div','dl','dt','dd','figure','figcaption','footer','header','h1','h2','h3','h4','h5','h6','hr','li','main','ol','p','pre','section','table','td','tr','ul']);
const BLOCK_SELECTOR = [...BLOCK].join(',');
function htmlSection(bytes) {
  const template = document.createElement('template');
  template.innerHTML = decodeText(bytes);
  for (const node of template.content.querySelectorAll(OMIT)) node.remove();
  const title = template.content.querySelector('h1,h2,h3')?.textContent.trim();
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  const pieces = [];
  let previous = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.localName === 'br') pieces.push('\n');
      if (BLOCK.has(node.localName)) pieces.push('\n\n');
    } else {
      const container = node.parentElement?.closest(BLOCK_SELECTOR);
      if (previous && container !== previous) pieces.push('\n\n');
      pieces.push(container?.localName === 'pre' ? node.data : node.data.replace(/\s+/gu, ' '));
      previous = container;
    }
  }
  return { title, text: pieces.join('').replace(/\n{3,}/g, '\n\n') };
}

function epub(bytes) {
  const files = unpack(bytes, name => !name.endsWith('/') && /\.(?:xml|opf|x?html?|htm)$/i.test(name));
  const container = xml(files['META-INF/container.xml']);
  const rootfile = nodes(container, 'rootfile')[0]?.getAttribute('full-path');
  const path = rootfile && archivePath('', rootfile);
  const packageFile = xml(files[path]);
  const manifest = new Map(nodes(packageFile, 'item').map(item => [
    item.getAttribute('id'), archivePath(path, item.getAttribute('href') ?? '')
  ]));
  const sections = [];
  let skipped = 0;
  for (const ref of nodes(packageFile, 'itemref')) {
    const name = manifest.get(ref.getAttribute('idref'));
    if (ref.getAttribute('linear') === 'no') continue;
    if (name && Object.hasOwn(files, name)) sections.push(htmlSection(files[name]));
    else skipped++;
  }
  if (!sections.length) throw new Error('EPUB không có phần văn bản đọc được trong mục lục.');
  return { sections, title: nodes(packageFile, 'title')[0]?.textContent.trim(),
    warning: skipped ? `Có ${skipped} mục EPUB thiếu hoặc không hỗ trợ.` : '' };
}

let pdfRuntime;
let pdfResources;
function pdfResource(path) {
  pdfResources ??= fetch(new URL('../vendor/pdf-resources.zip', import.meta.url)).then(async response => {
    if (!response.ok) throw new Error('Thiếu tài nguyên phông PDF.');
    return unzipSync(new Uint8Array(await response.arrayBuffer()));
  }).catch(error => { pdfResources = null; throw error; });
  return pdfResources.then(files => {
    if (!Object.hasOwn(files, path)) throw new Error('Tài nguyên PDF không hỗ trợ.');
    return files[path].slice();
  });
}

class CMapReader {
  async fetch({ name }) { return { cMapData: await pdfResource('cmaps/' + name + '.bcmap'), isCompressed: true }; }
}
class StandardFonts {
  fetch({ filename }) { return pdfResource('standard_fonts/' + filename); }
}

export async function openPdf(blob) {
  pdfRuntime ??= import('../vendor/pdf.min.mjs').catch(error => { pdfRuntime = null; throw error; });
  const pdfjs = await pdfRuntime;
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  const assets = new URL('../vendor/pdf-assets/', import.meta.url).href;
  const task = pdfjs.getDocument({
    data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false, enableXfa: false,
    useWorkerFetch: false, CMapReaderFactory: CMapReader, StandardFontDataFactory: StandardFonts,
    wasmUrl: assets, iccUrl: assets, maxImageSize: 25000000, canvasMaxAreaInBytes: 64 * MiB
  });
  try {
    return { pdf: await task.promise, close: () => task.destroy() };
  } catch (error) {
    await task.destroy().catch(() => {});
    if (error?.name === 'PasswordException') throw new Error('PDF được bảo vệ bằng mật khẩu. Hãy nhập bản đã mở khóa.');
    throw new Error('Không thể mở PDF. Tệp có thể bị hỏng hoặc dùng định dạng chưa hỗ trợ.');
  }
}

async function extractPdf(blob) {
  const handle = await openPdf(blob);
  const sections = [];
  let pagesWithoutText = 0;
  let extracted = 0;
  let partial = false;
  try {
    const count = Math.min(handle.pdf.numPages, 1500);
    for (let number = 1; number <= count; number++) {
      let text = '';
      try {
        const page = await handle.pdf.getPage(number);
        try {
          const content = await page.getTextContent();
          let lineY = null;
          for (const item of content.items) {
            if (typeof item.str !== 'string') continue;
            const y = item.transform[5];
            const newLine = lineY !== null && Math.abs(lineY - y) > Math.max(3, item.height * 0.55);
            if (newLine && !text.endsWith('\n')) text += '\n';
            text += item.str;
            if (item.hasEOL) text += '\n';
            lineY = y;
          }
        } finally { page.cleanup(); }
      } catch { partial = true; }
      const useful = text.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
      const bad = text.match(/[\uFFFD\uE000-\uF8FF]/gu)?.length ?? 0;
      if (useful < 8 || bad > useful / 8) pagesWithoutText++;
      else {
        extracted += text.length;
        if (extracted > MAX_TEXT) { partial = true; break; }
        sections.push(text.trim());
      }
    }
    const warning = !sections.length
      ? 'Không có lớp văn bản đáng tin cậy. Có thể đây là bản scan. Hãy đọc PDF nguyên bản.'
      : 'Văn bản PDF có thể sai thứ tự hoặc chia chương chưa chính xác. Có thể mở PDF nguyên bản để đối chiếu.' +
        (pagesWithoutText ? ` Có ${pagesWithoutText} trang không trích xuất được văn bản đáng tin cậy.` : '') +
        (partial || count < handle.pdf.numPages ? ' Chỉ trích xuất được một phần tài liệu.' : '');
    return { sections: sections.length ? [{ text: sections.join('\n\n') }] : [], pages: handle.pdf.numPages, warning };
  } finally { await handle.close(); }
}

export async function parseFile(file, seen = new Map()) {
  const format = file.name.split('.').pop()?.toLowerCase();
  if (!FORMATS.has(format)) throw new Error('Chọn tệp PDF, DOCX, EPUB hoặc TXT.');
  if (!file.size || file.size > MAX_FILE) throw new Error('Tệp phải có dung lượng từ 1 byte đến 32 MiB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const id = await hash(bytes);
  if (seen.has(id)) return { duplicate: true, document: seen.get(id), chapters: [] };
  const name = file.name.slice(0, 240);
  let result;
  if (format === 'txt') {
    const text = decodeText(bytes, true);
    const controls = text.match(/[\u0000-\u0008\u000E-\u001F]/g)?.length ?? 0;
    if (controls > 2 && controls > text.length / 100) throw new Error('TXT chứa dữ liệu nhị phân hoặc dùng bảng mã chưa hỗ trợ.');
    result = { sections: [{ text }] };
  }
  if (format === 'docx') result = docx(bytes);
  if (format === 'epub') result = epub(bytes);
  if (format === 'pdf') result = await extractPdf(file);
  if (result.sections.reduce((length, section) => length + section.text.length, 0) > MAX_TEXT) {
    throw new Error('Văn bản trích xuất vượt giới hạn của thư viện.');
  }
  const document = { id, name, format, size: file.size, pages: result.pages ?? 0, warning: result.warning ?? '',
    bytes };
  const chapters = await splitChapters(result.sections, document);
  if (!chapters.length && format !== 'pdf') throw new Error('Tệp không có nội dung văn bản đọc được.');
  return { document, chapters, title: result.title ? cleanText(result.title).slice(0, 150) : '' };
}
