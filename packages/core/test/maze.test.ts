// Mê Cung: lượt tuần, đi ô, suối, rương, di vật, trại lính, thương nhân, trận giữ máu và nộ (server chạy lại
// qua JSON ra cùng kết quả), thua kết thúc lượt, sang tầng, Quét Nhanh, bỏ lượt, mượn tướng trong Mê Cung, migrate.
import { describe, expect, it } from 'vitest';
import { mazeData, mazeFloor, mazeRelicEffects, mazeRelics, mazeSweepReward, MOCK_FRIEND_PREFIX } from '@nxt/data';
import type { MazeNode, MazeNodeKind } from '@nxt/data';
import { HP_SCALE, simulateBattle, unitStats } from '@nxt/sim';
import type { BattleLog } from '@nxt/sim';
import {
  battleInputFor, battleStats, makeCtx, mazeFighters, mazePower, mazeReachable, mazeSeed, mazeView, mazeWeek, migrate, mockBorrowOffers,
  STATE_VERSION
} from '../src';
import type { BattleSummary, Command, Ctx, MazeState, PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, run, setup } from './helpers';

const { state: base, ctx } = setup();
const c = ctx.content;
const d = mazeData;
const DAY_MS = 24 * 3_600_000;
const COIN = d.currency;
const move = (node: string): Command => ({ kind: 'maze_move', node });
const pick = (index: number): Command => ({ kind: 'maze_pick', index });
const summaryOf = (log: BattleLog): BattleSummary => ({ winner: log.winner, duration: log.duration, ...battleStats(log) });

/** Đã mở Mê Cung (qua ải 65), đội chiến dịch cấp lv. */
function opened(lv = 60): PlayerState {
  const heroes = { ...base.heroes };
  for (const id of Object.keys(heroes)) heroes[id] = { ...heroes[id]!, level: lv };
  return { ...base, heroes, campaign: { ...base.campaign, cleared: 80 } };
}

/** State đã mở lượt tuần NOW (bước vào một ô hàng đầu rồi đặt lại vị trí theo over). */
function inRun(over: Partial<MazeState> = {}, s0 = opened()): PlayerState {
  const first = mazeView(s0, NOW, c).map.find(n => n.state === 'open')!.id;
  const s = mustOk(s0, move(first), ctx).state;
  return { ...s, maze: { ...s.maze!, at: '', visited: [], ...over } };
}

/** Seed đầu tiên (từ 1) có ô tầng floor thỏa pred; trả seed và ô. */
function findNode(pred: (n: MazeNode, all: MazeNode[]) => boolean, floor = 0): { seed: number; node: MazeNode; nodes: MazeNode[] } {
  for (let seed = 1; seed < 5000; seed++) {
    const nodes = mazeFloor(seed, floor).nodes;
    const node = nodes.find(n => pred(n, nodes));
    if (node) return { seed, node, nodes };
  }
  throw new Error('Không tìm được bản đồ hợp');
}
/** Ô cha (có next tới ô kind) để đứng sẵn rồi đi vào ô kind. */
function parentOf(kind: MazeNodeKind, floor = 0) {
  const f = findNode((n, all) => n.next.some(id => all.find(x => x.id === id)?.kind === kind), floor);
  const child = f.nodes.find(x => f.node.next.includes(x.id) && x.kind === kind)!;
  return { seed: f.seed, parent: f.node, child };
}

