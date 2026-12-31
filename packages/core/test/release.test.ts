// Nội dung hẹn giờ. Tướng chưa ra mắt không vào hồ chiêu mộ, không đổi Ước Nguyện, không bày ở cửa hàng
// mảnh, không rơi mảnh Tinh Anh, Thiên Thư Lục có cờ "Sắp ra mắt"; chương chưa mở bị khóa, treo máy không tính ải vượt; gói, skin
// chưa bán bị ẩn và từ chối mua; đè của admin qua live:events release.
import { describe, expect, it } from 'vitest';
import { skinData } from '@nxt/data';
import {
  applyLiveEvents, chapterStatus, eliteView, freshState, gachaStatus, heroStatus, idlePreview, makeCtx, shopView, skinsView, topupView
} from '../src';
import type { Ctx, GameContent, LiveEvents, PlayerState } from '../src';
import {
  releasedHeroOrder, releasedMaxStage, stageReleaseError, stripUnreleasedShards, unreleasedHeroes
} from '../src/release';
import { legacyRoster, mustFail, mustOk, run } from './helpers';

const vn = (iso: string) => Date.parse(`${iso}+07:00`);
/** Trước ngày mở Mùa 2. */
const BEFORE = vn('2026-12-27T12:00:00');
/** Sau 28/12 05:00 (Hằng Nga, Thái Bạch Kim Tinh, Đại Hiệp Đòi Nợ đã ra; Thân Công Báo, Ông Táo chưa). */
const AFTER = vn('2026-12-28T06:00:00');
/** Sau mọi ngày hẹn giờ của Mùa 2. */
const LATE = vn('2027-02-01T06:00:00');
const FUTURE = '2030-01-01T05:00:00+07:00';
const S2 = ['hang_nga', 'than_cong_bao', 'thai_bach_kim_tinh', 'ong_tao', 'dai_hiep_doi_no'];

const live = (extra: Partial<LiveEvents>): LiveEvents => ({ week: '2026-11-02', events: [], at: 0, ...extra });
const withRelease = (ctx: Ctx, release: Record<string, string>): Ctx => ({ ...ctx, content: applyLiveEvents(ctx.content, live({ release })) });

function player(now: number, cleared = 300): PlayerState {
  const s = legacyRoster(freshState(now));
  return { ...s, campaign: { ...s.campaign, cleared } };
}

/** heroId ra ở một lượt quay 1 bằng phù, ép SSR bằng pity (lượt thứ 60) khi forceSsr. */
function pullOne(banner: string, now: number, seed: number, opts: { faction?: string; forceSsr?: boolean; ticket: string; group?: string }): string {
  const ctx = makeCtx(now, seed);
  let s = player(now);
  s = { ...s, items: { ...s.items, [opts.ticket]: 1 }, gacha: { ...s.gacha, pulls: { ...s.gacha.pulls, [banner]: 1 } } };
  if (opts.forceSsr && opts.group) s = { ...s, gacha: { ...s.gacha, pity: { ...s.gacha.pity, [opts.group]: { ssr: 59, sr: 0 } } } };
  const r = mustOk(s, { kind: 'gacha_pull', banner, count: 1, pay: 'ticket', ...(opts.faction ? { faction: opts.faction } : {}) }, ctx);
  return r.result.gacha![0]!.heroId;
}

describe('hẹn giờ tướng (unreleasedHeroes, releasedHeroOrder)', () => {
  it('trước 28/12 cả 5 tướng Mùa 2 chưa ra mắt, sau đó ra theo lịch', () => {
    const c = makeCtx(BEFORE).content;
    for (const id of S2) if (c.sim.heroes[id]) expect(unreleasedHeroes(c, BEFORE).has(id)).toBe(true);
    const after = unreleasedHeroes(c, AFTER);
    expect(after.has('hang_nga')).toBe(false);
    expect(after.has('than_cong_bao')).toBe(true);
    expect(after.has('ong_tao')).toBe(true);
    expect(unreleasedHeroes(c, LATE).size).toBe(0);
    expect(releasedHeroOrder(c, BEFORE).some(id => S2.includes(id))).toBe(false);
  });

  it('đè của admin qua live:events release dời ngày, khóa và ngày hỏng bị bỏ', () => {
    const base = makeCtx(AFTER);
    const ctx = withRelease(base, { 'hero:hang_nga': '2027-01-10T05:00:00+07:00', 'hero:x': 'mai', 'bad': FUTURE });
    expect(ctx.content.release.overrides).toEqual({ 'hero:hang_nga': '2027-01-10T05:00:00+07:00' });
    expect(unreleasedHeroes(ctx.content, AFTER).has('hang_nga')).toBe(true);
    expect(unreleasedHeroes(base.content, AFTER).has('hang_nga')).toBe(false);
  });
});

