import { describe, expect, it } from 'vitest';
import { simulateBattle } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { itemOrder, marketData, marketSession, marketSplit } from '@nxt/data';
import {
  battleInputFor, makeCtx, marketAutoPicks, marketCarriers, marketDefense, marketInput, marketKey, marketKeyOf, marketStall, marketStallError, marketView, migrate
} from '../../src';
import type { Command, Ctx, MarketExt, MarketTarget, PlayerState } from '../../src';
import { mustFail, mustOk, setup } from '../helpers';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
/** 12:05 giờ Việt Nam, đầu phiên trưa. */
const T0 = Date.UTC(2026, 11, 25, 5, 5);
const ctxAt = (now: number, market?: MarketExt, extra: Partial<Ctx> = {}): Ctx => ({ ...makeCtx(now, 7), ...(market ? { ext: { market } } : {}), ...extra });
const on = (now = T0) => ctxAt(now, {});
const sys = (now = T0) => ctxAt(now, undefined, { system: true });
const daily = ctxAt(T0).content.economy.daily;
const content = ctxAt(T0).content;
const view = (s: PlayerState, now = T0) => marketView(s, { now, content });
const coins = (s: PlayerState) => s.items[marketData.coin] ?? 0;

/** Người chơi đã mở chợ, có đủ kiện bậc cao trong phiên trưa (createdAt chọn để phiên có kiện bậc 3 trở lên). */
function player(): PlayerState {
  const { state } = setup();
  const heroes = Object.fromEntries(Object.entries(state.heroes).map(([id, h]) => [id, { ...h, level: 60 }]));
  const s = { ...state, heroes, campaign: { ...state.campaign, cleared: 130 } };
  for (let i = 0; ; i++) {
    const p = { ...s, profile: { ...s.profile, createdAt: s.profile.createdAt + i } };
    const tiers = view(p).slots.map(x => x.tier);
    if (tiers.filter(t => t >= 4).length >= 3 && tiers.includes(1)) return p;
  }
}
const me = player();
const ids = Object.keys(me.heroes);
const bySlot = (s: PlayerState, min: number, now = T0) => view(s, now).slots.filter(x => x.tier >= min).map(x => x.slot);
const cheap = view(me).slots.find(x => x.tier < marketData.raid.minTier)!.slot;
const [hi1, hi2, hi3] = bySlot(me, 4) as [number, number, number];
const slow = marketCarriers(me, { now: T0, content }).filter(h => content.sim.heroes[h]!.rarity !== 'R');
const assign = (s: PlayerState, picks: { slot: number; hero: string }[], now = T0) => mustOk(s, { kind: 'market_assign', picks }, on(now)).state;
const loaded = assign(me, [{ slot: hi1, hero: slow[0]! }, { slot: hi2, hero: slow[1]! }, { slot: hi3, hero: slow[2]! }]);
const S = marketSession(T0, daily).id;
const rob = (slot: number, raid = 'a:1', by = 'a', x: object = {}): Command => ({ kind: 'market_robbed', raid, by, name: 'Hàng Xóm', session: S, slot, ...x });
const taken = (r: { result: { meta?: Record<string, unknown> } }) => r.result.meta?.['taken'];

describe('phiên chợ', () => {
  it('ba phiên 12, 18, 21 giờ; trước 12 giờ vẫn là phiên tối hôm trước', () => {
    const at = (h: number, m = 0) => marketSession(Date.UTC(2026, 11, 25, h - 7, m), daily);
    expect(at(12).id).toBe('2026-12-25.0');
    expect(at(17, 59).id).toBe('2026-12-25.0');
    expect(at(18).id).toBe('2026-12-25.1');
    expect(at(21).id).toBe('2026-12-25.2');
    expect(at(28).id).toBe('2026-12-25.2');
    expect(at(30).id).toBe('2026-12-25.2');
    expect(at(11, 59).id).toBe('2026-12-24.2');
    for (const h of [3, 5, 12, 18, 21, 23]) {
      const s = at(h);
      expect(marketSession(s.start, daily)).toEqual(s);
      expect(marketSession(s.end - 1, daily)).toEqual(s);
      expect(marketSession(s.end, daily).start).toBe(s.end);
    }
  });

  it('mỗi phiên 6 kiện bậc 1 đến 5, mở phiên không cần lệnh, phiên sau ra kiện khác', () => {
    const a = view(me).slots, b = view(me, T0 + 6 * HOUR).slots;
    expect(a).toHaveLength(6);
    expect(a.every(x => x.tier >= 1 && x.tier <= 5 && x.status === 'idle')).toBe(true);
    expect(view(me, T0 + HOUR).slots).toEqual(a);
    expect(b.map(x => x.tier)).not.toEqual(a.map(x => x.tier));
  });

  it('khóa trước ải 130, cần có mạng', () => {
    const picks = [{ slot: 0, hero: slow[0]! }];
    expect(mustFail({ ...me, campaign: { ...me.campaign, cleared: 129 } }, { kind: 'market_assign', picks }, on())).toContain('mở ở ải');
    expect(mustFail(me, { kind: 'market_assign', picks }, ctxAt(T0))).toContain('mạng');
    expect(mustFail(loaded, { kind: 'market_collect' }, ctxAt(T0 + 2 * HOUR))).toContain('mạng');
  });
});

