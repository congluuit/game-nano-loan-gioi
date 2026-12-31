// Chat Thế Giới. Một Durable Object mỗi phòng của mỗi cụm, tên `<cụm>/room:<n>`
// (chat/core.ts worldRoomName, Alpha giữ `room:<n>`), n từ 1; phòng 1 của cụm kiêm "trung tâm" (hub): nhớ các phòng đang dùng (chat_rooms), giới hạn và gom tin Hệ Thống, phát tin Hệ Thống và lệnh
// cấm chat tới mọi phòng. Giao thức ở @nxt/core net-chat.ts, số liệu ở @nxt/data online/worldchat.ts.
// WebSocket Hibernation như chat bang: routes/chat.ts kiểm vé rồi chuyển yêu cầu nâng cấp vào đây kèm header X-Chat-Who (người
// nối, chat/ticket.ts encodeWho) và X-Chat-Channel (world hay recruit: kênh mặc định khi tin không ghi channel, và kênh được gửi
// đủ keep tin trong hello). Mỗi socket nhận tin của cả ba kênh world, recruit, system (client lọc theo tab).
//   server gửi ngay khi mở: { t: 'hello', room, messages, online, muteUntil? }: keep tin của kênh mặc định, helloSide tin của mỗi
//     kênh còn lại, xếp theo thứ tự gửi.
//   client { t: 'send', channel?, text, attach?, nonce? } -> mọi người nhận { t: 'msg', message } (người gửi nhận kèm nonce).
//     Có attach thì text được rỗng. Kênh recruit luôn kèm thẻ bang của người gửi (thiếu thì server tự gắn, không ở bang thì lỗi).
//   client { t: 'sticker', channel?, sticker, nonce? } như trên, kind 'sticker' (sticker của chat bang, guild.json).
//   client '{"t":"ping"}' -> '{"t":"pong"}' (runtime trả, không đánh thức DO).
//   lỗi: { t: 'error', error, nonce?, retryAt? }: cấm chat (retryAt là lúc hết cấm), gửi nhanh (retryAt là lúc gửi lại được),
//     lặp, quá dài, đính kèm sai. Socket vẫn mở.
//   { t: 'online', online }: số người (theo playerId) đổi, phát tối đa mỗi onlineEverySec giây bằng alarm.
//   { t: 'deleted', id }: admin xóa tin.
// Bảng SQLite: chat_msg (tin, giữ keep tin mỗi kênh), chat_sent (lịch sử gửi của từng người cho luật tốc độ, lặp; dọn theo giờ),
// chat_meta (số phòng, online đã phát, mốc báo hub), chat_rooms, sys_sent, sys_pending (chỉ phòng 1).
import { DurableObject } from 'cloudflare:workers';
import type { ChatAttach, ChatMessage, ChatServerMsg } from '@nxt/core';
import { guildData, onlineGuildChat, onlineWorldChat } from '@nxt/data';
import type { Env } from '../env';
import { checkText, cleanNonce, compileBanned, validSticker } from './guild-chat-core';
import { isMemeSticker, stickerBody } from '../chat/sticker';
import type { StickerBody } from '../chat/sticker';
import {
  attachShape, dupKey, flushTexts, gateWindowMs, HUB_ROOM, roomMsgId, roomOfName, sendGate, systemMessage, systemText,
  throttleDecision, worldRoomName
} from '../chat/core';
import { bindWorld } from '../servers/world-objects';
import type { SentRow, SystemEvent } from '../chat/core';
import { decodeWho } from '../chat/ticket';
import type { ChatWho } from '../chat/ticket';
import { guildCard, resolveAttach } from '../chat/attach';
import { isWiped, probeObject, wipeObject } from './ops/do-ops';
import type { ObjectProbe } from './ops/do-ops';

