// Khuôn của một tính năng: mỗi tính năng một file trong thư mục này, gom state, lệnh, reducer, hàm view và phần dọn
// save. index.ts nối các file vào apply, migrate; thêm tính năng thì thêm một dòng ở index.ts, không sửa commands.ts, apply.ts.
import type { ApplyResult, Command } from '../commands';
import type { Ctx } from '../ctx';
import type { BattleInput, BattleLog } from '@nxt/sim';
import type { GameContent } from '../ctx';
import type { CommandResult } from '../commands';
import type { BattleSession, FeatureBattleMode, FeatureBattleSpec, PlayerState } from '../state';

/**
 * Trận của tính năng đi qua start_battle, submit_battle (server chạy lại sim như mọi chế độ). start kiểm luật, trừ lượt và trả snap:
 * mọi thứ cần để dựng trận mà không phụ thuộc state đổi sau đó; seed để trống thì battle.ts tự rút. input dựng nguyên BattleInput (seed, hai đội, cờ combo, synergy,
 * modifiers): battle.ts không thêm Linh Thú hay luật nào. settle chạy cả khi thua, phiên đã đóng.
 */
export interface FeatureBattle {
  mode: FeatureBattleMode;
  start(state: PlayerState, spec: FeatureBattleSpec, ctx: Ctx): { ok: true; state: PlayerState; snap: string; seed?: number; result?: CommandResult } | { ok: false; error: string };
  input(state: PlayerState, session: BattleSession, content: GameContent): BattleInput;
  settle(state: PlayerState, session: BattleSession, log: BattleLog, ctx: Ctx): ApplyResult;
}

export interface FeatureModule<C extends { kind: string } = { kind: string }> {
  kinds: readonly C['kind'][];
  apply(state: PlayerState, cmd: C, ctx: Ctx): ApplyResult;
  /** Chạy sau mọi lệnh thành công (kể cả lệnh của tính năng khác). Không có gì để làm thì trả nguyên routed. */
  after?(start: PlayerState, cmd: Command, routed: ApplyResult & { ok: true }, ctx: Ctx): ApplyResult;
  battle?: FeatureBattle;
  /** Dọn nhánh state khi nạp save: đọc raw (save gốc), gắn vào s. Nhánh thiếu hay hỏng thì bỏ. */
  clean?(s: PlayerState, raw: Record<string, unknown>): void;
}
