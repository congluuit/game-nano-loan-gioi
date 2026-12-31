// Kiểu dây nhiều máy chủ. Khái niệm: tài khoản (userId, phiên better-auth), máy chủ
// (serverId: alpha, s1...), cụm (worldId, phạm vi xã hội; Alpha là cụm rỗng ''), nhân vật (roleId = playerId = tên PlayerActor).
// api-servers giữ route, game-servers gọi qua apps/game/src/net/servers.ts, admin-servers giữ phần Admin.
// Phiên: token vẫn của tài khoản. Mọi request vào game gửi thêm header ROLE_HEADER (X-Role: <roleId>). requireSession kiểm
// roles.user_id = userId và máy chủ không ở maintenance, wiping, closed, merged... (403 code role_blocked kèm status), roleId lạ hay
// không thuộc tài khoản thì 403 code role_invalid. Không gửi X-Role (client cũ) thì dùng nhân vật cũ roleId = userId ở Alpha.
// Route (JSON; lỗi là { error, code: ServerErrorCode }):
//   GET  /v1/servers                       -> ServersResponse   công khai, không cần phiên (danh sách hiện cho người chơi,
//                                                               bỏ hidden với người chưa có nhân vật ở đó, bỏ closed, wiping)
//   GET  /v1/roles             (Bearer)    -> RolesResponse     nhân vật của tài khoản ở từng máy chủ, không cần X-Role
//   POST /v1/roles             (Bearer) CreateRoleBody -> CreateRoleResponse
//                                          tạo nhân vật; 409 server_full, role_exists; 403 server_closed (không mở, soon chưa tới giờ)
//                                          Nhân vật thứ hai trở đi của tài khoản (tài khoản đã có nhân vật xong tutorial) thì bỏ tutorial.
//                                          Tài khoản đã khai tuổi (user_legal) thì nhân vật mới đã đồng ý điều khoản sẵn.
//   GET  /v1/roles/name?name=  (Bearer, X-Role) -> RoleNameCheckResponse  tên còn trống trong cụm của nhân vật đang chơi không
// Admin (dưới /v1/admin/*, Access, ghi admin_audit với server_id):
//   GET   /v1/admin/servers                       -> AdminServersResponse
//   POST  /v1/admin/servers      AdminServerCreateBody -> AdminServerRow   (audit server_open) 409 id trùng
//   PATCH /v1/admin/servers/:id  AdminServerUpdateBody -> AdminServerRow   (audit server_update)
// Bộ chọn máy chủ của admin: các route admin nhận thêm query `server=<id>` (rỗng hay thiếu là mọi máy chủ) khi lọc được.
import type { RewardEntry } from '@nxt/data';

// Luật nhân vật của core cho game và server dùng (index.ts export * file này; ROLE_INIT_SEEN export riêng ở index.ts).
export { ROLE_SKIP_TUTORIAL_SEEN, startNameNeeded } from './reducers/role';
export { NAME_TAKEN_ERROR } from './reducers/profile';

/** Header chọn nhân vật của mọi request vào game. */
export const ROLE_HEADER = 'X-Role';
/** Máy chủ của dữ liệu có sẵn trước đây. Cụm của nó là chuỗi rỗng (tên DO cũ không tiền tố). */
export const ALPHA_SERVER_ID = 'alpha';
export const ALPHA_WORLD_ID = '';

export type ServerStatus = 'soon' | 'open' | 'full' | 'maintenance' | 'hidden' | 'merged' | 'closed' | 'wiping';
/** Màu cột trạng thái: free Thông thoáng xanh lá, busy Đông vàng, full Đầy đỏ, maintenance xám, soon đếm ngược. */
export type ServerCrowd = 'free' | 'busy' | 'full' | 'maintenance' | 'soon';

export type ServerErrorCode =
  | 'bad_request' | 'unauthorized' | 'server_unknown' | 'server_full' | 'server_closed' | 'role_exists' | 'role_invalid'
  | 'role_blocked' | 'name_taken';

/** Một máy chủ trong danh sách người chơi thấy. */
export interface ServerInfo {
  id: string;
  name: string;
  status: ServerStatus;
  crowd: ServerCrowd;
  /** Giờ mở (ms); 0 là đã mở từ trước. status soon thì đếm ngược tới đây. */
  openAt: number;
  /** Mở trong onlineServers.newDays ngày. */
  isNew: boolean;
  recommended: boolean;
  /** Máy chủ có đặc quyền Beta (Alpha Test): game hiện nhãn. */
  beta: boolean;
  /**
   * UR mở theo tuổi máy chủ: mốc (ms) Banner Tuần của máy chủ bắt đầu ra UR (serverUrOpenAt của @nxt/data). serverNow
   * trước mốc thì game hiện tỷ lệ UR dồn về SSR. Thiếu (server cũ) là không khóa.
   */
  urOpenAt?: number;
}

