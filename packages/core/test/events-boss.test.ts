// Boss Sự Kiện: event_boss_fight chạy sim tất định, trừ lượt ngày, cộng điểm theo pointsPerPct, phát
// event_boss_fought; event_boss_claim theo ctx.ext.eventBoss; eventBossView. EventDef dựng trong test (dữ liệu boss thật do task
// data-events làm), không phụ thuộc events.json.
import { describe, expect, it } from 'vitest';
import type { EventDef } from '@nxt/data';
import { dayKey, eventBossView, makeCtx } from '../src';
import type { Ctx, PlayerState } from '../src';
import { LEGACY_STARTER } from '../src/migrate';
import { simulateBattle } from '@nxt/sim';
import type { BattleLog, Hit, SimEvent, UnitSnap } from '@nxt/sim';
import { eventBossBattleInput, eventBossDamage, eventBossTeam, VIRTUAL_EVENT_POINTS_MAX } from '../src/reducers/events-boss';
import { mustFail, mustOk, NOW, setup } from './helpers';

const DAY_MS = 24 * 3600 * 1000;
const ID = 'test_boss_ev';
const { state: base } = setup();

const BOSS: NonNullable<EventDef['boss']> = {
  team: [LEGACY_STARTER[0]!, LEGACY_STARTER[1]!, 'khong_co_tuong_nay'],
  hp: 1_000_000,
  fightsPerDay: 3,
  pointsPerPct: 5,
  milestones: [
    { pct: 10, reward: [{ item: 'vang', qty: 1000 }] },
    { pct: 50, reward: [{ item: 'kimcuong', qty: 20 }] }
  ]
};

const DEF: EventDef = {
  id: ID, kind: 'points',
  start: new Date(NOW - 2 * DAY_MS).toISOString(), end: new Date(NOW + 3 * DAY_MS).toISOString(),
  points: { rules: [], milestones: [{ at: 50, reward: [{ item: 'vang', qty: 1 }] }] },
  boss: BOSS
};

/** Ctx có thêm DEF trong danh sách sự kiện, giờ now, seed, ext tùy chọn. */
function ctxOf(opts: { now?: number; seed?: number; def?: EventDef; ext?: Ctx['ext'] } = {}): Ctx {
  const c = makeCtx(opts.now ?? NOW, opts.seed ?? 42);
  const def = opts.def ?? DEF;
  return {
    ...c, content: { ...c.content, events: { ...c.content.events, events: [...c.content.events.events, def] } },
    ...(opts.ext ? { ext: opts.ext } : {})
  };
}

const at = (cleared: number, s: PlayerState = base): PlayerState => ({ ...s, campaign: { ...s.campaign, cleared } });
const S = at(120);
const fight = { kind: 'event_boss_fight', event: ID } as const;
const claim = (index: number) => ({ kind: 'event_boss_claim', event: ID, index }) as const;
const RUN = `${ID}@${dayKey(Date.parse(DEF.start!), makeCtx(NOW).content.economy.daily)}`;

describe('eventBossTeam', () => {
  it('bỏ id lạ, người đầu là boss ô giữa, cấp theo ải gốc', () => {
    const c = ctxOf();
    const low = eventBossTeam(BOSS, 1, c.content);
    const high = eventBossTeam(BOSS, 300, c.content);
    expect(low.map(u => u.heroId)).toEqual([LEGACY_STARTER[0], LEGACY_STARTER[1]]);
    expect(low[0]).toMatchObject({ cell: 4, boss: true });
    expect(low[1]!.boss).toBeUndefined();
    expect(high[0]!.level!).toBeGreaterThan(low[0]!.level!);
  });
});

