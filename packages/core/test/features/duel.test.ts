// Giải Cân Não: từng lệnh thành công, bị chặn, sang ngày, sang tuần; trận chỉ phụ thuộc lượt; save hỏng.
import { describe, expect, it } from 'vitest';
import { duelData, duelPacks, duelPrice, duelRelicIds, duelRelics, itemOrder } from '@nxt/data';
import type { DuelTeam } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import type { BattleLog } from '@nxt/sim';
import { battleInputFor, duelBattleInput, duelFightKey, duelTeamOf, duelView, duelWeekPool, makeCtx, migrate, serverResolved } from '../../src';
import type { BattleSummary, Ctx, DuelFoe, DuelRun, PlayerState } from '../../src';
import { mustFail, mustOk, setup } from '../helpers';

const DAY = 86_400_000;
/** Thứ Hai, 10:00 giờ Việt Nam. */
const T0 = Date.UTC(2026, 11, 21, 3);
const ctxAt = (now = T0, seed = 7, ext?: Ctx['ext']): Ctx => ({ ...makeCtx(now, seed, true), ...(ext ? { ext } : {}) });
const at = (cleared = 120): PlayerState => {
  const { state } = setup({ now: T0 });
  return { ...state, campaign: { ...state.campaign, cleared } };
};
const runOf = (s: PlayerState) => s.duel!.run!;
const withRun = (s: PlayerState, p: Partial<DuelRun>): PlayerState => ({ ...s, duel: { ...s.duel!, run: { ...runOf(s), ...p } } });
const opened = (ctx = ctxAt(), practice = false) => mustOk(at(), { kind: 'duel_start', practice }, ctx).state;
const inShop = (ctx = ctxAt(), practice = false) => mustOk(opened(ctx, practice), { kind: 'duel_pick', index: 0 }, ctx).state;

/** Đội mạnh nhất có thể và đội bét, để định trước thắng thua. */
const strong = (pool: string[], relics: string[] = ['thuong_tet', 'bao_hiem', 'com_trua_free']): Pick<DuelRun, 'up' | 'slots' | 'relics'> => {
  const ids = pool.slice(0, 5);
  return { up: Object.fromEntries(ids.map(id => [id, 4])), slots: ids.map((h, i) => ({ h, c: [1, 0, 2, 7, 6][i]! })), relics };
};
const weakFoe = (pool: string[]): DuelFoe => ({ name: 'Bù Nhìn', slots: [{ h: pool[8]!, c: 1 }], up: { [pool[8]!]: 0 }, relics: [] });

const battleSummary = (log: BattleLog): BattleSummary => ({ winner: log.winner, duration: log.duration, ...(log.score ? { score: log.score } : {}) });

function fight(s: PlayerState, ctx: Ctx) {
  const open = mustOk(s, { kind: 'start_battle', spec: { mode: 'duel', key: duelFightKey(runOf(s)) } }, ctx).state;
  const session = open.battle.session!;
  const log = simulateBattle(battleInputFor(open, session, ctx.content), ctx.content.sim);
  return { open, log, submit: { kind: 'submit_battle' as const, battleId: session.id, inputs: log.inputs, summary: battleSummary(log) } };
}
const force = (s: PlayerState, win: boolean, ctx = ctxAt()) => {
  const pool = duelWeekPool(runOf(s).week, ctx.content);
  const st = strong(pool);
  return win ? withRun(s, { ...st, foe: weakFoe(pool) }) : withRun(s, { slots: [{ h: pool[8]!, c: 1 }], up: { [pool[8]!]: 0 }, relics: [], foe: { name: 'Khó Nhằn', ...st } });
};