export interface ServersResponse {
  servers: ServerInfo[];
  /** Id máy chủ gợi ý (mới nhất còn chỗ), rỗng là không có. */
  recommended: string;
  serverNow: number;
}

/** Một nhân vật của tài khoản. */
export interface RoleInfo {
  roleId: string;
  serverId: string;
  serverName: string;
  name: string;
  /** Ải cao nhất đã qua (số thứ tự), lực chiến: bản chụp lúc chơi gần nhất. */
  stage: number;
  power: number;
  lastSeenAt: number;
  createdAt: number;
}

export interface RolesResponse {
  roles: RoleInfo[];
  /** Tài khoản đã khai tuổi và đồng ý điều khoản bản nào (0 là chưa). */
  legalVersion: number;
}

export interface CreateRoleBody {
  serverId: string;
}

export interface CreateRoleResponse {
  role: RoleInfo;
  /** true là nhân vật bỏ tutorial (đã có nhân vật xong tutorial ở máy chủ khác). */
  skipTutorial: boolean;
}

export interface RoleNameCheckResponse {
  name: string;
  available: boolean;
}

/** grantId của quà khởi đầu máy chủ (system_grant, mỗi nhân vật một lần). */
export function serverWelcomeGrantId(serverId: string): string {
  return `srv:${serverId}:welcome`;
}

/** Khóa so tên trong cụm: cắt khoảng trắng hai đầu, gộp khoảng trắng giữa, chữ thường (không phân biệt hoa thường). */
export function roleNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Màu cột trạng thái busyRatio ở onlineServers (servers.json). */
export function serverCrowd(s: { status: ServerStatus; capacity: number; roleCount: number }, busyRatio: number): ServerCrowd {
  if (s.status === 'maintenance' || s.status === 'wiping' || s.status === 'closed') return 'maintenance';
  if (s.status === 'soon') return 'soon';
  if (s.status === 'full' || s.capacity <= 0 || s.roleCount >= s.capacity) return 'full';
  return s.roleCount / s.capacity >= busyRatio ? 'busy' : 'free';
}

/**
 * Trạng thái cho phép người đã có nhân vật vào chơi. Máy chủ đã gộp (merged) vẫn chơi được, nhân vật giữ nhãn máy chủ cũ
 * và dùng cụm của máy chủ đích (servers.world_id đã đổi); chỉ không nhận nhân vật mới.
 */
export function serverPlayable(status: ServerStatus): boolean {
  return status === 'open' || status === 'full' || status === 'hidden' || status === 'merged';
}

/** Trạng thái cho phép tạo nhân vật mới (còn phải kiểm role_count < capacity). */
export function serverAcceptsRoles(status: ServerStatus): boolean {
  return status === 'open';
}

/**
 * Dữ liệu khởi tạo nhân vật (lệnh hệ thống role_init, PlayerActor.initRole gọi ngay sau khi tạo dòng roles). skipTutorial: đặt
 * tutorialDone và phát bù quà tutorial (core-data). legal: tài khoản đã khai tuổi thì ghi sẵn để nhân vật không hỏi lại.
 */
export interface RoleInit {
  serverId: string;
  skipTutorial: boolean;
  legal?: { version: number; birthYear: number };
}

// Admin

export interface AdminServerRow {
  id: string;
  name: string;
  worldId: string;
  status: ServerStatus;
  capacity: number;
  roleCount: number;
  openAt: number;
  recommended: boolean;
  perks: { beta?: boolean; welcome?: RewardEntry[] };
  mergedInto: string;
  createdAt: number;
  updatedAt: number;
  /** Số nhân vật hoạt động 24 giờ, 7 ngày (roles.last_seen_at), số người đã nạp (purchases). */
  active1d: number;
  active7d: number;
  payers: number;
}

export interface AdminServersResponse {
  servers: AdminServerRow[];
}

export interface AdminServerCreateBody {
  /** Chữ thường, số, gạch dưới, 1 đến 16 ký tự (ví dụ s1). Cụm mới = id. */
  id: string;
  name: string;
  capacity?: number;
  /** 0 hay thiếu là mở ngay; giờ tương lai là trạng thái soon tới lúc đó. */
  openAt?: number;
  recommended?: boolean;
  perks?: { beta?: boolean; welcome?: RewardEntry[] };
}

export interface AdminServerUpdateBody {
  name?: string;
  capacity?: number;
  /** Admin chỉ đặt open, full, maintenance, hidden ở (gộp, đóng, xóa sạch là). */
  status?: 'open' | 'full' | 'maintenance' | 'hidden';
  openAt?: number;
  recommended?: boolean;
  perks?: { beta?: boolean; welcome?: RewardEntry[] };
}