describe('giao và nhận kiện', () => {
  it('gánh theo thời gian của bậc, tướng R nhanh hơn 20%', () => {
    const c = loaded.market!.crates[0]!;
    expect(c.end - c.at).toBe(marketData.tiers[c.t - 1]!.minutes * MIN);
    const s = { ...me, heroes: { ...me.heroes } };
    const r = content.heroOrder.find(h => content.sim.heroes[h]!.rarity === 'R')!;
    s.heroes[r] ??= { ...me.heroes[slow[0]!]! };
    const f = assign(s, [{ slot: hi1, hero: r }]).market!.crates[0]!;
    expect(f.end - f.at).toBe(marketData.tiers[f.t - 1]!.minutes * MIN * 0.8);
  });

  it('mỗi tướng một kiện, mỗi ô một lần, đi công tác thì không gánh', () => {
    const no = (picks: { slot: number; hero: string }[], s = loaded) => mustFail(s, { kind: 'market_assign', picks }, on());
    expect(no([{ slot: cheap, hero: slow[0]! }])).toContain('một kiện');
    expect(no([{ slot: hi1, hero: slow[3]! }])).toContain('đã giao');
    expect(no([{ slot: cheap, hero: slow[3]! }, { slot: 0, hero: slow[3]! }], me)).toContain('một kiện');
    expect(no([{ slot: 9, hero: slow[3]! }])).toContain('không hợp lệ');
    expect(no([{ slot: cheap, hero: 'khong_co' }])).toContain('chưa về đội');
    const away = { ...loaded, expeditions: { ...loaded.expeditions, runs: [{ heroes: [slow[3]!] } as never] } };
    expect(no([{ slot: cheap, hero: slow[3]! }], away)).toContain('công tác');
    expect(marketCarriers(away, { now: T0, content })).not.toContain(slow[3]);
  });

  it('tới nơi mới nhận, nhận một lần, sang phiên sau vẫn nhận được, quá 2 ngày thì bỏ', () => {
    expect(mustFail(loaded, { kind: 'market_collect' }, on())).toContain('Chưa có kiện');
    const want = loaded.market!.crates.reduce((a, c) => a + marketData.tiers[c.t - 1]!.coins, 0);
    const r = mustOk(loaded, { kind: 'market_collect' }, on(T0 + 8 * HOUR));
    expect(coins(r.state)).toBe(want);
    expect(r.state.market!.total).toBe(3);
    mustFail(r.state, { kind: 'market_collect' }, on(T0 + 8 * HOUR));
    expect(view(loaded, T0 + 3 * DAY)).toMatchObject({ ready: 0, readyCoins: 0 });
    // Nhận trong phiên thì ô đã giao không giao lại được.
    const same = mustOk(loaded, { kind: 'market_collect' }, on(T0 + 2 * HOUR)).state;
    mustFail(same, { kind: 'market_assign', picks: [{ slot: hi1, hero: slow[4]! }] }, on(T0 + 2 * HOUR));
  });

  it('tự chia giao đủ các ô trống bằng tướng khác nhau', () => {
    const picks = marketAutoPicks(me, { now: T0, content });
    expect(picks).toHaveLength(6);
    expect(view(assign(me, picks)).slots.every(x => x.status === 'carrying')).toBe(true);
    expect(marketAutoPicks(assign(me, picks), { now: T0, content })).toEqual([]);
  });
});

