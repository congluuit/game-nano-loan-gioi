// Chat bang trong GuildActor. WebSocket Hibernation API: ctx.acceptWebSocket,
// tag theo playerId, gắn thông tin người gửi bằng serializeAttachment. Số liệu ở @nxt/data online/guildchat.ts.
// Luồng: routes/guild-chat.ts kiểm vé rồi chuyển yêu cầu nâng cấp vào đây kèm header X-Chat-Player, X-Chat-Name,
// X-Chat-Avatar (tên và ảnh mã hóa encodeURIComponent vì header chỉ nhận ASCII).
// Giao thức (@nxt/core net-guild.ts GuildChatClientMsg, GuildChatServerMsg), mỗi khung là một JSON:
//   server gửi ngay khi mở: { t: 'hello', messages: <tối đa keep tin, cũ trước mới sau>, online }
//   client { t: 'send', text, nonce? }      -> mọi người nhận { t: 'msg', message } (người gửi nhận kèm nonce)
//   client { t: 'sticker', sticker, nonce? } -> như trên, kind 'sticker'
//   client { t: 'ping' }                     -> { t: 'pong' } (khung đúng '{"t":"ping"}' được runtime trả luôn, không đánh thức DO)
//   lỗi: { t: 'error', error, nonce? } (quá dài, gửi quá nhanh, sticker lạ, khung hỏng); socket vẫn mở.
//   số người online đổi: { t: 'online', online } (đếm theo playerId, một người nhiều tab vẫn là một).
// Bị đuổi hay rời bang: server gửi { t: 'error', error } rồi đóng mã 4001 (chatEvict). Client không tự nối lại khi gặp 4001.
// Bảng SQLite: chat_msg (tin gần nhất, giữ keep dòng).
import type { GuildChatMessage, GuildChatServerMsg } from '@nxt/core';
import { guildData, onlineGuildChat } from '@nxt/data';
import type { Env } from '../env';
import { checkText, cleanNonce, compileBanned, rateAllowed, RATE_WINDOW_MS } from './guild-chat-core';
import { stickerBody } from '../chat/sticker';

/** Mã đóng socket khi người chơi rời hoặc bị đuổi khỏi bang. */
export const CLOSE_EVICTED = 4001;
/** Một người giữ tối đa chừng này socket (nhiều tab); mở thêm thì đóng cái cũ nhất. */
const MAX_SOCKETS_PER_PLAYER = 3;
/** Khung client lớn hơn thì bỏ. */
const MAX_FRAME = 4096;

interface Attachment {
  p: string;
  n: string;
  a: string;
}

type MsgRow = {
  seq: number;
  at: number;
  json: string;
};

const bannedRe = compileBanned(onlineGuildChat.banned);
const ready = new WeakSet<DurableObjectState>();

function sql(ctx: DurableObjectState): SqlStorage {
  const s = ctx.storage.sql;
  if (!ready.has(ctx)) {
    s.exec(`CREATE TABLE IF NOT EXISTS chat_msg (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      at INTEGER NOT NULL,
      player_id TEXT,
      json TEXT NOT NULL
    )`);
    s.exec('CREATE INDEX IF NOT EXISTS chat_msg_player ON chat_msg (player_id, at)');
    ready.add(ctx);
  }
  return s;
}

function attachment(ws: WebSocket): Attachment | null {
  try {
    const a = ws.deserializeAttachment() as Attachment | null;
    return a && typeof a.p === 'string' ? a : null;
  } catch {
    return null;
  }
}

function send(ws: WebSocket, msg: GuildChatServerMsg): void {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // Socket đang đóng: bỏ qua.
  }
}

function openSockets(ctx: DurableObjectState, except?: WebSocket): WebSocket[] {
  return ctx.getWebSockets().filter(ws => ws !== except && ws.readyState === WebSocket.OPEN);
}

function onlineCount(ctx: DurableObjectState, except?: WebSocket): number {
  const ids = new Set<string>();
  for (const ws of openSockets(ctx, except)) {
    const a = attachment(ws);
    if (a) ids.add(a.p);
  }
  return ids.size;
}

