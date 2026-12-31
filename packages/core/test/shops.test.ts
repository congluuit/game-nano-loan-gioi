// Cửa hàng: kỳ làm mới, sinh hàng tất định, giảm giá, shop_buy, shop_refresh.
import { describe, expect, it } from 'vitest';
import { maxTierAt } from '@nxt/data';
import type { ShopDef } from '@nxt/data';
import { dayKey, freshState, itemSources, makeCtx, shopPeriod, shopRefreshCounter, shopView, slotOf } from '../src';
import type { Ctx, PlayerState } from '../src';
import { shopNextRefresh } from '../src/reducers/shops';
import { unreleasedHeroes } from '../src/release';
import { expectNoNegative, mustFail, mustOk, withItems } from './helpers';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Giờ Việt Nam (economy.daily mặc định UTC+7, ngày game đổi lúc 05:00). Tháng tính từ 1. */
const vn = (m: number, d: number, h: number, min = 0) => Date.UTC(2026, m - 1, d, h - 7, min);
// Thứ Hai 10:00 giờ Việt Nam.
const MON = vn(11, 2, 10);

const ctxAt = (now: number, seed = 42): Ctx => makeCtx(now, seed);
const content = ctxAt(MON).content;

function withShops(ctx: Ctx, shops: ShopDef[]): Ctx {
  return { ...ctx, content: { ...ctx.content, shops: { shops } } };
}

function player(cleared = 100, now = MON, createdAt?: number): PlayerState {
  const s = freshState(now);
  return {
    ...s,
    campaign: { ...s.campaign, cleared },
    profile: { ...s.profile, createdAt: createdAt ?? s.profile.createdAt }
  };
}

const def = (id: string) => content.shops.shops.find(s => s.id === id)!;

// Cửa hàng dựng riêng cho test (giá ghi cứng chỉ ở đây).
const TEST_SHOP: ShopDef = {
  id: 'thu',
  feature: 'shop',
  refresh: { kind: 'daily' },
  manual: { item: 'kimcuong', costs: [10, 20] },
  pool: [
    { id: 'a', item: 'kinhnghiem', qty: 100, price: { item: 'vang', qty: 50 }, limit: 2 },
    { id: 'b', item: 'da_cuonghoa', qty: 1, price: { item: 'vang', qty: 10 }, limit: 0 },
    { id: 'c', equip: { tier: 'max', rarity: 'rare' }, qty: 1, price: { item: 'vang', qty: 100 }, limit: 3 },
    { id: 'd', equip: { tier: 1, choose: true }, qty: 1, price: { item: 'vang', qty: 100 }, limit: 0 },
    { id: 'e', shard: 'SSR', qty: 2, price: { item: 'vang', qty: 10 }, limit: 1 }
  ]
};
const thu = (now = MON, seed = 42) => withShops(ctxAt(now, seed), [TEST_SHOP]);
const rich = (s: PlayerState) => withItems(s, { vang: 1_000_000, kimcuong: 10_000 });

