// Chat thế giới và chat riêng. Hợp đồng giữa apps/api, apps/game (ui-chat),
// apps/admin (admin-chat). Giao thức WebSocket giống chat bang (net-guild.ts phần chat): mỗi khung một JSON.
// Kênh: world (Thế Giới), recruit (Tuyển Bang: tin kèm thẻ bang, có nút xin vào), system (Hệ Thống: tin tự động, người chơi không
// gửi được), dm (chat riêng giữa hai người là bạn của nhau). world, recruit, system cùng một Durable Object WorldChat, chia phòng
// khi quá đông (room 1, 2, ...); dm mỗi cặp một DO DirectChat.
// Luồng nối: POST /v1/chat/ticket { channel?: 'world' | 'recruit', room? } -> ChatTicket; mở WebSocket url. Hệ Thống đi kèm
// socket world (tin channel 'system'). Chat riêng: POST /v1/dm/ticket { with } -> ChatTicket (chỉ khi là bạn, không chặn nhau).
// Danh sách hội thoại riêng: GET /v1/dm -> DmThread[]. Báo cáo tin: POST /v1/chat/report { id, channel, reason }.
import type { UnitInput } from '@nxt/sim';

export type ChatChannel = 'world' | 'recruit' | 'system' | 'dm';

/** Đính kèm của tin: thẻ tướng, đội hình, clip trận (rạp chiếu), thẻ bang (kênh Tuyển Bang). */
export type ChatAttach =
  | { kind: 'hero'; heroId: string; star: number; level: number; power: number; awakened?: boolean }
  | { kind: 'team'; units: Array<Pick<UnitInput, 'heroId' | 'cell'> & { star: number; level: number }>; formation?: string; power: number }
  | { kind: 'clip'; clipId: string; caption?: string }
  | { kind: 'guild'; guildId: string; name: string; badge?: string; members: number; minStage: number };

export interface ChatMessage {
  id: string;
  at: number;
  channel: ChatChannel;
  /** system: câu hệ thống (ra UR, lên top 10 Đấu trường, vô địch Giải Đỉnh Cao); text kèm chữ đã điền sẵn. */
  kind: 'text' | 'sticker' | 'system';
  playerId?: string;
  name?: string;
  avatar?: string;
  frame?: string;
  /** Mã người chơi để tìm, kết bạn từ tin. */
  code?: string;
  text?: string;
  sticker?: string;
  attach?: ChatAttach;
  /** Từ cấm đã che bằng sao. */
  masked?: boolean;
}

export interface ChatTicket {
  ticket: string;
  /** URL WebSocket đầy đủ. */
  url: string;
  expiresAt: number;
  /** Phòng được xếp (world, recruit); dm là 0. */
  room: number;
}

export type ChatClientMsg =
  | { t: 'send'; channel?: 'world' | 'recruit' | 'dm'; text: string; attach?: ChatAttach; nonce?: string }
  | { t: 'sticker'; channel?: 'world' | 'recruit' | 'dm'; sticker: string; nonce?: string }
  | { t: 'ping' };

export type ChatServerMsg =
  | { t: 'hello'; room: number; messages: ChatMessage[]; online: number; muteUntil?: number }
  | { t: 'msg'; message: ChatMessage; nonce?: string }
  | { t: 'deleted'; id: string }
  | { t: 'online'; online: number }
  | { t: 'error'; error: string; nonce?: string; retryAt?: number }
  | { t: 'pong' };

/** Một hội thoại riêng ở danh sách. */
export interface DmThread {
  with: { playerId: string; name: string; avatar?: string; frame?: string; code?: string };
  last?: ChatMessage;
  unread: number;
}

export interface ChatReportBody {
  id: string;
  channel: ChatChannel;
  reason: 'spam' | 'abuse' | 'scam' | 'other';
}

// Admin (apps/admin; route do api-chat làm, sau requireAdmin)
//   GET    /v1/admin/chat?channel=world|recruit&room=1&before=   -> AdminChatPage
//   DELETE /v1/admin/chat/:channel/:id?room=                   -> { ok: true }  (mọi người đang nối nhận { t: 'deleted' })
//   POST   /v1/admin/chat/mute { playerId, minutes, reason }   -> { ok: true, until }   minutes 0 là gỡ cấm
//   GET    /v1/admin/chat/reports                              -> AdminChatReport[]
//   POST   /v1/admin/chat/system { text }                      -> { ok: true }  (tin Hệ Thống tay)
//   GET    /v1/admin/chat/mutes                                -> AdminChatMute[]  (người đang bị cấm)
//   POST   /v1/admin/chat/say { playerId, text }               -> người ảo nói thay ở Thế Giới (chỉ dev, staging)
//   GET    /v1/admin/chat/virtual, PUT { perTick }             -> số người ảo nói mỗi lượt cron
// Ghi thêm: GET /v1/chat/recent?channel=&limit=&room= trả { messages } (bóng chat màn Nhà). Tin Tuyển Bang luôn
// kèm thẻ bang của người gửi (server tự gắn). Hello theo kênh của vé, một socket Thế Giới nhận cả ba kênh. Chat riêng mất quyền
// (gỡ bạn, chặn) thì đóng mã 4001.

export interface AdminChatPage {
  messages: ChatMessage[];
  rooms: Array<{ room: number; online: number }>;
}

export interface AdminChatReport {
  id: string;
  at: number;
  reporterId: string;
  reason: ChatReportBody['reason'];
  message: ChatMessage;
  handled: boolean;
}

export interface AdminChatMute {
  playerId: string;
  name?: string;
  until: number;
  reason?: string;
}

export interface AdminChatMuteBody {
  playerId: string;
  minutes: number;
  reason?: string;
}
