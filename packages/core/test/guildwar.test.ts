// Bang chiến phía người chơi: start_battle chế độ guild_war cần tính năng, ext.guildWar khớp ô và còn
// lượt; phiên chụp đội phòng thủ nên dựng lại trận không cần ext; submit_battle sao theo số tướng còn sống, thưởng chỉ phần sao
// tăng thêm của ô, meta stars, gained, time, alive. State không đếm lượt.
import { describe, expect, it } from 'vitest';
import { arenaData, guildWarAttackReward, guildWarData, guildWarStars } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import type { BattleLog, UnitInput } from '@nxt/sim';
import {
  battleInputFor, battleStats, dayKey, guildWarAlive, guildWarLock, guildWarRunOf, makeCtx, migrate, teamInputOf
} from '../src';
import { freshHero } from '../src/migrate';
import type { BattleSummary, Command, Ctx, GuildWarExt, PlayerState, Slot } from '../src';
import { mustFail, mustOk, NOW, setup } from './helpers';

const { state: fresh, ctx } = setup();
const c = ctx.content;
const d = guildWarData;
const CUR = d.currency;
const DAY = dayKey(NOW, c.economy.daily);
const WAR = 'w_2026-11-02_a';
const CELL = '1-3';
const spec = { mode: 'guild_war' as const, war: WAR, cell: CELL };

const TEAM: Slot[] = [
  { heroId: 'tru_bat_gioi', cell: 0 }, { heroId: 'lu_bo', cell: 1 }, { heroId: 'gia_cat_luong', cell: 4 },
  { heroId: 'chu_du', cell: 6 }, { heroId: 'luu_bi', cell: 8 }
];

/** State qua ải 150, đội TEAM ở chiến dịch với cấp level. */
function player(level: number, cleared = 150): PlayerState {
  const heroes = { ...fresh.heroes };
  for (const s of TEAM) heroes[s.heroId] = { ...(heroes[s.heroId] ?? freshHero(s.heroId)), level };
  return { ...fresh, heroes, campaign: { ...fresh.campaign, cleared }, lineups: { ...fresh.lineups, campaign: TEAM } };
}

/** Đội phòng thủ đã chụp (UnitInput) của một người chơi cấp level. */
const defenseOf = (level: number): UnitInput[] => teamInputOf(player(level), TEAM, c);

const cellExt = (o: Partial<GuildWarExt> = {}): GuildWarExt => ({
  war: WAR, cell: CELL, defender: { playerId: 'p_def', name: 'Thủ Ô', team: defenseOf(1) }, attacksLeft: 2, prevStars: 0, ...o
});
const withExt = (gw: GuildWarExt | null | undefined, now = NOW, seed = 42): Ctx =>
  ({ ...makeCtx(now, seed), ...(gw === undefined ? {} : { ext: { guildWar: gw } }) });

const summaryOf = (log: BattleLog): BattleSummary => ({
  winner: log.winner, duration: log.duration, ...(log.score ? { score: log.score } : {}), ...battleStats(log)
});

function play(state: PlayerState, cx: Ctx) {
  const started = mustOk(state, { kind: 'start_battle', spec }, cx);
  const session = started.state.battle.session!;
  const log = simulateBattle(battleInputFor(started.state, session, c), c.sim);
  const submit: Extract<Command, { kind: 'submit_battle' }> = { kind: 'submit_battle', battleId: session.id, inputs: log.inputs, summary: summaryOf(log) };
  return { started, session, log, submit };
}

