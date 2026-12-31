// Route Bạn bè /v1/friends/*. Sau requireSession, banCheck, rateLimitRead (index.ts).
// Hợp đồng (JSON; kiểu ở @nxt/data friends.ts; luật ở friends/store.ts):
//   GET  /v1/friends                        -> FriendsList (bạn, lời mời đến, lời mời đi còn hạn, đã chặn, mã của mình)
//   POST /v1/friends/request { to }         -> FriendsList  to là mã người chơi hay playerId; người kia đang mời mình thì thành bạn luôn
//   POST /v1/friends/accept  { from }       -> FriendsList
//   POST /v1/friends/decline { from }       -> FriendsList
//   POST /v1/friends/remove  { id }         -> FriendsList
//   POST /v1/friends/block   { id }         -> FriendsList  gỡ bạn, lời mời hai chiều
//   POST /v1/friends/unblock { id }         -> FriendsList
//   POST /v1/friends/report  { id, reason } -> { ok: true }
//   GET  /v1/friends/search?q=              -> FriendCard[] (mã đúng cả mã, hay tên theo tiền tố)
//   GET  /v1/friends/suggest                -> FriendCard[] (friendsData.suggest người cùng tầm ải online trong onlineDays ngày)
//   GET  /v1/friends/team/:id               -> { card: FriendCard; team: UnitInput[]; formation?: string; pet?: PetInput } (đội phòng thủ đã tính chỉ số,
//                                              Linh Thú đang mang lúc ghi thẻ, Giao Hữu)
//   GET  /v1/friends/helpers                -> BorrowOffer[] (bạn trước, người lạ gợi ý sau)
// Lỗi là { error } (400 thiếu tham số, 404 không thấy người, 409 đầy hay đang chặn). Gửi Tim đi qua /v1/cmd friend_heart_send.
// Người nhận lời là người ảo (dev, staging) thì người ảo tự nhận ngay (virtual/friends.ts).
// Tìm, gợi ý, người lạ cho mượn, kết bạn chỉ trong cụm của người gọi (friends/store.ts FriendScope); thẻ ghi server_id.
import { dmStub } from './chat';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { isVirtualId } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import type { FriendCard } from '@nxt/data';
import type { AppEnv, Env } from '../env';
import { cleanText, guildNameKey } from '../objects/guild-util';
import { formations, friendsData } from '@nxt/data';
import { activeFormations } from '@nxt/sim';
import { FriendsDb, defenseOfRow, friendScopeOf, petOfRow, toCard } from '../friends/store';
import type { FriendOp } from '../friends/store';
import { virtualAutoAccept } from '../virtual/friends';
import { errorJson } from './errors';

export const friendsRoutes = new Hono<AppEnv>();

type C = Context<AppEnv>;

const ID_MAX = 64;
const Q_MAX = 32;

const playerStub = (env: Env, playerId: string) => env.PLAYER.get(env.PLAYER.idFromName(playerId));

