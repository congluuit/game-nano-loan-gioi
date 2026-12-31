import { describe, expect, it } from 'vitest';
import { BAR_ITEMS, chests, economy, heroOrder, itemIcon, items, mergeReward, validateItems } from '../src';

describe('Kho vật phẩm', () => {
  it('items.json và chests.json hợp lệ', () => {
    expect(validateItems(heroOrder)).toEqual([]);
  });
  it('có đủ id', () => {
    const must = ['vang', 'kimcuong', 'vip_exp', 'meme_ticket', 'kinhnghiem', 'da_dotpha', 'manh_r', 'manh_sr', 'manh_ssr',
      'linh_thucthinh', 'tinh_sieuviet', 'da_cuonghoa', 'bui_tinhluyen', 'ban_ve_t1', 'ban_ve_t8', 'phu_thuong', 'phu_thienthu',
      'phu_phe', 've_vang', 've_kinhnghiem', 've_ren', 've_tinhanh', 've_thuthanh', 've_boss', 've_dautruong', 'chia_khoa',
      'xu_dautruong', 'xu_thap', 'xu_bang', 'xu_boss', 'xu_thuthanh', 'xu_sukien'];
    for (const id of must) expect(items[id], id).toBeDefined();
    expect(Object.keys(chests).length).toBeGreaterThan(0);
  });
  it('thanh tiền tệ có vàng và kim cương', () => {
    expect(BAR_ITEMS).toEqual(['vang', 'kimcuong']);
  });
  it('icon kinh nghiệm đổi theo số lượng', () => {
    expect(itemIcon('kinhnghiem', 10)).toContain('_so');
    expect(itemIcon('kinhnghiem', 600)).toContain('_trung');
    expect(itemIcon('kinhnghiem', 5000)).toContain('_cao');
    // Mảnh tướng có icon ghép chân dung vào khung bậc.
    expect(itemIcon('manh_lu_bo')).toBe('/ui/items/manh_lu_bo.webp');
  });
  it('mergeReward gộp dòng trùng', () => {
    expect(mergeReward([{ item: 'vang', qty: 1 }, { item: 'kimcuong', qty: 2 }, { item: 'vang', qty: 3 }, { item: 'phu_phe', qty: 0 }]))
      .toEqual([{ item: 'vang', qty: 4 }, { item: 'kimcuong', qty: 2 }]);
  });
  it('số khởi điểm hợp lý', () => {
    expect(economy.starter.items['vang']).toBe(500);
    expect(economy.stage.replayGoldRate).toBeGreaterThan(0);
    expect(economy.stage.replayGoldRate).toBeLessThan(1);
  });
});
