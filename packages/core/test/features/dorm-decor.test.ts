// Khu Tập Thể 2: mua, bày, cất nội thất, mở ô, Tiện Nghi cộng Vàng treo máy, nâng cấp trạm, dọn save, kinh tế.
import { describe, expect, it } from 'vitest';
import { dormData, dormSlots, eventById, intimacyData } from '@nxt/data';
import type { DormZone } from '@nxt/data';
import { dormCard, dormDecorView, dormHeroPct, dormPoints, dormView, idlePreview, makeCtx, migrate, serverResolved } from '../../src';
import type { Command, Ctx, PlayerState } from '../../src';
import { expectNoNegative, mustFail, mustOk, setup, withItems } from '../helpers';

const HOUR = 3_600_000, DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 25, 3, 0, 0);
const at = (now: number, extra: Partial<Ctx> = {}): Ctx => ({ ...makeCtx(now, 7, true), ...extra });
const c = at(T0).content;
const { items, slots, maxPoints } = dormData.decor;

function player(cleared = 450): PlayerState {
  const { state } = setup({ now: T0 });
  return withItems({ ...state, campaign: { ...state.campaign, cleared }, idle: { ...state.idle, lastClaimAt: T0 } }, { vang: 100_000_000, hc_cannao: 999, meme_ticket: 99 });
}
const me = player();
const place = (slot: string, item: string): Command => ({ kind: 'dorm_place', slot, item });
const own = (s: PlayerState, ...ids: string[]) => withItems(s, Object.fromEntries(ids.map(i => [i, 1])));
/** Khu đầy: mở mọi ô, sở hữu mọi món, bày món nhiều điểm nhất. */
function full(now = T0, base = me): PlayerState {
  let s = own(base, ...items.map(x => x.item));
  for (const zone of ['san', 'tuong'] as DormZone[]) {
    for (let i = 0; i < slots[zone].price.length; i++) s = mustOk(s, { kind: 'dorm_slot', zone }, at(now)).state;
    const best = items.filter(x => x.zone === zone).sort((a, b) => b.points - a.points);
    dormSlots(zone).forEach((slot, i) => { s = mustOk(s, place(slot, best[i]!.item), at(now)).state; });
  }
  return s;
}
const qty = (r: { item: string; qty: number }[], id = 'vang') => r.find(x => x.item === id)?.qty ?? 0;
const preview = (s: PlayerState, now: number) => idlePreview(s, now, c);

