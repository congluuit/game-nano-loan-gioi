// Gói nạp qua grant_product, Nạp Đầu (ba mốc), Thẻ Tháng, Quỹ, VIP, Pass Mùa, quyền lợi treo máy.
import { describe, expect, it } from 'vitest';
import { passSeasonRange } from '@nxt/data';
import { freshState, idlePreview, IDLE_AD_COUNTER, makeCtx, passView, topupView } from '../src';
import type { Ctx, PlayerState } from '../src';
import { trackPass } from '../src/reducers/entitlements';
import { expectNoNegative, legacyRoster, mustFail, mustOk, run, withItems } from './helpers';
import { productReleased } from '../src/release';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** 10:00 giờ Việt Nam (thứ Ba), trong mùa pass 1. */
const T = Date.UTC(2026, 10, 3, 3, 0, 0);

const paid = (now: number, seed = 1, ok = true): Ctx => makeCtx(now, seed, false, undefined, () => ok);
const dev = (now: number): Ctx => makeCtx(now, 1, true);
const withCleared = (s: PlayerState, cleared: number): PlayerState => ({ ...s, campaign: { ...s.campaign, cleared } });
const base = (cleared = 20): PlayerState => withCleared({ ...freshState(T), idle: { ...freshState(T).idle, lastClaimAt: T } }, cleared);
const buy = (s: PlayerState, product: string, now = T) => mustOk(s, { kind: 'grant_product', product }, paid(now));
const gems = (s: PlayerState) => s.items['kimcuong'] ?? 0;
const content = makeCtx(T).content;

