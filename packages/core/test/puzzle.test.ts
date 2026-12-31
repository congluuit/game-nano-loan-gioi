// Thử Thách Trận Pháp: puzzle_submit, dev_puzzle, puzzleView.
// Câu đố, lời giải mẫu, cách xếp ngây thơ đọc từ ctx.content.puzzles (test data đã kiểm lời giải mẫu thắng, ngây thơ của câu
// vừa và khó thua), không chép cứng để puzzles.json đổi câu vẫn chạy.
import { describe, expect, it } from 'vitest';
import { puzzleNaive, puzzleOfDay } from '@nxt/data';
import type { PuzzleDef, PuzzleSlot } from '@nxt/data';
import { apply, makeCtx, puzzleView } from '../src';
import type { Ctx, PlayerState } from '../src';
import { dayKey } from '../src/reducers/daily';
import { unlockStage } from '../src/unlocks';
import { expectNoNegative, mustFail, mustOk, NOW, setup } from './helpers';

const DAY = 86_400_000;

/** State đã mở câu đố. */
function opened(now = NOW, dev = false) {
  const { state, ctx } = setup({ now, dev });
  const s: PlayerState = { ...state, campaign: { ...state.campaign, cleared: unlockStage(ctx.content.puzzles.feature, ctx.content) } };
  return { state: s, ctx };
}

const today = (ctx: Ctx): PuzzleDef => puzzleOfDay(dayKey(ctx.now, ctx.content.economy.daily), ctx.content.puzzles);
const submit = (p: PuzzleDef, placement: PuzzleSlot[]) => ({ kind: 'puzzle_submit' as const, puzzle: p.id, placement });

/** Mốc thời gian (cách NOW một số ngày) có câu của ngày đạt bậc tối thiểu, để có cách xếp ngây thơ chắc thua. */
function nowWithLevel(min: 1 | 2 | 3): number {
  for (let k = 0; k < 60; k++) {
    const { ctx } = setup({ now: NOW + k * DAY });
    if (today(ctx).level >= min) return NOW + k * DAY;
  }
  throw new Error('không có câu đủ bậc');
}

