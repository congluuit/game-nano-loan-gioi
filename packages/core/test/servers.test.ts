// role_init (chỉ server, chống lặp, bỏ tutorial bù đúng quà tutorial, điều khoản ghi sẵn), tên trùng
// trong cụm (ctx.ext.nameTaken), bỏ cố định ba bước quảng cáo của tutorial, serverCrowd, roleNameKey, Banner Tuần khóa UR theo
// tuổi máy chủ (ctx.ext.server.urOpenAt).
import { describe, expect, it } from 'vitest';
import { legalData, legalYear, newbie, onlineServers, serverUrOpenAt } from '@nxt/data';
import {
  addWeeks, defaultContent, FTUE_FIRST_STEP, FTUE_STEPS, freshState, gachaStatus, legalNeedsAccept, makeCtx, NAME_TAKEN_ERROR, ROLE_INIT_SEEN,
  ROLE_SKIP_TUTORIAL_SEEN, roleNameKey, serverCrowd, START_NAME_SEEN, startNameNeeded, TUTORIAL_REMOVED_STEPS, tutorialSkip,
  weekStartAt
} from '../src';
import type { Command, Ctx, GameContent, PlayerState, ServerStatus } from '../src';
import { TUTORIAL_IDLE_GIFT_KEY, tutorialIdleGiftMs } from '../src/reducers/story';
import { mustFail, mustOk, NOW, setup } from './helpers';

const HOUR = 3_600_000;
const TUTORIAL_IDLE_GIFT_MS = tutorialIdleGiftMs(defaultContent());
const DAY = 24 * HOUR;
const sys = (c: Ctx): Ctx => ({ ...c, system: true });
const init = (o: Partial<Extract<Command, { kind: 'role_init' }>> = {}): Command =>
  ({ kind: 'role_init', serverId: 's1', skipTutorial: false, ...o });

/** Save mới đúng như PlayerActor tạo cho nhân vật mới (freshState lúc tạo). */
const fresh = () => setup({ fresh: true });