describe('gacha lọc tướng chưa ra mắt', () => {
  it('Thiên Thư: SSR ép bằng pity không bao giờ ra tướng chưa ra mắt; sau ngày ra mắt thì ra', () => {
    const before = new Set<string>();
    const after = new Set<string>();
    for (let seed = 1; seed <= 300; seed++) {
      before.add(pullOne('thienthu', BEFORE, seed, { ticket: 'phu_thienthu', forceSsr: true, group: 'thienthu' }));
      after.add(pullOne('thienthu', AFTER, seed, { ticket: 'phu_thienthu', forceSsr: true, group: 'thienthu' }));
    }
    for (const id of S2) expect(before.has(id), id).toBe(false);
    expect(after.has('hang_nga')).toBe(true);
    expect(after.has('than_cong_bao')).toBe(false);
  });

  it('Phe Thần Ma: không ra Hằng Nga, Thân Công Báo trước ngày ra mắt', () => {
    const got = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) got.add(pullOne('phe', BEFORE, seed, { ticket: 'phu_phe', faction: 'thanma', forceSsr: true, group: 'phe' }));
    expect(got.has('hang_nga')).toBe(false);
    expect(got.has('than_cong_bao')).toBe(false);
    const late = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) late.add(pullOne('phe', LATE, seed, { ticket: 'phu_phe', faction: 'thanma', forceSsr: true, group: 'phe' }));
    expect(late.has('hang_nga') || late.has('than_cong_bao')).toBe(true);
  });

  it('Thường: không ra SR, R Mùa 2 trước ngày ra mắt', () => {
    const got = new Set<string>();
    for (let seed = 1; seed <= 400; seed++) got.add(pullOne('thuong', BEFORE, seed, { ticket: 'phu_thuong' }));
    expect(got.has('thai_bach_kim_tinh')).toBe(false);
    expect(got.has('dai_hiep_doi_no')).toBe(false);
  });

  it('Banner Tuần: SSR tăng tỷ lệ chỉ khi đã ra mắt (admin dời ngày thì banner bỏ tướng nổi bật SSR)', () => {
    const ctx = makeCtx(AFTER);
    const st = gachaStatus(player(AFTER), 'tuan', ctx)!;
    const ssr = st.weekly?.current?.ssr;
    expect(ssr).toBeTruthy();
    expect(st.banner.featuredSsr).toBe(ssr);
    const moved = withRelease(ctx, { [`hero:${ssr}`]: FUTURE });
    expect(gachaStatus(player(AFTER), 'tuan', moved)!.banner.featuredSsr).toBeUndefined();
  });

  it('Ước Nguyện không đổi được tướng chưa ra mắt', () => {
    const ctx = makeCtx(BEFORE);
    const s = player(BEFORE);
    const rich = { ...s, gacha: { ...s.gacha, wish: 10 } };
    expect(mustFail(rich, { kind: 'claim_wish', heroId: 'hang_nga' }, ctx)).toContain('chưa ra mắt');
    mustOk(rich, { kind: 'claim_wish', heroId: 'hang_nga' }, makeCtx(AFTER));
  });
});

describe('cửa hàng mảnh, Tinh Anh, thưởng sự kiện', () => {
  it('cửa hàng mảnh không bày tướng chưa ra mắt', () => {
    const c = makeCtx(BEFORE).content;
    const off = unreleasedHeroes(c, BEFORE);
    for (const shop of c.shops.shops.filter(s => s.pool.some(g => g.shard !== undefined))) {
      for (let i = 0; i < 40; i++) {
        const base = player(BEFORE);
        const s = { ...base, profile: { ...base.profile, createdAt: BEFORE - i * 7_777_777 } };
        const v = shopView(s, shop.id, { now: BEFORE, content: c });
        for (const o of v?.offers ?? []) if (o.heroId) expect(off.has(o.heroId), `${shop.id} ${o.heroId}`).toBe(false);
      }
    }
  });

  it('Tinh Anh: tướng rơi mảnh tuần này chưa ra mắt thì ải không rơi mảnh', () => {
    const ctx = makeCtx(AFTER);
    const s = player(AFTER);
    const v = eliteView(s, { now: AFTER, content: ctx.content });
    const st = v.chapters.flatMap(c => c.stages).find(x => x.hero);
    expect(st).toBeTruthy();
    const moved = withRelease(ctx, { [`hero:${st!.hero}`]: FUTURE });
    const v2 = eliteView(s, { now: AFTER, content: moved.content });
    expect(v2.chapters.flatMap(c => c.stages).find(x => x.id === st!.id)!.hero).toBeNull();
  });

  it('stripUnreleasedShards bỏ mảnh riêng tướng chưa ra mắt, giữ mảnh chung', () => {
    const c = makeCtx(BEFORE).content;
    const r = [{ item: 'manh_hang_nga', qty: 5 }, { item: 'manh_ssr', qty: 2 }, { item: 'vang', qty: 9 }];
    expect(stripUnreleasedShards(r, c, BEFORE)).toEqual([{ item: 'manh_ssr', qty: 2 }, { item: 'vang', qty: 9 }]);
    expect(stripUnreleasedShards(r, c, AFTER)).toBe(r);
  });
});

