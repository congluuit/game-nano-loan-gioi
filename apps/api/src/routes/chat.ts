// Chat thế giới và chat riêng. Hợp đồng ở @nxt/core net-chat.ts, DO ở objects/WorldChat.ts,
// objects/DirectChat.ts, D1 ở chat/store.ts (migrations/0019_chat.sql). index.ts gắn requireSession, banCheck, rateLimitRead cho
// mọi đường trừ hai đường WebSocket (kiểm vé, không qua phiên).
//   POST /v1/chat/ticket { channel?: 'world' | 'recruit', room? } -> ChatTicket
//     403 { code: 'locked' } chưa mở tính năng world_chat (ải 30); 503 { code: 'full' } mọi phòng đầy. Bị cấm chat vẫn cấp vé (đọc
//     được), hello kèm muteUntil. room có thì thử phòng đó trước (nối lại đúng phòng cũ), đầy thì xếp phòng đầu còn chỗ.
//   GET  /v1/chat/ws?ticket=      WebSocket Thế Giới (vé sai, hết hạn 401 { code: 'malformed' | 'bad_signature' | 'expired' })
//   GET  /v1/chat/recent?channel=world&limit=12&room=1 -> { messages: ChatMessage[] } (tin gần nhất, cũ trước; bóng chat màn Nhà)
//   POST /v1/chat/report ChatReportBody -> { ok: true, already?: true }
//     400 thân sai, 404 không thấy tin, 400 tự báo tin của mình, 429 quá reportPerDay báo cáo một ngày.
//   GET  /v1/dm                   -> DmThread[] (mới trước, tối đa 50)
//   POST /v1/dm/ticket { with }   -> ChatTicket (room 0). with là playerId hay mã người chơi.
//     403 { code: 'locked' } chưa mở tính năng; 404 with không phải mã hay id; 403 { code: 'denied' } không phải bạn hay bị chặn;
//     400 nhắn chính mình.
//   GET  /v1/dm/ws?ticket=        WebSocket chat riêng.
// Phòng Thế Giới là của cụm người gọi (c.var.worldId, DO `<cụm>/room:<n>`); vé mang cụm (w) vì đường WebSocket không qua
// phiên. Báo cáo tin ghi world_id. Thẻ người chơi (mã) ghi server_id của người gọi.
import { Hono } from 'hono';
import type { Context } from 'hono';
import { defaultContent, isUnlocked } from '@nxt/core';
import type { ChatReportBody, ChatTicket, PlayerState } from '@nxt/core';
import { friendsData, onlineWorldChat } from '@nxt/data';
import type { AppEnv, Env } from '../env';
import { FriendsDb } from '../friends/store';
import { dmName, dmPair, HUB_ROOM, PLAYER_ID_RE, isChannel, isReportReason, parseMsgId, worldRoomName } from '../chat/core';
import { chatSecret, encodeWho, signChatTicket, verifyChatTicket } from '../chat/ticket';
import type { ChatTicketPayload, ChatWho } from '../chat/ticket';
import { addReport, dmAllowed, dmDenied, dmThreads, muteUntil, reportsToday } from '../chat/store';
import { errorJson } from './errors';

export const chatRoutes = new Hono<AppEnv>();

/**
 * Phòng room của cụm worldId. worldId mặc định '' (Alpha) chỉ để code ngoài vùng api-world (routes/admin-chat.ts, virtual/**) chưa
 * truyền cụm vẫn biên dịch; code mới luôn truyền cụm.
 */
export const worldStub = (env: Env, room: number, worldId = '') => env.WORLD_CHAT.get(env.WORLD_CHAT.idFromName(worldRoomName(worldId, room)));
export const dmStub = (env: Env, a: string, b: string) => env.DIRECT_CHAT.get(env.DIRECT_CHAT.idFromName(dmName(a, b)));

const locked = (c: Context<AppEnv>) => c.json({ error: 'Chat mở ở ải 30', code: 'locked' }, 403);

function chatUnlocked(state: PlayerState): boolean {
  try {
    return isUnlocked(onlineWorldChat.feature, state, defaultContent());
  } catch {
    return false;
  }
}