describe('bị giành', () => {
  it('chỉ lệnh hệ thống; lấy kiện thì chủ giữ 40%, ghi nợ, tướng thôi gánh', () => {
    mustFail(loaded, rob(hi1), on());
    const r = mustOk(loaded, rob(hi1), sys());
    const c = loaded.market!.crates.find(x => x.i === hi1)!;
    expect(taken(r)).toBe(true);
    expect(coins(r.state)).toBe(marketSplit(c.t).kept);
    expect(r.state.market!.debts).toMatchObject([{ id: 'a:1', by: 'a', t: c.t }]);
    expect(view(r.state).slots[hi1]).toMatchObject({ status: 'lost', crate: { by: 'Hàng Xóm' } });
  });

  it('kiện bậc 1, 2 không giành được', () => {
    const s = assign(me, [{ slot: cheap, hero: slow[0]! }]);
    expect(taken(mustOk(s, rob(cheap), sys()))).toBe(false);
    expect(marketStallError(marketStall(s, { now: T0, content }), S, cheap, T0)).toContain('rẻ');
  });

  it('khiên 2 giờ sau khi bị giành', () => {
    const s = mustOk(loaded, rob(hi1), sys()).state;
    expect(taken(mustOk(s, rob(hi2, 'b:1', 'b'), sys(T0 + MIN)))).toBe(false);
    expect(view(s, T0 + MIN).shield).toBe(T0 + 2 * HOUR);
    const later = T0 + 2 * HOUR;
    expect(view(s, later).shield).toBe(0);
    const again = { ...s, market: { ...s.market!, crates: s.market!.crates.map(c => ({ ...c, end: later + HOUR })) } };
    expect(taken(mustOk(again, rob(hi2, 'b:2', 'b'), sys(later)))).toBe(true);
  });

  it('mất tối đa 3 kiện một ngày, sang ngày mở lại', () => {
    const full = { ...loaded, market: { ...loaded.market!, day: '2026-12-25', lost: 3 } };
    expect(taken(mustOk(full, rob(hi1), sys()))).toBe(false);
    expect(marketStall(full, { now: T0, content }).safe).toBe(Date.UTC(2026, 11, 25, 22));
    const two = { ...full, market: { ...full.market, lost: 2 } };
    expect(taken(mustOk(two, rob(hi1), sys()))).toBe(true);
    expect(taken(mustOk({ ...full, market: { ...full.market, day: '2026-12-24' } }, rob(hi1), sys()))).toBe(true);
  });

  it('hai người giành cùng một kiện thì một người được; gửi lại cùng lượt ra đúng kết quả cũ', () => {
    const a = mustOk(loaded, rob(hi1, 'a:1', 'a'), sys());
    const b = mustOk(a.state, rob(hi1, 'b:1', 'b'), sys());
    expect([taken(a), taken(b)]).toEqual([true, false]);
    const again = mustOk(b.state, rob(hi1, 'a:1', 'a'), sys());
    expect(taken(again)).toBe(true);
    expect(again.state).toEqual(b.state);
    expect(taken(mustOk(again.state, rob(hi1, 'b:1', 'b'), sys()))).toBe(false);
  });

  it('không vừa bị lấy vừa thu: kiện tới nơi hoặc đã nhận thì không lấy được, kiện bị lấy thì không nhận được', () => {
    const at = T0 + 61 * MIN;
    expect(taken(mustOk(loaded, rob(hi1), sys(at)))).toBe(false);
    const got = mustOk(loaded, { kind: 'market_collect' }, on(at)).state;
    expect(taken(mustOk(got, rob(hi1), sys(at)))).toBe(false);
    const lost = mustOk(loaded, rob(hi1), sys()).state;
    const rest = loaded.market!.crates.filter(c => c.i !== hi1).reduce((a, c) => a + marketData.tiers[c.t - 1]!.coins, 0);
    expect(mustOk(lost, { kind: 'market_collect' }, on(at)).result.reward).toEqual([{ item: marketData.coin, qty: rest }]);
  });
});

describe('trông sạp hộ', () => {
  const g = (s: PlayerState, now = T0, guard: MarketExt['guard'] = { name: 'Bạn' }) => [s, { kind: 'market_guard', friend: 'f' } as Command, ctxAt(now, { guard })] as const;
  it('nhận 1 Tim, mỗi phiên một lần', () => {
    const r = mustOk(...g(me));
    expect(r.result.reward).toEqual([{ item: 'tim', qty: 1 }]);
    expect(mustFail(...g(r.state, T0 + HOUR))).toContain('đã trông hộ');
    mustOk(...g(r.state, T0 + 6 * HOUR));
    expect(mustFail(...g(me, T0, { error: 'Chưa là bạn bè' }))).toBe('Chưa là bạn bè');
  });
  it('sạp được che 30 phút, mỗi sạp một người trông mỗi phiên', () => {
    const w = (by: string): Command => ({ kind: 'market_watched', by, name: 'Bạn' });
    mustFail(loaded, w('f'), on());
    mustFail(me, w('f'), sys());
    const s = mustOk(loaded, w('f'), sys()).state;
    expect(taken(mustOk(s, rob(hi1), sys(T0 + 29 * MIN)))).toBe(false);
    expect(taken(mustOk(s, rob(hi1), sys(T0 + 30 * MIN)))).toBe(true);
    expect(mustOk(s, w('f'), sys(T0 + MIN)).state).toEqual(s);
    expect(mustFail(s, w('g'), sys(T0 + 31 * MIN))).toContain('có người trông');
  });
});

