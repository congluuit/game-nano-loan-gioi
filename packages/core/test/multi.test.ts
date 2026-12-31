// Lượt ba đội (multiTeams.ts và reducers/multi.ts): xếp ba đội không trùng tướng, tự điền, mở lượt ở hạng cao, ba phiên nối
// nhau, thắng 2 là xong, thưởng một lần, và mọi cách bỏ dở (rời trận, hết hạn, để lâu, nộp lệch, nộp lại) đều có kết cục.
import { describe, expect, it } from 'vitest';
import { guildWarAttackReward, guildWarData, seatMulti } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import type { BattleLog } from '@nxt/sim';
import {
  arenaView, battleInputFor, battleStats, lineupOf, makeCtx, migrate, multiPending, multiTeamInputs, multiTeams, multiWinner, SIM_OUTDATED_TEXT, teamInputOf
} from '../src';
import { freshHero } from '../src/migrate';
import type { BattleSpec, BattleSummary, Command, Ctx, GuildWarExt, PlayerState, Slot } from '../src';
import { mustFail, mustOk, NOW, setup, withItems } from './helpers';

const { state: fresh, ctx } = setup();
const c = ctx.content;
const S = c.arena.seats;
const TICKET = c.arena.ticket;
const IDS = Object.keys(c.sim.heroes).filter(id => c.sim.heroes[id]!.rarity).slice(0, 16);
const slots = (ids: string[]): Slot[] => ids.map((heroId, i) => ({ heroId, cell: [1, 0, 2, 7, 6][i]! }));

/** Hạng rank, 16 tướng cấp level, đội chiến dịch là năm tướng đầu. */
function player(level: number, rank = 20, n = 16): PlayerState {
  const heroes = Object.fromEntries(IDS.slice(0, n).map(id => [id, { ...freshHero(id), level, ...(level > 100 ? { star: 10, awakened: true } : {}) }]));
  const s = withItems({ ...fresh, heroes, campaign: { ...fresh.campaign, cleared: 150 }, lineups: { ...fresh.lineups, campaign: slots(IDS.slice(0, 5)) } }, { [TICKET]: 10 });
  return mustOk(s, { kind: 'dev_set_arena', rank }, makeCtx(NOW, 42, true)).state;
}
const strong = player(240);
const weak = player(1);
const at = (ms: number, over: Partial<Ctx> = {}): Ctx => ({ ...makeCtx(NOW + ms, 42), ...over });
const SPEC = { mode: 'arena', slot: 0, multi: true } as const;

const summaryOf = (log: BattleLog): BattleSummary => ({ winner: log.winner, duration: log.duration, ...(log.score ? { score: log.score } : {}), ...battleStats(log) });
const run = (s: PlayerState) => simulateBattle(battleInputFor(s, s.battle.session!, c), c.sim);
function submitOf(s: PlayerState): Extract<Command, { kind: 'submit_battle' }> {
  const log = run(s);
  return { kind: 'submit_battle', battleId: s.battle.session!.id, inputs: log.inputs, summary: summaryOf(log) };
}
const open = (s: PlayerState, cx: Ctx = at(0), spec: BattleSpec = SPEC) => mustOk(s, { kind: 'start_battle', spec }, cx);
const next = (s: PlayerState, cx: Ctx, spec: BattleSpec = SPEC) => open(s, cx, { ...spec, round: s.battle.multi!.results.length } as BattleSpec);
const tickets = (s: PlayerState) => s.items[TICKET] ?? 0;

/** Đánh hết lượt, trả kết quả cuối và số trận. */
function playAll(s0: PlayerState, cx: (i: number) => Ctx = i => at(i * 1000), spec: BattleSpec = SPEC) {
  let r = open(s0, cx(0), spec);
  for (let i = 1; ; i++) {
    const done = mustOk(r.state, submitOf(r.state), cx(i));
    if (done.result.meta!['decided']) return { r: done, rounds: i };
    r = next(done.state, cx(i), spec);
  }
}