describe('kỳ làm mới', () => {
  const hours: ShopDef = { ...TEST_SHOP, refresh: { kind: 'hours', hours: [5, 12, 19] } };

  it('mốc giờ: 04:59 còn mốc cuối ngày game trước, 05:00, 12:00, 19:00 sang mốc mới, 03:00 thuộc mốc cuối hôm trước', () => {
    expect(shopPeriod(hours, vn(11, 3, 4, 59), content)).toBe('2026-11-02#2');
    expect(shopPeriod(hours, vn(11, 3, 5), content)).toBe('2026-11-03#0');
    expect(shopPeriod(hours, vn(11, 3, 11, 59), content)).toBe('2026-11-03#0');
    expect(shopPeriod(hours, vn(11, 3, 12), content)).toBe('2026-11-03#1');
    expect(shopPeriod(hours, vn(11, 3, 18, 59), content)).toBe('2026-11-03#1');
    expect(shopPeriod(hours, vn(11, 3, 19), content)).toBe('2026-11-03#2');
    expect(shopPeriod(hours, vn(11, 4, 3), content)).toBe('2026-11-03#2');
  });

  it('mốc đầu không trùng giờ reset: trước mốc đầu vẫn là mốc cuối ngày game trước', () => {
    const late: ShopDef = { ...TEST_SHOP, refresh: { kind: 'hours', hours: [19, 12] } };
    expect(shopPeriod(late, vn(11, 3, 6), content)).toBe('2026-11-02#1');
    expect(shopPeriod(late, vn(11, 3, 12), content)).toBe('2026-11-03#0');
    expect(shopNextRefresh(late, vn(11, 3, 6), content)).toBe(vn(11, 3, 12));
  });

  it('nextRefreshAt mốc giờ đúng cả qua nửa đêm', () => {
    expect(shopNextRefresh(hours, vn(11, 3, 10), content)).toBe(vn(11, 3, 12));
    expect(shopNextRefresh(hours, vn(11, 3, 12), content)).toBe(vn(11, 3, 19));
    expect(shopNextRefresh(hours, vn(11, 3, 20), content)).toBe(vn(11, 4, 5));
    expect(shopNextRefresh(hours, vn(11, 4, 3), content)).toBe(vn(11, 4, 5));
    expect(shopNextRefresh(hours, vn(11, 3, 4, 59), content)).toBe(vn(11, 3, 5));
  });

  it('ngày: theo dayKey, mốc kế là 05:00 sau', () => {
    const daily: ShopDef = { ...TEST_SHOP, refresh: { kind: 'daily' } };
    expect(shopPeriod(daily, vn(11, 3, 4, 59), content)).toBe('2026-11-02');
    expect(shopPeriod(daily, vn(11, 3, 5), content)).toBe('2026-11-03');
    expect(shopNextRefresh(daily, vn(11, 3, 4, 59), content)).toBe(vn(11, 3, 5));
    expect(shopNextRefresh(daily, vn(11, 3, 23), content)).toBe(vn(11, 4, 5));
  });

  it('tuần: đổi lúc thứ Hai 05:00, mốc kế là thứ Hai tuần sau', () => {
    const weekly: ShopDef = { ...TEST_SHOP, refresh: { kind: 'weekly' } };
    const sunLate = vn(11, 2, 4, 59); // còn ngày game Chủ Nhật 01/11
    expect(shopPeriod(weekly, sunLate, content)).toBe('2026-10-26');
    expect(shopPeriod(weekly, vn(11, 2, 5), content)).toBe('2026-11-02');
    expect(shopPeriod(weekly, vn(11, 9, 4, 59), content)).toBe('2026-11-02');
    expect(shopNextRefresh(weekly, sunLate, content)).toBe(vn(11, 2, 5));
    expect(shopNextRefresh(weekly, MON, content)).toBe(vn(11, 9, 5));
    expect(shopNextRefresh(weekly, vn(11, 8, 23), content)).toBe(vn(11, 9, 5));
  });

  it('không làm mới: kỳ all, không có mốc', () => {
    const none: ShopDef = { ...TEST_SHOP, refresh: { kind: 'none' } };
    expect(shopPeriod(none, MON, content)).toBe('all');
    expect(shopNextRefresh(none, MON, content)).toBeNull();
    expect(shopView(player(), 'xuong_ren', { now: MON, content })!.nextRefreshAt).toBeNull();
  });
});

