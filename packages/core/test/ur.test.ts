// Bậc UR: mở tướng, lên sao, trùng tướng, không Mảnh Vạn Năng, Thức Tỉnh và Siêu
// Việt như SSR, gacha có rates.UR và pity UR theo pityGroup, Ước Nguyện không đổi UR, save cũ nạp không vỡ.
// Số liệu đọc từ ctx.content (progression.json, banners.json), không chép số trong JSON trừ mốc ghi rõ.
import { describe, expect, it } from 'vitest';
import { mergeReward } from '@nxt/data';
import type { BannerDef, Reward } from '@nxt/data';
import { apply, gachaStatus, heroInput, heroStatus, migrate, shardItem, transcendStatus, urRateAt } from '../src';
import type { Ctx, GachaPityUr, GachaPull, HeroState, PlayerState, UrPityDef } from '../src';
import { expectNoNegative, mustFail, mustOk, setup, withItems } from './helpers';

const { state: base, ctx } = setup();
const C = ctx.content;
const P = C.progression;
const T = P.transcend;
const isUr = (id: string) => C.sim.heroes[id]?.rarity === 'UR' && !C.sim.heroes[id]!.monster;
const UR_IDS = C.heroOrder.filter(isUr);
// UR chưa có trong save mẫu (save mẫu có bộ khởi điểm cũ gồm Tào Tháo, Ngộ Không là UR).
const UR = UR_IDS.find(id => !base.heroes[id])!;
const SSR = 'lu_bo';
const SUMMON_AT = C.unlocks.features.find(f => f.id === 'summon')!.stage;

const hero = (h: Partial<HeroState> = {}): HeroState => ({ level: 1, star: P.starStart.UR, awakened: false, transcend: 0, equip: [], artifactLv: 0, ...h });
const toItems = (cost: Reward) => Object.fromEntries(mergeReward(cost).map(c => [c.item, c.qty]));
const withHero = (s: PlayerState, id: string, h: Partial<HeroState> = {}): PlayerState => ({ ...s, heroes: { ...s.heroes, [id]: hero(h) } });

describe('dữ liệu UR', () => {
  it('có 10 tướng UR trong gacha, mỗi tướng có Chiêu Thiên Mệnh; số khởi điểm', () => {
    expect(UR_IDS).toHaveLength(10);
    for (const id of UR_IDS) expect(C.sim.heroes[id]!.transcend, id).toBeTruthy();
    expect(P.starStart.UR).toBe(P.starStart.SSR);
    expect(P.starMax.UR).toBe(P.starMax.SSR);
    expect(P.unlockShards.UR).toBe(50);
    expect(C.gacha.dupeShards.UR).toBe(50);
    expect(P.starShards.UR).toEqual([40, 60, 100, 120, 150, 180, 240]);
    expect(P.universalShard.UR).toBeUndefined();
    expect(P.rarityMult.UR).toBeGreaterThanOrEqual(P.rarityMult.SSR);
  });
});