/** Mở trận ở ô đang đứng, client dựng trận từ state qua JSON (như mạng), nộp lên state gốc. */
function fight(s: PlayerState, node: string, cx: Ctx = ctx, borrow?: { ownerId: string; heroId: string; cell: number }) {
  const started = mustOk(s, { kind: 'start_battle', spec: { mode: 'maze', node, ...(borrow ? { borrow } : {}) } }, cx);
  const session = started.state.battle.session!;
  const client = migrate(JSON.parse(JSON.stringify(started.state)), NOW);
  expect(client.battle.session).toEqual(session);
  expect(client.maze).toEqual(started.state.maze);
  const input = battleInputFor(client, client.battle.session!, c);
  const log = simulateBattle(JSON.parse(JSON.stringify(input)), c.sim);
  const submit: Command = { kind: 'submit_battle', battleId: session.id, inputs: log.inputs, summary: summaryOf(log) };
  const server = mustOk(started.state, submit, { ...cx, now: cx.now + 60_000 });
  const offline = mustOk(client, submit, { ...cx, now: cx.now + 60_000 });
  expect(server.result.meta!['rejected']).toBeUndefined();
  expect(offline.state.maze).toEqual(server.state.maze);
  return { started, input, log, r: server };
}

describe('lượt tuần', () => {
  it('chưa mở tính năng thì từ chối', () => {
    const s = { ...opened(), campaign: { ...base.campaign, cleared: 10 } };
    expect(mustFail(s, move('0-0-0'), ctx)).toMatch(/Mê Cung/);
  });

  it('lệnh đầu tiên của tuần mở lượt: seed theo save và tuần, power 5 tướng mạnh nhất, đội chiến dịch đầy máu nộ 0', () => {
    const s = opened();
    const v = mazeView(s, NOW, c);
    expect(v.started).toBe(false);
    const first = v.map.find(n => n.state === 'open')!;
    const r = mustOk(s, move(first.id), ctx);
    const m = r.state.maze!;
    expect(r.result.meta).toMatchObject({ opened: true, week: mazeWeek(NOW, c) });
    expect(m.week).toBe(mazeWeek(NOW, c));
    expect(m.seed).toBe(mazeSeed(s, m.week));
    expect(m.power).toBe(mazePower(s, c));
    expect(m.power).toBeGreaterThan(0);
    expect(Object.keys(m.team).sort()).toEqual(s.lineups.campaign.map(x => x.heroId).sort());
    for (const t of Object.values(m.team)) expect(t).toEqual({ hp: 1, rage: 0 });
    expect(m.at).toBe(first.id);
    // Cùng tuần, cùng save là cùng bản đồ.
    expect(mazeFloor(m.seed, 0)).toEqual(mazeFloor(mazeSeed(s, m.week), 0));
  });

  it('sang tuần mới: lượt mới, cleared tuần trước thành best; bỏ một tuần thì best về 0', () => {
    const s = inRun({ cleared: 2, floor: 2 });
    const next = NOW + DAY_MS;
    expect(mazeWeek(next, c)).not.toBe(s.maze!.week);
    const cx = makeCtx(next, 42);
    const v = mazeView(s, next, c);
    expect(v.started).toBe(false);
    expect(v.best).toBe(2);
    const r = mustOk(s, move(v.map.find(n => n.state === 'open')!.id), cx);
    expect(r.state.maze).toMatchObject({ week: mazeWeek(next, c), floor: 0, cleared: 0, best: 2, relics: [], mercs: [] });
    expect(r.state.maze!.seed).not.toBe(s.maze!.seed);
    const later = NOW + 8 * DAY_MS;
    expect(mazeView(s, later, c).best).toBe(0);
  });

  it('đội Mê Cung trống thì không mở lượt', () => {
    const s = { ...opened(), lineups: { ...opened().lineups, campaign: [] } };
    expect(mustFail(s, move('0-0-0'), ctx)).toMatch(/trống/);
  });
});