describe('role_init', () => {
  it('chỉ server gửi, thiếu serverId hay skipTutorial sai kiểu thì từ chối', () => {
    const { state, ctx } = fresh();
    expect(mustFail(state, init(), ctx)).toMatch(/chỉ server/);
    expect(mustFail(state, init({ serverId: '' }), sys(ctx))).toMatch(/serverId/);
    expect(mustFail(state, { ...init(), skipTutorial: 'co' } as unknown as Command, sys(ctx))).toMatch(/skipTutorial/);
  });

  it('nhân vật đầu (không bỏ tutorial): chỉ ghi ROLE_INIT_SEEN, tutorial chạy như cũ, màn Xưng danh vẫn hiện', () => {
    const { state, ctx } = fresh();
    const r = mustOk(state, init(), sys(ctx));
    expect(r.state.story.seen).toEqual([...state.story.seen, ROLE_INIT_SEEN]);
    expect(r.state.story.tutorialDone).toBe(false);
    expect(r.state.items).toEqual(state.items);
    expect(r.state.idle).toEqual(state.idle);
    expect(r.state.legal).toEqual(state.legal);
    expect(startNameNeeded(r.state)).toBe(true);
  });

  it('gọi lặp là dup, không đổi gì (kể cả khi lần sau xin bỏ tutorial)', () => {
    const { state, ctx } = fresh();
    const first = mustOk(state, init(), sys(ctx)).state;
    const again = mustOk(first, init({ skipTutorial: true, legal: { version: legalData.version, birthYear: 2000 } }), sys(ctx));
    expect(again.result.meta?.['dup']).toBe(true);
    expect(again.state).toBe(first);
  });

  it('skipTutorial: tutorialDone, bù đúng quà tutorial (giờ treo máy tặng sẵn), đội hình người mới có sẵn, vẫn phải đặt tên', () => {
    const { state, ctx } = fresh();
    // Người làm tutorial: tới bước idle_claim thì game gửi tutorial_idle_gift, xong thì set_tutorial_step done.
    let played = mustOk(state, { kind: 'tutorial_idle_gift' }, ctx).state;
    played = mustOk(played, { kind: 'set_tutorial_step', step: null, done: true }, ctx).state;

    const r = mustOk(state, init({ skipTutorial: true }), sys(ctx));
    const s = r.state;
    expect(s.story.tutorialDone).toBe(true);
    expect(s.story.tutorialStep).toBeNull();
    expect(s.story.seen).toEqual(expect.arrayContaining([ROLE_INIT_SEEN, ROLE_SKIP_TUTORIAL_SEEN, TUTORIAL_IDLE_GIFT_KEY]));
    expect(r.result.meta?.['giftedMs']).toBe(TUTORIAL_IDLE_GIFT_MS);
    // Đúng quà của tutorial: cùng mốc treo máy, cùng kho, cùng tướng, cùng đội.
    expect(s.idle).toEqual(played.idle);
    expect(s.idle.lastClaimAt).toBe(ctx.now - TUTORIAL_IDLE_GIFT_MS);
    expect(s.items).toEqual(played.items);
    expect(s.heroes).toEqual(played.heroes);
    expect(s.lineups.campaign).toEqual(newbie.lineup.map(u => ({ heroId: u.heroId, cell: u.cell })));
    // Không quà lặp: tutorial_idle_gift sau đó bị từ chối.
    expect(mustFail(s, { kind: 'tutorial_idle_gift' }, ctx)).toMatch(/Tutorial đã xong/);
    // Tên trong máy chủ mới vẫn phải đặt; đặt xong thì thôi.
    expect(s.story.seen).not.toContain(START_NAME_SEEN);
    expect(startNameNeeded(s)).toBe(true);
    const named = mustOk(s, { kind: 'name_start', name: 'Tào Tháo Hai' }, ctx).state;
    expect(startNameNeeded(named)).toBe(false);
  });

  it('skipTutorial với save đã treo lâu hơn 2 giờ thì giữ mốc cũ (không lấy bớt); đội rỗng thì dựng lại đội người mới', () => {
    const { state, ctx } = fresh();
    const old = { ...state, idle: { ...state.idle, lastClaimAt: ctx.now - 5 * HOUR }, lineups: { ...state.lineups, campaign: [] } };
    const r = mustOk(old, init({ skipTutorial: true }), sys(ctx));
    expect(r.state.idle.lastClaimAt).toBe(ctx.now - 5 * HOUR);
    expect(r.result.meta?.['giftedMs']).toBe(0);
    expect(r.state.lineups.campaign.length).toBeGreaterThan(0);
  });

  it('save cũ xong tutorial từ trước màn Xưng danh (không có ROLE_INIT_SEEN) thì không bị hỏi tên', () => {
    const { state } = fresh();
    expect(startNameNeeded({ ...state, story: { ...state.story, tutorialDone: true } })).toBe(false);
  });

  it('legal: ghi sẵn { version, at: now, birthYear }, cổng Điều khoản không hiện; số hỏng thì từ chối', () => {
    const { state, ctx } = fresh();
    const year = legalYear(NOW) - 20;
    const r = mustOk(state, init({ legal: { version: legalData.version, birthYear: year } }), sys(ctx));
    expect(r.state.legal).toEqual({ version: legalData.version, at: ctx.now, birthYear: year });
    expect(legalNeedsAccept(r.state, ctx.content)).toBe(false);
    const bad: Array<{ version: number; birthYear: number }> = [
      { version: 0, birthYear: year },
      { version: legalData.version + 1, birthYear: year },
      { version: 1.5, birthYear: year },
      { version: legalData.version, birthYear: 1800 },
      { version: legalData.version, birthYear: legalYear(NOW) + 1 },
      { version: legalData.version, birthYear: legalYear(NOW) - 3 }
    ];
    for (const legal of bad) expect(mustFail(state, init({ legal }), sys(ctx)), JSON.stringify(legal)).toMatch(/role_init/);
  });

  it('legal bản cũ hơn bản hiện hành vẫn ghi, cổng hiện để đồng ý bản mới', () => {
    if (legalData.version < 2) return;
    const { state, ctx } = fresh();
    const r = mustOk(state, init({ legal: { version: legalData.version - 1, birthYear: 2000 } }), sys(ctx));
    expect(r.state.legal.version).toBe(legalData.version - 1);
    expect(legalNeedsAccept(r.state, ctx.content)).toBe(true);
  });
});

describe('Tên duy nhất trong cụm (ctx.ext.nameTaken)', () => {
  const taken = (c: Ctx): Ctx => ({ ...c, ext: { nameTaken: true } });

  it('name_start và set_profile có name bị từ chối khi tên đã có người dùng', () => {
    const { state, ctx } = fresh();
    expect(mustFail(state, { kind: 'name_start', name: 'Lưu Bị' }, taken(ctx))).toBe(NAME_TAKEN_ERROR);
    expect(mustFail(state, { kind: 'set_profile', name: 'Lưu Bị' }, taken(ctx))).toBe(NAME_TAKEN_ERROR);
    expect(NAME_TAKEN_ERROR).toBe('Tên này đã có người dùng trong máy chủ, chọn tên khác nhé');
  });

  it('nameTaken false hay không có ext (offline) thì như cũ; đổi chân dung không đụng luật tên', () => {
    const { state, ctx } = fresh();
    mustOk(state, { kind: 'name_start', name: 'Lưu Bị' }, ctx);
    mustOk(state, { kind: 'name_start', name: 'Lưu Bị' }, { ...ctx, ext: { nameTaken: false } });
    mustOk(state, { kind: 'set_profile', name: 'Lưu Bị' }, ctx);
    const hero = Object.keys(state.heroes)[0]!;
    mustOk(state, { kind: 'set_profile', avatar: hero }, taken(ctx));
  });

  it('tên hỏng vẫn báo lỗi tên trước (không lộ là tên có người dùng)', () => {
    const { state, ctx } = fresh();
    expect(mustFail(state, { kind: 'name_start', name: '' }, taken(ctx))).not.toBe(NAME_TAKEN_ERROR);
  });
});