describe('Thiên Thư Lục (heroStatus)', () => {
  it('tướng chưa ra mắt có released false và ngày ra mắt, không mở được bằng mảnh', () => {
    const c = makeCtx(BEFORE).content;
    const s = { ...player(BEFORE), items: { manh_hang_nga: 999 } };
    const st = heroStatus(s, 'hang_nga', c, BEFORE)!;
    expect(st.released).toBe(false);
    expect(st.releaseAt).toBe(vn('2026-12-28T05:00:00'));
    expect(st.canUnlock).toBe(false);
    expect(mustFail(s, { kind: 'unlock_hero', heroId: 'hang_nga' }, makeCtx(BEFORE))).toContain('chưa ra mắt');
    const after = heroStatus(s, 'hang_nga', c, AFTER)!;
    expect(after.released).toBe(true);
    expect(after.releaseAt).toBeNull();
    const old = heroStatus(s, 'chu_du', c, BEFORE)!;
    expect(old.released).toBe(true);
    expect(old.releaseAt).toBeNull();
  });
});

describe('chương hẹn giờ', () => {
  /** Khóa chương 3 tới FUTURE để test không phụ thuộc số chương đang có trong chapters.json. */
  const locked = (now: number) => withRelease(makeCtx(now, 1, true), { 'chapter:3': FUTURE });

  it('chapterStatus có releaseLocked, releaseAt; không truyền now thì như cũ', () => {
    const ctx = locked(BEFORE);
    const s = player(BEFORE, 60);
    const st = chapterStatus(s, 3, ctx.content, BEFORE)!;
    expect(st.releaseLocked).toBe(true);
    expect(st.releaseAt).toBe(Date.parse(FUTURE));
    expect(st.unlocked).toBe(false);
    expect(st.current).toBeNull();
    const old = chapterStatus(s, 3, ctx.content)!;
    expect(old.releaseLocked).toBe(false);
    expect(old.unlocked).toBe(true);
    expect(chapterStatus(s, 2, ctx.content, BEFORE)!.releaseLocked).toBe(false);
  });

  it('không qua được ải đầu chương chưa mở (win_stage, start_battle), đánh lại ải đã qua vẫn được', () => {
    const ctx = locked(BEFORE);
    const s = player(BEFORE, 60);
    expect(mustFail(s, { kind: 'win_stage', stage: 61 }, ctx)).toContain('Chương 3 mở ngày 01/01/2030');
    expect(mustFail(s, { kind: 'start_battle', spec: { mode: 'campaign', stage: 61 } }, ctx)).toContain('Chương 3');
    mustOk(s, { kind: 'win_stage', stage: 60 }, ctx);
    mustOk(s, { kind: 'win_stage', stage: 61 }, makeCtx(BEFORE));
    expect(stageReleaseError(ctx.content, 60, BEFORE)).toBe('');
  });

  it('treo máy không tính ải vượt chương khóa (admin dời ngày mở về sau)', () => {
    const ctx = locked(BEFORE);
    expect(releasedMaxStage(ctx.content, BEFORE)).toBe(60);
    const at = BEFORE + 3_600_000;
    const far = { ...player(BEFORE, 90), idle: { ...player(BEFORE, 90).idle, lastClaimAt: BEFORE } };
    const near = { ...far, campaign: { ...far.campaign, cleared: 60 } };
    expect(idlePreview(far, at, ctx.content).reward).toEqual(idlePreview(near, at, makeCtx(at).content).reward);
    const r = run(far, { kind: 'claim_idle' }, { ...ctx, now: at });
    expect(r.ok).toBe(true);
  });

  it('dữ liệu thật: chương 11 mở 28/12, chương 14 mở 11/01 (khi chapters.json đã có 15 chương)', () => {
    const c = makeCtx(BEFORE).content;
    if (c.campaign.chapters.length < 15) return;
    const s = player(BEFORE, 300);
    expect(chapterStatus(s, 11, c, BEFORE)!.releaseLocked).toBe(true);
    expect(chapterStatus(s, 11, c, AFTER)!.releaseLocked).toBe(false);
    expect(mustFail(s, { kind: 'win_stage', stage: 301 }, makeCtx(BEFORE))).toContain('Chương 11 mở ngày 28/12/2026');
    mustOk(s, { kind: 'win_stage', stage: 301 }, makeCtx(AFTER));
    expect(releasedMaxStage(c, AFTER)).toBe(13 * c.campaign.stagesPerChapter);
    expect(releasedMaxStage(c, LATE)).toBe(c.maxStage);
  });
});

