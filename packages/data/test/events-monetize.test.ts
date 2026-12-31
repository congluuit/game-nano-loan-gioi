// Dữ liệu sự kiện, gói nạp, VIP, pass hợp lệ; hàm thuần của monetize.ts.
import { describe, expect, it } from 'vitest';
import {
  eventsData, gacha, heroOrder, items, passData, passLevelOf, passSeasonAt, passSeasonRange, productData, shopData, validateEvents,
  validateMonetize, vipData, vipLevelOf, vipPerksOf
} from '../src';

const itemIds = Object.keys(items);

describe('sự kiện, gói nạp, VIP, pass', () => {
  it('validateEvents sạch', () => {
    expect(validateEvents(eventsData, itemIds, heroOrder, shopData.shops.map(s => s.id), gacha.banners.map(b => b.id))).toEqual([]);
  });
  it('validateMonetize sạch', () => {
    expect(validateMonetize(productData, vipData, passData, itemIds, heroOrder)).toEqual([]);
  });
  it('cấp VIP và quyền cộng dồn', () => {
    expect(vipLevelOf(0)).toBe(0);
    expect(vipLevelOf(vipData.levels[0]!.exp)).toBe(1);
    expect(vipPerksOf(0).speed2).toBe(false);
    const p5 = vipPerksOf(5);
    expect(p5.speed2 && p5.speed3 && p5.skip).toBe(true);
  });
  it('mùa và cấp pass', () => {
    const r1 = passSeasonRange(1);
    expect(passSeasonAt(r1.start - 1)).toBe(0);
    expect(passSeasonAt(r1.start)).toBe(1);
    expect(passSeasonAt(r1.end)).toBe(2);
    expect(passLevelOf(passData.expPerLevel * 3 + 5)).toBe(3);
    expect(passLevelOf(1e9)).toBe(passData.levels);
  });
});
