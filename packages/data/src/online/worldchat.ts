// Chat thế giới và chat riêng. Số liệu ở worldchat.json, chữ phía server ở worldchat.vi.json; giao thức ở @nxt/core
// net-chat.ts; DO WorldChat, DirectChat ở apps/api.
//   - Mở ở tính năng feature (unlocks.json, ải 30) để chặn tài khoản rác. Chat riêng cũng cần feature, và hai người phải là bạn.
//   - Kênh world, recruit: giữ keep tin gần nhất mỗi kênh mỗi phòng, hello gửi keep tin world cộng helloSide tin recruit và system;
//     tin dài tối đa maxLen ký tự; mỗi người một tin mỗi cooldownSec giây (world và recruit chung), tin tuyển bang mỗi
//     recruitCooldownSec giây; cùng nội dung trong dupWindowSec giây bị chặn; phòng quá roomCap người (cộng vé vừa cấp) thì xếp
//     người mới sang phòng kế, tối đa maxRooms phòng. Số online phát lại tối đa mỗi onlineEverySec giây.
//   - Chat riêng: giữ dmKeep tin mỗi cặp, dài tối đa dmMaxLen, dmPerMinute tin mỗi phút.
//   - Tin Hệ Thống tự động theo systemEvents (ra UR, lên top 10 Đấu trường, vô địch Giải Đỉnh Cao), tối đa
//     systemPerMinute tin mỗi phút, dư thì gom. Câu ở worldChatText.system.
//   - Báo cáo: reportPerDay tin mỗi người mỗi ngày.
//   - Người ảo (dev, staging): virtualPerTick người nói mỗi lượt cron, câu từ virtualTopics và worldChatText.virtualWorld.
import type { FeatureId } from '../unlocks';
import data from './worldchat.json';
import text from './worldchat.vi.json';

export type WorldChatSystemEvent = 'ur_pull' | 'arena_top10' | 'summit_champion';

export interface OnlineWorldChatData {
  feature: FeatureId;
  keep: number;
  helloSide: number;
  maxLen: number;
  cooldownSec: number;
  recruitCooldownSec: number;
  dupWindowSec: number;
  roomCap: number;
  maxRooms: number;
  ticketSeconds: number;
  onlineEverySec: number;
  dmKeep: number;
  dmMaxLen: number;
  dmPerMinute: number;
  systemEvents: WorldChatSystemEvent[];
  systemPerMinute: number;
  reportPerDay: number;
  virtualPerTick: number;
  virtualTopics: string[];
}

export interface WorldChatText {
  /** Khóa: loại tin (ur_pull, arena_top10, arena_top1, summit_champion), loại kèm _group, và groupMore. */
  system: Record<string, string[] | string>;
  virtualWorld: string[];
}

export const onlineWorldChat = data as unknown as OnlineWorldChatData;
export const worldChatText = text as unknown as WorldChatText;
