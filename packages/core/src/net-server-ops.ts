// Vận hành máy chủ (gộp, đóng, xóa sạch, Dò rác) Hợp đồng dây giữa apps/api và trang admin Máy chủ.
// Giữ phần Xóa sạch, Đóng, Dò rác; api-merge giữ phần Gộp; đổi kiểu thì ghi vào báo cáo.
// Mọi việc phá dữ liệu chạy nền trong Durable Object ServerOpsActor (một instance `main`, mỗi lúc một việc), từng lượt alarm làm một
// lô. Route chỉ kiểm, ghi audit rồi giao việc; admin hỏi tiến độ bằng GET /v1/admin/server-ops.
// Route (dưới /v1/admin/*, Access, ghi admin_audit):
//   GET  /v1/admin/server-ops                          -> ServerOpsResponse   việc đang chạy và các việc gần đây
//   GET  /v1/admin/server-ops/:jobId                   -> ServerOpJob         404 không có
//   POST /v1/admin/servers/:id/wipe   AdminServerWipeBody  -> ServerOpJob     (api-wipe) audit server_wipe_start; 400 confirm sai,
//        409 đang có việc khác hay máy chủ đã gộp vào máy chủ khác, đang là cụm đích của máy chủ khác
//   POST /v1/admin/servers/:id/check  AdminServerCheckBody -> ServerOpJob    (api-wipe) Dò rác riêng (kind check), không xóa gì
//   POST /v1/admin/servers/:id/close  AdminServerCloseBody -> AdminServerRow (api-wipe) audit server_close; chỉ khi máy chủ không
//        còn nhân vật nào (roles) và không là cụm đích của máy chủ khác; 409 nếu còn
//   GET  /v1/admin/servers/merge-preview?from=s2&into=s1 -> MergePreview     (api-merge)
//   POST /v1/admin/servers/merge      AdminServerMergeBody -> ServerOpJob    (api-merge) audit server_merge; 409 có blockers
// Route game (api-merge):
//   POST /v1/guild/rename  GuildRenameBody -> GuildRenameResponse  bang trưởng đổi tên bang miễn phí một lần sau khi bang bị thêm hậu
//        tố lúc gộp (GuildActor giữ cờ renameFree); 403 không phải bang trưởng, 409 tên trùng trong cụm hay không còn lượt miễn phí
import type { ServerStatus } from './net-servers';

/**
 * beta_reset (thu lại Beta): tắt Beta một máy chủ, xóa mọi dữ liệu chơi của nhân vật ở đó như Xóa sạch
 * rồi đóng máy chủ; không bao giờ xóa tài khoản, mặc định giữ log admin (opts.dropLogs xóa luôn). Route ở @nxt/core net-beta.ts
 * (POST /v1/admin/beta/:server/off).
 */
export type ServerOpKind = 'wipe' | 'merge' | 'check' | 'beta_reset';

/**
 * waiting: chờ hết đệm phiên (runAt). running: đang làm theo lô. done: xong (wipe: Dò rác ra 0). leftovers: làm xong nhưng Dò rác
 * còn sót (không đánh dấu xong, máy chủ giữ wiping). failed: lỗi quá số lần thử (errors có lý do), admin chạy lại được.
 */
export type ServerOpState = 'waiting' | 'running' | 'done' | 'leftovers' | 'failed';

export interface ServerOpJob {
  /** `<kind>_<serverId>_<giờ base36>`. */
  id: string;
  kind: ServerOpKind;
  /** wipe, check: máy chủ bị xóa hay dò. merge: máy chủ nguồn (S2). */
  serverId: string;
  /** merge: máy chủ đích (S1). Việc khác rỗng. */
  intoId: string;
  state: ServerOpState;
  /** Mã bước đang làm (runner tự đặt, ví dụ `players`, `objects`, `d1`, `kv`, `check`). */
  phase: string;
  /** Chữ tiếng Việt của bước cho admin (ví dụ "Xóa nhân vật"). */
  phaseLabel: string;
  /** Bước thứ mấy trên tổng số bước (thanh tiến độ ngoài). */
  step: number;
  steps: number;
  /** Tiến độ trong bước (thanh tiến độ trong). total 0 là chưa biết. */
  done: number;
  total: number;
  /** Số đã làm theo loại, runner tự đặt khóa (roles, objects, d1Rows, kvKeys, accounts, rolesRenamed, guildsRenamed...). */
  counts: Record<string, number>;
  /** Tùy chọn lúc giao việc (wipe: deleteOrphanAccounts; merge: ignoreBlockers). */
  opts: Record<string, boolean | number | string>;
  /** Lỗi gặp phải (lỗi tạm đã thử lại vẫn ghi để admin biết), tối đa 50 dòng. */
  errors: string[];
  /** Kết quả Dò rác cuối (wipe, check): rỗng là sạch. */
  leftovers: string[];
  actor: string;
  startedAt: number;
  updatedAt: number;
  /** Giờ lượt kế tiếp chạy (waiting là giờ hết chờ đệm). */
  runAt: number;
  /** 0 khi chưa xong. */
  finishedAt: number;
}