describe('tiến trình UR', () => {
  it('unlock_hero tiêu unlockShards.UR mảnh riêng, vào ở sao khởi điểm UR', () => {
    const s = withItems(base, { [shardItem(UR)]: P.unlockShards.UR - 1 });
    expect(heroStatus(s, UR, C, ctx.now)!.canUnlock).toBe(false);
    expect(mustFail(s, { kind: 'unlock_hero', heroId: UR }, ctx)).toMatch(/Không đủ/);
    const r = mustOk(withItems(s, { [shardItem(UR)]: P.unlockShards.UR }), { kind: 'unlock_hero', heroId: UR }, ctx);
    expect(r.result.cost).toEqual([{ item: shardItem(UR), qty: P.unlockShards.UR }]);
    expect(r.state.heroes[UR]!.star).toBe(P.starStart.UR);
    expect(r.state.items[shardItem(UR)] ?? 0).toBe(0);
  });

  it('star_up theo starShards.UR từ sao khởi điểm tới tối đa, chỉ mảnh riêng', () => {
    const total = P.starShards.UR.reduce((a, b) => a + b, 0);
    let s = withItems(withHero(base, UR), { [shardItem(UR)]: total, manh_ssr: 999 });
    for (let star = P.starStart.UR; star < P.starMax.UR; star++) {
      const need = P.starShards.UR[star - P.starStart.UR]!;
      const st = heroStatus(s, UR, C, ctx.now)!;
      expect(st.starCost!.shards).toBe(need);
      expect(st.starCost!.universalItem).toBe('');
      expect(st.starCost!.universalMax).toBe(0);
      const r = mustOk(s, { kind: 'star_up', heroId: UR }, ctx);
      expect(r.result.cost).toEqual([{ item: shardItem(UR), qty: need }]);
      s = r.state;
    }
    expect(s.heroes[UR]!.star).toBe(P.starMax.UR);
    expect(s.items[shardItem(UR)] ?? 0).toBe(0);
    expect(s.items['manh_ssr']).toBe(999);
    expect(heroStatus(s, UR, C, ctx.now)!.starCost).toBeNull();
    expect(mustFail(s, { kind: 'star_up', heroId: UR }, ctx)).toMatch(/tối đa sao/);
  });

  it('star_up UR không nhận Mảnh Vạn Năng, thiếu mảnh riêng thì không lên được dù có manh_ssr', () => {
    const need = P.starShards.UR[0]!;
    const s = withItems(withHero(base, UR), { [shardItem(UR)]: need - 1, manh_ssr: 999 });
    expect(heroStatus(s, UR, C, ctx.now)!.canStar).toBe(false);
    expect(mustFail(s, { kind: 'star_up', heroId: UR, universal: 1 }, ctx)).toMatch(/không dùng Mảnh Vạn Năng/);
    expect(mustFail(s, { kind: 'star_up', heroId: UR }, ctx)).toMatch(/Không đủ/);
  });

  it('awaken như SSR: cần awaken.star sao, tiêu awaken.cost; điểm Lục theo bảng UR', () => {
    const items = toItems(P.awaken.cost);
    expect(mustFail(withItems(withHero(base, UR, { star: P.awaken.star - 1 }), items), { kind: 'awaken', heroId: UR }, ctx)).toMatch(/Cần/);
    const r = mustOk(withItems(withHero(base, UR, { star: P.awaken.star }), items), { kind: 'awaken', heroId: UR }, ctx);
    expect(r.state.heroes[UR]!.awakened).toBe(true);
    expectNoNegative(r.state);
  });

  it('transcend như SSR: đủ transcend.star sao, cùng chi phí, lên bậc; hệ số chỉ số giống SSR cùng bậc', () => {
    const s = withItems(withHero(base, UR, { star: T.star }), toItems(T.cost[0]!));
    const st = transcendStatus(s, UR, C)!;
    expect(st.eligible).toBe(true);
    expect(st.block).toBe('');
    expect(st.cost).toEqual(T.cost[0]);
    const r = mustOk(s, { kind: 'transcend', heroId: UR }, ctx);
    expect(r.state.heroes[UR]!.transcend).toBe(1);
    expect(r.result.cost).toEqual(mergeReward(T.cost[0]!));
    expect(transcendStatus(r.state, UR, C)!.mult).toBe(P.transcendMult[1]);
    expect(mustFail(withItems(withHero(base, UR, { star: T.star - 1 }), toItems(T.cost[0]!)), { kind: 'transcend', heroId: UR }, ctx)).toMatch(/Cần/);
  });

  it('transcendStatus UR: Chiêu Thiên Mệnh mở từ bậc 0, hồi giảm urCut mỗi bậc; SSR mở ở bậc unlock, hồi không đổi', () => {
    const ts = P.transcendSkill!;
    const cut = ts.urCut ?? 0;
    expect(cut).toBe(0.5);
    const tc = C.sim.heroes[UR]!.transcend!;
    const baseCd = tc.cooldown ?? ts.cooldown;
    const u0 = transcendStatus(withHero(base, UR), UR, C)!;
    expect(u0.skillOpen).toBe(true);
    expect(u0.skillUnlock).toBe(0);
    expect(u0.skillCooldown).toBe(baseCd);
    expect(u0.nextSkillCooldown).toBe(baseCd - cut);
    const u5 = transcendStatus(withHero(base, UR, { star: T.star, transcend: T.max }), UR, C)!;
    expect(u5.skillCooldown).toBe(baseCd - cut * T.max);
    expect(u5.nextSkillCooldown).toBeNull();
    const s0 = transcendStatus(withHero(base, SSR, { star: T.star }), SSR, C)!;
    expect(s0.skillOpen).toBe(false);
    const s3 = transcendStatus(withHero(base, SSR, { star: T.star, transcend: 3 }), SSR, C)!;
    expect(s3.skillOpen).toBe(true);
    expect(s3.skillCooldown).toBe(C.sim.heroes[SSR]!.transcend!.cooldown ?? ts.cooldown);
  });

  it('heroInput mang bậc Siêu Việt của UR vào trận', () => {
    const s = withHero(base, UR, { star: T.star, transcend: 2 });
    expect(heroInput(s, UR, 4, C).transcend).toBe(2);
  });
});

// Gacha

