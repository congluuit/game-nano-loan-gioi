// Nhân vật đang chơi ở máy này. Module tầng dưới cùng của net: không import module net khác để
// api.ts, sync.ts và các màn đọc được mà không vòng import.
// - localStorage ROLE_KEY 'nxt-role' giữ { roleId, serverId, serverName, userId?, first?, urOpenAt? } của lần vào gần nhất. Màn
//   chào đọc để hiện "Máy chủ: <tên>" và chạm là vào lại nhân vật này.
// - roleHeaders: header X-Role cho mọi request vào game (api.ts authHeaders gắn, trừ /v1/auth/*, /v1/servers, /v1/roles).
// - roleScopedKey: khóa lưu máy theo nhân vật (nxt-save, nxt-net-queue, nxt-pay-pending, nxt-topup-mark, nxt-phongthan-day,
//   nxt-summit-pred-seen) thêm hậu tố ':<roleId>'. Nhân vật cũ (roleId = userId, dữ liệu có trước đây) dùng lại đúng khóa cũ
//   không hậu tố khi chưa có khóa hậu tố, để save đang có không mất.
// - Chỉ bật khi game có máy chủ (servers.ts gọi activateRoles lúc nạp: có API_URL hoặc dữ liệu giả ?mockservers). Bản offline
//   không bật nên khóa giữ nguyên tên cũ, không gửi X-Role.
// - Server từ chối nhân vật (403 role_invalid, role_blocked) thì noteRoleError báo người nghe (store.ts đưa về màn Chọn máy chủ).
import { ROLE_HEADER } from '@nxt/core';
import type { ServerExt } from '@nxt/core';

export const ROLE_KEY = 'nxt-role';

export interface StoredRole {
  roleId: string;
  serverId: string;
  serverName: string;
  /** Tài khoản lúc vào (session.playerId). roleId = userId là nhân vật cũ có trước đây. */
  userId?: string;
  /** Nhân vật đầu tiên của tài khoản: chỉ nhân vật này được chuyển save máy lên server (import). */
  first?: boolean;
  /** Giờ máy chủ mở UR ở Banner Tuần (ms). Không có là máy chủ không gửi (coi như đã mở). */
  urOpenAt?: number;
  /** Máy chủ có đặc quyền Beta (ServerInfo.beta, Alpha Test): nạp và quảng cáo thưởng một bấm (net/beta.ts betaOn). */
  beta?: boolean;
}

/** Mã lỗi server trả khi nhân vật không dùng được. */
export type RoleRejectCode = 'role_invalid' | 'role_blocked';

let active = false;
let cached: StoredRole | null | undefined;

function ls(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

/** servers.ts gọi lúc nạp: game có máy chủ (API hoặc dữ liệu giả) thì khóa lưu và header theo nhân vật. */
export function activateRoles(on: boolean): void {
  active = on;
  cached = undefined;
}

export function rolesActive(): boolean {
  return active;
}

export function parseRole(raw: string | null): StoredRole | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as Partial<StoredRole> | null;
    if (!r || typeof r.roleId !== 'string' || !r.roleId || typeof r.serverId !== 'string') return null;
    return {
      roleId: r.roleId,
      serverId: r.serverId,
      serverName: typeof r.serverName === 'string' ? r.serverName : r.serverId,
      ...(typeof r.userId === 'string' ? { userId: r.userId } : {}),
      ...(r.first === true ? { first: true } : {}),
      ...(typeof r.urOpenAt === 'number' && Number.isFinite(r.urOpenAt) ? { urOpenAt: r.urOpenAt } : {}),
      ...(r.beta === true ? { beta: true } : {})
    };
  } catch {
    return null;
  }
}

/** Nhân vật đang chọn (đọc localStorage một lần rồi giữ trong bộ nhớ). Bản không máy chủ luôn null. */
export function currentRole(st: Storage | null = ls()): StoredRole | null {
  if (!active) return null;
  if (cached === undefined) {
    try { cached = parseRole(st?.getItem(ROLE_KEY) ?? null); } catch { cached = null; }
  }
  return cached;
}