describe('shopView', () => {
  it('cửa hàng lạ trả null; khóa theo feature', () => {
    expect(shopView(player(), 'khong_co', { now: MON, content })).toBeNull();
    const shop = def('tap_hoa');
    const need = content.unlocks.features.find(f => f.id === shop.feature)!.stage;
    expect(shopView(player(need - 1), 'tap_hoa', { now: MON, content })!.unlocked).toBe(false);
    expect(shopView(player(need), 'tap_hoa', { now: MON, content })!.unlocked).toBe(true);
    const forge = content.unlocks.features.find(f => f.id === def('xuong_ren').feature)!.stage;
    expect(shopView(player(forge - 1), 'xuong_ren', { now: MON, content })!.unlocked).toBe(false);
  });

  it('cùng state cùng lúc cho cùng hàng; profile khác thì hàng khác', () => {
    const a = shopView(player(), 'cho_den', { now: MON, content })!;
    const b = shopView(player(), 'cho_den', { now: MON, content })!;
    expect(b).toEqual(a);
    const sig = (createdAt: number) =>
      JSON.stringify(shopView(player(100, MON, createdAt), 'cho_den', { now: MON, content })!.offers.map(o => [o.slot, o.heroId, o.discount]));
    const seen = new Set<string>();
    for (let i = 0; i < 10; i++) seen.add(sig(1_000 + i));
    expect(seen.size).toBeGreaterThan(1);
  });

  it('có slots: đúng số ô, không lặp, chỉ món đạt minStage', () => {
    for (const id of ['tap_hoa', 'cho_den']) {
      const shop = def(id);
      for (const cleared of [8, 30, 100]) {
        const eligible = shop.pool.filter(g => (g.minStage ?? 0) <= cleared).length;
        for (let i = 0; i < 20; i++) {
          const v = shopView(player(cleared, MON, 5_000 + i), id, { now: MON, content })!;
          expect(v.offers.length).toBe(Math.min(shop.slots!, eligible));
          expect(new Set(v.offers.map(o => o.slot)).size).toBe(v.offers.length);
          for (const o of v.offers) {
            expect(o.good).toBe(shop.pool[o.slot]);
            expect(o.good.minStage ?? 0).toBeLessThanOrEqual(cleared);
          }
        }
      }
    }
  });

  it('không slots: bày cả pool theo thứ tự', () => {
    const shop = def('manh_tuong');
    const v = shopView(player(), 'manh_tuong', { now: MON, content })!;
    expect(v.offers.map(o => o.slot)).toEqual(shop.pool.map((_, i) => i));
  });

  it('món shard ra tướng gacha đúng bậc, không ra tướng chỉ có ở banner giới hạn', () => {
    const limited = new Set(content.gacha.limitedOnly);
    expect(limited.size).toBeGreaterThan(0);
    for (let i = 0; i < 100; i++) {
      for (const id of ['manh_tuong', 'cho_den', 'tap_hoa']) {
        const v = shopView(player(100, MON, 9_000 + i), id, { now: MON, content })!;
        for (const o of v.offers.filter(x => x.good.shard)) {
          expect(limited.has(o.heroId!), o.heroId).toBe(false);
          expect(content.heroOrder).toContain(o.heroId);
          expect(content.sim.heroes[o.heroId!]!.rarity).toBe(o.good.shard);
          expect(o.item).toBe(`manh_${o.heroId}`);
        }
      }
    }
  });

  it('Mảnh Tướng: các ô cùng bậc trong một tuần không trùng tướng', () => {
    const v = shopView(player(), 'manh_tuong', { now: MON, content })!;
    for (const r of ['R', 'SR', 'SSR']) {
      const heroes = v.offers.filter(o => o.good.shard === r).map(o => o.heroId);
      expect(new Set(heroes).size).toBe(heroes.length);
    }
  });

  it('tướng giới hạn bị loại cả khi chỉ còn một tướng thường', () => {
    // Chỉ tướng đã ra mắt lúc MON mới vào cửa hàng mảnh.
    const off = unreleasedHeroes(content, MON);
    const ssr = content.heroOrder.filter(id => content.sim.heroes[id]!.rarity === 'SSR' && !off.has(id));
    const keep = ssr[ssr.length - 1]!;
    const ctx = thu();
    const c = { ...ctx.content, gacha: { ...ctx.content.gacha, limitedOnly: ssr.filter(id => id !== keep) } };
    for (let i = 0; i < 20; i++) {
      const o = shopView(player(100, MON, i), 'thu', { now: MON, content: c })!.offers.find(x => x.good.id === 'e')!;
      expect(o.heroId).toBe(keep);
    }
  });

  it('Chợ Đen giảm giá trong khoảng, giá sau giảm làm tròn lên', () => {
    const shop = def('cho_den');
    const [lo, hi] = shop.discount!;
    const seen = new Set<number>();
    for (let i = 0; i < 100; i++) {
      for (const o of shopView(player(100, MON, 20_000 + i), 'cho_den', { now: MON, content })!.offers) {
        const [glo, ghi] = o.good.discount ?? [lo, hi];
        expect(o.discount).toBeGreaterThanOrEqual(glo - 1e-9);
        expect(o.discount).toBeLessThanOrEqual(ghi + 1e-9);
        expect(o.basePrice).toEqual(o.good.price);
        expect(o.price.item).toBe(o.good.price.item);
        expect(o.price.qty).toBe(Math.ceil(Math.round(o.good.price.qty * (1 - o.discount) * 1e6) / 1e6));
        seen.add(o.discount);
      }
    }
    expect(seen.size).toBeGreaterThan(5);
  });

  it('giảm giá ghi ở món thắng giảm giá của cửa hàng; cửa hàng không giảm thì giá gốc', () => {
    const shop: ShopDef = {
      ...TEST_SHOP, discount: [0.5, 0.5],
      pool: [TEST_SHOP.pool[0]!, { ...TEST_SHOP.pool[1]!, price: { item: 'vang', qty: 7 }, discount: [0.1, 0.1] }]
    };
    const v = shopView(player(), 'thu', { now: MON, content: withShops(ctxAt(MON), [shop]).content })!;
    expect(v.offers[0]!.discount).toBe(0.5);
    expect(v.offers[0]!.price.qty).toBe(25);
    expect(v.offers[1]!.discount).toBe(0.1);
    expect(v.offers[1]!.price.qty).toBe(7); // 6,3 làm tròn lên
    for (const o of shopView(player(), 'manh_tuong', { now: MON, content })!.offers) {
      expect(o.discount).toBe(0);
      expect(o.price).toEqual(o.good.price);
    }
  });

  it('lượt còn, giá làm mới tay và lượt làm mới còn', () => {
    const v = shopView(player(), 'thu', { now: MON, content: thu().content })!;
    const a = v.offers.find(o => o.good.id === 'a')!;
    expect([a.limit, a.bought, a.left]).toEqual([2, 0, 2]);
    const b = v.offers.find(o => o.good.id === 'b')!;
    expect([b.limit, b.left]).toEqual([null, null]);
    expect(v.refreshCost).toEqual({ item: 'kimcuong', qty: 10 });
    expect(v.refreshLeft).toBe(2);
    const m = shopView(player(), 'manh_tuong', { now: MON, content })!;
    expect(m.refreshCost).toBeNull();
    expect(m.refreshLeft).toBe(0);
  });
});