describe('grant_product', () => {
  it('chưa thanh toán thì từ chối, state không đổi', () => {
    const s = base();
    expect(mustFail(s, { kind: 'grant_product', product: 'kc_60' }, makeCtx(T))).toContain('Chưa thanh toán');
    expect(mustFail(s, { kind: 'grant_product', product: 'kc_60' }, paid(T, 1, false))).toContain('Chưa thanh toán');
    expect(mustFail(s, { kind: 'grant_product', product: 'khong_co' }, paid(T))).toContain('Không có gói');
  });

  it('gói kim cương: lần đầu nhân đôi, điểm VIP, tổng nạp, Nạp Đầu sang chờ nhận', () => {
    const s = base();
    const def = content.products.products.find(p => p.id === 'kc_60')!;
    const r1 = buy(s, 'kc_60');
    expect(gems(r1.state) - gems(s)).toBe(def.grants[0]!.qty * 2);
    expect(r1.state.items['vip_exp']).toBe(Math.floor(def.price * content.products.vipPerVnd));
    expect(r1.state.entitlements.paid).toBe(def.price);
    expect(r1.state.entitlements.firstTopup).toBe(1);
    expect(r1.result.meta).toMatchObject({ product: 'kc_60', first: true, firstTopup: true });
    expect(r1.result.events?.some(e => e.type === 'product_bought')).toBe(true);
    const r2 = buy(r1.state, 'kc_60');
    expect(gems(r2.state) - gems(r1.state)).toBe(def.grants[0]!.qty);
    expect(r2.result.meta?.['first']).toBe(false);
    expect(r2.state.entitlements.purchases['kc_60']!.total).toBe(2);
    expect(topupView(r2.state, { now: T, content }).products.find(p => p.def.id === 'kc_60')!.firstDouble).toBe(false);
  });

  it('chưa đủ minPrice thì Nạp Đầu chưa mở', () => {
    const cheap = { ...content, products: { ...content.products, firstTopup: { ...content.products.firstTopup, minPrice: 1e9 } } };
    const ctx: Ctx = { ...paid(T), content: cheap };
    const r = mustOk(base(), { kind: 'grant_product', product: 'kc_300' }, ctx);
    expect(r.state.entitlements.firstTopup).toBe(0);
  });

  it('quá lượt trong kỳ bị từ chối, sang kỳ mới mua lại được (ngày, tuần, tháng)', () => {
    const s = base();
    const d1 = buy(s, 'goi_ngay').state;
    expect(mustFail(d1, { kind: 'grant_product', product: 'goi_ngay' }, paid(T + 2 * HOUR))).toContain('Hết lượt');
    expect(topupView(d1, { now: T, content }).products.find(p => p.def.id === 'goi_ngay')).toMatchObject({ bought: 1, left: 0, available: false });
    const d2 = buy(d1, 'goi_ngay', T + DAY).state;
    expect(d2.entitlements.purchases['goi_ngay']).toMatchObject({ n: 1, total: 2 });

    const w1 = buy(s, 'goi_tuan').state;
    expect(mustFail(w1, { kind: 'grant_product', product: 'goi_tuan' }, paid(T + 4 * DAY))).toContain('Hết lượt'); // thứ Bảy cùng tuần
    buy(w1, 'goi_tuan', T + 6 * DAY); // thứ Hai tuần sau

    const m1 = buy(s, 'goi_thang').state;
    expect(mustFail(m1, { kind: 'grant_product', product: 'goi_thang' }, paid(T + 20 * DAY))).toContain('Hết lượt');
    buy(m1, 'goi_thang', T + 28 * DAY); // tháng 12
  });

  it('Thẻ Tháng: cộng ngày, mua lúc còn hạn thì nối tiếp', () => {
    const mc = content.products.monthlyCard;
    const r1 = buy(base(), 'the_thang');
    expect(r1.state.entitlements.monthlyCardUntil).toBe(T + mc.days * DAY);
    expect(gems(r1.state)).toBe(gems(base()) + 300);
    const r2 = buy(r1.state, 'the_thang', T + 10 * DAY);
    expect(r2.state.entitlements.monthlyCardUntil).toBe(T + 2 * mc.days * DAY);
    // Hết hạn rồi mua: tính từ lúc mua.
    const late = T + 100 * DAY;
    expect(buy(r2.state, 'the_thang', late).state.entitlements.monthlyCardUntil).toBe(late + mc.days * DAY);
  });

  it('gói quyền lợi một lần đang có thì từ chối', () => {
    const f = buy(base(), 'quy_truong_thanh').state;
    expect(f.entitlements.growthFund).toBe(true);
    expect(mustFail(f, { kind: 'grant_product', product: 'quy_truong_thanh' }, paid(T))).toBeTruthy();
    const n = buy(base(), 'bo_quang_cao').state;
    expect(n.entitlements.noAds).toBe(true);
    expect(mustFail(n, { kind: 'grant_product', product: 'bo_quang_cao' }, paid(T))).toBeTruthy();
    // Dev bật sẵn quyền lợi (không qua lượt mua) vẫn bị chặn.
    const devFund = mustOk(base(), { kind: 'dev_entitlement', fund: true }, dev(T)).state;
    expect(mustFail(devFund, { kind: 'grant_product', product: 'quy_truong_thanh' }, paid(T))).toContain('Đã có');
  });

  it('Pass: chưa mở tính năng thì từ chối; mua mở nhánh trả phí; Pass+ cộng plusLevels cấp; mùa sau mua lại được', () => {
    expect(mustFail(base(5), { kind: 'grant_product', product: 'pass_mua' }, paid(T))).toContain('Mở ở ải');
    const p = buy(base(), 'pass_mua').state;
    expect(p.entitlements.pass).toMatchObject({ season: 1, premium: true, exp: 0 });
    expect(mustFail(p, { kind: 'grant_product', product: 'pass_mua' }, paid(T))).toBeTruthy();
    expect(mustFail(p, { kind: 'grant_product', product: 'pass_mua_plus' }, paid(T))).toContain('Đã có Pass');
    const plus = buy(base(), 'pass_mua_plus').state;
    expect(plus.entitlements.pass.exp).toBe(content.pass.plusLevels * content.pass.expPerLevel);
    expect(passView(plus, { now: T, content }).level).toBe(content.pass.plusLevels);
    const s2 = passSeasonRange(2, content.pass).start + HOUR;
    const again = buy(p, 'pass_mua', s2).state;
    expect(again.entitlements.pass).toMatchObject({ season: 2, premium: true, exp: 0, free: [], paid: [] });
  });

  it('không âm sau chuỗi mua và nhận', () => {
    let s = base(300);
    for (const id of ['kc_60', 'kc_300', 'kc_980', 'goi_ngay', 'goi_tuan', 'goi_thang', 'the_thang', 'quy_truong_thanh', 'pass_mua', 'bo_quang_cao']) {
      s = buy(s, id).state;
    }
    s = mustOk(s, { kind: 'claim_first_topup' }, makeCtx(T)).state;
    s = mustOk(s, { kind: 'claim_monthly' }, makeCtx(T)).state;
    for (let i = 0; i < content.products.growthFund.milestones.length; i++) s = mustOk(s, { kind: 'claim_fund', index: i }, makeCtx(T)).state;
    expectNoNegative(s);
    expect(topupView(s, { now: T, content }).claimable).toBe(topupView(s, { now: T, content }).vip.claimable.length);
  });
});