describe('start_battle guild_war', () => {
  it('chưa mở tính năng, thiếu ext, ext null, sai ô, sai cặp, hết lượt, đội phòng thủ hỏng, đội trống thì từ chối', () => {
    const s0 = player(100);
    expect(mustFail(player(100, 10), { kind: 'start_battle', spec }, withExt(cellExt()))).toMatch(/Bang chiến mở ở ải/);
    expect(mustFail(s0, { kind: 'start_battle', spec }, withExt(undefined))).toBe('Bang chiến cần mạng');
    expect(mustFail(s0, { kind: 'start_battle', spec }, withExt(null))).toBe('Không đánh được ô này');
    expect(mustFail(s0, { kind: 'start_battle', spec }, withExt(cellExt({ cell: '2-1' })))).toMatch(/không khớp/);
    expect(mustFail(s0, { kind: 'start_battle', spec }, withExt(cellExt({ war: 'w_khac' })))).toMatch(/không khớp/);
    expect(mustFail(s0, { kind: 'start_battle', spec }, withExt(cellExt({ attacksLeft: 0 })))).toMatch(/Hết lượt/);
    expect(mustFail(s0, { kind: 'start_battle', spec }, withExt(cellExt({ prevStars: 4 })))).toMatch(/Sao/);
    expect(mustFail(s0, { kind: 'start_battle', spec }, withExt(cellExt({ defender: { playerId: 'p', name: 'x', team: [] } })))).toMatch(/phòng thủ/);
    const empty = { ...s0, lineups: { ...s0.lineups, campaign: [] } };
    expect(mustFail(empty, { kind: 'start_battle', spec }, withExt(cellExt()))).toMatch(/Đội chiến dịch trống/);
    const noCell = { mode: 'guild_war', war: WAR } as unknown as typeof spec;
    expect(mustFail(s0, { kind: 'start_battle', spec: noCell }, withExt(cellExt()))).toMatch(/không hợp lệ/);
  });

  it('guildWarLock cho màn: tính năng và đội chiến dịch', () => {
    expect(guildWarLock(player(100), c)).toBe('');
    expect(guildWarLock(player(100, 10), c)).toMatch(/mở ở ải/);
  });

  it('mở trận: phiên chụp đội phòng thủ, sao cũ, ngày; state không đếm lượt; meta cho server', () => {
    const s0 = player(100);
    const gw = cellExt({ prevStars: 1, attacksLeft: 2 });
    const r = mustOk(s0, { kind: 'start_battle', spec }, withExt(gw));
    const run = guildWarRunOf(r.state.battle.session!.spec)!;
    expect(run).toEqual({ mode: 'guild_war', war: WAR, cell: CELL, day: DAY, defender: gw.defender, prevStars: 1 });
    expect(r.result.meta).toMatchObject({
      war: WAR, cell: CELL, defenderId: 'p_def', defender: 'Thủ Ô', prevStars: 1, attacksLeft: 1, day: DAY, battleId: r.state.battle.session!.id
    });
    expect(r.result.reward).toEqual([]);
    // Không trừ gì, state không có nhánh đếm lượt Bang chiến (server giữ).
    expect(r.result.cost).toEqual([]);
    expect(r.state.items[CUR] ?? 0).toBe(s0.items[CUR] ?? 0);
    expect(Object.keys(r.state).filter(k => /war/i.test(k))).toEqual([]);
    // Phiên qua migrate (save client) vẫn đủ số để dựng lại trận.
    expect(guildWarRunOf(migrate(JSON.parse(JSON.stringify(r.state)), NOW).battle.session!.spec)).toEqual(run);
  });
});

describe('trận guild_war', () => {
  it('luật trận như Đấu trường: đội chiến dịch đánh đội phòng thủ đã chụp, hai phe Hợp Kích', () => {
    const p = play(player(100), withExt(cellExt()));
    const input = battleInputFor(p.started.state, p.session, c);
    expect(input.mode).toBe('arena');
    expect(input.maxTime).toBe(arenaData.maxTime);
    expect(input.modifiers).toEqual(arenaData.modifiers);
    expect(input.right).toEqual({ units: cellExt().defender.team, combo: true, synergy: true });
    expect(input.left.combo).toBe(true);
    expect(input.left.units).toEqual(teamInputOf(p.started.state, TEAM, c));
    expect(input.seed).toBe(p.session.seed);
  });

  it('dựng lại trận từ phiên ra cùng kết quả, không cần ext', () => {
    const p = play(player(100), withExt(cellExt(), NOW, 9));
    const again = simulateBattle({ ...battleInputFor(p.started.state, p.session, c), inputs: p.log.inputs }, c.sim);
    expect(again.winner).toBe(p.log.winner);
    expect(again.duration).toBe(p.log.duration);
    expect(again.finalHp).toEqual(p.log.finalHp);
    // Nộp không có ext: phiên đủ số; hai lần nộp cùng trận ra cùng state.
    const r1 = mustOk(p.started.state, p.submit, makeCtx(NOW + 60_000, 3));
    const r2 = mustOk(p.started.state, p.submit, makeCtx(NOW + 60_000, 77));
    expect(r2.state).toEqual(r1.state);
    expect(r1.state.battle.session).toBeNull();
  });

  it('phiên hỏng (mất đội phòng thủ) thì nộp bị từ chối như trận lệch', () => {
    const p = play(player(100), withExt(cellExt()));
    const broken = { ...p.started.state, battle: { ...p.started.state.battle, session: { ...p.session, spec } } };
    const r = mustOk(broken, p.submit, ctx);
    expect(r.result.meta).toMatchObject({ rejected: true });
    expect(r.state.battle.rejects).toBe(broken.battle.rejects + 1);
  });
});