describe('event_boss_fight', () => {
  it('đánh được, cộng điểm pct x pointsPerPct, ghi tiến độ boss, phát event_boss_fought', () => {
    const r = mustOk(S, fight, ctxOf());
    const pct = r.result.meta!.pct as number;
    const damage = r.result.meta!.damage as number;
    expect(Number.isInteger(pct) && pct >= 0 && pct <= 100).toBe(true);
    expect(damage).toBeGreaterThanOrEqual(0);
    expect(r.result.meta!.run).toBe(RUN);
    const p = r.state.events[ID]!;
    expect(p.run).toBe(RUN);
    expect(p.points).toBe(pct * BOSS.pointsPerPct);
    expect(p.boss).toEqual({ day: dayKey(NOW, ctxOf().content.economy.daily), fights: 1, best: pct, claimed: [], ...(pct === 0 && damage > 0 ? { hit: true } : {}) });
    expect(r.result.events).toContainEqual({ type: 'event_boss_fought', n: 1, tags: { event: ID, pct } });
    expect(r.result.meta!.fightsLeft).toBe(BOSS.fightsPerDay - 1);
  });

  it('đội mạnh bào được máu (pct dương)', () => {
    const r = mustOk(S, fight, ctxOf());
    expect(r.result.meta!.damage as number).toBeGreaterThan(0);
  });

  it('tất định: cùng seed cùng kết quả', () => {
    const a = mustOk(S, fight, ctxOf({ seed: 7 }));
    const b = mustOk(S, fight, ctxOf({ seed: 7 }));
    expect(a.result.meta).toEqual(b.result.meta);
    expect(a.state.events[ID]).toEqual(b.state.events[ID]);
  });

  it('hết lượt trong ngày thì từ chối, sang ngày đếm lại', () => {
    let s = S;
    for (let i = 0; i < BOSS.fightsPerDay; i++) s = mustOk(s, fight, ctxOf({ seed: i + 1 })).state;
    expect(s.events[ID]!.boss!.fights).toBe(BOSS.fightsPerDay);
    expect(mustFail(s, fight, ctxOf())).toMatch(/hết lượt/);
    const best = s.events[ID]!.boss!.best;
    const points = s.events[ID]!.points;
    const r = mustOk(s, fight, ctxOf({ now: NOW + DAY_MS }));
    const b = r.state.events[ID]!.boss!;
    expect(b.fights).toBe(1);
    expect(b.day).toBe(dayKey(NOW + DAY_MS, ctxOf().content.economy.daily));
    expect(b.best).toBe(Math.max(best, r.result.meta!.pct as number));
    expect(r.state.events[ID]!.points).toBe(points + (r.result.meta!.pct as number) * BOSS.pointsPerPct);
  });

  it('sự kiện chưa bắt đầu hay đã hết thì từ chối', () => {
    expect(mustFail(S, fight, ctxOf({ now: NOW + 4 * DAY_MS }))).toMatch(/không đang chạy/);
    expect(mustFail(S, fight, ctxOf({ now: NOW - 3 * DAY_MS }))).toMatch(/không đang chạy/);
  });

  it('sự kiện không có boss thì từ chối', () => {
    const { boss: _b, ...noBoss } = DEF;
    expect(mustFail(S, fight, ctxOf({ def: noBoss }))).toMatch(/không có Boss/);
  });

  it('tính năng khóa thì từ chối', () => {
    expect(mustFail(at(0), fight, ctxOf())).toMatch(/chưa mở/);
    const locked: EventDef = { ...DEF, feature: 'artifact' as EventDef['feature'] };
    expect(mustFail(S, fight, ctxOf({ def: locked }))).toMatch(/chưa mở/);
  });

  it('đội chiến dịch trống thì từ chối', () => {
    const empty = { ...S, lineups: { ...S.lineups, campaign: [] } };
    expect(mustFail(empty, fight, ctxOf())).toMatch(/trống/);
  });

  it('nhân hệ số points_mult của sự kiện', () => {
    const multDef: EventDef = { ...DEF, boosts: [{ kind: 'points_mult', event: ID, mult: 2 }] };
    const r = mustOk(S, fight, ctxOf({ def: multDef }));
    expect(r.state.events[ID]!.points).toBe(Math.floor((r.result.meta!.pct as number) * BOSS.pointsPerPct * 2));
  });
});

describe('event_boss_claim', () => {
  const fought = mustOk(S, fight, ctxOf()).state;
  const ext = (pct: number, run = RUN): Ctx['ext'] => ({ eventBoss: { [ID]: { run, pct } } });

  it('thiếu ext thì từ chối với câu dễ hiểu', () => {
    expect(mustFail(fought, claim(0), ctxOf())).toMatch(/kết nối máy chủ/);
  });

  it('đủ mốc thì nhận, cộng thưởng; nhận lần hai bị từ chối', () => {
    const c = ctxOf({ ext: ext(12) });
    const r = mustOk(fought, claim(0), c);
    expect(r.result.reward).toEqual(BOSS.milestones[0]!.reward);
    expect(r.state.items.vang ?? 0).toBe((fought.items.vang ?? 0) + 1000);
    expect(r.state.events[ID]!.boss!.claimed).toEqual([0]);
    expect(mustFail(r.state, claim(0), c)).toMatch(/đã nhận/);
  });

  it('chưa tới mốc, mốc không có, lệch lượt, chưa đánh lượt nào thì từ chối', () => {
    expect(mustFail(fought, claim(1), ctxOf({ ext: ext(30) }))).toMatch(/chưa tới mốc/);
    expect(mustFail(fought, claim(5), ctxOf({ ext: ext(100) }))).toMatch(/Không có mốc/);
    expect(mustFail(fought, claim(0), ctxOf({ ext: ext(100, `${ID}@2020-01-01`) }))).toMatch(/ít nhất một lượt/);
    expect(mustFail(S, claim(0), ctxOf({ ext: ext(100) }))).toMatch(/ít nhất một lượt/);
  });
});