describe('Tutorial bỏ cố định ba bước quảng cáo', () => {
  it('tutorialSkip luôn có ad_open, pin_demo, pin_play, cộng bước của nhóm, không lặp', () => {
    expect(TUTORIAL_REMOVED_STEPS).toEqual(['ad_open', 'pin_demo', 'pin_play']);
    for (const v of [undefined, 'control', 'ngan', 'khong_co']) {
      const skip = tutorialSkip(v);
      for (const id of TUTORIAL_REMOVED_STEPS) expect(skip, String(v)).toContain(id);
      expect(new Set(skip).size).toBe(skip.length);
    }
    expect(tutorialSkip('control')).toEqual(TUTORIAL_REMOVED_STEPS);
    expect(tutorialSkip('ngan')).toEqual([...TUTORIAL_REMOVED_STEPS, 'formation_lit']);
  });

  it('bước đầu của tutorial là reveal; phễu giữ id cũ', () => {
    expect(FTUE_STEPS.find(s => !tutorialSkip('control').includes(s))).toBe('reveal');
    expect(FTUE_FIRST_STEP).toBe('reveal');
    for (const id of TUTORIAL_REMOVED_STEPS) expect(FTUE_STEPS).toContain(id);
    // Save mới chưa có bước nào: game chọn bước đầu theo tutorialSkip (TutorialHost), tức reveal.
    const s = freshState(NOW);
    expect(s.story.tutorialStep).toBeNull();
    expect(s.story.tutorialDone).toBe(false);
  });
});

describe('serverCrowd, roleNameKey', () => {
  const R = onlineServers.busyRatio;
  const crowd = (status: ServerStatus, roleCount: number, capacity = 5000) => serverCrowd({ status, capacity, roleCount }, R);

  it('dưới 60% Thông thoáng, 60% đến dưới 100% Đông, đủ là Đầy', () => {
    expect(R).toBe(0.6);
    expect(crowd('open', 0)).toBe('free');
    expect(crowd('open', 2999)).toBe('free');
    expect(crowd('open', 3000)).toBe('busy');
    expect(crowd('open', 4999)).toBe('busy');
    expect(crowd('open', 5000)).toBe('full');
    expect(crowd('open', 6000)).toBe('full');
    expect(crowd('open', 599, 1000)).toBe('free');
    expect(crowd('open', 600, 1000)).toBe('busy');
    expect(crowd('open', 0, 0)).toBe('full');
  });

  it('status full là Đầy dù còn chỗ; bảo trì, đang xóa, đã đóng là xám; sắp mở là soon', () => {
    expect(crowd('full', 10)).toBe('full');
    expect(crowd('maintenance', 10)).toBe('maintenance');
    expect(crowd('wiping', 10)).toBe('maintenance');
    expect(crowd('closed', 10)).toBe('maintenance');
    expect(crowd('soon', 0)).toBe('soon');
    expect(crowd('soon', 5000)).toBe('soon');
    expect(crowd('hidden', 3500)).toBe('busy');
  });

  it('roleNameKey: cắt hai đầu, gộp khoảng trắng giữa, không phân biệt hoa thường', () => {
    expect(roleNameKey('  Lưu   Bị ')).toBe('lưu bị');
    expect(roleNameKey('LƯU BỊ')).toBe(roleNameKey('lưu bị'));
    expect(roleNameKey('Tào\tTháo')).toBe('tào tháo');
    expect(roleNameKey('Tào Tháo')).not.toBe(roleNameKey('Tào Thao'));
  });
});

