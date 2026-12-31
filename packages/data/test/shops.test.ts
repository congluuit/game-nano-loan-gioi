import { describe, expect, it } from 'vitest';
import { artifactCost, artifactData, bannerById, equipment, idleData, itemOrder, progression, shopById, shopData, shopTextOf, unlockData, validateShops } from '../src';
import type { ShopData, ShopDef } from '../src';

const items = new Set(itemOrder);
const features = new Set(unlockData.features.map(f => f.id));
const sellSets = new Set(equipment.sets.filter(x => !x.event).map(x => x.id));
const check = (d: ShopData) => validateShops(d, items, features, equipment.tiers.length, sellSets);

describe('shops.json', () => {
  it('hợp lệ', () => {
    expect(check(shopData)).toEqual([]);
  });

  it('equip.set phải là bộ thường có thật', () => {
    const bad: ShopData = { shops: shopData.shops.map(sh => sh.id !== 'gach_cong' ? sh : {
      ...sh, pool: sh.pool.map(g => g.equip ? { ...g, equip: { ...g.equip, set: 'khong_co' } } : g)
    }) };
    expect(check(bad).some(e => e.includes('equip.set khong_co'))).toBe(true);
    const ev = equipment.sets.find(x => x.event);
    if (ev) {
      const evShop: ShopData = { shops: shopData.shops.map(sh => sh.id !== 'gach_cong' ? sh : {
        ...sh, pool: sh.pool.map(g => g.equip ? { ...g, equip: { ...g.equip, set: ev.id } } : g)
      }) };
      expect(check(evShop).length).toBeGreaterThan(0);
    }
  });

  it('mọi cửa hàng có chữ', () => {
    for (const s of shopData.shops) expect(shopTextOf(s.id).name, s.id).not.toBe(s.id);
  });

  it('bắt lỗi: làm mới tay ở cửa hàng không tự làm mới, thiếu weight khi có slots, sai khoảng giảm', () => {
    const base = shopById['xuong_ren']!;
    const manualNone: ShopDef = { ...base, manual: { item: 'kimcuong', costs: [50] } };
    expect(check({ shops: [manualNone] }).some(e => e.includes('refresh none'))).toBe(true);
    const noWeight: ShopDef = { ...base, slots: 1 };
    expect(check({ shops: [noWeight] }).some(e => e.includes('weight'))).toBe(true);
    const badDiscount: ShopDef = { ...base, discount: [0.6, 0.2] };
    expect(check({ shops: [badDiscount] }).some(e => e.includes('discount'))).toBe(true);
  });
});

