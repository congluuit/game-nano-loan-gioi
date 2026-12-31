// Trận do server xác thực: battleInputFor dựng đúng trận của từng chế độ, verifyBattle, start_battle,
// submit_battle (nộp đúng trao thưởng như đường lệnh cũ, lệch thì hủy phiên không thưởng), battleGuard với ctx.strictBattle.
// "Client" trong test chạy simulateBattle(battleInputFor(...)) như màn trận sẽ chạy, rồi nộp log.inputs và tóm tắt của log.
import { describe, expect, it } from 'vitest';
import { applyDayRule, bossBattle, dayRuleAt, dayRuleOf, dungeonTeam, eliteStage, factionTowerFloor, gateBattle, MAIN_TOWER, onlineBattle, stageDef, towerFloor } from '@nxt/data';
import { SIM_VERSION, simulateBattle } from '@nxt/sim';
import type { BattleLog, TickCommand } from '@nxt/sim';
import {
  apply, arenaRunOpponent, battleInputFor, battleStats, bossToday, dayKey, DIRECT_BATTLE_COMMANDS, makeCtx, SIM_OUTDATED_TEXT, simOutdated,
  teamInputOf, verifyBattle, withSimVersion
} from '../src';
import { freshHero } from '../src/migrate';
import type { BattleSpec, BattleSummary, Command, Ctx, PlayerState, Slot } from '../src';
import { mustFail, mustOk, NOW, setup } from './helpers';

// tsconfig của core không có lib dom hay node; ca đo thời gian chỉ cần in một dòng.
declare const console: { log(...args: unknown[]): void };

const { state: fresh, ctx } = setup();
const c = ctx.content;

const TEAM: Slot[] = [
  { heroId: 'tru_bat_gioi', cell: 0 }, { heroId: 'lu_bo', cell: 1 }, { heroId: 'gia_cat_luong', cell: 4 },
  { heroId: 'chu_du', cell: 6 }, { heroId: 'luu_bi', cell: 8 }
];
const TAMQUOC: Slot[] = [
  { heroId: 'lu_bo', cell: 1 }, { heroId: 'tao_thao', cell: 0 }, { heroId: 'gia_cat_luong', cell: 4 },
  { heroId: 'chu_du', cell: 6 }, { heroId: 'luu_bi', cell: 8 }
];
const DUNGEON = c.dungeons.dungeons[0]!;
const ELITE = c.elite.chapters[0]!.stages[0]!;
const ELITE_ID = `${c.elite.chapters[0]!.chapter}-${ELITE.at}`;
const GATE = c.gate.difficulties[0]!;
const TICKETS = [c.elite.ticket, DUNGEON.ticket, c.gate.ticket, c.boss.ticket, c.arena.ticket];

/** State đã qua ải cleared, đội TEAM ở chiến dịch và tháp chính (tướng cấp level), đủ vé mọi chế độ. */
function ready(opts: { cleared?: number; level?: number; base?: PlayerState } = {}): PlayerState {
  const s = opts.base ?? fresh;
  const heroes = { ...s.heroes };
  for (const slot of [...TEAM, ...TAMQUOC]) heroes[slot.heroId] = { ...(heroes[slot.heroId] ?? freshHero(slot.heroId)), level: opts.level ?? 120 };
  const items = { ...s.items };
  for (const t of TICKETS) items[t] = 5;
  return {
    ...s, heroes, items,
    campaign: { ...s.campaign, cleared: opts.cleared ?? 300 },
    lineups: { ...s.lineups, campaign: TEAM, tower: TEAM },
    tower: { ...s.tower, factionLineups: { tamquoc: TAMQUOC } }
  };
}

const ctxSeed = (seed: number, now = NOW): Ctx => makeCtx(now, seed);

const summaryOf = (log: BattleLog): BattleSummary => ({
  winner: log.winner, duration: log.duration, ...(log.score ? { score: log.score } : {}), ...battleStats(log)
});

/** Mở trận spec rồi đánh như client (sim tự động), trả state đã mở phiên, log và lệnh nộp đúng. */
function play(state: PlayerState, spec: BattleSpec, cx: Ctx = ctx) {
  const started = mustOk(state, { kind: 'start_battle', spec }, cx);
  const session = started.state.battle.session!;
  const log = simulateBattle(battleInputFor(started.state, session, c), c.sim);
  const submit: Extract<Command, { kind: 'submit_battle' }> = { kind: 'submit_battle', battleId: session.id, inputs: log.inputs, summary: summaryOf(log) };
  return { started, state: started.state, session, log, submit };
}

