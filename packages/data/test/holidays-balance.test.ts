// Cân giá trị lễ hằng năm. Một lễ chơi trọn (mọi ô đăng nhập, mọi mốc điểm, xu tiêu vào món lời nhất, xu dư đổi
// vàng) nhận khoảng 1,5 đến 2 lần một sự kiện tuần chơi trọn (cách tính của events-balance.test.ts). Cửa hàng không vét hết được,
// Ấn Thiên Mệnh ít và có giới hạn (vòng tuần khoảng 8 Ấn mỗi tuần). (data-events): giá và điểm tuần chung ở
// events-free.ts, thưởng hạng Đua Top không tính (chỉ phần nhỏ người chơi), trần Ấn cả năm nới theo số lễ (xem test cuối).
// Quà lễ qua_<lễ> tính theo phần cố định của rương (events-free.ts gemOf), giá trị chơi trọn
// mỗi lễ có giữ nguyên; lễ Ông Táo; Thứ Sáu Đen 1 ngày giảm 50% tính riêng (test cuối); Ấn từ lễ cả năm tối đa 30.
import { describe, expect, it } from 'vitest';
import { ALL_SHOPS, eventById, eventsData, holidaysData, shopData } from '../src';
import type { EventDef, HolidayRule, Reward } from '../src';
import { FREE_POINTS, gemOf, value } from './events-free';

const coins = (r: Reward, coin: string) => r.filter(x => x.item === coin).reduce((s, x) => s + x.qty, 0);