describe('xếp ba đội', () => {
  it('đội 1 trống thì lấy đội chiến dịch; đội 2, 3 tự điền, không trùng, tất định', () => {
    const t = multiTeams(strong, 'attack', c)!;
    expect(t.teams[0]).toEqual(strong.lineups.campaign);
    const ids = t.teams.flat().map(x => x.heroId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(t.teams.map(x => x.length)).toEqual([5, 5, 5]);
    expect(t.filled.map(x => x.length)).toEqual([0, 5, 5]);
    for (const team of t.teams) expect(new Set(team.map(x => x.cell)).size).toBe(team.length);
    expect(multiTeams(strong, 'attack', c)).toEqual(t);
  });

  it('thiếu tướng: 7 tướng thì mỗi đội vẫn có người, 6 tướng thì không đủ ba đội', () => {
    expect(multiTeams(player(10, 20, 7), 'defense', c)!.teams.map(x => x.length)).toEqual([5, 1, 1]);
    expect(multiTeams(player(10, 20, 6), 'defense', c)).toBeNull();
  });

  it('set_multi_teams: nhận ba đội, từ chối tướng trùng, thiếu đội, tướng không có, đội 1 trống mà mượn tướng chiến dịch', () => {
    const teams = [slots(IDS.slice(0, 5)), slots(IDS.slice(5, 10)), slots(IDS.slice(10, 15))];
    const r = mustOk(strong, { kind: 'set_multi_teams', side: 'attack', teams }, ctx);
    expect(lineupOf(r.state, 'attack3')).toEqual(teams[2]);
    expect(r.state.lineups.campaign).toEqual(strong.lineups.campaign);
    expect(mustFail(strong, { kind: 'set_multi_teams', side: 'attack', teams: [teams[0]!, teams[0]!, []] }, ctx)).toMatch(/hai đội/);
    expect(mustFail(strong, { kind: 'set_multi_teams', side: 'attack', teams: teams.slice(0, 2) }, ctx)).toBe('Cần đủ ba đội');
    expect(mustFail(strong, { kind: 'set_multi_teams', side: 'defense', teams: [[], teams[0]!, []] }, ctx)).toMatch(/đang ở Đội 1/);
    expect(mustFail(strong, { kind: 'set_multi_teams', side: 'x' as 'attack', teams }, ctx)).toMatch(/không có/);
    expect(mustFail(strong, { kind: 'set_multi_teams', side: 'attack', teams: [[], [], slots(['khong_co'])] }, ctx)).toBeTruthy();
    // Đổi tướng giữa hai đội trong một lệnh.
    const swapped = [[teams[1]![0]!, ...teams[0]!.slice(1)], [teams[0]![0]!, ...teams[1]!.slice(1)], teams[2]!];
    expect(lineupOf(mustOk(r.state, { kind: 'set_multi_teams', side: 'attack', teams: swapped }, ctx).state, 'attack')).toEqual(swapped[0]);
  });

  it('place và set_lineup chặn tướng đang ở đội khác; khóa defense, campaign giữ như cũ', () => {
    expect(mustFail(strong, { kind: 'place', lineup: 'attack2', heroId: IDS[0]!, cell: 0 }, ctx)).toMatch(/đang ở Đội 1/);
    const s = mustOk(strong, { kind: 'place', lineup: 'defense2', heroId: IDS[7]!, cell: 0 }, ctx).state;
    expect(mustFail(s, { kind: 'set_lineup', lineup: 'defense3', slots: slots([IDS[7]!]) }, ctx)).toMatch(/đang ở Đội 2/);
    const old = mustOk(s, { kind: 'set_lineup', lineup: 'defense', slots: slots([IDS[7]!]) }, ctx).state;
    const t = multiTeams(old, 'defense', c)!.teams;
    expect(t[0]!.map(x => x.heroId)).toEqual([IDS[7]]);
    expect(t.flat().filter(x => x.heroId === IDS[7])).toHaveLength(1);
  });

  it('migrate lọc đội hỏng, save cũ không sinh thêm nhánh', () => {
    expect(Object.keys(migrate(JSON.parse(JSON.stringify(strong)), NOW).lineups)).not.toContain('attack');
    const bad = JSON.parse(JSON.stringify(strong));
    bad.lineups.attack2 = [{ heroId: 'khong_co', cell: 1 }, { heroId: IDS[9], cell: 3 }];
    bad.lineups.defense3 = 'x';
    const m = migrate(bad, NOW);
    expect(m.lineups.attack2).toEqual([{ heroId: IDS[9], cell: 3 }]);
    expect(m.lineups.defense3).toBeUndefined();
  });
});

describe('mở lượt ở Đấu trường', () => {
  it('hạng 50 trở lên đánh ba đội, hạng 51 giữ một đội dù client có gửi multi', () => {
    expect(seatMulti(S.multi.maxRank, c.arena)).toBe(true);
    expect(seatMulti(S.multi.maxRank + 1, c.arena)).toBe(false);
    expect(seatMulti(0, c.arena)).toBe(false);
    const low = open(player(240, S.multi.maxRank + 1));
    expect(low.state.battle.multi).toBeUndefined();
    expect(low.state.battle.session!.spec).toEqual({ mode: 'arena', slot: 0 });
    expect(low.state.arena.run!.target!.extra).toBeUndefined();
    const hi = open(player(240, S.multi.maxRank));
    expect(hi.state.battle.session!.spec).toEqual({ mode: 'arena', slot: 0, multi: true, round: 0 });
    expect(hi.state.arena.run!.target!.extra).toHaveLength(2);
    expect(tickets(hi.state)).toBe(tickets(strong) - 1);
    expect(hi.result.rounds).toEqual([]);
  });

  it('bot đối thủ có ba đội không trùng tướng', () => {
    for (const f of arenaView(strong, { now: NOW, content: c }).foes) {
      const ids = [f.team, ...f.extra!].flat().map(u => u.heroId);
      expect(new Set(ids).size).toBe(ids.length);
      expect(f.extra!.every(t => t.length > 0)).toBe(true);
    }
  });

  it('client cũ: server nghiêm thì bảo cập nhật và không trừ vé, không nghiêm thì đánh một đội', () => {
    const old = { kind: 'start_battle', spec: { mode: 'arena', slot: 0 } } as const;
    expect(mustFail(strong, old, at(0, { strictBattle: true }))).toBe(SIM_OUTDATED_TEXT);
    const r = mustOk(strong, old, at(0));
    expect(r.state.battle.multi).toBeUndefined();
    expect(mustOk(r.state, submitOf(r.state), at(10)).result.meta!['multi']).toBeUndefined();
  });

  it('không đủ ba đội thì đánh một đội', () => {
    expect(open(player(240, 20, 6)).state.battle.multi).toBeUndefined();
  });
});

describe('đánh hết lượt', () => {
  it('thắng 2-0: nghỉ sau trận đầu chưa thưởng, thưởng một lần, đổi hạng, một dòng lịch sử, một vé', () => {
    const s1 = open(strong).state;
    const mid = mustOk(s1, submitOf(s1), at(1000));
    expect(mid.result).toMatchObject({ reward: [], cost: [], rounds: [true], meta: { multi: true, decided: false, roundWin: true, round: 0 } });
    expect(mid.result.meta!['win']).toBeUndefined();
    expect(mid.state.battle.session).toBeNull();
    expect(mid.state.arena.run).not.toBeNull();
    expect(mid.state.quests).toEqual(s1.quests);
    expect(multiPending(mid.state, NOW + 1000)).toMatchObject({ mode: 'arena', slot: 0, results: [true], resume: true });
    const s2 = next(mid.state, at(2000)).state;
    expect(s2.battle.session!.seed).toBeTypeOf('number');
    expect(tickets(s2)).toBe(tickets(s1));
    const end = mustOk(s2, submitOf(s2), at(3000));
    expect(end.result).toMatchObject({ rounds: [true, true], meta: { decided: true, win: true, multi: true } });
    expect(end.result.reward.length).toBeGreaterThan(0);
    expect(end.state.battle.multi).toBeUndefined();
    expect(end.state.arena.run).toBeNull();
    expect(end.state.arena.wins).toBe(strong.arena.wins + 1);
    expect(end.state.arena.rank).toBeLessThan(strong.arena.rank!);
    expect(end.state.arena.history).toHaveLength(strong.arena.history.length + 1);
    expect(end.state.arena.history.at(-1)).toMatchObject({ win: true, rounds: [true, true] });
    expect((end.result.events ?? []).filter(e => e.type === 'arena_fought')).toHaveLength(1);
  });

  it('thua 0-2: thua cả lượt, giữ hạng, thưởng như một trận thua', () => {
    const { r, rounds } = playAll(weak);
    expect(rounds).toBe(2);
    expect(r.result).toMatchObject({ rounds: [false, false], meta: { decided: true, win: false } });
    expect(r.state.arena.rank).toBe(weak.arena.rank);
    expect(r.state.arena.losses).toBe(weak.arena.losses + 1);
  });

  it('trận dùng đúng đội thứ i của hai bên, đổi đội giữa lượt không ăn thua', () => {
    const s1 = open(strong).state;
    const teams = multiTeamInputs(strong, 'attack', c)!;
    const foe = s1.arena.run!.target!;
    expect(battleInputFor(s1, s1.battle.session!, c)).toMatchObject({ left: { units: teams[0] }, right: { units: foe.team } });
    let mid = mustOk(s1, submitOf(s1), at(1000)).state;
    mid = mustOk(mid, { kind: 'set_lineup', lineup: 'attack2', slots: slots([IDS[15]!]) }, at(1500)).state;
    const s2 = next(mid, at(2000)).state;
    expect(battleInputFor(s2, s2.battle.session!, c)).toMatchObject({ left: { units: teams[1] }, right: { units: foe.extra![0] } });
  });

  it('multiWinner: 2-1 và hòa giữa chừng', () => {
    expect(multiWinner([true, false])).toBeNull();
    expect(multiWinner([true, false, true])).toBe(true);
    expect(multiWinner([false, true, false])).toBe(false);
  });

  it('đánh nhanh cũng ba trận, tất định', () => {
    const vip = withItems({ ...strong, arena: { ...strong.arena, wins: 1 } }, { [TICKET]: 10, vip_exp: 1e7 });
    const a = mustOk(vip, { kind: 'arena_quick', slot: 0 }, at(0));
    expect(a.result.rounds!.length).toBeGreaterThanOrEqual(2);
    expect(a.result.meta).toMatchObject({ quick: true, multi: true, win: multiWinner(a.result.rounds!) });
    expect(mustOk(vip, { kind: 'arena_quick', slot: 0 }, at(0)).result.rounds).toEqual(a.result.rounds);
  });
});

describe('bỏ dở, mất mạng, hết hạn, nộp lại', () => {
  const started = open(strong).state;
  const rest = mustOk(started, submitOf(started), at(1000)).state;
  const lost = (s: PlayerState, base = strong) => {
    expect(s.battle.multi).toBeUndefined();
    expect(s.arena.losses).toBe(base.arena.losses + 1);
    expect(s.arena.rank).toBe(base.arena.rank);
    expect(s.arena.history.at(-1)).toMatchObject({ win: false, left: true });
  };

  it('rời trận đang đánh rồi mở trận khác: thua lượt, không thưởng', () => {
    const r = open(started, at(5000), { mode: 'campaign', stage: 1 });
    lost(r.state);
    expect(r.state.arena.run).toBeNull();
    expect(r.result.forfeit).toMatchObject({ mode: 'arena', rounds: [] });
    const again = open(started, at(5000));
    expect(again.state.arena.losses).toBe(strong.arena.losses + 1);
    expect(again.state.battle.multi!.id).not.toBe(started.battle.multi!.id);
  });

  it('không mở lại được trận đang đánh dở', () => {
    const s2 = next(rest, at(2000)).state;
    expect(mustFail(s2, { kind: 'start_battle', spec: { ...SPEC, round: 1 } }, at(3000))).toMatch(/đã mở rồi/);
  });

  it('nghỉ giữa hai trận: đi đánh ải vẫn giữ lượt, về đánh tiếp được', () => {
    const pve = open(rest, at(2000), { mode: 'campaign', stage: 1 });
    expect(pve.result.forfeit).toBeUndefined();
    expect(pve.state.battle.multi!.results).toEqual([true]);
    expect(next(pve.state, at(3000)).state.battle.session!.spec).toMatchObject({ round: 1 });
  });

  it('nghỉ quá hạn: mở trận kế hay làm mới bộ đối thủ đều tính thua', () => {
    const late = at(1000 + S.multi.waitMs + 1);
    const r = open(rest, late, { ...SPEC, round: 1 });
    expect(r.result).toMatchObject({ meta: { rejected: true }, forfeit: { rounds: [true] } });
    lost(r.state);
    const v = mustOk(rest, { kind: 'arena_refresh' }, late);
    expect(v.result.forfeit).toBeTruthy();
    lost(v.state);
    expect(mustOk(rest, { kind: 'arena_refresh' }, at(2000)).state.battle.multi).toBeDefined();
  });

  it('nộp trận quá hạn phiên: thua lượt, nộp lại lần nữa bị từ chối', () => {
    const sub = submitOf(started);
    const r = mustOk(started, sub, at(started.battle.session!.expiresAt - NOW + 1));
    expect(r.result).toMatchObject({ reward: [], meta: { rejected: true } });
    lost(r.state);
    mustFail(r.state, sub, at(2e6));
  });

  it('nộp kết quả lệch: thua lượt và đếm một lần lệch', () => {
    const sub = submitOf(started);
    const r = mustOk(started, { ...sub, summary: { ...sub.summary, winner: 1 } }, at(1000));
    expect(r.result.meta).toMatchObject({ rejected: true });
    expect(r.state.battle.rejects).toBe(strong.battle.rejects + 1);
    lost(r.state);
  });

  it('nộp lại hai lần cùng một trận: lần hai bị từ chối, tỉ số không đổi', () => {
    mustFail(rest, submitOf(started), at(1500));
    const s2 = next(rest, at(2000)).state;
    mustFail(s2, submitOf(started), at(2500));
    expect(s2.battle.multi!.results).toEqual([true]);
  });

  it('gửi sai số trận, sai ô, hay arena_submit thẳng đều bị từ chối', () => {
    mustFail(rest, { kind: 'start_battle', spec: { ...SPEC, round: 2 } }, at(2000));
    mustFail(rest, { kind: 'start_battle', spec: { ...SPEC, slot: 1, round: 1 } }, at(2000));
    expect(mustFail(rest, { kind: 'arena_submit', win: true }, at(2000))).toMatch(/chưa đánh xong/);
  });

  it('mất mạng rồi mở lại từ save: lượt đang nghỉ còn nguyên; save hỏng thì bỏ cả phiên', () => {
    const back = migrate(JSON.parse(JSON.stringify(rest)), NOW);
    expect(back.battle.multi).toEqual(rest.battle.multi);
    expect(playAllFrom(back).result.meta).toMatchObject({ decided: true, win: true });
    const bad = JSON.parse(JSON.stringify(started));
    bad.battle.multi.teams = [];
    const m = migrate(bad, NOW);
    expect(m.battle.multi).toBeUndefined();
    expect(m.battle.session).toBeNull();
  });

  function playAllFrom(s: PlayerState) {
    let r = next(s, at(2000));
    for (;;) {
      const done = mustOk(r.state, submitOf(r.state), at(3000));
      if (done.result.meta!['decided']) return done;
      r = next(done.state, at(3000));
    }
  }
});

describe('Bang chiến vòng cuối mùa', () => {
  const WAR = 'w_66';
  const spec = { mode: 'guild_war', war: WAR, cell: '1-1', multi: true } as const;
  const foe = multiTeamInputs(weak, 'defense', c)!;
  const gw = (extra = true): GuildWarExt => ({
    war: WAR, cell: '1-1', attacksLeft: 2, prevStars: 0,
    defender: { playerId: 'p_def', name: 'Thủ Ô', team: foe[0]!, ...(extra ? { extra: foe.slice(1) } : {}) }
  });
  const cx = (extra = true) => (i: number) => at(i * 1000, { ext: { guildWar: gw(extra) } });

  it('thắng 2-0 được 3 sao, thưởng phần sao một lần, thời gian cộng dồn', () => {
    const { r } = playAll(strong, cx(), spec);
    expect(r.result.meta).toMatchObject({ win: true, decided: true, stars: guildWarData.multi.sweep, gained: guildWarData.multi.sweep });
    expect(r.result.reward).toEqual(guildWarAttackReward(guildWarData.multi.sweep, 0).reward);
    expect(Number(r.result.meta!['alive'])).toBeGreaterThan(5);
  });

  it('cặp thường (không có extra) giữ một đội', () => {
    const r = open(strong, cx(false)(0), spec);
    expect(r.state.battle.multi).toBeUndefined();
  });

  it('extra hỏng (trùng tướng) thì đánh một đội', () => {
    const bad = gw();
    bad.defender.extra = [foe[0]!, foe[1]!];
    expect(open(strong, at(0, { ext: { guildWar: bad } }), spec).state.battle.multi).toBeUndefined();
  });

  it('bỏ dở: forfeit mang id lượt và cặp để máy chủ ghi 0 sao', () => {
    const s = open(strong, cx()(0), spec).state;
    const r = open(s, at(2000), { mode: 'campaign', stage: 1 });
    expect(r.result.forfeit).toMatchObject({ mode: 'guild_war', war: WAR, id: s.battle.multi!.id, opponentId: 'p_def' });
    expect(r.state.battle.multi).toBeUndefined();
  });
});

it('đội UnitInput của đội 1 đúng bằng đội một trận', () => {
  expect(multiTeamInputs(strong, 'attack', c)![0]).toEqual(teamInputOf(strong, strong.lineups.campaign, c));
});