describe('Nạp Đầu', () => {
  const ft = content.products.firstTopup;
  const claim = (s: PlayerState, now: number, tier?: number) =>
    mustOk(s, tier === undefined ? { kind: 'claim_first_topup' } : { kind: 'claim_first_topup', tier }, makeCtx(now));
  const shards = (s: PlayerState) => s.items['manh_lu_bo'] ?? 0;
  const tiers = (s: PlayerState, now: number) => topupView(s, { now, content }).firstTopup.tiers.map(t => t.status);

  it('chưa nạp thì từ chối; nạp rồi nhận Lữ Bố và quà mốc nạp, nhận lần hai bị từ chối', () => {
    // Lữ Bố nằm trong bộ khởi đầu: bỏ ra để thử nhánh tướng mới.
    const { lu_bo: _drop, ...heroes } = base().heroes;
    const s: PlayerState = { ...base(), heroes };
    expect(mustFail(s, { kind: 'claim_first_topup' }, makeCtx(T))).toContain('Chưa nạp');
    const b = buy(s, 'kc_60').state;
    const r = mustOk(b, { kind: 'claim_first_topup' }, makeCtx(T));
    expect(r.state.heroes['lu_bo']).toBeDefined();
    expect(r.result.gacha?.[0]).toMatchObject({ heroId: 'lu_bo', isNew: true, shards: 0 });
    expect(gems(r.state) - gems(b)).toBe(ft.reward.find(x => x.item === 'kimcuong')!.qty);
    expect(r.state.entitlements.firstTopup).toBe(1);
    expect(r.state.entitlements.firstTopupClaimed).toEqual([0]);
    expect(r.state.entitlements.firstTopupDay).toBe('2026-11-03');
    expect(r.result.meta).toMatchObject({ tier: 0, isNew: true });
    expect(r.result.events?.some(e => e.type === 'hero_obtained')).toBe(true);
    expect(mustFail(r.state, { kind: 'claim_first_topup', tier: 0 }, makeCtx(T))).toContain('rồi');
  });

  it('đã có Lữ Bố thì mốc nạp ra heroShards mảnh', () => {
    const owned = buy(legacyRoster(base()), 'kc_60').state;
    expect(owned.heroes['lu_bo']).toBeDefined();
    const r = claim(owned, T, 0);
    expect(shards(r.state)).toBe(shards(owned) + ft.heroShards);
    expect(r.result.gacha?.[0]).toMatchObject({ isNew: false, shards: ft.heroShards });
  });

  it('mốc ngày 2, ngày 3 mở theo ngày game kể từ ngày nhận mốc nạp, nhận tay từng mốc', () => {
    let s = buy(base(), 'kc_60', T).state;
    expect(tiers(s, T)).toEqual(['ready', 'locked', 'locked']);
    expect(mustFail(s, { kind: 'claim_first_topup', tier: 1 }, makeCtx(T))).toContain('Nhận quà nạp trước');
    s = claim(s, T, 0).state;
    expect(tiers(s, T)).toEqual(['claimed', 'wait', 'wait']);
    expect(topupView(s, { now: T, content }).firstTopup.tiers.map(t => t.inDays)).toEqual([0, 1, 2]);
    expect(mustFail(s, { kind: 'claim_first_topup', tier: 1 }, makeCtx(T))).toContain('Còn 1 ngày');
    expect(mustFail(s, { kind: 'claim_first_topup' }, makeCtx(T))).toContain('Còn 1 ngày');
    // 04:59 hôm sau vẫn là ngày game cũ (đổi ngày lúc 05:00 giờ Việt Nam).
    const before = Date.UTC(2026, 10, 3, 21, 59);
    expect(tiers(s, before)).toEqual(['claimed', 'wait', 'wait']);
    const d2 = Date.UTC(2026, 10, 3, 22, 1);
    expect(tiers(s, d2)).toEqual(['claimed', 'ready', 'wait']);
    expect(topupView(s, { now: d2, content }).firstTopup.claimable).toBe(1);
    const r2 = claim(s, d2);
    expect(r2.result.meta).toMatchObject({ tier: 1, shards: ft.days[0]!.heroShards });
    expect(r2.result.gacha).toBeUndefined();
    expect(shards(r2.state) - shards(s)).toBe(ft.days[0]!.heroShards);
    for (const x of ft.days[0]!.reward) expect((r2.state.items[x.item] ?? 0) - (s.items[x.item] ?? 0)).toBe(x.qty);
    s = r2.state;
    expect(s.entitlements.firstTopup).toBe(1);
    // Bỏ một ngày không đăng nhập: mốc ngày 3 vẫn chờ tới ngày thứ ba, rồi nhận được bất cứ lúc nào sau đó.
    const d5 = T + 4 * DAY;
    expect(tiers(s, d5)).toEqual(['claimed', 'claimed', 'ready']);
    const r3 = claim(s, d5, 2);
    for (const x of ft.days[1]!.reward) expect((r3.state.items[x.item] ?? 0) - (s.items[x.item] ?? 0)).toBe(x.qty);
    expect(r3.state.entitlements.firstTopup).toBe(2);
    expect(r3.state.entitlements.firstTopupClaimed).toEqual([0, 1, 2]);
    expect(mustFail(r3.state, { kind: 'claim_first_topup' }, makeCtx(d5))).toContain('đủ');
    expect(topupView(r3.state, { now: d5, content }).firstTopup.claimable).toBe(0);
    expectNoNegative(r3.state);
  });

  it('mốc ngày 3 nhận được trước mốc ngày 2 khi đã tới ngày', () => {
    let s = claim(buy(base(), 'kc_60', T).state, T, 0).state;
    s = claim(s, T + 2 * DAY, 2).state;
    expect(s.entitlements.firstTopupClaimed).toEqual([0, 2]);
    expect(s.entitlements.firstTopup).toBe(1);
    expect(claim(s, T + 2 * DAY).result.meta).toMatchObject({ tier: 1 });
  });

  it('tham số mốc hỏng bị từ chối', () => {
    const s = buy(base(), 'kc_60', T).state;
    for (const tier of [-1, 3, 1.5, Number.NaN]) {
      expect(mustFail(s, { kind: 'claim_first_topup', tier }, makeCtx(T))).toContain('Không có mốc');
    }
  });

  it('giá trị gói tính từ giá kim cương ở cửa hàng, không thổi phồng', () => {
    // Giá rẻ nhất sau giảm trung bình (Chợ Đen giảm 20 đến 60%, trung bình 40%): mảnh SSR 400/5 x 0,6 = 48, Đá Đột Phá
    // 200/30 x 0,6 = 4, kinh nghiệm 200/50.000 x 0,6 = 0,0024. Ba mốc: 300 + 30 x 48; 10 x 48 + 30 x 4; 10 x 48 + 50.000 x 0,0024.
    const v = topupView(base(), { now: T, content }).firstTopup.value;
    expect(v).toBe(Math.floor((300 + 30 * 48 + (10 * 48 + 30 * 4) + (10 * 48 + 50000 * 0.0024)) / 10) * 10);
    expect(v).toBe(2940);
  });
});

