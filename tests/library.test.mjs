import test from 'node:test';
import assert from 'node:assert/strict';
import { splitChapters, mergeChapters, fold } from '../library/core.mjs';
import { parseFile } from '../library/formats.mjs';

const doc = { id: 'test-1', name: 'Truyện thử.txt' };
const sections = text => [{ text }];

test('Unicode, Roman chapters, numbered parts, order, and missing ranges', async () => {
  const chapters = await splitChapters(sections(
    'Chương IV: Bờ sông\nPhần 1\nGiọng nói.\nPhần 3\nTiếng gió.\nChương 1: Bờ sông\nViệt Nam.'
  ), doc);
  const result = mergeChapters([], chapters);
  assert.deepEqual(result.chapters.map(chapter => [chapter.number, chapter.part]), [[1,null],[4,1],[4,3]]);
  assert.deepEqual(result.gaps, ['2–3']);
  assert.deepEqual(result.partGaps, ['4 (phần 2)']);
  assert.match(result.chapters[0].text, /Việt Nam/);
  assert.equal(fold('Đường sông'), 'duong song');
});

test('actual body and number distinguish duplicate text from same titles and conflicting copies', async () => {
  const initial = await splitChapters(sections('Chương 1: Có mưa\nCùng một nội dung.\nChương 2: Có mưa\nNội dung khác.'), doc);
  const added = await splitChapters(sections('Chương 1: Sửa tiêu đề\nCùng   một nội dung.\nChương 1: Có mưa\nNội dung mới.'), { ...doc,id:'test-2' });
  const result = mergeChapters(initial, added);
  assert.equal(result.duplicates, 1);
  assert.equal(result.added, 1);
  assert.deepEqual(result.conflicts, ['1']);
  assert.equal(result.chapters.length, 3);
  assert.equal(result.chapters[0].id, initial[0].id);
});

test('numbered suffixes and a continuation in the next section keep their chapter number', async () => {
  const chapters = await splitChapters([
    { text: 'Chương 2: Mùa mưa (1)\nĐoạn đầu của truyện.' },
    { text: 'Phần 2\nĐoạn tiếp sau của truyện.' },
    { text: 'Chương 2: Mùa mưa (3)\nPhần thứ ba của truyện.' }
  ], doc);
  assert.deepEqual(chapters.map(chapter => [chapter.number, chapter.part]), [[2,1],[2,2],[2,3]]);
  assert.deepEqual(mergeChapters([], chapters).partGaps, []);
});

test('UTF-16 TXT, file repeat, and corrupt input are handled safely', async () => {
  const bytes = Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from('Chương 5: Mở đầu\r\nMột dòng tiếng Việt.', 'utf16le')]);
  const file = new File([bytes], 'Việt.txt');
  const parsed = await parseFile(file);
  assert.equal(parsed.chapters[0].number, 5);
  assert.equal(parsed.chapters[0].text, 'Một dòng tiếng Việt.');
  const seen = new Map([[parsed.document.id,parsed.document]]);
  assert.equal((await parseFile(file, seen)).duplicate, true);
  await assert.rejects(parseFile(new File(['!'], 'khong-hop-le.docx')));
});
