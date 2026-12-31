// Phần người chơi ảo chạy trong PlayerActor. PlayerActor.virtualInit gọi các hàm ở đây:
//   - checkVirtualInit: chỉ nhận state có account.virtual và id DO bắt đầu VIRTUAL_PREFIX; actor đã có state người thật (state
//     không có cờ ảo mà đã chạy lệnh) thì từ chối. State trống, hoặc state tự tạo khi ai đó lỡ đọc trước (chưa có lệnh) thì ghi đè.
//   - prepareVirtualState: qua migrate (giữ account.virtual), vào mùa Đấu trường hiện tại nếu chưa (như lần đầu người thật mở
//     Đấu trường) để đội phòng thủ lên bảng arena của mùa.
//   - publishVirtual: chạy hook leaderboard (Tháp) và arena (đội phòng thủ) như sau một lệnh của người thật, so với state mới.
// hasStoredState: PlayerActor dùng để không dựng lại state trống cho người ảo đã xóa (đọc, lệnh hệ thống tới id v_ đã wipe).
import { freshState, isVirtualId, migrate } from '@nxt/core';
import type { CmdResult, Command, PlayerState } from '@nxt/core';
import { arenaData } from '@nxt/data';
import { arenaSeasonNow } from '../arena/board';
import { arenaHook } from '../objects/hooks/arena';
import { leaderboardHook } from '../objects/hooks/leaderboard';
import { friendsHook } from '../objects/hooks/friends';
import type { HookEnv } from '../objects/hooks/types';

const tableExists = (sql: SqlStorage, name: string): boolean =>
  sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", name).toArray().length > 0;

/** SQLite của PlayerActor đã có state lưu (không tạo bảng, không dựng state). */
export function hasStoredState(sql: SqlStorage): boolean {
  return tableExists(sql, 'player_state') && sql.exec('SELECT 1 AS x FROM player_state WHERE id = 1').toArray().length > 0;
}

function storedJson(sql: SqlStorage): string | null {
  if (!tableExists(sql, 'player_state')) return null;
  return sql.exec<{ json: string }>('SELECT json FROM player_state WHERE id = 1').toArray()[0]?.json ?? null;
}

const hasCmds = (sql: SqlStorage): boolean =>
  tableExists(sql, 'player_cmds') && sql.exec('SELECT 1 AS x FROM player_cmds LIMIT 1').toArray().length > 0;

/**
 * Lỗi (chuỗi) nếu không được ghi state ảo vào actor này; null là được. existing: 'virtual' khi actor đang là người ảo (ghi lại
 * thì xóa sạch trước), 'none' khi trống hoặc chỉ có state tự tạo chưa chạy lệnh.
 */
export function checkVirtualInit(playerId: string, state: PlayerState | null | undefined, sql: SqlStorage):
  { error: string } | { existing: 'virtual' | 'none' } {
  if (!isVirtualId(playerId)) return { error: `id ${playerId} không phải người chơi ảo` };
  if (!state || typeof state !== 'object' || !state.account?.virtual) return { error: 'state thiếu account.virtual' };
  const raw = storedJson(sql);
  if (raw === null) return { existing: 'none' };
  let old: Partial<PlayerState> | null = null;
  try { old = JSON.parse(raw) as Partial<PlayerState>; } catch { old = null; }
  if (old?.account?.virtual) return { existing: 'virtual' };
  if (hasCmds(sql)) return { error: 'actor đã có state người chơi thật' };
  return { existing: 'none' };
}

/** State sẽ lưu: qua migrate, vào mùa Đấu trường hiện tại (nhánh chưa vào hay mùa cũ). Ném lỗi nếu migrate làm mất cờ ảo. */
export function prepareVirtualState(state: PlayerState, now: number): PlayerState {
  const s = migrate(JSON.parse(JSON.stringify(state)) as unknown, now);
  if (!s.account?.virtual) throw new Error('migrate làm mất account.virtual');
  const season = arenaSeasonNow(now);
  if (s.arena.season === season) return s;
  const points = s.arena.season > 0 ? s.arena.points : arenaData.startPoints;
  return { ...s, arena: { ...s.arena, season, points, best: Math.max(s.arena.best ?? 0, points), run: null } };
}

/** Lệnh giả cho hook (hook leaderboard, arena không đọc lệnh trừ khi có lượt đấu đang mở; state trước là state mới tạo). */
const INIT_CMD = { kind: 'daily_reset' } as Command;
const EMPTY: CmdResult = { reward: [], cost: [] };

/** Đẩy người ảo lên bảng xếp hạng như sau một lệnh của người thật: Tháp (tầng đã qua), Đấu trường (đội phòng thủ). */
export async function publishVirtual(after: PlayerState, h: HookEnv): Promise<string[]> {
  const before = freshState(h.now);
  const errors: string[] = [];
  // friendsHook ghi thẻ người chơi (tìm, gợi ý, kết bạn được ngay).
  for (const hook of [leaderboardHook, arenaHook, friendsHook]) {
    try {
      await hook.publish?.(INIT_CMD, before, after, EMPTY, h);
    } catch (e) {
      errors.push(`${hook.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return errors;
}