describe('shop_buy', () => {
  it('mua món vật phẩm: trừ tiền, cộng hàng, ghi lượt, meta và sự kiện', () => {
    const ctx = thu();
    const s = withItems(player(), { vang: 1000 });
    const r = mustOk(s, { kind: 'shop_buy', shop: 'thu', slot: 0, count: 2 }, ctx);
    expect(r.state.items['vang']).toBe(900);
    expect(r.state.items['kinhnghiem']).toBe((s.items['kinhnghiem'] ?? 0) + 200);
    expect(r.result.cost).toEqual([{ item: 'vang', qty: 100 }]);
    expect(r.result.reward).toEqual([{ item: 'kinhnghiem', qty: 200 }]);
    expect(r.state.shops['thu']).toEqual({ period: dayKey(MON, content.economy.daily), rolls: 0, bought: { '0': 2 } });
    expect(r.result.meta).toMatchObject({ count: 2, good: 'a', shop: 'thu' });
    expect(r.result.events).toContainEqual({ type: 'shop_bought', n: 2, tags: { shop: 'thu', good: 'a' } });
    const v = shopView(r.state, 'thu', { now: MON, content: ctx.content })!;
    expect(v.offers[0]!.left).toBe(0);
    expect(mustFail(r.state, { kind: 'shop_buy', shop: 'thu', slot: 0 }, ctx)).toMatch(/lượt/);
  });

  it('vượt lượt còn trong một lệnh bị từ chối', () => {
    const ctx = thu();
    mustFail(rich(player()), { kind: 'shop_buy', shop: 'thu', slot: 0, count: 3 }, ctx);
  });

  it('thiếu tiền bị từ chối, không âm; đủ vừa khít thì về 0', () => {
    const ctx = thu();
    const s = withItems(player(), { vang: 99 });
    expect(mustFail(s, { kind: 'shop_buy', shop: 'thu', slot: 0, count: 2 }, ctx)).toMatch(/Không đủ Vàng/);
    const r = mustOk(withItems(player(), { vang: 100 }), { kind: 'shop_buy', shop: 'thu', slot: 0, count: 2 }, ctx);
    expect(r.state.items['vang']).toBe(0);
    expectNoNegative(r.state);
  });

  it('count không nguyên dương, ô sai, cửa hàng lạ bị từ chối', () => {
    const ctx = thu();
    const s = rich(player());
    for (const count of [0, -1, 1.5, Number.NaN]) mustFail(s, { kind: 'shop_buy', shop: 'thu', slot: 0, count }, ctx);
    mustFail(s, { kind: 'shop_buy', shop: 'thu', slot: 99 }, ctx);
    mustFail(s, { kind: 'shop_buy', shop: 'thu', slot: -1 }, ctx);
    mustFail(s, { kind: 'shop_buy', shop: 'khong_co', slot: 0 }, ctx);
  });

  it('ô không bày trong kỳ (chưa đạt minStage) bị từ chối', () => {
    const shop = def('xuong_ren');
    const slot = shop.pool.findIndex(g => (g.minStage ?? 0) > 10);
    expect(slot).toBeGreaterThanOrEqual(0);
    mustFail(rich(player(10)), { kind: 'shop_buy', shop: 'xuong_ren', slot, set: content.equipment.sets[0]!.id }, ctxAt(MON));
  });

  it('cửa hàng khóa bị từ chối', () => {
    const need = content.unlocks.features.find(f => f.id === 'shop')!.stage;
    expect(mustFail(rich(player(need - 1)), { kind: 'shop_buy', shop: 'thu', slot: 0 }, thu())).toMatch(/chưa mở/);
  });

  it('sang kỳ thì lượt mua về 0 và ghi kỳ mới', () => {
    const s1 = mustOk(rich(player()), { kind: 'shop_buy', shop: 'thu', slot: 0, count: 2 }, thu()).state;
    const next = MON + DAY;
    const v = shopView(s1, 'thu', { now: next, content: thu(next).content })!;
    expect(v.offers[0]!.bought).toBe(0);
    expect(v.offers[0]!.left).toBe(2);
    const s2 = mustOk(s1, { kind: 'shop_buy', shop: 'thu', slot: 0, count: 2 }, thu(next)).state;
    expect(s2.shops['thu']).toEqual({ period: dayKey(next, content.economy.daily), rolls: 0, bought: { '0': 2 } });
  });

  it('Tạp Hóa sang mốc giờ thì lượt mua về 0', () => {
    const shop = def('tap_hoa');
    const at = vn(11, 3, 11, 59);
    const s = rich(player(100, at));
    const o = shopView(s, 'tap_hoa', { now: at, content })!.offers.find(x => x.limit !== null)!;
    const s1 = mustOk(s, { kind: 'shop_buy', shop: 'tap_hoa', slot: o.slot, count: o.limit! }, ctxAt(at)).state;
    expect(shopView(s1, 'tap_hoa', { now: at, content })!.offers.find(x => x.slot === o.slot)!.left).toBe(0);
    const noon = vn(11, 3, 12);
    expect(shopPeriod(shop, noon, content)).not.toBe(shopPeriod(shop, at, content));
    for (const x of shopView(s1, 'tap_hoa', { now: noon, content })!.offers) expect(x.bought).toBe(0);
  });

  it('món trang bị: tier max theo chương của ải đã qua, phẩm cố định, result.equips', () => {
    const cleared = 100;
    const s = rich(player(cleared));
    const r = mustOk(s, { kind: 'shop_buy', shop: 'thu', slot: 2, count: 2 }, thu());
    expect(r.result.equips).toHaveLength(2);
    const tier = maxTierAt(content.stageChapter(cleared), content.equipment);
    for (const id of r.result.equips!) {
      const eq = r.state.equipment[id]!;
      expect(eq.tier).toBe(tier);
      expect(eq.rarity).toBe('rare');
      expect(eq.owner).toBeNull();
    }
    expect(r.result.reward).toEqual([]);
    expect(r.result.meta).toMatchObject({ count: 2, good: 'c' });
  });

  it('món trang bị không ghi phẩm quay theo drops.shop', () => {
    const shop: ShopDef = { ...TEST_SHOP, pool: [{ id: 'x', equip: { tier: 1 }, qty: 1, price: { item: 'vang', qty: 1 }, limit: 0 }] };
    const weights = content.equipment.drops.rarityWeights.shop;
    const s = rich(player());
    const r = mustOk({ ...s, equipBag: { ...s.equipBag, cap: 200 } }, { kind: 'shop_buy', shop: 'thu', slot: 0, count: 60 }, withShops(ctxAt(MON), [shop]));
    for (const id of r.result.equips!) expect(weights[r.state.equipment[id]!.rarity]).toBeGreaterThan(0);
  });

  it('cùng state cùng ctx cùng kết quả', () => {
    const s = rich(player());
    const a = mustOk(s, { kind: 'shop_buy', shop: 'thu', slot: 2, count: 3 }, thu(MON, 7));
    const b = mustOk(s, { kind: 'shop_buy', shop: 'thu', slot: 2, count: 3 }, thu(MON, 7));
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('kho trang bị không đủ chỗ bị từ chối', () => {
    const s = rich(player());
    const used = Object.keys(s.equipment).length;
    const full = { ...s, equipBag: { ...s.equipBag, cap: used } };
    expect(mustFail(full, { kind: 'shop_buy', shop: 'thu', slot: 2 }, thu())).toMatch(/Kho/);
    const one = { ...s, equipBag: { ...s.equipBag, cap: used + 1 } };
    mustFail(one, { kind: 'shop_buy', shop: 'thu', slot: 2, count: 2 }, thu());
    expect(mustOk(one, { kind: 'shop_buy', shop: 'thu', slot: 2 }, thu()).result.equips).toHaveLength(1);
  });

  it('chọn bộ: set bắt buộc, không nhận bộ sự kiện hay bộ lạ, ô chọn được hoặc ngẫu nhiên', () => {
    const s = rich(player());
    const ctx = thu();
    const sets = content.equipment.sets;
    const normal = sets.find(x => !x.event)!;
    const event = sets.find(x => x.event);
    mustFail(s, { kind: 'shop_buy', shop: 'thu', slot: 3 }, ctx);
    mustFail(s, { kind: 'shop_buy', shop: 'thu', slot: 3, set: 'khong_co' }, ctx);
    if (event) expect(mustFail(s, { kind: 'shop_buy', shop: 'thu', slot: 3, set: event.id }, ctx)).toMatch(/sự kiện/);
    mustFail(s, { kind: 'shop_buy', shop: 'thu', slot: 3, set: normal.id, equipSlot: 'nhan' as never }, ctx);

    const r = mustOk(s, { kind: 'shop_buy', shop: 'thu', slot: 3, set: normal.id, equipSlot: 'boots' }, ctx);
    const eq = r.state.equipment[r.result.equips![0]!]!;
    expect(eq.set).toBe(normal.id);
    expect(slotOf(eq, content.equipment)).toBe('boots');
    expect(eq.tier).toBe(1);

    const r2 = mustOk(s, { kind: 'shop_buy', shop: 'thu', slot: 3, set: normal.id, count: 3 }, ctx);
    for (const id of r2.result.equips!) expect(r2.state.equipment[id]!.set).toBe(normal.id);
  });

  it('món không cho chọn bộ thì từ chối set, equipSlot', () => {
    const s = rich(player());
    const set = content.equipment.sets.find(x => !x.event)!.id;
    mustFail(s, { kind: 'shop_buy', shop: 'thu', slot: 2, set }, thu());
    mustFail(s, { kind: 'shop_buy', shop: 'thu', slot: 0, equipSlot: 'boots' }, thu());
  });

  it('bộ cố định (equip.set): luôn ra đúng bộ, choose chỉ cho chọn ô, set khác bị từ chối', () => {
    const fixed: ShopDef = {
      ...TEST_SHOP, pool: [
        { id: 'gt', equip: { tier: 1, rarity: 'epic', set: 'ganhteam', choose: true }, qty: 1, price: { item: 'vang', qty: 1 }, limit: 0 },
        { id: 'gt_rand', equip: { tier: 1, set: 'ganhteam' }, qty: 1, price: { item: 'vang', qty: 1 }, limit: 0 }
      ]
    };
    const ctx = withShops(ctxAt(MON), [fixed]);
    const s = rich(player());
    const other = content.equipment.sets.find(x => !x.event && x.id !== 'ganhteam')!.id;
    expect(mustFail(s, { kind: 'shop_buy', shop: 'thu', slot: 0, set: other }, ctx)).toMatch(/ganhteam/);
    const r = mustOk(s, { kind: 'shop_buy', shop: 'thu', slot: 0, equipSlot: 'boots', count: 2 }, ctx);
    for (const id of r.result.equips!) {
      const eq = r.state.equipment[id]!;
      expect(eq.set).toBe('ganhteam');
      expect(eq.rarity).toBe('epic');
      expect(slotOf(eq, content.equipment)).toBe('boots');
    }
    expect(r.state.equipment[mustOk(s, { kind: 'shop_buy', shop: 'thu', slot: 0, set: 'ganhteam' }, ctx).result.equips![0]!]!.set).toBe('ganhteam');
    // Không choose: không chọn ô, bộ vẫn cố định.
    mustFail(s, { kind: 'shop_buy', shop: 'thu', slot: 1, equipSlot: 'boots' }, ctx);
    const r2 = mustOk(s, { kind: 'shop_buy', shop: 'thu', slot: 1, count: 3 }, ctx);
    for (const id of r2.result.equips!) expect(r2.state.equipment[id]!.set).toBe('ganhteam');
  });

  it('Gạch Cổng bán Sử Thi bộ Gánh Team cố định', () => {
    const good = def('gach_cong').pool.find(g => g.id === 'chon_bo_su_thi')!;
    expect(good.equip).toMatchObject({ set: 'ganhteam', rarity: 'epic', choose: true });
  });

  it('Xưởng Rèn đổi Bụi lấy trang bị chọn bộ bậc cao nhất đã mở', () => {
    const shop = def('xuong_ren');
    const slot = shop.pool.findIndex(g => g.equip?.choose && (g.minStage ?? 0) === 0);
    const good = shop.pool[slot]!;
    const set = content.equipment.sets.find(x => !x.event)!.id;
    const s = withItems(player(100), { [good.price.item]: good.price.qty });
    const r = mustOk(s, { kind: 'shop_buy', shop: 'xuong_ren', slot, set }, ctxAt(MON));
    expect(r.state.items[good.price.item]).toBe(0);
    const eq = r.state.equipment[r.result.equips![0]!]!;
    expect(eq.set).toBe(set);
    expect(eq.rarity).toBe(good.equip!.rarity);
    expect(eq.tier).toBe(maxTierAt(content.stageChapter(100), content.equipment));
    expect(r.state.shops['xuong_ren']!.period).toBe('all');
  });

  it('món shard cộng đúng mảnh riêng của tướng đang bày', () => {
    const s = rich(player());
    const ctx = thu();
    const o = shopView(s, 'thu', { now: MON, content: ctx.content })!.offers.find(x => x.good.id === 'e')!;
    const r = mustOk(s, { kind: 'shop_buy', shop: 'thu', slot: o.slot }, ctx);
    expect(r.result.reward).toEqual([{ item: `manh_${o.heroId}`, qty: 2 }]);
  });

  it('Chợ Đen trừ giá đã giảm', () => {
    const s = rich(player());
    const o = shopView(s, 'cho_den', { now: MON, content })!.offers.find(x => !x.good.equip)!;
    const r = mustOk(s, { kind: 'shop_buy', shop: 'cho_den', slot: o.slot }, ctxAt(MON));
    expect(r.result.cost).toEqual([o.price]);
    expect(o.price.qty).toBeLessThan(o.basePrice.qty);
  });

  it('sự kiện shop_bought đếm vào nhiệm vụ', () => {
    const ctx = thu();
    const quests = { ...ctx.content.quests, daily: [{ id: 'd_shop', event: 'shop_bought', target: 5, points: 10, goto: 'shop' as const }] };
    const qctx: Ctx = { ...ctx, content: { ...ctx.content, quests } };
    const s1 = mustOk(rich(player()), { kind: 'shop_buy', shop: 'thu', slot: 1, count: 3 }, qctx).state;
    expect(s1.quests.daily['d_shop']).toBe(3);
    const s2 = mustOk(s1, { kind: 'shop_buy', shop: 'thu', slot: 0 }, qctx).state;
    expect(s2.quests.daily['d_shop']).toBe(4);
  });
});

describe('shop_refresh', () => {
  it('giá tăng theo lần trong ngày, hết bảng thì hết lượt, sang ngày tính lại', () => {
    const shop = def('cho_den');
    const costs = shop.manual!.costs;
    let s = withItems(player(), { [shop.manual!.item]: costs.reduce((a, b) => a + b, 0) });
    const ctx = ctxAt(MON);
    for (let i = 0; i < costs.length; i++) {
      const v = shopView(s, 'cho_den', { now: MON, content })!;
      expect(v.refreshCost).toEqual({ item: shop.manual!.item, qty: costs[i] });
      expect(v.refreshLeft).toBe(costs.length - i);
      const r = mustOk(s, { kind: 'shop_refresh', shop: 'cho_den' }, ctx);
      expect(r.result.cost).toEqual([{ item: shop.manual!.item, qty: costs[i] }]);
      s = r.state;
    }
    expect(s.items[shop.manual!.item]).toBe(0);
    expect(s.daily.counters[shopRefreshCounter('cho_den')]).toBe(costs.length);
    const v = shopView(s, 'cho_den', { now: MON, content })!;
    expect(v.refreshCost).toBeNull();
    expect(v.refreshLeft).toBe(0);
    expect(mustFail(withItems(s, { kimcuong: 10_000 }), { kind: 'shop_refresh', shop: 'cho_den' }, ctx)).toMatch(/Hết lượt/);
    const tomorrow = MON + DAY;
    expect(shopView(s, 'cho_den', { now: tomorrow, content })!.refreshCost).toEqual({ item: shop.manual!.item, qty: costs[0] });
  });

  it('làm mới đổi hàng, rolls tăng 1, lượt mua về 0', () => {
    const ctx = thu();
    const shop: ShopDef = { ...def('cho_den'), id: 'thu' };
    const c = withShops(ctx, [shop]);
    let s = rich(player());
    const before = shopView(s, 'thu', { now: MON, content: c.content })!;
    const first = before.offers.find(o => !o.good.equip)!;
    s = mustOk(s, { kind: 'shop_buy', shop: 'thu', slot: first.slot }, c).state;
    const r = mustOk(s, { kind: 'shop_refresh', shop: 'thu' }, c);
    expect(r.state.shops['thu']).toEqual({ period: before.period, rolls: 1, bought: {} });
    const after = shopView(r.state, 'thu', { now: MON, content: c.content })!;
    const sig = (v: typeof before) => JSON.stringify(v.offers.map(o => [o.slot, o.heroId, o.discount]));
    expect(sig(after)).not.toBe(sig(before));
    for (const o of after.offers) expect(o.bought).toBe(0);
  });

  it('cửa hàng không cho làm mới tay, thiếu tiền, khóa, lạ đều bị từ chối, không âm', () => {
    const s = withItems(player(), { kimcuong: 10_000 });
    expect(mustFail(s, { kind: 'shop_refresh', shop: 'manh_tuong' }, ctxAt(MON))).toMatch(/không cho/);
    mustFail(s, { kind: 'shop_refresh', shop: 'khong_co' }, ctxAt(MON));
    const poor = withItems(player(), { kimcuong: def('cho_den').manual!.costs[0]! - 1 });
    expect(mustFail(poor, { kind: 'shop_refresh', shop: 'cho_den' }, ctxAt(MON))).toMatch(/Không đủ/);
    expectNoNegative(poor);
    const need = content.unlocks.features.find(f => f.id === 'shop')!.stage;
    mustFail(withItems(player(need - 1), { kimcuong: 10_000 }), { kind: 'shop_refresh', shop: 'cho_den' }, ctxAt(MON));
  });

  it('làm mới rồi sang kỳ thì hàng về theo kỳ mới, rolls về 0', () => {
    const s1 = mustOk(withItems(player(), { kimcuong: 10_000 }), { kind: 'shop_refresh', shop: 'thu' }, thu()).state;
    const next = MON + DAY;
    const fresh = shopView(player(), 'thu', { now: next, content: thu(next).content })!;
    const v = shopView(s1, 'thu', { now: next, content: thu(next).content })!;
    expect(v.offers).toEqual(fresh.offers);
  });
});

describe('món mảnh Linh Thú đang mang (pet active)', () => {
  const PET_SHOP: ShopDef = {
    id: 'thu_pet', feature: 'shop', refresh: { kind: 'weekly' },
    pool: [
      { id: 'a', item: 'kinhnghiem', qty: 100, price: { item: 'vang', qty: 50 }, limit: 2 },
      { id: 'p', pet: 'active', qty: 5, price: { item: 'vang', qty: 10 }, limit: 2 }
    ]
  };
  const SLOTTED: ShopDef = { ...PET_SHOP, id: 'thu_pet_o', slots: 2, pool: [
    { ...PET_SHOP.pool[0]!, weight: 1 }, { ...PET_SHOP.pool[1]!, weight: 1000 }, { id: 'b', item: 'da_cuonghoa', qty: 1, price: { item: 'vang', qty: 1 }, limit: 1, weight: 1 }
  ] };
  const ctx = () => withShops(ctxAt(MON), [PET_SHOP, SLOTTED]);
  const withPet = (s: PlayerState, active: string | null): PlayerState => ({ ...s, pets: { owned: { ho_bao: { level: 1, star: 1 }, kim_quy: { level: 1, star: 1 } }, active } });

  it('bày mảnh đúng con đang mang, đổi con mang là đổi món; mua nhận đúng mảnh', () => {
    const c = ctx();
    const s = rich(withPet(player(), 'kim_quy'));
    const o = shopView(s, 'thu_pet', { now: MON, content: c.content })!.offers.find(x => x.good.id === 'p')!;
    expect(o.item).toBe('manh_kim_quy');
    const swapped = shopView(withPet(s, 'ho_bao'), 'thu_pet', { now: MON, content: c.content })!.offers.find(x => x.good.id === 'p')!;
    expect(swapped.item).toBe('manh_ho_bao');
    const r = mustOk(s, { kind: 'shop_buy', shop: 'thu_pet', slot: o.slot, count: 2 }, c);
    expect(r.result.reward).toEqual([{ item: 'manh_kim_quy', qty: 10 }]);
    expectNoNegative(r.state);
  });

  it('chưa mang con nào thì không bày món pet, cửa hàng có ô vẫn đủ ô bằng món khác', () => {
    const c = ctx();
    const none = rich(withPet(player(), null));
    expect(shopView(none, 'thu_pet', { now: MON, content: c.content })!.offers.map(o => o.good.id)).toEqual(['a']);
    expect(shopView(none, 'thu_pet_o', { now: MON, content: c.content })!.offers.map(o => o.good.id).sort()).toEqual(['a', 'b']);
    expect(shopView(rich(player()), 'thu_pet', { now: MON, content: c.content })!.offers.map(o => o.good.id)).toEqual(['a']);
    mustFail(none, { kind: 'shop_buy', shop: 'thu_pet', slot: 1 }, c);
  });

  it('dữ liệu: Tiệm Đấu Trường bán mảnh Linh Thú đang mang 10 mảnh mỗi tuần', () => {
    const g = def('danh_vong').pool.filter(x => x.pet === 'active');
    expect(g.reduce((n, x) => n + x.qty * x.limit, 0)).toBe(10);
  });

  it('nút Đi lấy: mảnh Linh Thú tới Tiệm Đấu Trường, Chợ Đen, Tiệm Vàng Dư (còn khóa trước ải 270), Linh Thực chỉ tới Tạp Hóa', () => {
    const s = player(100);
    const shops = itemSources('manh_kim_quy', s, content).filter(x => x.kind === 'shop');
    expect(shops.map(x => x.id).sort()).toEqual(['cho_den', 'danh_vong', 'tiem_vang']);
    expect(shops.find(x => x.id === 'tiem_vang')!.unlocked).toBe(false);
    expect(itemSources('manh_kim_quy', player(270), content).find(x => x.id === 'tiem_vang')!.unlocked).toBe(true);
    expect(itemSources('linh_thuc', s, content).map(x => x.id)).toContain('tap_hoa');
  });
});

describe('Thứ Sáu Đen giảm 50% có trần tiết kiệm 600 kim cương mỗi người', () => {
  const BF = vn(11, 27, 12);
  const slotOfGood = (s: PlayerState, good: string) => shopView(s, 'quay_phu', { now: BF, content })!.offers.find(o => o.good.id === good)!;

  it('giảm tới hết trần rồi về giá không có boost, tổng tiết kiệm đúng 600, ngày thường không giảm', () => {
    let s = withItems(player(300, BF), { kimcuong: 100_000 });
    const before = s.items['kimcuong']!;
    let paid = 0;
    let full = 0;
    for (const good of ['thienthu_1', 'phe_1', 'thienthu_10', 'phe_10']) {
      const o = slotOfGood(s, good);
      expect(o.capped).toBeDefined();
      const n = o.left ?? 1;
      if (n <= 0) continue;
      full += o.capped!.noCap * n;
      const r = mustOk(s, { kind: 'shop_buy', shop: 'quay_phu', slot: o.slot, count: n }, ctxAt(BF));
      paid += r.result.cost![0]!.qty;
      s = r.state;
    }
    expect(before - s.items['kimcuong']!).toBe(paid);
    expect(full - paid).toBe(600);
    expect(s.events['thu_sau_den_2026']?.saved).toBe(600);
    // Đã chạm trần: món còn lại (nếu còn lượt) bán giá không có boost.
    const o = slotOfGood(s, 'thienthu_1');
    expect(o.capped!.left).toBe(0);
    expect(o.price.qty).toBe(o.capped!.noCap);
    expectNoNegative(s);
    // Ngày thường không có boost có trần.
    expect(shopView(player(300, vn(11, 30, 12)), 'quay_phu', { now: vn(11, 30, 12), content })!.offers[0]!.capped).toBeUndefined();
  });
});
