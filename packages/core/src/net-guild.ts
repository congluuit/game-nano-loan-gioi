// Kiểu dây của Bang. api-guild giữ phần route và thông tin bang, api-guild-chat giữ phần chat (cuối file).
// Game (net/guild.ts) và server (apps/api routes/guild.ts, objects/GuildActor.ts) cùng dùng. Lệnh tốn tài nguyên của người chơi
// (đóng góp, xin và cho mảnh, cửa hàng bang, Boss Bang) đi qua /v1/cmd như mọi lệnh khác; route ở đây chỉ là việc của bang.
// Route (đều sau requireSession, lỗi là { error }):
//   GET  /v1/guild                         -> GuildMeResponse        bang của tôi (null là chưa có), kèm yêu cầu, boss, nhật ký
//   GET  /v1/guild/list?q=<tên>&page=<n>   -> GuildListResponse      bang gợi ý (còn chỗ, hợp ải) hoặc tìm theo tên
//   GET /v1/guild/rank -> GuildRankResponse: top 50 bang của cụm theo cấp, lực chiến
//   GET  /v1/guild/:id                     -> GuildPublicResponse    xem bang khác trước khi xin vào
//   POST /v1/guild/create  GuildCreateBody -> GuildMeResponse        phí guild.json createCost trừ qua guild_sync
//   POST /v1/guild/join    { guildId }     -> GuildMeResponse        joinMode approval thì applied true, guild null
//   POST /v1/guild/leave                   -> GuildMeResponse        bang trưởng rời thì chức chuyển người đóng góp nhiều nhất
//   POST /v1/guild/kick    { playerId }    -> GuildMeResponse        bang trưởng, phó bang
//   POST /v1/guild/role    { playerId, role } -> GuildMeResponse     bang trưởng; role leader là nhường chức
//   POST /v1/guild/approve { playerId, accept } -> GuildMeResponse
//   POST /v1/guild/settings GuildSettingsBody -> GuildMeResponse
//   POST /v1/guild/chat/ticket             -> GuildChatTicket        vé ngắn hạn để mở WebSocket (trình duyệt không gửi được Bearer)
//   GET  /v1/guildchat?ticket=<vé>  (WebSocket, không qua requireSession) -> giao thức GuildChatClientMsg, GuildChatServerMsg
import type { GuildRole } from './state';

export type GuildJoinMode = 'open' | 'approval';

export interface GuildSummary {
  id: string;
  name: string;
  /** Id huy hiệu (guild.json badges). */
  badge: string;
  level: number;
  memberCount: number;
  maxMembers: number;
  leaderName: string;
  intro: string;
  joinMode: GuildJoinMode;
  /** Ải tối thiểu để xin vào. */
  minStage: number;
  /** Tổng lực chiến thành viên (xếp gợi ý). */
  power: number;
}

export interface GuildMember {
  playerId: string;
  name: string;
  avatar?: string;
  frame?: string;
  role: GuildRole;
  power: number;
  stage: number;
  /** Điểm đóng góp hôm nay, tuần này, trọn đời (điểm bang, không phải xu_bang). */
  contribToday: number;
  contribWeek: number;
  contribTotal: number;
  /** Lần gửi lệnh gần nhất (mili giây). */
  lastSeen: number;
  joinedAt: number;
}

export interface GuildApplicant {
  playerId: string;
  name: string;
  power: number;
  stage: number;
  at: number;
}

/** Yêu cầu xin mảnh trong ngày game. */
export interface GuildShardRequest {
  id: string;
  playerId: string;
  name: string;
  heroId: string;
  need: number;
  got: number;
  at: number;
  /** Người đã cho và số mảnh. */
  donors: Array<{ playerId: string; name: string; qty: number }>;
}

export interface GuildBossView {
  boss: string;
  /** Ngày game của boss. */
  day: string;
  maxHp: number;
  hp: number;
  killed: boolean;
  killedAt?: number;
  /** Sát thương hôm nay theo thành viên, cao xuống thấp. */
  top: Array<{ playerId: string; name: string; damage: number }>;
}

export interface GuildLogEntry {
  at: number;
  /** join, leave, kick, role, create, boss_kill, level_up, settings. */
  kind: string;
  /** Chữ đã dựng sẵn (text/guild.vi.json). */
  text: string;
}

export interface GuildInfo extends GuildSummary {
  notice: string;
  exp: number;
  /** Điểm cần để lên cấp kế; 0 là cấp tối đa. */
  expNext: number;
  createdAt: number;
  members: GuildMember[];
  /** Chỉ bang trưởng, phó bang thấy. */
  applicants?: GuildApplicant[];
  requests: GuildShardRequest[];
  boss: GuildBossView;
  logs: GuildLogEntry[];
  /** Bang bị thêm hậu tố khi gộp máy chủ, bang trưởng còn một lần đổi tên miễn phí (POST /v1/guild/rename). */
  renameFree?: boolean;
}

export interface GuildMeResponse {
  guild: GuildInfo | null;
  /** join vào bang cần duyệt: đã gửi đơn. */
  applied?: boolean;
  /** Bang đang chờ duyệt đơn của tôi. */
  pending?: string[];
  /** Còn chờ tới lúc này mới vào bang khác (guild.json rejoinHours), 0 là không chờ. */
  rejoinAt: number;
  serverNow: number;
}

export interface GuildListResponse {
  guilds: GuildSummary[];
  page: number;
  more: boolean;
}

/** GET /v1/guild/rank, bảng xếp hạng bang của cụm (cấp bang, rồi tổng lực chiến, rồi số người). mine là hạng bang của tôi khi ngoài top. */
export interface GuildRankResponse {
  guilds: (GuildSummary & { rank: number })[];
  mine: { rank: number; guild: GuildSummary } | null;
}

export interface GuildPublicResponse {
  guild: GuildSummary & { notice: string; members: Array<Pick<GuildMember, 'playerId' | 'name' | 'avatar' | 'frame' | 'role' | 'power' | 'stage'>> };
}

export interface GuildCreateBody {
  name: string;
  badge: string;
  intro: string;
  joinMode: GuildJoinMode;
  minStage: number;
}

export type GuildSettingsBody = Partial<Pick<GuildCreateBody, 'badge' | 'intro' | 'joinMode' | 'minStage'>> & { notice?: string };

// Chat (api-guild-chat giữ phần dưới)

export interface GuildChatTicket {
  ticket: string;
  /** URL WebSocket đầy đủ (wss://.../v1/guildchat?ticket=...). */
  url: string;
  expiresAt: number;
}

export interface GuildChatMessage {
  id: string;
  at: number;
  /** system là câu hệ thống (vào bang, boss ngã), chữ ở text/guild.vi.json. */
  kind: 'text' | 'sticker' | 'system';
  playerId?: string;
  name?: string;
  avatar?: string;
  text?: string;
  /** Id sticker (guild.json stickers). */
  sticker?: string;
}

export type GuildChatClientMsg =
  | { t: 'send'; text: string; nonce?: string }
  | { t: 'sticker'; sticker: string; nonce?: string }
  | { t: 'ping' };

export type GuildChatServerMsg =
  | { t: 'hello'; messages: GuildChatMessage[]; online: number }
  | { t: 'msg'; message: GuildChatMessage; nonce?: string }
  | { t: 'online'; online: number }
  | { t: 'error'; error: string; nonce?: string }
  | { t: 'pong' };