/** Một người giữ tối đa chừng này socket mỗi phòng; mở thêm thì đóng cái cũ nhất. */
const MAX_SOCKETS_PER_PLAYER = 2;
const MAX_FRAME = 4096;
/** Hub quên phòng không ai xin vé chừng này lâu. */
const ROOM_FORGET_MS = 7 * 86_400_000;
/** Phòng khác báo hub tối đa mỗi chừng này. */
const NOTE_HUB_MS = 3_600_000;
/** Trang admin. */
export const ADMIN_PAGE = 100;

type Att = ChatWho & { h: 'world' | 'recruit' };
type WorldChannel = 'world' | 'recruit' | 'system';

export type PostResult = { ok: true; message: ChatMessage } | { ok: false; error: string; retryAt?: number };

const bannedRe = compileBanned(onlineGuildChat.banned);

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS chat_msg (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, channel TEXT NOT NULL, at INTEGER NOT NULL, player_id TEXT, json TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS chat_msg_channel ON chat_msg (channel, seq)',
  'CREATE TABLE IF NOT EXISTS chat_sent (player_id TEXT NOT NULL, at INTEGER NOT NULL, channel TEXT NOT NULL, dup TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS chat_sent_player ON chat_sent (player_id, at)',
  'CREATE INDEX IF NOT EXISTS chat_sent_at ON chat_sent (at)',
  'CREATE TABLE IF NOT EXISTS chat_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS chat_rooms (room INTEGER PRIMARY KEY, seen_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS sys_sent (at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS sys_pending (seq INTEGER PRIMARY KEY AUTOINCREMENT, json TEXT NOT NULL)'
];

function attachment(ws: WebSocket): Att | null {
  try {
    const a = ws.deserializeAttachment() as Att | null;
    return a && typeof a.p === 'string' ? a : null;
  } catch {
    return null;
  }
}

function send(ws: WebSocket, msg: ChatServerMsg): void {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // socket đang đóng
  }
}

const isWorldSend = (c: unknown): c is 'world' | 'recruit' => c === 'world' || c === 'recruit';

