// Tên instance Durable Object dùng chung giữa route, hook, cron.
// boardName, worldBossName cố định; boardPeriod và các hàm kỳ tính theo giờ server.
// Khóa kỳ: đấu trường là số mùa (arenaSeason, ví dụ `11`), tháp `forever`, Giữ Cổng là số tuần game (gateWeek, ví dụ `43`),
// Săn Boss là ngày game (dayKey, ví dụ `2026-11-04`). Mọi kỳ đổi ở mốc reset ngày (05:00 giờ Việt Nam theo economy.daily).
import { dayKey } from '@nxt/core';
import { arenaData, arenaSeason, arenaSeasonStart, BOARD_IDS, economy, endlessSeasonAt, endlessSeasonRange, gateData, gateWeek, onlineBoards } from '@nxt/data';
import type { BoardId } from '@nxt/data';

/**
 * Tên DO thế giới có tiền tố cụm `<worldId>/<tên>` (ví dụ `s1/room:3`, `s1/main`, `s1/wb:2026-11-06`).
 * Cụm rỗng (Alpha, dữ liệu cũ) giữ tên cũ không tiền tố nên không phải đổi tên hay chép DO nào. worldId chỉ gồm chữ
 * thường, số, gạch dưới (id máy chủ đầu tiên của cụm); tên gốc không chứa '/'.
 */
export function worldName(worldId: string, name: string): string {
  return worldId ? `${worldId}/${name}` : name;
}

/** Ngược của worldName: tách cụm khỏi tên DO. Tên không có '/' là cụm rỗng (Alpha). Các hàm đọc tên (dayOfName...) đọc phần name. */
export function parseWorldName(full: string): { worldId: string; name: string } {
  const i = full.indexOf('/');
  return i < 0 ? { worldId: '', name: full } : { worldId: full.slice(0, i), name: full.slice(i + 1) };
}

/** Id cụm và id máy chủ hợp lệ (servers.id, servers.world_id khác rỗng). */
export const WORLD_ID_RE = /^[a-z0-9_]{1,16}$/;

export const boardName = (board: BoardId, period: string): string => `${board}:${period}`;

/** Tách tên SeasonLeaderboard `[<cụm>/]<board>:<period>` (bỏ tiền tố cụm trước khi đọc); null nếu bảng lạ. */
export function parseBoardName(full: string): { board: BoardId; period: string; worldId: string } | null {
  const { worldId, name } = parseWorldName(full);
  const i = name.indexOf(':');
  if (i < 0) return null;
  const board = name.slice(0, i);
  if (!(BOARD_IDS as readonly string[]).includes(board)) return null;
  return { board: board as BoardId, period: name.slice(i + 1), worldId };
}
export const worldBossName = (day: string): string => `wb:${day}`;
/** Bang: một GuildActor mỗi bang, id bang do api-guild cấp (D1 bảng guilds). */
export const guildName = (guildId: string): string => `g:${guildId}`;
/** Phòng Liên Hoan Bang. */
export const guildPartyName = (guildId: string): string => `gp:${guildId}`;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Mốc bắt đầu (mili giây) của ngày game day (YYYY-MM-DD): giờ reset theo múi giờ của economy.daily. */
export function gameDayStart(day: string): number {
  const d = economy.daily;
  return Date.parse(`${day}T00:00:00Z`) + (d.resetHour - d.utcOffsetHours) * HOUR_MS;
}

/** Khóa kỳ hiện tại của bảng: số mùa đấu trường, `forever`, số tuần Giữ Cổng, ngày game Săn Boss. */
export function boardPeriod(board: BoardId, now: number): string {
  const day = dayKey(now, economy.daily);
  switch (onlineBoards.boards[board].period) {
    case 'forever': return 'forever';
    case 'season': return String(arenaSeason(day, arenaData));
    case 'week': return String(gateWeek(day, gateData));
    case 'day': return day;
    case 'endless': return String(endlessSeasonAt(now));
  }
}

/** Khoảng [start, end) của kỳ period (mili giây); null với bảng trọn đời hay khóa hỏng. */
export function boardPeriodRange(board: BoardId, period: string): { start: number; end: number } | null {
  switch (onlineBoards.boards[board].period) {
    case 'forever': return null;
    case 'season': {
      const s = Number(period);
      if (!Number.isInteger(s) || s < 1) return null;
      return { start: gameDayStart(arenaSeasonStart(s, arenaData)), end: gameDayStart(arenaSeasonStart(s + 1, arenaData)) };
    }
    case 'week': {
      const w = Number(period);
      if (!Number.isInteger(w) || w < 0) return null;
      const start = gameDayStart(gateData.epoch) + w * 7 * DAY_MS;
      return { start, end: start + 7 * DAY_MS };
    }
    case 'endless': {
      const s = Number(period);
      return Number.isInteger(s) && s >= 0 ? endlessSeasonRange(s) : null;
    }
    case 'day': {
      const start = gameDayStart(period);
      return Number.isNaN(start) ? null : { start, end: start + DAY_MS };
    }
  }
}

/** Kỳ kết thúc lúc (mili giây); undefined với bảng trọn đời. */
export function boardPeriodEndsAt(board: BoardId, period: string): number | undefined {
  return boardPeriodRange(board, period)?.end;
}

/** Kỳ ngay trước kỳ hiện tại (cron chốt kỳ vừa hết); null với bảng trọn đời. */
export function previousBoardPeriod(board: BoardId, now: number): string | null {
  const range = boardPeriodRange(board, boardPeriod(board, now));
  return range ? boardPeriod(board, range.start - 1) : null;
}
