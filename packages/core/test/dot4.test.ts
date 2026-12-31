// Rút chốt hằng ngày, kỹ năng bang, độ thân mật, banner tân thủ.
import { describe, expect, it } from 'vitest';
import { guildSkillDefs, intimacyData, pinpullData, pinpullOfDay } from '@nxt/data';
import { apply, freshState, migrate, pinpullView } from '../src';
import type { Ctx, PlayerState } from '../src';
import { afterDot4 } from '../src/dot4';
import { heroInput } from '../src/heroInput';
import { IMPORT_POLICY } from '../src/import';
import { dayKey } from '../src/reducers/daily';
import { intimacyFromBattle, intimacyView } from '../src/reducers/intimacy';
import { rookieView } from '../src/reducers/rookie';
import { mustFail, mustOk, NOW, setup, withItems } from './helpers';

const DAY = 86_400_000;
const opened = (s: PlayerState, cleared = 60): PlayerState => ({ ...s, campaign: { ...s.campaign, cleared } });

describe('rút chốt hằng ngày', () => {
  const levels = (ctx: Ctx) => pinpullOfDay(dayKey(ctx.now, ctx.content.economy.daily));

  it('mỗi ngày ba màn, mỗi bậc một màn, đổi theo ngày', () => {
    const { ctx } = setup();
    const a = levels(ctx).map(l => l.id);
    expect(a.length).toBe(3);
    expect(levels(ctx).map(l => l.tier)).toEqual([1, 2, 3]);
    const { ctx: c2 } = setup({ now: NOW + DAY });
    expect(levels(c2).map(l => l.id)).not.toEqual(a);
  });

  it('một bậc không lặp màn trong một vòng kho', () => {
    const seen = new Map<number, Set<string>>();
    for (let d = 0; d < 24; d++) {
      const { ctx } = setup({ now: NOW + d * DAY });
      for (const l of levels(ctx)) {
        const s = seen.get(l.tier) ?? new Set<string>();
        expect(s.has(l.id), `bậc ${l.tier} lặp ${l.id} ở ngày ${d}`).toBe(false);
        s.add(l.id);
        seen.set(l.tier, s);
      }
    }
  });

  it('chưa mở, sai màn, sai thứ tự thì từ chối', () => {
    const { state, ctx } = setup();
    const lv = levels(ctx)[0]!;
    expect(mustFail({ ...state, campaign: { ...state.campaign, cleared: 0 } }, { kind: 'pinpull_win', level: lv.id, order: lv.wins[0]! }, ctx)).toContain('chưa mở');
    const s = opened(state);
    expect(mustFail(s, { kind: 'pinpull_win', level: 'khong_co', order: [] }, ctx)).toContain('không phải màn hôm nay');
    expect(mustFail(s, { kind: 'pinpull_win', level: lv.id, order: ['khong_co_chot'] }, ctx)).toContain('không thắng');
  });

  it('thắng nhận vàng một lần mỗi màn mỗi ngày, đủ ba màn là ngày tròn', () => {
    const { state, ctx } = setup();
    let s = opened(state);
    const before = s.items['vang'] ?? 0;
    for (const lv of levels(ctx)) {
      const r = mustOk(s, { kind: 'pinpull_win', level: lv.id, order: lv.wins[0]! }, ctx);
      s = r.state;
      expect(r.result.events?.some(e => e.type === 'minigame_played')).toBe(true);
    }
    expect(s.items['vang']!).toBeGreaterThan(before);
    const v = pinpullView(s, { now: ctx.now, content: ctx.content });
    expect(v.keys).toBe(0);
    expect(v.streak).toBe(1);
    expect(s.pinpull!.total).toBe(1);
    const lv = levels(ctx)[0]!;
    expect(mustFail(s, { kind: 'pinpull_win', level: lv.id, order: lv.wins[0]! }, ctx)).toContain('đã nhận');
  });

  it('đủ streakDays ngày tròn liên tiếp tặng Phù Thiên Thư', () => {
    let { state } = setup();
    state = opened(state);
    let got = 0;
    for (let d = 0; d < pinpullData.streakDays; d++) {
      const { ctx } = setup({ now: NOW + d * DAY, seed: d + 1 });
      for (const lv of levels(ctx)) {
        const r = mustOk(state, { kind: 'pinpull_win', level: lv.id, order: lv.wins[0]! }, ctx);
        state = r.state;
        if (r.result.meta?.['streakGift']) got++;
      }
    }
    expect(got).toBe(1);
    expect(state.pinpull!.streak).toBe(pinpullData.streakDays);
  });
});

