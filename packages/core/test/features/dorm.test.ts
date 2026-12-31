// Khu Tập Thể: ca làm, thu, chốt lương lúc vào ca, Cơm Hộp trong trận, dọn save, kinh tế.
import { describe, expect, it } from 'vitest';
import { dormData, DORM_MEAL_BANNED, idleRate, intimacyData } from '@nxt/data';
import type { DormStationId } from '@nxt/data';
import { HP_SCALE, simulateBattle, unitStats } from '@nxt/sim';
import type { BattleInput } from '@nxt/sim';
import { apply, battleInputFor, battleStats, dormView, makeCtx, mazeView, migrate, serverResolved } from '../../src';
import type { BattleSpec, Command, Ctx, PlayerState } from '../../src';
import { expectNoNegative, mustFail, mustOk, setup, withItems } from '../helpers';

const HOUR = 3_600_000, DAY = 24 * HOUR;
/** 10:00 giờ Việt Nam. */
const T0 = Date.UTC(2026, 11, 25, 3, 0, 0);
const at = (now: number): Ctx => makeCtx(now, 7, true);
const c = at(T0).content;

function player(cleared = 60, level = 120): PlayerState {
  const { state } = setup({ now: T0 });
  const heroes = Object.fromEntries(Object.entries(state.heroes).map(([id, h]) => [id, { ...h, level }]));
  return { ...state, heroes, campaign: { ...state.campaign, cleared }, idle: { ...state.idle, lastClaimAt: T0 } };
}
const me = player();
const ids = Object.keys(me.heroes);
const fan = (st: DormStationId) => ids.filter(h => c.sim.heroes[h]!.hobby === st);
const other = (st: DormStationId) => ids.filter(h => c.sim.heroes[h]!.hobby !== st);
const assign = (station: DormStationId, heroes: string[], hours = 8): Command => ({ kind: 'dorm_assign', station, heroes, hours });
const collect: Command = { kind: 'dorm_collect' };
const bond = (s: PlayerState, h: string, exp: number): PlayerState => ({
  ...s, intimacy: { day: '', battle: {}, gifts: 0, heroes: { ...s.intimacy?.heroes, [h]: { exp, claimed: 0 } } }
});
const view = (s: PlayerState, now = T0) => dormView(s, { now, content: c });

describe('dorm_assign', () => {
  it('nhận ca, tướng vẫn ở đội hình; sai trạm, giờ, tướng, trùng, quá chỗ, chưa mở thì chặn', () => {
    const [a, b, x] = ids as [string, string, string];
    expect(mustFail(player(34), assign('bep', [a]), at(T0))).toContain('Khu Tập Thể');
    const s = mustOk(me, assign('bep', [a]), at(T0)).state;
    expect(s.dorm!.jobs).toHaveLength(1);
    expect(s.dorm!.jobs[0]).toMatchObject({ st: 'bep', h: a, hours: 8, at: T0, end: T0 + 8 * HOUR, stage: 60 });
    expect(s.lineups).toEqual(me.lineups);
    expect(mustFail(s, assign('san', [a]), at(T0))).toContain('đang có ca');
    expect(mustFail(s, assign('bep', [b, x]), at(T0))).toContain('đủ người');
    expect(mustFail(me, assign('san', [a, a]), at(T0))).toContain('một chỗ');
    expect(mustFail(me, assign('san', []), at(T0))).toContain('Chưa chọn');
    expect(mustFail(me, assign('san', [a], 6), at(T0))).toContain('Ca làm');
    expect(mustFail(me, assign('kho' as DormStationId, [a]), at(T0))).toContain('trạm');
    expect(mustFail(me, assign('san', ['khong_co']), at(T0))).toContain('Chưa có tướng');
    expect(serverResolved('dorm_assign')).toBe(false);
  });

  it('tướng đang đi công tác thì không nhận ca', () => {
    const run = { id: 'x', mission: 'm', hours: 4, heroes: [ids[0]!], startedAt: T0, endsAt: T0 + HOUR, met: false, reward: [] };
    const s = { ...me, expeditions: { ...me.expeditions, runs: [run] } } as unknown as PlayerState;
    expect(mustFail(s, assign('bep', [ids[0]!]), at(T0))).toContain('công tác');
  });
});