describe('gói, skin chưa bán', () => {
  it('màn Nạp bỏ gói chưa bán, grant_product từ chối', () => {
    const base = makeCtx(BEFORE, 1, false);
    const product = base.content.products.products.find(p => p.kind === 'gems')!;
    const ctx = { ...withRelease(base, { [`product:${product.id}`]: FUTURE }), purchase: () => true };
    const s = player(BEFORE);
    expect(topupView(s, { now: BEFORE, content: ctx.content }).products.some(p => p.def.id === product.id)).toBe(false);
    expect(topupView(s, { now: BEFORE, content: base.content }).products.some(p => p.def.id === product.id)).toBe(true);
    expect(mustFail(s, { kind: 'grant_product', product: product.id }, ctx)).toContain('Mở bán');
  });

  it('Phòng Thay Đồ (có now) ẩn skin chưa bán mà chưa có', () => {
    const skin = skinData.skins.find(s => s.kind === 'shop' && s.item)!;
    const content: GameContent = withRelease(makeCtx(BEFORE), { [`skin:${skin.id}`]: FUTURE }).content;
    const s = player(BEFORE);
    expect(skinsView(s, skin.heroId, content, BEFORE).some(r => r.def.id === skin.id)).toBe(false);
    expect(skinsView(s, skin.heroId, content).some(r => r.def.id === skin.id)).toBe(true);
    const owned = { ...s, items: { ...s.items, [skin.item!]: 1 } };
    expect(skinsView(owned, skin.heroId, content, BEFORE).some(r => r.def.id === skin.id)).toBe(true);
  });
});

describe('gói lễ (ProductDef.holiday)', () => {
  const ctx0 = makeCtx(LATE, 1);
  const c = ctx0.content;
  const run = c.events.events.find(e => e.holiday === 'thu_sau_den' && e.id === 'thu_sau_den_2026')!;
  const start = Date.parse(run.start!);
  const end = Date.parse(run.end!);
  const paidAt = (now: number): Ctx => makeCtx(now, 1, false, undefined, () => true);

  it('Gói Thứ Sáu Đen chỉ bày ở màn Nạp trong lượt lễ; cấp muộn được tới 1 ngày sau giờ hết, sau đó từ chối', () => {
    const id = 'goi_thu_sau_den';
    const shown = (now: number) => topupView(player(now), { now, content: c }).products.some(p => p.def.id === id);
    expect(shown(start - 1)).toBe(false);
    expect(shown(start)).toBe(true);
    expect(shown(end - 1)).toBe(true);
    expect(shown(end)).toBe(false);
    expect(mustFail(player(start - 1), { kind: 'grant_product', product: id }, paidAt(start - 1))).toBe('Gói này chỉ bán trong ngày lễ');
    const ok = mustOk(player(start), { kind: 'grant_product', product: id }, paidAt(start));
    expect(ok.result.reward.find(r => r.item === 'kimcuong')?.qty).toBeGreaterThan(0);
    expect(mustFail(ok.state, { kind: 'grant_product', product: id }, paidAt(start + 1))).toMatch(/Hết lượt mua/);
    mustOk(player(end + 3_600_000), { kind: 'grant_product', product: id }, paidAt(end + 3_600_000));
    expect(mustFail(player(end + 86_400_000), { kind: 'grant_product', product: id }, paidAt(end + 86_400_000))).toBe('Gói này chỉ bán trong ngày lễ');
  });
});