describe('Thẻ Tháng kim cương ngày', () => {
  it('một lần mỗi ngày game, ngày sau nhận lại, hết hạn thì thôi', () => {
    const s = base();
    expect(mustFail(s, { kind: 'claim_monthly' }, makeCtx(T))).toContain('Thẻ Tháng');
    const c = buy(s, 'the_thang').state;
    expect(topupView(c, { now: T, content }).monthly).toMatchObject({ active: true, daysLeft: 30, canClaim: true });
    const r1 = mustOk(c, { kind: 'claim_monthly' }, makeCtx(T));
    expect(gems(r1.state) - gems(c)).toBe(content.products.monthlyCard.gemDaily);
    expect(mustFail(r1.state, { kind: 'claim_monthly' }, makeCtx(T + 5 * HOUR))).toContain('rồi');
    expect(topupView(r1.state, { now: T, content }).monthly.canClaim).toBe(false);
    const r2 = mustOk(r1.state, { kind: 'claim_monthly' }, makeCtx(T + DAY));
    expect(gems(r2.state) - gems(r1.state)).toBe(content.products.monthlyCard.gemDaily);
    expect(mustFail(r2.state, { kind: 'claim_monthly' }, makeCtx(T + 31 * DAY))).toContain('hết hạn');
  });
});