describe('eventBossView', () => {
  it('lượt còn, kỷ lục, mốc reached theo máu chung, claimed', () => {
    const c = ctxOf();
    expect(eventBossView({ ...DEF, boss: undefined }, undefined, 0, NOW, c)).toBeNull();
    const empty = eventBossView(DEF, undefined, 0, NOW, c)!;
    expect(empty).toEqual({
      fightsLeft: 3, fightsPerDay: 3, best: 0,
      milestones: [{ index: 0, pct: 10, reached: false, claimed: false }, { index: 1, pct: 50, reached: false, claimed: false }]
    });
    const s = mustOk(S, fight, c).state;
    const claimed = mustOk(s, claim(0), ctxOf({ ext: { eventBoss: { [ID]: { run: RUN, pct: 20 } } } })).state;
    const p = claimed.events[ID]!;
    const v = eventBossView(DEF, p, 20, NOW, c)!;
    expect(v.fightsLeft).toBe(2);
    expect(v.best).toBe(p.boss!.best);
    expect(v.milestones.map(m => [m.reached, m.claimed])).toEqual([[true, true], [false, false]]);
    expect(eventBossView(DEF, p, 20, NOW + DAY_MS, c)!.fightsLeft).toBe(3);
  });
});

// Mùa 2 con-lai: phần bào là tổng máu bị trừ qua các đòn, hồi máu của đội boss không xóa phần đã bào (Trung Thu bào 0%
// vì Chú Cuội đầu đội máu bossMaxHpAt hồi 6% máu tối đa mỗi 4 giây, Hằng Nga hồi 3% máu tối đa).
describe('eventBossDamage', () => {
  const unit = (uid: string, side: 0 | 1, maxHp: number, extra: Partial<UnitSnap> = {}) =>
    ({ uid, heroId: 'x', side, cell: 4, x: 0, y: 0, maxHp, hp: maxHp, boss: false, stats: {}, ...extra }) as unknown as UnitSnap;
  const dmg = (target: string, amount: number, hp: number, extra: Record<string, unknown> = {}) =>
    ({ target, kind: 'damage', amount, crit: false, counter: false, hp, rage: 0, died: hp <= 0, revived: false, ...extra }) as Hit;
  const heal = (target: string, amount: number, hp: number) => ({ target, kind: 'heal', amount, hp }) as Hit;
  const logOf = (units: UnitSnap[], events: SimEvent[], finalHp: Record<string, number>) =>
    ({ seed: 1, units, events, finalHp, winner: 1, duration: 60, damageDealt: {}, inputs: [], sides: [] }) as unknown as BattleLog;

  it('hồi máu (đòn hồi, hồi định kỳ) không trừ phần đã bào; đòn kết liễu chỉ tính tới hết máu; tự gây máu và đơn vị sinh không tính', () => {
    const units = [unit('a', 0, 500), unit('b', 1, 1000, { boss: true }), unit('c', 1, 200), unit('s', 1, 300, { spawn: 'summon' })];
    const events: SimEvent[] = [
      { t: 'impact', time: 1, actor: 'a', skill: 'k', ult: false, hits: [dmg('b', 300, 700), dmg('s', 100, 200)] },
      { t: 'impact', time: 2, actor: 'c', skill: 'k', ult: true, hits: [heal('b', 300, 1000)] },
      { t: 'impact', time: 3, actor: 'a', skill: 'k', ult: false, hits: [dmg('b', 200, 800)] },
      { t: 'regen', time: 4, unit: 'b', amount: 200, hp: 1000 },
      { t: 'impact', time: 5, actor: 'c', skill: 'k', ult: false, hits: [dmg('c', 50, 150, { self: true })] },
      { t: 'pulse', time: 6, source: 'hazard', hits: [dmg('c', 100, 50)] },
      { t: 'impact', time: 7, actor: 'a', skill: 'k', ult: true, hits: [dmg('c', 900, 0)] }
    ];
    const r = eventBossDamage(logOf(units, events, { a: 500, b: 1000, c: 0, s: 200 }));
    // b: 300 + 200 (hồi giữa chừng không trừ), c: 100 + 50 (kết liễu chỉ tới hết máu), tự gây 50 và đơn vị sinh không tính.
    expect(r).toEqual({ damage: 650, maxHp: 1200, pct: 54 });
  });

  it('đội boss không hồi máu: bằng máu mất cuối trận như trước', () => {
    const c = ctxOf();
    const def: EventDef = { ...DEF, boss: { ...BOSS, team: ['thang_dem_nguoi'] } };
    const input = eventBossBattleInput(S, def, 99, c.content)!;
    const log = simulateBattle(input, c.content.sim);
    const foes = log.units.filter(u => u.side === 1 && !u.spawn);
    const healed = log.events.some(e => (e.t === 'regen' && foes.some(u => u.uid === e.unit)) ||
      ('hits' in e && e.hits.some(h => h.kind === 'heal' && foes.some(u => u.uid === h.target))));
    expect(healed).toBe(false);
    const lost = Math.round(foes.reduce((a, u) => a + u.maxHp - Math.max(0, log.finalHp[u.uid] ?? 0), 0));
    expect(eventBossDamage(log).damage).toBe(lost);
  });

  it('Trung Thu (Chú Cuội đầu đội, Hằng Nga, Thằng Bờm): máu cuối trận gần đầy nhưng bào được phần trăm dương', () => {
    // Đội cựu 12 tướng mẫu yếu so với đội boss lễ nên đo ở ải gốc 10; bot thật ngày 42 tới 98 bào 7 tới 37% (báo cáo con-lai).
    const c = ctxOf();
    const def = c.content.events.events.find(e => e.id === 'trung_thu_2027')!;
    expect(def.boss!.team[0]).toBe('chu_cuoi');
    let lostPct = 0;
    let newPct = 0;
    for (const seed of [1, 2, 3]) {
      const log = simulateBattle(eventBossBattleInput(at(10), def, seed, c.content)!, c.content.sim);
      const foes = log.units.filter(u => u.side === 1 && !u.spawn);
      const max = foes.reduce((a, u) => a + u.maxHp, 0);
      lostPct += (100 * foes.reduce((a, u) => a + u.maxHp - Math.max(0, log.finalHp[u.uid] ?? 0), 0)) / max;
      newPct += eventBossDamage(log).pct;
    }
    expect(lostPct / 3).toBeLessThan(1);
    expect(newPct / 3).toBeGreaterThanOrEqual(3);
  });
});

