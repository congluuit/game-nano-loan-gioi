import { describe, expect, it } from 'vitest';
import type { BannerDef } from '@nxt/data';
import { apply, defaultContent, freshState as realFreshState, freeCounterKey, gachaStatus, makeCtx as realMakeCtx, migrate, shardItem, ssrRateAt } from '../src';
import type { Ctx, GachaPull, PlayerState } from '../src';
import { freshHero } from '../src/migrate';
import { expectNoNegative, mustFail, mustOk, NOW, setup as realSetup, withItems } from './helpers';

const DAY = 24 * 60 * 60 * 1000;
const real = defaultContent();
// Test cũ đo tỷ lệ, pity: bỏ bảo đảm lượt đầu (firstPull, có test riêng ở cuối file) và mở sẵn Chiêu Mộ (ải 10).
const content = { ...real, gacha: { ...real.gacha, firstPull: undefined } };
const g = content.gacha;
const SUMMON_AT = real.unlocks.features.find(f => f.id === 'summon')!.stage;
const opened = (s: PlayerState): PlayerState => ({ ...s, campaign: { ...s.campaign, cleared: Math.max(s.campaign.cleared, SUMMON_AT) } });
const makeCtx = (now: number, seed: number, dev = false): Ctx => ({ ...realMakeCtx(now, seed, dev), content });
const freshState = (now: number) => opened(realFreshState(now));
const setup = (opts: Parameters<typeof realSetup>[0] = {}) => {
  const { state, ctx } = realSetup(opts);
  return { state: opened(state), ctx: { ...ctx, content } };
};
const banner = (id: string) => g.banners.find(b => b.id === id)!;
const rarityOf = (id: string) => content.sim.heroes[id]!.rarity;
const ssrIds = content.heroOrder.filter(id => rarityOf(id) === 'SSR' && !g.limitedOnly.includes(id));
const rIds = content.heroOrder.filter(id => rarityOf(id) === 'R');

/** Ctx có thêm banner (bản sao chỉnh sửa) bên cạnh dữ liệu thật. */
function ctxWith(extra: BannerDef[], seed = 7, now = NOW): Ctx {
  return { ...makeCtx(now, seed), content: { ...content, gacha: { ...g, banners: [...g.banners, ...extra] } } };
}

/** Quay n lượt (theo lô 10) bằng apply trực tiếp, trả mọi lượt theo thứ tự. */
function pullMany(state: PlayerState, bannerId: string, n: number, ctx: Ctx, extra: { faction?: string } = {}) {
  const all: GachaPull[] = [];
  let s = state;
  for (let i = 0; i < n / 10; i++) {
    const r = apply(s, { kind: 'gacha_pull', banner: bannerId, count: 10, pay: 'ticket', ...extra }, ctx);
    if (!r.ok) throw new Error(r.error);
    s = r.state;
    all.push(...r.result.gacha!);
  }
  return { state: s, pulls: all };
}

const rich = (s: PlayerState) => withItems(s, { phu_thienthu: 1_000_000, phu_phe: 1_000_000, phu_thuong: 1_000_000 });