/** Giá trị trung bình một sự kiện tuần chơi trọn (vòng xoay có mốc, đăng nhập). */
function weeklyRef(): number {
  const vals = eventsData.weekly.rotation.map(id => eventById(id)!).filter(e => e.points || e.login).map(e =>
    (e.points?.milestones ?? []).filter(m => m.at <= FREE_POINTS[e.id]! && !m.pick).reduce((s, m) => s + value(m.reward), 0)
    + (e.login ?? []).reduce((s, r) => s + value(r), 0));
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

interface Played { gems: number; coin: number; spent: number; left: number; total: number; an: number }

/** Chơi trọn một lượt: nhận mọi ô, mọi mốc (cả mốc máu chung của Boss Sự Kiện, coi như máy chủ hạ trọn boss), mua món theo giá trị mỗi xu giảm dần tới khi hết xu, xu dư đổi vàng. */
function playFull(e: EventDef, h: HolidayRule): Played {
  const c = h.coin;
  const rewards = [...(e.login ?? []), ...(e.points?.milestones ?? []).map(m => m.reward), ...(e.boss?.milestones ?? []).map(m => m.reward)];
  const gems = rewards.reduce((s, r) => s + value(r, c), 0);
  const coin = rewards.reduce((s, r) => s + coins(r, c), 0);
  if (!e.shop) return { gems, coin, spent: 0, left: coin, total: gems, an: 0 };
  const goods = [...e.shop.goods].sort((a, b) => value(b.reward) / b.cost[0]!.qty - value(a.reward) / a.cost[0]!.qty);
  let left = coin;
  let spent = 0;
  let an = 0;
  for (const g of goods) {
    const price = g.cost[0]!.qty;
    const n = Math.min(g.limit, Math.floor(left / price));
    left -= n * price;
    spent += n * value(g.reward);
    an += n * g.reward.filter(r => r.item === 'an_thienmenh').reduce((s, r) => s + r.qty, 0);
  }
  return { gems, coin, spent, left, total: gems + spent + (left * h.coinGold) / 375, an };
}

describe('cân giá trị lễ hằng năm', () => {
  const ref = weeklyRef();

  it('mốc so sánh: sự kiện tuần chơi trọn khoảng 500 đến 650 kim cương', () => {
    expect(ref).toBeGreaterThan(500);
    expect(ref).toBeLessThan(650);
  });

  for (const h of holidaysData.holidays.filter(x => x.event.shop)) {
    it(`${h.id}: chơi trọn 1,5 đến 2 lần một sự kiện tuần, xu đủ món tốt nhất mà không vét hết cửa hàng`, () => {
      const e = eventById(`${h.id}_2027`)!;
      const p = playFull(e, h);
      expect(p.total / ref, `${h.id}: ${Math.round(p.total)} kim cương quy đổi`).toBeGreaterThanOrEqual(1.5);
      expect(p.total / ref, `${h.id}: ${Math.round(p.total)} kim cương quy đổi`).toBeLessThanOrEqual(2);
      const shopAll = e.shop!.goods.reduce((s, g) => s + g.cost[0]!.qty * g.limit, 0);
      const best = Math.max(...e.shop!.goods.map(g => g.cost[0]!.qty));
      expect(p.coin).toBeGreaterThanOrEqual(best);
      expect(p.coin).toBeLessThan(shopAll);
      // Giá mỗi xu của mọi món gần nhau (1,2 đến 1,7 kim cương một xu): không có món hời hay món bẫy.
      for (const g of e.shop!.goods) {
        const per = value(g.reward) / g.cost[0]!.qty;
        expect(per, `${h.id} ${g.id}`).toBeGreaterThanOrEqual(1.2);
        expect(per, `${h.id} ${g.id}`).toBeLessThanOrEqual(1.7);
      }
      // Đổi vàng xu dư rẻ hơn hẳn tiêu ở cửa hàng (dưới 1/5 giá trị).
      expect(h.coinGold / 375).toBeLessThan(1.2 / 5);
    });
  }

  // Quà lễ thay đúng phần món chung cùng giá, nên giá trị chơi trọn của 11 lễ có cửa hàng không đổi (số đo lúc
  // Xong, kim cương quy đổi, lượt 2027). Thất Tịch bớt 1 Ấn ở cửa hàng nhưng xu chơi trọn không đủ mua suất đó nên giá trị giữ.
  const PHASE48: Record<string, number> = {
    tet: 1101.3, dien_anh_30_4: 1006.7, dien_anh_2_9: 980, trung_thu: 1091.3, halloween: 1110, doc_than: 1006.7, noel: 1100,
    phu_nu: 942.7, thieu_nhi: 1020, doan_ngo: 929.3, that_tich: 929.3
  };
  it('quà lễ giữ giá trị chơi trọn của lễ có; quà 30, 50 hay 60 kim cương quy đổi theo ô kim cương nó thay', () => {
    for (const [id, want] of Object.entries(PHASE48)) {
      const h = holidaysData.holidays.find(x => x.id === id)!;
      expect(playFull(eventById(`${id}_2027`)!, h).total, id).toBeCloseTo(want, 0);
    }
    const GIFT: Record<string, number> = { qua_tet: 50, qua_noel: 60, qua_thu_sau_den: 740 / 3 };
    for (const h of holidaysData.holidays) expect(gemOf(h.gift), h.gift).toBeCloseTo(GIFT[h.gift] ?? 30, 6);
  });

  // 12 lễ một năm. Trần cũ (dưới 3 tuần vòng tuần cho 7 lễ) không đủ chỗ cho 5 lễ mới mà mỗi lễ vẫn phải có Ấn. Theo ý
  // 2 (Ấn là nút cổ chai thăng tướng, vòng tuần khoảng 8 Ấn mỗi tuần, cả năm khoảng 400 Ấn từ vòng tuần), lễ chỉ là phần
  // thêm nhỏ: lễ ngắn 3 ngày tối đa 2 Ấn, mọi lễ tối đa 5, cả năm dưới 4 tuần vòng tuần (32), tức dưới 8% nguồn Ấn cả năm.
  // Thêm Ông Táo (2 Ấn), Thứ Sáu Đen bỏ cửa hàng (bớt 1), Thất Tịch 2 xuống 1: cả năm giữ đúng trần 30.
  it('Ấn Thiên Mệnh từ lễ: tối đa 5 mỗi lượt, lễ 3 ngày tối đa 2, lễ có cửa hàng đều có Ấn (trừ Ngày Của Mẹ, Mùa Hè), cả năm tối đa 30', () => {
    let year = 0;
    for (const h of holidaysData.holidays) {
      const e = eventById(`${h.id}_2027`)!;
      const cap = (e.shop?.goods ?? []).reduce((s, g) => s + g.limit * g.reward.filter(r => r.item === 'an_thienmenh').reduce((t, r) => t + r.qty, 0), 0);
      // Lễ tháng 5 và 7: cả năm đã đúng 30 Ấn nên Ngày Của Mẹ và Lễ Hội Mùa Hè có cửa hàng mà không bán Ấn.
      if (e.shop && !['ngay_me', 'mua_he'].includes(h.id)) expect(cap, h.id).toBeGreaterThan(0);
      expect(cap, h.id).toBeLessThanOrEqual(h.days <= 3 ? 2 : 5);
      year += cap;
    }
    expect(year).toBeLessThanOrEqual(30);
    expect(year).toBeLessThan(4 * 8);
  });

  /**
   * Thứ Sáu Đen 1 ngày, mọi cửa hàng giảm 50%, làm mới miễn phí 1 lần, quà Túi Mua Sắm. Cách quy đổi:
   *   - Giảm giá: người không nạp chơi đều có khoảng 600 kim cương một ngày. Mua sạch mọi cửa hàng kim cương có
   *     giới hạn làm mới trong ngày (Quầy Phù, Tạp Hóa, Chợ Đen) cần hơn chục nghìn kim cương, nên người đó tiêu hết 600 và phần lời
   *     là giá gốc của món mua thêm được: 600 x pct / (100 - pct), ở 50% là 600. Lấy nhỏ hơn giữa số đó và pct% giá mua sạch.
   *   - Cửa hàng tiền riêng giới hạn theo tuần (Tháp, Đấu trường, Bang...) không tính: người chơi đều mua sạch mỗi tuần, giảm giá chỉ
   *     để dư tiền mà món đã hết suất trong tuần.
   *   - Làm mới miễn phí: lần làm mới tay đầu của mỗi cửa hàng có làm mới tay (giá lần 1).
   *   - Quà đăng nhập: Túi Mua Sắm tính theo phần cố định của rương.
   * Tổng phải không vượt trần giá trị lễ (2 lần sự kiện tuần chơi trọn) và đáng ít nhất một sự kiện tuần. Người để dành kim cương
   * nhiều ngày rồi tiêu dồn hôm đó lời hơn trần (mỗi 1.000 kim cương để dành lời thêm 1.000): đây là chủ ý kích tiêu kim cương của
   * lễ, không đụng tiền nạp; bot 30 và 56 ngày soát lại ở.
   */
  it('Thứ Sáu Đen: một ngày giảm 50% quy ra kim cương không vượt trần giá trị lễ', () => {
    const h = holidaysData.holidays.find(x => x.id === 'thu_sau_den')!;
    const e = eventById('thu_sau_den_2026')!;
    const pct = e.boosts!.find(b => b.kind === 'shop_discount' && b.shop === ALL_SHOPS)!;
    const refresh = e.boosts!.find(b => b.kind === 'shop_free_refresh' && b.shop === ALL_SHOPS)!;
    if (pct.kind !== 'shop_discount' || refresh.kind !== 'shop_free_refresh') throw new Error('boost sai loại');
    const GEMS_PER_DAY = 600;
    const gemShops = shopData.shops.filter(s => s.refresh.kind === 'daily' || s.refresh.kind === 'hours');
    const sweep = gemShops.reduce((sum, s) => {
      const priced = s.pool.filter(g => g.limit > 0 && g.price.item === 'kimcuong');
      const all = priced.reduce((t, g) => t + g.price.qty * g.limit, 0);
      return sum + (s.slots ? (all * s.slots) / s.pool.length : all) * (s.refresh.hours?.length ?? 1);
    }, 0);
    expect(sweep).toBeGreaterThan(GEMS_PER_DAY * 10);
    const saved = Math.min((GEMS_PER_DAY * pct.pct) / (100 - pct.pct), (sweep * pct.pct) / 100);
    const freeRefresh = shopData.shops.filter(s => s.manual).reduce((t, s) => t + (s.manual!.costs[0] ?? 0) * refresh.count * gemOf(s.manual!.item), 0);
    const gift = (e.login ?? []).reduce((t, r) => t + value(r), 0);
    const total = saved + freeRefresh + gift;
    expect(saved).toBe(600);
    expect(freeRefresh).toBe(100);
    expect(gift).toBeCloseTo(740 / 3, 6);
    expect(total / ref, `Thứ Sáu Đen: ${Math.round(total)} kim cương quy đổi`).toBeLessThanOrEqual(2);
    expect(total / ref, `Thứ Sáu Đen: ${Math.round(total)} kim cương quy đổi`).toBeGreaterThanOrEqual(1);
    expect(h.days).toBe(1);
  });
});