describe('vào lượt', () => {
  it('trừ một vé, ba gói tất định; chưa mở ải 100, đang dở lượt, hết vé thì chặn; lượt tập không cần vé', () => {
    expect(mustFail(at(99), { kind: 'duel_start' }, ctxAt())).toContain('Giải Cân Não');
    const r = mustOk(at(), { kind: 'duel_start' }, ctxAt());
    expect(r.result.cost).toEqual([{ item: 've_cannao', qty: 1 }]);
    expect(r.state.items['ve_cannao'] ?? 0).toBe(0);
    expect(duelView(r.state, { now: T0, content: ctxAt().content }).packs).toHaveLength(3);
    expect(mustFail(r.state, { kind: 'duel_start' }, ctxAt())).toContain('dở');
    const quit = mustOk(r.state, { kind: 'duel_quit' }, ctxAt());
    expect(quit.result.reward).toEqual([]);
    expect(mustFail(quit.state, { kind: 'duel_start' }, ctxAt())).toContain('Hết Vé');
    expect(runOf(mustOk(quit.state, { kind: 'duel_start', practice: true }, ctxAt()).state).practice).toBe(true);
  });
  it('mỗi ngày một vé, giữ tối đa ba', () => {
    const s = mustOk(opened(), { kind: 'duel_quit' }, ctxAt()).state;
    const v = (now: number) => duelView(s, { now, content: ctxAt().content }).tickets;
    expect([v(T0), v(T0 + DAY), v(T0 + 2 * DAY), v(T0 + 9 * DAY)]).toEqual([0, 1, 2, 3]);
  });
  it('chọn gói: nhận đúng ba tướng, một di vật, tiền đầu lượt, bốn món, đối thủ; sai gói hay chọn lại thì chặn', () => {
    const s = opened();
    expect(mustFail(s, { kind: 'duel_pick', index: 3 }, ctxAt())).toContain('gói');
    expect(mustFail(s, { kind: 'duel_reroll' }, ctxAt())).toContain('gói');
    const pack = duelPacks(runOf(s).seed, duelWeekPool(runOf(s).week, ctxAt().content))[1]!;
    const r = runOf(mustOk(s, { kind: 'duel_pick', index: 1 }, ctxAt()).state);
    expect(Object.keys(r.up).sort()).toEqual([...pack.heroes].sort());
    expect(r).toMatchObject({ relics: [pack.relic], coins: duelData.coins.start, phase: 'shop', wins: 0, losses: 0 });
    expect(r.offer).toHaveLength(4);
    expect(r.foe!.slots.length).toBeGreaterThan(0);
    expect(mustFail(inShop(), { kind: 'duel_pick', index: 0 }, ctxAt())).toContain('rồi');
  });
  it('chưa vào lượt thì mọi lệnh trong lượt bị chặn', () => {
    for (const cmd of [{ kind: 'duel_buy', index: 0 }, { kind: 'duel_reroll' }, { kind: 'duel_quit' }, { kind: 'duel_pick', index: 0 }] as const) mustFail(at(), cmd, ctxAt());
    mustFail(at(), { kind: 'start_battle', spec: { mode: 'duel', key: 'x' } }, ctxAt());
  });
});

describe('Quầy Tuyển', () => {
  it('mua: trừ tiền, vào sân khi còn chỗ, mua trùng lên bậc sao; thiếu tiền, mua lại món đã bán thì chặn', () => {
    const s = withRun(inShop(), { coins: 50 });
    const i = runOf(s).offer.findIndex(g => g.kind === 'hero' && runOf(s).up[g.id] === undefined);
    const g = runOf(s).offer[i]!;
    const one = mustOk(s, { kind: 'duel_buy', index: i }, ctxAt()).state;
    expect(runOf(one).coins).toBe(50 - duelPrice(g));
    expect(runOf(one).up[g.id]).toBe(0);
    expect(runOf(one).slots).toHaveLength(4);
    expect(mustFail(one, { kind: 'duel_buy', index: i }, ctxAt())).toContain('mua rồi');
    const twin = withRun(one, { offer: [{ kind: 'hero', id: g.id }] });
    expect(runOf(mustOk(twin, { kind: 'duel_buy', index: 0 }, ctxAt()).state).up[g.id]).toBe(1);
    expect(mustFail(withRun(twin, { up: { ...runOf(twin).up, [g.id]: duelData.maxUp } }), { kind: 'duel_buy', index: 0 }, ctxAt())).toContain('bậc sao');
    expect(mustFail(withRun(s, { coins: 1 }), { kind: 'duel_buy', index: i }, ctxAt())).toContain('Thiếu Huy Hiệu');
    expect(mustFail(s, { kind: 'duel_buy', index: 9 }, ctxAt())).toContain('Không có món');
  });
  it('đủ mười tướng, đủ năm di vật thì chặn', () => {
    const s = inShop();
    const pool = duelWeekPool(runOf(s).week, ctxAt().content);
    const full = withRun(s, { coins: 50, up: Object.fromEntries(pool.slice(0, 10).map(id => [id, 0])), offer: [{ kind: 'hero', id: pool[11]! }, { kind: 'relic', id: duelRelicIds[9]! }], relics: duelRelicIds.slice(0, 5) });
    expect(mustFail(full, { kind: 'duel_buy', index: 0 }, ctxAt())).toContain('Hết chỗ');
    expect(mustFail(full, { kind: 'duel_buy', index: 1 }, ctxAt())).toContain('di vật');
  });
  it('khóa giữ món qua lần đổi hàng và qua trận sau, đổi hàng tốn 1', () => {
    const s = withRun(inShop(), { coins: 2 });
    const kept = runOf(s).offer[2]!;
    const locked = mustOk(s, { kind: 'duel_lock', index: 2 }, ctxAt()).state;
    const re = mustOk(locked, { kind: 'duel_reroll' }, ctxAt()).state;
    expect(runOf(re)).toMatchObject({ coins: 1, roll: 1, lock: 0 });
    expect(runOf(re).offer[0]).toEqual(kept);
    const f = fight(force(re, true), ctxAt());
    const after = mustOk(f.open, f.submit, ctxAt()).state;
    expect(runOf(after)).toMatchObject({ wins: 1, roll: 0 });
    expect(runOf(after).offer[0]).toEqual(kept);
    expect(runOf(mustOk(re, { kind: 'duel_lock', index: -1 }, ctxAt()).state).lock).toBe(-1);
    expect(mustFail(withRun(re, { coins: 0 }), { kind: 'duel_reroll' }, ctxAt())).toContain('Thiếu');
    expect(mustFail(re, { kind: 'duel_lock', index: 7 }, ctxAt())).toContain('khóa');
  });
  it('cho nghỉ lấy lại 1, không cho nghỉ người cuối; xếp đội sai thì chặn', () => {
    const s = inShop();
    const [a, b] = Object.keys(runOf(s).up) as [string, string];
    const sold = mustOk(s, { kind: 'duel_sell', heroId: a }, ctxAt()).state;
    expect(runOf(sold).coins).toBe(duelData.coins.start + 1);
    expect(runOf(sold).slots.some(x => x.h === a)).toBe(false);
    expect(mustFail(sold, { kind: 'duel_sell', heroId: a }, ctxAt())).toContain('Không có');
    expect(mustFail(withRun(s, { up: { [a]: 0 }, slots: [] }), { kind: 'duel_sell', heroId: a }, ctxAt())).toContain('ít nhất');
    expect(runOf(mustOk(s, { kind: 'duel_lineup', slots: [{ h: b, c: 4 }] }, ctxAt()).state).slots).toEqual([{ h: b, c: 4 }]);
    for (const slots of [[{ h: a, c: 1 }, { h: b, c: 1 }], [{ h: a, c: 9 }], [{ h: 'khong_co', c: 0 }], [{ h: a, c: 0 }, { h: a, c: 1 }]]) {
      mustFail(s, { kind: 'duel_lineup', slots }, ctxAt());
    }
  });
});