/** Lệnh nộp trực tiếp của chế độ như BattleScreen trước đây gửi; null là thua ở chế độ thua không gửi gì. */
function directCommand(state: PlayerState, spec: BattleSpec, log: BattleLog): Command | null {
  const win = log.winner === 0;
  const sc = log.score ?? {};
  switch (spec.mode) {
    case 'campaign': return win ? { kind: 'win_stage', stage: spec.stage } : null;
    case 'elite': return win ? { kind: 'elite_win', elite: spec.elite, time: log.duration, fallen: battleStats(log).lost } : null;
    case 'maze': return null;
    case 'guild_war': case 'duel': case 'ugc': case 'market': return null;
    case 'endless': return win ? { kind: 'endless_win', season: spec.season, floor: spec.floor } : null;
    case 'dungeon': return win ? { kind: 'dungeon_win', dungeon: spec.dungeon, tier: spec.tier } : null;
    case 'guild_boss': return null;
    case 'tower': return win ? { kind: 'tower_win', tower: spec.tower, floor: spec.floor } : null;
    case 'gate': return { kind: 'gate_submit', difficulty: spec.difficulty, waves: sc.wavesCleared ?? 0, gateHp: Math.round(sc.gateHp ?? 0), time: log.duration, win };
    case 'boss': {
      const run = state.boss.run!;
      const damage = Math.round(sc.bossDamage ?? 0);
      return { kind: 'boss_submit', boss: run.boss, damage, time: log.duration, killed: damage >= run.hp };
    }
    case 'arena': return { kind: 'arena_submit', win };
  }
}

const withoutSession = (s: PlayerState): PlayerState => ({ ...s, battle: { ...s.battle, session: null } });
const bossId = (s: PlayerState) => bossToday(s, NOW, c).boss;

const SPECS: Array<[string, (s: PlayerState) => BattleSpec]> = [
  ['campaign', () => ({ mode: 'campaign', stage: 1 })],
  ['elite', () => ({ mode: 'elite', elite: ELITE_ID })],
  ['dungeon', () => ({ mode: 'dungeon', dungeon: DUNGEON.id, tier: 1 })],
  ['tower', () => ({ mode: 'tower', tower: MAIN_TOWER, floor: 1 })],
  ['gate', () => ({ mode: 'gate', difficulty: GATE.id })],
  ['boss', s => ({ mode: 'boss', boss: bossId(s) })],
  ['arena', () => ({ mode: 'arena', slot: 0 })]
];

