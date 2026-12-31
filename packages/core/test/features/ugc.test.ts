// Ra Đề: đăng đề phải thắng đúng seed, giải đề qua start_battle, thưởng 3 đề đầu ngày, đề đã đăng không đổi theo standard.json.
import { afterEach, describe, expect, it } from 'vitest';
import { SIM_VERSION, simulateBattle } from '@nxt/sim';
import type { BattleLog } from '@nxt/sim';
import { standardData, ugcData } from '@nxt/data';
import {
  battleInputFor, battleStats, makeCtx, migrate, serverResolved, UGC_TITLE, ugcContentKey, ugcHeroes, ugcInput, ugcSnapshot, ugcSolves, ugcView
} from '../../src';
import type { Command, Ctx, PlayerState, ServerExt, Slot, UgcCommand, UgcDraft } from '../../src';
import { mustFail, mustOk, setup } from '../helpers';

const summaryOf = (log: BattleLog) => ({ winner: log.winner, duration: log.duration, ...battleStats(log) });
const T0 = Date.UTC(2026, 11, 28, 3);
const DAY = 86_400_000;
const { ctx: C0 } = setup({ now: T0 });
const ALL = ugcHeroes(C0.content, T0);

const CELLS = [0, 1, 2, 6, 7];
const team = (ids: string[]): Slot[] => ids.map((heroId, i) => ({ heroId, cell: CELLS[i]! }));
const basket = ALL.slice(0, 8);
const solution = team(basket.slice(0, 5));
/** Đội giữ đề ba người thua solution, tìm trong danh sách tướng để đổi số tướng không làm hỏng test. */
const draft: UgcDraft = (() => {
  for (let i = 8; i + 3 <= ALL.length; i++) {
    const d = { defense: ALL.slice(i, i + 3).map((heroId, k) => ({ heroId, cell: k })), basket, seed: 12345 };
    if (ugcSolves(ugcSnapshot(d, C0.content), solution, C0.content)) return d;
  }
  throw new Error('không tìm ra đội giữ đề thua');
})();
const defense = draft.defense;
const snap = ugcSnapshot(draft, C0.content);
/** Đội 5 người giữ đề và một cách xếp thua nó. */
const hard: UgcDraft = { ...draft, defense: ALL.slice(8, 13).map((heroId, i) => ({ heroId, cell: i })) };
const losing = (() => {
  for (let i = 0; i < 400; i++) {
    const d = { ...hard, defense: hard.defense.map((s, k) => ({ heroId: ALL[(i * 5 + k * 3) % ALL.length]!, cell: k })) };
    if (new Set(d.defense.map(s => s.heroId)).size === 5 && !ugcSolves(ugcSnapshot(d, C0.content), solution, C0.content)) return d;
  }
  throw new Error('không tìm ra đội giữ đề thắng');
})();

const at = (cleared = 200): PlayerState => {
  const { state } = setup({ now: T0 });
  return { ...state, campaign: { ...state.campaign, cleared } };
};
const ctxAt = (now: number, ugc?: ServerExt['ugc'], extra: Partial<Ctx> = {}): Ctx => ({ ...makeCtx(now, 7), ...(ugc ? { ext: { ugc } } : {}), ...extra });
const slot = { post: { id: 'd1', open: 0 } };
const postCmd = (over: Partial<Extract<UgcCommand, { kind: 'ugc_puzzle_post' }>> = {}): Command =>
  ({ kind: 'ugc_puzzle_post', title: ['a01', 'b01'], ...draft, solution, sim: SIM_VERSION, ...over });
const puzzle = (id: string, over: object = {}) => ({ puzzle: { id, title: ['a01', 'b01'] as const, owner: 'Tác Giả', own: false, solved: false, snap, ...over } });
const start = (id: string, t: Slot[] = solution): Command => ({ kind: 'start_battle', spec: { mode: 'ugc', key: id, args: { team: t } } });

/** Mở trận, đánh bằng sim như client rồi nộp. */
function solve(s: PlayerState, id: string, now = T0, over: object = {}, t: Slot[] = solution) {
  const c = ctxAt(now, puzzle(id, over));
  const open = mustOk(s, start(id, t), c);
  const session = open.state.battle.session!;
  const input = battleInputFor(open.state, session, c.content);
  const log = simulateBattle(input, c.content.sim);
  return { log, input, ...mustOk(open.state, { kind: 'submit_battle', battleId: session.id, inputs: [], summary: summaryOf(log) }, ctxAt(now)) };
}
const kc = (s: PlayerState) => s.items['kimcuong'] ?? 0;

