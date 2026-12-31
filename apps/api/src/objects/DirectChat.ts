// Chat riêng. Một Durable Object mỗi cặp, tên `dm:<a>~<b>` với a < b (chat/core.ts dmName).
// routes/chat.ts cấp vé chỉ khi hai người là bạn và không ai chặn ai (D1), rồi chuyển yêu cầu nâng cấp vào đây kèm
// X-Chat-Who. Giao thức như WorldChat (net-chat.ts), kênh 'dm', không có thẻ bang:
//   hello { t: 'hello', room: 0, messages: <tối đa dmKeep tin>, online: <số người của cặp đang mở, 0 đến 2> }
//   send, sticker như WorldChat; dmPerMinute tin mỗi phút mỗi người, dài tối đa dmMaxLen, lọc từ cấm, đính kèm hero, team, clip.
//   Mỗi tin kiểm lại quan hệ ở D1 (nhớ trong bộ nhớ RELATION_TTL_MS): hết là bạn hay bị chặn thì báo lỗi rồi đóng mã 4001.
// Chưa đọc: mỗi tin ghi chỉ mục D1 dm_threads (chat/store.ts dmIndex), người nhận không mở hội thoại thì cộng unread; mở hội thoại
// (nối socket) thì unread của mình về 0.
// Bảng SQLite: dm_msg (giữ dmKeep tin).
import { DurableObject } from 'cloudflare:workers';
import type { ChatAttach, ChatMessage, ChatServerMsg } from '@nxt/core';
import { guildData, onlineGuildChat, onlineWorldChat } from '@nxt/data';
import type { Env } from '../env';
import { checkText, cleanNonce, compileBanned, rateAllowed, RATE_WINDOW_MS, validSticker } from './guild-chat-core';
import { isMemeSticker, stickerBody } from '../chat/sticker';
import type { StickerBody } from '../chat/sticker';
import { attachShape, dmMsgId, pairOfName } from '../chat/core';
import { decodeWho } from '../chat/ticket';
import type { ChatWho } from '../chat/ticket';
import { resolveAttach } from '../chat/attach';
import { dmAllowed, dmDenied, dmIndex, dmIndexReplaceLast, dmRead } from '../chat/store';
import { isWiped, probeObject, wipeObject } from './ops/do-ops';
import type { ObjectProbe } from './ops/do-ops';

/** Mã đóng khi hai người không còn chat riêng được (hết là bạn, bị chặn). Client không tự nối lại. */
export const CLOSE_DM_DENIED = 4001;
const MAX_SOCKETS_PER_PLAYER = 2;
const MAX_FRAME = 4096;
const RELATION_TTL_MS = 60_000;

type Att = ChatWho;

const bannedRe = compileBanned(onlineGuildChat.banned);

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
    // bỏ qua
  }
}