const content = { ...C, gacha: { ...C.gacha, firstPull: undefined } };
const opened = (s: PlayerState): PlayerState => ({ ...s, campaign: { ...s.campaign, cleared: Math.max(s.campaign.cleared, SUMMON_AT) } });
const rich = (s: PlayerState) => withItems(opened(s), { phu_thienthu: 1_000_000 });
const thienthu = content.gacha.banners.find(b => b.id === 'thienthu')!;
/** Banner thử nghiệm kiểu Banner Tuần: UR 1%, SSR 6%, pity UR 90 tăng mềm từ 70 (+4%), nhóm riêng. */
const weekly = (over: Partial<BannerDef & UrPityDef> = {}): BannerDef & UrPityDef => ({
  ...thienthu, id: 'thu_tuan', name: 'Thử Tuần', kind: 'limited', featured: UR, featuredShare: 0.5, pityGroup: 'tuan',
  rates: { R: 0.68, SR: 0.25, SSR: 0.06, UR: 0.01 }, wish: true, urPity: 90, urSoftFrom: 70, urSoftStep: 0.04, ...over
});
function ctxWith(extra: BannerDef[], seed = 7): Ctx {
  return { ...ctx, rng: setup({ seed }).ctx.rng, content: { ...content, gacha: { ...content.gacha, banners: [...content.gacha.banners, ...extra] } } };
}
function pullMany(state: PlayerState, bannerId: string, n: number, c: Ctx) {
  const all: GachaPull[] = [];
  let s = state;
  for (let i = 0; i < n / 10; i++) {
    const r = apply(s, { kind: 'gacha_pull', banner: bannerId, count: 10, pay: 'ticket' }, c);
    if (!r.ok) throw new Error(r.error);
    s = r.state;
    all.push(...r.result.gacha!);
  }
  return { state: s, pulls: all };
}