describe('maze_move', () => {
  it('chỉ đi tới ô hàng đầu khi chưa vào, rồi ô nối; ô trận chưa thắng thì không đi tiếp', () => {
    const s = opened();
    const nodes = mazeFloor(mazeSeed(s, mazeWeek(NOW, c)), 0).nodes;
    const row0 = nodes.filter(n => n.row === 0);
    const deep = nodes.find(n => n.row > 1)!;
    expect(mustFail(s, move(deep.id), ctx)).toMatch(/Không đi tới/);
    expect(mustFail(s, move('9-0-0'), ctx)).toMatch(/Không đi tới/);
    const a = mustOk(s, move(row0[0]!.id), ctx).state;
    expect(a.maze!.at).toBe(row0[0]!.id);
    expect(row0[0]!.kind).toBe('battle');
    expect(mazeReachable(a.maze!)).toEqual([]);
    expect(mustFail(a, move(row0[0]!.next[0]!), ctx)).toMatch(/thắng trận/);
    expect(mazeView(a, NOW, c).fight).toBe(row0[0]!.id);
  });

  it('suối: tướng sống hồi springHeal máu, tướng ngã hồi sinh, nộ giữ', () => {
    const { seed, parent, child } = parentOf('spring');
    const s0 = inRun();
    const keys = Object.keys(s0.maze!.team);
    const team = { ...s0.maze!.team, [keys[0]!]: { hp: 0.3, rage: 40 }, [keys[1]!]: { hp: 0, rage: 0 }, [keys[2]!]: { hp: 0.9, rage: 10 } };
    const s = { ...s0, maze: { ...s0.maze!, seed, at: parent.id, visited: [parent.id], team } };
    const m = mustOk(s, move(child.id), ctx).state.maze!;
    expect(m.team[keys[0]!]).toEqual({ hp: 0.3 + d.springHeal, rage: 40 });
    expect(m.team[keys[1]!]).toEqual({ hp: d.reviveAtSpring ? d.springHeal : 0, rage: 0 });
    expect(m.team[keys[2]!]!.hp).toBe(1);
    expect(m.visited).toContain(child.id);
    expect(m.at).toBe(child.id);
  });

  it('rương: nhận thưởng tầng, vào visited', () => {
    const { seed, parent, child } = parentOf('chest');
    const s0 = inRun();
    const s = { ...s0, maze: { ...s0.maze!, seed, at: parent.id, visited: [parent.id] } };
    const r = mustOk(s, move(child.id), ctx);
    expect(r.result.reward.length).toBeGreaterThan(0);
    for (const x of r.result.reward) expect(r.state.items[x.item]).toBe((s.items[x.item] ?? 0) + x.qty);
    expect(r.state.maze!.visited).toContain(child.id);
  });
});

describe('di vật', () => {
  it('ô di vật mời chọn, nhận cộng dồn, áp bonus vào trận, đủ relicMax thì không mời nữa; -1 bỏ qua', () => {
    const { seed, parent, child } = parentOf('relic');
    const s0 = inRun();
    const s = { ...s0, maze: { ...s0.maze!, seed, at: parent.id, visited: [parent.id] } };
    const a = mustOk(s, move(child.id), ctx).state;
    const offer = a.maze!.offer!;
    expect(offer.kind).toBe('relic');
    expect(offer.ids.length).toBe(d.relicPicks);
    // Còn offer thì không đi tiếp.
    expect(mustFail(a, move(child.next[0]!), ctx)).toMatch(/lựa chọn/);
    expect(mustFail(a, pick(offer.ids.length), ctx)).toMatch(/không hợp lệ/);
    const b = mustOk(a, pick(1), ctx).state;
    expect(b.maze!.relics).toEqual([offer.ids[1]]);
    expect(b.maze!.offer).toBeNull();
    expect(mustFail(b, pick(0), ctx)).toMatch(/Không có lựa chọn/);
    // Cộng dồn: hai di vật cộng chỉ số của cả hai vào UnitInput.
    const two = mazeRelics.filter(r => r.bonus?.length && !r.role && !r.faction).slice(0, 2).map(r => r.id);
    const st = { ...s, maze: { ...s.maze!, relics: two } };
    const f = mazeFighters(st, st.maze!, c);
    const fx = mazeRelicEffects(two, f.map(x => x.heroId));
    for (const x of f) expect(x.unit.bonus).toEqual(expect.arrayContaining(fx.bonus[x.heroId]!));
    // Bỏ qua.
    expect(mustOk(a, pick(-1), ctx).state.maze).toMatchObject({ relics: [], offer: null });
    // Trần relicMax: ô di vật không mời nữa.
    const full = mazeRelics.slice(0, d.relicMax).map(r => r.id);
    const sf = { ...s, maze: { ...s.maze!, relics: full } };
    const r = mustOk(sf, move(child.id), ctx);
    expect(r.state.maze!.offer).toBeNull();
    expect(r.result.meta!['empty']).toBe(true);
    // Offer cũ còn lại khi đã đủ thì nhận bị từ chối.
    const sx = { ...a, maze: { ...a.maze!, relics: full.filter(id => !offer.ids.includes(id)).slice(0, d.relicMax) } };
    if (sx.maze!.relics.length >= d.relicMax) expect(mustFail(sx, pick(0), ctx)).toMatch(/đủ/);
  });
});

