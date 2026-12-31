// Thử Thách Trận Pháp; quy ước câu đố, cách xếp, trận ở puzzles.ts của @nxt/data.
//   - puzzleView: trạng thái cho màn Câu đố (câu hôm nay, đã giải, số lần thử, chuỗi ngày, thưởng).
//   - puzzle_submit: câu phải là câu đang áp dụng hôm nay (puzzleFor), cách xếp hợp lệ (puzzlePlacementErrors), core chạy
//     simulateBattle(puzzleInput) để biết thắng thua. Thua vẫn thành công và tăng attempts. Thắng lần đầu trong ngày thì nhận
//     puzzles.reward, solved, total tăng 1, streak tăng 1 nếu ngày giải trước là hôm qua (không thì về 1), lastSolved là hôm nay.
//     Giải lại cùng ngày sau dev_puzzle reset thì vẫn nhận thưởng (để thử) nhưng total, streak không đếm lại.
//     Sự kiện có boost puzzle_reward (Tuần Trận Pháp): thưởng nhân eventPuzzleMult, puzzleView hiện thưởng đã nhân.
//   - dev_puzzle: pick đặt câu hôm nay ('' về câu theo ngày), reset xóa attempts, solved của hôm nay.
// Nhánh state.puzzle theo ngày: day lệch ngày game hiện tại (dayKey theo ctx.now) thì đọc như rỗng.
import { puzzleInput, puzzleOfDay, puzzlePlacementErrors } from '@nxt/data';
import type { PuzzleDef, PuzzleSlot, Reward } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import { battleStats } from '../battle';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { battleTeamSize, eventsOf } from '../events';
import type { PlayerState, PuzzleState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { boostReward, eventPuzzleMult } from './events';
import { grant } from './items';
import { fail, ok } from './util';

export interface PuzzleView {
  /** Tính năng puzzle đã mở. */
  unlocked: boolean;
  /** Chữ khóa ("Mở ở ải 1-20"); rỗng khi mở. */
  lock: string;
  /** Ngày game hiện tại. */
  day: string;
  /** Câu hôm nay (câu dev chọn nếu có). */
  puzzle: PuzzleDef;
  solved: boolean;
  attempts: number;
  /** Chuỗi ngày giải liên tiếp còn hiệu lực (giải hôm qua hoặc hôm nay), không thì 0. */
  streak: number;
  total: number;
  /** Thưởng lần giải đầu trong ngày. */
  reward: Reward;
}

/** Câu đố đang áp dụng cho ngày day: câu dev chọn (state.puzzle.pick cùng ngày) hoặc câu theo ngày. */
export function puzzleFor(state: PlayerState, day: string, content: GameContent): PuzzleDef {
  const p = state.puzzle;
  const pick = p.day === day && p.pick ? content.puzzles.puzzles.find(x => x.id === p.pick) : undefined;
  return pick ?? puzzleOfDay(day, content.puzzles);
}

/** Trạng thái Thử Thách Trận Pháp lúc now. Hàm thuần. */
export function puzzleView(state: PlayerState, opts: { now: number; content: GameContent }): PuzzleView {
  const { content } = opts;
  const day = dayKey(opts.now, content.economy.daily);
  const p = state.puzzle;
  const today = p.day === day;
  const unlocked = isUnlocked(content.puzzles.feature, state, content);
  const yesterday = dayKey(opts.now - 86_400_000, content.economy.daily);
  const streak = p.lastSolved === day || p.lastSolved === yesterday ? p.streak : 0;
  return {
    unlocked, lock: unlocked ? '' : unlockLabel(content.puzzles.feature, content), day,
    puzzle: puzzleFor(state, day, content),
    solved: today && p.solved, attempts: today ? p.attempts : 0, streak, total: p.total,
    reward: boostReward(content.puzzles.reward, eventPuzzleMult(opts.now, content))
  };
}

/** Nhánh câu đố của ngày day: sang ngày mới thì attempts, solved, pick về rỗng (total, streak, lastSolved giữ). */
function puzzleToday(p: PuzzleState, day: string): PuzzleState {
  return p.day === day ? p : { ...p, day, pick: '', attempts: 0, solved: false };
}

/** Cách xếp gửi lên đúng dạng: mảng { heroId chuỗi, cell số }; lỗi nội dung (ô, tướng) để puzzlePlacementErrors báo. */
function placementShape(placement: unknown): placement is PuzzleSlot[] {
  return Array.isArray(placement) && placement.every(s => !!s && typeof s === 'object' && typeof (s as PuzzleSlot).heroId === 'string' && typeof (s as PuzzleSlot).cell === 'number');
}

/** Nộp cách xếp (mô tả ở commands.ts). */
export function puzzleSubmit(state: PlayerState, cmd: Extract<Command, { kind: 'puzzle_submit' }>, ctx: Ctx) {
  const { content } = ctx;
  if (!isUnlocked(content.puzzles.feature, state, content)) return fail(`Thử Thách Trận Pháp chưa mở: ${unlockLabel(content.puzzles.feature, content)}`);
  const day = dayKey(ctx.now, content.economy.daily);
  const def = puzzleFor(state, day, content);
  if (cmd.puzzle !== def.id) return fail(`Câu ${String(cmd.puzzle)} không phải câu đố hôm nay (${def.id})`);
  if (!placementShape(cmd.placement)) return fail('Cách xếp không đúng dạng');
  const errs = puzzlePlacementErrors(def, cmd.placement, content.sim);
  if (errs.length) return fail(errs.join(' '));
  const placement = cmd.placement.map(s => ({ heroId: s.heroId, cell: s.cell }));
  const log = simulateBattle(puzzleInput(def, placement, content.puzzles), content.sim);
  const win = log.winner === 0;
  const p = puzzleToday(state.puzzle, day);
  const first = win && !p.solved;
  let next: PlayerState = { ...state, puzzle: { ...p, attempts: p.attempts + 1 } };
  let reward: Reward = [];
  if (first) {
    reward = boostReward(content.puzzles.reward, eventPuzzleMult(ctx.now, content));
    const g = grant(next, reward, ctx);
    if (!g.ok) return fail(g.error);
    const yesterday = dayKey(ctx.now - 86_400_000, content.economy.daily);
    // Giải lại cùng ngày (sau dev_puzzle reset) không đếm thêm ngày.
    const again = p.lastSolved === day;
    const streak = again ? Math.max(1, p.streak) : p.lastSolved === yesterday ? p.streak + 1 : 1;
    next = { ...g.state, puzzle: { ...next.puzzle, solved: true, total: again ? p.total : p.total + 1, streak, lastSolved: day } };
  }
  // Đếm trận cho nhiệm vụ ngay ở đây bằng số của sim (như submit_battle), client không gửi battle_end cho câu đố nữa
  // (server xác thực trận chặn battle_end gửi thẳng).
  const end = { kind: 'battle_end' as const, mode: 'puzzle' as const, win, ...battleStats(log) };
  const events = eventsOf(end, state, next, { reward: [], cost: [], meta: { team: battleTeamSize(log) } }, content);
  return ok(next, {
    reward, cost: [], meta: { win, first, attempts: next.puzzle.attempts, streak: next.puzzle.streak }, ...(events.length ? { events } : {})
  });
}

/** Dev: chọn câu, đặt lại hôm nay (mô tả ở commands.ts). */
export function devPuzzle(state: PlayerState, cmd: Extract<Command, { kind: 'dev_puzzle' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_puzzle chỉ chạy ở bản dev');
  if (cmd.pick !== undefined && typeof cmd.pick !== 'string') return fail('pick phải là id câu đố');
  if (cmd.pick && !ctx.content.puzzles.puzzles.some(x => x.id === cmd.pick)) return fail(`Không có câu đố ${cmd.pick}`);
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  let p = puzzleToday(state.puzzle, day);
  if (cmd.pick !== undefined) p = { ...p, pick: cmd.pick };
  if (cmd.reset) p = { ...p, attempts: 0, solved: false };
  const next: PlayerState = { ...state, puzzle: p };
  return ok(next, { reward: [], cost: [], meta: { puzzle: puzzleFor(next, day, ctx.content).id } });
}