describe('đi giành', () => {
  const strong = marketDefense(me, content);
  const weak: UnitInput[] = strong.map(x => ({ heroId: x.heroId, cell: x.cell, level: 1 }));
  const target = (units = weak, slot = hi1): MarketTarget => ({ id: 'v', name: 'Chủ Sạp', s: S, i: slot, t: 4, units });
  const start = (x: { slot?: number; target?: string } = {}): Command =>
    ({ kind: 'start_battle', spec: { mode: 'market', key: marketKey('v', S, x.slot ?? hi1), args: { team: strong, ...(x.target ? { target: x.target } : {}) } } });
  const submit = (s: PlayerState): Command => {
    const session = s.battle.session!;
    const log = simulateBattle(battleInputFor(s, session, content), content.sim);
    return { kind: 'submit_battle', battleId: session.id, inputs: [], summary: { winner: log.winner, duration: log.duration, score: log.score } } as Command;
  };
  const fight = (s: PlayerState, isTaken: boolean, cmd = start(), units = weak, now = T0) => {
    const a = mustOk(s, cmd, ctxAt(now, { raid: target(units) })).state;
    return mustOk(a, submit(a), ctxAt(now, { result: { taken: isTaken } }));
  };

  it('thắng và lấy được kiện thì nhận 60% Xu Chợ, tốn một lượt', () => {
    const r = fight(me, true);
    expect(r.result.reward).toEqual([{ item: marketData.coin, qty: marketSplit(4).taken }]);
    expect(r.result.meta).toMatchObject({ marketWon: true, marketTaken: true });
    expect(view(r.state).raidsLeft).toBe(4);
    expect(r.state.market!.team).toEqual(strong);
  });

  it('tối đa 5 lượt một ngày, sang ngày có lại', () => {
    let s = me;
    for (let i = 0; i < 5; i++) s = fight(s, true).state;
    expect(mustFail(s, start(), ctxAt(T0, { raid: target() }))).toContain('hết lượt');
    mustOk(s, start(), ctxAt(T0 + DAY, { raid: target() }));
  });

  it('thắng mà kiện không còn thì trả lượt, thua thì mất lượt, không có kết quả của chủ sạp thì không có thưởng', () => {
    const miss = fight(me, false);
    expect(miss.result.reward).toEqual([]);
    expect(view(miss.state).raidsLeft).toBe(5);
    const lose = fight(me, true, start(), strong.map(x => ({ heroId: x.heroId, cell: x.cell, level: 200, star: 5 })));
    expect(lose.result.meta).toMatchObject({ marketWon: false, marketTaken: false });
    expect(view(lose.state).raidsLeft).toBe(4);
    const a = mustOk(me, start(), ctxAt(T0, { raid: target() })).state;
    expect(coins(mustOk(a, submit(a), ctxAt(T0)).state)).toBe(0);
  });

  it('khai thắng khi mô phỏng ra thua thì bị từ chối', () => {
    const a = mustOk(me, start(), ctxAt(T0, { raid: target(strong.map(x => ({ heroId: x.heroId, cell: x.cell, level: 200, star: 5 }))) })).state;
    const cmd = submit(a) as Extract<Command, { kind: 'submit_battle' }>;
    const r = mustOk(a, { ...cmd, summary: { ...cmd.summary, winner: 0 } }, ctxAt(T0, { result: { taken: true } }));
    expect(r.result).toMatchObject({ reward: [], meta: { rejected: true } });
  });

  it('đòi nợ không tốn lượt, mỗi món một lần, đúng người, trong 3 ngày', () => {
    const owed = mustOk(loaded, rob(hi1, 'v:9', 'v'), sys()).state;
    const spent = { ...owed, market: { ...owed.market!, raids: 5 } };
    const cmd = start({ target: 'v:9' });
    const r = fight(spent, true, cmd);
    expect(r.state.market!.debts).toMatchObject([{ id: 'v:9', used: true, paid: true }]);
    expect(r.state.market!.raids).toBe(5);
    expect(mustFail(r.state, cmd, ctxAt(T0, { raid: target() }))).toContain('đã đi đòi');
    const lost = fight(spent, true, cmd, strong.map(x => ({ heroId: x.heroId, cell: x.cell, level: 200, star: 5 }))).state;
    expect(mustFail(lost, cmd, ctxAt(T0, { raid: target() }))).toContain('đã đi đòi');
    expect(fight(spent, false, cmd).state.market!.debts[0]!.used).toBeUndefined();
    expect(mustFail(spent, start({ target: 'x:1' }), ctxAt(T0, { raid: target() }))).toContain('quá hạn');
    expect(mustFail(spent, cmd, ctxAt(T0 + 3 * DAY, { raid: target() }))).toContain('quá hạn');
  });

  it('kiện bị đòi không ghi nợ mới', () => {
    expect(mustOk(loaded, rob(hi1, 'a:2', 'a', { revenge: true }), sys()).state.market!.debts).toEqual([]);
  });

  it('thiếu mạng, sạp đóng, đội sai thì không mở trận', () => {
    expect(mustFail(me, start(), ctxAt(T0))).toContain('mạng');
    expect(mustFail(me, start(), ctxAt(T0, { raid: { error: 'Sạp này đang được để yên' } }))).toContain('để yên');
    mustFail(me, start({ slot: hi2 }), ctxAt(T0, { raid: target() }));
    const bad = { kind: 'start_battle', spec: { mode: 'market', key: marketKey('v', S, hi1), args: { team: strong.slice(1) } } } as Command;
    expect(mustFail(me, bad, ctxAt(T0, { raid: target() }))).toContain('đủ 3 tướng');
    expect(marketKeyOf(marketKey('mock:a:b', S, 2))).toEqual({ target: 'mock:a:b', session: S, slot: 2 });
    expect(marketKeyOf('abc')).toBeNull();
  });

  it('sạp nhà cộng 10% chỉ số cho bên giữ, đi đòi nợ thì cộng cho bên đòi', () => {
    const a = mustOk(me, start(), ctxAt(T0, { raid: target() })).state;
    const input = battleInputFor(a, a.battle.session!, content);
    expect(input.modifiers).toHaveLength(2);
    expect(input.modifiers!.every(m => m.kind === 'stat' && m.side === 1 && m.value === 0.1)).toBe(true);
    const revenge = marketInput(1, input.left.units, input.right.units, 0);
    expect(revenge.modifiers!.every(m => m.kind === 'stat' && m.side === 0)).toBe(true);
  });
});