describe('gacha UR', () => {
  it('banner hiện có rates.UR 0 (trừ Banner Tuần): không ra UR, pity không có trường ur, urRateAt 0', () => {
    for (const b of content.gacha.banners.filter(x => x.kind !== 'weekly')) {
      expect(b.rates.UR).toBe(0);
      expect(urRateAt(b, 1)).toBe(0);
      expect(urRateAt(b, 500)).toBe(0);
    }
    const c = ctxWith([]);
    const { state, pulls } = pullMany(rich(base), 'thienthu', 300, c);
    expect(pulls.some(p => p.rarity === 'UR')).toBe(false);
    expect('ur' in state.gacha.pity['thienthu']!).toBe(false);
    const st = gachaStatus(state, 'thienthu', c)!;
    expect(st.nextUrRate).toBe(0);
    expect(st.urPityMax).toBeNull();
  });

  it('urRateAt: gốc tới trước urSoftFrom, cộng urSoftStep từ urSoftFrom, chắc chắn ở urPity', () => {
    const b = weekly();
    expect(urRateAt(b, 1)).toBe(0.01);
    expect(urRateAt(b, 69)).toBe(0.01);
    expect(urRateAt(b, 70)).toBeCloseTo(0.05, 9);
    expect(urRateAt(b, 80)).toBeCloseTo(0.45, 9);
    expect(urRateAt(b, 90)).toBe(1);
    expect(urRateAt(weekly({ pityGroup: null }), 90)).toBe(0.01);
  });

  it('banner có UR: UR ra luôn là tướng nổi bật, trùng ra dupeShards.UR mảnh, pity UR cứng không vượt urPity', () => {
    const b = weekly();
    const c = ctxWith([b], 11);
    const { state, pulls } = pullMany(rich(base), b.id, 900, c);
    const urs = pulls.filter(p => p.rarity === 'UR');
    expect(urs.length).toBeGreaterThanOrEqual(10);
    for (const p of urs) expect(p.heroId).toBe(UR);
    expect(urs.filter(p => !p.isNew).every(p => p.shards === C.gacha.dupeShards.UR)).toBe(true);
    let gap = 0, maxGap = 0;
    for (const p of pulls) { gap++; if (p.rarity === 'UR') { maxGap = Math.max(maxGap, gap); gap = 0; } }
    expect(maxGap).toBeLessThanOrEqual(90);
    // SSR không bao giờ là tướng UR nổi bật.
    for (const p of pulls.filter(x => x.rarity === 'SSR')) expect(C.sim.heroes[p.heroId]!.rarity).toBe('SSR');
    const pity = state.gacha.pity['tuan'] as GachaPityUr;
    expect(pity.ur).toBe(gap);
    expectNoNegative(state);
  });

  it('pity UR đếm theo pityGroup, giữ qua banner cùng nhóm, ra UR đặt lại cả ur, ssr, sr', () => {
    const b = weekly({ urPity: 3, urSoftFrom: null });
    const c = ctxWith([b, weekly({ id: 'thu_tuan_2', urPity: 3, urSoftFrom: null })]);
    let s = rich(base);
    s = mustOk(s, { kind: 'gacha_pull', banner: b.id, count: 1, pay: 'ticket' }, c).state;
    s = mustOk(s, { kind: 'gacha_pull', banner: b.id, count: 1, pay: 'ticket' }, c).state;
    // Hạt giống cố định: hai lượt đầu không ra UR (1%), nên lượt thứ 3 ở banner khác cùng nhóm chắc UR.
    expect((s.gacha.pity['tuan'] as GachaPityUr).ur).toBe(2);
    expect(gachaStatus(s, 'thu_tuan_2', c)!.urPity).toBe(2);
    expect(gachaStatus(s, 'thu_tuan_2', c)!.urPityMax).toBe(3);
    expect(gachaStatus(s, 'thu_tuan_2', c)!.nextUrRate).toBe(1);
    const r = mustOk(s, { kind: 'gacha_pull', banner: 'thu_tuan_2', count: 1, pay: 'ticket' }, c);
    expect(r.result.gacha![0]!.rarity).toBe('UR');
    expect(r.state.gacha.pity['tuan']).toEqual({ ssr: 0, sr: 0, ur: 0 });
    // Banner khác nhóm không đụng tới bộ đếm UR.
    expect(s.gacha.pity['thienthu']).toBeUndefined();
  });

  it('banner rates.UR 0 cùng nhóm giữ nguyên bộ đếm ur đang có', () => {
    const plain = weekly({ id: 'thu_khong_ur', rates: { R: 0.7, SR: 0.25, SSR: 0.05, UR: 0 } });
    const c = ctxWith([plain]);
    const s = { ...rich(base), gacha: { ...base.gacha, pity: { tuan: { ssr: 3, sr: 1, ur: 42 } as GachaPityUr } } };
    const r = mustOk(s, { kind: 'gacha_pull', banner: plain.id, count: 10, pay: 'ticket' }, c);
    expect((r.state.gacha.pity['tuan'] as GachaPityUr).ur).toBe(42);
    expect(r.result.gacha!.some(p => p.rarity === 'UR')).toBe(false);
  });

  it('banner có UR mà không có tướng UR để ra thì từ chối', () => {
    const b = weekly({ id: 'thu_rong', featured: undefined, kind: 'faction' });
    const c = ctxWith([b]);
    const r = apply(rich(base), { kind: 'gacha_pull', banner: b.id, count: 1, pay: 'ticket', faction: 'khong_co' }, c);
    expect(r.ok).toBe(false);
  });

  it('tỷ lệ UR thực tế quanh mức có pity: 20.000 lượt ra UR khoảng 1 tới 2,5%', () => {
    const b = weekly();
    const c = ctxWith([b], 3);
    const { pulls } = pullMany(rich(base), b.id, 20000, c);
    const rate = pulls.filter(p => p.rarity === 'UR').length / pulls.length;
    expect(rate).toBeGreaterThan(0.01);
    expect(rate).toBeLessThan(0.025);
  });

  it('Ước Nguyện không đổi được tướng UR', () => {
    const s = { ...opened(base), gacha: { ...base.gacha, wish: 99 } };
    expect(mustFail(s, { kind: 'claim_wish', heroId: UR }, ctx)).toMatch(/không đổi được tướng UR/);
  });
});

describe('migrate với UR', () => {
  it('save cũ không có UR nạp không vỡ, giữ tướng và pity', () => {
    const noUr = Object.fromEntries(Object.entries(base.heroes).filter(([id]) => !isUr(id)));
    const old = JSON.parse(JSON.stringify({ ...base, heroes: noUr })) as PlayerState;
    const s = migrate(old, ctx.now);
    expect(Object.keys(s.heroes).sort()).toEqual(Object.keys(noUr).sort());
    for (const id of UR_IDS) expect(s.heroes[id]).toBeUndefined();
    expect(s.gacha.pity).toEqual(base.gacha.pity);
  });

  it('tướng UR trong save giữ bậc Siêu Việt và sao trong miền UR; pity ur giữ nguyên', () => {
    const raw = JSON.parse(JSON.stringify({
      ...base,
      heroes: { ...base.heroes, [UR]: hero({ star: 99, transcend: 3 }) },
      gacha: { ...base.gacha, pity: { tuan: { ssr: 5, sr: 2, ur: 37 }, thienthu: { ssr: 1, sr: 1 } } }
    }));
    const s = migrate(raw, ctx.now);
    expect(s.heroes[UR]!.star).toBe(P.starMax.UR);
    expect(s.heroes[UR]!.transcend).toBe(3);
    expect(s.gacha.pity['tuan']).toEqual({ ssr: 5, sr: 2, ur: 37 });
    expect(s.gacha.pity['thienthu']).toEqual({ ssr: 1, sr: 1 });
  });
});
