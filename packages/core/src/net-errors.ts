// Báo lỗi client. Không dùng dịch vụ ngoài: game gửi về Worker, D1 gom theo dấu vân
// tay của stack, admin xem ở tab Lỗi.
// Route:
//   POST /v1/errors  ClientErrorBatch (Bearer nếu có, không có thì anon)  -> ClientErrorResponse
//   GET  /v1/admin/errors?days=&status=&limit=         (Access)           -> AdminErrorList
//   GET  /v1/admin/errors/:fingerprint                 (Access)           -> AdminErrorDetail
//   PUT  /v1/admin/errors/:fingerprint  { status }     (Access)           -> AdminErrorGroup
// Giới hạn cỡ ở @nxt/data online/errors.json. Nhóm "fixed" tự mở lại khi lỗi cùng dấu vân tay tới từ build khác build lúc đánh dấu.

export type ClientErrorKind = 'error' | 'unhandledrejection' | 'react' | 'pixi' | 'net';
export type ErrorGroupStatus = 'open' | 'ignored' | 'fixed';

export const CLIENT_ERROR_KINDS: readonly ClientErrorKind[] = ['error', 'unhandledrejection', 'react', 'pixi', 'net'];
export const ERROR_GROUP_STATUSES: readonly ErrorGroupStatus[] = ['open', 'ignored', 'fixed'];

export interface ClientErrorReport {
  kind: ClientErrorKind;
  message: string;
  stack?: string;
  /** Màn hình hoặc route đang mở. */
  screen?: string;
  /** Phiên bản build (__APP_VERSION__ hoặc hash). */
  build?: string;
  platform?: 'web' | 'android' | 'ios';
  at: number;
  /** Số lần lỗi này lặp trong phiên kể từ lần gửi trước (client gộp trùng). Thiếu là 1. */
  count?: number;
}

export interface ClientErrorBatch {
  anon?: string;
  errors: ClientErrorReport[];
}

export interface ClientErrorResponse {
  ok: true;
  accepted: number;
  dropped: number;
}

export interface AdminErrorGroup {
  fingerprint: string;
  kind: ClientErrorKind;
  message: string;
  /** Stack mẫu (lần đầu gặp), đã cắt theo maxStack. */
  stack: string;
  /** Tổng số lần (gồm cả lần client gộp). */
  count: number;
  /** Số người chơi khác nhau gặp (tài khoản hoặc anon). */
  players: number;
  firstSeen: number;
  lastSeen: number;
  firstBuild: string;
  lastBuild: string;
  /** Các nền tảng đã gặp, ví dụ ['web', 'android']. */
  platforms: string[];
  status: ErrorGroupStatus;
  /** Build lúc đánh dấu đã sửa; lỗi tới từ build khác thì nhóm mở lại. */
  fixedBuild: string;
  /** Lúc đổi trạng thái gần nhất (0 là chưa đổi). */
  statusAt: number;
}

export interface AdminErrorSample {
  id: number;
  at: number;
  player: string;
  build: string;
  platform: string;
  screen: string;
  message: string;
  stack: string;
}

export interface AdminErrorList {
  groups: AdminErrorGroup[];
  /** Đếm nhóm theo trạng thái trong cửa sổ ngày đang lọc (không tính lọc trạng thái). */
  byStatus: Record<ErrorGroupStatus, number>;
  days: number;
}

export interface AdminErrorDetail {
  group: AdminErrorGroup;
  /** Mẫu gần nhất, mới trước. */
  samples: AdminErrorSample[];
}

export interface AdminErrorStatusBody {
  status: ErrorGroupStatus;
}