describe('dorm_collect', () => {
  it('chưa xong thì chưa thu; xong thu đúng công thức, một lần, tướng rảnh lại', () => {
    const h = other('bep')[0]!;
    const s = mustOk(me, assign('bep', [h]), at(T0)).state;
    expect(mustFail(s, collect, at(T0 + 8 * HOUR - 1))).toContain('Chưa có ca');
    expect(view(s, T0 + 8 * HOUR)).toMatchObject({ ready: 1 });
    const r = mustOk(s, collect, at(T0 + 8 * HOUR));
    expect(r.result.reward).toEqual([{ item: 'com_hop', qty: 1 }]);
    expect(mustFail(r.state, collect, at(T0 + 9 * HOUR))).toContain('Chưa có ca');
    mustOk(r.state, assign('san', [h]), at(T0 + 9 * HOUR));
  });

  it('ca 4 giờ dồn phần dư qua ca sau, không mất công lẻ', () => {
    const h = fan('vuon')[0]!;
    let s = me;
    let got = 0;
    for (let i = 0; i < 5; i++) {
      const t = T0 + i * 4 * HOUR;
      s = mustOk(s, assign('vuon', [h], 4), at(t)).state;
      const r = mustOk(s, { kind: 'dorm_collect', station: 'vuon' }, at(t + 4 * HOUR));
      got += r.result.reward[0]?.qty ?? 0;
      s = r.state;
    }
    // 5 ca x 4 giờ x 120% = 2400 công, đúng 3 giỏ.
    expect(got).toBe(3);
    expect(s.dorm!.rest).toEqual({ vuon: 0 });
  });

  it('Sân Tập ra kinh nghiệm theo mức treo máy và hai phần thưởng', () => {
    const h = fan('san')[0]!;
    const s = mustOk(bond(me, h, 100), assign('san', [h]), at(T0)).state;
    const rate = idleRate(60, c.stageChapter(60), c.campaign.stagesPerChapter, c.idle).exp;
    const r = mustOk(s, collect, at(T0 + DAY));
    expect(r.result.reward).toEqual([{ item: 'kinhnghiem', qty: Math.floor((8 * 130 * 2.5 * rate) / 100) }]);
  });

  it('lương chốt lúc vào ca: tặng quà hay qua ải giữa ca không đổi ca đang chạy', () => {
    const h = fan('san')[0]!;
    const s = mustOk(me, assign('san', [h]), at(T0)).state;
    const plain = mustOk(s, collect, at(T0 + 8 * HOUR)).result.reward;
    const later = bond({ ...s, campaign: { ...s.campaign, cleared: 200 } }, h, 1000);
    expect(mustOk(later, collect, at(T0 + 8 * HOUR)).result.reward).toEqual(plain);
  });

  it('thu một trạm thì trạm khác giữ nguyên', () => {
    const s = mustOk(mustOk(me, assign('bep', [ids[0]!]), at(T0)).state, assign('san', [ids[1]!], 4), at(T0)).state;
    const r = mustOk(s, { kind: 'dorm_collect', station: 'san' }, at(T0 + 8 * HOUR));
    expect(r.state.dorm!.jobs.map(j => j.st)).toEqual(['bep']);
    expect(mustFail(s, { kind: 'dorm_collect', station: 'kho' as DormStationId }, at(T0 + DAY))).toContain('trạm');
  });
});