describe('battleInputFor', () => {
  const s = ready();
  const session = (spec: BattleSpec, seed = 77) => ({ id: 'b1', spec, seed, at: NOW, expiresAt: NOW + 1 });
  const team = (slots: readonly Slot[]) => teamInputOf(s, slots, c);

  it('chiến dịch, Tinh Anh, phó bản: đội chiến dịch, địch và luật theo dữ liệu, seed của phiên', () => {
    expect(battleInputFor(s, session({ mode: 'campaign', stage: 12 }), c)).toEqual({ seed: 77, left: { units: team(TEAM), combo: true, synergy: true }, right: { ...stageDef(12).team, synergy: true } });
    const el = eliteStage(ELITE_ID, c.elite)!;
    // Phó bản có luật ngày theo ngày game lúc mở phiên.
    const dgRule = dayRuleAt('dungeon', NOW, c.economy.daily);
    expect(battleInputFor(s, session({ mode: 'elite', elite: ELITE_ID }), c)).toEqual({
      seed: 77, left: { units: team(TEAM), combo: true, synergy: true }, right: el.team, maxTime: el.maxTime, modifiers: el.modifiers
    });
    expect(battleInputFor(s, session({ mode: 'dungeon', dungeon: DUNGEON.id, tier: 2 }), c)).toEqual({
      seed: 77, left: { units: applyDayRule(team(TEAM), dgRule, c.sim.heroes), combo: true, synergy: true }, right: dungeonTeam(DUNGEON.id, 2, c.dungeons), maxTime: c.dungeons.maxTime,
      ...(dgRule?.modifiers?.length ? { modifiers: dgRule.modifiers } : {})
    });
  });

  it('tháp chính dùng đội tháp, Tháp Phe dùng đội của phe', () => {
    const main = towerFloor(3, c.tower);
    expect(battleInputFor(s, session({ mode: 'tower', tower: MAIN_TOWER, floor: 3 }), c)).toEqual({
      seed: 77, left: { units: team(TEAM), combo: true, synergy: true }, right: main.team, maxTime: main.maxTime
    });
    const tq = factionTowerFloor('tamquoc', 1, c.factionTowers)!;
    expect(battleInputFor(s, session({ mode: 'tower', tower: 'tamquoc', floor: 1 }), c)).toEqual({
      seed: 77, left: { units: team(TAMQUOC), combo: true, synergy: true }, right: tq.team, maxTime: tq.maxTime
    });
  });

  it('Giữ Cổng, Săn Boss, Đấu trường dựng từ lượt đang mở, seed của lượt', () => {
    const g = play(s, { mode: 'gate', difficulty: GATE.id });
    const run = g.state.gate.run!;
    const gd = gateBattle(run.difficulty, run.stage, run.week, c.gate)!;
    expect(g.session.seed).toBe(run.seed);
    expect(battleInputFor(g.state, g.session, c)).toEqual({
      seed: run.seed, left: { units: team(TEAM), combo: true, synergy: true }, right: { units: [] }, mode: 'defense', waves: gd.waves, gate: gd.gate, maxTime: gd.maxTime
    });
    const b = play(s, { mode: 'boss', boss: bossId(s) });
    const br = b.state.boss.run!;
    const bd = bossBattle(br.boss, br.stage, br.maxHp, br.hp, c.boss)!;
    const bi = battleInputFor(b.state, b.session, c);
    expect(bi).toMatchObject({ seed: br.seed, mode: 'boss', maxTime: bd.maxTime, right: { units: [bd.unit] } });
    // Luật ngày của Săn Boss theo ngày của lượt (boost theo vai cộng vào đội).
    expect(bi.left.units).toEqual(applyDayRule(team(TEAM), dayRuleOf('boss', br.day), c.sim.heroes));
    const a = play(s, { mode: 'arena', slot: 1 });
    const ai = battleInputFor(a.state, a.session, c);
    expect(ai).toMatchObject({ seed: a.state.arena.run!.seed, mode: 'arena', maxTime: c.arena.maxTime });
    expect(ai.right.units).toEqual(arenaRunOpponent(a.state, c)!.team);
    expect(ai.left.units).toEqual(team(TEAM));
  });

  it('lượt của phiên không còn hay đã đổi thì ném lỗi', () => {
    const g = play(s, { mode: 'gate', difficulty: GATE.id });
    expect(() => battleInputFor({ ...g.state, gate: { ...g.state.gate, run: null } }, g.session, c)).toThrow(/Giữ Cổng/);
    expect(() => battleInputFor(g.state, { ...g.session, seed: g.session.seed + 1 }, c)).toThrow(/Giữ Cổng/);
    const a = play(s, { mode: 'arena', slot: 0 });
    expect(() => battleInputFor(a.state, { ...a.session, spec: { mode: 'arena', slot: 2 } }, c)).toThrow(/Đấu trường/);
  });

  it('client chạy input của phiên ra đúng trận server chạy lại', () => {
    for (const [, spec] of SPECS) {
      const p = play(ready(), spec(ready()));
      const again = simulateBattle({ ...battleInputFor(p.state, p.session, c), inputs: p.log.inputs }, c.sim);
      expect(again.winner).toBe(p.log.winner);
      expect(again.duration).toBe(p.log.duration);
      expect(again.score).toEqual(p.log.score);
    }
  });
});

