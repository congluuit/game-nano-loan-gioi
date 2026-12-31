// GET /v1/events/board/:event, GET /v1/events/boss/:event (logic ở apps/api/src/events/**).
// Đọc theo cụm của người gọi (c.var.worldId). ?run=<id>@<ngày> xem lượt vừa hết (trong SETTLE_BACK_DAYS ngày); không ghi là lượt
// đang chạy. Sự kiện không có board hay boss, hoặc không có lượt, thì 404.
//   board: EventBoardResponse (events/board.ts): top onlineBoards.showTop dòng, me, around khi tôi ngoài top, endsAt, closed.
//   boss:  EventBossState của @nxt/core. Lượt đang chạy thì tạo dòng máu chung nếu chưa có; lượt đã hết chưa ai đánh thì máu gốc.
//          Kèm shared (đơn vị máu, 'points' là số biển của Gỡ Quảng Cáo) và cleared (hết máu, stunt tắt giao diện sớm).
// Gắn: app.route('/v1', eventsRoutes) ở src/index.ts.
// Giờ của hai route cộng DEV_NOW_OFFSET_MS ở bản dev như PlayerActor (routeNow), để lượt sự kiện route thấy khớp
// lượt actor chấm điểm khi thử trước ngày (stunt Gỡ Quảng Cáo, Boss Sự Kiện Tết). Staging, production giữ Date.now().
import { Hono } from 'hono';
import { defaultContent } from '@nxt/core';
import type { GameContent } from '@nxt/core';
import { eventBoardId, onlineBoards } from '@nxt/data';
import type { EventDef } from '@nxt/data';
import type { AppEnv, Env } from '../env';
import { ensureEventBoss, emptyEventBoss, readEventBoss, withShared } from '../events/boss';
import { eventBoardStub, hasBoard, SETTLE_BACK_DAYS } from '../events/board';
import type { EventBoardResponse } from '../events/board';
import { DAY_MS, findRunOf } from '../events/runs';
import { peekOf } from '../objects/hooks/pieces';
import { refreshLive } from '../objects/live-cache';
import { openAsks, readyPieces } from '../pieces/store';
import type { PieceAsk } from '../pieces/store';
import { ApiError } from './errors';

export type { EventBoardResponse } from '../events/board';

export interface EventPiecesResponse { run: string; asks: PieceAsk[]; ready: number[] }

const hasBoss = (d: EventDef): boolean => !!d.boss;

/** Giờ của route: bản dev cộng DEV_NOW_OFFSET_MS như PlayerActor.now(). */
export function routeNow(env: Env): number {
  const off = env.ENV_NAME === 'dev' ? Number(env.DEV_NOW_OFFSET_MS ?? 0) : 0;
  return Date.now() + (Number.isFinite(off) ? off : 0);
}

/** Nội dung đang chạy có áp live:events. */
async function liveContent(env: Env, now: number): Promise<GameContent> {
  await refreshLive(env, now);
  return defaultContent();
}

/** Route với nguồn nội dung getContent (test truyền nội dung có sự kiện dựng sẵn). */
export function makeEventsRoutes(getContent: (env: Env, now: number) => Promise<GameContent> = liveContent): Hono<AppEnv> {
  const r = new Hono<AppEnv>();

  r.get('/events/board/:event', async c => {
    const now = routeNow(c.env);
    const id = c.req.param('event');
    const run = findRunOf(await getContent(c.env, now), id, c.req.query('run') || undefined, now, SETTLE_BACK_DAYS * DAY_MS, hasBoard);
    if (!run) throw new ApiError(404, 'Sự kiện này không có bảng Đua Top đang chạy');
    const v = await eventBoardStub(c.env, id, run.run, c.var.worldId).view(c.var.playerId, onlineBoards.showTop, onlineBoards.around);
    const out: EventBoardResponse = {
      event: id, run: run.run, board: eventBoardId(id, run.run), top: v.top, me: v.me, updatedAt: v.updatedAt, endsAt: run.endAt,
      closed: v.closedAt > 0, count: v.count
    };
    if (v.around) out.around = v.around;
    return c.json(out);
  });

  r.get('/events/boss/:event', async c => {
    const now = routeNow(c.env);
    const id = c.req.param('event');
    const run = findRunOf(await getContent(c.env, now), id, c.req.query('run') || undefined, now, SETTLE_BACK_DAYS * DAY_MS, hasBoss);
    if (!run) throw new ApiError(404, 'Sự kiện này không có Boss Sự Kiện đang chạy');
    if (run.startAt <= now && now < run.endAt) return c.json(withShared(await ensureEventBoss(c.env, c.var.worldId, run.def, run.run, now), run.def));
    return c.json(withShared((await readEventBoss(c.env, c.var.worldId, id, run.run)) ?? emptyEventBoss(run.def, run.run), run.def));
  });

  // Ghép Tranh: lời xin của bạn bè, người cùng bang và mảnh đang chờ tôi nhận.
  r.get('/events/pieces/:event', async c => {
    const now = routeNow(c.env);
    const id = c.req.param('event');
    const run = findRunOf(await getContent(c.env, now), id, undefined, now, 0, d => d.kind === 'ghep_tranh');
    if (!run) throw new ApiError(404, 'Sự kiện này không có Ghép Tranh đang chạy');
    const me = c.var.playerId;
    const [asks, ready] = await Promise.all([openAsks(c.env.DB, me, run.run, now), readyPieces(c.env.DB, me, id, run.run, now, peekOf(c.env))]);
    const out: EventPiecesResponse = { run: run.run, asks, ready: ready.map(x => x.piece) };
    return c.json(out);
  });

  return r;
}

export const eventsRoutes = makeEventsRoutes();