describe('submit_battle guild_war: sao và thưởng lượt', () => {
  it('thắng áp đảo: 3 sao, thưởng đủ sao, meta stars, gained, time, alive', () => {
    const p = play(player(150), withExt(cellExt()));
    expect(p.log.winner).toBe(0);
    const alive = guildWarAlive(p.log);
    expect(alive).toBe(TEAM.length - battleStats(p.log).lost);
    const stars = guildWarStars(true, alive);
    expect(stars).toBe(3);
    const r = mustOk(p.started.state, p.submit, ctx);
    const { reward } = guildWarAttackReward(3, 0);
    expect(r.result.reward).toEqual(reward);
    expect(r.state.items[CUR] ?? 0).toBe((p.started.state.items[CUR] ?? 0) + reward[0]!.qty);
    expect(r.result.meta).toMatchObject({ war: WAR, cell: CELL, defenderId: 'p_def', day: DAY, stars: 3, gained: 3, prevStars: 0, alive, win: true });
    const time = r.result.meta!['time'] as number;
    expect(time).toBeGreaterThan(0);
    expect(time).toBeLessThanOrEqual(arenaData.maxTime);
  });

  it('chỉ thưởng phần sao tăng thêm so với sao cũ của ô', () => {
    const perStar = d.attackReward.perStar[0]!.qty;
    const lose = d.attackReward.lose[0]!.qty;
    const p1 = play(player(150), withExt(cellExt({ prevStars: 1 })));
    const r1 = mustOk(p1.started.state, p1.submit, ctx);
    expect(r1.result.meta).toMatchObject({ stars: 3, gained: 2, prevStars: 1 });
    expect(r1.result.reward).toEqual([{ item: CUR, qty: 2 * perStar }]);
    const p3 = play(player(150), withExt(cellExt({ prevStars: 3 })));
    const r3 = mustOk(p3.started.state, p3.submit, ctx);
    expect(r3.result.meta).toMatchObject({ stars: 3, gained: 0, prevStars: 3 });
    expect(r3.result.reward).toEqual([{ item: CUR, qty: lose }]);
  });

  it('lúc nộp server cấp lại sao mới hơn của ô thì lấy số lớn hơn (hai người cùng đánh một ô không cùng ăn sao)', () => {
    const p = play(player(150), withExt(cellExt({ prevStars: 0 })));
    const r = mustOk(p.started.state, p.submit, withExt(cellExt({ prevStars: 2 })));
    expect(r.result.meta).toMatchObject({ stars: 3, gained: 1, prevStars: 2 });
    // ext của ô khác lúc nộp không ảnh hưởng.
    const r2 = mustOk(p.started.state, p.submit, withExt(cellExt({ cell: '2-1', prevStars: 3 })));
    expect(r2.result.meta).toMatchObject({ gained: 3, prevStars: 0 });
  });

  it('thua: 0 sao, nhận thưởng lượt thua', () => {
    const strong: GuildWarExt = cellExt({ defender: { playerId: 'p_boss', name: 'Đại Ca', team: defenseOf(200) } });
    const p = play(player(1), withExt(strong));
    expect(p.log.winner).toBe(1);
    const r = mustOk(p.started.state, p.submit, ctx);
    expect(r.result.meta).toMatchObject({ stars: 0, gained: 0, win: false });
    expect(r.result.reward).toEqual(d.attackReward.lose);
  });
});