describe('trại lính và thương nhân', () => {
  it('thuê lính: vào mercs và team đầy máu, vào trận ở ô trống, tối đa mercMax', () => {
    const { seed, parent, child } = parentOf('camp');
    const s0 = inRun();
    // Bỏ bớt 2 tướng khỏi đội để lính có chỗ.
    const lineup = s0.lineups.campaign.slice(0, 3);
    const s = { ...s0, lineups: { ...s0.lineups, campaign: lineup }, maze: { ...s0.maze!, seed, at: parent.id, visited: [parent.id] } };
    const a = mustOk(s, move(child.id), ctx).state;
    const offer = a.maze!.offer!;
    expect(offer.kind).toBe('camp');
    expect(offer.ids.length).toBe(d.campPicks);
    for (const id of offer.ids) expect(s.maze!.team[id]).toBeUndefined();
    const b = mustOk(a, pick(0), ctx).state;
    const hero = offer.ids[0]!;
    expect(b.maze!.mercs.map(x => x.heroId)).toEqual([hero]);
    expect(b.maze!.team[hero]).toEqual({ hp: 1, rage: 0 });
    const f = mazeFighters(b, b.maze!, c);
    expect(f.map(x => x.heroId)).toContain(hero);
    expect(new Set(f.map(x => x.cell)).size).toBe(f.length);
    expect(f.length).toBe(4);
    // Đủ mercMax thì trại không mời.
    const mercs = Array.from({ length: d.mercMax }, (_, i) => ({ heroId: `x${i}`, unit: { heroId: `x${i}`, cell: 0, level: 1 } }));
    const sf = { ...s, maze: { ...s.maze!, mercs } };
    expect(mustOk(sf, move(child.id), ctx).state.maze!.offer).toBeNull();
  });

  it('thương nhân: mua bằng xu, offer còn mở với món còn lại, thiếu xu thì từ chối', () => {
    const { seed, parent, child } = parentOf('merchant');
    const s0 = inRun();
    const s = { ...s0, maze: { ...s0.maze!, seed, at: parent.id, visited: [parent.id] } };
    const a = mustOk(s, move(child.id), ctx).state;
    const offer = a.maze!.offer!;
    expect(offer.kind).toBe('merchant');
    expect(offer.ids[0]).toBe('heal');
    expect(mustFail(a, pick(0), ctx)).toMatch(/Không đủ xu/);
    const rich = { ...a, items: { ...a.items, [COIN]: 1000 } };
    const relicIdx = offer.ids.findIndex(g => g.startsWith('relic:'));
    const b = mustOk(rich, pick(relicIdx), ctx);
    const price = mazeView(rich, NOW, c).offer!.prices![relicIdx]!;
    expect(b.state.items[COIN]).toBe(1000 - price);
    expect(b.state.maze!.relics).toEqual([offer.ids[relicIdx]!.slice(6)]);
    expect(b.state.maze!.offer!.ids).toEqual(offer.ids.filter((_, i) => i !== relicIdx));
    expectNoNegative(b.state);
    expect(mustOk(b.state, pick(-1), ctx).state.maze!.offer).toBeNull();
  });
});

