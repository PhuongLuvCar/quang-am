export const MiB = 1024 * 1024;
export const MAX_FILE = 32 * MiB;
export const MAX_LIBRARY = 64 * MiB;
export const MAX_TEXT = 12 * MiB;
export const MAX_BACKUP = 180 * MiB;
export const FORMATS = new Set(['txt', 'docx', 'epub', 'pdf']);

export function fold(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();
}

export async function hash(value) {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  const result = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(result)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export function cleanText(text) {
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\u0000/g, '').normalize('NFC').trim();
}

function numberOf(token) {
  if (/^\d+$/.test(token)) {
    const value = Number(token);
    return value > 0 && value <= 999999 ? value : null;
  }
  if (!/^(?=[MDCLXVI])M{0,4}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/i.test(token)) return null;
  const values = { I:1, V:5, X:10, L:50, C:100, D:500, M:1000 };
  const digits = [...token.toUpperCase()].map(letter => values[letter]);
  return digits.reduce((sum, n, i) => sum + (n < digits[i + 1] ? -n : n), 0);
}

function heading(line) {
  if (line.length > 180) return null;
  const match = /^(?:chương|hồi|chapter)\s*[:.#]?\s*(\d+|[ivxlcdm]+)(?=$|[\s:.,()\-–—])\s*([:.,\-–—]?)(.*)$/iu.exec(line.trim());
  if (!match) return null;
  const number = numberOf(match[1]);
  if (!number || (!match[2] && match[3].trim().split(/\s+/).length > 14)) return null;
  const tail = match[3].trim();
  const part = /(?:^|\s|\()(?:phần|part)\s*(\d+|[ivxlcdm]+)\b\)?/iu.exec(tail) ??
    /\(\s*(\d+)\s*\)\s*$/u.exec(tail);
  const title = line.trim();
  const baseTitle = part ? title.slice(0, title.length - tail.length + part.index).replace(/[\s:–—-]+$/u, '') : title;
  return { number, part: part ? numberOf(part[1]) : null, title, baseTitle };
}

export async function splitChapters(sections, document) {
  const chapters = [];
  const baseName = document.name.replace(/\.[^.]+$/, '');
  const fileHeading = heading(baseName.replace(/_/g, ' '));
  let sectionOrder = 0;
  let previousHeading = null;
  for (const section of sections) {
    const text = cleanText(section.text);
    if (!text) continue;
    const candidates = [];
    let current = null;
    let lines = [];
    function finish() {
      const body = lines.join('\n').trim();
      if (body) candidates.push({ ...current, text: body });
      lines = [];
    }
    for (const line of text.split('\n')) {
      const next = heading(line);
      const partOnly = /^(?:phần|part)\s*(\d+|[ivxlcdm]+)\s*$/iu.exec(line.trim());
      if (next) {
        finish();
        current = next;
      } else if (partOnly && (current?.number || (!lines.length && previousHeading?.number)) && numberOf(partOnly[1])) {
        if (lines.some(line => line.trim())) finish();
        const from = current ?? previousHeading;
        current = { ...from, part: numberOf(partOnly[1]), title: from.baseTitle + ' · ' + line.trim() };
      } else {
        lines.push(line);
      }
    }
    finish();
    previousHeading = current;
    for (const candidate of candidates) {
      const number = candidate.number ?? (candidates.length === 1 && sections.length === 1 ? fileHeading?.number : null) ?? null;
      const part = candidate.part ?? (number === fileHeading?.number ? fileHeading.part : null);
      const title = candidate.title ?? (number ? fileHeading?.title : null) ?? section.title ?? baseName;
      const digest = await hash(candidate.text.replace(/\s+/gu, ' ').trim());
      chapters.push({
        id: chapterId(number, part, digest), number, part, hash: digest,
        title: title.slice(0, 180), text: candidate.text, documentId: document.id, order: sectionOrder++
      });
    }
  }
  return chapters;
}

export function chapterId(number, part, digest) {
  return [number ?? '-', part ?? '-', digest].join(':');
}

export function mergeChapters(existing, incoming) {
  const byId = new Map(existing.map(chapter => [chapter.id, chapter]));
  let duplicates = 0;
  let added = 0;
  let order = existing.reduce((max, chapter) => Math.max(max, chapter.order), -1) + 1;
  for (const chapter of incoming) {
    if (byId.has(chapter.id)) duplicates++;
    else {
      byId.set(chapter.id, { ...chapter, order: order++ });
      added++;
    }
  }
  const chapters = [...byId.values()].sort((a, b) =>
    (a.number ?? Infinity) - (b.number ?? Infinity) || (a.part ?? 0) - (b.part ?? 0) || a.order - b.order);
  const groups = new Map();
  const numbers = new Set();
  const parts = new Map();
  for (const chapter of chapters) {
    if (chapter.number === null) continue;
    numbers.add(chapter.number);
    const key = chapter.part ? `${chapter.number} (phần ${chapter.part})` : String(chapter.number);
    groups.set(key, (groups.get(key) ?? 0) + 1);
    if (chapter.part) {
      if (!parts.has(chapter.number)) parts.set(chapter.number, new Set());
      parts.get(chapter.number).add(chapter.part);
    }
  }
  const gaps = [];
  let previous = 0;
  for (const number of numbers) {
    if (number > previous + 1) gaps.push(number === previous + 2 ? String(number - 1) : `${previous + 1}–${number - 1}`);
    previous = number;
  }
  const partGaps = [];
  for (const [number, entries] of parts) {
    let prior = 0;
    for (const part of entries) {
      if (part > prior + 1) partGaps.push(`${number} (phần ${prior + 1}${part > prior + 2 ? '–' + (part - 1) : ''})`);
      prior = part;
    }
  }
  return { chapters, added, duplicates, gaps, partGaps,
    conflicts: [...groups].filter(([, count]) => count > 1).map(([key]) => key) };
}

export function formatError(error) {
  if (error?.name === 'QuotaExceededError') return 'Thiết bị không đủ dung lượng. Dữ liệu đã lưu trước đó vẫn được giữ.';
  return error?.message || 'Không thể hoàn tất thao tác.';
}