describe('verifyBattle', () => {
  const p = play(ready(), { mode: 'campaign', stage: 5 });
  const input = battleInputFor(p.state, p.session, c);
  const ult = (tick: number, uid = 'L0'): TickCommand => ({ kind: 'ult', uid, tick });

  it('khớp thì trả log của sim', () => {
    const v = verifyBattle(input, p.log.inputs, p.submit.summary, c);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.log.winner).toBe(p.log.winner);
  });

  it('winner, duration lệch thì từ chối kèm lý do', () => {
    expect(verifyBattle(input, p.log.inputs, { ...p.submit.summary, winner: p.log.winner === 0 ? 1 : 0 }, c)).toMatchObject({ ok: false, reason: expect.stringMatching(/winner/) });
    expect(verifyBattle(input, p.log.inputs, { ...p.submit.summary, duration: p.log.duration + 1 }, c)).toMatchObject({ ok: false, reason: expect.stringMatching(/duration/) });
    expect(verifyBattle(input, p.log.inputs, { ...p.submit.summary, duration: p.log.duration + onlineBattle.durationEps / 2 }, c).ok).toBe(true);
  });

  it('inputs sai: quá nhiều, tick giảm, tick không nguyên, lệnh phe địch, kiểu lạ', () => {
    const sum = p.submit.summary;
    const many = Array.from({ length: onlineBattle.maxInputs + 1 }, (_, i) => ult(i + 1));
    expect(verifyBattle(input, many, sum, c)).toMatchObject({ ok: false, reason: expect.stringMatching(/Quá nhiều/) });
    expect(verifyBattle(input, [ult(5), ult(3)], sum, c)).toMatchObject({ ok: false, reason: expect.stringMatching(/tick/) });
    expect(verifyBattle(input, [ult(1.5)], sum, c)).toMatchObject({ ok: false, reason: expect.stringMatching(/tick/) });
    expect(verifyBattle(input, [ult(0)], sum, c)).toMatchObject({ ok: false, reason: expect.stringMatching(/tick/) });
    expect(verifyBattle(input, [ult(3, 'R0')], sum, c)).toMatchObject({ ok: false, reason: expect.stringMatching(/phe ta/) });
    expect(verifyBattle(input, [{ kind: 'win', tick: 1 } as unknown as TickCommand], sum, c)).toMatchObject({ ok: false, reason: expect.stringMatching(/kiểu/) });
    expect(verifyBattle(input, [{ kind: 'auto', tick: 1 } as unknown as TickCommand], sum, c)).toMatchObject({ ok: false, reason: expect.stringMatching(/on/) });
    expect(verifyBattle(input, 'x' as unknown as TickCommand[], sum, c)).toMatchObject({ ok: false, reason: expect.stringMatching(/mảng/) });
  });

  it('score của Giữ Cổng và Săn Boss phải khớp (sai số scoreEps), thiếu score là lệch', () => {
    const g = play(ready(), { mode: 'gate', difficulty: GATE.id });
    const gi = battleInputFor(g.state, g.session, c);
    const sc = g.log.score!;
    expect(verifyBattle(gi, g.log.inputs, g.submit.summary, c).ok).toBe(true);
    expect(verifyBattle(gi, g.log.inputs, { ...g.submit.summary, score: { ...sc, gateHp: (sc.gateHp ?? 0) + 5 } }, c)).toMatchObject({ ok: false, reason: expect.stringMatching(/gateHp/) });
    expect(verifyBattle(gi, g.log.inputs, { ...g.submit.summary, score: { ...sc, wavesCleared: (sc.wavesCleared ?? 0) + 1 } }, c).ok).toBe(false);
    expect(verifyBattle(gi, g.log.inputs, { winner: g.log.winner, duration: g.log.duration }, c)).toMatchObject({ ok: false, reason: 'Thiếu score' });
    const b = play(ready(), { mode: 'boss', boss: bossId(ready()) });
    const bi = battleInputFor(b.state, b.session, c);
    const bs = b.log.score!;
    expect(verifyBattle(bi, b.log.inputs, { ...b.submit.summary, score: { ...bs, bossDamage: Math.round(bs.bossDamage ?? 0) } }, c).ok).toBe(true);
    expect(verifyBattle(bi, b.log.inputs, { ...b.submit.summary, score: { ...bs, bossDamage: (bs.bossDamage ?? 0) * 2 + 100 } }, c)).toMatchObject({ ok: false, reason: expect.stringMatching(/bossDamage/) });
  });
});