describe('trận Mê Cung', () => {
  it('máu và nộ giữ vào trận, ghi lại sau trận thắng (server chạy lại qua JSON ra cùng máu, nộ)', () => {
    const s0 = inRun({ power: 2000 });
    const first = mazeReachable(s0.maze!)[0]!;
    const keys = Object.keys(s0.maze!.team);
    const team = { ...s0.maze!.team, [keys[0]!]: { hp: 0.5, rage: 60 }, [keys[1]!]: { hp: 0, rage: 0 } };
    const s1 = mustOk({ ...s0, maze: { ...s0.maze!, team } }, move(first), ctx).state;
    const { input, log, r } = fight(s1, first);
    const left = input.left.units;
    expect(left.some(u => u.heroId === keys[1])).toBe(false);
    const u0 = left.find(u => u.heroId === keys[0])!;
    const max0 = Math.round(unitStats(u0, left, c.sim).hp * HP_SCALE);
    expect(u0.hp).toBe(Math.round(max0 * 0.5));
    expect(u0.rage).toBe(60);
    expect(log.units.find(u => u.uid === `L${u0.cell}`)!.rage).toBe(60);
    expect(log.winner).toBe(0);
    const m = r.state.maze!;
    expect(m.visited).toContain(first);
    for (const u of left) {
      const uid = `L${u.cell}`;
      const snap = log.units.find(x => x.uid === uid)!;
      const hp = log.finalHp[uid]!;
      expect(m.team[u.heroId]!.hp).toBeCloseTo(hp <= 0 ? 0 : hp / snap.maxHp, 3);
      expect(m.team[u.heroId]!.rage).toBe(hp > 0 ? Math.round(log.finalRage![uid]!) : 0);
    }
    expect(m.team[keys[1]!]).toEqual({ hp: 0, rage: 0 });
    expect(r.result.reward.length).toBeGreaterThan(0);
    expect(r.state.items[COIN]).toBeGreaterThan(s1.items[COIN] ?? 0);
    // Đi tiếp được sau khi thắng.
    expect(mazeReachable(m).length).toBeGreaterThan(0);
  });

  it('mở trận sai ô hay ô đã thắng thì từ chối', () => {
    const s0 = inRun({ power: 2000 });
    const first = mazeReachable(s0.maze!)[0]!;
    expect(mustFail(s0, { kind: 'start_battle', spec: { mode: 'maze', node: first } }, ctx)).toMatch(/Đang đứng/);
    const s1 = mustOk(s0, move(first), ctx).state;
    const done = fight(s1, first).r.state;
    expect(mustFail(done, { kind: 'start_battle', spec: { mode: 'maze', node: first } }, ctx)).toMatch(/không có trận chờ/);
  });

  it('thua: người ra trận ngã, ô vẫn chờ; không còn ai sống thì lượt kết thúc', () => {
    const s0 = inRun({ power: 5e7 });
    const first = mazeReachable(s0.maze!)[0]!;
    const s1 = mustOk(s0, move(first), ctx).state;
    const { log, r } = fight(s1, first);
    expect(log.winner).toBe(1);
    const m = r.state.maze!;
    for (const t of Object.values(m.team)) expect(t).toEqual({ hp: 0, rage: 0 });
    expect(m.ended).toBe(true);
    expect(r.result.meta!['ended']).toBe(true);
    expect(m.visited).not.toContain(first);
    expect(r.result.reward).toEqual([]);
    expect(mustFail(r.state, move(first), ctx)).toMatch(/kết thúc/);
    expect(mustFail(r.state, { kind: 'start_battle', spec: { mode: 'maze', node: first } }, ctx)).toMatch(/kết thúc/);
    expect(mazeView(r.state, NOW, c).status).toBe('lost');
  });

  it('thắng boss sang tầng kế (at rỗng, cleared tăng, mời di vật); qua tầng cuối thì cleared = floors', () => {
    const last = d.floors - 1;
    const boss = mazeFloor(1, last).nodes.find(n => n.kind === 'boss')!;
    const s0 = inRun({ power: 2000 });
    const s = { ...s0, maze: { ...s0.maze!, seed: 1, floor: last, at: boss.id, cleared: last } };
    const { r } = fight(s, boss.id);
    const m = r.state.maze!;
    expect(m.floor).toBe(d.floors);
    expect(m.cleared).toBe(d.floors);
    expect(m.at).toBe('');
    expect(m.offer?.kind).toBe('relic');
    expect(mazeView(r.state, NOW, c).status).toBe('offer');
    const after = mustOk(r.state, pick(0), ctx).state;
    expect(mazeView(after, NOW, c).status).toBe('cleared');
    expect(mustFail(after, move('0-0-0'), ctx)).toMatch(/qua hết/);
    // Tầng 0: sang tầng 1, đi được hàng đầu tầng 1.
    const boss0 = mazeFloor(1, 0).nodes.find(n => n.kind === 'boss')!;
    const s2 = { ...s0, maze: { ...s0.maze!, seed: 1, floor: 0, at: boss0.id } };
    const m2 = mustOk(fight(s2, boss0.id).r.state, pick(-1), ctx).state.maze!;
    expect(m2).toMatchObject({ floor: 1, at: '', cleared: 1 });
    expect(mazeReachable(m2).every(id => id.startsWith('1-0-'))).toBe(true);
  });
});

