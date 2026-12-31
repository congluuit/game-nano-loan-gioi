// Mê Cung mở rộng: lượt cũ chơi tiếp, lượt mùa bốn tầng, ô Sự Kiện Chữ, Thanh Thám Hiểm, dọn save.
import { describe, expect, it } from 'vitest';
import { mazeData, mazeDataFor, mazeEventAt, mazeEventById, mazeFloor, mazeSeasonAt, mazeSeasonData, MOCK_FRIEND_PREFIX } from '@nxt/data';
import type { MazeNode, MazeNodeKind } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import {
  apply, battleInputFor, battleStats, makeCtx, mazeReachable, mazeView, mazeWeek, migrate, mockBorrowOffers, serverResolved
} from '../src';
import type { Command, Ctx, MazeState, PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW as BEFORE, setup } from './helpers';

const DAY = 24 * 3_600_000;
/** Tuần trong mùa 1. */
const NOW = BEFORE + 8 * DAY;
const { state: base } = setup();
const ctx = makeCtx(NOW, 42);
const c = ctx.content;
const COIN = mazeData.currency;
const season = mazeSeasonAt(NOW)!;
const d = mazeDataFor(season.id);
const move = (node: string): Command => ({ kind: 'maze_move', node });
const answer = (choice: number): Command => ({ kind: 'maze_event', choice });
const CLAIM: Command = { kind: 'maze_explore_claim' };

function opened(): PlayerState {
  const heroes = { ...base.heroes };
  for (const id of Object.keys(heroes)) heroes[id] = { ...heroes[id]!, level: 60 };
  return { ...base, heroes, campaign: { ...base.campaign, cleared: 80 } };
}
function inRun(over: Partial<MazeState> = {}, cx: Ctx = ctx): PlayerState {
  const s0 = opened();
  const s = mustOk(s0, move(mazeView(s0, cx.now, c).map.find(n => n.state === 'open')!.id), cx).state;
  return { ...s, maze: { ...s.maze!, at: '', visited: [], floor: 0, ...over } };
}
const atEvent = (id: string, over: Partial<MazeState> = {}) => inRun({ offer: { node: '0-1-0', kind: 'event', ids: [id] }, ...over });
/** ctx có lần quay đầu tiên trả r. */
const rolled = (r: number): Ctx => {
  const cx = makeCtx(NOW, 1);
  let first = true;
  const next = cx.rng.next.bind(cx.rng);
  cx.rng.next = () => { if (first) { first = false; return r; } return next(); };
  return cx;
};
function fight(s: PlayerState, node: string, cx: Ctx = ctx, borrow?: { ownerId: string; heroId: string; cell: number }) {
  const started = mustOk(s, { kind: 'start_battle', spec: { mode: 'maze', node, ...(borrow ? { borrow } : {}) } }, cx).state;
  return { started, ...submit(started, cx) };
}
/** Client dựng trận từ save qua JSON, server chạy lại trên state gốc. */
function submit(started: PlayerState, cx: Ctx) {
  const client = migrate(JSON.parse(JSON.stringify(started)), cx.now);
  expect(client.maze).toEqual(started.maze);
  const input = battleInputFor(client, client.battle.session!, c);
  const log = simulateBattle(JSON.parse(JSON.stringify(input)), c.sim);
  const r = mustOk(started, {
    kind: 'submit_battle', battleId: started.battle.session!.id, inputs: log.inputs, summary: { winner: log.winner, duration: log.duration, ...battleStats(log) }
  }, { ...cx, now: cx.now + 60_000 });
  expect(r.result.meta!['rejected']).toBeUndefined();
  return { input, log, r };
}
function parentOf(kind: MazeNodeKind, floor = 0): { seed: number; parent: MazeNode; child: MazeNode } {
  for (let seed = 1; seed < 5000; seed++) {
    const nodes = mazeFloor(seed, floor, d).nodes;
    for (const parent of nodes) {
      const child = nodes.find(x => x.kind === kind && parent.next.includes(x.id));
      if (child) return { seed, parent, child };
    }
  }
  throw new Error('không có bản đồ hợp');
}