describe('Quỹ Trưởng Thành', () => {
  it('cần mua quỹ, cần qua ải mốc, mỗi mốc một lần', () => {
    const m = content.products.growthFund.milestones;
    expect(mustFail(base(300), { kind: 'claim_fund', index: 0 }, makeCtx(T))).toContain('Chưa mua');
    const f = buy(base(m[0]!.stage - 1), 'quy_truong_thanh').state;
    expect(mustFail(f, { kind: 'claim_fund', index: 0 }, makeCtx(T))).toContain(`ải ${m[0]!.stage}`);
    const at = withCleared(f, m[1]!.stage);
    const tv = topupView(at, { now: T, content });
    expect(tv.claimable).toBe(2 + 1 + tv.vip.claimable.length); // hai mốc quỹ, Nạp Đầu, quà VIP từ điểm của gói quỹ
    const r = mustOk(at, { kind: 'claim_fund', index: 1 }, makeCtx(T));
    expect(gems(r.state) - gems(at)).toBe(m[1]!.reward[0]!.qty);
    expect(r.state.entitlements.fundClaimed).toEqual([1]);
    expect(mustFail(r.state, { kind: 'claim_fund', index: 1 }, makeCtx(T))).toContain('rồi');
    expect(mustFail(r.state, { kind: 'claim_fund', index: 2 }, makeCtx(T))).toContain('Chưa qua');
    expect(mustFail(r.state, { kind: 'claim_fund', index: 99 }, makeCtx(T))).toContain('Không có mốc');
    const total = m.reduce((a, x) => a + x.reward.reduce((b, y) => b + (y.item === 'kimcuong' ? y.qty : 0), 0), 0);
    expect(total).toBe(6000);
  });
});

describe('VIP', () => {
  it('nhận quà mỗi mốc một lần, mốc chưa đạt bị từ chối', () => {
    const lv3 = content.vip.levels[2]!;
    const s = mustOk(base(), { kind: 'dev_set_vip', exp: lv3.exp }, dev(T)).state;
    expect(topupView(s, { now: T, content }).vip).toMatchObject({ level: 3, claimable: [1, 2, 3], next: { level: 4 } });
    expect(mustFail(s, { kind: 'claim_vip', level: 4 }, makeCtx(T))).toContain('Chưa đạt');
    const r = mustOk(s, { kind: 'claim_vip', level: 2 }, makeCtx(T));
    expect(r.state.entitlements.vipClaimed).toEqual([2]);
    expect(mustFail(r.state, { kind: 'claim_vip', level: 2 }, makeCtx(T))).toContain('rồi');
    expect(mustFail(r.state, { kind: 'claim_vip', level: 0 }, makeCtx(T))).toContain('Không có');
    expect(topupView(r.state, { now: T, content }).vip.claimable).toEqual([1, 3]);
  });

  it('nạp đủ điểm thì lên cấp VIP', () => {
    const r = buy(base(), 'kc_300');
    expect(topupView(r.state, { now: T, content }).vip.level).toBe(1);
  });
});

