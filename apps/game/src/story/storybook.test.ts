// Test sổ truyện (storybook.ts): chia mùa, chương, thứ tự cảnh, điều kiện mở, bản phát lại không mang cờ vé.
import { describe, expect, it } from 'vitest';
import { CHAPTER_SCENES } from './chapters';
import { NEWBIE_SCENES } from './newbie';
import { chapterTitle, latestOpen, replayScene, seasonOf, storyBook } from './storybook';

const OPTS = { stagesPerChapter: 30 };

describe('storyBook', () => {
  it('liệt kê mọi cảnh chương và cảnh người mới, chia mùa 1 và mùa 2', () => {
    const book = storyBook([], 0, OPTS);
    const count = book.flatMap(s => s.chapters).reduce((n, ch) => n + ch.scenes.length, 0);
    expect(count).toBe(CHAPTER_SCENES.length + NEWBIE_SCENES.length);
    expect(book.map(s => s.season)).toEqual([1, 2]);
    expect(book[0]!.chapters.map(c => c.chapter)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(book[1]!.chapters[0]!.chapter).toBe(11);
  });

  it('người mới tinh chưa mở cảnh nào', () => {
    const book = storyBook([], 0, OPTS);
    expect(book.flatMap(s => s.chapters).every(ch => ch.opened === 0)).toBe(true);
  });

  it('cảnh đã xem thì mở dù chưa qua ải', () => {
    const book = storyBook(['c1_intro'], 0, OPTS);
    const ch1 = book[0]!.chapters[0]!;
    expect(ch1.scenes.find(r => r.scene.id === 'c1_intro')).toMatchObject({ open: true, seen: true });
    expect(ch1.opened).toBe(1);
  });

  it('qua ải thì mở cảnh của ải đó và các ải trước, kể cả cảnh thua boss', () => {
    const book = storyBook([], 30, OPTS);
    const ch1 = book[0]!.chapters[0]!;
    expect(ch1.scenes.every(r => r.open)).toBe(true);
    expect(book[0]!.chapters[1]!.opened).toBe(0);
  });

  it('thứ tự trong chương: theo ải, trước trận rồi thua rồi sau trận, cảnh chương trước cảnh người mới', () => {
    const ch1 = storyBook([], 0, OPTS)[0]!.chapters[0]!;
    const ids = ch1.scenes.map(r => r.scene.id);
    expect(ids[0]).toBe('c1_intro');
    expect(ids[1]).toBe('c1_guest_join');
    expect(ids.indexOf('c1_summon_open')).toBeLessThan(ids.indexOf('c1_luu_bi_leave'));
    expect(ids.slice(-4)).toEqual(['c1_boss', 'c1_boss_lose', 'c1_boss_after', 'c1_outro']);
  });

  it('tên chương lấy từ cảnh mở đầu, bỏ tiền tố', () => {
    const ch1 = storyBook([], 0, OPTS)[0]!.chapters[0]!;
    expect(ch1.title).toBe('Tam Quốc gộp nhầm');
    expect(ch1.firstStage).toBe('1-1');
    expect(chapterTitle(undefined, 4)).toBe('Chương 4');
  });

  it('maxStage bỏ chương chưa ra', () => {
    const book = storyBook([], 0, { ...OPTS, maxStage: 300 });
    expect(book.map(s => s.season)).toEqual([1]);
  });

  it('seasonOf chia đúng mốc', () => {
    expect(seasonOf(1)).toBe(1);
    expect(seasonOf(10)).toBe(1);
    expect(seasonOf(11)).toBe(2);
    expect(seasonOf(15)).toBe(2);
  });

  it('bản phát lại bỏ cờ vé và cờ một lần, cảnh không tiêu đề được gắn tiêu đề', () => {
    const book = storyBook([], 30, OPTS);
    const ch1 = book[0]!.chapters[0]!;
    const outro = ch1.scenes.find(r => r.scene.id === 'c1_outro')!;
    const lose = ch1.scenes.find(r => r.scene.id === 'c1_boss_lose')!;
    expect(replayScene(outro, ch1).ticket).toBeUndefined();
    expect(replayScene(lose, ch1).once).toBeUndefined();
    expect(replayScene(lose, ch1).title).toBe('Chương 1. Thua boss');
    expect(replayScene(outro, ch1).lines).toBe(outro.scene.lines);
  });

  it('latestOpen trả cảnh mở xa nhất', () => {
    expect(latestOpen(storyBook([], 0, OPTS))).toBeNull();
    const last = latestOpen(storyBook([], 30, OPTS))!;
    expect(last.row.scene.id).toBe('c1_outro');
  });
});
