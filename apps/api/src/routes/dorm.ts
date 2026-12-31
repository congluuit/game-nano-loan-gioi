// Route Khu Tập Thể. Sau requireSession, banCheck, rateLimitRead (index.ts). Tưới, dán sticker đi qua lệnh (hooks/dorm.ts).
//   GET /v1/dorm/visit/:id -> DormVisit      khu của bạn bè hay người cùng bang; chặn nhau, không quen thì 404
//   GET /v1/dorm/board     -> DormBoardInfo  bảng tin của mình kèm tên người dán
//   GET /v1/dorm/rank      -> { items: DormRankRow[] | null }  Tiện Nghi trong bang, null là chưa vào bang
import { defaultContent, dormBoard, dormCard, dormVisitView, dormWaterBlock, dormWaterError, isUnlocked, unlockLabel } from '@nxt/core';
import type { DormBoardInfo, DormVisit, PlayerState } from '@nxt/core';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { DormDb } from '../dorm/store';
import type { AppEnv } from '../env';
import { errorJson } from './errors';

export const dormRoutes = new Hono<AppEnv>();

const optsOf = (c: Context<AppEnv>) => {
  const off = c.env.ENV_NAME === 'dev' ? Number(c.env.DEV_NOW_OFFSET_MS ?? 0) || 0 : 0;
  return { now: Date.now() + off, content: defaultContent() };
};
const peek = (c: Context<AppEnv>, id: string): Promise<PlayerState> => c.env.PLAYER.get(c.env.PLAYER.idFromName(id)).peekState();

dormRoutes.get('/dorm/visit/:id', async c => {
  const me = c.var.playerId, id = c.req.param('id'), o = optsOf(c), db = new DormDb(c.env.DB, o.now);
  const rel = id && id !== me && id.length <= 64 ? await db.relation(me, id) : null;
  const who = rel && (await db.people(me, [id])).get(id);
  if (!rel || !who) return errorJson(c, 404, 'Không tìm thấy nhà này');
  const [mine, owner] = await Promise.all([peek(c, me), peek(c, id)]);
  if (!isUnlocked('dorm', mine, o.content)) return errorJson(c, 403, `Khu Tập Thể chưa mở. ${unlockLabel('dorm', o.content)}`);
  const base = { ...who, friend: rel === 'friend' };
  if (!isUnlocked('dorm', owner, o.content)) return c.json<DormVisit>({ ...base, open: false });
  const v = dormVisitView(mine, o);
  return c.json<DormVisit>({
    ...base, open: true, card: dormCard(owner, o),
    // Khách khác chỉ thấy sticker, không thấy ai dán.
    board: dormBoard(owner, o).notes.map(n => ({ s: n.s, at: n.at, ...(n.by === me ? { mine: true } : {}) })),
    left: v.left, waterWhy: dormWaterError(mine, id, o) || dormWaterBlock(owner, o), stuck: v.stuck.includes(id)
  });
});

dormRoutes.get('/dorm/board', async c => {
  const me = c.var.playerId, o = optsOf(c), b = dormBoard(await peek(c, me), o);
  const who = await new DormDb(c.env.DB, o.now).people(me, [...b.notes.map(n => n.by), ...b.watered]);
  return c.json<DormBoardInfo>({
    notes: b.notes.flatMap(n => { const p = who.get(n.by); return p ? [{ ...p, s: n.s, at: n.at }] : []; }),
    watered: b.watered.flatMap(id => who.get(id)?.name ?? [])
  });
});

dormRoutes.get('/dorm/rank', async c => c.json({ items: await new DormDb(c.env.DB, optsOf(c).now).guildRank(c.var.playerId) }));
