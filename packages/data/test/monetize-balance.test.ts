// Dò số gói nạp, VIP, Pass Mùa. Giá trị quy ra kim cương theo giá Chợ Đen, Tạp Hóa
// Shops.json: 30.000 vàng 80, 50.000 kinh nghiệm 200, phù thường 100, phù Thiên Thư 300, Mảnh Vạn Năng SSR 80 (5 mảnh 400),
// Mảnh Vạn Năng SR 40, 30 Đá Đột Phá 200, Linh Thức Tỉnh 500.
import { describe, expect, it } from 'vitest';
import type { Reward } from '../src';
import { idleData, passData, productData, questData, vipData, vipPerksOf } from '../src';

const GEM_VALUE: Record<string, number> = {
  kimcuong: 1, vang: 80 / 30000, kinhnghiem: 200 / 50000, phu_thuong: 100, phu_thienthu: 300, manh_ssr: 80, manh_sr: 40,
  da_dotpha: 200 / 30, linh_thucthinh: 500
};
const value = (r: Reward) => r.reduce((a, x) => {
  const v = GEM_VALUE[x.item];
  if (v === undefined) throw new Error(`Chưa có giá quy đổi cho ${x.item}`);
  return a + v * x.qty;
}, 0);
const product = (id: string) => productData.products.find(p => p.id === id)!;
/** Kim cương quy đổi mỗi 1.000 VND của gói. */
const perK = (id: string) => value(product(id).grants) / (product(id).price / 1000);

describe('Pass Mùa', () => {
  const free = passData.free.reduce((a, r) => a + value(r), 0);
  const premium = passData.premium.reduce((a, r) => a + value(r), 0);

  it('nhánh trả phí khoảng gấp 4 nhánh miễn phí', () => {
    const ratio = premium / free;
    expect(ratio).toBeGreaterThanOrEqual(3.3);
    expect(ratio).toBeLessThanOrEqual(4.7);
  });

  it('nhánh miễn phí đáng làm: quy đổi từ 60 kim cương mỗi ngày mùa, có phù Thiên Thư', () => {
    expect(free / passData.seasonDays).toBeGreaterThanOrEqual(60);
    expect(passData.free.flat().filter(x => x.item === 'phu_thienthu').reduce((a, x) => a + x.qty, 0)).toBeGreaterThanOrEqual(5);
  });

  it('đầy pass được trong mùa khi làm khoảng ba phần tư Hoạt Động mỗi ngày, làm đủ thì còn dư', () => {
    const need = passData.levels * passData.expPerLevel;
    const max = questData.activity.max;
    expect(need).toBeLessThanOrEqual(0.75 * max * passData.seasonDays);
    expect(need).toBeGreaterThan(0.5 * max * passData.seasonDays);
  });

  it('kim cương thật của nhánh trả phí không vượt thu nhập miễn phí (khoảng 500 mỗi ngày)', () => {
    const gems = passData.premium.flat().filter(x => x.item === 'kimcuong').reduce((a, x) => a + x.qty, 0);
    expect(gems / passData.seasonDays).toBeLessThan(150);
  });

  it('pass trả phí là gói lợi nhất mỗi đồng nhưng không quá 15 lần gói kim cương', () => {
    const passPerK = premium / (product('pass_mua').price / 1000);
    expect(passPerK).toBeGreaterThan(perK('kc_300'));
    expect(passPerK).toBeLessThan(15 * perK('kc_300'));
  });

  it('Pass+ đắt hơn Pass và nhảy ít cấp hơn một phần tư', () => {
    expect(product('pass_mua_plus').price).toBeGreaterThan(product('pass_mua').price);
    expect(passData.plusLevels).toBeLessThanOrEqual(passData.levels / 4);
  });
});