describe('Cơm Hộp', () => {
  const fed = withItems(player(80), { com_hop: 5 });
  const open = (s: PlayerState, spec: BattleSpec, now = T0, meal = true) => mustOk(s, { kind: 'start_battle', spec, ...(meal ? { meal: true } : {}) }, at(now)).state;
  const stage = (n: number): BattleSpec => ({ mode: 'campaign', stage: n });
  function finish(s: PlayerState, now = T0) {
    const session = s.battle.session!;
    const log = simulateBattle(battleInputFor(migrate(JSON.parse(JSON.stringify(s)), now), session, c), c.sim);
    const r = mustOk(s, { kind: 'submit_battle', battleId: session.id, inputs: log.inputs, summary: { winner: log.winner, duration: log.duration, ...battleStats(log) } }, at(now + 60_000));
    return { log, r };
  }
  const mealFx = (i: BattleInput) => i.left.units.map(u => u.passives?.at(-1));

  it('chiến dịch: cả đội có khiên 10%, địch không đổi, server chạy lại khớp, thắng mới trừ một hộp', () => {
    const s = open(fed, stage(80));
    expect(s.items['com_hop']).toBe(5);
    expect(s.battle.session!.meal).toBe(true);
    const input = battleInputFor(s, s.battle.session!, c);
    for (const p of mealFx(input)) expect(p).toEqual({ kind: 'battleStart', effects: [{ kind: 'shield', target: 'self', pctMaxHp: 0.1, seconds: 600 }] });
    const bare = open(fed, stage(80), T0, false);
    expect(input.right).toEqual(battleInputFor(bare, bare.battle.session!, c).right);
    const { log, r } = finish(s);
    expect(log.winner).toBe(0);
    expect(r.result.meta).toMatchObject({ win: true, meal: true });
    expect(r.state.items['com_hop']).toBe(4);
    expect(r.state.dorm!.used).toBe(1);
    expectNoNegative(r.state);
  });

  it('khiên có mặt thật trong trận: đội chịu được nhiều sát thương hơn', () => {
    const weak = withItems(player(200, 1), { com_hop: 1 });
    const dur = (meal: boolean) => { const s = open(weak, stage(200), T0, meal); return simulateBattle(battleInputFor(s, s.battle.session!, c), c.sim); };
    const [a, b] = [dur(true), dur(false)];
    expect(JSON.stringify(a.events)).not.toBe(JSON.stringify(b.events));
    expect(a.duration).toBeGreaterThanOrEqual(b.duration);
  });

  it('thua thì không mất hộp, không tốn lượt; bỏ trận mở trận khác cũng không mất', () => {
    const weak = withItems(player(299, 1), { com_hop: 1 });
    const { log, r } = finish(open(weak, stage(300)));
    expect(log.winner).not.toBe(0);
    expect(r.state.items['com_hop']).toBe(1);
    expect(r.state.dorm?.used ?? 0).toBe(0);
    expect(r.result.meta!['meal']).toBeUndefined();
    const again = open(open(fed, stage(80)), stage(80), T0, false);
    expect(again.items['com_hop']).toBe(5);
    expect(again.battle.session!.meal).toBeUndefined();
  });

  it('mỗi ngày ba hộp, sang ngày ăn tiếp; hết hộp thì chặn', () => {
    let s = fed;
    for (let i = 0; i < 3; i++) s = finish(open(s, stage(80), T0 + i * 120_000), T0 + i * 120_000).r.state;
    expect(view(s).meal).toEqual({ have: 2, left: 0 });
    expect(mustFail(s, { kind: 'start_battle', spec: stage(80), meal: true }, at(T0 + HOUR))).toContain('3 Cơm Hộp');
    expect(view(s, T0 + DAY).meal.left).toBe(3);
    open(s, stage(80), T0 + DAY);
    expect(mustFail(player(80), { kind: 'start_battle', spec: stage(80), meal: true }, at(T0))).toContain('Hết Cơm Hộp');
  });

  it('chế độ có người khác hay xếp hạng thì từ chối, không trừ vé, không đổi state', () => {
    for (const mode of DORM_MEAL_BANNED) {
      const spec = { mode, slot: 0, key: 'x', difficulty: 'de', boss: 'x', season: 0, floor: 1, war: 'w', cell: 'c' } as unknown as BattleSpec;
      expect(mustFail(fed, { kind: 'start_battle', spec, meal: true }, at(T0)), mode).toContain('không cho mang Cơm Hộp');
    }
    expect(mustFail(fed, { kind: 'start_battle', spec: { mode: 'arena', slot: 0, multi: true, round: 1 }, meal: true }, at(T0))).toContain('không cho');
  });

  it('Mê Cung: tướng đang thiếu máu được hồi trước, phần thừa mới thành khiên', () => {
    const first = mazeView(fed, T0, c).map.find(n => n.state === 'open')!.id;
    const run = mustOk(fed, { kind: 'maze_move', node: first }, at(T0)).state;
    const [a, b] = Object.keys(run.maze!.team) as [string, string];
    const hurt = { ...run, maze: { ...run.maze!, team: { ...run.maze!.team, [a]: { hp: 0.5, rage: 0 }, [b]: { hp: 0.95, rage: 0 } } } };
    const s = open(hurt, { mode: 'maze', node: first });
    const input = battleInputFor(s, s.battle.session!, c);
    const fx = (id: string) => (input.left.units.find(u => u.heroId === id)!.passives!.at(-1) as { effects: { kind: string; pctMaxHp: number }[] }).effects;
    expect(fx(a)).toEqual([{ kind: 'heal', target: 'self', mult: 0, pctMaxHp: 0.1 }]);
    expect(fx(b).map(e => e.kind)).toEqual(['heal', 'shield']);
    expect(fx(b)[0]!.pctMaxHp).toBeCloseTo(0.05, 3);
    expect(fx(b)[0]!.pctMaxHp + fx(b)[1]!.pctMaxHp).toBeCloseTo(0.1, 6);
    const u = input.left.units.find(x => x.heroId === a)!;
    expect(u.hp! / (unitStats(u, input.left.units, c.sim).hp * HP_SCALE)).toBeCloseTo(0.5, 2);
    expect(finish(s).r.result.meta!['rejected']).toBeUndefined();
  });
});

