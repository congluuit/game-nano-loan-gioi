// Tutorial v2 (tutorialGuides.ts): thứ tự bước, save cũ không bị dồn bước, nhảy cóc ải chỉ giữ bước của ải cao nhất, lời đúng luật
import { describe, expect, it } from 'vitest';
import { defaultContent, freshState } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { benchHeroes, GUIDE_INIT, GUIDES, guideProgress, guideReady, guidesToSkip, guideSeenId, pendingGuides } from './tutorialGuides';
import { isKnownSpeaker } from './speakers';

const content = defaultContent();
const NOW = Date.UTC(2026, 10, 4, 6);

function at(cleared: number, seen: string[] = [GUIDE_INIT]): PlayerState {
  const s = freshState(NOW);
  return { ...s, campaign: { ...s.campaign, cleared }, story: { ...s.story, seen, tutorialDone: true } };
}
const ids = (s: PlayerState) => pendingGuides(s, content).map(g => g.id);
/** Hai bước theo tình huống mở từ ải 0, chỉ hiện khi gặp tình huống. */
const SITUATIONAL = ['levelup', 'formation_new', 'counter'];
const byStage = (s: PlayerState) => ids(s).filter(id => !SITUATIONAL.includes(id));

describe('Tutorial v2', () => {
  it('mỗi tính năng mở thì có đúng bước của nó, theo thứ tự', () => {
    // Luồng người mới (dời mốc): Nhiệm vụ ải 3, Chiêu Mộ ải 4, Kho trang bị ải 10.
    expect(byStage(at(2))).toEqual([]);
    expect(byStage(at(3))).toEqual(['quests']);
    expect(byStage(at(4))).toEqual(['summon', 'quests']);
    expect(byStage(at(10))).toEqual(['summon', 'quests', 'equipment']);
    expect(byStage(at(15))).toEqual(['summon', 'quests', 'equipment', 'dungeons']);
    expect(byStage(at(15, [GUIDE_INIT, guideSeenId('summon'), guideSeenId('equipment')]))).toEqual(['quests', 'dungeons']);
    // Tinh Anh ải 30, Tháp ải 40, Đấu trường ải 75 (gợi ý mềm theo tình huống).
    expect(byStage(at(75, [GUIDE_INIT, ...['summon', 'quests', 'equipment', 'dungeons'].map(guideSeenId)]))).toEqual(['elite', 'tower', 'arena']);
    // Bước theo tình huống: levelup đứng đầu (thua là dạy ngay), formation_new ngay sau Chiêu Mộ.
    expect(ids(at(10))).toEqual(['levelup', 'summon', 'formation_new', 'quests', 'equipment', 'counter']);
  });

  it('save cũ chạy lần đầu: mọi bước đã mở đánh dấu đã xem, người mới ở ải 0 không mất bước nào', () => {
    expect(guidesToSkip(at(30, []), content, 30)).toEqual(['levelup', 'summon', 'formation_new', 'quests', 'equipment', 'elite', 'dungeons', 'counter']);
    expect(guidesToSkip(at(10, []), content, 10)).toEqual(['levelup', 'summon', 'formation_new', 'quests', 'equipment', 'counter']);
    expect(guidesToSkip(at(0, []), content, 0)).toEqual([]);
  });

  it('thắng từng ải không bỏ bước nào; nhảy cóc chỉ giữ bước của ải cao nhất trong các bước vừa mở', () => {
    expect(guidesToSkip(at(3), content, 2)).toEqual([]);
    expect(guidesToSkip(at(10), content, 0)).toEqual(['summon', 'quests']);
    expect(guidesToSkip(at(15), content, 9)).toEqual(['equipment']);
    // Bước cũ còn dở (chưa đủ điều kiện) không bị bỏ khi nhảy.
    expect(guidesToSkip(at(15), content, 10)).toEqual([]);
  });

  it('bước theo tình huống: người chơi lâu năm (qua mốc until) được đánh dấu xem, không bị dạy lại', () => {
    expect(guidesToSkip(at(39), content, 38)).toEqual([]);
    expect(guidesToSkip(at(40), content, 39)).toEqual(['levelup', 'formation_new']);
    expect(guidesToSkip(at(120), content, 120)).toEqual(['levelup', 'formation_new', 'elite', 'tower']);
  });

  it('levelup chỉ hiện sau một trận thua khi đội còn tướng lên cấp được; bộ đếm là tổng cấp', () => {
    const g = GUIDES.find(x => x.id === 'levelup')!;
    const s = at(6);
    expect(guideReady(g, s, content, NOW)).toBe(false);
    expect(guideReady(g, s, content, NOW, { lost: true })).toBe(true);
    const broke = { ...s, items: { ...s.items, vang: 0, kinhnghiem: 0 } };
    expect(guideReady(g, broke, content, NOW, { lost: true })).toBe(false);
    const up = { ...s, heroes: { ...s.heroes, vo_tong: { ...s.heroes['vo_tong']!, level: 5 } } };
    expect(guideProgress(g, up, content, NOW)).toBeGreaterThan(guideProgress(g, s, content, NOW));
    expect(guideReady(g, at(40), content, NOW, { lost: true })).toBe(false);
  });

  it('formation_new hiện khi có tướng chưa ra trận và đội còn chỗ; save mới (hai tướng đứng sẵn) thì không', () => {
    const g = GUIDES.find(x => x.id === 'formation_new')!;
    const s = at(10);
    expect(benchHeroes(s)).toEqual([]);
    expect(guideReady(g, s, content, NOW)).toBe(false);
    const got = { ...s, heroes: { ...s.heroes, lu_bo: { ...s.heroes['vo_tong']! } } };
    expect(benchHeroes(got)).toEqual(['lu_bo']);
    expect(guideReady(g, got, content, NOW)).toBe(true);
    const placed = { ...got, lineups: { ...got.lineups, campaign: [...got.lineups.campaign, { heroId: 'lu_bo', cell: 7 }] } };
    expect(guideReady(g, placed, content, NOW)).toBe(false);
    expect(guideProgress(g, placed, content, NOW)).toBeGreaterThan(guideProgress(g, got, content, NOW));
  });

  it('khắc hệ hiện từ khi qua ải 30 và đội có từ 3 người; bộ đếm là ải đã qua', () => {
    const g = GUIDES.find(x => x.id === 'counter')!;
    const three = (s: PlayerState) => ({ ...s, lineups: { ...s.lineups, campaign: [...s.lineups.campaign, { heroId: 'lu_bo', cell: 7 }] } });
    expect(guideReady(g, three(at(29)), content, NOW)).toBe(false);
    expect(guideReady(g, at(30), content, NOW)).toBe(false);
    expect(guideReady(g, three(at(30)), content, NOW)).toBe(true);
    expect(guideReady(g, three(at(150)), content, NOW)).toBe(false);
    expect(guideProgress(g, at(31), content, NOW)).toBeGreaterThan(guideProgress(g, at(30), content, NOW));
  });

  it('Tinh Anh, Tháp, Đấu trường: chỉ hiện khi chưa thử lần nào; bộ đếm tăng khi đánh', () => {
    const elite = GUIDES.find(g => g.id === 'elite')!;
    const tower = GUIDES.find(g => g.id === 'tower')!;
    const arena = GUIDES.find(g => g.id === 'arena')!;
    const s = at(80);
    expect(guideReady(tower, s, content, NOW)).toBe(true);
    const climbed = { ...s, tower: { ...s.tower, floor: 3 } };
    expect(guideReady(tower, climbed, content, NOW)).toBe(false);
    expect(guideProgress(tower, climbed, content, NOW)).toBeGreaterThan(guideProgress(tower, s, content, NOW));
    const starred = { ...s, campaign: { ...s.campaign, eliteStars: { '1-1': 2 } } };
    expect(guideReady(elite, starred, content, NOW)).toBe(false);
    expect(guideProgress(elite, starred, content, NOW)).toBeGreaterThan(guideProgress(elite, s, content, NOW));
    const fought = { ...s, arena: { ...s.arena, wins: 1 } };
    expect(guideReady(arena, fought, content, NOW)).toBe(false);
    expect(guideProgress(arena, fought, content, NOW)).toBeGreaterThan(guideProgress(arena, s, content, NOW));
    // Qua mốc until thì không dạy nữa.
    expect(guideReady(tower, at(120), content, NOW)).toBe(false);
  });

  it('mặc đồ chỉ hiện khi kho có món chưa ai mặc; bộ đếm tăng khi mặc', () => {
    const eq = GUIDES.find(g => g.id === 'equipment')!;
    const s = at(10);
    expect(guideReady(eq, s, content, NOW)).toBe(false);
    const bag = { ...s, equipment: { e1: { owner: null } } } as unknown as PlayerState;
    expect(guideReady(eq, bag, content, NOW)).toBe(true);
    const worn = { ...s, equipment: { e1: { owner: 'lu_bo' } } } as unknown as PlayerState;
    expect(guideProgress(eq, worn, content, NOW)).toBeGreaterThan(guideProgress(eq, bag, content, NOW));
  });

  it('lời đúng luật: người nói có thật, tối đa 72 ký tự, không gạch dài, không ba chấm', () => {
    for (const g of GUIDES) {
      for (const l of [...g.lines, ...g.after]) {
        expect(isKnownSpeaker(l.who), `${g.id}: ${l.who}`).toBe(true);
        expect(l.text.length, l.text).toBeLessThanOrEqual(72);
        expect(/--|–|—|\.\.\.|…/.test(l.text), l.text).toBe(false);
      }
      for (const t of [...g.home, ...g.targets]) expect((t.hint ?? '').length).toBeLessThanOrEqual(40);
    }
  });
});