describe('ugc_puzzle_post', () => {
  it('đăng được khi lời giải thắng đúng seed; mỗi ngày một đề, sang ngày đăng tiếp', () => {
    const r = mustOk(at(), postCmd(), ctxAt(T0, slot));
    expect(r.result.meta).toMatchObject({ ugcId: 'd1' });
    expect(JSON.stringify(r.state.ugc)).not.toContain('solution');
    expect(ugcView(r.state, { now: T0, content: C0.content }).postsLeft).toBe(0);
    expect(mustFail(r.state, postCmd(), ctxAt(T0 + 1000, slot))).toContain('mai đăng tiếp');
    expect(mustOk(r.state, postCmd(), ctxAt(T0 + DAY, slot)).state.ugc!.posts).toBe(1);
    expect(serverResolved('ugc_puzzle_post')).toBe(true);
  });

  it('lời giải thua thì từ chối, không mất lượt', () => {
    expect(mustFail(at(), postCmd({ ...losing }), ctxAt(T0, slot))).toContain('chưa thắng');
  });

  it('chặn: chưa mở, không có mạng, đủ đề mở, bản cũ', () => {
    expect(mustFail(at(199), postCmd(), ctxAt(T0, slot))).toContain('Ra Đề');
    expect(mustFail(at(), postCmd(), ctxAt(T0))).toContain('mạng');
    expect(mustFail(at(), postCmd(), ctxAt(T0, { post: { id: 'd', open: ugcData.maxOpen } }))).toContain('đề mở');
    expect(mustFail(at(), postCmd({ sim: SIM_VERSION - 1 }), ctxAt(T0, slot))).toContain('bản mới');
  });

  it('chặn dữ liệu sai: tên, đội, rổ, seed, lời giải ngoài rổ', () => {
    const bad = (o: object) => mustFail(at(), postCmd(o), ctxAt(T0, slot));
    expect(bad({ title: ['a01', 'chữ tự gõ'] })).toContain('Tên đề');
    expect(bad({ defense: defense.slice(0, 2) })).toContain('Đội giữ đề');
    expect(bad({ defense: [...defense, { heroId: ALL.find(id => !defense.some(x => x.heroId === id))!, cell: 0 }] })).toContain('một ô');
    expect(bad({ defense: [...defense, { heroId: 'khong_co', cell: 5 }] })).toContain('không dùng được');
    expect(bad({ basket: basket.slice(1) })).toContain('Rổ cần');
    expect(bad({ basket: [...basket.slice(1), basket[1]] })).toContain('Rổ cần');
    expect(bad({ seed: 1.5 })).toContain('không hợp lệ');
    expect(bad({ solution: team([...basket.slice(0, 4), ALL[20]!]) })).toContain('không dùng được');
    expect(bad({ solution: solution.slice(1) })).toContain('đủ 5');
    expect(bad({ solution: solution.map(x => ({ ...x, cell: 9 })) })).toContain('Ô đứng');
  });
});

