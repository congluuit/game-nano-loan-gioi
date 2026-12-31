import { describe, expect, it } from 'vitest';
import { validateLineup } from '@nxt/sim';
import {
  content, endlessChapter, endlessData, endlessFloor, endlessIdleBonus, endlessRewardRange, endlessSeasonAt, endlessSeasonRange, endlessText,
  itemOrder, releaseAt, releaseData, validateEndless
} from '../src';
import type { EndlessData } from '../src';

const DAY = 86_400_000;
const EPOCH = Date.parse(endlessData.epoch);
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe('endless.json', () => {
  it('hợp lệ, mùa 1 mở cùng chương 15', () => {
    expect(validateEndless(new Set(itemOrder))).toEqual([]);
    expect(EPOCH).toBe(releaseAt(releaseData, 'chapter', 15));
    expect(endlessText.climb.length).toBeGreaterThan(0);
    expect(endlessText.milestone.length).toBeGreaterThan(0);
  });

  it('validateEndless bắt lỗi số liệu', () => {
    const d: EndlessData = clone(endlessData);
    d.days = 10; d.chapters = [99]; d.enemy.powerGrowth = 0; d.idle.cap = 0.9; d.reward[0]!.item = 'khong_co';
    expect(validateEndless(new Set(itemOrder), d)).toHaveLength(5);
  });
});

describe('mùa', () => {
  it('trước epoch là mùa 0, mỗi mùa 28 ngày nối liền nhau', () => {
    expect(endlessSeasonAt(EPOCH - 1)).toBe(0);
    expect(endlessSeasonAt(EPOCH)).toBe(1);
    expect(endlessSeasonAt(EPOCH + 28 * DAY - 1)).toBe(1);
    expect(endlessSeasonAt(EPOCH + 28 * DAY)).toBe(2);
    for (const n of [0, 1, 2, 7]) expect(endlessSeasonRange(n).end).toBe(endlessSeasonRange(n + 1).start);
  });

  it('hồ địch xoay theo chương, hết vòng thì quay lại', () => {
    const ids = [1, 2, 3, 4, 5, 6].map(n => endlessChapter(n).id);
    expect(ids).toEqual([15, 11, 12, 13, 14, 15]);
  });
});

describe('tầng', () => {
  it('năm mùa, 120 tầng: đội địch hợp lệ, tất định, tầng mốc có boss, lực tăng 2,5% mỗi tầng', () => {
    for (let season = 1; season <= 5; season++) {
      let prev = 0;
      for (let f = 1; f <= 120; f++) {
        const d = endlessFloor(season, f)!;
        const at = `mùa ${season} tầng ${f}`;
        expect(validateLineup(d.team.units, content), at).toEqual([]);
        expect(d.team.units.filter(u => u.boss).length, at).toBe(f % 10 === 0 ? 1 : 0);
        if (!d.boss) {
          const base = endlessData.enemy.points[0]!.power * 1.025 ** (f - 1);
          expect(Math.abs(d.power / base - 1), at).toBeLessThan(0.02);
          expect(d.power, at).toBeGreaterThan(prev);
          prev = d.power;
        }
      }
    }
    expect(endlessFloor(2, 37)).toEqual(endlessFloor(2, 37));
    expect(endlessFloor(2, 37)!.team).not.toEqual(endlessFloor(3, 37)!.team);
  });

  it('tầng hay mùa không hợp lệ thì null', () => {
    for (const [s, f] of [[0, 1], [1, 0], [1, 1.5], [-1, 3]] as const) expect(endlessFloor(s, f)).toBeNull();
  });

  it('thưởng gộp bằng tổng thưởng từng tầng; tầng mốc hơn tầng thường', () => {
    const sum: Record<string, number> = {};
    for (let f = 5; f <= 52; f++) for (const r of endlessFloor(1, f)!.reward) sum[r.item] = (sum[r.item] ?? 0) + r.qty;
    expect(Object.fromEntries(endlessRewardRange(5, 52).map(r => [r.item, r.qty]))).toEqual(sum);
    expect(endlessFloor(1, 10)!.reward.some(r => r.item === 'kimcuong')).toBe(true);
    expect(endlessFloor(1, 11)!.reward.some(r => r.item === 'kimcuong')).toBe(false);
  });

  it('treo máy cộng 2% mỗi 10 tầng, tối đa 20%', () => {
    expect([0, 9, 10, 29, 100, 500].map(f => Math.round(endlessIdleBonus(f) * 100))).toEqual([0, 0, 2, 4, 20, 20]);
  });
});