describe('lượt cũ', () => {
  const old = makeCtx(BEFORE, 42);
  /** Lượt mở trước cập nhật, tuần hiện tại đã vào mùa: không có khóa season. */
  const legacy = (over: Partial<MazeState> = {}) => {
    const s = inRun({ power: 2000, ...over });
    const { season: _s, ...maze } = s.maze!;
    return { ...s, maze } as PlayerState;
  };

  it('lượt mở trước mùa 1 không ghi mùa', () => {
    expect(inRun({}, old).maze!.season).toBeUndefined();
    expect(inRun().maze!.season).toBe(season.id);
  });

  it('chơi tiếp trên bản đồ ba tầng cũ, không có ô sự kiện, qua tầng 3 là xong', () => {
    const s = migrate(JSON.parse(JSON.stringify(legacy())), NOW);
    const v = mazeView(s, NOW, c);
    expect(v.floors).toBe(3);
    expect(v.season).toBe('');
    expect(v.map.map(({ state: _x, ...n }) => n)).toEqual(mazeFloor(s.maze!.seed, 0).nodes);
    const last = mazeData.floors - 1;
    const boss = mazeFloor(s.maze!.seed, last).nodes.find(n => n.kind === 'boss')!;
    const { r } = fight({ ...s, maze: { ...s.maze!, floor: last, at: boss.id, cleared: last } }, boss.id);
    expect(r.state.maze).toMatchObject({ floor: 3, cleared: 3 });
    expect(mazeView(mustOk(r.state, { kind: 'maze_pick', index: -1 }, ctx).state, NOW, c).status).toBe('cleared');
  });

  it('trận đang mở lúc cập nhật vẫn khớp khi server chạy lại', () => {
    const s = legacy();
    const first = mazeReachable(s.maze!)[0]!;
    const started = mustOk(mustOk(s, move(first), ctx).state, { kind: 'start_battle', spec: { mode: 'maze', node: first } }, ctx).state;
    const { log, r } = submit(started, ctx);
    expect(log.winner).toBe(0);
    expect(r.state.maze!.visited).toContain(first);
  });
});

describe('lượt mùa', () => {
  it('qua boss tầng 3 thì sang tầng mùa, boss tầng mùa trả thưởng riêng và kết thúc', () => {
    const boss = (f: number) => mazeFloor(1, f, d).nodes.find(n => n.kind === 'boss')!;
    const s = inRun({ seed: 1, power: 2000, floor: 2, at: boss(2).id, cleared: 2 });
    const a = mustOk(fight(s, boss(2).id).r.state, { kind: 'maze_pick', index: -1 }, ctx).state;
    expect(mazeView(a, NOW, c)).toMatchObject({ status: 'running', floor: 3, cleared: 3 });
    expect(mazeReachable(a.maze!).every(id => id.startsWith('3-0-'))).toBe(true);
    const { input, r } = fight({ ...a, maze: { ...a.maze!, at: boss(3).id } }, boss(3).id);
    expect(input.modifiers).toEqual(expect.arrayContaining([...season.rules, ...season.boss]));
    expect(r.result.reward).toEqual(mazeSeasonData.seasonBoss);
    expect(r.state.maze).toMatchObject({ floor: 4, cleared: 4 });
  });

  it('Quét Nhanh chỉ đòi ba tầng gốc, qua cả tầng mùa thì thưởng nhiều hơn', () => {
    const cx = makeCtx(NOW + 7 * DAY, 1);
    const sweep = (cleared: number) => {
      const s = inRun({ cleared });
      return apply({ ...s, items: { ...s.items, vip_exp: 100 } }, { kind: 'maze_sweep' }, cx);
    };
    const three = sweep(3), four = sweep(4);
    expect(sweep(2).ok).toBe(false);
    if (!three.ok || !four.ok) throw new Error('không quét được');
    expect(three.state.maze!.cleared).toBe(3);
    expect(four.state.maze!.cleared).toBe(4);
    const xu = (r: readonly { item: string; qty: number }[]) => r.find(x => x.item === COIN)!.qty;
    expect(xu(four.result.reward)).toBeGreaterThan(xu(three.result.reward));
  });

  it('mượn tướng bạn vẫn vào trận ở tầng mùa', () => {
    const boss = mazeFloor(1, 3, d).nodes.find(n => n.kind === 'boss')!;
    const s = inRun({ seed: 1, power: 2000, floor: 3, at: boss.id, cleared: 3 });
    const offer = mockBorrowOffers(s, NOW).find(o => !(o.helper.heroId in s.maze!.team))!;
    expect(offer.ownerId.startsWith(MOCK_FRIEND_PREFIX)).toBe(true);
    const cell = s.lineups.campaign[0]!.cell;
    const { started, input } = fight(s, boss.id, ctx, { ownerId: offer.ownerId, heroId: offer.helper.heroId, cell });
    expect(started.friends!.borrowed).toBe(1);
    expect(input.left.units.find(u => u.cell === cell)!.heroId).toBe(offer.helper.heroId);
  });
});