// Cân kinh tế. Số đọc từ dữ liệu, lý do ở $comment của shops.json.
describe('cân kinh tế cửa hàng', () => {
  const gemCost = (s: ShopDef) => s.pool.filter(g => g.price.item === 'kimcuong');

  it('quét sạch Chợ Đen một ngày tốn trong khoảng kim cương miễn phí một ngày (500 đến 1.200)', () => {
    const s = shopById['cho_den']!;
    const goods = gemCost(s);
    expect(goods.length).toBe(s.pool.length);
    const w = goods.reduce((a, g) => a + g.weight!, 0);
    const meanPrice = goods.reduce((a, g) => a + g.weight! * g.price.qty, 0) / w;
    const meanDiscount = (s.discount![0] + s.discount![1]) / 2;
    const day = meanPrice * s.slots! * (1 - meanDiscount);
    expect(day).toBeGreaterThanOrEqual(500);
    expect(day).toBeLessThanOrEqual(1200);
  });

  it('banner gacha không nhận kim cương; Quầy Phù bán phù lẻ và gói 10 giảm đúng 10%, giới hạn mỗi ngày', () => {
    for (const b of Object.values(bannerById)) expect([b.cost.gem, b.cost.gem10], b.id).toEqual([null, null]);
    const quay = shopData.shops.find(s => s.id === 'quay_phu')!;
    expect(quay.refresh.kind).toBe('daily');
    for (const ticket of ['phu_thienthu', 'phu_phe']) {
      const one = quay.pool.find(g => g.item === ticket && g.qty === 1)!;
      const ten = quay.pool.find(g => g.item === ticket && g.qty === 10)!;
      expect(ten.price.qty).toBe(Math.round(one.price.qty * 10 * 0.9));
      expect(one.limit).toBeGreaterThan(0);
      expect(ten.limit).toBeGreaterThan(0);
    }
  });

  it('Phù Thiên Thư giá gốc ở mọi cửa hàng không rẻ hơn giá gói 10 của Quầy Phù', () => {
    const quay = shopData.shops.find(s => s.id === 'quay_phu')!;
    const ten = quay.pool.find(g => g.item === 'phu_thienthu' && g.qty === 10)!;
    const floor = ten.price.qty / ten.qty;
    for (const s of shopData.shops) {
      for (const g of s.pool) {
        if (g.item === 'phu_thienthu' && g.price.item === 'kimcuong') expect(g.price.qty / g.qty, `${s.id}.${g.id}`).toBeGreaterThanOrEqual(floor);
      }
    }
  });

  it('đổi Mảnh Vạn Năng lấy mảnh riêng đắt ít nhất 1 / universalMaxRate lần dùng thẳng khi lên sao', () => {
    const minRatio = 1 / progression.universalMaxRate;
    let n = 0;
    for (const s of shopData.shops) {
      for (const g of s.pool) {
        if (!g.shard || g.price.item !== progression.universalShard[g.shard]) continue;
        n++;
        expect(g.price.qty / g.qty, `${s.id}.${g.id}`).toBeGreaterThanOrEqual(minRatio);
      }
    }
    expect(n).toBeGreaterThan(0);
  });

  it('món kim cương đổi vàng, kinh nghiệm không lời hơn nhận nhanh treo máy từ cuối chương 2', () => {
    const ch2 = idleData.chapters.find(c => c.chapter === 2)!;
    const minutes = idleData.quick.hours * 60;
    const perGem = { vang: (minutes * ch2.gold[1]) / idleData.quick.gem[0]!, kinhnghiem: (minutes * ch2.exp[1]) / idleData.quick.gem[0]! };
    for (const s of shopData.shops) {
      for (const g of s.pool) {
        if (g.price.item !== 'kimcuong' || (g.item !== 'vang' && g.item !== 'kinhnghiem')) continue;
        expect(g.qty / g.price.qty, `${s.id}.${g.id}`).toBeLessThan(perGem[g.item]);
      }
    }
  });

  it('trang bị mua bằng Bụi rồi phân rã không lời, kể cả ở bậc cao nhất', () => {
    const top = Math.pow(equipment.dismantle.tierGrowth, equipment.tiers.length - 1);
    let n = 0;
    for (const s of shopData.shops) {
      for (const g of s.pool) {
        if (!g.equip?.rarity || g.price.item !== 'bui_tinhluyen') continue;
        n++;
        expect(g.price.qty, `${s.id}.${g.id}`).toBeGreaterThan(equipment.dismantle.dust[g.equip.rarity] * top);
      }
    }
    expect(n).toBeGreaterThan(0);
  });

  it('Tiệm Vàng Dư chỉ nhận vàng, có hạn mỗi tuần, giá mua sạch tăng theo ải và không vượt 8,5 triệu vàng', () => {
    const s = shopById['tiem_vang']!;
    expect(s.refresh.kind).toBe('weekly');
    const cost = (stage: number) => s.pool.filter(g => (g.minStage ?? 0) <= stage).reduce((n, g) => n + g.price.qty * g.limit, 0);
    for (const g of s.pool) {
      expect(g.price.item, g.id).toBe('vang');
      expect(g.limit, g.id).toBeGreaterThan(0);
    }
    expect(cost(270)).toBeLessThanOrEqual(2_500_000);
    expect(cost(360)).toBeLessThanOrEqual(4_500_000);
    expect(cost(450)).toBeGreaterThan(cost(360));
    expect(cost(450)).toBeLessThanOrEqual(8_500_000);
    // Mảnh SSR không quá 10 mỗi tuần: vàng không thay gacha.
    expect(s.pool.filter(g => g.item === 'manh_ssr').reduce((n, g) => n + g.qty * g.limit, 0)).toBeLessThanOrEqual(10);
  });

  it('làm mới tay không giảm giá theo lần', () => {
    for (const s of shopData.shops) {
      const c = s.manual?.costs ?? [];
      for (let i = 1; i < c.length; i++) expect(c[i]!, s.id).toBeGreaterThanOrEqual(c[i - 1]!);
    }
  });
});

// Mảnh Bảo Vật: nguồn là gói mua tuần ở Trang Thiên Thư và Vảy Boss, bày từ ải mở tính năng Bảo Vật.
describe('Mảnh Bảo Vật trong cửa hàng', () => {
  const item = artifactData.item;
  const goods = shopData.shops.flatMap(s => s.pool.filter(g => g.item === item).map(g => ({ shop: s.id, g })));
  const perWeek = goods.reduce((a, { g }) => a + g.qty * (g.limit || 0), 0);
  const featureStage = unlockData.features.find(f => f.id === artifactData.feature)!.stage;

  it('chỉ bán ở Trang Thiên Thư và Vảy Boss, có giới hạn tuần, bày từ ải mở Bảo Vật', () => {
    expect(goods.map(x => x.shop).sort()).toEqual(['trang_thien_thu', 'vay_boss']);
    for (const { shop, g } of goods) {
      expect(g.limit, shop).toBeGreaterThan(0);
      expect(g.minStage, shop).toBe(featureStage);
    }
  });

  it('một tuần mua đủ mở Bảo Vật đầu tiên; lên cấp tối đa tốn 3 đến 5 tuần', () => {
    const need = (lv: number) => artifactCost(lv)!.reduce((a, c) => a + (c.item === item ? c.qty : 0), 0);
    let total = 0;
    for (let lv = 0; lv < artifactData.maxLevel; lv++) total += need(lv);
    expect(need(0)).toBeLessThanOrEqual(perWeek);
    expect(total / perWeek).toBeGreaterThanOrEqual(3);
    expect(total / perWeek).toBeLessThanOrEqual(5);
  });
});