describe('start_battle', () => {
  it('mở phiên b<seq>, hết hạn sau sessionMs, phiên mới thay phiên cũ', () => {
    const r1 = mustOk(ready(), { kind: 'start_battle', spec: { mode: 'campaign', stage: 3 } }, ctx);
    const s1 = r1.state.battle.session!;
    expect(s1).toMatchObject({ id: 'b1', spec: { mode: 'campaign', stage: 3 }, at: NOW, expiresAt: NOW + onlineBattle.sessionMs });
    expect(r1.result.meta).toMatchObject({ battleId: 'b1', seed: s1.seed });
    const r2 = mustOk(r1.state, { kind: 'start_battle', spec: { mode: 'dungeon', dungeon: DUNGEON.id, tier: 1 } }, ctx);
    expect(r2.state.battle).toMatchObject({ seq: 2, session: { id: 'b2', spec: { mode: 'dungeon', dungeon: DUNGEON.id, tier: 1 } } });
    // Chế độ chỉ kiểm không trừ gì (apply vẫn phát vé ngày như mọi lệnh).
    expect(r2.state.items).toEqual(mustOk(ready(), { kind: 'set_speed', speed: 1 }, ctx).state.items);
  });

  it('spec sai dạng chỉ giữ trường của chế độ, thiếu trường thì từ chối', () => {
    const r = mustOk(ready(), { kind: 'start_battle', spec: { mode: 'campaign', stage: 2, junk: 1 } as unknown as BattleSpec }, ctx);
    expect(r.state.battle.session!.spec).toEqual({ mode: 'campaign', stage: 2 });
    expect(mustFail(ready(), { kind: 'start_battle', spec: { mode: 'campaign' } as unknown as BattleSpec }, ctx)).toMatch(/không hợp lệ/);
    expect(mustFail(ready(), { kind: 'start_battle', spec: { mode: 'puzzle' } as unknown as BattleSpec }, ctx)).toMatch(/không hợp lệ/);
    expect(mustFail(ready(), { kind: 'start_battle', spec: null as unknown as BattleSpec }, ctx)).toMatch(/không hợp lệ/);
  });

  it('kiểm như lệnh thắng của chế độ: ải chưa mở, tầng không phải tầng kế, bậc khóa, hết vé, ải Tinh Anh khóa', () => {
    expect(mustFail(ready({ cleared: 4 }), { kind: 'start_battle', spec: { mode: 'campaign', stage: 6 } }, ctx)).toMatch(/Chưa mở ải 6/);
    expect(mustFail(ready(), { kind: 'start_battle', spec: { mode: 'campaign', stage: 0 } }, ctx)).toMatch(/không hợp lệ/);
    expect(mustFail(ready(), { kind: 'start_battle', spec: { mode: 'tower', tower: MAIN_TOWER, floor: 2 } }, ctx)).toMatch(/tầng 1/);
    expect(mustFail(ready(), { kind: 'start_battle', spec: { mode: 'tower', tower: 'khong_co', floor: 1 } }, ctx)).toMatch(/Không có tháp/);
    expect(mustFail(ready(), { kind: 'start_battle', spec: { mode: 'dungeon', dungeon: DUNGEON.id, tier: 3 } }, ctx)).toMatch(/chưa mở/);
    const second = c.elite.chapters[0]!.stages[1]!;
    expect(mustFail(ready(), { kind: 'start_battle', spec: { mode: 'elite', elite: `${c.elite.chapters[0]!.chapter}-${second.at}` } }, ctx)).toMatch(/chưa mở/);
    // Hết vé và đã phát vé hôm nay: lệnh không phát thêm.
    const broke = (s: PlayerState, t: string): PlayerState => ({ ...s, items: { ...s.items, [t]: 0 }, tickets: { ...s.tickets, [t]: dayKey(NOW, c.economy.daily) } });
    expect(mustFail(broke(ready(), c.elite.ticket), { kind: 'start_battle', spec: { mode: 'elite', elite: ELITE_ID } }, ctx)).toMatch(/vé/i);
    expect(mustFail(broke(ready(), DUNGEON.ticket), { kind: 'start_battle', spec: { mode: 'dungeon', dungeon: DUNGEON.id, tier: 1 } }, ctx)).toMatch(/vé/i);
    expect(mustFail(broke(ready(), c.gate.ticket), { kind: 'start_battle', spec: { mode: 'gate', difficulty: GATE.id } }, ctx)).toMatch(/vé/i);
  });

  it('Giữ Cổng, Săn Boss, Đấu trường: trừ vé, mở lượt, meta của lệnh mở lượt giữ nguyên cộng battleId, seed', () => {
    const s = ready();
    const g = mustOk(s, { kind: 'start_battle', spec: { mode: 'gate', difficulty: GATE.id } }, ctxSeed(5));
    const direct = mustOk(s, { kind: 'gate_start', difficulty: GATE.id }, ctxSeed(5));
    expect(g.result.cost).toEqual(direct.result.cost);
    expect(g.result.meta).toMatchObject({ ...direct.result.meta, battleId: 'b1', seed: direct.state.gate.run!.seed });
    expect(g.state.gate.run).toEqual(direct.state.gate.run);
    expect(g.state.items).toEqual(direct.state.items);
    const b = mustOk(s, { kind: 'start_battle', spec: { mode: 'boss', boss: bossId(s) } }, ctx);
    expect(b.state.boss.run!.seed).toBe(b.state.battle.session!.seed);
    expect(mustFail(s, { kind: 'start_battle', spec: { mode: 'boss', boss: 'khong_co' } }, ctx)).toMatch(/Boss hôm nay/);
    const a = mustOk(s, { kind: 'start_battle', spec: { mode: 'arena', slot: 2 } }, ctx);
    expect(a.state.arena.run).toMatchObject({ slot: 2, seed: a.state.battle.session!.seed });
    expect(a.result.meta).toMatchObject({ slot: 2, battleId: 'b1' });
    expect(mustFail(s, { kind: 'start_battle', spec: { mode: 'arena', slot: 99 } }, ctx)).toMatch(/Ô đối thủ/);
  });
});