describe('gacha_pull: trả tiền', () => {
  it('phù đủ thì trừ đúng, thiếu thì từ chối và không trừ gì', () => {
    const { state, ctx } = setup();
    const s = withItems(state, { phu_thienthu: 11, kimcuong: 0 });
    const one = mustOk(s, { kind: 'gacha_pull', banner: 'thienthu', count: 1 }, ctx);
    expect(one.state.items['phu_thienthu']).toBe(10);
    expect(one.result.cost).toEqual([{ item: 'phu_thienthu', qty: 1 }]);
    expect(one.result.meta?.['pay']).toBe('ticket');
    expect(one.result.gacha).toHaveLength(1);
    const ten = mustOk(one.state, { kind: 'gacha_pull', banner: 'thienthu', count: 10 }, ctx);
    expect(ten.state.items['phu_thienthu']).toBe(0);
    expect(ten.result.gacha).toHaveLength(10);
    expectNoNegative(ten.state);
    const err = mustFail(ten.state, { kind: 'gacha_pull', banner: 'thienthu', count: 1 }, ctx);
    expect(err).toMatch(/Không đủ/);
    mustFail(withItems(state, { phu_thienthu: 9 }), { kind: 'gacha_pull', banner: 'thienthu', count: 10, pay: 'ticket' }, ctx);
  });

  it('banner Thiên Thư, Phe không nhận kim cương: phù mua ở Quầy Phù, hết phù thì từ chối và không trừ kim cương', () => {
    const { state, ctx } = setup();
    const s = withItems(state, { phu_thienthu: 0, phu_phe: 0, kimcuong: 99999 });
    expect(mustFail(s, { kind: 'gacha_pull', banner: 'thienthu', count: 1, pay: 'gem' }, ctx)).toMatch(/kim cương/);
    expect(mustFail(s, { kind: 'gacha_pull', banner: 'thienthu', count: 10 }, ctx)).toMatch(/Phù Thiên Thư/);
    expect(mustFail(s, { kind: 'gacha_pull', banner: 'phe', count: 1, faction: 'tamquoc' }, ctx)).toMatch(/Phù/);
    expectNoNegative(s);
  });

  it('chưa mở Chiêu Mộ thì từ chối', () => {
    const { state, ctx } = realSetup({ fresh: true });
    const s = withItems(state, { phu_thienthu: 10 });
    expect(mustFail(s, { kind: 'gacha_pull', banner: 'thienthu', count: 1 }, ctx)).toMatch(/Chiêu Mộ/);
  });

  it('banner không nhận kim cương thì từ chối pay gem', () => {
    const { state, ctx } = setup();
    const s = withItems(state, { kimcuong: 99999, phu_thuong: 0 });
    expect(mustFail(s, { kind: 'gacha_pull', banner: 'thuong', count: 10, pay: 'gem' }, ctx)).toMatch(/kim cương/);
  });

  it('pay ticket khi có kim cương vẫn không đụng kim cương', () => {
    const { state, ctx } = setup();
    const s = withItems(state, { phu_thienthu: 0, kimcuong: 5000 });
    mustFail(s, { kind: 'gacha_pull', banner: 'thienthu', count: 1, pay: 'ticket' }, ctx);
  });

  it('số lượt sai, banner lạ, cách trả lạ đều từ chối', () => {
    const { state, ctx } = setup();
    const s = rich(state);
    mustFail(s, { kind: 'gacha_pull', banner: 'thienthu', count: 5 as 1 }, ctx);
    mustFail(s, { kind: 'gacha_pull', banner: 'khong_co', count: 1 }, ctx);
    mustFail(s, { kind: 'gacha_pull', banner: 'thienthu', count: 1, pay: 'vang' as 'gem' }, ctx);
  });
});

describe('gacha_pull: lượt miễn phí', () => {
  it('một lần mỗi ngày game, sang ngày mới thì có lại', () => {
    const { state, ctx } = setup();
    const s = withItems(state, { phu_thuong: 0, kimcuong: 0 });
    expect(gachaStatus(s, 'thuong', ctx)!.free).toBe(1);
    const a = mustOk(s, { kind: 'gacha_pull', banner: 'thuong', count: 1 }, ctx);
    expect(a.result.meta?.['pay']).toBe('free');
    expect(a.result.cost).toEqual([]);
    expect(a.state.daily.counters[freeCounterKey('thuong')]).toBe(1);
    expect(gachaStatus(a.state, 'thuong', ctx)!.free).toBe(0);
    expect(mustFail(a.state, { kind: 'gacha_pull', banner: 'thuong', count: 1, pay: 'free' }, ctx)).toMatch(/miễn phí/);
    mustFail(a.state, { kind: 'gacha_pull', banner: 'thuong', count: 1 }, ctx);
    // Hết lượt miễn phí, có phù thì tự trả bằng phù.
    const b = mustOk(withItems(a.state, { phu_thuong: 1 }), { kind: 'gacha_pull', banner: 'thuong', count: 1 }, ctx);
    expect(b.result.meta?.['pay']).toBe('ticket');
    // Ngày game sau (qua 05:00 giờ Việt Nam) có lại một lượt.
    const next = makeCtx(NOW + DAY, 1);
    expect(gachaStatus(a.state, 'thuong', next)!.free).toBe(1);
    const c = mustOk(a.state, { kind: 'gacha_pull', banner: 'thuong', count: 1, pay: 'free' }, next);
    expect(c.state.daily.counters[freeCounterKey('thuong')]).toBe(1);
  });

  it('lượt miễn phí chỉ quay 1 lượt, banner không có miễn phí thì từ chối', () => {
    const { state, ctx } = setup();
    mustFail(state, { kind: 'gacha_pull', banner: 'thuong', count: 10, pay: 'free' }, ctx);
    mustFail(state, { kind: 'gacha_pull', banner: 'thienthu', count: 1, pay: 'free' }, ctx);
  });
});

