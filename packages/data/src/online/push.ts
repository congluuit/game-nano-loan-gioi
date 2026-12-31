// Thông báo đẩy. Chữ thông báo ở text/push.vi.json (push_text.ts).
// Ý nghĩa từng khóa ghi ở $comment của push.json. Khóa theo PushKind của @nxt/core (data không phụ thuộc core nên ghi chuỗi).
import data from './push.json';

// Thêm guildwar_open (Bang chiến vào ngày đánh), arena_drop (bị đánh rớt ghế Đấu trường), ticket_full (vé
// tích đầy, sang ngày sẽ phí), guild_boss (Boss Bang hôm nay còn lượt). Cột tương ứng ở push_prefs (migration 0025).
// market_open (phiên chợ mở mà chưa vào), market_raid (mất kiện hàng), cột ở migration 0034.
export const PUSH_KINDS = ['idle_full', 'expedition_back', 'boss_new', 'event_start', 'guildwar_open', 'arena_drop', 'ticket_full', 'guild_boss', 'market_open', 'market_raid'] as const;
export type OnlinePushKind = (typeof PUSH_KINDS)[number];

export interface OnlinePushData {
  /** Giờ Việt Nam không gửi, [từ, tới) (qua nửa đêm khi từ lớn hơn tới). */
  quietHours: [number, number];
  maxPerDay: number;
  minGapMinutes: number;
  activeSkipMinutes: number;
  staleHours: number;
  maxDevices: number;
  broadcastPerRun: number;
  eventWithinHours: number;
  ttlSeconds: Record<OnlinePushKind, number>;
  screens: Record<OnlinePushKind, string>;
  defaults: Record<OnlinePushKind, boolean>;
}

export const onlinePush = data as unknown as OnlinePushData;