describe('mua, bày, cất, mở ô', () => {
  it('mua trừ đúng giá, một lần; thiếu tiền, món lạ, món không bán thì chặn', () => {
    const r = mustOk(me, { kind: 'dorm_buy', item: 'nt_ban_co' }, at(T0));
    expect(r.result.cost).toEqual([{ item: 'vang', qty: 150_000 }]);
    expect(r.state.items['nt_ban_co']).toBe(1);
    expect(r.state.items['vang']).toBe(me.items['vang']! - 150_000);
    expect(mustFail(r.state, { kind: 'dorm_buy', item: 'nt_ban_co' }, at(T0))).toContain('Đã có');
    expect(mustFail({ ...me, items: { ...me.items, vang: 10 } }, { kind: 'dorm_buy', item: 'nt_ban_co' }, at(T0))).toContain('Đồng Xu Vàng');
    expect(mustFail(me, { kind: 'dorm_buy', item: 'vang' }, at(T0))).toContain('Không có món');
    expect(mustFail(me, { kind: 'dorm_buy', item: 'nt_long_lo_to' }, at(T0))).toContain('không bán');
    expect(mustFail(player(34), { kind: 'dorm_buy', item: 'nt_ban_co' }, at(T0))).toContain('chưa mở');
    expect(mustOk(me, { kind: 'dorm_buy', item: 'nt_su_tu_da' }, at(T0)).result.cost[0]!.item).toBe('hc_cannao');
    for (const k of ['dorm_buy', 'dorm_place', 'dorm_slot', 'dorm_upgrade'] as const) expect(serverResolved(k)).toBe(false);
  });

  it('bày: phải sở hữu, đúng chỗ, ô đã mở; đặt trùng thì chuyển chỗ, không nhân điểm', () => {
    const s = own(me, 'nt_ban_co', 'nt_xe_dap', 'nt_tranh_ngua_sat');
    expect(mustFail(me, place('s1', 'nt_ban_co'), at(T0))).toContain('Chưa có');
    expect(mustFail(s, place('t1', 'nt_ban_co'), at(T0))).toContain('ngoài sân');
    expect(mustFail(s, place('s1', 'nt_tranh_ngua_sat'), at(T0))).toContain('treo tường');
    expect(mustFail(s, place('s5', 'nt_ban_co'), at(T0))).toContain('chưa mở');
    expect(mustFail(s, place('x9', 'nt_ban_co'), at(T0))).toContain('Không có ô');
    expect(mustFail(s, place('s1', ''), at(T0))).toContain('trống');
    let a = mustOk(s, place('s1', 'nt_ban_co'), at(T0)).state;
    expect(mustFail(a, place('s1', 'nt_ban_co'), at(T0))).toContain('ở đây rồi');
    a = mustOk(a, place('s2', 'nt_ban_co'), at(T0)).state;
    expect(a.dorm!.put).toEqual({ s2: 'nt_ban_co' });
    a = mustOk(a, place('s1', 'nt_xe_dap'), at(T0)).state;
    a = mustOk(a, place('s2', 'nt_xe_dap'), at(T0)).state;
    expect(a.dorm!.put).toEqual({ s1: 'nt_ban_co', s2: 'nt_xe_dap' });
    expect(dormPoints(a)).toBe(24 + 30);
    a = mustOk(a, place('s2', ''), at(T0)).state;
    expect(dormPoints(a)).toBe(24);
    expect(a.items['nt_xe_dap']).toBe(1);
  });

  it('mọi bức nt_tranh_ của Ghép Tranh treo được', () => {
    const pics = Object.keys(c.items).filter(i => i.startsWith('nt_tranh_'));
    expect(pics).toHaveLength(12);
    for (const p of pics) expect(mustOk(own(me, p), place('t1', p), at(T0)).state.dorm!.put).toEqual({ t1: p });
  });

  it('mở ô theo thứ tự, giá tăng dần, hết ô thì chặn', () => {
    let s = me;
    slots.san.price.forEach((p, i) => {
      const r = mustOk(s, { kind: 'dorm_slot', zone: 'san' }, at(T0));
      expect(r.result.cost).toEqual([{ item: 'vang', qty: p }]);
      expect(dormDecorView(r.state).zones.san.slots.filter(x => x.open)).toHaveLength(slots.san.open + i + 1);
      s = r.state;
    });
    expect(mustFail(s, { kind: 'dorm_slot', zone: 'san' }, at(T0))).toContain('hết ô');
    expect(mustFail(me, { kind: 'dorm_slot', zone: 'bep' as DormZone }, at(T0))).toContain('Không có');
    expect(mustFail({ ...me, items: {} }, { kind: 'dorm_slot', zone: 'tuong' }, at(T0))).toContain('Không đủ');
    expectNoNegative(s);
  });
});

