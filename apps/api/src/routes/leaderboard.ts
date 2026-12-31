// GET /v1/board/:board, GET /v1/board/:board/team/:playerId.
// Hợp đồng kiểu ở @nxt/core net.ts (BoardResponse, BoardTeamResponse). Đọc thẳng từ SeasonLeaderboard của kỳ hiện tại (hồ sơ nằm
// trong BoardEntry, không gọi PlayerActor). ?prev=1 đọc kỳ ngay trước (xem kết quả tuần, ngày, mùa vừa chốt).
//   board: top onlineBoards.showTop dòng, me (hạng của tôi hay null), around (onlineBoards.around người mỗi bên) khi tôi ngoài
//          top hiển thị, updatedAt, endsAt (không có với bảng trọn đời).
//   team:  đội người đó đã gửi kèm điểm; chưa có thì 404.
// Bảng arena kỳ hiện tại đọc từ ArenaLadder (bậc thang, hạng tăng dần): score là hạng, bot có playerId
// `b:<ghế gốc>`, period là mùa Đấu trường, không có endsAt (bậc thang không reset). team của bảng arena cũng đọc từ ladder (người
// hay bot). ?prev=1 vẫn đọc bảng điểm SeasonLeaderboard của mùa trước.
// Bảng và bậc thang của cụm người gọi (c.var.worldId, DO `<cụm>/<board>:<period>`, `<cụm>/main`).
import { Hono } from 'hono';
import { BOARD_IDS, onlineBoards } from '@nxt/data';
import type { BoardId } from '@nxt/data';
import type { BoardResponse } from '@nxt/core';
import type { AppEnv, Env } from '../env';
import { boardName, boardPeriod, boardPeriodEndsAt, previousBoardPeriod, worldName } from '../names';
import { ApiError } from './errors';
import { FriendsDb } from '../friends/store';
import { ladderOf } from '../arena/ladder';
import { arenaSeasonAt } from '../objects/ladder-core';
import type { SeatRowId } from '../objects/ArenaLadder';
import type { BoardEntry } from '@nxt/core';

export const leaderboardRoutes = new Hono<AppEnv>();

function boardOf(x: string): BoardId {
  if (!(BOARD_IDS as readonly string[]).includes(x)) throw new ApiError(404, 'Không có bảng này');
  return x as BoardId;
}

function periodOf(board: BoardId, prev: string | undefined, now: number): string {
  if (prev !== '1') return boardPeriod(board, now);
  const p = previousBoardPeriod(board, now);
  if (p === null) throw new ApiError(404, 'Bảng này không có kỳ trước');
  return p;
}

const stubOf = (env: Env, board: BoardId, period: string, worldId: string) =>
  env.BOARD.get(env.BOARD.idFromName(worldName(worldId, boardName(board, period))));

/** Dòng bậc thang thành dòng bảng xếp hạng chung (score là hạng). */
function seatEntry(r: SeatRowId): BoardEntry {
  return {
    rank: r.rank, playerId: r.id, name: r.name, score: r.rank, at: 0, power: r.power,
    ...(r.avatar ? { avatar: r.avatar } : {}), ...(r.frame ? { frame: r.frame } : {})
  };
}

leaderboardRoutes.get('/board/:board', async c => {
  const board = boardOf(c.req.param('board'));
  if (board === 'arena' && c.req.query('prev') !== '1') {
    const now = Date.now();
    const v = await ladderOf(c.env, c.var.worldId).standings(c.var.playerId, onlineBoards.showTop, 2 * onlineBoards.around + 1);
    const me = v.around.find(r => r.me) ?? v.top.find(r => r.me);
    const out: BoardResponse = { board, period: String(arenaSeasonAt(now)), top: v.top.map(seatEntry), me: me ? seatEntry(me) : null, updatedAt: now };
    if (me && me.rank > onlineBoards.showTop) out.around = v.around.map(seatEntry);
    return c.json(out);
  }
  const period = periodOf(board, c.req.query('prev'), Date.now());
  const v = await stubOf(c.env, board, period, c.var.worldId).view(c.var.playerId, onlineBoards.showTop, onlineBoards.around);
  const out: BoardResponse = { board, period, top: v.top, me: v.me, updatedAt: v.updatedAt };
  if (v.around) out.around = v.around;
  const endsAt = boardPeriodEndsAt(board, period);
  if (endsAt !== undefined) out.endsAt = endsAt;
  return c.json(out);
});

leaderboardRoutes.get('/board/:board/team/:playerId', async c => {
  const board = boardOf(c.req.param('board'));
  // Hai người chặn nhau thì không xem đội của nhau.
  const other = c.req.param('playerId');
  if (other !== c.var.playerId && !other.startsWith('b:') && c.env.DB && (await new FriendsDb(c.env.DB, Date.now()).blockedBetween(c.var.playerId, other))) {
    throw new ApiError(404, 'Chưa có đội');
  }
  if (board === 'arena' && c.req.query('prev') !== '1') {
    const team = await ladderOf(c.env, c.var.worldId).team(c.req.param('playerId'));
    if (!team) throw new ApiError(404, 'Chưa có đội');
    return c.json(team);
  }
  const period = periodOf(board, c.req.query('prev'), Date.now());
  const team = await stubOf(c.env, board, period, c.var.worldId).team(c.req.param('playerId'));
  if (!team) throw new ApiError(404, 'Chưa có đội');
  return c.json(team);
});
