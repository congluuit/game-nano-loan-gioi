import { describe, expect, it } from 'vitest';
import type { Reward, ShopDef } from '../src';
import { intimacyData, itemOrder, items, marketData, marketDailyCoins, marketSplit, marketText, PUSH_KINDS, shopData, unlockData, validateMarket } from '../src';
import type { MarketData } from '../src';

const ids = new Set<string>(itemOrder);
const shops = new Set(shopData.shops.map(s => s.id));
const errsOf = (f: (d: MarketData) => void): string => {
  const d = JSON.parse(JSON.stringify(marketData)) as MarketData;
  f(d);
  return validateMarket(ids, shops, d).join('; ');
};
const shop = (id: string): ShopDef => shopData.shops.find(s => s.id === id)!;

/** Quy ra kim cương theo giá các cửa hàng khác, như test/monetize-balance.test.ts. Giỏ quà bằng Hộp Quà Sếp Tặng 20 kim cương. */
const GEM: Record<string, number> = {
  kimcuong: 1, kinhnghiem: 200 / 50000, manh_ssr: 80, manh_sr: 40, da_dotpha: 200 / 30, linh_thucthinh: 500, da_cuonghoa: 1.5, bui_tinhluyen: 1,
  gio_qua_que: 20, ve_vang: 25, ve_kinhnghiem: 25, ve_ren: 25, tinh_sieuviet: 300, tinh_binhkhi: 8
};
/** Giá trị một tuần khi mua hết hàng, bỏ qua mảnh riêng và món không quy được (tính thấp đi cho cửa hàng kia). */
const weekValue = (id: string) => shop(id).pool.reduce((a, g) => a + (g.item && GEM[g.item] ? GEM[g.item]! * g.qty * g.limit : 0), 0);

describe('market.json', () => {
  it('đúng dữ liệu, mở ở ải 130, ba phiên 12, 18, 21 giờ, mỗi phiên 6 kiện', () => {
    expect(validateMarket(ids, shops)).toEqual([]);
    expect(unlockData.features.find(f => f.id === 'market')?.stage).toBe(130);
    expect(marketData).toMatchObject({ sessions: [12, 18, 21], slots: 6, neighbors: 8, fast: { rarity: 'R', mult: 0.8 }, guard: { minutes: 30 } });
    expect(marketData.raid).toMatchObject({ minTier: 3, perDay: 5, lostPerDay: 3, shieldMinutes: 120, home: 0.1, team: 3 });
    expect(marketData.tiers.map(t => t.minutes)).toEqual([10, 20, 30, 45, 60]);
    expect(PUSH_KINDS).toEqual(expect.arrayContaining(['market_open', 'market_raid']));
  });

  it('validateMarket bắt số sai', () => {
    expect(errsOf(d => { d.sessions = [18, 12]; })).toContain('sessions');
    expect(errsOf(d => { d.tiers.pop(); })).toContain('5 bậc');
    expect(errsOf(d => { d.tiers[2]!.coins = 1; })).toContain('bậc 3');
    expect(errsOf(d => { d.raid.share = 1; })).toContain('share');
    expect(errsOf(d => { d.coin = 'khong_co'; })).toContain('khong_co');
    expect(errsOf(d => { d.shop = 'khong_co'; })).toContain('cửa hàng');
    expect(errsOf(d => { d.guard.minutes = 0; })).toContain('guard');
  });

  it('chia kiện không sinh thêm Xu Chợ', () => {
    marketData.tiers.forEach((t, i) => {
      const { taken, kept } = marketSplit(i + 1);
      expect(taken + kept).toBe(t.coins);
      expect(taken).toBeGreaterThan(kept);
    });
  });
});

describe('Quầy Chợ Phiên', () => {
  const pool = shop('cho_phien').pool;
  it('chỉ nhận Xu Chợ, có quà thân mật, mảnh SR, vật liệu, vé phó bản; món nào cũng có giới hạn tuần', () => {
    expect(shop('cho_phien')).toMatchObject({ feature: 'market', refresh: { kind: 'weekly' } });
    expect(pool.every(g => g.price.item === 'xu_cho' && g.limit > 0 && g.item)).toBe(true);
    expect(pool.map(g => g.item)).toEqual(expect.arrayContaining(['gio_qua_que', 'manh_sr', 'da_dotpha', 've_vang', 've_kinhnghiem', 've_ren']));
  });

  it('không bán sức mạnh chỉ quầy này có: món nào cũng có nơi khác, trừ giỏ quà không cộng chỉ số', () => {
    const elsewhere = new Set<string>([
      ...shopData.shops.filter(s => s.id !== 'cho_phien').flatMap(s => s.pool.map(g => g.item ?? '')), 've_vang', 've_kinhnghiem', 've_ren'
    ]);
    expect(pool.filter(g => !elsewhere.has(g.item!)).map(g => g.item)).toEqual(['gio_qua_que']);
    const gift = intimacyData.gifts.find(g => g.cost.some((c: Reward[number]) => c.item === 'gio_qua_que'))!;
    expect(gift.points).toBe(intimacyData.gifts.find(g => g.id === 'hop_qua')!.points);
    expect(pool.some(g => ['manh_ssr', 'linh_thucthinh', 'tinh_sieuviet', 'phu_thienthu', 'kimcuong'].includes(g.item!))).toBe(false);
  });

  it('mua hết hàng một tuần không hơn Tiệm Danh Vọng của Đấu trường, và cần đi gần đủ phiên mới mua hết', () => {
    const mine = weekValue('cho_phien');
    expect(mine).toBeLessThanOrEqual(weekValue('danh_vong'));
    expect(mine / 7).toBeLessThan(220);
    const price = pool.reduce((a, g) => a + g.price.qty * g.limit, 0);
    const week = marketDailyCoins() * 7;
    expect(price).toBeGreaterThan(week * 0.9);
    // Đi giành đủ 5 lượt đều thắng kiện to nhất cũng không quá nửa phần tự gánh.
    expect(marketData.raid.perDay * marketSplit(5).taken).toBeLessThan(marketDailyCoins() / 2);
  });
});

it('chữ: đủ tên kiện, tên phiên; vật phẩm mới có tên', () => {
  expect(marketText.crates).toHaveLength(5);
  expect(marketText.sessions).toHaveLength(3);
  expect(items['xu_cho']!.name).toBe('Xu Chợ');
  expect(JSON.stringify(marketText)).not.toMatch(/—|–|…|\.\.\.|server|reset/i);
});