// 100.000 lượt không giảm được: sai số 0,3% chỉ khoảng 2,2 độ lệch chuẩn của tỉ lệ SR ở cỡ mẫu này. Một ca chạy 1 tới 2 giây
// lúc máy rảnh nhưng quá 5 giây mặc định khi chạy pnpm -r test song song, nên nới hạn riêng hai ca này.
const BIG_RUN_MS = 60_000;

describe('gacha_pull: tỷ lệ và pity', () => {
  it('pity tắt: 100.000 lượt ra 70/25/5 trong sai số 0,3%', { timeout: BIG_RUN_MS }, () => {
    const off: BannerDef = { ...banner('thienthu'), id: 'thienthu_off', ssrPity: null, srEvery: null, softFrom: null };
    const ctx = ctxWith([off], 7);
    const { pulls } = pullMany(rich(freshState(NOW)), 'thienthu_off', 100_000, ctx);
    const share = (r: string) => pulls.filter(p => p.rarity === r).length / pulls.length;
    expect(Math.abs(share('R') - 0.7)).toBeLessThan(0.003);
    expect(Math.abs(share('SR') - 0.25)).toBeLessThan(0.003);
    expect(Math.abs(share('SSR') - 0.05)).toBeLessThan(0.003);
  });

  it('pity bật: 100.000 lượt, giữa hai SSR không quá 60, giữa hai SR trở lên không quá 10', { timeout: BIG_RUN_MS }, () => {
    const ctx = makeCtx(NOW, 99);
    const { pulls } = pullMany(rich(freshState(NOW)), 'thienthu', 100_000, ctx);
    let lastSsr = -1;
    let lastSr = -1;
    let maxSsr = 0;
    let maxSr = 0;
    pulls.forEach((p, i) => {
      if (p.rarity === 'SSR') { maxSsr = Math.max(maxSsr, i - lastSsr); lastSsr = i; }
      if (p.rarity !== 'R') { maxSr = Math.max(maxSr, i - lastSr); lastSr = i; }
    });
    expect(maxSsr).toBeLessThanOrEqual(60);
    expect(maxSr).toBeLessThanOrEqual(10);
    const ssrShare = pulls.filter(p => p.rarity === 'SSR').length / pulls.length;
    const srShare = pulls.filter(p => p.rarity === 'SR').length / pulls.length;
    // Tỷ lệ thực tế khi có pity (ghi vào): tính đúng theo ssrRateAt là 1 / 18,75 lượt, khoảng 5,33% SSR.
    expect(Math.abs(ssrShare - 0.0533)).toBeLessThan(0.003);
    // Bảo đảm SR mỗi 10 lượt đẩy SR lên khoảng 25,7% (seed này ra 25,69%).
    expect(srShare).toBeGreaterThan(0.25);
    expect(srShare).toBeLessThan(0.265);
  });

  it('tăng mềm: lượt 49 là 5%, lượt 50 là 10%, lượt 59 là 55%, lượt 60 chắc chắn', () => {
    const b = banner('thienthu');
    expect(ssrRateAt(b, 49)).toBeCloseTo(0.05);
    expect(ssrRateAt(b, 50)).toBeCloseTo(0.1);
    expect(ssrRateAt(b, 59)).toBeCloseTo(0.55);
    expect(ssrRateAt(b, 60)).toBe(1);
    expect(ssrRateAt(banner('thuong'), 500)).toBe(0.01);
  });

  it('banner không có pityGroup không đếm pity', () => {
    const { state, ctx } = setup();
    const r = mustOk(rich(state), { kind: 'gacha_pull', banner: 'thuong', count: 10, pay: 'ticket' }, ctx);
    expect(r.state.gacha.pity).toEqual({});
    expect(gachaStatus(r.state, 'thuong', ctx)!.pityMax).toBeNull();
    expect(gachaStatus(r.state, 'thuong', ctx)!.srIn).toBeNull();
  });

  it('pity giữ khi đổi qua lại hai banner cùng nhóm', () => {
    const twin: BannerDef = { ...banner('thienthu'), id: 'thienthu_b', name: 'Thiên Thư B' };
    const ctx = ctxWith([twin], 5);
    let s = rich(freshState(NOW));
    s = { ...s, gacha: { ...s.gacha, pity: { thienthu: { ssr: 50, sr: 0 } } } };
    // Đổi qua lại từng lượt: số đếm nối tiếp nhau, tới lượt 60 kể từ SSR cuối thì chắc chắn SSR.
    let expected = 50;
    let gotSsr = false;
    for (let i = 0; i < 10 && !gotSsr; i++) {
      const id = i % 2 === 0 ? 'thienthu_b' : 'thienthu';
      const r = mustOk(s, { kind: 'gacha_pull', banner: id, count: 1 }, ctx);
      s = r.state;
      gotSsr = r.result.gacha![0]!.rarity === 'SSR';
      expected = gotSsr ? 0 : expected + 1;
      expect(s.gacha.pity['thienthu']!.ssr).toBe(expected);
      expect(gachaStatus(s, 'thienthu', ctx)!.pity).toBe(expected);
      expect(gachaStatus(s, 'thienthu_b', ctx)!.pity).toBe(expected);
    }
    expect(gotSsr).toBe(true);
    expect(s.gacha.pulls['thienthu']! + s.gacha.pulls['thienthu_b']!).toBeGreaterThan(0);
  });

  it('lượt thứ 60 chắc chắn SSR, lượt thứ 10 chắc chắn SR trở lên', () => {
    const { state, ctx } = setup();
    const s1 = { ...rich(state), gacha: { ...state.gacha, pity: { thienthu: { ssr: 59, sr: 0 } } } };
    for (let seed = 0; seed < 20; seed++) {
      const r = mustOk(s1, { kind: 'gacha_pull', banner: 'thienthu', count: 1 }, makeCtx(NOW, seed));
      expect(r.result.gacha![0]!.rarity).toBe('SSR');
      expect(r.state.gacha.pity['thienthu']).toEqual({ ssr: 0, sr: 0 });
    }
    const s2 = { ...rich(state), gacha: { ...state.gacha, pity: { thienthu: { ssr: 9, sr: 9 } } } };
    expect(gachaStatus(s2, 'thienthu', ctx)!.srIn).toBe(1);
    for (let seed = 0; seed < 20; seed++) {
      const r = mustOk(s2, { kind: 'gacha_pull', banner: 'thienthu', count: 1 }, makeCtx(NOW, seed));
      expect(r.result.gacha![0]!.rarity).not.toBe('R');
    }
  });

  it('cùng state cùng seed cho cùng kết quả', () => {
    const s = rich(freshState(NOW));
    const a = mustOk(s, { kind: 'gacha_pull', banner: 'thienthu', count: 10 }, makeCtx(NOW, 123));
    const b = mustOk(s, { kind: 'gacha_pull', banner: 'thienthu', count: 10 }, makeCtx(NOW, 123));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('gacha_pull: banner giới hạn, phe, thời gian', () => {
  it('tướng nổi bật khoảng 2/3 số SSR (50% cộng bảo đảm sau khi trượt), tướng limitedOnly không ra ở banner khác', () => {
    const ctx = makeCtx(NOW, 31);
    const { pulls } = pullMany(rich(freshState(NOW)), 'gioihan_na_tra', 20_000, ctx);
    const ssr = pulls.filter(p => p.rarity === 'SSR');
    const featured = ssr.filter(p => p.heroId === 'na_tra');
    expect(featured.every(p => p.featured)).toBe(true);
    expect(pulls.filter(p => p.featured).length).toBe(featured.length);
    expect(Math.abs(featured.length / ssr.length - 2 / 3)).toBeLessThan(0.05);
    // Không bao giờ trượt hai SSR liền nhau.
    for (let i = 1; i < ssr.length; i++) expect(ssr[i - 1]!.heroId !== 'na_tra' && ssr[i]!.heroId !== 'na_tra').toBe(false);
    const std = pullMany(rich(freshState(NOW)), 'thienthu', 5_000, makeCtx(NOW, 32)).pulls;
    expect(std.some(p => g.limitedOnly.includes(p.heroId))).toBe(false);
  });

  it('trượt tướng nổi bật thì ghi lost, SSR kế chắc chắn là tướng nổi bật và xóa lost; gachaStatus báo featuredSure', () => {
    const ctx = makeCtx(NOW, 5);
    let s = rich(freshState(NOW));
    let lostSeen = false, sureHit = false;
    for (let i = 0; i < 400 && !(lostSeen && sureHit); i++) {
      const before = s.gacha.pity['limited'];
      const r = apply(s, { kind: 'gacha_pull', banner: 'gioihan_na_tra', count: 1, pay: 'ticket' }, ctx);
      if (!r.ok) throw new Error(r.error);
      const pull = r.result.gacha![0]!;
      const after = r.state.gacha.pity['limited']!;
      if (pull.rarity === 'SSR') {
        if (before?.lost) { expect(pull.heroId).toBe('na_tra'); expect(after.lost).toBeUndefined(); sureHit = true; }
        else if (pull.heroId !== 'na_tra') {
          expect(after.lost).toBe(true);
          expect(gachaStatus(r.state, 'gioihan_na_tra', ctx)!.featuredSure).toBe(true);
          lostSeen = true;
        } else expect(after.lost).toBeUndefined();
      } else expect(after.lost).toBe(before?.lost);
      s = r.state;
    }
    expect(lostSeen && sureHit).toBe(true);
    // Banner khác không áp luật và không đụng cờ.
    expect(gachaStatus(s, 'thienthu', ctx)!.featuredSure).toBe(false);
  });

  it('cờ lost qua migrate giữ nguyên, giá trị lạ bị bỏ', () => {
    const base = freshState(NOW);
    const raw = JSON.parse(JSON.stringify({ ...base, gacha: { ...base.gacha, pity: { limited: { ssr: 3, sr: 1, lost: true }, thienthu: { ssr: 2, sr: 0, lost: 'x' } } } }));
    const m = migrate(raw, NOW);
    expect(m.gacha.pity['limited']).toEqual({ ssr: 3, sr: 1, lost: true });
    expect(m.gacha.pity['thienthu']).toEqual({ ssr: 2, sr: 0 });
  });

  it('banner hết hạn hoặc chưa mở thì từ chối', () => {
    const s = rich(freshState(NOW));
    const after = makeCtx(Date.parse('2026-11-15T05:00:00+07:00'), 1);
    expect(mustFail(s, { kind: 'gacha_pull', banner: 'gioihan_na_tra', count: 1 }, after)).toMatch(/không mở/);
    expect(gachaStatus(s, 'gioihan_na_tra', after)!.open).toBe(false);
    expect(gachaStatus(s, 'gioihan_na_tra', after)!.can1).toBe(false);
    const before = makeCtx(Date.parse('2026-11-01T04:59:00+07:00'), 1);
    mustFail(s, { kind: 'gacha_pull', banner: 'gioihan_na_tra', count: 1 }, before);
    mustOk(s, { kind: 'gacha_pull', banner: 'gioihan_na_tra', count: 1 }, makeCtx(NOW, 1));
  });

  it('banner phe chỉ ra tướng phe đã chọn, thiếu hoặc sai phe thì từ chối', () => {
    const s = rich(freshState(NOW));
    const ctx = makeCtx(NOW, 8);
    for (const faction of Object.keys(content.sim.factions)) {
      const { pulls } = pullMany(s, 'phe', 300, ctx, { faction });
      expect(pulls.every(p => content.sim.heroes[p.heroId]!.faction === faction)).toBe(true);
      expect(pulls.some(p => g.limitedOnly.includes(p.heroId))).toBe(false);
    }
    expect(mustFail(s, { kind: 'gacha_pull', banner: 'phe', count: 1 }, ctx)).toMatch(/chọn phe/);
    mustFail(s, { kind: 'gacha_pull', banner: 'phe', count: 1, faction: 'khong_co' }, ctx);
  });
});

describe('gacha_pull: tướng, mảnh, lịch sử, Ước Nguyện', () => {
  it('tướng mới vào heroes, trùng ra mảnh theo bậc và cộng vào reward', () => {
    const { ctx } = setup();
    const empty = { ...rich(freshState(NOW)), heroes: {} };
    const a = mustOk(empty, { kind: 'gacha_pull', banner: 'thienthu', count: 1 }, ctx);
    const first = a.result.gacha![0]!;
    expect(first.isNew).toBe(true);
    expect(first.shards).toBe(0);
    expect(a.state.heroes[first.heroId]).toBeDefined();
    expect(a.state.heroes[first.heroId]!.star).toBe(content.progression.starStart[first.rarity]);

    const owned = { ...empty, heroes: Object.fromEntries(content.heroOrder.map(id => [id, freshHero(id)])) };
    const r = mustOk(owned, { kind: 'gacha_pull', banner: 'thienthu', count: 10 }, ctx);
    let total = 0;
    for (const p of r.result.gacha!) {
      expect(p.isNew).toBe(false);
      expect(p.shards).toBe(g.dupeShards[p.rarity]);
      total += p.shards;
    }
    expect(r.result.reward.reduce((n, x) => n + x.qty, 0)).toBe(total);
    for (const x of r.result.reward) expect(r.state.items[x.item]).toBe((owned.items[x.item] ?? 0) + x.qty);
    expect(r.result.reward.every(x => x.item.startsWith('manh_'))).toBe(true);
    expectNoNegative(r.state);
  });

  it('cùng một tướng ra hai lần trong một lô 10: lần đầu mới, lần sau là mảnh', () => {
    // Bản sao banner chỉ có bậc R để hai lượt dễ trùng nhau.
    const onlyR: BannerDef = { ...banner('thuong'), id: 'chi_r', rates: { R: 1, SR: 0, SSR: 0, UR: 0 } };
    const ctx = ctxWith([onlyR], 3);
    const s = { ...rich(freshState(NOW)), heroes: {} };
    const r = mustOk(s, { kind: 'gacha_pull', banner: 'chi_r', count: 10 }, ctx);
    const seen = new Set<string>();
    for (const p of r.result.gacha!) {
      expect(p.isNew).toBe(!seen.has(p.heroId));
      seen.add(p.heroId);
    }
    expect(seen.size).toBeLessThanOrEqual(rIds.length);
    expect(r.result.gacha!.some(p => !p.isNew)).toBe(true);
  });

  it('lịch sử cắt còn 100, mới nhất ở cuối; pulls cộng theo banner', () => {
    const ctx = makeCtx(NOW, 4);
    const { state, pulls } = pullMany(rich(freshState(NOW)), 'thienthu', 110, ctx);
    expect(state.gacha.history).toHaveLength(g.historyMax);
    expect(state.gacha.history.map(h => h.heroId)).toEqual(pulls.slice(-100).map(p => p.heroId));
    expect(state.gacha.history.at(-1)).toMatchObject({ at: NOW, banner: 'thienthu' });
    expect(state.gacha.pulls['thienthu']).toBe(110);
  });

  it('banner wish tích điểm Ước Nguyện mỗi 100 lượt, banner khác không tích', () => {
    const ctx = makeCtx(NOW, 6);
    const a = pullMany(rich(freshState(NOW)), 'thienthu', 250, ctx).state;
    expect(a.gacha.wish).toBe(2);
    expect(a.gacha.wishPulls).toBe(50);
    expect(gachaStatus(a, 'thienthu', ctx)).toMatchObject({ wish: 2, wishPulls: 50 });
    const b = pullMany(a, 'thuong', 100, ctx).state;
    expect(b.gacha.wish).toBe(2);
    expect(b.gacha.wishPulls).toBe(50);
  });
});

describe('claim_wish', () => {
  const target = ssrIds[0]!;
  const withWish = (s: PlayerState, wish: number) => ({ ...s, gacha: { ...s.gacha, wish } });

  it('đủ điểm: chưa có thì mở tướng, có rồi thì nhận mảnh', () => {
    const { ctx } = setup();
    const s = withWish({ ...freshState(NOW), heroes: {} }, 7);
    const a = mustOk(s, { kind: 'claim_wish', heroId: target }, ctx);
    expect(a.state.gacha.wish).toBe(7 - g.wish.cost);
    expect(a.state.heroes[target]).toBeDefined();
    expect(a.result.gacha).toEqual([{ heroId: target, rarity: 'SSR', isNew: true, shards: 0, featured: false }]);
    const b = mustOk(a.state, { kind: 'claim_wish', heroId: target }, ctx);
    expect(b.state.gacha.wish).toBe(7 - 2 * g.wish.cost);
    expect(b.result.gacha![0]).toMatchObject({ isNew: false, shards: g.dupeShards.SSR });
    expect(b.state.items[shardItem(target)]).toBe((a.state.items[shardItem(target)] ?? 0) + g.dupeShards.SSR);
    expectNoNegative(b.state);
  });

  it('thiếu điểm, tướng không phải SSR, tướng giới hạn, tướng lạ đều từ chối', () => {
    const { state, ctx } = setup();
    expect(mustFail(withWish(state, g.wish.cost - 1), { kind: 'claim_wish', heroId: target }, ctx)).toMatch(/Cần/);
    const s = withWish(state, 99);
    mustFail(s, { kind: 'claim_wish', heroId: rIds[0]! }, ctx);
    mustFail(s, { kind: 'claim_wish', heroId: g.limitedOnly[0]! }, ctx);
    mustFail(s, { kind: 'claim_wish', heroId: 'khong_co' }, ctx);
  });
});

describe('gachaStatus', () => {
  it('điền đủ trường, can1 và can10 xét mọi cách trả', () => {
    const { state, ctx } = setup();
    const none = withItems(state, { phu_thienthu: 0, kimcuong: 0, phu_thuong: 0 });
    expect(gachaStatus(none, 'khong_co', ctx)).toBeNull();
    expect(gachaStatus(none, 'thienthu', ctx)).toMatchObject({
      open: true, pity: 0, pityMax: 60, srIn: 10, nextSsrRate: 0.05, free: 0, tickets: 0, can1: false, can10: false
    });
    expect(gachaStatus(withItems(none, { kimcuong: 99999 }), 'thienthu', ctx)).toMatchObject({ can1: false, can10: false });
    expect(gachaStatus(withItems(none, { phu_thienthu: 1 }), 'thienthu', ctx)).toMatchObject({ can1: true, can10: false });
    expect(gachaStatus(withItems(none, { phu_thienthu: 10 }), 'thienthu', ctx)).toMatchObject({ tickets: 10, can1: true, can10: true });
    expect(gachaStatus(none, 'thuong', ctx)).toMatchObject({ free: 1, can1: true, can10: false });
    const soft = { ...none, gacha: { ...none.gacha, pity: { thienthu: { ssr: 52, sr: 3 } } } };
    const st = gachaStatus(soft, 'thienthu', ctx)!;
    expect(st.pity).toBe(52);
    expect(st.srIn).toBe(7);
    expect(st.nextSsrRate).toBeCloseTo(0.05 + 0.05 * 4);
  });
});

describe('migrate gacha', () => {
  it('save v3 có pityThienThu = 12 ra pity.thienthu.ssr = 12', () => {
    const v3 = { ...freshState(NOW), v: 3, gacha: { pityThienThu: 12, pityLimited: 0, history: [] } };
    const s = migrate(JSON.parse(JSON.stringify(v3)), NOW);
    expect(s.gacha.pity['thienthu']).toEqual({ ssr: 12, sr: 0 });
    expect(s.gacha.pity['limited']).toEqual({ ssr: 0, sr: 0 });
    expect(gachaStatus(s, 'thienthu', makeCtx(NOW, 1))!.pity).toBe(12);
  });
});

describe('dev_set_gacha', () => {
  it('đặt điểm Ước Nguyện và pity, chỉ ở bản dev', () => {
    const s = setup().state;
    mustFail(s, { kind: 'dev_set_gacha', wish: 3 }, makeCtx(NOW, 1));
    const ctx = makeCtx(NOW, 1, true);
    const r = mustOk(s, { kind: 'dev_set_gacha', wish: 3, pity: { group: 'thienthu', ssr: 59 } }, ctx);
    expect(r.state.gacha.wish).toBe(3);
    expect(r.state.gacha.pity['thienthu']).toEqual({ ssr: 59, sr: 0 });
    mustFail(s, { kind: 'dev_set_gacha', wish: -1 }, ctx);
    // Lượt kế ở pity 59 là lượt 60: chắc chắn SSR.
    const pulled = mustOk(withItems(r.state, { phu_thienthu: 1 }), { kind: 'gacha_pull', banner: 'thienthu', count: 1 }, ctx);
    expect(pulled.result.gacha?.[0]?.rarity).toBe('SSR');
  });
});

describe('luồng người mới: lượt Thiên Thư đầu chắc SSR (banners.json firstPull)', () => {
  const fp = real.gacha.firstPull!;
  const fresh = () => {
    const { state } = realSetup({ fresh: true });
    return withItems({ ...state, campaign: { ...state.campaign, cleared: SUMMON_AT } }, { phu_thienthu: 20 });
  };

  it('lượt đầu ra SSR trong pool với mọi seed, reset pity, đếm pulls; lượt sau quay thường', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const r = mustOk(fresh(), { kind: 'gacha_pull', banner: fp.banner, count: 1 }, realMakeCtx(NOW, seed));
      const p = r.result.gacha![0]!;
      expect(p.rarity).toBe('SSR');
      expect(fp.pool).toContain(p.heroId);
      expect(r.state.heroes[p.heroId]).toBeDefined();
      expect(r.state.gacha.pity['thienthu']).toEqual({ ssr: 0, sr: 0 });
      expect(r.state.gacha.pulls[fp.banner]).toBe(1);
      expect(gachaStatus(r.state, fp.banner, realMakeCtx(NOW, seed))!.firstSsr).toBe(false);
      seen.add(p.heroId);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('lô 10 đầu tiên: lượt đầu chắc SSR, chín lượt còn lại theo tỷ lệ', () => {
    const r = mustOk(fresh(), { kind: 'gacha_pull', banner: fp.banner, count: 10 }, realMakeCtx(NOW, 5));
    expect(r.result.gacha![0]!.rarity).toBe('SSR');
    expect(fp.pool).toContain(r.result.gacha![0]!.heroId);
    expect(r.result.gacha).toHaveLength(10);
  });

  it('gachaStatus báo firstSsr khi chưa quay banner đó; banner khác không có bảo đảm', () => {
    const s = fresh();
    const ctx = realMakeCtx(NOW, 1);
    expect(gachaStatus(s, fp.banner, ctx)!.firstSsr).toBe(true);
    expect(gachaStatus(s, 'thuong', ctx)!.firstSsr).toBe(false);
    const done = { ...s, gacha: { ...s.gacha, pulls: { [fp.banner]: 3 } } };
    expect(gachaStatus(done, fp.banner, ctx)!.firstSsr).toBe(false);
  });
});