describe('submit_battle: nộp đúng', () => {
  for (const [mode, specOf] of SPECS) {
    it(`${mode}: trao đúng thưởng như lệnh cũ của chế độ cộng battle_end`, () => {
      const s = ready();
      const p = play(s, specOf(s));
      const got = mustOk(p.state, p.submit, ctxSeed(9));
      // Đường cũ: lệnh của chế độ rồi battle_end, cùng rng.
      const old = ctxSeed(9);
      let want = withoutSession(p.state);
      let reward: unknown[] = [];
      const direct = directCommand(want, p.session.spec, p.log);
      if (direct) {
        const r = mustOk(want, direct, old);
        want = r.state;
        reward = r.result.reward;
        expect(got.result.cost).toEqual(r.result.cost);
        // Chiến dịch thắng có thêm time (giây trận, tiêu chí phụ bảng Vượt Ải).
        const time = mode === 'campaign' && p.log.winner === 0 ? { time: Math.round(p.log.duration * 10) / 10 } : {};
        expect(got.result.meta).toEqual({ ...r.result.meta, battleId: p.session.id, win: p.log.winner === 0, ...time });
      }
      want = mustOk(want, { kind: 'battle_end', mode: p.session.spec.mode, win: p.log.winner === 0, ...battleStats(p.log), ...(mode === 'campaign' ? { stage: 1 } : {}) }, old).state;
      expect(got.result.reward).toEqual(reward);
      // Trận thắng qua submit_battle cộng điểm thân mật cho tướng phe ta (afterDot4), lệnh cũ của chế độ thì không (trừ
      // win_stage); so phần còn lại, rồi kiểm điểm thân mật riêng.
      const noIntimacy = (x: typeof want) => { const { intimacy: _i, ...rest } = x; return rest; };
      expect(noIntimacy(got.state)).toEqual(noIntimacy(want));
      if (p.log.winner === 0) expect(Object.keys(got.state.intimacy?.heroes ?? {}).length).toBeGreaterThan(0);
      expect(got.state.battle).toMatchObject({ session: null, rejects: 0 });
      expect(got.result.events?.some(e => e.type === 'battle_end')).toBe(true);
    });
  }

  it('thắng thật ở chiến dịch, Tinh Anh, phó bản, tháp (đội mạnh) để phép so ở trên có thưởng', () => {
    for (const [mode, specOf] of SPECS.slice(0, 4)) {
      const p = play(ready(), specOf(ready()));
      expect(p.log.winner, mode).toBe(0);
      expect(mustOk(p.state, p.submit, ctx).result.reward.length, mode).toBeGreaterThan(0);
    }
  });

  it('thua ở chiến dịch: không thưởng chế độ nhưng vẫn đếm battle_end', () => {
    const weak = ready({ cleared: 299, level: 1 });
    const p = play(weak, { mode: 'campaign', stage: 300 });
    expect(p.log.winner).toBe(1);
    const r = mustOk(p.state, p.submit, ctx);
    expect(r.result.reward).toEqual([]);
    expect(r.state.campaign.cleared).toBe(299);
    expect(r.result.meta).toMatchObject({ win: false, battleId: p.session.id });
    expect(r.result.events?.find(e => e.type === 'battle_end')).toMatchObject({ tags: { mode: 'campaign', win: false } });
  });

  it('cùng state cùng ctx ra cùng kết quả', () => {
    const s = ready();
    const p = play(s, { mode: 'dungeon', dungeon: DUNGEON.id, tier: 1 });
    expect(JSON.stringify(apply(p.state, p.submit, ctxSeed(3)))).toBe(JSON.stringify(apply(p.state, p.submit, ctxSeed(3))));
  });
});

describe('submit_battle: lệch, sai phiên', () => {
  const s = ready();
  const rejectedOk = (state: PlayerState, cmd: Command, reason: RegExp) => {
    const r = mustOk(state, cmd, ctx);
    expect(r.result.meta).toMatchObject({ rejected: true, reason: expect.stringMatching(reason) });
    expect(r.result.reward).toEqual([]);
    expect(r.state.battle.session).toBeNull();
    expect(r.state.battle.rejects).toBe(state.battle.rejects + 1);
    expect({ ...r.state, battle: state.battle }).toEqual(state);
    expect(r.result.events ?? []).toEqual([]);
    return r;
  };

  it('sửa winner, duration bị từ chối, phiên bị hủy, không nộp lại được', () => {
    const p = play(s, { mode: 'campaign', stage: 1 });
    const r = rejectedOk(p.state, { ...p.submit, summary: { ...p.submit.summary, winner: p.log.winner === 0 ? 1 : 0 } }, /winner/);
    expect(mustFail(r.state, p.submit, ctx)).toMatch(/Không có trận/);
    rejectedOk(p.state, { ...p.submit, summary: { ...p.submit.summary, duration: p.log.duration / 2 } }, /duration/);
  });

  it('sửa score Giữ Cổng, Săn Boss bị từ chối, lượt không nộp và vé không hoàn', () => {
    const g = play(s, { mode: 'gate', difficulty: GATE.id });
    const sc = g.log.score!;
    const r = rejectedOk(g.state, { ...g.submit, summary: { ...g.submit.summary, score: { ...sc, gateHp: GATE.gateHp, wavesCleared: c.gate.waves.count } } }, /score/);
    expect(r.state.gate.runs).toBe(g.state.gate.runs);
    expect(r.state.items[c.gate.ticket]).toBe(4);
    const b = play(s, { mode: 'boss', boss: bossId(s) });
    rejectedOk(b.state, { ...b.submit, summary: { ...b.submit.summary, score: { ...b.log.score, bossDamage: b.state.boss.run!.hp } } }, /bossDamage/);
  });

  it('inputs sai bị từ chối', () => {
    const p = play(s, { mode: 'campaign', stage: 1 });
    rejectedOk(p.state, { ...p.submit, inputs: [{ kind: 'ult', uid: 'R1', tick: 2 }] }, /phe ta/);
    rejectedOk(p.state, { ...p.submit, inputs: Array.from({ length: onlineBattle.maxInputs + 1 }, (_, i) => ({ kind: 'auto' as const, on: true, tick: i + 1 })) }, /Quá nhiều/);
  });

  it('lượt của phiên đã đổi (mở lượt Giữ Cổng khác ngoài phiên) thì từ chối', () => {
    const g = play(s, { mode: 'gate', difficulty: GATE.id });
    const moved = mustOk(g.state, { kind: 'gate_start', difficulty: GATE.id }, ctxSeed(1234)).state;
    rejectedOk(moved, g.submit, /Giữ Cổng/);
  });

  it('sai id, hết hạn, không có phiên thì từ chối và state y nguyên', () => {
    const p = play(s, { mode: 'campaign', stage: 1 });
    expect(mustFail(p.state, { ...p.submit, battleId: 'b99' }, ctx)).toMatch(/không phải trận đang mở/);
    expect(mustFail(p.state, p.submit, makeCtx(p.session.expiresAt + 1, 1))).toMatch(/hết hạn/);
    expect(mustOk(p.state, p.submit, makeCtx(p.session.expiresAt, 1)).result.meta?.['rejected']).toBeUndefined();
    expect(mustFail(s, p.submit, ctx)).toMatch(/Không có trận/);
  });
});