describe('puzzle_submit', () => {
  it('chưa mở tính năng thì từ chối', () => {
    const { state, ctx } = setup();
    const p = today(ctx);
    expect(mustFail({ ...state, campaign: { ...state.campaign, cleared: 0 } }, submit(p, p.solution), ctx)).toContain('chưa mở');
  });

  it('sai câu (không phải câu hôm nay) thì từ chối', () => {
    const { state, ctx } = opened();
    const p = today(ctx);
    const other = ctx.content.puzzles.puzzles.find(x => x.id !== p.id)!;
    expect(mustFail(state, submit(other, other.solution), ctx)).toContain('không phải câu đố hôm nay');
    expect(mustFail(state, { kind: 'puzzle_submit', puzzle: 'p999', placement: p.solution }, ctx)).toContain('không phải câu đố hôm nay');
  });

  it('cách xếp sai thì từ chối, không ghi lần thử', () => {
    const { state, ctx } = opened();
    const p = today(ctx);
    const [a, b] = p.solution;
    // Thiếu tướng, trùng ô, ô ngoài lưới, tướng lạ, dạng sai.
    mustFail(state, submit(p, p.solution.slice(1)), ctx);
    mustFail(state, submit(p, p.solution.map(s => (s.heroId === b!.heroId ? { ...s, cell: a!.cell } : s))), ctx);
    mustFail(state, submit(p, p.solution.map(s => (s.heroId === a!.heroId ? { ...s, cell: 9 } : s))), ctx);
    mustFail(state, submit(p, [...p.solution, { heroId: 'khong_co', cell: 8 }]), ctx);
    mustFail(state, { kind: 'puzzle_submit', puzzle: p.id, placement: 'abc' as unknown as PuzzleSlot[] }, ctx);
    mustFail(state, { kind: 'puzzle_submit', puzzle: p.id, placement: [{ heroId: a!.heroId }] as unknown as PuzzleSlot[] }, ctx);
  });

  it('thua vẫn thành công: tăng attempts, không thưởng, không solved', () => {
    const { state, ctx } = opened(nowWithLevel(2));
    const p = today(ctx);
    const r = mustOk(state, submit(p, puzzleNaive(p, ctx.content.sim)), ctx);
    expect(r.result.meta).toMatchObject({ win: false, first: false });
    expect(r.result.reward).toEqual([]);
    // apply có thể phát vé ngày, nên chỉ so vật phẩm thưởng của câu đố.
    for (const x of ctx.content.puzzles.reward) expect(r.state.items[x.item] ?? 0).toBe(state.items[x.item] ?? 0);
    expect(r.state.puzzle).toMatchObject({ attempts: 1, solved: false, total: 0, streak: 0, lastSolved: '' });
    const r2 = mustOk(r.state, submit(p, puzzleNaive(p, ctx.content.sim)), ctx);
    expect(r2.state.puzzle.attempts).toBe(2);
  });

  it('thắng lần đầu nhận thưởng một lần, thắng lại cùng ngày không thưởng', () => {
    const { state, ctx } = opened();
    const p = today(ctx);
    const r = mustOk(state, submit(p, p.solution), ctx);
    expect(r.result.meta).toMatchObject({ win: true, first: true });
    expect(r.result.reward).toEqual(ctx.content.puzzles.reward);
    for (const x of ctx.content.puzzles.reward) expect(r.state.items[x.item]).toBe((state.items[x.item] ?? 0) + x.qty);
    expect(r.state.puzzle).toMatchObject({ attempts: 1, solved: true, total: 1, streak: 1, lastSolved: dayKey(ctx.now, ctx.content.economy.daily) });
    const r2 = mustOk(r.state, submit(p, p.solution), ctx);
    expect(r2.result.meta).toMatchObject({ win: true, first: false });
    expect(r2.result.reward).toEqual([]);
    for (const x of ctx.content.puzzles.reward) expect(r2.state.items[x.item]).toBe(r.state.items[x.item]);
    expect(r2.state.puzzle).toMatchObject({ attempts: 2, solved: true, total: 1, streak: 1 });
    expectNoNegative(r2.state);
  });

  it('thua trước rồi thắng: attempts đếm cả lần thua, thưởng ở lần thắng', () => {
    const { state, ctx } = opened(nowWithLevel(2));
    const p = today(ctx);
    const lose = mustOk(state, submit(p, puzzleNaive(p, ctx.content.sim)), ctx);
    const win = mustOk(lose.state, submit(p, p.solution), ctx);
    expect(win.result.meta).toMatchObject({ win: true, first: true });
    expect(win.state.puzzle).toMatchObject({ attempts: 2, solved: true, total: 1 });
  });

  it('sang ngày mới giải lại được, chuỗi ngày tăng khi giải liên tiếp, đứt thì về 1', () => {
    const { state, ctx } = opened();
    const solveOn = (s: PlayerState, now: number) => {
      const c = makeCtx(now, 42, false);
      const p = today(c);
      // Ngày mới: câu hôm qua không còn nộp được nếu khác câu, attempts về 0 trong view.
      expect(puzzleView(s, { now, content: c.content }).attempts).toBe(0);
      expect(puzzleView(s, { now, content: c.content }).solved).toBe(false);
      return mustOk(s, submit(p, p.solution), c);
    };
    const d1 = solveOn(state, NOW);
    expect(d1.state.puzzle).toMatchObject({ total: 1, streak: 1 });
    const d2 = solveOn(d1.state, NOW + DAY);
    expect(d2.result.meta).toMatchObject({ win: true, first: true });
    expect(d2.state.puzzle).toMatchObject({ total: 2, streak: 2, attempts: 1 });
    const d3 = solveOn(d2.state, NOW + 2 * DAY);
    expect(d3.state.puzzle).toMatchObject({ total: 3, streak: 3 });
    // Bỏ một ngày: view báo chuỗi 0, giải tiếp thì chuỗi về 1, tổng vẫn cộng.
    expect(puzzleView(d3.state, { now: NOW + 4 * DAY, content: ctx.content }).streak).toBe(0);
    const d5 = solveOn(d3.state, NOW + 4 * DAY);
    expect(d5.state.puzzle).toMatchObject({ total: 4, streak: 1 });
    // Câu của ngày hôm qua bị từ chối khi nó khác câu hôm nay.
    const c6 = makeCtx(NOW + 5 * DAY, 42, false);
    const yesterday = today(makeCtx(NOW + 4 * DAY, 42, false));
    if (yesterday.id !== today(c6).id) mustFail(d5.state, submit(yesterday, yesterday.solution), c6);
  });

  it('cùng state, cùng ctx cho cùng kết quả', () => {
    const { state, ctx } = opened(nowWithLevel(2));
    const p = today(ctx);
    for (const pl of [p.solution, puzzleNaive(p, ctx.content.sim)]) {
      const a = apply(state, submit(p, pl), ctx);
      const b = apply(state, submit(p, pl), makeCtx(ctx.now, 42, false));
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });

  it('thứ tự tướng trong cách xếp không đổi kết quả', () => {
    const { state, ctx } = opened();
    const p = today(ctx);
    const r = mustOk(state, submit(p, [...p.solution].reverse()), ctx);
    expect(r.result.meta).toMatchObject({ win: true, first: true });
  });
});

describe('dev_puzzle', () => {
  it('chỉ chạy ở bản dev', () => {
    const { state, ctx } = opened();
    expect(mustFail(state, { kind: 'dev_puzzle', pick: 'p02' }, ctx)).toContain('bản dev');
  });

  it('pick đổi câu hôm nay, nộp câu đó được, câu theo ngày bị từ chối; pick rỗng về câu theo ngày', () => {
    const { state, ctx } = opened(NOW, true);
    const day = today(ctx);
    const other = ctx.content.puzzles.puzzles.find(x => x.id !== day.id)!;
    expect(mustFail(state, { kind: 'dev_puzzle', pick: 'p999' }, ctx)).toContain('Không có câu đố');
    const r = mustOk(state, { kind: 'dev_puzzle', pick: other.id }, ctx);
    expect(r.result.meta?.['puzzle']).toBe(other.id);
    expect(puzzleView(r.state, { now: ctx.now, content: ctx.content }).puzzle.id).toBe(other.id);
    mustFail(r.state, submit(day, day.solution), ctx);
    const w = mustOk(r.state, submit(other, other.solution), ctx);
    expect(w.result.meta).toMatchObject({ win: true, first: true });
    const back = mustOk(w.state, { kind: 'dev_puzzle', pick: '' }, ctx);
    expect(puzzleView(back.state, { now: ctx.now, content: ctx.content }).puzzle.id).toBe(day.id);
    // Câu dev chọn chỉ có hiệu lực trong ngày.
    expect(puzzleView(r.state, { now: ctx.now + DAY, content: ctx.content }).puzzle.id).toBe(today(makeCtx(ctx.now + DAY, 1, true)).id);
  });

  it('reset xóa attempts, solved của hôm nay; giải lại nhận thưởng nhưng không đếm thêm ngày', () => {
    const { state, ctx } = opened(NOW, true);
    const p = today(ctx);
    const w = mustOk(state, submit(p, p.solution), ctx);
    const r = mustOk(w.state, { kind: 'dev_puzzle', reset: true }, ctx);
    expect(r.state.puzzle).toMatchObject({ attempts: 0, solved: false, total: 1, streak: 1 });
    const again = mustOk(r.state, submit(p, p.solution), ctx);
    expect(again.result.meta).toMatchObject({ win: true, first: true });
    expect(again.state.puzzle).toMatchObject({ attempts: 1, solved: true, total: 1, streak: 1 });
    expectNoNegative(again.state);
  });
});

describe('puzzleView', () => {
  it('khóa thì ghi lý do; mở thì có câu hôm nay, thưởng', () => {
    const { state, ctx } = setup();
    const locked = puzzleView({ ...state, campaign: { ...state.campaign, cleared: 0 } }, { now: ctx.now, content: ctx.content });
    expect(locked.unlocked).toBe(false);
    expect(locked.lock).not.toBe('');
    const { state: s2 } = opened();
    const v = puzzleView(s2, { now: ctx.now, content: ctx.content });
    expect(v).toMatchObject({ unlocked: true, lock: '', solved: false, attempts: 0, streak: 0, total: 0 });
    expect(v.puzzle.id).toBe(today(ctx).id);
    expect(v.reward).toEqual(ctx.content.puzzles.reward);
  });
});