describe('ô Sự Kiện Chữ', () => {
  it('bước vào thì mở tình huống theo seed, chưa trả lời thì không đi tiếp', () => {
    const { seed, parent, child } = parentOf('event');
    const s = inRun({ seed, at: parent.id, visited: [parent.id] });
    const a = mustOk(s, move(child.id), ctx).state;
    expect(a.maze!.offer).toEqual({ node: child.id, kind: 'event', ids: [mazeEventAt(seed, 0).id] });
    const v = mazeView(a, NOW, c);
    expect(v.status).toBe('offer');
    expect(v.choices).toHaveLength(mazeEventAt(seed, 0).choices.length);
    expect(mustFail(a, move(child.next[0]!), ctx)).toMatch(/lựa chọn/);
    expect(mustFail(a, { kind: 'maze_pick', index: 0 }, ctx)).toMatch(/tình huống/);
    expect(mustOk(a, { kind: 'maze_pick', index: -1 }, ctx).state.maze!.offer).toBeNull();
    expect(serverResolved('maze_event')).toBe(true);
  });

  it('mọi lựa chọn, mọi kết quả đều áp được, không âm, không ai ngã, xong là đi tiếp được', () => {
    for (const e of mazeSeasonData.events) for (const [i, ch] of e.choices.entries()) {
      const total = ch.outcomes.reduce((a, o) => a + o.w, 0);
      let acc = 0;
      for (const [k, o] of ch.outcomes.entries()) {
        const s0 = atEvent(e.id, { relics: ['ban_giao_ca'] });
        const keys = Object.keys(s0.maze!.team);
        const team = { ...s0.maze!.team, [keys[0]!]: { hp: 0, rage: 0 }, [keys[1]!]: { hp: 0.05, rage: 5 } };
        const s = { ...s0, maze: { ...s0.maze!, team }, items: { ...s0.items, [COIN]: 50 } };
        const r = mustOk(s, answer(i), rolled((acc + o.w / 2) / total));
        acc += o.w;
        expect(r.result.meta).toMatchObject({ event: e.id, choice: i, outcome: k });
        expectNoNegative(r.state);
        const m = r.state.maze!;
        expect(m.offer).toBeNull();
        for (const key of keys.slice(1)) expect(m.team[key]!.hp, `${e.id}.${i}.${k}`).toBeGreaterThan(0);
        expect(mazeReachable(m).length).toBeGreaterThan(0);
        expect(m.relics.length).toBe(1 + (o.fx.relic ? 1 : 0) - (o.fx.loseRelic ? 1 : 0));
      }
    }
  });

  it('thiếu xu, thiếu di vật, không ai ngã, số lạ và trả lời hai lần đều bị từ chối', () => {
    const poor = (id: string) => { const s = atEvent(id); return { ...s, items: { ...s.items, [COIN]: 0 } }; };
    expect(mustFail(poor('may_in'), answer(1), ctx)).toMatch(/Xu Mê Cung/);
    expect(mazeView(poor('may_in'), NOW, c).choices[1]!.lock).toMatch(/Xu Mê Cung/);
    expect(mustFail(poor('sinh_nhat'), answer(1), ctx)).toMatch(/di vật/);
    expect(mustFail(poor('phong_y_te'), answer(0), ctx)).toMatch(/ngã/);
    for (const x of [-1, 3, 0.5, NaN]) expect(mustFail(poor('may_in'), answer(x), ctx)).toMatch(/không hợp lệ/);
    const done = mustOk(poor('may_in'), answer(2), ctx).state;
    expect(mustFail(done, answer(2), ctx)).toMatch(/đang chờ/);
  });

  it('đầy túi thì di vật đổi thành xu, phạt xu dừng ở số đang có', () => {
    const full = mazeData.relics.slice(0, mazeData.relicMax).map(r => r.id);
    const s = atEvent('chau_cay', { relics: full });
    const r = mustOk(s, answer(0), ctx);
    expect(r.state.maze!.relics).toEqual(full);
    expect(r.state.items[COIN]).toBe((s.items[COIN] ?? 0) + mazeSeasonData.event.relicFull);
    const p = atEvent('giao_hang');
    const q = mustOk({ ...p, items: { ...p.items, [COIN]: 12 } }, answer(0), rolled(0.9));
    expect(q.state.items[COIN] ?? 0).toBe(0);
  });

  it('nộ cho địch chỉ dính trận kế, server và client dựng trận như nhau', () => {
    const s0 = inRun({ power: 2000, foeRage: 30 });
    const first = mazeReachable(s0.maze!)[0]!;
    const plain = inRun({ power: 2000 });
    const a = fight(mustOk(s0, move(first), ctx).state, first);
    const b = fight(mustOk(plain, move(first), ctx).state, first);
    a.input.right.units.forEach((u, i) => expect(u.rage ?? 0).toBe(Math.min(100, (b.input.right.units[i]!.rage ?? 0) + 30)));
    expect(a.r.state.maze!.foeRage).toBeUndefined();
  });
});