describe('Vàng treo máy', () => {
  it('tối đa đúng 5%, chỉ cộng Vàng, đúng bằng số màn Nhà hiện', () => {
    const s = full();
    expect(dormDecorView(s).raw).toBeGreaterThanOrEqual(maxPoints);
    expect(dormPoints(s)).toBe(maxPoints);
    const now = T0 + 10 * HOUR, v = preview(s, now);
    expect(v.cozyGold).toBe(Math.floor(qty(v.reward) * 0.05));
    const a = mustOk(s, { kind: 'claim_idle' }, at(now)).result, b = mustOk(me, { kind: 'claim_idle' }, at(now)).result;
    expect(a.meta!['dormGold']).toBe(v.cozyGold);
    expect(qty(a.reward) - qty(b.reward)).toBe(v.cozyGold);
    expect(a.reward.filter(r => r.item !== 'vang')).toEqual(b.reward.filter(r => r.item !== 'vang'));
  });

  it('nhân đôi bằng quảng cáo và Bỏ Quảng Cáo nhân cả phần này, vẫn đúng 5%', () => {
    const now = T0 + 5 * HOUR, ad = { ad: () => true };
    const s = full(), one = preview(s, now).cozyGold;
    const watched = mustOk(s, { kind: 'claim_idle', ad: true }, at(now, ad)).result;
    expect(watched.meta!['dormGold']).toBe(one * 2);
    const auto = { ...s, entitlements: { ...s.entitlements, noAds: true } };
    expect(preview(auto, now).cozyGold).toBe(one * 2);
    expect(mustOk(auto, { kind: 'claim_idle' }, at(now)).result.meta!['dormGold']).toBe(one * 2);
  });

  it('nhận nhanh cộng theo đồ đang bày, không đụng phần rương đang treo', () => {
    const s = full(), now = T0 + 3 * HOUR, v = preview(s, now);
    expect(v.quick.cozyGold).toBe(Math.floor(qty(v.quick.reward) * 0.05));
    const r = mustOk(s, { kind: 'quick_idle' }, at(now));
    expect(r.result.meta!['dormGold']).toBe(v.quick.cozyGold);
    expect(preview(r.state, now).cozyGold).toBe(v.cozyGold);
  });

  it('bày sát lúc thu thì không ăn phần treo trước đó; cất rồi bày lại không lời', () => {
    const now = T0 + 10 * HOUR;
    expect(preview(full(now), now).cozyGold).toBe(0);
    const half = preview(full(T0 + 5 * HOUR), now), whole = preview(full(), now);
    expect(half.cozyGold / whole.cozyGold).toBeCloseTo(0.5, 3);
    let s = full();
    const item = s.dorm!.put!['s1']!;
    for (let i = 1; i <= 9; i++) s = mustOk(s, place('s1', i % 2 ? '' : item), at(T0 + i * HOUR)).state;
    expect(preview(s, now).cozyGold).toBeLessThanOrEqual(whole.cozyGold);
    expect(preview(s, now).cozyGold).toBeGreaterThan(0);
  });

  it('rương đầy rồi mới bày thì không cộng; thu xong đợt sau tính đủ', () => {
    const cap = preview(me, T0).capMs, late = T0 + cap + HOUR;
    const s = full(late);
    expect(preview(s, late + 5 * HOUR).cozyGold).toBe(0);
    const next = mustOk(s, { kind: 'claim_idle' }, at(late + 5 * HOUR)).state;
    const v = preview(next, late + 9 * HOUR);
    expect(v.cozyGold).toBe(Math.floor(qty(v.reward) * 0.05));
  });

  it('không nhân chồng với tính năng khác, tua giờ ở bản dev vẫn khớp', () => {
    const s = mustOk(full(), { kind: 'dev_skip_time', ms: 4 * HOUR }, at(T0)).state;
    expect(preview(s, T0 + HOUR).cozyGold).toBe(Math.floor(qty(preview(s, T0 + HOUR).reward) * 0.05));
    const r = mustOk(s, { kind: 'claim_idle' }, at(T0 + HOUR)).result;
    expect(qty(r.meta!['idleBase'] as unknown as { item: string; qty: number }[]) + Number(r.meta!['dormGold'])).toBe(qty(r.reward));
  });

  it('sửa save: đồ không có, trùng, sai ô, điểm chốt quá cao đều không vượt mức', () => {
    const raw = JSON.parse(JSON.stringify(own(me, 'nt_ban_co'))) as Record<string, unknown>;
    raw['dorm'] = {
      jobs: [], rest: {}, day: '', used: 0, lv: { bep: 99, san: -1, kho: 3 }, open: { san: 99, tuong: 'x' },
      put: { s1: 'nt_ban_co', s2: 'nt_ban_co', s3: 'nt_ho_ca', t1: 'nt_ban_co', s99: 'nt_ban_co', s4: 7 }, cozy: { at: T0 + HOUR, sum: Number.MAX_SAFE_INTEGER }
    };
    const s = migrate(raw, T0 + DAY);
    expect(s.dorm).toMatchObject({ lv: { bep: 5 }, open: { san: slots.san.price.length }, put: { s1: 'nt_ban_co' } });
    expect(Object.keys(s.dorm!.put!)).toEqual(['s1']);
    const v = preview(s, T0 + 2 * HOUR);
    expect(v.cozyGold).toBeLessThanOrEqual(Math.floor(qty(v.reward) * 0.05));
    // Chưa qua migrate vẫn bị chặn ngay trong hàm tính.
    const wild = { ...me, dorm: { jobs: [], rest: {}, day: '', used: 0, put: Object.fromEntries(dormSlots('san').map(k => [k, 'nt_ho_ca'])) } };
    expect(dormPoints(wild)).toBe(0);
    expect(dormPoints(own(wild, 'nt_ho_ca'))).toBe(50);
    raw['dorm'] = { put: 'hong', cozy: 3, lv: null };
    expect(migrate(raw, T0).dorm).toEqual({ jobs: [], rest: {}, day: '', used: 0 });
    const good = full();
    expect(migrate(JSON.parse(JSON.stringify(good)), T0).dorm).toEqual(good.dorm);
  });
});

