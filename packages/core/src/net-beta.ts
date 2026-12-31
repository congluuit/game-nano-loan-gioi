// Kiểu dây của chế độ Beta test. Admin bật tắt trong trang Beta; trong lúc bật, mọi thao tác nạp (gói Kim Cương, Nạp Đầu,
// Thẻ Tháng, Pass, Quỹ, Bỏ Quảng Cáo, gói kỳ) và mọi quảng cáo thưởng chỉ cần một lần bấm là có, không qua cổng thanh toán hay
// cửa hàng, không phải xem quảng cáo. Người chơi vẫn đi luồng từ đầu (tutorial, mở khóa theo ải), không mở sẵn gì.
// Mỗi tài khoản nhận startGems Kim Cương một lần (lần đầu server thấy người đó trong lúc beta bật). Admin cấp thêm cho từng người.
// Cờ live (KV live:flags, GET /v1/live công khai, game đọc bằng liveFlag): BETA_FLAG (bool), BETA_GEMS_FLAG (số, không có thì
// onlineBeta.startGems của @nxt/data). Chỉ route admin dưới đây ghi hai cờ này (có audit); trang Cờ tính năng không nên sửa tay.
// Route game (Bearer, qua requireSession và banCheck; beta tắt thì 403 { error, code: 'beta_off' }):
//   POST /v1/beta/purchase  BetaPurchaseBody   -> BetaPurchaseResponse  cấp gói như thanh toán thật (purchases/grant.ts,
//                                                 source 'beta', txId "beta:<uuid>", amountVnd 0 để không tính doanh thu).
//                                                 Core từ chối (hết lượt kỳ, đã có quyền lợi) thì 409 { error }. Gói lạ 400.
//   POST /v1/beta/ad        BetaAdBody         -> AdTokenResponse (net-ads.ts)  cấp adToken ngay, không cần xem. Lượt quảng cáo
//                                                 trong ngày vẫn theo luật core của placement.
// Route admin (dưới /v1/admin/*, qua Access, ghi admin_audit):
//   GET  /v1/admin/beta                         -> AdminBetaView
//   PUT  /v1/admin/beta      AdminBetaBody      -> AdminBetaView   bật tắt, đổi số Kim Cương khởi đầu
//   POST /v1/admin/beta/grant AdminBetaGrantBody -> AdminBetaGrantResponse  cấp thẳng vào kho (lệnh system_grant), một người
//                                                 hoặc danh sách; cấp cho mọi người thì dùng trang Thư (target all) có sẵn.
// Thu lại Beta theo máy chủ: tắt Beta một máy chủ thì xóa mọi dữ liệu chơi của nhân vật ở đó, chỉ giữ tài khoản
// đăng nhập, rồi đóng hẳn máy chủ (người chơi sang máy chủ mới). Chạy nền trong ServerOpsActor (kind beta_reset, net-server-ops.ts), tiến độ ở
// GET /v1/admin/server-ops/:jobId. Tắt cờ chung (PUT không server) không xóa gì: trang admin liệt kê máy chủ đang Beta nhờ cờ chung.
//   GET  /v1/admin/beta/servers                 -> AdminBetaServersResponse  Beta của từng máy chủ (bật nhờ đâu, đồ Beta còn không)
//   GET  /v1/admin/beta/:server/off             -> BetaResetPreview          xem trước, không đổi gì; 404 không có máy chủ
//   POST /v1/admin/beta/:server/off AdminBetaResetBody -> ServerOpJob        400 confirm khác id; 404; 409 khi preview có blockers.
//                                                 Ghi audit beta_reset_start; xong việc máy chủ closed, ghi beta_reset.
import type { AdPlacement } from './ctx';
import type { ServerStatus } from './net-servers';

export const BETA_FLAG = 'beta';
export const BETA_GEMS_FLAG = 'beta_gems';
/** Nguồn của biên lai beta (bảng purchases.source) và tiền tố txId. */
export const BETA_SOURCE = 'beta';
export const BETA_TX_PREFIX = 'beta:';
/** grantId của quà khởi đầu (lệnh system_grant, mỗi tài khoản một lần). */
export const BETA_WELCOME_GRANT = 'beta:welcome';

