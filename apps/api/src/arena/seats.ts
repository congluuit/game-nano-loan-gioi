// Dựng yêu cầu ArenaLadder.prep cho một lệnh và đổi kết quả thành ctx.ext.arena.seats.
// Thuần (không gọi mạng), hooks/arena.ts dùng và test gọi thẳng.
// Cách điền từng trường ở ArenaSeatsExt (packages/core/src/ctx.ts).
//   daily   : daily_reset, và mọi lệnh khi state còn ở ngày game cũ (PlayerCore tự chạy daily_reset trước lệnh)
//   refresh : arena_refresh (foes)
//   fight   : arena_fight, start_battle mode arena (lock ghế state.arena.foes[slot].rank)
//   quick: arena_quick: lock như fight, hook chạy trận rồi gửi thêm một prep resolve (quickResolveReq)
//   submit  : arena_submit, submit_battle của lượt arena (resolve ghế run.target.rank rồi foes theo hạng mới)
//   season  : claim_arena_season
// Mở trận kế của lượt ba đội không khóa ghế lại, nộp trận chưa phân thắng thua của lượt thì không xét ghế.
// Mọi loại kèm fromKey (daily) và season khi nhánh còn ở mùa cũ (lệnh arena tự chốt mùa trong core).
import { arenaQuickOpen, arenaQuickWin, battleInputFor, dayKey, defaultContent, makeCtx, multiWinner, verifyBattle } from '@nxt/core';
import type { ArenaSeatsExt, Command, PlayerState } from '@nxt/core';
import { economy } from '@nxt/data';
import { hashSeed } from '@nxt/sim';
import type { LadderPrepReq, LadderPrepRes } from '../objects/ladder-core';
import { arenaSeasonAt } from '../objects/ladder-core';

export type SeatsKind = 'daily' | 'refresh' | 'fight' | 'submit' | 'season' | 'quick';

const isArenaSession = (state: PlayerState): boolean => state.battle?.session?.spec.mode === 'arena' && !!state.arena.run;

/** Loại việc ladder của lệnh; null là lệnh không cần ladder. */
export function seatsKind(cmd: Command, state: PlayerState, now: number): SeatsKind | null {
  switch (cmd.kind) {
    case 'arena_refresh': return 'refresh';
    case 'arena_fight': return 'fight';
    // Đánh nhanh khóa ghế như fight, hook chạy sim rồi xét chỗ ngay (hooks/arena.ts).
    case 'arena_quick': return 'quick';
    case 'start_battle': if (cmd.spec?.mode === 'arena' && !(cmd.spec.multi && Number(cmd.spec.round) > 0)) return 'fight'; break;
    case 'arena_submit': return state.arena.run ? 'submit' : 'daily';
    case 'submit_battle': if (isArenaSession(state)) return 'submit'; break;
    case 'claim_arena_season': return 'season';
    case 'daily_reset': return 'daily';
    default: break;
  }
  return state.daily?.date !== dayKey(now, economy.daily) ? 'daily' : null;
}

/** Hạt giống bộ đối thủ: tất định theo người, số lần làm mới, số trận (cùng state ra cùng bộ). */
export const foesSeed = (playerId: string, state: PlayerState): number =>
  hashSeed('ladder-foes', playerId, state.arena.refreshes ?? 0, state.arena.history?.length ?? 0);

/** Thắng thua của cả lượt ba đội khi trận vừa nộp thắng hay thua; null là còn trận kế. Phiên một đội thì trả nguyên roundWin. */
function runWin(state: PlayerState, roundWin: boolean): boolean | null {
  const run = state.battle.multi;
  return run && run.open === state.battle.session?.id ? multiWinner([...run.results, roundWin]) : roundWin;
}

/**
 * Thắng thua đã xác thực của lượt arena: submit_battle chạy lại sim như core (battleInputFor, verifyBattle); arena_submit chỉ tin
 * cmd.win khi server không bắt nộp qua submit_battle (strict false). null là không xác định (lệch, hết hạn, sai phiên).
 */
