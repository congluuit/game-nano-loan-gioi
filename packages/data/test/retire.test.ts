// Phòng Nhân Sự: retire.json hợp lệ và cân kinh tế quầy nhan_su. Lý do số ở $comment của retire.json
// và shops.json (nhan_su); bot đo ở packages/core/test/bot/tuong-r.test.ts.
import { describe, expect, it } from 'vitest';
import { itemOrder, progression, retireData, retireShardYield, shopById, shopData, validateRetire } from '../src';

const items = new Set(itemOrder);
const shops = new Set(shopData.shops.map(s => s.id));
/** Thu nhập Trợ Cấp đều tay mỗi tuần của người không nạp (bot 49 ngày: mảnh R thừa 300 đến 450 mỗi tuần). */
const WEEKLY_INCOME = 400;

describe('retire.json', () => {
  it('hợp lệ', () => {
    expect(validateRetire(retireData, items, shops)).toEqual([]);
  });

  it('bắt lỗi: bậc khác R, tiền lạ, cửa hàng lạ', () => {
    const bad = { ...retireData, rarities: ['R', 'SR'], currency: 'khong_co', shop: 'khong_co' };
    const errs = validateRetire(bad, items, shops);
    expect(errs.some(e => e.includes('SR'))).toBe(true);
    expect(errs.some(e => e.includes('currency'))).toBe(true);
    expect(errs.some(e => e.includes('shop'))).toBe(true);
  });

  it('thưởng đủ sao nhỉnh hơn phân rã thẳng số mảnh lên sao (giữ tướng lên đủ sao trước có lợi)', () => {
    const starShards = progression.starShards.R.reduce((a, b) => a + b, 0);
    const shop = shopById[retireData.shop]!;
    const value = retireData.collection.reward.reduce((a, r) => {
      if (r.item === retireData.currency) return a + r.qty;
      const g = shop.pool.find(x => x.item === r.item);
      return a + (g ? (g.price.qty / g.qty) * r.qty : 0);
    }, 0);
    expect(value).toBeGreaterThanOrEqual(retireShardYield(starShards));
    expect(value).toBeLessThanOrEqual(retireShardYield(starShards) * 1.3);
  });
});

describe('cân kinh tế Phòng Nhân Sự', () => {
  const shop = shopById[retireData.shop]!;
  const clear = shop.pool.reduce((a, g) => a + g.price.qty * g.limit, 0);

  it('chỉ nhận Trợ Cấp, làm mới tuần, mọi món có giới hạn', () => {
    expect(shop.refresh.kind).toBe('weekly');
    for (const g of shop.pool) {
      expect(g.price.item, g.id).toBe(retireData.currency);
      expect(g.limit, g.id).toBeGreaterThan(0);
    }
  });

  it('mua sạch một tuần tốn 1,5 đến 2,5 tuần thu nhập, phải chọn món', () => {
    expect(clear / WEEKLY_INCOME).toBeGreaterThanOrEqual(1.5);
    expect(clear / WEEKLY_INCOME).toBeLessThanOrEqual(2.5);
  });

  it('mảnh SSR tự chọn: tối đa 10 mảnh mỗi tuần, không rẻ hơn 30 mảnh R một mảnh SSR, chỉ món choose', () => {
    const ssr = shop.pool.filter(g => g.shard === 'SSR');
    expect(ssr.length).toBe(1);
    const g = ssr[0]!;
    expect(g.choose).toBe(true);
    expect(g.qty * g.limit).toBeLessThanOrEqual(10);
    expect(g.price.qty / g.qty / retireData.perShard).toBeGreaterThanOrEqual(30);
    // Không bán Mảnh Vạn Năng SSR (đường tắt không giới hạn tướng).
    expect(shop.pool.some(x => x.item === 'manh_ssr')).toBe(false);
  });
});