describe('mượn tướng trong Mê Cung', () => {
  it('bạn giả offline: thay người ở ô, trừ lượt ngày, lần hai trong ngày bị từ chối; tướng mượn không vào team', () => {
    const s0 = inRun({ power: 2000 });
    const first = mazeReachable(s0.maze!)[0]!;
    const s1 = mustOk(s0, move(first), ctx).state;
    const inTeam = new Set(Object.keys(s1.maze!.team));
    const offer = mockBorrowOffers(s1, NOW).find(o => !inTeam.has(o.helper.heroId))!;
    const cell = s1.lineups.campaign[0]!.cell;
    const borrow = { ownerId: offer.ownerId, heroId: offer.helper.heroId, cell };
    expect(borrow.ownerId.startsWith(MOCK_FRIEND_PREFIX)).toBe(true);
    const { started, input, r } = fight(s1, first, ctx, borrow);
    expect(started.state.battle.session!.borrowed).toMatchObject({ heroId: borrow.heroId, cell });
    expect(started.state.friends!.borrowed).toBe(1);
    expect(started.result.meta).toMatchObject({ borrowOwner: borrow.ownerId, borrowHero: borrow.heroId, borrowMock: true });
    expect(input.left.units.find(u => u.cell === cell)!.heroId).toBe(borrow.heroId);
    expect(r.state.maze!.team[borrow.heroId]).toBeUndefined();
    // Người bị thay ở ô đó không ra trận nên máu giữ nguyên.
    const replaced = s1.lineups.campaign[0]!.heroId;
    expect(r.state.maze!.team[replaced]).toEqual(s1.maze!.team[replaced]);
    // Lần hai trong ngày.
    const s2 = { ...r.state, maze: { ...r.state.maze!, at: first, visited: [] } };
    expect(mustFail(s2, { kind: 'start_battle', spec: { mode: 'maze', node: first, borrow } }, ctx)).toMatch(/đủ 1 lần/);
  });

  it('server: lấy tướng từ ext.friends.borrow, sai chủ thì từ chối; tướng mượn trùng người trong đội thì từ chối', () => {
    const s0 = inRun({ power: 2000 });
    const first = mazeReachable(s0.maze!)[0]!;
    const s1 = mustOk(s0, move(first), ctx).state;
    const outside = Object.keys(c.sim.heroes).find(id => !(id in s1.maze!.team) && !c.sim.heroes[id]!.monster)!;
    const unit = { heroId: outside, cell: 0, level: 60, star: 5 };
    const cell0 = s1.lineups.campaign[0]!.cell;
    const borrow = { ownerId: 'p_real', heroId: outside, cell: cell0 };
    const srv = (b: unknown): Ctx => ({ ...makeCtx(NOW, 9), ext: { friends: { borrow: b as never } } });
    expect(mustFail(s1, { kind: 'start_battle', spec: { mode: 'maze', node: first, borrow } }, srv(null))).toMatch(/Không mượn được/);
    expect(mustFail(s1, { kind: 'start_battle', spec: { mode: 'maze', node: first, borrow } }, srv({ ...borrow, ownerId: 'p_khac', ownerName: 'A', unit })))
      .toMatch(/Không mượn được/);
    const okr = mustOk(s1, { kind: 'start_battle', spec: { mode: 'maze', node: first, borrow } }, srv({ ...borrow, ownerName: 'A', unit }));
    expect(okr.state.battle.session!.borrowed).toMatchObject({ ownerId: 'p_real', ownerName: 'A', heroId: outside, cell: cell0 });
    expect(okr.result.meta!['borrowMock']).toBeUndefined();
    // Ô trống mà đội đã đủ người thì từ chối.
    const empty = [0, 1, 2, 3, 4, 5, 6, 7, 8].find(x => !s1.lineups.campaign.some(y => y.cell === x))!;
    expect(mustFail(s1, { kind: 'start_battle', spec: { mode: 'maze', node: first, borrow: { ...borrow, cell: empty } } }, srv({ ...borrow, cell: empty, ownerName: 'A', unit })))
      .toMatch(/đủ 5/);
    const dup = s1.lineups.campaign[1]!;
    const other = s1.lineups.campaign[0]!.cell;
    const bad = { ownerId: 'p_real', heroId: dup.heroId, cell: other };
    expect(mustFail(s1, { kind: 'start_battle', spec: { mode: 'maze', node: first, borrow: bad } }, srv({ ...bad, ownerName: 'A', unit: { ...unit, heroId: dup.heroId } })))
      .toMatch(/trùng/);
  });
});