async function body(c: C): Promise<Record<string, unknown>> {
  try {
    const b = await c.req.json<unknown>();
    return b && typeof b === 'object' ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const idOf = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 && v.length <= ID_MAX ? v : null);

async function peek(env: Env, playerId: string): Promise<PlayerState | null> {
  try {
    return await playerStub(env, playerId).peekState();
  } catch {
    return null;
  }
}

/** Danh sách của người gọi (dựng thẻ của mình nếu chưa có). */
async function listOf(c: C, db: FriendsDb) {
  const me = c.var.playerId;
  const state = await peek(c.env, me);
  const card = await db.ensure(me, async () => {
    if (!state) throw new Error('không đọc được state');
    return state;
  });
  return c.json(await db.list(me, state, card.code));
}

function opError(c: C, res: FriendOp) {
  return res.ok ? null : errorJson(c, res.status, res.error);
}

const dbOf = async (c: C): Promise<FriendsDb> =>
  new FriendsDb(c.env.DB, Date.now(), friendsData, await friendScopeOf(c.env, c.var.serverId, c.var.worldId));

friendsRoutes.get('/friends', async c => listOf(c, await dbOf(c)));

friendsRoutes.post('/friends/request', async c => {
  const to = idOf((await body(c))['to']);
  if (!to) return errorJson(c, 400, 'Thiếu mã hay id người chơi');
  const db = await dbOf(c);
  const me = c.var.playerId;
  await db.ensure(me, async () => playerStub(c.env, me).peekState());
  await db.sweepInvites();
  const target = await db.resolve(to.trim());
  const res = await db.request(me, target);
  if (res.ok && !res.friends && target && isVirtualId(target.player_id)) await virtualAutoAccept(c.env, me, target.player_id, Date.now());
  return opError(c, res) ?? listOf(c, db);
});

friendsRoutes.post('/friends/accept', async c => {
  const from = idOf((await body(c))['from']);
  if (!from) return errorJson(c, 400, 'Thiếu người mời');
  const db = await dbOf(c);
  const res = await db.accept(c.var.playerId, from);
  return opError(c, res) ?? listOf(c, db);
});

friendsRoutes.post('/friends/decline', async c => {
  const from = idOf((await body(c))['from']);
  if (!from) return errorJson(c, 400, 'Thiếu người mời');
  const db = await dbOf(c);
  await db.decline(c.var.playerId, from);
  return listOf(c, db);
});

/** Gỡ bạn hay chặn thì chat riêng đang mở kiểm lại quan hệ ngay (DirectChat.forgetRelation), lỗi thì bỏ qua. */
function forgetDm(env: Env, a: string, b: string): void {
  try { void dmStub(env, a, b).forgetRelation().catch(() => undefined); } catch { /* không có binding (test cũ) */ }
}

friendsRoutes.post('/friends/remove', async c => {
  const id = idOf((await body(c))['id']);
  if (!id) return errorJson(c, 400, 'Thiếu người cần gỡ');
  const db = await dbOf(c);
  await db.remove(c.var.playerId, id);
  forgetDm(c.env, c.var.playerId, id);
  return listOf(c, db);
});

friendsRoutes.post('/friends/block', async c => {
  const id = idOf((await body(c))['id']);
  if (!id) return errorJson(c, 400, 'Thiếu người cần chặn');
  const db = await dbOf(c);
  if (!(await db.card(id))) return errorJson(c, 404, 'Không tìm thấy người chơi');
  const res = await db.block(c.var.playerId, id);
  forgetDm(c.env, c.var.playerId, id);
  return opError(c, res) ?? listOf(c, db);
});

friendsRoutes.post('/friends/unblock', async c => {
  const id = idOf((await body(c))['id']);
  if (!id) return errorJson(c, 400, 'Thiếu người cần bỏ chặn');
  const db = await dbOf(c);
  await db.unblock(c.var.playerId, id);
  return listOf(c, db);
});

friendsRoutes.post('/friends/report', async c => {
  const b = await body(c);
  const id = idOf(b['id']);
  if (!id) return errorJson(c, 400, 'Thiếu người cần báo cáo');
  const db = await dbOf(c);
  if (!(await db.card(id))) return errorJson(c, 404, 'Không tìm thấy người chơi');
  const res = await db.report(c.var.playerId, id, cleanText(b['reason'], 200));
  return opError(c, res) ?? c.json({ ok: true });
});

friendsRoutes.get('/friends/search', async c => {
  const q = String(c.req.query('q') ?? '').slice(0, Q_MAX).trim();
  if (!q) return c.json([] satisfies FriendCard[]);
  return c.json(await (await dbOf(c)).search(c.var.playerId, q, guildNameKey(q)));
});

/** Ải của người gọi: theo thẻ, chưa có thẻ thì theo state. */
async function myStage(c: C, db: FriendsDb): Promise<number> {
  const card = await db.card(c.var.playerId);
  if (card) return Number(card.stage) || 0;
  return (await peek(c.env, c.var.playerId))?.campaign.cleared ?? 0;
}

friendsRoutes.get('/friends/suggest', async c => {
  const db = await dbOf(c);
  const rows = await db.strangers(c.var.playerId, await myStage(c, db), db.suggestCount, false);
  return c.json(rows.map(toCard));
});

friendsRoutes.get('/friends/helpers', async c => {
  const db = await dbOf(c);
  return c.json(await db.helpers(c.var.playerId, await myStage(c, db)));
});

friendsRoutes.get('/friends/team/:id', async c => {
  const id = c.req.param('id');
  const db = await dbOf(c);
  const card = idOf(id) ? await db.card(id) : null;
  if (!card || !db.inScope(card) || (id !== c.var.playerId && (await db.blockedBetween(c.var.playerId, id)))) return errorJson(c, 404, 'Không tìm thấy người chơi');
  const pet = petOfRow(card);
  const team = defenseOfRow(card);
  // Trận pháp đang sáng của đội phòng thủ (theo ô, như màn Xếp trận và đính kèm đội ở Chat): id trận pháp đầu tiên, thiếu là không có.
  const formation = activeFormations(team.map(u => u.cell), formations)[0]?.id;
  return c.json({ card: toCard(card), team, ...(formation ? { formation } : {}), ...(pet ? { pet } : {}) });
});