function broadcast(ctx: DurableObjectState, msg: GuildChatServerMsg, except?: WebSocket): void {
  const raw = JSON.stringify(msg);
  for (const ws of openSockets(ctx, except)) {
    try {
      ws.send(raw);
    } catch {
      // bỏ qua
    }
  }
}

function recent(ctx: DurableObjectState): GuildChatMessage[] {
  const rows = sql(ctx)
    .exec<MsgRow>('SELECT seq, at, json FROM chat_msg ORDER BY seq DESC LIMIT ?', onlineGuildChat.keep)
    .toArray();
  return rows.reverse().map(r => ({ ...(JSON.parse(r.json) as Omit<GuildChatMessage, 'id'>), id: String(r.seq) }));
}

/** Ghi tin, cắt bảng về keep dòng, trả tin có id. */
function store(ctx: DurableObjectState, m: Omit<GuildChatMessage, 'id'>): GuildChatMessage {
  const s = sql(ctx);
  const row = s
    .exec<{ seq: number }>('INSERT INTO chat_msg (at, player_id, json) VALUES (?, ?, ?) RETURNING seq', m.at, m.playerId ?? null, JSON.stringify(m))
    .one();
  s.exec('DELETE FROM chat_msg WHERE seq <= ?', row.seq - onlineGuildChat.keep);
  return { ...m, id: String(row.seq) };
}

function recentTimes(ctx: DurableObjectState, playerId: string, now: number): number[] {
  return sql(ctx)
    .exec<{ at: number }>('SELECT at FROM chat_msg WHERE player_id = ? AND at > ?', playerId, now - RATE_WINDOW_MS)
    .toArray()
    .map(r => r.at);
}

function decodeHeader(v: string | null): string {
  if (!v) return '';
  try {
    return decodeURIComponent(v);
  } catch {
    return '';
  }
}

export async function chatFetch(ctx: DurableObjectState, _env: Env, req: Request): Promise<Response> {
  if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Cần WebSocket', { status: 426 });
  const playerId = req.headers.get('X-Chat-Player') ?? '';
  if (!playerId) return new Response('Thiếu người chơi', { status: 400 });
  const att: Attachment = {
    p: playerId,
    n: decodeHeader(req.headers.get('X-Chat-Name')).slice(0, 40),
    a: decodeHeader(req.headers.get('X-Chat-Avatar')).slice(0, 64)
  };
  ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));

  // Một người mở quá nhiều tab: đóng socket cũ nhất.
  const mine = ctx.getWebSockets(playerId);
  for (let i = 0; i <= mine.length - MAX_SOCKETS_PER_PLAYER; i++) {
    try {
      mine[i]!.close(1000, 'Mở ở nơi khác');
    } catch {
      // bỏ qua
    }
  }

  const before = onlineCount(ctx);
  const pair = new WebSocketPair();
  const server = pair[1];
  ctx.acceptWebSocket(server, [playerId]);
  server.serializeAttachment(att);
  const online = onlineCount(ctx);
  send(server, { t: 'hello', messages: recent(ctx), online });
  if (online !== before) broadcast(ctx, { t: 'online', online }, server);
  return new Response(null, { status: 101, webSocket: pair[0] });
}