describe('Thanh Thám Hiểm', () => {
  it('thua cũng có điểm, đủ mốc nhận một lần, chưa đủ thì từ chối', () => {
    const s0 = inRun({ power: 5e7 });
    const first = mazeReachable(s0.maze!)[0]!;
    const lost = fight(mustOk(s0, move(first), ctx).state, first).r.state;
    expect(lost.maze).toMatchObject({ ended: true, losses: 1 });
    expect(mazeView(lost, NOW, c).explore).toMatchObject({ points: 10, ready: 0 });
    expect(mustFail(lost, CLAIM, ctx)).toMatch(/Chưa có mốc/);
    const s = { ...lost, maze: { ...lost.maze!, losses: 9 } };
    expect(mazeView(s, NOW, c).explore.ready).toBe(2);
    const r = mustOk(s, CLAIM, ctx);
    expect(r.state.maze!.claimed).toEqual([0, 1]);
    for (const x of r.result.reward) expect(r.state.items[x.item]).toBe((s.items[x.item] ?? 0) + x.qty);
    expect(mustFail(r.state, CLAIM, ctx)).toMatch(/Chưa có mốc/);
  });

  it('sang tuần thì điểm và mốc làm mới', () => {
    const s = inRun({ losses: 9, claimed: [0] });
    const cx = makeCtx(NOW + 7 * DAY, 1);
    expect(mazeView(s, cx.now, c).explore).toMatchObject({ points: 0, ready: 0 });
    expect(mustFail(s, CLAIM, cx)).toMatch(/chưa vào/);
    const n = mustOk(s, move(mazeView(s, cx.now, c).map.find(x => x.state === 'open')!.id), cx).state;
    expect(n.maze!.week).toBe(mazeWeek(cx.now, c));
    expect(n.maze!.claimed).toBeUndefined();
    expect(n.maze!.losses).toBeUndefined();
  });
});

describe('dọn save', () => {
  it('giữ nhánh đúng, bỏ sự kiện lạ, kẹp số, mùa lạ thì bỏ lượt', () => {
    const s = atEvent('may_in', { losses: 2, claimed: [0, 1], foeRage: 20 });
    const raw = () => JSON.parse(JSON.stringify(s));
    expect(migrate(raw(), NOW).maze).toEqual(s.maze);
    const w = raw();
    w.maze.offer.ids = ['khong_co'];
    w.maze.claimed = [0, 0, 99, -1, 'a'];
    w.maze.foeRage = 999;
    w.maze.losses = -4;
    const m = migrate(w, NOW).maze!;
    expect(m.offer).toBeNull();
    expect(m.claimed).toEqual([0]);
    expect(m.foeRage).toBe(mazeSeasonData.event.foeRageMax);
    expect(m.losses).toBeUndefined();
    const x = raw();
    x.maze.season = 'mua_la';
    expect(migrate(x, NOW).maze).toBeUndefined();
    expect(mazeEventById['khong_co']).toBeUndefined();
  });
});