export interface ServerOpsResponse {
  current: ServerOpJob | null;
  /** Mới trước, tối đa onlineServers.ops.keepJobs. */
  recent: ServerOpJob[];
}

export interface AdminServerWipeBody {
  /** Gõ lại id máy chủ cho khớp. */
  confirm: string;
  /** Xóa luôn tài khoản đăng nhập không còn nhân vật nào ở máy chủ khác (mặc định false: giữ tài khoản câu 1). */
  deleteOrphanAccounts?: boolean;
  /** Chỉ dev, staging: đè thời gian chờ hết đệm (mili giây) để test nhanh. Production bỏ qua. */
  waitMs?: number;
}

export interface AdminServerCheckBody {
  /** Chỉ dev, staging. */
  waitMs?: number;
}

export interface AdminServerCloseBody {
  confirm: string;
}

/** Dò rác: một dòng mỗi chỗ còn sót, dạng `D1 guilds.world_id: 3 dòng`, `KV srv:alpha:flags`, `DO BOARD tower:forever: 12 dòng`. */
export interface ServerLeftovers {
  serverId: string;
  worldId: string;
  leftovers: string[];
  d1Rows: number;
  kvKeys: number;
  objects: number;
  at: number;
}

// Gộp

/** Hậu tố khi tên trùng lúc gộp: `.S2` (id máy chủ chữ hoa). câu 4. */
export function mergeSuffix(serverId: string): string {
  return `.${serverId.toUpperCase()}`;
}

export interface MergeNameClash {
  roleId: string;
  /** Máy chủ của nhân vật bị đổi tên (luôn là máy chủ nguồn). */
  serverId: string;
  name: string;
  newName: string;
  virtual: boolean;
}

export interface MergeGuildClash {
  /** Tên trùng (như đang hiện). */
  name: string;
  keepId: string;
  keepServerId: string;
  /** Thành viên hoạt động 7 ngày (roles.last_seen_at) của bang giữ tên. */
  keepActive: number;
  renameId: string;
  renameServerId: string;
  renameActive: number;
  newName: string;
}

export interface MergePreview {
  fromId: string;
  intoId: string;
  fromStatus: ServerStatus;
  intoStatus: ServerStatus;
  /** Cụm đích (cụm của máy chủ đích). */
  worldId: string;
  fromRoles: number;
  intoRoles: number;
  /** Tài khoản có nhân vật ở cả hai máy chủ (giữ cả hai). */
  sameAccount: number;
  fromGuilds: number;
  intoGuilds: number;
  nameClashes: MergeNameClash[];
  guildClashes: MergeGuildClash[];
  /** Việc đang dở chặn gộp (Bang chiến đang đấu, Giải Đỉnh Cao đang đấu, bảng kỳ trước chưa chốt, đang có việc khác...). */
  blockers: string[];
  /** Lưu ý không chặn (ví dụ Boss Sự Kiện đang chạy sẽ cộng máu). */
  warnings: string[];
  /** blockers rỗng. */
  ok: boolean;
}

export interface AdminServerMergeBody {
  fromId: string;
  intoId: string;
  /** Gõ lại id máy chủ nguồn. */
  confirm: string;
  /** Chỉ dev, staging. */
  waitMs?: number;
  /** Chỉ dev, staging: chạy dù preview có blockers (test). */
  ignoreBlockers?: boolean;
}

/** Thư báo đổi tên khi gộp (mailId và nguồn thư, chống lặp theo id việc). */
export function mergeMailId(jobId: string, kind: 'role' | 'guild'): string {
  return `merge:${kind}:${jobId}`.slice(0, 80);
}

/** Đổi tên bang miễn phí sau gộp (bang trưởng, một lần). Luật tên như lúc lập bang. */
export interface GuildRenameBody {
  name: string;
}

export interface GuildRenameResponse {
  ok: true;
  name: string;
}
