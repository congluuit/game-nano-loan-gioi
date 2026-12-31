// Bảng arena điểm của mùa. Một instance SeasonLeaderboard mỗi mùa: boardName('arena', boardPeriod('arena', now)), ví
// dụ `arena:11`. Bảng này thôi nhận điểm mới (bậc thang ở ArenaLadder); ArenaLadder đọc top và đội một lần lúc dựng để
// nhập người cũ theo điểm, route ?prev=1 vẫn đọc kỳ cũ. ArenaBoard là phần RPC dùng, để test thay bằng bản giả.
import { dayKey } from '@nxt/core';
import type { BoardEntry, BoardTeamResponse } from '@nxt/core';
import { arenaData, arenaSeason, economy } from '@nxt/data';
import type { Env } from '../env';
import { boardName, boardPeriod, worldName } from '../names';
import type { BoardSubmit } from '../objects/SeasonLeaderboard';

export interface ArenaBoard {
  submit(e: BoardSubmit): Promise<number | null>;
  top(limit: number): Promise<BoardEntry[]>;
  near(score: number, n: number, exclude: string[]): Promise<BoardEntry[]>;
  team(playerId: string): Promise<BoardTeamResponse | null>;
}

/** Mùa đấu trường hiện tại theo giờ server (khớp seasonAt của core). */
export const arenaSeasonNow = (now: number): number => arenaSeason(dayKey(now, economy.daily), arenaData);

/** Stub bảng arena của mùa hiện tại trong cụm worldId (Alpha là ''). */
export function arenaBoardOf(env: Env, now: number, worldId: string): ArenaBoard {
  return env.BOARD.get(env.BOARD.idFromName(worldName(worldId, boardName('arena', boardPeriod('arena', now)))));
}