describe('kỹ năng bang', () => {
  const inGuild = (s: PlayerState): PlayerState => ({ ...s, guild: { ...s.guild, id: 'g1', name: 'Bang', role: 'member' } });
  const withGuild = (ctx: Ctx, level: number): Ctx => ({ ...ctx, ext: { ...(ctx.ext ?? {}), guild: { id: 'g1', level } } });
  const role = guildSkillDefs().find(d => d.kind === 'role')!;

  it('cần bang, cấp bang chặn cấp kỹ năng, trừ Công Đức', () => {
    const { state, ctx } = setup();
    expect(mustFail(withItems(state, { xu_bang: 10000 }), { kind: 'guild_skill_up', skill: role.id }, ctx)).toContain('bang');
    let s = inGuild(withItems(state, { xu_bang: 10000 }));
    s = mustOk(s, { kind: 'guild_skill_up', skill: role.id }, withGuild(ctx, 1)).state;
    expect(s.guildSkills![role.id]).toBe(1);
    expect(s.items['xu_bang']).toBe(10000 - 100);
    expect(mustFail(s, { kind: 'guild_skill_up', skill: role.id }, withGuild(ctx, 1))).toContain('cấp 2');
    expect(mustFail(inGuild(state), { kind: 'guild_skill_up', skill: role.id }, withGuild(ctx, 5))).toContain('Công Đức');
  });

  it('cộng chỉ số đúng vai khi ở bang, tắt khi rời bang', () => {
    const { state, ctx } = setup();
    const heroId = Object.keys(state.heroes).find(id => ctx.content.sim.heroes[id]?.role === (role.kind === 'role' ? role.role : ''))!;
    expect(heroId).toBeTruthy();
    const plain = heroInput(state, heroId, 0, ctx.content).bonus ?? [];
    const learned: PlayerState = { ...inGuild(state), guildSkills: { [role.id]: 6 } };
    const boosted = heroInput(learned, heroId, 0, ctx.content).bonus ?? [];
    expect(boosted.length).toBe(plain.length + 1);
    expect(boosted.at(-1)!.value).toBeCloseTo(0.03);
    const left: PlayerState = { ...learned, guild: { ...learned.guild, id: '' } };
    expect(heroInput(left, heroId, 0, ctx.content).bonus).toEqual(plain);
  });

  it('kỹ năng treo máy cộng thêm vàng khi nhận treo máy', () => {
    const { state, ctx } = setup();
    const base = { ...state, idle: { ...state.idle, lastClaimAt: NOW - 4 * 3600_000 } };
    const plain = mustOk(base, { kind: 'claim_idle' }, ctx);
    const gold = plain.result.reward.find(r => r.item === 'vang')!.qty;
    const learned: PlayerState = { ...inGuild(base), guildSkills: { luong_13: 5 } };
    const boosted = mustOk(learned, { kind: 'claim_idle' }, ctx);
    const gold2 = boosted.result.reward.find(r => r.item === 'vang')!.qty;
    expect(gold2).toBeGreaterThan(gold);
    expect(gold2).toBeLessThanOrEqual(Math.ceil(gold * 1.05) + 1);
  });
});

describe('độ thân mật', () => {
  it('trận thắng cộng điểm có trần mỗi ngày, tướng không sở hữu không tính', () => {
    const { state, ctx } = setup();
    const id = Object.keys(state.heroes)[0]!;
    let s = state;
    for (let i = 0; i < 30; i++) s = intimacyFromBattle(s, [id, 'khong_co'], ctx);
    expect(s.intimacy!.heroes[id]!.exp).toBe(intimacyData.battleDailyCap);
    expect(s.intimacy!.heroes['khong_co']).toBeUndefined();
    const next = intimacyFromBattle(s, [id], { ...ctx, now: ctx.now + DAY });
    expect(next.intimacy!.heroes[id]!.exp).toBe(intimacyData.battleDailyCap + intimacyData.battlePoints);
  });

  it('afterDot4 cộng điểm cho tướng phe ta sau submit_battle thắng', () => {
    const { state, ctx } = setup();
    const opened2 = mustOk(state, { kind: 'start_battle', spec: { mode: 'campaign', stage: 1 } }, { ...ctx, dev: true });
    const routed = { ok: true as const, state: opened2.state, result: { reward: [], cost: [], meta: { win: true } } };
    const out = afterDot4(opened2.state, { kind: 'submit_battle', battleId: 'x', summary: { winner: 0, duration: 1 } } as never, routed, ctx);
    expect(out.ok && Object.keys(out.state.intimacy?.heroes ?? {}).length).toBeGreaterThan(0);
  });

  it('tặng quà trừ giá, có giới hạn lượt mỗi ngày, nhận thưởng bậc một lần', () => {
    const { state, ctx } = setup();
    const id = Object.keys(state.heroes)[0]!;
    let s = withItems(state, { kimcuong: 10000, vang: 0 });
    expect(mustFail(s, { kind: 'intimacy_gift', heroId: id, gift: 'tra_da' }, ctx)).toContain('Không đủ');
    for (let i = 0; i < intimacyData.giftsPerDay; i++) s = mustOk(s, { kind: 'intimacy_gift', heroId: id, gift: 'hop_qua' }, ctx).state;
    expect(mustFail(s, { kind: 'intimacy_gift', heroId: id, gift: 'hop_qua' }, ctx)).toContain('đủ');
    const v = intimacyView(s, id, ctx.now, ctx.content);
    expect(v.level).toBeGreaterThanOrEqual(3);
    expect(v.claimable).toBe(true);
    const kc = s.items['kimcuong']!;
    s = mustOk(s, { kind: 'intimacy_claim', heroId: id }, ctx).state;
    expect(s.items['kimcuong']).toBe(kc + 20);
    s = mustOk(s, { kind: 'intimacy_claim', heroId: id }, ctx).state;
    expect(s.intimacy!.heroes[id]!.claimed).toBe(2);
  });
});