describe('Pass Mùa', () => {
  const per = content.pass.expPerLevel;

  it('trackPass cộng n của activity_gained vào mùa hiện tại, mùa cũ về rỗng, tới trần', () => {
    const s = base();
    const ev = (n: number) => [{ type: 'activity_gained' as const, n }];
    const a = trackPass(s, ev(30), makeCtx(T));
    expect(a.entitlements.pass).toMatchObject({ season: 1, exp: 30 });
    expect(trackPass(a, [{ type: 'quest_claimed', n: 1 }], makeCtx(T))).toBe(a);
    const old: PlayerState = { ...a, entitlements: { ...a.entitlements, pass: { season: 1, premium: true, exp: 900, free: [1, 2], paid: [1] } } };
    const s2 = passSeasonRange(2, content.pass).start + HOUR;
    expect(trackPass(old, ev(15), makeCtx(s2)).entitlements.pass).toEqual({ season: 2, premium: false, exp: 15, free: [], paid: [] });
    expect(trackPass(a, ev(1e6), makeCtx(T)).entitlements.pass.exp).toBe(content.pass.levels * per);
    // Trước mùa 1 không cộng.
    expect(trackPass(s, ev(10), makeCtx(passSeasonRange(1, content.pass).start - HOUR))).toBe(s);
  });

  it('sang mùa thì passView về 0 (cấp, quyền trả phí, ô đã nhận)', () => {
    const s = mustOk(base(), { kind: 'dev_set_pass', exp: 10 * per, premium: true }, dev(T)).state;
    expect(passView(s, { now: T, content })).toMatchObject({ season: 1, level: 10, premium: true, claimable: 20 });
    const s2 = passSeasonRange(2, content.pass).start + HOUR;
    const v = passView(s, { now: s2, content });
    expect(v).toMatchObject({ season: 2, exp: 0, level: 0, premium: false, claimable: 0 });
    expect(v.endAt - v.startAt).toBe(content.pass.seasonDays * DAY);
  });

  it('điểm Hoạt Động từ nhiệm vụ ngày chảy vào pass qua apply', () => {
    const s = base();
    const idle = mustOk(s, { kind: 'claim_idle' }, makeCtx(T + HOUR)).state;
    const r = mustOk(idle, { kind: 'claim_quest', id: 'd_idle' }, makeCtx(T + HOUR));
    const pts = Number(r.result.meta?.['points'] ?? 0);
    expect(pts).toBeGreaterThan(0);
    expect(r.state.entitlements.pass).toMatchObject({ season: 1, exp: pts });
  });

  it('pass_claim: nhánh miễn phí luôn, nhánh trả phí chỉ khi premium', () => {
    const s = mustOk(base(), { kind: 'dev_set_pass', exp: 3 * per + 5 }, dev(T)).state;
    expect(passView(s, { now: T, content })).toMatchObject({ level: 3, inLevel: 5, claimable: 3 });
    expect(mustFail(s, { kind: 'pass_claim', level: 4 }, makeCtx(T))).toContain('Chưa đạt');
    const one = mustOk(s, { kind: 'pass_claim', level: 2 }, makeCtx(T));
    expect(one.state.entitlements.pass).toMatchObject({ free: [2], paid: [] });
    expect(one.result.meta?.['count']).toBe(1);
    const all = mustOk(one.state, { kind: 'pass_claim' }, makeCtx(T));
    expect(all.state.entitlements.pass).toMatchObject({ free: [1, 2, 3], paid: [] });
    expect(all.result.meta?.['count']).toBe(2);
    expect(mustFail(all.state, { kind: 'pass_claim' }, makeCtx(T))).toContain('Không có');
    // Mua pass sau đó: các cấp đã đạt mở nhánh trả phí.
    const prem = buy(all.state, 'pass_mua').state;
    expect(passView(prem, { now: T, content }).claimable).toBe(3);
    const p = mustOk(prem, { kind: 'pass_claim' }, makeCtx(T));
    expect(p.state.entitlements.pass.paid).toEqual([1, 2, 3]);
    const expectGems = content.pass.premium.slice(0, 3).flat().filter(x => x.item === 'kimcuong').reduce((a, x) => a + x.qty, 0);
    expect(gems(p.state) - gems(prem)).toBe(expectGems);
    expect(passView(p.state, { now: T, content }).claimable).toBe(0);
  });

  it('chưa mở tính năng pass thì không nhận, không có chấm đỏ', () => {
    const s = mustOk(base(5), { kind: 'dev_set_pass', exp: 2 * per }, dev(T)).state;
    expect(passView(s, { now: T, content })).toMatchObject({ unlocked: false, claimable: 0 });
    expect(mustFail(s, { kind: 'pass_claim' }, makeCtx(T))).toContain('mở ở ải');
  });
});

