// Test phần thuần của trang phục ở client: giá gọn, skin trong phần thưởng, save giả của ?mockskin.
import { describe, expect, it } from 'vitest';
import { freshState, skinOf, skinOwned, skinsView } from '@nxt/core';
import { skinData } from '@nxt/data';
import { skinsFromReward } from './util';
import { mockSkinState } from './mockState';
import { priceShort } from './text';

describe('trang phục ở client', () => {
  it('giá gói gọn theo nghìn', () => {
    expect(priceShort(49000)).toBe('49K đ');
    expect(priceShort(99000)).toBe('99K đ');
    expect(priceShort(12500)).toMatch(/^12\.500 đ$/);
  });

  it('lấy id skin trong phần thưởng, bỏ vật phẩm khác, không trùng', () => {
    const items = skinData.skins.filter(s => s.item).map(s => s.item!);
    expect(items.length).toBeGreaterThan(0);
    const reward = [{ item: 'kimcuong', qty: 500 }, { item: items[0]!, qty: 1 }, { item: items[0]!, qty: 1 }];
    expect(skinsFromReward(reward)).toEqual([skinData.skins.find(s => s.item === items[0])!.id]);
    expect(skinsFromReward([{ item: 'vang', qty: 1 }])).toEqual([]);
  });

  it('mockskin=1: bốn tướng có skin, Lữ Bố đang mặc Chú Rể, Ông Đồ chưa mua, Phù Đổng có nhờ Thức Tỉnh', () => {
    const s = mockSkinState(freshState(0), '1');
    for (const id of ['lu_bo', 'gia_cat_luong', 'na_tra', 'thanh_giong']) expect(s.heroes[id]).toBeTruthy();
    expect(skinOf(s, 'lu_bo')).toBe('lu_bo_chu_re');
    expect(skinOwned(s, 'gia_cat_luong_ong_do')).toBe(false);
    expect(skinOwned(s, 'thanh_giong_thuc_tinh')).toBe(true);
    const rows = skinsView(s, 'gia_cat_luong');
    expect(rows[0]?.how).toBe('shop');
    expect(rows[0]?.price).toBeGreaterThan(0);
  });

  it('mockskin=all mặc đủ, none chưa có skin nào, unlock chưa mặc', () => {
    const all = mockSkinState(freshState(0), 'all');
    for (const d of skinData.skins) expect(skinOf(all, d.heroId)).toBe(d.id);
    const none = mockSkinState(freshState(0), 'none');
    for (const d of skinData.skins) expect(skinOwned(none, d.id)).toBe(false);
    expect(skinOf(mockSkinState(freshState(0), 'unlock'), 'lu_bo')).toBeUndefined();
  });
});