describe('banner tân thủ', () => {
  const ready = () => {
    const { state, ctx } = setup({ seed: 7 });
    return { state: withItems(opened(state), { phu_thienthu: 20 }), ctx };
  };

  it('quay lần đầu trả phí, quay lại miễn phí, có ít nhất 1 SSR, chưa nhận tới khi chốt', () => {
    const { state, ctx } = ready();
    const r1 = mustOk(state, { kind: 'rookie_roll' }, ctx);
    expect(r1.state.items['phu_thienthu']).toBe(15);
    expect(r1.result.gacha!.length).toBe(10);
    expect(r1.result.gacha!.some(p => p.rarity === 'SSR')).toBe(true);
    expect(r1.result.gacha!.filter(p => p.rarity !== 'R').length).toBeGreaterThanOrEqual(3);
    // Chỉ tướng chơi được, không lấy quái, boss của sim.heroes.
    for (const p of r1.result.gacha!) expect(ctx.content.heroOrder.includes(p.heroId), p.heroId).toBe(true);
    expect(Object.keys(r1.state.heroes).length).toBe(Object.keys(state.heroes).length);
    const r2 = mustOk(r1.state, { kind: 'rookie_roll' }, ctx);
    expect(r2.state.items['phu_thienthu']).toBe(15);
    const locked = mustOk(r2.state, { kind: 'rookie_lock' }, ctx);
    expect(locked.state.rookie!.done).toBe(true);
    const ids = r2.state.rookie!.pending!;
    for (const id of ids) expect(locked.state.heroes[id]).toBeTruthy();
    expect(mustFail(locked.state, { kind: 'rookie_roll' }, ctx)).toContain('một lần');
  });

  it('lần quay cuối tự chốt', () => {
    let { state, ctx } = ready();
    const max = rookieView(state, ctx.content)!.def.rolls;
    for (let i = 0; i < max; i++) state = mustOk(state, { kind: 'rookie_roll' }, ctx).state;
    expect(state.rookie!.done).toBe(true);
  });

  it('không đủ phù thì từ chối', () => {
    const { state, ctx } = ready();
    expect(mustFail(withItems(state, { phu_thienthu: 0 }), { kind: 'rookie_roll' }, ctx)).toContain('Không đủ');
  });
});

describe('save và nhập save', () => {
  it('migrate giữ nhánh hợp lệ, bỏ rác', () => {
    const s = freshState(NOW);
    const id = Object.keys(s.heroes)[0]!;
    const raw = {
      ...s, pinpull: { day: '2026-11-01', won: ['a', 1], streak: 2, lastFull: '2026-11-01', total: 3 },
      guildSkills: { mat_day: 99, khong_co: 3 }, intimacy: { day: 'x', battle: { [id]: 4 }, gifts: 2, heroes: { [id]: { exp: 40, claimed: 1 }, la: { exp: 5 } } },
      rookie: { rolls: 2, pending: ['lu_bo'], done: false }
    };
    const m = migrate(raw, NOW);
    expect(m.pinpull).toEqual({ day: '2026-11-01', won: ['a'], streak: 2, lastFull: '2026-11-01', total: 3 });
    expect(m.guildSkills).toEqual({ mat_day: 6 });
    expect(m.intimacy!.heroes).toEqual({ [id]: { exp: 40, claimed: 1 } });
    expect(m.rookie).toEqual({ rolls: 2, pending: ['lu_bo'], done: false });
  });

  it('chính sách nhập save có đủ nhánh', () => {
    for (const k of ['pinpull', 'guildSkills', 'intimacy', 'rookie'] as const) expect(IMPORT_POLICY[k]).toBe('dropped');
  });

  it('lệnh lạ không làm hỏng apply', () => {
    const { state, ctx } = setup();
    const r = apply(state, { kind: 'dev_pinpull', reset: true }, ctx);
    expect(r.ok).toBe(false);
  });
});