export class WorldChat extends DurableObject<Env> {
  private readonly sql: SqlStorage;
  /** Vé vừa cấp chưa nối: playerId -> hết hạn (ms). Mất khi DO bị gỡ khỏi bộ nhớ: chỉ để không xếp quá roomCap lúc đông. */
  private readonly reserved = new Map<string, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    for (const s of SCHEMA) this.sql.exec(s);
    const n = roomOfName(ctx.id.name);
    // Cụm của phòng (hub, phòng khác cùng cụm), ghi sổ world_objects một lần. Phòng đã xóa sạch (bia mộ) thì
    // không ghi lại dòng meta.
    void ctx.blockConcurrencyWhile(async () => {
      if (n && !(await isWiped(ctx.storage))) this.sql.exec("INSERT OR REPLACE INTO chat_meta (k, v) VALUES ('room', ?)", String(n));
      this.worldId = await bindWorld(ctx, env, 'WORLD_CHAT');
    });
  }

  // Vận hành máy chủ (objects/ops/do-ops.ts)

  /** Xóa sạch DO (WebSocket, alarm, KV, SQLite) rồi ghi bia mộ; lần dựng sau không tạo lại dữ liệu mặc định. */
  async opsWipe(): Promise<void> {
    await wipeObject(this.ctx);
  }

  /** Đếm dữ liệu còn lại cho Dò rác (không ghi gì). */
  async opsProbe(): Promise<ObjectProbe> {
    return probeObject(this.ctx.storage);
  }

  /** Cụm của phòng (Alpha là ''). */
  private worldId = '';

  // Tiện ích

  private meta(k: string): string | null {
    return this.sql.exec<{ v: string }>('SELECT v FROM chat_meta WHERE k = ?', k).toArray()[0]?.v ?? null;
  }

  private setMeta(k: string, v: string | number): void {
    this.sql.exec('INSERT OR REPLACE INTO chat_meta (k, v) VALUES (?, ?)', k, String(v));
  }

  private room(): number {
    return roomOfName(this.ctx.id.name) || Number(this.meta('room')) || HUB_ROOM;
  }

  private openSockets(except?: WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter(ws => ws !== except && ws.readyState === WebSocket.OPEN);
  }

  private onlineCount(except?: WebSocket): number {
    const ids = new Set<string>();
    for (const ws of this.openSockets(except)) {
      const a = attachment(ws);
      if (a) ids.add(a.p);
    }
    return ids.size;
  }

  private broadcast(msg: ChatServerMsg, except?: WebSocket): void {
    const raw = JSON.stringify(msg);
    for (const ws of this.openSockets(except)) {
      try {
        ws.send(raw);
      } catch {
        // bỏ qua
      }
    }
  }

  private rows(channel: WorldChannel, limit: number, beforeAt?: number): ChatMessage[] {
    const room = this.room();
    const q = beforeAt !== undefined
      ? this.sql.exec<{ seq: number; json: string }>('SELECT seq, json FROM chat_msg WHERE channel = ? AND at < ? ORDER BY seq DESC LIMIT ?', channel, beforeAt, limit)
      : this.sql.exec<{ seq: number; json: string }>('SELECT seq, json FROM chat_msg WHERE channel = ? ORDER BY seq DESC LIMIT ?', channel, limit);
    return q.toArray().map(r => ({ ...(JSON.parse(r.json) as Omit<ChatMessage, 'id'>), id: roomMsgId(room, r.seq) }));
  }

  private helloMessages(main: 'world' | 'recruit'): ChatMessage[] {
    const d = onlineWorldChat;
    const all = (['world', 'recruit', 'system'] as const).flatMap(ch => this.rows(ch, ch === main ? d.keep : d.helloSide));
    return all.sort((a, b) => a.at - b.at || seqOf(a.id) - seqOf(b.id));
  }

  /** Ghi tin, cắt kênh về keep tin, ghi lịch sử gửi. */
  private store(m: Omit<ChatMessage, 'id'>, dup: string): ChatMessage {
    const row = this.sql
      .exec<{ seq: number }>('INSERT INTO chat_msg (channel, at, player_id, json) VALUES (?, ?, ?, ?) RETURNING seq', m.channel, m.at, m.playerId ?? null, JSON.stringify(m))
      .one();
    this.sql.exec(
      'DELETE FROM chat_msg WHERE channel = ? AND seq <= (SELECT seq FROM chat_msg WHERE channel = ? ORDER BY seq DESC LIMIT 1 OFFSET ?)',
      m.channel, m.channel, onlineWorldChat.keep
    );
    if (m.playerId) {
      this.sql.exec('DELETE FROM chat_sent WHERE at < ?', m.at - gateWindowMs());
      this.sql.exec('INSERT INTO chat_sent (player_id, at, channel, dup) VALUES (?, ?, ?, ?)', m.playerId, m.at, m.channel, dup);
    }
    return { ...m, id: roomMsgId(this.room(), row.seq) };
  }

  private sentRows(playerId: string, now: number): SentRow[] {
    return this.sql
      .exec<{ at: number; channel: string; dup: string }>('SELECT at, channel, dup FROM chat_sent WHERE player_id = ? AND at > ? ORDER BY at DESC', playerId, now - gateWindowMs())
      .toArray().map(r => ({ at: Number(r.at), channel: r.channel as SentRow['channel'], dup: r.dup }));
  }

  private async scheduleAlarm(at: number): Promise<void> {
    const cur = await this.ctx.storage.getAlarm();
    if (cur === null || cur > at) await this.ctx.storage.setAlarm(at);
  }

  private scheduleOnline(): Promise<void> {
    return this.scheduleAlarm(Date.now() + onlineWorldChat.onlineEverySec * 1000);
  }

  private hub() {
    return this.env.WORLD_CHAT.get(this.env.WORLD_CHAT.idFromName(worldRoomName(this.worldId, HUB_ROOM)));
  }

  private roomStub(n: number) {
    return this.env.WORLD_CHAT.get(this.env.WORLD_CHAT.idFromName(worldRoomName(this.worldId, n)));
  }

  // Vé, phòng

  /**
   * Giữ chỗ cho playerId trước khi cấp vé: đã nối ở phòng này thì luôn được; còn lại khi số người (online cộng vé chưa nối) dưới
   * roomCap. Phòng khác 1 báo hub mình đang dùng (tối đa mỗi giờ một lần).
   */
  async reserve(playerId: string, now = Date.now()): Promise<{ ok: boolean; online: number }> {
    const online = this.onlineCount();
    for (const [p, until] of this.reserved) if (until <= now) this.reserved.delete(p);
    const here = this.ctx.getWebSockets(playerId).some(ws => ws.readyState === WebSocket.OPEN);
    if (!here && !this.reserved.has(playerId) && online + this.reserved.size >= onlineWorldChat.roomCap) return { ok: false, online };
    this.reserved.set(playerId, now + onlineWorldChat.ticketSeconds * 1000);
    const room = this.room();
    if (room !== HUB_ROOM && Number(this.meta('hub_noted') ?? 0) < now - NOTE_HUB_MS) {
      this.setMeta('hub_noted', now);
      try {
        await this.hub().noteRoom(room, now);
      } catch (e) {
        console.error(`worldchat: phòng ${room} không báo được hub`, e);
      }
    } else if (room === HUB_ROOM) {
      this.noteRoomLocal(room, now);
    }
    return { ok: true, online };
  }

  private noteRoomLocal(room: number, now: number): void {
    this.sql.exec('INSERT OR REPLACE INTO chat_rooms (room, seen_at) VALUES (?, ?)', room, now);
  }

  /** Hub: phòng room đang được dùng. */
  async noteRoom(room: number, now = Date.now()): Promise<void> {
    if (room >= 1 && room <= onlineWorldChat.maxRooms) this.noteRoomLocal(room, now);
  }

  /** Hub: các phòng còn dùng (luôn có phòng 1). */
  async activeRooms(now = Date.now()): Promise<number[]> {
    const rows = this.sql.exec<{ room: number }>('SELECT room FROM chat_rooms WHERE seen_at > ? ORDER BY room', now - ROOM_FORGET_MS).toArray();
    return [...new Set([HUB_ROOM, ...rows.map(r => Number(r.room))])].sort((a, b) => a - b);
  }

  async stats(): Promise<{ room: number; online: number }> {
    return { room: this.room(), online: this.onlineCount() };
  }

  // WebSocket

  override async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Cần WebSocket', { status: 426 });
    const who = decodeWho(req.headers.get('X-Chat-Who'));
    if (!who) return new Response('Thiếu người chơi', { status: 400 });
    const roomHeader = Number(req.headers.get('X-Chat-Room'));
    if (!this.meta('room') && roomHeader >= 1) this.setMeta('room', roomHeader);
    const h = req.headers.get('X-Chat-Channel') === 'recruit' ? 'recruit' : 'world';
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));

    const mine = this.ctx.getWebSockets(who.p);
    for (let i = 0; i <= mine.length - MAX_SOCKETS_PER_PLAYER; i++) {
      try {
        mine[i]!.close(1000, 'Mở ở nơi khác');
      } catch {
        // bỏ qua
      }
    }
    this.reserved.delete(who.p);
    const pair = new WebSocketPair();
    const server = pair[1];
    this.ctx.acceptWebSocket(server, [who.p]);
    const att: Att = { ...who, h };
    server.serializeAttachment(att);
    const now = Date.now();
    send(server, {
      t: 'hello', room: this.room(), messages: this.helloMessages(h), online: this.onlineCount(),
      ...(who.m > now ? { muteUntil: who.m } : {})
    });
    await this.scheduleOnline();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(ws: WebSocket, msg: string | ArrayBuffer): Promise<void> {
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
    const nonce = cleanNonce(data['nonce']);
    if (data['t'] === 'ping') {
      send(ws, { t: 'pong' });
      return;
    }
    const res = await this.handleSend(who, data);
    if (!res.ok) {
      send(ws, { t: 'error', error: res.error, ...(nonce ? { nonce } : {}), ...(res.retryAt ? { retryAt: res.retryAt } : {}) });
      return;
    }
    this.broadcast({ t: 'msg', message: res.message }, ws);
    send(ws, nonce ? { t: 'msg', message: res.message, nonce } : { t: 'msg', message: res.message });
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'Đóng');
    } catch {
      // đã đóng
    }
    await this.scheduleOnline();
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws, 1011);
  }

  /** Kiểm và dựng một tin của người chơi (chưa ghi). Phần cần mạng (đính kèm) chạy trước, luật tốc độ kiểm lại ngay trước lúc ghi. */
  private async handleSend(who: Att, data: Record<string, unknown>): Promise<PostResult> {
    if (data['t'] !== 'send' && data['t'] !== 'sticker') return { ok: false, error: 'Lệnh chat không rõ' };
    const channel = data['channel'] === undefined ? who.h : data['channel'];
    if (!isWorldSend(channel)) return { ok: false, error: 'Kênh này không gửi được' };
    let text = '';
    let masked = false;
    let sticker = '';
    let attach: ChatAttach | undefined;
    if (data['t'] === 'send') {
      const hasAttach = data['attach'] !== undefined && data['attach'] !== null;
      const raw = data['text'];
      if (!(hasAttach && (raw === undefined || raw === '' || raw === null))) {
        const r = checkText(raw, onlineWorldChat.maxLen, bannedRe);
        if (!r.ok) return r;
        text = r.text;
        masked = r.masked;
      }
      if (hasAttach) {
        const shape = attachShape(data['attach']);
        if (!shape.ok) return shape;
        attach = shape.attach;
      }
    } else {
      if (!validSticker(data['sticker'], guildData.stickers) && !isMemeSticker(data['sticker'])) return { ok: false, error: 'Sticker không có' };
      sticker = data['sticker'];
    }
    const dup = sticker ? `sticker:${sticker}` : dupKey(text);
    const pre = sendGate(this.sentRows(who.p, Date.now()), channel, dup, Date.now(), who.m);
    if (!pre.ok) return pre;
    let stk: StickerBody | undefined;
    if (sticker) {
      const r = await stickerBody(this.env, who.p, sticker);
      if (!r.ok) return r;
      stk = r.body;
    }
    try {
      if (attach) {
        const r = await resolveAttach(this.env, who.p, attach, channel);
        if (!r.ok) return r;
        attach = r.attach;
      } else if (channel === 'recruit') {
        const state = await this.env.PLAYER.get(this.env.PLAYER.idFromName(who.p)).peekState();
        const r = await guildCard(this.env, state);
        if (!r.ok) return r;
        attach = r.attach;
      }
    } catch (e) {
      console.error('worldchat: đính kèm lỗi', e);
      return { ok: false, error: 'Không kiểm được đính kèm, thử lại sau' };
    }
    if (channel === 'recruit' && attach?.kind !== 'guild') return { ok: false, error: 'Tin tuyển bang cần kèm thẻ bang' };
    // Mute có thể vừa đổi trong lúc chờ (admin cấm): đọc lại attachment không được (who là bản sao), dùng giá trị mới nhất ở socket.
    const now = Date.now();
    const gate = sendGate(this.sentRows(who.p, now), channel, dup, now, this.liveMute(who.p, who.m));
    if (!gate.ok) return gate;
    const message = this.store({
      at: now, channel, kind: 'text', playerId: who.p, name: who.n,
      ...(who.a ? { avatar: who.a } : {}), ...(who.f ? { frame: who.f } : {}), ...(who.c ? { code: who.c } : {}),
      ...(text ? { text } : {}), ...stk, ...(attach ? { attach } : {}), ...(masked ? { masked: true } : {})
    }, dup);
    return { ok: true, message };
  }

  private liveMute(playerId: string, fallback: number): number {
    for (const ws of this.ctx.getWebSockets(playerId)) {
      const a = attachment(ws);
      if (a) return a.m;
    }
    return fallback;
  }

  // Server nói thay (người ảo, admin)

  /**
   * Người ảo hay admin nói thay who (cùng luật tốc độ, lặp, lọc, độ dài như socket; không có đính kèm), phát cho mọi socket.
   * Route admin chỉ gọi cho người ảo.
   */
  async postAs(who: ChatWho, channel: 'world' | 'recruit', text: string, now = Date.now()): Promise<PostResult> {
    const r = checkText(text, onlineWorldChat.maxLen, bannedRe);
    if (!r.ok) return r;
    const dup = dupKey(r.text);
    const gate = sendGate(this.sentRows(who.p, now), channel, dup, now, who.m);
    if (!gate.ok) return gate;
    const message = this.store({
      at: now, channel, kind: 'text', playerId: who.p, name: who.n.slice(0, 40),
      ...(who.a ? { avatar: who.a } : {}), ...(who.f ? { frame: who.f } : {}), ...(who.c ? { code: who.c } : {}),
      text: r.text, ...(r.masked ? { masked: true } : {})
    }, dup);
    this.broadcast({ t: 'msg', message });
    return { ok: true, message };
  }

  // Tin Hệ Thống

  /** Ghi và phát một tin Hệ Thống ở phòng này. */
  async postSystem(text: string, now = Date.now()): Promise<ChatMessage | null> {
    const m = systemMessage(text, now);
    if (!m.text) return null;
    const message = this.store(m, '');
    this.broadcast({ t: 'msg', message });
    return message;
  }

  /** Hub: phát tin Hệ Thống tới mọi phòng đang dùng. Trả số phòng đã phát. */
  async systemAll(text: string, now = Date.now()): Promise<number> {
    let n = 0;
    for (const room of await this.activeRooms(now)) {
      try {
        if (room === this.room()) await this.postSystem(text, now);
        else await this.roomStub(room).postSystem(text, now);
        n++;
      } catch (e) {
        console.error(`worldchat: phòng ${room} không nhận tin Hệ Thống`, e);
      }
    }
    return n;
  }

  /** Hub: sự kiện Hệ Thống từ hook (ra UR, lên top 10). Quá systemPerMinute thì xếp hàng, alarm gom. */
  async systemEvent(ev: SystemEvent, now = Date.now()): Promise<'sent' | 'queued'> {
    const sent = this.sql.exec<{ at: number }>('SELECT at FROM sys_sent WHERE at > ?', now - 60_000).toArray().map(r => Number(r.at));
    const pending = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM sys_pending').one().n;
    const d = throttleDecision(sent, pending, now, onlineWorldChat.systemPerMinute);
    if (d.now) {
      this.markSysSent(now);
      await this.systemAll(systemText(ev), now);
      return 'sent';
    }
    this.sql.exec('INSERT INTO sys_pending (json) VALUES (?)', JSON.stringify(ev));
    const due = Number(this.meta('sys_flush_at') ?? 0);
    if (!due || due > d.flushAt) this.setMeta('sys_flush_at', d.flushAt);
    await this.scheduleAlarm(d.flushAt);
    return 'queued';
  }

  private markSysSent(now: number): void {
    this.sql.exec('DELETE FROM sys_sent WHERE at < ?', now - 120_000);
    this.sql.exec('INSERT INTO sys_sent (at) VALUES (?)', now);
  }

  private async flushSystem(now: number): Promise<number> {
    const due = Number(this.meta('sys_flush_at') ?? 0);
    if (!due || due > now) return 0;
    const evs = this.sql.exec<{ json: string }>('SELECT json FROM sys_pending ORDER BY seq').toArray().map(r => JSON.parse(r.json) as SystemEvent);
    this.sql.exec('DELETE FROM sys_pending');
    this.sql.exec("DELETE FROM chat_meta WHERE k = 'sys_flush_at'");
    const texts = flushTexts(evs);
    for (const t of texts) {
      this.markSysSent(now);
      await this.systemAll(t, now);
    }
    return texts.length;
  }

  override async alarm(): Promise<void> {
    const now = Date.now();
    const online = this.onlineCount();
    if (String(online) !== this.meta('online')) {
      this.setMeta('online', online);
      this.broadcast({ t: 'online', online });
    }
    await this.flushSystem(now);
    const due = Number(this.meta('sys_flush_at') ?? 0);
    if (due) await this.ctx.storage.setAlarm(Math.max(now + 1000, due));
  }

  // Admin

  /** Trang tin cho admin: channel world gồm cả tin Hệ Thống; before là at (ms), trả tin cũ hơn. */
  async page(channel: 'world' | 'recruit', beforeAt?: number, limit = ADMIN_PAGE): Promise<ChatMessage[]> {
    const chans: WorldChannel[] = channel === 'world' ? ['world', 'system'] : ['recruit'];
    const all = chans.flatMap(ch => this.rows(ch, limit, beforeAt));
    return all.sort((a, b) => b.at - a.at || seqOf(b.id) - seqOf(a.id)).slice(0, limit).reverse();
  }

  async getMessage(seq: number): Promise<ChatMessage | null> {
    const r = this.sql.exec<{ json: string }>('SELECT json FROM chat_msg WHERE seq = ?', seq).toArray()[0];
    return r ? { ...(JSON.parse(r.json) as Omit<ChatMessage, 'id'>), id: roomMsgId(this.room(), seq) } : null;
  }

  /** Xóa tin seq và báo mọi socket { t: 'deleted' }. Không có tin thì false. */
  async remove(seq: number): Promise<boolean> {
    const n = this.sql.exec('DELETE FROM chat_msg WHERE seq = ?', seq).rowsWritten;
    if (!n) return false;
    this.broadcast({ t: 'deleted', id: roomMsgId(this.room(), seq) });
    return true;
  }

  /** Cập nhật cấm chat cho socket đang mở của playerId ở phòng này (until 0 là gỡ). */
  async mute(playerId: string, until: number): Promise<number> {
    const list = this.ctx.getWebSockets(playerId);
    for (const ws of list) {
      const a = attachment(ws);
      if (!a) continue;
      ws.serializeAttachment({ ...a, m: until });
      if (until > Date.now()) send(ws, { t: 'error', error: 'Bạn bị cấm chat', retryAt: until });
    }
    return list.length;
  }

  /** Hub: báo cấm chat tới mọi phòng. */
  async muteAll(playerId: string, until: number, now = Date.now()): Promise<void> {
    for (const room of await this.activeRooms(now)) {
      try {
        if (room === this.room()) await this.mute(playerId, until);
        else await this.roomStub(room).mute(playerId, until);
      } catch (e) {
        console.error(`worldchat: phòng ${room} không nhận cấm chat`, e);
      }
    }
  }

  /** Hub: số người mỗi phòng đang dùng. */
  async roomStats(now = Date.now()): Promise<Array<{ room: number; online: number }>> {
    const out: Array<{ room: number; online: number }> = [];
    for (const room of await this.activeRooms(now)) {
      try {
        out.push(room === this.room() ? { room, online: this.onlineCount() } : await this.roomStub(room).stats());
      } catch {
        out.push({ room, online: 0 });
      }
    }
    return out;
  }

  /** Tin gần nhất của một kênh (route GET /v1/chat/recent). */
  async recent(channel: WorldChannel, limit: number): Promise<ChatMessage[]> {
    return this.rows(channel, Math.max(1, Math.min(50, limit))).reverse();
  }
}

function seqOf(id: string): number {
  const dot = id.lastIndexOf('.');
  return Number(id.slice(dot + 1)) || 0;
}