export interface BetaPurchaseBody {
  product: string;
}

export interface BetaPurchaseResponse {
  ok: true;
  product: string;
  txId: string;
}

export interface BetaAdBody {
  placement: AdPlacement;
}

export interface AdminBetaView {
  enabled: boolean;
  /** Kim Cương khởi đầu mỗi tài khoản. */
  startGems: number;
  /** Số tài khoản đã nhận quà khởi đầu (đếm trong D1, có thể null khi chưa có bảng). */
  welcomed: number | null;
  /** Số biên lai beta đã cấp. */
  purchases: number;
  at: number;
}

export interface AdminBetaBody {
  enabled: boolean;
  startGems?: number;
}

export interface AdminBetaGrantBody {
  playerIds: string[];
  gems: number;
  /** Ghi chú cho audit và meta lệnh. */
  note?: string;
}

export interface AdminBetaGrantResponse {
  granted: number;
  failed: Array<{ playerId: string; error: string }>;
}

// Thu lại Beta theo máy chủ

/**
 * Beta của một máy chủ bật hay tắt nhờ đâu: server là cờ riêng KV srv:<id>:flags (bật hay tắt), perks là đặc quyền máy chủ
 * (perks.beta, Alpha Test), global là cờ chung live:flags, none là tắt (không có gì bật).
 */
export type BetaSource = 'server' | 'perks' | 'global' | 'none';

export interface AdminBetaServerRow {
  id: string;
  name: string;
  status: ServerStatus;
  worldId: string;
  enabled: boolean;
  source: BetaSource;
  /** Số nhân vật (roles) hiện có, gồm cả người ảo. */
  roles: number;
  /** Nhân vật đã nhận quà Beta (beta_welcome), biên lai nạp thử (purchases source beta) của máy chủ: khác 0 là đồ Beta còn. */
  welcomed: number;
  betaPurchases: number;
  /** Đang thu lại dở (máy chủ giữ Đang xóa tới khi chạy lại xong rồi đóng). */
  resetting: boolean;
}

export interface AdminBetaServersResponse {
  /** Cờ chung live:flags. */
  global: boolean;
  servers: AdminBetaServerRow[];
  at: number;
}

export interface BetaResetPreview {
  serverId: string;
  name: string;
  status: ServerStatus;
  worldId: string;
  /** world: máy chủ là máy chủ duy nhất của cụm, xóa cả dữ liệu cụm; roles: cụm dùng chung, chỉ xóa nhân vật. */
  level: 'world' | 'roles';
  enabled: boolean;
  source: BetaSource;
  /** Nhân vật thật, người ảo, tài khoản có nhân vật ở máy chủ này. */
  roles: number;
  virtual: number;
  accounts: number;
  /** Bang bị xóa (mức cụm) hay bang có thành viên rời đi (mức nhân vật). */
  guilds: number;
  welcomed: number;
  betaPurchases: number;
  /** Biên lai nạp thật của máy chủ (giữ lại để đối soát, không xóa). */
  realPurchases: number;
  /** Lý do không chạy được (máy chủ đã đóng, đang gộp, đang có việc nền khác...). */
  blockers: string[];
  warnings: string[];
  ok: boolean;
}

export interface AdminBetaResetBody {
  /** Gõ lại id máy chủ cho khớp. */
  confirm: string;
  /**
   * Xóa luôn log admin (admin_audit), mã quà (giftcodes), thư hàng loạt (admin_mail_jobs) có server_id của máy chủ. Mặc định false:
   * giữ lại để xem về sau. Bật thì audit beta_reset_start, beta_reset ghi dòng hệ thống (server_id rỗng).
   */
  dropLogs?: boolean;
  /** Chỉ dev, staging: đè thời gian chờ hết đệm (mili giây). Production bỏ qua. */
  waitMs?: number;
}