export class DirectChat extends DurableObject<Env> {
  private readonly sql: SqlStorage;
  private relation: { at: number; denied: string | null } | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS dm_msg (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, player_id TEXT NOT NULL, json TEXT NOT NULL)`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS dm_msg_player ON dm_msg (player_id, at)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS dm_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    const pair = pairOfName(ctx.id.name);
    // Cặp đã xóa sạch (bia mộ) thì không ghi lại dòng meta.
    if (pair) {
      void ctx.blockConcurrencyWhile(async () => {
        if (!(await isWiped(ctx.storage))) this.sql.exec("INSERT OR REPLACE INTO dm_meta (k, v) VALUES ('pair', ?)", `${pair[0]}~${pair[1]}`);
      });
    }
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

  private pair(): [string, string] | null {
    const fromName = pairOfName(this.ctx.id.name);
    if (fromName) return fromName;
    const v = this.sql.exec<{ v: string }>("SELECT v FROM dm_meta WHERE k = 'pair'").toArray()[0]?.v;
    return v ? pairOfName(`dm:${v}`) : null;
  }

  private openSockets(): WebSocket[] {
    return this.ctx.getWebSockets().filter(ws => ws.readyState === WebSocket.OPEN);
  }

  private onlineCount(except?: WebSocket): number {
    const ids = new Set<string>();
    for (const ws of this.openSockets()) {
      if (ws === except) continue;
      const a = attachment(ws);
      if (a) ids.add(a.p);
    }
    return ids.size;
  }

  private broadcast(msg: ChatServerMsg, except?: WebSocket): void {
    const raw = JSON.stringify(msg);
    for (const ws of this.openSockets()) {
      if (ws === except) continue;
      try {
        ws.send(raw);
      } catch {
        // bỏ qua
      }
    }
  }

  private toMessage(seq: number, json: string): ChatMessage {
    const [a, b] = this.pair() ?? ['', ''];
    return { ...(JSON.parse(json) as Omit<ChatMessage, 'id'>), id: dmMsgId(a, b, seq) };
  }

  private recent(): ChatMessage[] {
    return this.sql.exec<{ seq: number; json: string }>('SELECT seq, json FROM dm_msg ORDER BY seq DESC LIMIT ?', onlineWorldChat.dmKeep)
      .toArray().reverse().map(r => this.toMessage(r.seq, r.json));
  }

  private async denied(): Promise<string | null> {
    const now = Date.now();
    if (this.relation && this.relation.at > now - RELATION_TTL_MS) return this.relation.denied;
    const pair = this.pair();
    if (!pair) return 'Hội thoại không hợp lệ';
    const denied = dmDenied(await dmAllowed(this.env.DB, pair[0], pair[1]));
    this.relation = { at: now, denied };
    return denied;
  }

  /** Quên quan hệ đã nhớ (route gọi sau khi gỡ bạn, chặn để lần gửi sau kiểm lại ngay). */
  async forgetRelation(): Promise<void> {
    this.relation = null;
  }

  override async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Cần WebSocket', { status: 426 });
    const who = decodeWho(req.headers.get('X-Chat-Who'));
    const pair = this.pair() ?? pairOfName(req.headers.get('X-Chat-Pair') ?? '');
    if (!who || !pair || !pair.includes(who.p)) return new Response('Không thuộc hội thoại này', { status: 403 });
    if (!pairOfName(this.ctx.id.name)) this.sql.exec("INSERT OR REPLACE INTO dm_meta (k, v) VALUES ('pair', ?)", `${pair[0]}~${pair[1]}`);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
    const mine = this.ctx.getWebSockets(who.p);
    for (let i = 0; i <= mine.length - MAX_SOCKETS_PER_PLAYER; i++) {
      try {
        mine[i]!.close(1000, 'Mở ở nơi khác');
      } catch {
        // bỏ qua
      }
    }
    const before = this.onlineCount();
    const ws = new WebSocketPair();
    const server = ws[1];
    this.ctx.acceptWebSocket(server, [who.p]);
    server.serializeAttachment(who);
    const online = this.onlineCount();
    const now = Date.now();
    send(server, { t: 'hello', room: 0, messages: this.recent(), online, ...(who.m > now ? { muteUntil: who.m } : {}) });
    if (online !== before) this.broadcast({ t: 'online', online }, server);
    const other = pair[0] === who.p ? pair[1] : pair[0];
    try {
      await dmRead(this.env.DB, who.p, other);
    } catch (e) {
      console.error('directchat: không ghi được đã đọc', e);
    }
    return new Response(null, { status: 101, webSocket: ws[0] });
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
    const fail = (error: string, retryAt?: number) =>
      send(ws, { t: 'error', error, ...(nonce ? { nonce } : {}), ...(retryAt ? { retryAt } : {}) });
    if (data['t'] === 'ping') {
      send(ws, { t: 'pong' });
      return;
    }
    if (data['t'] !== 'send' && data['t'] !== 'sticker') return fail('Lệnh chat không rõ');
    if (data['channel'] !== undefined && data['channel'] !== 'dm') return fail('Kênh này không gửi được');
    if (who.m > Date.now()) return fail('Bạn đang bị cấm chat', who.m);

    let text = '';
    let masked = false;
    let sticker = '';
    let attach: ChatAttach | undefined;
    if (data['t'] === 'send') {
      const hasAttach = data['attach'] !== undefined && data['attach'] !== null;
      const raw = data['text'];
      if (!(hasAttach && (raw === undefined || raw === '' || raw === null))) {
        const r = checkText(raw, onlineWorldChat.dmMaxLen, bannedRe);
        if (!r.ok) return fail(r.error);
        text = r.text;
        masked = r.masked;
      }
      if (hasAttach) {
        const shape = attachShape(data['attach']);
        if (!shape.ok) return fail(shape.error);
        if (shape.attach.kind === 'guild') return fail('Thẻ bang chỉ đăng ở kênh Tuyển Bang');
        attach = shape.attach;
      }
    } else {
      if (!validSticker(data['sticker'], guildData.stickers) && !isMemeSticker(data['sticker'])) return fail('Sticker không có');
      sticker = data['sticker'];
    }

    const denied = await this.denied();
    if (denied) {
      fail(denied);
      for (const s of this.openSockets()) {
        try {
          s.close(CLOSE_DM_DENIED, 'Không còn chat riêng được');
        } catch {
          // bỏ qua
        }
      }
      return;
    }
    if (attach) {
      try {
        const r = await resolveAttach(this.env, who.p, attach, 'dm');
        if (!r.ok) return fail(r.error);
        attach = r.attach;
      } catch (e) {
        console.error('directchat: đính kèm lỗi', e);
        return fail('Không kiểm được đính kèm, thử lại sau');
      }
    }
    let stk: StickerBody | undefined;
    if (sticker) {
      const r = await stickerBody(this.env, who.p, sticker);
      if (!r.ok) return fail(r.error);
      stk = r.body;
    }
    const now = Date.now();
    const times = this.sql.exec<{ at: number }>('SELECT at FROM dm_msg WHERE player_id = ? AND at > ?', who.p, now - RATE_WINDOW_MS).toArray().map(r => r.at);
    if (!rateAllowed(times, now, onlineWorldChat.dmPerMinute)) {
      const oldest = Math.min(...times);
      return fail('Gửi nhanh quá, chờ chút rồi gửi tiếp', oldest + RATE_WINDOW_MS);
    }
    const body: Omit<ChatMessage, 'id'> = {
      at: now, channel: 'dm', kind: 'text', playerId: who.p, name: who.n,
      ...(who.a ? { avatar: who.a } : {}), ...(who.f ? { frame: who.f } : {}), ...(who.c ? { code: who.c } : {}),
      ...(text ? { text } : {}), ...stk, ...(attach ? { attach } : {}), ...(masked ? { masked: true } : {})
    };
    const row = this.sql.exec<{ seq: number }>('INSERT INTO dm_msg (at, player_id, json) VALUES (?, ?, ?) RETURNING seq', now, who.p, JSON.stringify(body)).one();
    this.sql.exec('DELETE FROM dm_msg WHERE seq <= ?', row.seq - onlineWorldChat.dmKeep);
    const message = this.toMessage(row.seq, JSON.stringify(body));
    this.broadcast({ t: 'msg', message }, ws);
    send(ws, nonce ? { t: 'msg', message, nonce } : { t: 'msg', message });

    const pair = this.pair();
    if (pair) {
      const other = pair[0] === who.p ? pair[1] : pair[0];
      const receiverOpen = this.ctx.getWebSockets(other).some(s => s.readyState === WebSocket.OPEN);
      try {
        await dmIndex(this.env.DB, who.p, other, message, receiverOpen);
      } catch (e) {
        console.error('directchat: không ghi được chỉ mục', e);
      }
    }
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'Đóng');
    } catch {
      // đã đóng
    }
    const who = attachment(ws);
    if (who && this.ctx.getWebSockets(who.p).some(o => o !== ws && o.readyState === WebSocket.OPEN)) return;
    this.broadcast({ t: 'online', online: this.onlineCount(ws) }, ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws, 1011);
  }

  // Route báo cáo, admin

  async getMessage(seq: number): Promise<ChatMessage | null> {
    const r = this.sql.exec<{ json: string }>('SELECT json FROM dm_msg WHERE seq = ?', seq).toArray()[0];
    return r ? this.toMessage(seq, r.json) : null;
  }

  /** Admin xóa tin: báo { t: 'deleted' } và sửa tin cuối ở chỉ mục D1 nếu cần. */
  async remove(seq: number): Promise<boolean> {
    const pair = this.pair();
    const n = this.sql.exec('DELETE FROM dm_msg WHERE seq = ?', seq).rowsWritten;
    if (!n || !pair) return false;
    const id = dmMsgId(pair[0], pair[1], seq);
    this.broadcast({ t: 'deleted', id });
    const prev = this.sql.exec<{ seq: number; json: string }>('SELECT seq, json FROM dm_msg ORDER BY seq DESC LIMIT 1').toArray()[0];
    await dmIndexReplaceLast(this.env.DB, pair[0], pair[1], id, prev ? this.toMessage(prev.seq, prev.json) : null);
    return true;
  }

  /** Cấm chat cho socket đang mở của playerId (admin). */
  async mute(playerId: string, until: number): Promise<void> {
    for (const ws of this.ctx.getWebSockets(playerId)) {
      const a = attachment(ws);
      if (a) ws.serializeAttachment({ ...a, m: until });
    }
  }
}