export function verifiedWin(cmd: Command, state: PlayerState, now: number, strict: boolean): boolean | null {
  if (cmd.kind === 'arena_submit') return !strict && typeof cmd.win === 'boolean' ? cmd.win : null;
  if (cmd.kind !== 'submit_battle') return null;
  const session = state.battle?.session;
  if (!session || session.spec.mode !== 'arena' || cmd.battleId !== session.id || now > session.expiresAt) return null;
  try {
    const content = defaultContent();
    const v = verifyBattle(battleInputFor(state, session, content), cmd.inputs, cmd.summary, content);
    return v.ok ? runWin(state, v.log.winner === 0) : null;
  } catch {
    return null;
  }
}

/** Ô của lệnh khiêu chiến (arena_fight.slot hay start_battle.spec.slot). */
function fightSlot(cmd: Command): number {
  if (cmd.kind === 'arena_fight' || cmd.kind === 'arena_quick') return cmd.slot;
  if (cmd.kind === 'start_battle' && cmd.spec?.mode === 'arena') return cmd.spec.slot;
  return -1;
}

/** Yêu cầu prep (chưa có entry) và thắng thua đã xét nếu có lượt cần resolve. */
export function seatsRequest(kind: SeatsKind, cmd: Command, state: PlayerState, playerId: string, now: number, strict: boolean):
  { req: LadderPrepReq; win: boolean | null } {
  const a = state.arena;
  const req: LadderPrepReq = { playerId, fromKey: a.seatDay ?? '' };
  const season = arenaSeasonAt(now);
  if (a.season > 0 && a.season < season) req.season = a.season;
  let win: boolean | null = null;
  if (kind === 'refresh') req.seed = foesSeed(playerId, state);
  if (kind === 'fight' || kind === 'quick') {
    const slot = fightSlot(cmd);
    const rank = Number.isInteger(slot) && slot >= 0 ? a.foes?.[slot]?.rank : undefined;
    req.lockRank = typeof rank === 'number' && rank > 0 ? rank : 0;
    req.lockSlot = Math.max(0, slot);
  }
  if (kind === 'submit') {
    const target = a.run?.target?.rank;
    win = verifiedWin(cmd, state, now, strict);
    if (typeof target === 'number' && target > 0 && win !== null) req.resolve = { targetRank: target, win, at: now };
    if (win === null && state.battle.multi) return { req, win };
    // Bộ mới sau lượt: refreshes, history của state sau lệnh sẽ khác, nên lấy hạt giống theo số trận + 1.
    req.seed = hashSeed('ladder-foes', playerId, a.refreshes ?? 0, (a.history?.length ?? 0) + 1);
  }
  return { req, win };
}

/** ctx.ext.arena.seats từ kết quả prep. */
export function seatsExtOf(kind: SeatsKind, res: LadderPrepRes): ArenaSeatsExt {
  const out: ArenaSeatsExt = { rank: res.rank };
  if (res.daily) out.daily = res.daily;
  if (res.foes) out.foes = res.foes;
  if (kind === 'fight' || kind === 'quick') out.lock = res.lock ?? null;
  if (res.result) out.result = { rank: res.result.rank, swapped: res.result.swapped };
  if (res.seasonEnd) out.seasonEnd = res.seasonEnd;
  return out;
}

/**
 * Nhịp hai của arena_quick. Ghế đã khóa (lock của prep nhịp một), hook chạy đúng trận của core (arenaQuickOpen với ext có
 * lock, arenaQuickWin) để biết thắng thua rồi xin ladder xét chỗ. Bộ đối thủ mới dựng như sau lượt submit (số trận + 1).
 * null là không xét được (khóa hỏng, mở lượt lỗi): core sẽ chạy arenaSubmit không có result, hạng giữ nguyên.
 */
export function quickResolveReq(cmd: Command, state: PlayerState, playerId: string, now: number, lock: ArenaSeatsExt['lock']):
  { req: LadderPrepReq; win: boolean } | null {
  if (cmd.kind !== 'arena_quick' || !lock) return null;
  const content = defaultContent();
  const ctx = { ...makeCtx(now, 1), ext: { arena: { candidates: [], seats: { rank: state.arena.rank ?? 0, lock } } } };
  const opened = arenaQuickOpen(state, cmd.slot, ctx);
  if (!opened.ok) return null;
  const win = arenaQuickWin(opened.state, content);
  const a = state.arena;
  return {
    req: { playerId, resolve: { targetRank: lock.rank, win, at: now }, seed: hashSeed('ladder-foes', playerId, a.refreshes ?? 0, (a.history?.length ?? 0) + 1) },
    win
  };
}