/** Ghi (hoặc xóa khi null) nhân vật đang chọn. */
export function setCurrentRole(r: StoredRole | null, st: Storage | null = ls()): void {
  cached = active ? r : null;
  try {
    if (r) st?.setItem(ROLE_KEY, JSON.stringify(r));
    else st?.removeItem(ROLE_KEY);
  } catch { /* bộ nhớ khóa: chỉ giữ trong phiên */ }
}

/** Nhân vật cũ có trước đây: roleId trùng id tài khoản. */
export function isLegacyRole(r: StoredRole): boolean {
  return r.userId !== undefined && r.roleId === r.userId;
}

/**
 * Khóa lưu máy của nhân vật r (mặc định nhân vật đang chọn). Không có nhân vật hay bản offline thì giữ khóa gốc. Nhân vật cũ
 * mà chưa có khóa hậu tố thì dùng khóa gốc (save cũ).
 */
export function roleScopedKey(base: string, st: Storage | null = ls(), r: StoredRole | null = currentRole(st)): string {
  if (!active || !r) return base;
  const scoped = `${base}:${r.roleId}`;
  if (isLegacyRole(r)) {
    let have: string | null = null;
    try { have = st?.getItem(scoped) ?? null; } catch { have = null; }
    if (have === null) return base;
  }
  return scoped;
}

/** Header X-Role của nhân vật đang chọn; không có nhân vật thì rỗng (server dùng nhân vật cũ roleId = userId). */
export function roleHeaders(): Record<string, string> {
  const r = currentRole();
  return r ? { [ROLE_HEADER]: r.roleId } : {};
}

/** Route không gửi X-Role: đăng nhập, danh sách máy chủ, danh sách và tạo nhân vật (/v1/roles/name thì có gửi). */
export function roleExempt(path: string): boolean {
  const p = path.split('?')[0]!;
  return p.startsWith('/v1/auth/') || p === '/v1/servers' || p === '/v1/roles';
}

/**
 * Phần ext của ctx phía máy cho nhân vật đang chơi (UR mở theo tuổi máy chủ): { server: { id, urOpenAt } }. Chỉ có khi chơi với
 * máy chủ và máy chủ đã gửi urOpenAt; offline không có trường này. Màn chiêu mộ truyền vào ctx xem tỷ lệ để hiện đúng UR 0.
 */
export function clientServerExt(): ServerExt | undefined {
  const r = currentRole();
  if (!r || r.urOpenAt === undefined) return undefined;
  return { server: { id: r.serverId, urOpenAt: r.urOpenAt } };
}

// Server từ chối nhân vật

const rejectListeners = new Set<(code: RoleRejectCode, message: string) => void>();

export function onRoleRejected(fn: (code: RoleRejectCode, message: string) => void): () => void {
  rejectListeners.add(fn);
  return () => { rejectListeners.delete(fn); };
}

export function roleRejectCode(status: number, code: string | undefined): RoleRejectCode | null {
  return status === 403 && (code === 'role_invalid' || code === 'role_blocked') ? code : null;
}

/** Gọi ở mọi chỗ nhận lỗi HTTP: 403 role_invalid hay role_blocked thì báo người nghe. Trả true nếu là lỗi nhân vật. */
export function noteRoleError(status: number, code: string | undefined, message = ''): boolean {
  const c = roleRejectCode(status, code);
  if (!c || !active) return c !== null;
  for (const fn of [...rejectListeners]) fn(c, message);
  return true;
}

/** Như noteRoleError nhưng đọc { error, code } từ thân lỗi JSON. */
export function noteRoleFailure(status: number, data: unknown): boolean {
  const d = (data && typeof data === 'object' ? data : {}) as { error?: unknown; code?: unknown };
  return noteRoleError(status, typeof d.code === 'string' ? d.code : undefined, typeof d.error === 'string' ? d.error : '');
}
