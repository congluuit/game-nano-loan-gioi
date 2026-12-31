// Chat bang: số tin giữ, độ dài, giới hạn gửi, vé WebSocket,
// danh sách từ cấm cơ bản (so sau khi bỏ dấu, chữ thường).
import data from './guildchat.json';

export interface OnlineGuildChatData {
  /** Số tin gần nhất GuildActor giữ. */
  keep: number;
  maxLen: number;
  /** Số tin một người gửi được mỗi phút. */
  perMinute: number;
  /** Vé mở WebSocket sống bấy nhiêu giây. */
  ticketSeconds: number;
  banned: string[];
}

export const onlineGuildChat = data as unknown as OnlineGuildChatData;