describe('nâng cấp trạm', () => {
  it('trừ vàng, lên từng cấp, hết cấp thì chặn; ca đang chạy giữ lương cũ', () => {
    const h = Object.keys(me.heroes)[0]!, other = Object.keys(me.heroes)[1]!;
    let s = mustOk(me, { kind: 'dorm_assign', station: 'san', heroes: [h], hours: 8 }, at(T0)).state;
    const pct = s.dorm!.jobs[0]!.pct, before = dormHeroPct(s, 'san', other, c);
    dormData.upgrade.price.forEach((p, i) => {
      const r = mustOk(s, { kind: 'dorm_upgrade', station: 'san' }, at(T0));
      expect(r.result.cost).toEqual([{ item: 'vang', qty: p }]);
      s = r.state;
      expect(dormView(s, { now: T0, content: c }).stations.find(x => x.id === 'san')!.level).toBe(i + 2);
    });
    expect(mustFail(s, { kind: 'dorm_upgrade', station: 'san' }, at(T0))).toContain('hết cấp');
    expect(mustFail(me, { kind: 'dorm_upgrade', station: 'kho' as 'san' }, at(T0))).toContain('trạm');
    expect(mustFail({ ...me, items: {} }, { kind: 'dorm_upgrade', station: 'san' }, at(T0))).toContain('Không đủ');
    expect(s.dorm!.jobs[0]!.pct).toBe(pct);
    expect(dormHeroPct(s, 'san', other, c)).toBe(before + 8);
    expect(dormHeroPct(s, 'bep', other, c)).toBe(dormHeroPct(me, 'bep', other, c));
  });

  it('hết cấp vẫn trong mức kinh tế', () => {
    const best = dormData.perStation * 24 * (100 + dormData.hobbyPct + dormData.bondPct * intimacyData.levels.length + dormData.upgrade.pct * dormData.upgrade.price.length);
    const san = dormData.stations.find(s => s.id === 'san')!;
    expect((best * san.expMinutes!) / 100 / 1440).toBeLessThan(0.13);
    expect(best / 800).toBeLessThan(intimacyData.giftsPerDay);
    expect((best / 800) * intimacyData.gifts.find(g => g.id === 'gio_rau')!.points).toBeLessThan(150);
  });
});

describe('Lô Tô và bản tóm tắt', () => {
  it('kín tờ Lô Tô đầu tiên tặng lồng quay, các tờ sau không tặng nữa', () => {
    const id = 'tet_2027_loto', ctx = at(Date.parse(eventById(id)!.start!) + HOUR);
    let s = mustOk(setup({ now: ctx.now }).state, { kind: 'dev_set_cleared', stage: 60 }, ctx).state;
    s = mustOk(s, { kind: 'dev_event_game', event: id, turns: 200 }, ctx).state;
    const gifts: number[] = [];
    while (gifts.length < 2) {
      const r = mustOk(s, { kind: 'loto_call', event: id }, ctx);
      if (r.result.meta!['full']) gifts.push(qty(r.result.reward, 'nt_long_lo_to'));
      s = r.state;
    }
    expect(gifts).toEqual([1, 0]);
    expect(s.items['nt_long_lo_to']).toBe(1);
  });

  it('bản tóm tắt chỉ có đồ bày, cấp trạm, điểm, tướng; không lộ kho hay giờ ca', () => {
    const h = Object.keys(me.heroes)[0]!;
    const s = mustOk(full(), { kind: 'dorm_assign', station: 'vuon', heroes: [h], hours: 4 }, at(T0)).state;
    const card = dormCard(s, { now: T0, content: c });
    expect(Object.keys(card).sort()).toEqual(['busy', 'crew', 'lv', 'points', 'put']);
    expect(card.crew.length).toBeLessThanOrEqual(6);
    expect(card.crew[0]).toMatchObject({ id: h, st: 'vuon', slot: 0, done: false });
    for (const m of card.crew) for (const k of Object.keys(m)) expect(['id', 'skin', 'st', 'slot', 'done']).toContain(k);
    expect(card.points).toBe(500);
  });
});