describe('giải đề', () => {
  it('dùng seed của đề, thắng nhận thưởng một lần', () => {
    const s0 = at();
    const r = solve(s0, 'x1');
    expect(r.log.winner).toBe(0);
    expect(r.input.seed).toBe(draft.seed);
    expect(r.result.meta).toMatchObject({ ugcId: 'x1', ugcSolved: true, ugcFirst: true, win: true });
    expect(kc(r.state) - kc(s0)).toBe(10);
    const again = solve(r.state, 'x1');
    expect(kc(again.state)).toBe(kc(r.state));
    expect(again.result.meta).toMatchObject({ ugcSolved: true, ugcFirst: false });
    expect(kc(solve(at(), 'x1', T0, { solved: true }).state)).toBe(kc(s0));
  });

  it('chỉ 3 đề đầu trong ngày có thưởng, sang ngày có lại', () => {
    let s = at();
    const from = kc(s);
    for (const id of ['x1', 'x2', 'x3', 'x4']) s = solve(s, id).state;
    expect(kc(s) - from).toBe(30);
    expect(ugcView(s, { now: T0, content: C0.content }).rewardsLeft).toBe(0);
    expect(kc(solve(s, 'x5', T0 + DAY).state) - kc(s)).toBe(10);
  });

  it('thua thì không thưởng, không tính giải', () => {
    const r = solve(at(), 'x1', T0, { snap: ugcSnapshot(losing, C0.content) });
    expect(r.result.reward).toEqual([]);
    expect(r.result.meta).toMatchObject({ ugcSolved: false, ugcFirst: false });
  });

  it('trận có lệnh tay thì không tính giải', () => {
    const c = ctxAt(T0, puzzle('x1'));
    const open = mustOk(at(), start('x1'), c).state;
    const input = { ...battleInputFor(open, open.battle.session!, c.content), inputs: [{ tick: 1, kind: 'auto' as const, on: true }] };
    const log = simulateBattle(input as never, c.content.sim);
    const r = mustOk(open, { kind: 'submit_battle', battleId: open.battle.session!.id, inputs: log.inputs ?? [], summary: summaryOf(log) }, ctxAt(T0));
    expect(log.inputs?.length).toBeGreaterThan(0);
    expect(r.result.meta?.['ugcSolved'] ?? false).toBe(false);
    expect(r.result.reward).toEqual([]);
  });

  it('chặn: đề mình, đề đã đóng, không mạng, chưa mở, tướng ngoài rổ, đề từ bản mới hơn', () => {
    const no = (ugc: ServerExt['ugc'], t = solution, s = at()) => mustFail(s, start('x1', t), ctxAt(T0, ugc));
    expect(no(puzzle('x1', { own: true }))).toContain('của bạn');
    expect(no({ puzzle: null })).toContain('không còn mở');
    expect(no(puzzle('khác'))).toContain('không còn mở');
    expect(no(undefined)).toContain('mạng');
    expect(no(puzzle('x1'), solution, at(199))).toContain('Ra Đề');
    expect(no(puzzle('x1'), team([...basket.slice(0, 4), ALL[20]!]))).toContain('không dùng được');
    expect(no(puzzle('x1', { snap: { ...snap, sim: SIM_VERSION + 1 } }))).toContain('bản mới');
  });
});

describe('đề đã đăng', () => {
  const level = standardData.level;
  afterEach(() => { standardData.level = level; });

  it('không đổi khi mức chuẩn đổi, kể cả sau khi qua JSON', () => {
    const saved = JSON.parse(JSON.stringify(snap));
    const before = summaryOf(simulateBattle(ugcInput(saved, solution), C0.content.sim));
    standardData.level = 10;
    expect(ugcSnapshot(draft, C0.content)).not.toEqual(saved);
    expect(summaryOf(simulateBattle(ugcInput(saved, solution), C0.content.sim))).toEqual(before);
  });

  it('dấu nội dung đổi khi số tướng đổi', () => {
    const k = ugcContentKey(C0.content);
    expect(k.startsWith(`${SIM_VERSION}:`)).toBe(true);
    expect(ugcContentKey({ ...C0.content, sim: { ...C0.content.sim, heroes: {} } })).not.toBe(k);
  });
});

describe('Đề Tuyển và save', () => {
  it('ugc_picked chỉ hệ thống gọi được, trao danh hiệu một lần', () => {
    expect(mustFail(at(), { kind: 'ugc_picked', puzzle: 'x1' }, ctxAt(T0))).toContain('hệ thống');
    const sys = ctxAt(T0, undefined, { system: true });
    const a = mustOk(at(), { kind: 'ugc_picked', puzzle: 'x1' }, sys);
    expect(a.state.quests.titles).toContain(UGC_TITLE);
    const b = mustOk(a.state, { kind: 'ugc_picked', puzzle: 'x1' }, sys);
    expect(b.result.meta).toMatchObject({ dup: true });
    const c = mustOk(b.state, { kind: 'ugc_picked', puzzle: 'x2' }, sys);
    expect(c.state.quests.titles.filter(t => t === UGC_TITLE)).toHaveLength(1);
    expect(mustOk(c.state, { kind: 'set_title', title: UGC_TITLE }, ctxAt(T0)).state.profile.title).toBe(UGC_TITLE);
  });

  it('dọn nhánh hỏng, giữ nhánh đúng', () => {
    const load = (ugc: unknown) => migrate(JSON.parse(JSON.stringify({ ...at(), ugc })), T0).ugc;
    expect(load({ day: '2026-12-28', posts: 1, done: ['a', 'a', 3], picks: ['p'] })).toEqual({ day: '2026-12-28', posts: 1, done: ['a'], picks: ['p'] });
    expect(load({ day: 5, posts: -2, done: 'x' })).toEqual({ day: '', posts: 0, done: [], picks: [] });
    expect(load('hỏng')).toBeUndefined();
  });
});
