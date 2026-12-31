// Số liệu Người chơi ảo: virtual.json hợp lệ, mức theo ngày tăng dần, validateVirtual bắt lỗi.
import { describe, expect, it } from 'vitest';
import { progression, validateVirtual, virtualData, virtualLevelOf } from '../src';
import type { VirtualData } from '../src';

const clone = (): VirtualData => JSON.parse(JSON.stringify(virtualData));

describe('virtual.json', () => {
  it('validateVirtual sạch', () => {
    expect(validateVirtual()).toEqual([]);
  });

  it('mức tăng dần theo ngày: ải, cấp, roster, SSR không giảm', () => {
    const ls = virtualData.levels;
    for (let i = 1; i < ls.length; i++) {
      const a = ls[i - 1]!, b = ls[i]!;
      expect(b.stage).toBeGreaterThanOrEqual(a.stage);
      expect(b.level).toBeGreaterThan(a.level);
      expect(b.roster).toBeGreaterThanOrEqual(a.roster);
      expect(b.owned?.SSR ?? 1).toBeGreaterThanOrEqual(a.owned?.SSR ?? 1);
      expect(b.star.SSR ?? progression.starStart.SSR).toBeGreaterThanOrEqual(a.star.SSR ?? progression.starStart.SSR);
    }
  });

  it('UR chỉ ở mức có star.UR', () => {
    for (const l of virtualData.levels) if ((l.owned?.UR ?? 0) > 0) expect(l.star.UR).toBeDefined();
  });

  it('virtualLevelOf lấy mức gần nhất không vượt ngày', () => {
    expect(virtualLevelOf(0).day).toBe(virtualData.levels[0]!.day);
    expect(virtualLevelOf(1).day).toBe(1);
    expect(virtualLevelOf(10).day).toBe(7);
    expect(virtualLevelOf(30).day).toBe(30);
    expect(virtualLevelOf(999).day).toBe(virtualData.levels[virtualData.levels.length - 1]!.day);
  });

  it('validateVirtual bắt dữ liệu hỏng', () => {
    const d = clone();
    d.levels[1]!.awakened = { SR: true };
    d.levels[2]!.level = 999;
    d.levels[3]!.gear = { tier: 99, rarity: 'rare', plus: 99 };
    d.levels[4]!.owned = { SSR: 999 };
    d.levels[0]!.items = { khong_co: [5, 1] };
    d.levels[5]!.star = { SSR: 6, SR: 6 };
    const errs = validateVirtual(d);
    expect(errs.some(e => e.includes('thức tỉnh'))).toBe(true);
    expect(errs.some(e => e.includes('vượt trần'))).toBe(true);
    expect(errs.some(e => e.includes('bậc đồ'))).toBe(true);
    expect(errs.some(e => e.includes('cường hóa'))).toBe(true);
    expect(errs.some(e => e.includes('nhiều hơn roster'))).toBe(true);
    expect(errs.some(e => e.includes('khong_co'))).toBe(true);
    expect(errs.some(e => e.includes('thiếu star.UR'))).toBe(true);
  });

  it('validateVirtual bắt phó bản, Tinh Anh, Thăng UR, Siêu Việt sai luật', () => {
    const d = clone();
    d.levels[0]!.dungeons = { khong_co: 1, kho_bac: 99 };
    d.levels[1]!.elite = { won: 2, three: 5 };
    d.levels[2]!.ascend = 1;
    d.levels[3]!.transcend = 1;
    const errs = validateVirtual(d);
    expect(errs.some(e => e.includes('phó bản khong_co'))).toBe(true);
    expect(errs.some(e => e.includes('bậc phó bản kho_bac'))).toBe(true);
    expect(errs.some(e => e.includes('three'))).toBe(true);
    expect(errs.some(e => e.includes('Thăng UR cần'))).toBe(true);
    expect(errs.some(e => e.includes('Siêu Việt cần'))).toBe(true);
  });

  it('phó bản, Tinh Anh không giảm theo ngày', () => {
    const ls = virtualData.levels;
    for (let i = 1; i < ls.length; i++) {
      const a = ls[i - 1]!, b = ls[i]!;
      for (const [id, top] of Object.entries(a.dungeons ?? {})) expect(b.dungeons?.[id] ?? 0).toBeGreaterThanOrEqual(top);
      expect(b.elite?.won ?? 0).toBeGreaterThanOrEqual(a.elite?.won ?? 0);
      expect(b.ascend ?? 0).toBeGreaterThanOrEqual(a.ascend ?? 0);
    }
  });
});