describe('Quét Nhanh và bỏ lượt', () => {
  const prevWeek = (cleared: number, s0 = opened()): PlayerState => {
    // Quét Nhanh mở ở VIP 2 (sweep.json).
    const s = inRun({ cleared, floor: cleared }, { ...s0, items: { ...s0.items, vip_exp: 100 } });
    return s;
  };
  const next = NOW + DAY_MS;
  const cx = makeCtx(next, 42);

  it('tuần trước qua hết thì quét một lần: thưởng sweep.rate theo tầng, lượt tuần này kết thúc, tuần sau quét tiếp được', () => {
    const s = prevWeek(d.floors);
    expect(mazeView(s, next, c).canSweep).toBe(true);
    const r = mustOk(s, { kind: 'maze_sweep' }, cx);
    expect(r.result.reward).toEqual(mazeSweepReward(d.floors));
    for (const x of r.result.reward) expect(r.state.items[x.item]).toBe((s.items[x.item] ?? 0) + x.qty);
    expect(r.state.maze).toMatchObject({ swept: true, ended: true, cleared: d.floors, best: d.floors });
    expect(mustFail(r.state, { kind: 'maze_sweep' }, cx)).toMatch(/đã Quét/);
    expect(mazeView(r.state, next, c).status).toBe('swept');
    // Tuần sau nữa vẫn quét được (cleared của tuần quét là floors).
    const later = next + 7 * DAY_MS;
    expect(mazeView(r.state, later, c).canSweep).toBe(true);
  });

  it('tuần trước chưa qua hết hay tuần này đã vào thì không quét', () => {
    expect(mustFail(prevWeek(d.floors - 1), { kind: 'maze_sweep' }, cx)).toMatch(/chưa qua hết/);
    const s = prevWeek(d.floors);
    const v = mazeView(s, next, c);
    const entered = mustOk(s, move(v.map.find(n => n.state === 'open')!.id), cx).state;
    expect(mustFail(entered, { kind: 'maze_sweep' }, cx)).toMatch(/đã vào/);
  });

  it('bỏ lượt: lượt kết thúc, không đi tiếp, lần hai bị từ chối', () => {
    const s = inRun();
    const r = mustOk(s, { kind: 'maze_abandon' }, ctx);
    expect(r.state.maze!.ended).toBe(true);
    expect(mustFail(r.state, move(mazeReachable(s.maze!)[0]!), ctx)).toMatch(/kết thúc/);
    expect(mustFail(r.state, { kind: 'maze_abandon' }, ctx)).toMatch(/kết thúc/);
    expect(mazeView(r.state, NOW, c).status).toBe('ended');
  });
});