describe('submit_battle: vé Tinh Anh, phó bản (phiên không giữ vé, thắng mới trừ)', () => {
  const today = dayKey(NOW, c.economy.daily);
  /** Đặt số vé t, đã phát vé hôm nay (lệnh không phát thêm). */
  const withTickets = (s: PlayerState, t: string, n: number): PlayerState => ({ ...s, items: { ...s.items, [t]: n }, tickets: { ...s.tickets, [t]: today } });
  const cases: [string, string, BattleSpec][] = [
    ['elite', c.elite.ticket, { mode: 'elite', elite: ELITE_ID }],
    ['dungeon', DUNGEON.ticket, { mode: 'dungeon', dungeon: DUNGEON.id, tier: 1 }]
  ];

  for (const [mode, ticket, spec] of cases) {
    it(`${mode}: vé tiêu chỗ khác sau lúc mở trận thì nộp thắng bị từ chối, phiên còn mở; có vé lại thì nộp được, trừ đúng 1`, () => {
      const p = play(withTickets(ready(), ticket, 1), spec);
      expect(p.log.winner).toBe(0);
      const spent = withTickets(p.state, ticket, 0);
      expect(mustFail(spent, p.submit, ctx)).toMatch(/Hết vé/);
      const back = mustOk(withTickets(spent, ticket, 1), p.submit, ctx);
      expect(back.result.meta).toMatchObject({ win: true, battleId: p.session.id });
      expect(back.state.items[ticket]).toBe(0);
      expect(back.state.battle.session).toBeNull();
    });

    it(`${mode}: mở nhiều phiên với 1 vé chỉ nộp thắng được một lần`, () => {
      const s = withTickets(ready(), ticket, 1);
      const a = play(s, spec);
      const b = play(a.state, spec);
      // Phiên mới bỏ phiên cũ: nộp phiên cũ bị từ chối.
      expect(mustFail(b.state, a.submit, ctx)).toMatch(/không phải trận đang mở/);
      const won = mustOk(b.state, b.submit, ctx);
      expect(won.state.items[ticket]).toBe(0);
      expect(mustFail(won.state, b.submit, ctx)).toMatch(/Không có trận/);
      expect(mustFail(won.state, { kind: 'start_battle', spec }, ctx)).toMatch(/vé/);
    });
  }

  it('thua không cần vé: hết vé lúc nộp trận thua vẫn nhận, không trừ vé', () => {
    const weak = withTickets(ready({ level: 1 }), c.elite.ticket, 1);
    const p = play(weak, { mode: 'elite', elite: ELITE_ID });
    expect(p.log.winner).toBe(1);
    const r = mustOk(withTickets(p.state, c.elite.ticket, 0), p.submit, ctx);
    expect(r.result.meta).toMatchObject({ win: false });
    expect(r.state.items[c.elite.ticket]).toBe(0);
  });
});