/** Lớp D1 bạn bè ghi thẻ theo máy chủ của người gọi (hook bạn bè cũng vậy). */
const friendsDb = (c: Context<AppEnv>, now: number) =>
  new FriendsDb(c.env.DB, now, friendsData, { serverId: c.var.serverId, servers: [c.var.serverId] });

/** Người gửi từ state, mã người chơi (thẻ D1, chưa có thì ghi) và cấm chat. */
async function whoOf(c: Context<AppEnv>, playerId: string, state: PlayerState, now: number): Promise<ChatWho> {
  let code = '';
  try {
    code = (await friendsDb(c, now).ensure(playerId, async () => state)).code;
  } catch (e) {
    console.error('chat: không lấy được mã người chơi', e);
  }
  const p = state.profile;
  return {
    p: playerId, n: (p.name || 'Vô danh').slice(0, 40), a: (p.avatar ?? '').slice(0, 64), f: (p.frame ?? '').slice(0, 64), c: code,
    m: await muteUntil(c.env.DB, playerId, now)
  };
}

function wsUrl(c: Context<AppEnv>, path: string, ticket: string): string {
  const u = new URL(c.req.url);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.pathname = path;
  u.search = `?ticket=${encodeURIComponent(ticket)}`;
  return u.toString();
}

async function body(c: Context<AppEnv>): Promise<Record<string, unknown>> {
  try {
    const v = await c.req.json<unknown>();
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const peek = (env: Env, playerId: string) => env.PLAYER.get(env.PLAYER.idFromName(playerId)).peekState();

// Thế Giới

chatRoutes.post('/chat/ticket', async c => {
  const playerId = c.get('playerId');
  const b = await body(c);
  const channel = b['channel'] === 'recruit' ? 'recruit' : 'world';
  const state = await peek(c.env, playerId);
  if (!chatUnlocked(state)) return locked(c);
  const now = Date.now();
  const who = await whoOf(c, playerId, state, now);
  const max = onlineWorldChat.maxRooms;
  const want = typeof b['room'] === 'number' && Number.isInteger(b['room']) && b['room'] >= 1 && b['room'] <= max ? b['room'] : 0;
  const order = want ? [want, ...Array.from({ length: max }, (_, i) => i + 1).filter(n => n !== want)] : Array.from({ length: max }, (_, i) => i + 1);
  let room = 0;
  for (const n of order) {
    const r = await worldStub(c.env, n, c.var.worldId).reserve(playerId, now);
    if (r.ok) {
      room = n;
      break;
    }
  }
  if (!room) return c.json({ error: 'Kênh chat đang quá đông, thử lại sau', code: 'full' }, 503);
  const expiresAt = now + onlineWorldChat.ticketSeconds * 1000;
  const world = c.var.worldId ?? '';
  const payload: ChatTicketPayload = { k: 'w', ...who, r: room, h: channel, e: expiresAt, ...(world ? { w: world } : {}) };
  const ticket = await signChatTicket(chatSecret(c.env), payload);
  const out: ChatTicket = { ticket, url: wsUrl(c, '/v1/chat/ws', ticket), expiresAt, room };
  return c.json(out);
});

chatRoutes.get('/chat/recent', async c => {
  const ch = c.req.query('channel');
  const channel = ch === 'recruit' || ch === 'system' ? ch : 'world';
  const limit = Math.max(1, Math.min(50, Number(c.req.query('limit')) || 12));
  const roomQ = Number(c.req.query('room'));
  const room = Number.isInteger(roomQ) && roomQ >= 1 && roomQ <= onlineWorldChat.maxRooms ? roomQ : HUB_ROOM;
  return c.json({ messages: await worldStub(c.env, room, c.var.worldId).recent(channel, limit) });
});

chatRoutes.post('/chat/report', async c => {
  const playerId = c.get('playerId');
  const b = await body(c);
  if (typeof b['id'] !== 'string' || !isChannel(b['channel']) || !isReportReason(b['reason'])) return errorJson(c, 400, 'Báo cáo không hợp lệ');
  const report: ChatReportBody = { id: b['id'], channel: b['channel'], reason: b['reason'] };
  const ref = parseMsgId(report.id);
  if (!ref || (ref.kind === 'dm') !== (report.channel === 'dm')) return errorJson(c, 400, 'Id tin không hợp lệ');
  const now = Date.now();
  if ((await reportsToday(c.env.DB, playerId, now)) >= onlineWorldChat.reportPerDay) return errorJson(c, 429, 'Hôm nay bạn đã báo cáo nhiều rồi');
  let message;
  if (ref.kind === 'room') {
    if (ref.room > onlineWorldChat.maxRooms) return errorJson(c, 404, 'Không thấy tin này');
    message = await worldStub(c.env, ref.room, c.var.worldId).getMessage(ref.seq);
  } else {
    if (playerId !== ref.a && playerId !== ref.b) return errorJson(c, 403, 'Không thuộc hội thoại này');
    message = await dmStub(c.env, ref.a, ref.b).getMessage(ref.seq);
  }
  if (!message) return errorJson(c, 404, 'Không thấy tin này');
  if (message.playerId === playerId) return errorJson(c, 400, 'Không tự báo cáo tin của mình');
  const added = await addReport(c.env.DB, playerId, report, message, now, ref.kind === 'room' ? (c.var.worldId ?? '') : '');
  return c.json(added ? { ok: true } : { ok: true, already: true });
});

// Chat riêng

chatRoutes.get('/dm', async c => c.json(await dmThreads(c.env.DB, c.get('playerId'))));

chatRoutes.post('/dm/ticket', async c => {
  const playerId = c.get('playerId');
  const b = await body(c);
  const raw = typeof b['with'] === 'string' ? b['with'].trim().slice(0, 64) : '';
  if (!raw) return errorJson(c, 400, 'Thiếu người nhắn');
  const now = Date.now();
  const card = await friendsDb(c, now).resolve(raw);
  // Chưa có thẻ (người chưa chạy lệnh nào) thì nhận thẳng playerId; quan hệ bạn bè ở dưới quyết định.
  const other = card?.player_id ?? (PLAYER_ID_RE.test(raw) ? raw : '');
  if (!other) return errorJson(c, 404, 'Không có người chơi này');
  const pair = dmPair(playerId, other);
  if (!pair) return errorJson(c, 400, 'Không tự nhắn cho mình');
  const state = await peek(c.env, playerId);
  if (!chatUnlocked(state)) return locked(c);
  const denied = dmDenied(await dmAllowed(c.env.DB, playerId, other));
  if (denied) return c.json({ error: denied, code: 'denied' }, 403);
  const who = await whoOf(c, playerId, state, now);
  const expiresAt = now + onlineWorldChat.ticketSeconds * 1000;
  const ticket = await signChatTicket(chatSecret(c.env), { k: 'd', ...who, o: other, e: expiresAt });
  const out: ChatTicket = { ticket, url: wsUrl(c, '/v1/dm/ws', ticket), expiresAt, room: 0 };
  return c.json(out);
});

// WebSocket (không qua phiên)

async function upgrade(c: Context<AppEnv>, kind: 'w' | 'd'): Promise<Response> {
  if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') return errorJson(c, 426, 'Cần mở bằng WebSocket');
  const v = await verifyChatTicket(chatSecret(c.env), c.req.query('ticket') ?? '', Date.now());
  if (!v.ok) return c.json({ error: v.error === 'expired' ? 'Vé chat hết hạn' : 'Vé chat không hợp lệ', code: v.error }, 401);
  const p = v.payload;
  if (p.k !== kind) return c.json({ error: 'Vé chat không hợp lệ', code: 'malformed' }, 401);
  const headers = new Headers(c.req.raw.headers);
  headers.set('X-Chat-Who', encodeWho(p));
  if (p.k === 'w') {
    headers.set('X-Chat-Room', String(p.r));
    headers.set('X-Chat-Channel', p.h);
    return worldStub(c.env, p.r, p.w ?? '').fetch(new Request(c.req.url, { headers }));
  }
  const pair = dmPair(p.p, p.o);
  if (!pair) return c.json({ error: 'Vé chat không hợp lệ', code: 'malformed' }, 401);
  headers.set('X-Chat-Pair', dmName(pair[0], pair[1]));
  return dmStub(c.env, pair[0], pair[1]).fetch(new Request(c.req.url, { headers }));
}

export const chatWsRoutes = new Hono<AppEnv>();
chatWsRoutes.get('/chat/ws', c => upgrade(c, 'w'));
chatWsRoutes.get('/dm/ws', c => upgrade(c, 'd'));