describe('gói nạp', () => {
  it('gói kim cương to thì lợi hơn chút, gói vật phẩm có giới hạn lợi hơn gói kim cương', () => {
    expect(perK('kc_300')).toBeGreaterThanOrEqual(perK('kc_60'));
    expect(perK('kc_980')).toBeGreaterThanOrEqual(perK('kc_300'));
    for (const id of ['goi_ngay', 'goi_tuan', 'goi_thang']) {
      expect(product(id).limit).toBeDefined();
      expect(perK(id)).toBeGreaterThan(perK('kc_980'));
      expect(perK(id)).toBeLessThan(2 * perK('kc_980'));
    }
  });

  it('Gói Thứ Sáu Đen: chỉ bán trong lễ, một lần mỗi tháng (lễ một ngày mỗi năm), lợi gấp đôi Gói Giao Ban Tuần đúng chữ giảm 50%', () => {
    const bf = product('goi_thu_sau_den');
    expect(bf.kind).toBe('pack');
    expect(bf.holiday).toBe('thu_sau_den');
    expect(bf.limit).toEqual({ n: 1, per: 'month' });
    expect(bf.price).toBe(product('goi_tuan').price);
    const r = perK('goi_thu_sau_den') / perK('goi_tuan');
    expect(r).toBeGreaterThanOrEqual(1.9);
    expect(r).toBeLessThanOrEqual(2.1);
    // Không vượt Thẻ Tháng nhiều: vẫn trong khoảng 2 đến 4 lần gói kim cương như gói ưu đãi.
    expect(perK('goi_thu_sau_den')).toBeLessThan(4 * perK('kc_300'));
  });

  it('Thẻ Tháng và Quỹ lợi khoảng gấp 3 gói kim cương', () => {
    const mc = productData.monthlyCard;
    const card = (value(product('the_thang').grants) + mc.days * mc.gemDaily) / (product('the_thang').price / 1000);
    const fund = productData.growthFund.milestones.reduce((a, m) => a + value(m.reward), 0) / (product('quy_truong_thanh').price / 1000);
    for (const x of [card, fund]) {
      expect(x).toBeGreaterThan(2 * perK('kc_300'));
      expect(x).toBeLessThan(4 * perK('kc_300'));
    }
  });

  it('gói quyền lợi một lần có giới hạn life hoặc season; gói kim cương có nhân đôi lần đầu', () => {
    for (const id of ['quy_truong_thanh', 'bo_quang_cao']) expect(product(id).limit).toEqual({ n: 1, per: 'life' });
    for (const id of ['pass_mua', 'pass_mua_plus']) expect(product(id).limit).toEqual({ n: 1, per: 'season' });
    for (const p of productData.products.filter(x => x.kind === 'gems')) expect(p.firstDouble).toBe(true);
    expect(productData.firstTopup.minPrice).toBeLessThanOrEqual(Math.min(...productData.products.map(p => p.price)));
  });

  it('Nạp Đầu ba mốc: mốc nạp là quà chính, hai mốc ngày đều tay và nhỏ hơn, cả gói không quá 2 lần Pass mỗi đồng', () => {
    // Mảnh riêng Lữ Bố (SSR) tính như Mảnh Vạn Năng SSR. Nạp Đầu là quà cộng thêm một lần trọn đời trên gói 25.000 bất kỳ.
    const ft = productData.firstTopup;
    const tier = (shards: number, r: Reward) => shards * GEM_VALUE['manh_ssr']! + value(r);
    const first = tier(ft.heroShards, ft.reward);
    const days = ft.days.map(d => tier(d.heroShards, d.reward));
    expect(days).toHaveLength(2);
    for (const d of days) {
      expect(d).toBeLessThan(first / 2);
      expect(d).toBeGreaterThan(first / 5);
    }
    expect(Math.abs(days[0]! - days[1]!)).toBeLessThanOrEqual(0.1 * days[0]!);
    for (const d of ft.days) expect(d.heroShards).toBeGreaterThan(0);
    const passPerK = passData.premium.reduce((a, r) => a + value(r), 0) / (product('pass_mua').price / 1000);
    const ftPerK = (first + days[0]! + days[1]!) / (ft.minPrice / 1000);
    expect(ftPerK).toBeLessThan(2 * passPerK);
  });
});

describe('VIP', () => {
  it('mốc quyền lợi', () => {
    const at = (l: number) => vipPerksOf(l);
    expect(at(1).speed2).toBe(true);
    expect(at(2).speed3).toBe(false);
    expect(at(3).speed3).toBe(true);
    expect(at(4).skip).toBe(false);
    expect(at(5)).toMatchObject({ skip: true, idleHours: 4 });
    expect(at(7).quickExtra).toBe(0);
    expect(at(8).quickExtra).toBe(1);
    // Lượt nhận nhanh thêm không vượt bảng gốc.
    expect(at(vipData.levels.length).quickExtra + productData.monthlyCard.quickExtra).toBeLessThanOrEqual(idleData.quick.gem.length);
  });

  it('quà VIP không phá kinh tế: cộng dồn nhỏ so với kim cương đã mua để đạt mốc', () => {
    const gemPerVnd = product('kc_300').grants[0]!.qty / product('kc_300').price;
    let sum = 0;
    for (const l of vipData.levels) {
      sum += value(l.reward);
      const bought = (l.exp / productData.vipPerVnd) * gemPerVnd;
      expect(sum / bought, `VIP ${l.level}`).toBeLessThanOrEqual(l.level <= 2 ? 0.4 : 0.25);
    }
    expect(sum / ((vipData.levels.at(-1)!.exp / productData.vipPerVnd) * gemPerVnd)).toBeLessThanOrEqual(0.1);
  });

  it('VIP 1 đạt ngay bằng gói nhỏ nhất', () => {
    const smallest = Math.min(...productData.products.map(p => p.price));
    expect(Math.floor(smallest * productData.vipPerVnd)).toBeGreaterThanOrEqual(vipData.levels[0]!.exp);
  });
});
