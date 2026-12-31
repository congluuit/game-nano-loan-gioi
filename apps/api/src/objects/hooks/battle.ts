// Hook của: submit_battle bị hủy vì lệch (core trả ok với result.meta.rejected, phiên bị hủy, không
// thưởng) thì publish ghi một dòng vào bảng battle_rejects trong SQLite của PlayerActor và console.warn, để soát gian lận.
// Bảng giữ BATTLE_REJECT_KEEP dòng gần nhất. Lệnh submit_battle bị core từ chối hẳn (sai id, hết hạn) không ghi: không có gì
// để so, thường chỉ là phiên cũ.
import type { CmdResult, Command, PlayerState } from '@nxt/core';
import type { CmdHook } from './types';

/** Số dòng battle_rejects giữ lại (cũ hơn thì xóa). */
export const BATTLE_REJECT_KEEP = 200;

export interface BattleRejectRow {
  at: number;
  battleId: string;
  /** Chế độ của phiên bị hủy (campaign, gate, ...); rỗng nếu không đọc được. */
  mode: string;
  reason: string;
  /** Tóm tắt client gửi, rút gọn (winner, duration, score, lost, damage, số lệnh tung tay). */
  summary: string;
}

/** Dòng cần ghi cho lệnh vừa chạy; null là không phải submit_battle bị hủy vì lệch. */
export function battleRejectRow(cmd: Command, before: PlayerState, result: CmdResult, now: number): BattleRejectRow | null {
  if (cmd.kind !== 'submit_battle' || result.meta?.['rejected'] !== true) return null;
  const s = (cmd.summary ?? {}) as Partial<typeof cmd.summary>;
  const summary = JSON.stringify({
    winner: s.winner, duration: s.duration, score: s.score, lost: s.lost, damage: s.damage,
    inputs: Array.isArray(cmd.inputs) ? cmd.inputs.length : String(cmd.inputs)
  }).slice(0, 500);
  return {
    at: now, battleId: String(result.meta?.['battleId'] ?? cmd.battleId), mode: before.battle.session?.spec.mode ?? '',
    reason: String(result.meta?.['reason'] ?? '').slice(0, 300), summary
  };
}

function ensureTable(sql: SqlStorage): void {
  sql.exec(
    'CREATE TABLE IF NOT EXISTS battle_rejects (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, battle_id TEXT NOT NULL, mode TEXT NOT NULL, reason TEXT NOT NULL, summary TEXT NOT NULL)'
  );
}

/** Ghi một dòng rồi xóa dòng cũ quá BATTLE_REJECT_KEEP. */
export function recordBattleReject(sql: SqlStorage, row: BattleRejectRow): void {
  ensureTable(sql);
  sql.exec('INSERT INTO battle_rejects (at, battle_id, mode, reason, summary) VALUES (?, ?, ?, ?, ?)', row.at, row.battleId, row.mode, row.reason, row.summary);
  sql.exec('DELETE FROM battle_rejects WHERE id NOT IN (SELECT id FROM battle_rejects ORDER BY id DESC LIMIT ?)', BATTLE_REJECT_KEEP);
}

export const battleHook: CmdHook = {
  name: 'battle',
  async publish(cmd, before, _after, result, h) {
    const row = battleRejectRow(cmd, before, result, h.now);
    if (!row) return;
    recordBattleReject(h.sql, row);
    console.warn(`submit_battle lệch: người chơi ${h.playerId}, trận ${row.battleId} (${row.mode}): ${row.reason}`);
  }
};