describe('đánh', () => {
  it('thắng thêm 6, thua thêm 4; hai bên định trước trận kế; nộp lại, mở sai trận thì chặn', () => {
    for (const win of [true, false]) {
      const s = force(inShop(), win);
      const f = fight(s, ctxAt());
      expect(f.log.winner).toBe(win ? 0 : 1);
      const r = mustOk(f.open, f.submit, ctxAt());
      expect(r.result.meta).toMatchObject({ win, over: false });
      expect(runOf(r.state)).toMatchObject({ wins: win ? 1 : 0, losses: win ? 0 : 1, coins: duelData.coins.start + (win ? 6 : 4), fight: null });
      expect(r.state.duel!.wins).toBe(win ? 1 : 0);
      mustFail(r.state, f.submit, ctxAt());
      mustFail(r.state, { kind: 'start_battle', spec: { mode: 'duel', key: duelFightKey(runOf(s)) } }, ctxAt());
    }
  });
  it('mở trận là chốt: vào lại vẫn seed đó, không mua bán được; bấm tay thì không nhận', () => {
    const s = force(inShop(), true);
    const f = fight(s, ctxAt(T0, 1));
    const again = fight(f.open, ctxAt(T0 + 1000, 99));
    expect(again.open.battle.session!.seed).toBe(f.open.battle.session!.seed);
    expect(mustFail(f.open, { kind: 'duel_reroll' }, ctxAt())).toContain('chốt');
    expect(mustFail(f.open, { kind: 'duel_lineup', slots: runOf(s).slots }, ctxAt())).toContain('chốt');
    const session = f.open.battle.session!;
    const hand = [{ kind: 'auto' as const, on: false, tick: 1 }];
    const log = simulateBattle({ ...battleInputFor(f.open, session, ctxAt().content), inputs: hand }, ctxAt().content.sim);
    expect(mustFail(f.open, { kind: 'submit_battle', battleId: session.id, inputs: hand, summary: battleSummary(log) }, ctxAt())).toContain('tự đánh');
  });
  it('đi trọn một lượt từ chọn gói tới 9 thắng: thưởng, ghi tuần, thành tựu', () => {
    let s = inShop();
    let last = mustOk(s, { kind: 'duel_reroll' }, ctxAt());
    for (let i = 0; i < 9; i++) {
      const f = fight(force(s, true), ctxAt());
      last = mustOk(f.open, f.submit, ctxAt());
      s = last.state;
    }
    expect(s.duel).toMatchObject({ run: null, wins: 9, perfect: 1, lost: 0, last: { wins: 9, losses: 0, perfect: true, practice: false } });
    expect(last.result.reward).toEqual([{ item: 'hc_cannao', qty: duelData.runMedals[9] }]);
    expect(last.result.events).toContainEqual({ type: 'duel_finished', n: 1, tags: { wins: 9, perfect: true } });
    expect(s.quests.achievements['a_duel']).toBe(1);
  });
  it('ba trận thua là hết lượt; lượt tập không thưởng, không ghi tuần', () => {
    for (const practice of [false, true]) {
      let s = inShop(ctxAt(), practice);
      for (const win of [true, false, false, false]) {
        const f = fight(force(s, win), ctxAt());
        s = mustOk(f.open, f.submit, ctxAt()).state;
      }
      expect(s.duel).toMatchObject({ run: null, wins: practice ? 0 : 1, perfect: 0, last: { wins: 1, losses: 3, practice } });
      expect(s.items['hc_cannao'] ?? 0).toBe(practice ? 0 : duelData.runMedals[1]);
    }
  });
  it('kết thúc lượt lúc trận còn mở thì trận đó không tính', () => {
    const f = fight(force(inShop(), true), ctxAt());
    const quit = mustOk(f.open, { kind: 'duel_quit' }, ctxAt()).state;
    const r = mustOk(quit, f.submit, ctxAt()).state;
    expect(r.duel).toEqual(quit.duel);
    expect(r.battle.session).toBeNull();
  });
});

