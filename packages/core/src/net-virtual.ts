// Kiểu dây của Người chơi ảo (công cụ test xã hội). Admin tạo người chơi ảo ở dev và staging: mỗi người là một PlayerActor
// thật (id bắt đầu VIRTUAL_PREFIX), state dựng sẵn theo mức tiến độ (virtualState của core, số liệu @nxt/data virtual.json), có cờ
// state.account.virtual, không có dòng user trong D1 nên không đăng nhập được. Người ảo vào bang, nói trong chat bang, đặt đội phòng
// thủ, tự đánh Đấu trường theo lịch (cron VIRTUAL_CRON), hiện trên bảng xếp hạng và hồ sơ như người thật. Không tính vào Analytics,
// phễu, doanh thu.
// Chỉ bật khi ENV_NAME khác production và biến env VIRTUAL_PLAYERS = "1"; ngược lại mọi route dưới đây trả 403
// { error, code: 'virtual_off' } (production luôn từ chối, kể cả khi lỡ đặt biến).
// Route admin (dưới /v1/admin/*, qua Access, ghi admin_audit: virtual_create, virtual_action, virtual_config, virtual_delete):
//   GET    /v1/admin/virtual?batch=&q=        -> AdminVirtualListResponse  danh sách (tối đa 500 dòng), lô, bang có người ảo, cấu hình
//   POST   /v1/admin/virtual        AdminVirtualCreateBody -> AdminVirtualCreateResponse  tạo 1 đến virtualData.maxBatch người một lần
//   POST   /v1/admin/virtual/action AdminVirtualActionBody -> AdminVirtualActionResponse  ra lệnh cho nhóm người ảo
//   PUT    /v1/admin/virtual/config VirtualConfig          -> VirtualConfig               lịch tự chạy (KV VIRTUAL_CONFIG_KEY)
//   DELETE /v1/admin/virtual?batch=&id=       -> AdminVirtualDeleteResponse  không tham số là xóa hết người ảo
//   GET    /v1/admin/virtual/check            -> AdminVirtualCheckResponse   dò rác còn sót (D1, KV, bảng xếp hạng, bang)

/** Tiền tố id PlayerActor của người ảo (id đầy đủ: v_<batch>_<số thứ tự>). */
export const VIRTUAL_PREFIX = 'v_';
/** Cron riêng của người ảo (wrangler.toml dev, staging); scheduled() gặp cron này chỉ chạy virtual/tick.ts. */
export const VIRTUAL_CRON = '*/10 * * * *';
/** Khóa KV (namespace CONTENT) giữ VirtualConfig. */
export const VIRTUAL_CONFIG_KEY = 'virtual:config';

export const isVirtualId = (id: string): boolean => id.startsWith(VIRTUAL_PREFIX);

/** Cờ trong state.account.virtual (core migrate giữ nguyên). */
export interface VirtualMark {
  /** Mã lô tạo (chữ thường, số; xóa theo lô). */
  batch: string;
  /** Mức tiến độ theo ngày chơi lúc tạo (virtualData.levels). */
  day: number;
  createdAt: number;
}

/** Đầu vào của core virtualState: một người ảo. */
export interface VirtualSpec {
  /** Ngày chơi (1 đến 60), lấy mức gần nhất không vượt trong virtualData.levels. stage có thì đè ải đã qua. */
  day: number;
  stage?: number;
  /** Hạt giống tất định: cùng seed cùng state (đội, tướng, chân dung). */
  seed: number;
  name: string;
  batch: string;
}

export interface VirtualConfig {
  /** Bật lịch tự chạy (cron VIRTUAL_CRON). Tắt thì người ảo chỉ làm khi admin ra lệnh. */
  enabled: boolean;
  /** Số tin chat bang trung bình mỗi giờ của một bang có người ảo (0 là im). */
  chatPerHour: number;
  /** Số trận Đấu trường mỗi ngày của một người ảo (0 đến số vé ngày). */
  arenaPerDay: number;
}

export interface AdminVirtualCreateBody {
  /** 1 đến virtualData.maxBatch. */
  count: number;
  /** Ngày chơi 1 đến 60 (mặc định 7). Có thể trộn: days thì mỗi người chọn ngẫu nhiên một ngày trong danh sách. */
  day?: number;
  days?: number[];
  /** Đè ải đã qua (1 đến MAX_STAGE). */
  stage?: number;
  /** Lập bấy nhiêu bang ảo rồi chia đều người vào (0 là không vào bang). */
  guilds?: number;
  /** Hoặc vào bang có sẵn (id bang), chia đều. */
  guildIds?: string[];
  /** Máy chủ của lô người ảo (thiếu là alpha). */
  serverId?: string;
  /** Mã lô tự đặt (chữ thường, số, 1 đến 12 ký tự); thiếu thì server sinh. */
  batch?: string;
  /** Mã hay id người chơi thật; cả lô gửi lời mời kết bạn tới người đó. */
  friendTo?: string;
}