describe('quyền lợi treo máy', () => {
  const capHours = (s: PlayerState, now: number) => idlePreview(s, now, content).capMs / HOUR;

  it('trần cộng giờ Thẻ Tháng khi còn hạn và VIP', () => {
    const s = base(20);
    const c0 = capHours(s, T);
    const card = buy(s, 'the_thang').state;
    expect(capHours(card, T)).toBe(c0 + content.products.monthlyCard.idleHours);
    expect(capHours(card, T + 31 * DAY)).toBe(c0);
    const vip5 = mustOk(card, { kind: 'dev_set_vip', exp: content.vip.levels[4]!.exp }, dev(T)).state;
    expect(capHours(vip5, T)).toBe(c0 + content.products.monthlyCard.idleHours + 4);
    // claim_idle tính theo trần mới.
    const r = mustOk(vip5, { kind: 'claim_idle' }, makeCtx(T + 3 * DAY));
    expect(r.result.meta?.['elapsedMs']).toBe((c0 + 8) * HOUR);
  });

  it('lượt nhận nhanh thêm theo Thẻ Tháng và VIP, giá như lượt cuối bảng', () => {
    const gem = content.idle.quick.gem;
    const free = content.idle.quick.free ?? 0;
    let s = withItems(buy(base(20), 'the_thang').state, { kimcuong: 100000 });
    s = mustOk(s, { kind: 'dev_set_vip', exp: content.vip.levels[7]!.exp }, dev(T)).state;
    const max = free + gem.length + content.products.monthlyCard.quickExtra + 1;
    expect(idlePreview(s, T, content).quick).toMatchObject({ max, left: max });
    for (let i = 0; i < max; i++) {
      const r = mustOk(s, { kind: 'quick_idle' }, makeCtx(T, i + 1));
      expect(r.result.cost).toEqual(i < free ? [] : [{ item: 'kimcuong', qty: gem[Math.min(i - free, gem.length - 1)] }]);
      s = r.state;
    }
    expect(idlePreview(s, T, content).quick).toMatchObject({ left: 0, gem: null });
    expect(mustFail(s, { kind: 'quick_idle' }, makeCtx(T))).toContain('Hết lượt');
    // Không quyền lợi: đúng bảng gốc.
    expect(idlePreview(base(20), T, content).quick.max).toBe(free + gem.length);
    expectNoNegative(s);
  });

  it('Bỏ Quảng Cáo: claim_idle tự nhân đôi không cần ctx.ad, không tốn lượt, xem trước phản ánh đúng', () => {
    const plain = base(20);
    const s = buy(plain, 'bo_quang_cao').state;
    const later = T + 5 * HOUR;
    const pv = idlePreview(s, later, content);
    expect(pv.autoDouble).toBe(true);
    expect(idlePreview(plain, later, content).autoDouble).toBe(false);
    const gold = (r: { item: string; qty: number }[]) => r.find(x => x.item === 'vang')?.qty ?? 0;
    expect(gold(pv.reward)).toBe(gold(idlePreview(plain, later, content).reward) * content.idle.ad.mult);
    const r = mustOk(s, { kind: 'claim_idle' }, makeCtx(later, 7));
    expect(r.result.meta).toMatchObject({ mult: content.idle.ad.mult, auto: true });
    expect(gold(r.result.reward)).toBe(gold(pv.reward));
    expect(r.state.daily.counters[IDLE_AD_COUNTER] ?? 0).toBe(0);
    // ad: true cũng không đòi ctx.ad.
    const r2 = run(s, { kind: 'claim_idle', ad: true }, makeCtx(later, 7));
    expect(r2.ok).toBe(true);
  });
});

