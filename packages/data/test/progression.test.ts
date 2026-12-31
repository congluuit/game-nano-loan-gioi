import { describe, expect, it } from 'vitest';
import { heroOrder, heroText, heroTextOf, itemOrder, progression, validateProgression } from '../src';

describe('Tiến trình tướng (progression.json)', () => {
  it('hợp lệ và mọi vật phẩm trong chi phí, thưởng đều có trong items.json', () => {
    expect(validateProgression(progression, itemOrder)).toEqual([]);
  });
  it('khớp các mốc', () => {
    expect(progression.levelCapByStar[1]).toBe(40);
    expect(progression.levelCapByStar[10]).toBe(220);
    expect(progression.starMult[5]).toBe(1.6);
    expect(progression.breakthrough.every).toBe(20);
    expect(progression.awaken.star).toBe(5);
    expect(progression.reset.freePerWeek).toBe(2);
    expect(progression.universalMaxRate).toBe(0.5);
  });
  it('bậc UR: như SSR về sao, không Mảnh Vạn Năng, hồi Thiên Mệnh giảm 0,5 giây mỗi bậc', () => {
    expect(progression.starStart.UR).toBe(progression.starStart.SSR);
    expect(progression.starMax.UR).toBe(progression.starMax.SSR);
    expect(progression.unlockShards.UR).toBe(50);
    expect(progression.universalShard.UR).toBeUndefined();
    expect(progression.rarityMult.UR).toBeGreaterThanOrEqual(progression.rarityMult.SSR);
    expect(progression.transcendSkill?.urCut).toBe(0.5);
  });
  it('bắt lỗi khóa UR: có Mảnh Vạn Năng, urCut âm hay cắt hết hồi', () => {
    const bad = (over: Partial<typeof progression>) => validateProgression({ ...progression, ...over }, itemOrder);
    expect(bad({ universalShard: { ...progression.universalShard, UR: 'manh_ssr' } }).join()).toMatch(/universalShard UR/);
    expect(bad({ transcendSkill: { ...progression.transcendSkill!, urCut: -1 } }).join()).toMatch(/urCut/);
    expect(bad({ transcendSkill: { ...progression.transcendSkill!, urCut: 3 } }).join()).toMatch(/urCut/);
    expect(bad({ transcend: { ...progression.transcend, star: progression.starMax.UR + 1 } }).join()).toMatch(/transcend.star/);
  });
});

describe('Chữ tướng (text/heroes.vi.json)', () => {
  it('có mục cho mọi tướng, tiểu sử 3 câu', () => {
    for (const id of heroOrder) {
      expect(heroText[id], id).toBeDefined();
      expect(heroText[id]!.bio.length, id).toBe(3);
    }
    expect(heroTextOf('khong_co').bio).toEqual([]);
  });
});