// Mùa 2 con-lai: lệnh hệ thống virtual_event_points cho người ảo của admin (apps/api virtual/events.ts).
describe('virtual_event_points', () => {
  const virt = (s: PlayerState): PlayerState => ({ ...s, account: { ...s.account, virtual: { batch: 'a', day: 7, createdAt: NOW } } });
  const cmd = (points: number, event = ID) => ({ kind: 'virtual_event_points', event, points }) as const;
  const sys = (): Ctx => ({ ...ctxOf(), system: true });

  it('chỉ server, chỉ người ảo, sự kiện đang chạy, điểm nguyên trong khoảng', () => {
    expect(mustFail(virt(S), cmd(5), ctxOf())).toMatch(/chỉ server gửi/);
    expect(mustFail(S, cmd(5), sys())).toMatch(/Chỉ người chơi ảo/);
    expect(mustFail(virt(S), cmd(0), sys())).toMatch(/số nguyên từ 1/);
    expect(mustFail(virt(S), cmd(1.5), sys())).toMatch(/số nguyên từ 1/);
    expect(mustFail(virt(S), cmd(VIRTUAL_EVENT_POINTS_MAX + 1), sys())).toMatch(/số nguyên từ 1/);
    expect(mustFail(virt(S), cmd(5, 'khong_co'), sys())).toMatch(/không đang chạy/);
  });

  it('cộng thẳng vào tiến độ lượt đang chạy, cộng dồn, không đụng tiến độ boss', () => {
    const a = mustOk(virt(S), cmd(40), sys());
    expect(a.state.events[ID]).toMatchObject({ run: RUN, points: 40 });
    expect(a.result.meta).toEqual({ event: ID, run: RUN, points: 40, total: 40 });
    const fought = mustOk(a.state, fight, sys()).state;
    const before = fought.events[ID]!;
    const b = mustOk(fought, cmd(15), sys());
    expect(b.state.events[ID]).toEqual({ ...before, points: before.points + 15 });
  });
});