describe('battleGuard', () => {
  const strict: Ctx = { ...ctx, strictBattle: true };
  const direct: Command[] = [
    { kind: 'win_stage', stage: 1 }, { kind: 'dungeon_win', dungeon: DUNGEON.id, tier: 1 }, { kind: 'tower_win', tower: MAIN_TOWER, floor: 1 },
    { kind: 'elite_win', elite: ELITE_ID, time: 10, fallen: 0 }, { kind: 'gate_submit', difficulty: GATE.id, waves: 0, gateHp: 0, time: 1, win: false },
    { kind: 'boss_submit', boss: 'x', damage: 0, time: 1, killed: false }, { kind: 'arena_submit', win: true },
    { kind: 'battle_end', mode: 'campaign', win: true, lost: 0, damage: 0 },
    { kind: 'gate_start', difficulty: GATE.id }, { kind: 'boss_start' }, { kind: 'endless_win', season: 1, floor: 1 }, { kind: 'arena_fight', slot: 0 }
  ];

  it('strictBattle chặn mọi lệnh nộp trận trực tiếp kèm câu báo', () => {
    expect(direct.map(x => x.kind).sort()).toEqual([...DIRECT_BATTLE_COMMANDS].sort());
    for (const cmd of direct) expect(mustFail(ready(), cmd, strict)).toMatch(/start_battle.*submit_battle/);
  });

  it('không strict thì lệnh cũ chạy như trước', () => {
    expect(mustOk(ready({ cleared: 0 }), { kind: 'win_stage', stage: 1 }, ctx).state.campaign.cleared).toBe(1);
    mustOk(ready(), { kind: 'battle_end', mode: 'campaign', win: true, lost: 0, damage: 10 }, ctx);
  });

  it('strictBattle vẫn cho start_battle (cả lượt Giữ Cổng) và submit_battle', () => {
    const p = play(ready({ cleared: 0 }), { mode: 'campaign', stage: 1 }, strict);
    expect(mustOk(p.state, p.submit, strict).state.campaign.cleared).toBe(1);
    mustOk(ready(), { kind: 'start_battle', spec: { mode: 'gate', difficulty: GATE.id } }, strict);
  });
});

describe('thời gian chạy lại', () => {
  it('trận dài (Giữ Cổng, Săn Boss) chạy lại trong submit_battle dưới 500 ms mỗi lần', () => {
    const out: string[] = [];
    for (const spec of [{ mode: 'gate', difficulty: GATE.id }, { mode: 'boss', boss: bossId(ready()) }] as BattleSpec[]) {
      const p = play(ready(), spec);
      const t0 = Date.now();
      const n = 5;
      for (let i = 0; i < n; i++) mustOk(p.state, p.submit, ctx);
      const ms = (Date.now() - t0) / n;
      expect(ms, spec.mode).toBeLessThan(500);
      out.push(`${spec.mode}: ${ms.toFixed(1)} ms mỗi lần nộp, trận ${p.log.duration.toFixed(1)} giây, ${p.log.events.length} sự kiện`);
    }
    console.log(out.join('\n'));
  });
});

describe('SIM_VERSION ở start_battle (client cũ chạy luật trận khác server)', () => {
  const gate: BattleSpec = { mode: 'gate', difficulty: GATE.id };
  it('simVersion khác: từ chối với câu báo cập nhật, chưa trừ vé; đúng số hay thiếu số thì mở trận', () => {
    const s = ready();
    expect(mustFail(s, { kind: 'start_battle', spec: gate, simVersion: SIM_VERSION + 1 }, ctx)).toBe(SIM_OUTDATED_TEXT);
    expect(mustFail(s, { kind: 'start_battle', spec: gate, simVersion: 1 }, ctx)).toBe(SIM_OUTDATED_TEXT);
    const okNow = mustOk(s, { kind: 'start_battle', spec: gate, simVersion: SIM_VERSION }, ctx);
    expect(okNow.state.items[c.gate.ticket]).toBe((s.items[c.gate.ticket] ?? 0) - 1);
    expect(mustOk(s, { kind: 'start_battle', spec: gate }, ctx).state.battle.session).toBeTruthy();
  });
  it('simOutdated chỉ xét start_battle; withSimVersion gắn số của bản này', () => {
    expect(simOutdated({ kind: 'start_battle', spec: gate })).toBe(false);
    expect(simOutdated({ kind: 'start_battle', spec: gate, simVersion: SIM_VERSION })).toBe(false);
    expect(simOutdated({ kind: 'start_battle', spec: gate, simVersion: 'x' })).toBe(true);
    expect(simOutdated({ kind: 'claim_idle', simVersion: 0 })).toBe(false);
    expect(simOutdated(null)).toBe(false);
    expect(withSimVersion({ kind: 'start_battle', spec: gate })).toEqual({ kind: 'start_battle', spec: gate, simVersion: SIM_VERSION });
    expect(withSimVersion({ kind: 'claim_idle' })).toEqual({ kind: 'claim_idle' });
  });
});