describe('đội giữ sạp, bản chép và save', () => {
  it('đội giữ sạp: chưa xếp thì ba tướng mạnh nhất, xếp được khi không có mạng', () => {
    expect(marketDefense(me, content)).toHaveLength(3);
    const team = ids.slice(0, 3).map((heroId, i) => ({ heroId, cell: i }));
    expect(marketDefense(mustOk(me, { kind: 'market_set_defense', team }, ctxAt(T0)).state, content)).toEqual(team);
    mustFail(me, { kind: 'market_set_defense', team: [team[0]!, team[0]!, team[1]!] }, ctxAt(T0));
  });
  it('bản chép chỉ có kiện đang đi đường; sắp tới nơi thì không mở trận giành', () => {
    const st = marketStall(loaded, { now: T0, content });
    expect(st.crates).toHaveLength(3);
    const c = st.crates.find(x => x.i === hi1)!;
    expect(marketStallError(st, S, hi1, T0)).toBe('');
    expect(marketStallError(st, S, hi1, c.end - 30_000)).toContain('sắp tới nơi');
    expect(marketStallError(st, S, 9, T0)).toContain('đã giao xong');
    expect(marketStall(loaded, { now: T0 + 2 * HOUR, content }).crates).toEqual([]);
  });
  it('nạp lại giữ nguyên, nhánh hỏng thì dọn', () => {
    const s = mustOk(loaded, rob(hi1), sys()).state;
    expect(migrate(JSON.parse(JSON.stringify(s)), T0).market).toEqual(s.market);
    const bad = migrate({ ...JSON.parse(JSON.stringify(s)), market: { crates: [{ s: 1 }, null], debts: 'x', raids: -3, watch: 5, defense: [{}] } }, T0).market!;
    expect(bad).toMatchObject({ crates: [], debts: [], raids: 0, defense: [] });
    expect(view(migrate({ ...JSON.parse(JSON.stringify(s)), market: 7 }, T0)).slots).toHaveLength(6);
  });
  it('dev_market chỉ ở bản dev', () => {
    mustFail(loaded, { kind: 'dev_market' }, ctxAt(T0));
    expect(view(mustOk(loaded, { kind: 'dev_market' }, ctxAt(T0, {}, { dev: true })).state).ready).toBe(3);
    expect(itemOrder).toContain(marketData.coin);
  });
});