export async function chatMessage(ctx: DurableObjectState, env: Env, ws: WebSocket, msg: string | ArrayBuffer): Promise<void> {
  const who = attachment(ws);
  if (!who) {
    ws.close(1011, 'Mất thông tin phiên');
    return;
  }
  if (typeof msg !== 'string' || msg.length > MAX_FRAME) {
    send(ws, { t: 'error', error: 'Khung không hợp lệ' });
    return;
  }
  let data: Record<string, unknown>;
  try {
    const v = JSON.parse(msg) as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not object');
    data = v as Record<string, unknown>;
  } catch {
    send(ws, { t: 'error', error: 'Khung không phải JSON' });
    return;
  }
  const nonce = cleanNonce(data.nonce);
  const fail = (error: string) => send(ws, nonce ? { t: 'error', error, nonce } : { t: 'error', error });

  if (data.t === 'ping') {
    send(ws, { t: 'pong' });
    return;
  }
  if (data.t !== 'send' && data.t !== 'sticker') {
    fail('Lệnh chat không rõ');
    return;
  }

  const now = Date.now();
  if (!rateAllowed(recentTimes(ctx, who.p, now), now, onlineGuildChat.perMinute)) {
    fail('Gửi nhanh quá, chờ chút rồi gửi tiếp');
    return;
  }

  let body: Omit<GuildChatMessage, 'id'>;
  const base = { at: now, playerId: who.p, name: who.n, ...(who.a ? { avatar: who.a } : {}) };
  if (data.t === 'send') {
    const r = checkText(data.text, onlineGuildChat.maxLen, bannedRe);
    if (!r.ok) {
      fail(r.error);
      return;
    }
    body = { ...base, kind: 'text', text: r.text };
  } else {
    const r = await stickerBody(env, who.p, data.sticker);
    if (!r.ok) {
      fail(r.error);
      return;
    }
    // Đọc kho có chờ, nhiều tin gửi cùng lúc có thể đã lọt qua lần đếm trên.
    if (!rateAllowed(recentTimes(ctx, who.p, Date.now()), Date.now(), onlineGuildChat.perMinute)) {
      fail('Gửi nhanh quá, chờ chút rồi gửi tiếp');
      return;
    }
    body = { ...base, ...r.body };
  }

  const message = store(ctx, body);
  broadcast(ctx, { t: 'msg', message }, ws);
  send(ws, nonce ? { t: 'msg', message, nonce } : { t: 'msg', message });
}

export async function chatClose(ctx: DurableObjectState, _env: Env, ws: WebSocket, code: number, _reason: string, _wasClean: boolean): Promise<void> {
  try {
    // compatibility_date mới tự trả khung đóng; gọi thêm để chắc với cấu hình cũ.
    ws.close(code === 1005 || code === 1006 ? 1000 : code, 'Đóng');
  } catch {
    // đã đóng
  }
  const who = attachment(ws);
  // Người này còn tab khác thì số online không đổi.
  if (who && ctx.getWebSockets(who.p).some(o => o !== ws && o.readyState === WebSocket.OPEN)) return;
  broadcast(ctx, { t: 'online', online: onlineCount(ctx, ws) }, ws);
}

/**
 * Server nói thay một thành viên (người chơi ảo, GuildActor.postAs). Cùng luật với tin gửi qua
 * socket ('send'): giới hạn perMinute theo người, làm sạch chữ, độ dài maxLen, lọc từ cấm; lưu chat_msg rồi phát { t: 'msg' }
 * cho mọi socket đang mở. Không đổi giao thức client. Hàm đồng bộ nên nhiều lời gọi cùng lúc không chen nhau giữa lúc đếm và lúc ghi.
 */
export function chatPostAs(
  ctx: DurableObjectState, who: { playerId: string; name: string; avatar: string }, raw: unknown, now = Date.now()
): { ok: true; message: GuildChatMessage } | { ok: false; error: string } {
  if (!rateAllowed(recentTimes(ctx, who.playerId, now), now, onlineGuildChat.perMinute)) {
    return { ok: false, error: 'Gửi nhanh quá, chờ chút rồi gửi tiếp' };
  }
  const r = checkText(raw, onlineGuildChat.maxLen, bannedRe);
  if (!r.ok) return r;
  const avatar = who.avatar.slice(0, 64);
  const message = store(ctx, {
    at: now, playerId: who.playerId, name: who.name.slice(0, 40), ...(avatar ? { avatar } : {}), kind: 'text', text: r.text
  });
  broadcast(ctx, { t: 'msg', message });
  return { ok: true, message };
}

export async function chatSystem(ctx: DurableObjectState, _env: Env, text: string): Promise<GuildChatMessage | null> {
  const t = text.normalize('NFC').trim();
  if (!t) return null;
  const message = store(ctx, { at: Date.now(), kind: 'system', text: t.slice(0, 500) });
  broadcast(ctx, { t: 'msg', message });
  return message;
}

export async function chatEvict(ctx: DurableObjectState, playerId: string): Promise<void> {
  const mine = ctx.getWebSockets(playerId);
  if (!mine.length) return;
  for (const ws of mine) {
    send(ws, { t: 'error', error: 'Bạn không còn ở bang này' });
    try {
      ws.close(CLOSE_EVICTED, 'Rời bang');
    } catch {
      // bỏ qua
    }
  }
  broadcast(ctx, { t: 'online', online: onlineCount(ctx) });
}