describe('Banner Tuần khóa UR theo tuổi máy chủ', () => {
  const { state: base, ctx: c0 } = setup();
  const C: GameContent = c0.content;
  const W = C.gacha.weekly!;
  const TUAN = C.gacha.banners.find(b => b.id === W.banner)!;
  const OPEN_AT = Math.max(...C.unlocks.features.filter(f => f.id === 'summon' || f.id === 'weekly_banner').map(f => f.stage));
  const now = weekStartAt(addWeeks(W.epoch, 1), C) + 30 * HOUR;
  const rich: PlayerState = { ...base, campaign: { ...base.campaign, cleared: OPEN_AT }, items: { ...base.items, phu_thienthu: 1_000_000 } };
  const withPity = (ur: number, ssr = 0): PlayerState => ({ ...rich, gacha: { ...rich.gacha, pity: { ...rich.gacha.pity, tuan: { ssr, sr: 0, ur } } } });
  const at = (seed: number, urOpenAt?: number): Ctx =>
    ({ ...makeCtx(now, seed), content: C, ...(urOpenAt !== undefined ? { ext: { server: { id: 's1', urOpenAt } } } : {}) });
  const pull10 = (s: PlayerState, c: Ctx) => mustOk(s, { kind: 'gacha_pull', banner: TUAN.id, count: 10, pay: 'ticket' }, c);

  it('đang khóa: 0 UR sau nhiều lượt, pity UR không đếm, lượt chắc UR cũ không ra UR; tỷ lệ UR dồn về SSR', () => {
    const locked = now + DAY;
    let s = withPity(TUAN.urPity! - 1);
    let urs = 0;
    let ssrs = 0;
    let n = 0;
    // 1.200 lượt cho tỷ lệ SSR ổn định (400 lượt lệch quá ngưỡng khi chuỗi ngẫu nhiên đổi).
    for (let i = 0; i < 120; i++) {
      const r = pull10(s, at(100 + i, locked));
      s = r.state;
      for (const p of r.result.gacha!) {
        n++;
        if (p.rarity === 'UR') urs++;
        if (p.rarity === 'SSR') ssrs++;
      }
    }
    expect(urs).toBe(0);
    expect(s.gacha.pity['tuan']!.ur).toBe(TUAN.urPity! - 1);
    expect(ssrs / n).toBeGreaterThan(TUAN.rates.SSR);
    const st = gachaStatus(rich, TUAN.id, at(1, locked))!;
    expect(st.banner.rates.UR).toBe(0);
    expect(st.banner.rates.SSR).toBeCloseTo(TUAN.rates.SSR + (TUAN.rates.UR ?? 0), 10);
    expect(st.nextUrRate).toBe(0);
    expect(st.urPityMax).toBeNull();
    expect(st.urOpenAt).toBe(locked);
    expect(st.open).toBe(true);
  });

  it('qua mốc (now bằng urOpenAt), thiếu ext.server: như cũ, lượt chắc UR ra UR nổi bật', () => {
    for (const c of [at(3, now), at(3, now - DAY), at(3)]) {
      const r = mustOk(withPity(TUAN.urPity! - 1), { kind: 'gacha_pull', banner: TUAN.id, count: 1, pay: 'ticket' }, c);
      expect(r.result.gacha![0]!.rarity).toBe('UR');
      expect(r.state.gacha.pity['tuan']!.ur).toBe(0);
      const st = gachaStatus(rich, TUAN.id, c)!;
      expect(st.banner.rates.UR).toBe(TUAN.rates.UR);
      expect(st.urOpenAt).toBe(0);
    }
  });

  it('khóa chỉ áp Banner Tuần: banner Thiên Thư không đổi', () => {
    const tt = C.gacha.banners.find(b => b.id === 'thienthu')!;
    const st = gachaStatus(rich, tt.id, at(1, now + DAY))!;
    expect(st.banner.rates).toEqual(tt.rates);
    expect(st.urOpenAt).toBe(0);
  });

  it('serverUrOpenAt: Alpha 0 tuần, máy chủ khác urOpenWeeks tuần từ giờ mở (thiếu giờ mở thì từ lúc tạo), admin đè được', () => {
    const WEEK = 7 * DAY;
    expect(onlineServers.urOpenWeeks).toBe(4);
    expect(onlineServers.alpha.urOpenWeeks).toBe(0);
    expect(serverUrOpenAt({ id: 'alpha', openAt: 0, createdAt: 1000, perks: {} })).toBe(1000);
    expect(serverUrOpenAt({ id: 's1', openAt: 5000, createdAt: 1000, perks: {} })).toBe(5000 + 4 * WEEK);
    expect(serverUrOpenAt({ id: 's1', openAt: 0, createdAt: 1000, perks: {} })).toBe(1000 + 4 * WEEK);
    expect(serverUrOpenAt({ id: 's1', openAt: 5000, createdAt: 1000, perks: { urOpenWeeks: 2 } })).toBe(5000 + 2 * WEEK);
    expect(serverUrOpenAt({ id: 'alpha', openAt: 0, createdAt: 1000, perks: { urOpenWeeks: 1 } })).toBe(1000 + WEEK);
    expect(serverUrOpenAt({ id: 's1', openAt: 5000, createdAt: 1000, perks: { urOpenWeeks: 0 } })).toBe(5000);
  });
});