export interface VirtualFail {
  id?: string;
  error: string;
}

export interface AdminVirtualCreateResponse {
  batch: string;
  created: string[];
  failed: VirtualFail[];
  /** Id bang ảo vừa lập. */
  guilds: string[];
}

export interface AdminVirtualRow {
  playerId: string;
  /**
   * Máy chủ của người ảo. Server luôn điền; để tùy chọn tới khi api virtual/players.ts và admin mock.ts dựng dòng có
   * trường này (bắt buộc ngay thì hai nơi đó vỡ typecheck), App đổi thành bắt buộc.
   */
  serverId?: string;
  name: string;
  /** Tướng làm chân dung. */
  avatar: string;
  batch: string;
  day: number;
  stage: number;
  power: number;
  guildId: string;
  guildName: string;
  createdAt: number;
  /** Lần cuối người ảo tự làm gì (chat, đánh); 0 là chưa. */
  lastActAt: number;
}

export interface AdminVirtualGuildRow {
  id: string;
  name: string;
  members: number;
  virtualMembers: number;
  /** Bang do người ảo lập (bảng virtual_guilds). */
  virtualOwned: boolean;
}

export interface AdminVirtualListResponse {
  allowed: boolean;
  /** Lý do khi allowed false. */
  reason?: string;
  config: VirtualConfig;
  total: number;
  rows: AdminVirtualRow[];
  batches: { batch: string; count: number; createdAt: number }[];
  guilds: AdminVirtualGuildRow[];
}

export type VirtualActionKind =
  | 'guild_join'        // vào bang guildId (bang mở hoặc bang ảo; bang duyệt tay thì gửi đơn)
  | 'guild_create'      // mỗi người được chọn lập một bang (tên guildName, nhiều người thì thêm số)
  | 'guild_leave'
  | 'chat'              // nói trong chat bang: text có thì nói đúng câu đó ("nói thay"), không thì câu ngẫu nhiên theo topic
  | 'set_defense'       // đặt đội phòng thủ bằng đội mạnh nhất
  | 'arena_fight'       // đánh count trận Đấu trường ngay (trừ vé như người thật)
  | 'friend_invite'     // Nối vào: gửi lời mời kết bạn tới toPlayerId; trước đây trả notes "chưa có"
  | 'guild_war_signup'  // Bang ảo ghi danh Bang chiến tuần hiện tại (giai đoạn ghi danh, đủ minMembers)
  // Mùa 2 con-lai (chỉ dev, staging như mọi lệnh người ảo): đánh count lượt Boss Sự Kiện (event, thiếu thì mọi sự kiện có boss đang
  // chạy) như người thật, cộng máu chung và điểm của lượt đánh; hết lượt ngày thì dừng.
  | 'event_boss_fight'
  // Mùa 2 con-lai: cộng points điểm vào lượt đang chạy của sự kiện event (lệnh hệ thống virtual_event_points), góp vào Đua Top và
  // máu chung theo điểm (Gỡ Quảng Cáo).
  | 'event_points';

export interface AdminVirtualActionBody {
  action: VirtualActionKind;
  /** Chọn người: ids, hoặc cả lô, hoặc mọi người ảo. */
  target: { ids?: string[]; batch?: string; all?: boolean };
  guildId?: string;
  guildName?: string;
  text?: string;
  /** Chủ đề câu chat (khóa trong text/virtual_chat.vi.json), thiếu thì ngẫu nhiên. */
  topic?: string;
  toPlayerId?: string;
  count?: number;
  /** Mùa 2 con-lai: id sự kiện (lượt cụ thể, ví dụ noel_2026) cho event_boss_fight (tùy chọn), event_points (bắt buộc). */
  event?: string;
  /** Mùa 2 con-lai: điểm cộng mỗi người cho event_points (1 đến 100.000). */
  points?: number;
}

export interface AdminVirtualActionResponse {
  action: VirtualActionKind;
  done: number;
  failed: VirtualFail[];
  notes: string[];
}

export interface AdminVirtualDeleteResponse {
  deleted: number;
  /** Bang ảo đã giải tán (bang ảo có người thật thì trao bang chủ cho người thật, không giải tán). */
  guildsDissolved: number;
  guildsHandedOver: number;
  failed: VirtualFail[];
}

export interface AdminVirtualCheckResponse {
  /** Mỗi dòng một chỗ còn sót, ví dụ "D1 guild_players: 3 dòng v_*", "arena:6: 2 người ảo". Rỗng là sạch. */
  leftovers: string[];
  at: number;
}