describe('save và kinh tế', () => {
  it('dọn save hỏng: bỏ ca lạ, tướng trùng, quá chỗ; số dư và lượt ăn kẹp về đúng', () => {
    const job = { st: 'bep', h: ids[0], hours: 8, at: T0, end: T0, pct: 20, stage: 9999 };
    const raw = JSON.parse(JSON.stringify(me)) as Record<string, unknown>;
    raw['dorm'] = {
      jobs: [job, job, { ...job, h: ids[1] }, { ...job, h: ids[2] }, { ...job, st: 'kho', h: ids[3] }, { ...job, st: 'san', h: 'la' }, null, { ...job, st: 'san', h: ids[4], hours: 99 }],
      rest: { bep: 99999, san: 5, vuon: -3 }, day: 5, used: 99
    };
    const s = migrate(raw, T0);
    expect(s.dorm!.jobs.map(j => j.h)).toEqual([ids[0], ids[1]]);
    expect(s.dorm!.jobs[0]!.stage).toBe(60);
    expect(s.dorm).toMatchObject({ rest: { bep: 799 }, day: '', used: 3 });
    raw['dorm'] = 'hong';
    expect(migrate(raw, T0).dorm).toBeUndefined();
    expect(migrate(JSON.parse(JSON.stringify(s)), T0).dorm).toEqual(s.dorm);
  });

  it('một ngày kín ca: kinh nghiệm dưới 13% treo máy, điểm thân mật dưới 1,5 lần mười Bánh Mì', () => {
    const best = dormData.perStation * 24 * (100 + dormData.hobbyPct + dormData.bondPct * intimacyData.levels.length);
    const san = dormData.stations.find(s => s.id === 'san')!;
    const share = (best * san.expMinutes!) / 100 / 1440;
    expect(share).toBeGreaterThan(0.05);
    expect(share).toBeLessThan(0.13);
    const veg = (best / 800) * intimacyData.gifts.find(g => g.id === 'gio_rau')!.points;
    expect(veg).toBeLessThan(10 * 15);
    // Bếp chạy hai ca thường mỗi ngày đủ ba bữa, không cần thức canh đủ ba ca.
    expect((dormData.perStation * 16 * 100) / 800).toBeGreaterThanOrEqual(dormData.meal.perDay);
  });

  it('dev_dorm cho ca xong ngay, chỉ bản dev', () => {
    const s = mustOk(me, assign('bep', [ids[0]!]), at(T0)).state;
    expect(view(mustOk(s, { kind: 'dev_dorm' }, at(T0)).state).ready).toBe(1);
    expect(apply(s, { kind: 'dev_dorm' }, { ...at(T0), dev: false }).ok).toBe(false);
  });
});