describe('lệnh dev', () => {
  it('chỉ chạy ở bản dev, kiểm đầu vào', () => {
    const s = base();
    expect(mustFail(s, { kind: 'dev_set_vip', exp: 10 }, makeCtx(T))).toContain('dev');
    expect(mustFail(s, { kind: 'dev_set_pass', exp: 10 }, makeCtx(T))).toContain('dev');
    expect(mustFail(s, { kind: 'dev_entitlement', noAds: true }, makeCtx(T))).toContain('dev');
    expect(mustFail(s, { kind: 'dev_set_vip', exp: -1 }, dev(T))).toContain('không âm');
    expect(mustFail(s, { kind: 'dev_entitlement', monthlyDays: 1.5 }, dev(T))).toContain('không âm');
  });

  it('dev_entitlement đặt Thẻ Tháng, cờ, reset xóa hết', () => {
    const s = buy(base(), 'kc_60').state;
    const a = mustOk(s, { kind: 'dev_entitlement', monthlyDays: 3, noAds: true, fund: true }, dev(T)).state;
    expect(a.entitlements).toMatchObject({ monthlyCardUntil: T + 3 * DAY, noAds: true, growthFund: true, paid: s.entitlements.paid });
    const off = mustOk(a, { kind: 'dev_entitlement', monthlyDays: 0 }, dev(T)).state;
    expect(off.entitlements.monthlyCardUntil).toBe(0);
    const reset = mustOk(a, { kind: 'dev_entitlement', reset: true }, dev(T)).state;
    expect(reset.entitlements).toEqual(freshState(T).entitlements);
  });

  it('dev_set_pass reset về rỗng mùa hiện tại', () => {
    const s = mustOk(base(), { kind: 'dev_set_pass', exp: 500, premium: true }, dev(T)).state;
    const r = mustOk(s, { kind: 'dev_set_pass', reset: true }, dev(T)).state;
    expect(r.entitlements.pass).toEqual({ season: 1, premium: false, exp: 0, free: [], paid: [] });
  });
});

describe('topupView', () => {
  it('liệt kê đủ gói theo thứ tự dữ liệu, gói pass khóa khi chưa mở', () => {
    const v = topupView(base(5), { now: T, content });
    expect(v.unlocked).toBe(true);
    // Gói chưa mở bán lúc T (release.json product, skin) không hiện.
    expect(v.products.map(p => p.def.id)).toEqual(content.products.products.filter(p => productReleased(content, p, T)).map(p => p.id));
    const pass = v.products.find(p => p.def.id === 'pass_mua')!;
    expect(pass.available).toBe(false);
    expect(pass.block).toContain('Mở ở ải');
    const kc = v.products.find(p => p.def.id === 'kc_60')!;
    expect(kc).toMatchObject({ available: true, left: null, firstDouble: true, bought: 0 });
    expect(v.claimable).toBe(0);
    expect(v.fund.milestones).toHaveLength(content.products.growthFund.milestones.length);
  });
});