describe('cùng mức cho mọi người', () => {
  it('hai tài khoản lệch lực chiến cùng seed: cùng gói, cùng quầy, cùng chỉ số trong trận', () => {
    const rich = at(400);
    const lvl = (s: PlayerState): PlayerState => ({ ...s, heroes: Object.fromEntries(Object.entries(s.heroes).map(([id, h]) => [id, { ...h, level: 240, star: 9 }])) });
    const play = (s: PlayerState) => {
      const a = mustOk(mustOk(s, { kind: 'duel_start' }, ctxAt()).state, { kind: 'duel_pick', index: 2 }, ctxAt()).state;
      const f = fight(a, ctxAt(T0, 3));
      return { run: runOf(a), input: battleInputFor(f.open, f.open.battle.session!, ctxAt().content), units: f.log.units };
    };
    expect(play(lvl(rich))).toEqual(play(at()));
  });
  it('di vật áp đúng bên cầm', () => {
    const pool = duelWeekPool('2026-12-21', ctxAt().content);
    const t = (relics: string[]): DuelTeam => ({ ...strong(pool, relics) });
    const content = ctxAt().content;
    const mine = duelBattleInput(t(['nuoc_tang_luc']), t([]), 1, content);
    // Nộ đầu trận có sẵn 15, di vật cộng thêm theo hệ số riêng của chế độ.
    const rage = 15 + duelRelics.relics.find(r => r.id === 'nuoc_tang_luc')!.rage!;
    expect(mine.left.units.every(u => u.rage === rage)).toBe(true);
    expect(mine.right.units.every(u => u.rage === undefined)).toBe(true);
    const foe = duelBattleInput(t([]), t(['thuong_tet', 'dieu_hoa_hong']), 1, content);
    expect(foe.right.units[0]!.bonus!.length).toBe(foe.left.units[0]!.bonus!.length + 1);
    expect(foe.modifiers!.at(-1)).toMatchObject({ kind: 'stat', side: 0, stat: 'atk' });
  });
});

describe('đối thủ người thật', () => {
  const ghost = (over: Partial<DuelFoe> = {}): DuelFoe => ({ name: 'Người Thật', playerId: 'p9', avatar: 'lu_bo', slots: [{ h: 'lu_bo', c: 1 }], up: { lu_bo: 9 }, relics: ['com_hop', 'com_hop', 'bang_ca_nhan'], ...over });
  it('dùng ảnh chụp server đưa, dọn bậc sao và di vật; lượt tập, ảnh hỏng, người đã gặp thì đội dựng sẵn', () => {
    const r = runOf(inShop(ctxAt(T0, 7, { duel: { ghost: ghost() } })));
    expect(r.foe).toEqual({ name: 'Người Thật', playerId: 'p9', avatar: 'lu_bo', slots: [{ h: 'lu_bo', c: 1 }], up: { lu_bo: 4 }, relics: ['com_hop'] });
    expect(r.met).toEqual(['p9']);
    expect(runOf(inShop(ctxAt(T0, 7, { duel: { ghost: ghost() } }), true)).foe!.playerId).toBeUndefined();
    expect(runOf(inShop(ctxAt(T0, 7, { duel: { ghost: ghost({ slots: [{ h: 'khong_co', c: 1 }] }) } }))).foe!.playerId).toBeUndefined();
    const s = force(inShop(ctxAt(T0, 7, { duel: { ghost: ghost() } })), true);
    const f = fight(s, ctxAt());
    expect(runOf(mustOk(f.open, f.submit, ctxAt(T0, 7, { duel: { ghost: ghost() } })).state).foe!.playerId).toBeUndefined();
  });
});