describe('mazeView', () => {
  it('trạng thái ô, đội, đồng hồ reset', () => {
    const s0 = inRun();
    const first = mazeReachable(s0.maze!)[0]!;
    const v0 = mazeView(s0, NOW, c);
    expect(v0.started).toBe(true);
    expect(v0.status).toBe('running');
    expect(v0.map.filter(n => n.state === 'open').map(n => n.id)).toEqual(mazeReachable(s0.maze!));
    expect(v0.team.length).toBe(Object.keys(s0.maze!.team).length);
    expect(v0.msLeft).toBeGreaterThan(0);
    expect(v0.msLeft).toBeLessThanOrEqual(7 * DAY_MS);
    expect(mazeWeek(v0.resetAt, c)).not.toBe(v0.week);
    expect(mazeWeek(v0.resetAt - 1, c)).toBe(v0.week);
    const s1 = mustOk(s0, move(first), ctx).state;
    const v1 = mazeView(s1, NOW, c);
    expect(v1.status).toBe('fight');
    expect(v1.map.find(n => n.id === first)!.state).toBe('here');
    expect(v1.map.every(n => n.state !== 'open')).toBe(true);
    // Chưa mở tính năng.
    expect(mazeView({ ...s0, campaign: { ...s0.campaign, cleared: 1 } }, NOW, c).status).toBe('locked');
  });
});

describe('migrate Mê Cung', () => {
  it('save thiếu maze thì vẫn thiếu, không đổi STATE_VERSION', () => {
    const raw = JSON.parse(JSON.stringify(opened())) as Record<string, unknown>;
    delete raw['maze'];
    const s = migrate(raw, NOW);
    expect(s.maze).toBeUndefined();
    expect(s.v).toBe(STATE_VERSION);
  });

  it('lượt đúng dạng giữ nguyên, phiên trận maze (cả tướng mượn) giữ; hỏng thì bỏ, trường lạ kẹp', () => {
    const s0 = inRun({ power: 2000 });
    const first = mazeReachable(s0.maze!)[0]!;
    const s1 = mustOk(s0, move(first), ctx).state;
    const inTeam = new Set(Object.keys(s1.maze!.team));
    const offer = mockBorrowOffers(s1, NOW).find(o => !inTeam.has(o.helper.heroId))!;
    const st = mustOk(s1, { kind: 'start_battle', spec: { mode: 'maze', node: first, borrow: { ownerId: offer.ownerId, heroId: offer.helper.heroId, cell: s1.lineups.campaign[0]!.cell } } }, ctx).state;
    const back = migrate(JSON.parse(JSON.stringify(st)), NOW);
    expect(back.maze).toEqual(st.maze);
    expect(back.battle.session).toEqual(st.battle.session);
    expect(migrate({ ...JSON.parse(JSON.stringify(st)), maze: { week: 'x' } }, NOW).maze).toBeUndefined();
    const k = Object.keys(st.maze!.team)[0]!;
    const weird = JSON.parse(JSON.stringify(st));
    weird.maze.team[k] = { hp: 5, rage: 900 };
    weird.maze.team['khong_co'] = { hp: 1, rage: 0 };
    weird.maze.offer = { node: 'a', kind: 'xx', ids: ['b'] };
    weird.maze.cleared = -3;
    const m = migrate(weird, NOW).maze!;
    expect(m.team[k]).toEqual({ hp: 1, rage: 100 });
    expect(m.team['khong_co']).toBeUndefined();
    expect(m.offer).toBeNull();
    expect(m.cleared).toBe(0);
  });
});