describe('mốc tuần', () => {
  it('nhận khi đủ, một lần; sang tuần về 0 mà lượt đang chơi còn nguyên', () => {
    const s0 = inShop();
    const s = { ...s0, duel: { ...s0.duel!, wins: 9 } };
    expect(mustFail(s, { kind: 'duel_claim', index: 2 }, ctxAt())).toContain('Chưa đủ');
    const r = mustOk(s, { kind: 'duel_claim', index: 1 }, ctxAt());
    expect(r.result.reward).toEqual(duelData.milestones[1]!.reward);
    expect(mustFail(r.state, { kind: 'duel_claim', index: 1 }, ctxAt())).toContain('rồi');
    mustFail(r.state, { kind: 'duel_claim', index: 9 }, ctxAt());
    const v = duelView(r.state, { now: T0 + 7 * DAY, content: ctxAt().content });
    expect(v).toMatchObject({ weekWins: 0, week: '2026-12-28' });
    expect(v.milestones.every(m => !m.claimed && !m.ready)).toBe(true);
    expect(v.run).toEqual(runOf(s0));
    expect(v.pool).not.toEqual(duelWeekPool('2026-12-21', ctxAt().content));
  });
  it('kim cương mốc tuần nhỏ hơn thưởng mốc Hoạt Động tuần (300), phần còn lại không có vật phẩm sức mạnh', () => {
    const all = duelData.milestones.flatMap(m => m.reward);
    expect(all.filter(r => r.item === 'kimcuong').reduce((a, r) => a + r.qty, 0)).toBeLessThanOrEqual(150);
    expect([...new Set(all.map(r => r.item))].sort()).toEqual(['hc_cannao', 'kimcuong', 'meme_ticket']);
    expect(itemOrder).toContain('hc_cannao');
  });
});

describe('save và quyền', () => {
  it('nạp lại giữ nguyên lượt đang chơi, kể cả trận đã chốt', () => {
    const s = fight(force(inShop(), true), ctxAt()).open;
    expect(migrate(JSON.parse(JSON.stringify(s)), T0).duel).toEqual(s.duel);
    expect(migrate(JSON.parse(JSON.stringify(opened())), T0).duel).toEqual(opened().duel);
  });
  it('nhánh hỏng thì dọn, không ném lỗi', () => {
    const s = inShop();
    const load = (duel: unknown) => migrate({ ...JSON.parse(JSON.stringify(s)), duel }, T0).duel;
    expect(load(5)).toBeUndefined();
    expect(load({ week: 3, wins: -4, run: { seed: 'x' }, last: 1, claimed: [0, 77] })).toEqual({ week: '', wins: 0, perfect: 0, lost: 0, claimed: [0], run: null, last: null });
    const bad = load({ ...s.duel, run: { ...runOf(s), wins: 99, up: { ...runOf(s).up, khong_co: 3 }, relics: ['la', 'com_hop'], lock: 44 } })!;
    expect(bad.run).toMatchObject({ wins: 8, relics: ['com_hop'], lock: -1 });
    expect(bad.run!.up['khong_co']).toBeUndefined();
  });
  it('mua, khóa, đổi hàng, xếp đội chạy trước ở client; mở lượt, chọn gói chờ server; dev_duel chỉ ở bản dev', () => {
    for (const k of ['duel_buy', 'duel_lock', 'duel_reroll', 'duel_sell', 'duel_lineup'] as const) expect(serverResolved(k), k).toBe(false);
    for (const k of ['duel_start', 'duel_pick'] as const) expect(serverResolved(k), k).toBe(true);
    mustFail(inShop(), { kind: 'dev_duel', wins: 8 }, { ...ctxAt(), dev: false });
    expect(runOf(mustOk(inShop(), { kind: 'dev_duel', wins: 8, coins: 60 }, ctxAt()).state)).toMatchObject({ wins: 8, coins: 60 });
  });
});
