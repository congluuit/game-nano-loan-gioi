// Sổ máy chủ và nhân vật (6).
//   - D1 `servers` là nguồn thật. Bản chụp ở KV CONTENT khóa SERVERS_KV_KEY ({ at, servers }) và bộ nhớ isolate, cả hai đệm
//     onlineServers.registryCacheMs (30 giây). D1 thiếu bảng hay lỗi thì chỉ có Alpha (alphaRecord), worker không có D1 cũng vậy.
//     Đường đọc không ghi KV nữa (trước đây mỗi isolate ghi lại mỗi 30 giây). Bản chụp chỉ ghi khi admin sửa máy chủ
//     (routes/admin-servers.ts writeSnapshot) và khi KV chưa có bản chụp nào; bản chụp cũ quá đệm thì đọc D1 cho isolate này thôi.
//   - status soon tự thành open khi tới open_at (effectiveStatus, tính lúc đọc nên không cần cron).
//   - resolveRole: requireSession gọi. X-Role phải là roles.role_id có user_id = userId, máy chủ chơi được (serverPlayable), không
//     thì 403 role_invalid hay role_blocked kèm status. Dòng roles đệm roleCacheMs (60 giây); trạng thái máy chủ đọc qua sổ (30 giây).
//     Không gửi header (client cũ): nhân vật Alpha của tài khoản (nhân vật cũ role_id = userId); opts.ensureLegacy thì tạo dòng roles
//     Alpha cho tài khoản chưa có (cộng role_count, không xét sức chứa vì người chơi cũ phải vào được).
//   - roleServer: DO và cron chỉ biết roleId (PlayerActor, thư hàng loạt) tra máy chủ và cụm hiện tại; không có dòng roles thì Alpha.
// Hợp đồng hàm (chữ ký cố định, các task khác gọi):
//   getServer(env, id), listServers(env), worldOfServer(env, serverId), resolveRole(env, userId, header, opts?), roleServer(env, roleId),
//   forgetRegistry() (admin sửa máy chủ thì gọi để isolate này đọc lại D1 ngay, bỏ qua bản chụp KV một lần).
import { ALPHA_SERVER_ID, ALPHA_WORLD_ID, serverPlayable } from '@nxt/core';
import type { ServerErrorCode, ServerStatus } from '@nxt/core';
import { onlineServers } from '@nxt/data';
import type { ServerPerks } from '@nxt/data';
import type { Env } from '../env';

/** Khóa KV giữ bản chụp sổ máy chủ (JSON { at, servers: ServerRecord[] }). */
export const SERVERS_KV_KEY = 'servers';

/** Một dòng D1 servers đã đọc (perks_json đã parse). */
export interface ServerRecord {
  id: string;
  name: string;
  worldId: string;
  status: ServerStatus;
  capacity: number;
  roleCount: number;
  openAt: number;
  recommended: boolean;
  perks: ServerPerks;
  mergedInto: string;
  createdAt: number;
  updatedAt: number;
}

/** Nhân vật đã chọn cho một request. */
export interface RoleRef {
  roleId: string;
  userId: string;
  serverId: string;
  worldId: string;
}

export type RoleResolve = { ok: true; role: RoleRef } | { ok: false; status: 403; code: Extract<ServerErrorCode, 'role_invalid' | 'role_blocked'>; error: string; serverStatus?: ServerStatus };

export interface ResolveOpts {
  /** Không gửi X-Role và tài khoản chưa có nhân vật Alpha thì tạo dòng roles role_id = userId (chỉ đường /v1/state, /v1/cmd). */
  ensureLegacy?: boolean;
  /**
   * Đường mức tài khoản (/v1/roles, /v1/account): không gửi X-Role thì không xét trạng thái máy chủ Alpha, để khi Alpha
   * bảo trì, đang xóa hay đã đóng thì tài khoản vẫn xem, tạo nhân vật ở máy chủ khác và quản lý tài khoản.
   */
  roleOptional?: boolean;
}

/** Dòng Alpha mặc định (khi D1 chưa có bảng servers, ví dụ test chỉ áp migration riêng). */
export function alphaRecord(): ServerRecord {
  const a = onlineServers.alpha;
  return {
    id: a.id, name: a.name, worldId: a.worldId, status: 'open', capacity: a.capacity, roleCount: 0, openAt: 0, recommended: true,
    perks: a.perks, mergedInto: '', createdAt: 0, updatedAt: 0
  };
}

/** Trạng thái đang có hiệu lực: soon tới open_at thì là open. */
export function effectiveStatus(s: { status: ServerStatus; openAt: number }, now = Date.now()): ServerStatus {
  return s.status === 'soon' && s.openAt > 0 && now >= s.openAt ? 'open' : s.status;
}

interface ServerRow {
  id: string;
  name: string;
  world_id: string;
  status: string;
  capacity: number;
  role_count: number;
  open_at: number;
  recommended: number;
  perks_json: string;
  merged_into: string;
  created_at: number;
  updated_at: number;
}

const STATUSES: readonly ServerStatus[] = ['soon', 'open', 'full', 'maintenance', 'hidden', 'merged', 'closed', 'wiping'];

function parsePerks(raw: string): ServerPerks {
  try {
    const p = JSON.parse(raw || '{}') as unknown;
    return p && typeof p === 'object' && !Array.isArray(p) ? (p as ServerPerks) : {};
  } catch {
    return {};
  }
}

/** Dòng D1 thành ServerRecord (test và admin-servers dùng lại). */
export function serverFromRow(r: ServerRow): ServerRecord {
  return {
    id: r.id,
    name: r.name,
    worldId: r.world_id ?? '',
    status: STATUSES.includes(r.status as ServerStatus) ? (r.status as ServerStatus) : 'closed',
    capacity: Number(r.capacity) || 0,
    roleCount: Number(r.role_count) || 0,
    openAt: Number(r.open_at) || 0,
    recommended: !!r.recommended,
    perks: parsePerks(r.perks_json),
    mergedInto: r.merged_into ?? '',
    createdAt: Number(r.created_at) || 0,
    updatedAt: Number(r.updated_at) || 0
  };
}

/** Đọc thẳng D1 (không đệm). Bảng rỗng thì chỉ Alpha. */
export async function readServersD1(db: D1Database): Promise<ServerRecord[]> {
  const { results } = await db.prepare('SELECT * FROM servers ORDER BY created_at, id').all<ServerRow>();
  return results.length ? results.map(serverFromRow) : [alphaRecord()];
}

const hasDb = (env: Env): boolean => !!(env as { DB?: unknown }).DB;
const hasKv = (env: Env): boolean => !!(env as { CONTENT?: unknown }).CONTENT;

// Đệm sổ máy chủ

/** Lỗi D1 thì giữ Alpha chừng này rồi thử lại (ngắn hơn đệm thường). */
const ERROR_KEEP_MS = 5_000;
let mem: { list: ServerRecord[]; at: number; ttl: number } | null = null;
/** forgetRegistry bật: lần đọc sau bỏ qua bản chụp KV, đọc D1 rồi ghi đè KV. */
let skipKv = false;

async function loadServers(env: Env): Promise<ServerRecord[]> {
  const now = Date.now();
  if (mem && now - mem.at < mem.ttl) return mem.list;
  const ttl = onlineServers.registryCacheMs;
  if (!hasDb(env)) {
    mem = { list: [alphaRecord()], at: now, ttl };
    return mem.list;
  }
  let missing = false;
  if (!skipKv && hasKv(env)) {
    try {
      const snap = await env.CONTENT.get<{ at: number; servers: ServerRecord[] }>(SERVERS_KV_KEY, 'json');
      missing = !snap || !Array.isArray(snap.servers) || !snap.servers.length;
      if (snap && !missing && now - Number(snap.at) < ttl) {
        mem = { list: snap.servers, at: now, ttl: Math.max(1000, ttl - (now - Number(snap.at))) };
        return mem.list;
      }
    } catch (e) {
      console.warn(`registry KV: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  let list: ServerRecord[];
  try {
    list = await readServersD1(env.DB);
  } catch (e) {
    console.warn(`registry D1: ${e instanceof Error ? e.message : String(e)}`);
    mem = { list: [alphaRecord()], at: now, ttl: ERROR_KEEP_MS };
    return mem.list;
  }
  skipKv = false;
  mem = { list, at: now, ttl };
  if (missing && hasKv(env)) {
    try {
      await env.CONTENT.put(SERVERS_KV_KEY, JSON.stringify({ at: now, servers: list }));
    } catch (e) {
      console.warn(`registry KV put: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return list;
}

/** Mọi máy chủ (kể cả đóng, ẩn), trạng thái đã tính soon tới giờ. */
export async function listServers(env: Env): Promise<ServerRecord[]> {
  const now = Date.now();
  return (await loadServers(env)).map(s => {
    const status = effectiveStatus(s, now);
    return status === s.status ? s : { ...s, status };
  });
}

export async function getServer(env: Env, id: string): Promise<ServerRecord | null> {
  return (await listServers(env)).find(s => s.id === id) ?? null;
}

/** Cụm hiện tại của máy chủ (gộp máy chủ đổi con trỏ này). Máy chủ lạ thì cụm Alpha. */
export async function worldOfServer(env: Env, serverId: string): Promise<string> {
  return (await getServer(env, serverId))?.worldId ?? ALPHA_WORLD_ID;
}

// Nhân vật

interface RoleHit {
  roleId: string;
  userId: string;
  serverId: string;
  worldId: string;
  at: number;
}

const ROLE_CACHE_MAX = 4000;
/** Khóa `<userId>\n<header>` (header rỗng là nhân vật Alpha của tài khoản) và `#<roleId>` (roleServer). */
const roleCache = new Map<string, RoleHit>();

function roleCacheGet(key: string, now: number): RoleHit | null {
  const hit = roleCache.get(key);
  if (!hit) return null;
  if (now - hit.at >= onlineServers.roleCacheMs) {
    roleCache.delete(key);
    return null;
  }
  return hit;
}

function roleCacheSet(key: string, hit: RoleHit): void {
  if (roleCache.size >= ROLE_CACHE_MAX) {
    const oldest = roleCache.keys().next().value;
    if (oldest !== undefined) roleCache.delete(oldest);
  }
  roleCache.set(key, hit);
}

/** Bỏ đệm nhân vật của một tài khoản (tạo nhân vật mới, xóa) và của các roleId đã cho. */
export function forgetRoles(userId: string, roleIds: readonly string[] = []): void {
  for (const [k, v] of roleCache) if ((userId && (v.userId === userId || k.startsWith(`${userId}\n`)))) roleCache.delete(k);
  for (const id of roleIds) roleCache.delete(`#${id}`);
}

type RoleRow = { role_id: string; user_id: string; server_id: string; world_id: string };

const legacy = (userId: string): RoleRef => ({ roleId: userId, userId, serverId: ALPHA_SERVER_ID, worldId: ALPHA_WORLD_ID });

/** Tạo dòng roles Alpha cho tài khoản cũ chưa có (client cũ không gửi X-Role). Đã có nhân vật Alpha thì không làm gì. */
async function ensureLegacyRole(env: Env, userId: string, now: number): Promise<void> {
  const res = await env.DB.prepare(
    `INSERT OR IGNORE INTO roles (role_id, user_id, server_id, world_id, name, name_key, stage, power, tutorial_done, created_at, last_seen_at)
     VALUES (?1, ?1, ?2, ?3, '', '', 0, 0, 0, ?4, ?4)`
  ).bind(userId, ALPHA_SERVER_ID, ALPHA_WORLD_ID, now).run();
  if (Number(res.meta.changes ?? 0) > 0) {
    await env.DB.prepare('UPDATE servers SET role_count = role_count + 1 WHERE id = ?1').bind(ALPHA_SERVER_ID).run();
  }
}

/** Máy chủ Alpha còn nhận nhân vật cũ tạo bù (open, full, hidden). */
async function legacyOpen(env: Env): Promise<boolean> {
  const st = (await getServer(env, ALPHA_SERVER_ID))?.status ?? 'open';
  return st === 'open' || st === 'full' || st === 'hidden';
}

/** Dòng roles cho request (không đệm). null là không có. */
async function lookupRole(env: Env, userId: string, header: string | undefined, opts: ResolveOpts, now: number): Promise<RoleRow | null> {
  if (!header) {
    const own = await env.DB.prepare('SELECT role_id, user_id, server_id, world_id FROM roles WHERE user_id = ?1 AND server_id = ?2')
      .bind(userId, ALPHA_SERVER_ID).first<RoleRow>();
    if (own) return own;
    // Alpha đã đóng, đang xóa hay đã gộp thì không tạo lại nhân vật cũ (xóa sạch Alpha xong Dò rác phải ra 0).
    if (opts.ensureLegacy && (await legacyOpen(env))) {
      await ensureLegacyRole(env, userId, now);
      return env.DB.prepare('SELECT role_id, user_id, server_id, world_id FROM roles WHERE user_id = ?1 AND server_id = ?2')
        .bind(userId, ALPHA_SERVER_ID).first<RoleRow>();
    }
    return null;
  }
  return env.DB.prepare('SELECT role_id, user_id, server_id, world_id FROM roles WHERE role_id = ?1').bind(header).first<RoleRow>();
}

/**
 * Chọn nhân vật cho request của tài khoản userId. header là giá trị X-Role (thiếu hoặc rỗng: nhân vật Alpha của tài khoản, tức nhân
 * vật cũ roleId = userId, cho client cũ). Worker không có D1 hay D1 thiếu bảng roles thì chỉ nhận nhân vật cũ.
 */
export async function resolveRole(env: Env, userId: string, header: string | undefined, opts: ResolveOpts = {}): Promise<RoleResolve> {
  const invalid: RoleResolve = { ok: false, status: 403, code: 'role_invalid', error: 'Nhân vật không thuộc tài khoản này' };
  const h = header && header !== userId ? header : '';
  if (h && !/^[A-Za-z0-9_-]{1,64}$/.test(h)) return invalid;
  const now = Date.now();
  const key = `${userId}\n${h}`;
  let hit = roleCacheGet(key, now);
  if (!hit) {
    if (!hasDb(env)) return h ? invalid : { ok: true, role: legacy(userId) };
    let row: RoleRow | null;
    try {
      row = await lookupRole(env, userId, h || undefined, opts, now);
    } catch (e) {
      // D1 chưa có bảng roles (worker test cũ, môi trường chưa migrate): chỉ nhân vật cũ.
      console.warn(`resolveRole: ${e instanceof Error ? e.message : String(e)}`);
      return h ? invalid : { ok: true, role: legacy(userId) };
    }
    if (!row) {
      if (h) return invalid;
      // Chưa có dòng roles và không tạo (đường /v1/roles): vẫn là nhân vật cũ ở Alpha, không đệm để lần tạo sau thấy ngay.
      hit = { ...legacy(userId), at: now };
    } else {
      if (row.user_id !== userId) return invalid;
      hit = { roleId: row.role_id, userId, serverId: row.server_id, worldId: row.world_id, at: now };
      roleCacheSet(key, hit);
    }
  }
  const server = await getServer(env, hit.serverId);
  const status: ServerStatus = server?.status ?? (hit.serverId === ALPHA_SERVER_ID ? 'open' : 'closed');
  // Đường mức tài khoản không gửi X-Role không bị chặn theo trạng thái Alpha.
  if (!serverPlayable(status) && !(opts.roleOptional && !h)) {
    return { ok: false, status: 403, code: 'role_blocked', error: 'Máy chủ đang tạm đóng', serverStatus: status };
  }
  return { ok: true, role: { roleId: hit.roleId, userId, serverId: hit.serverId, worldId: server?.worldId ?? hit.worldId } };
}

/** Máy chủ và cụm của một nhân vật (không có dòng roles thì Alpha: nhân vật cũ, người chơi ảo cũ). */
export async function roleServer(env: Env, roleId: string): Promise<{ serverId: string; worldId: string }> {
  const now = Date.now();
  const key = `#${roleId}`;
  let hit = roleCacheGet(key, now);
  if (!hit) {
    let serverId = ALPHA_SERVER_ID;
    if (hasDb(env)) {
      try {
        const row = await env.DB.prepare('SELECT server_id FROM roles WHERE role_id = ?1').bind(roleId).first<{ server_id: string }>();
        if (row) serverId = row.server_id;
      } catch (e) {
        console.warn(`roleServer: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    hit = { roleId, userId: '', serverId, worldId: '', at: now };
    roleCacheSet(key, hit);
  }
  return { serverId: hit.serverId, worldId: await worldOfServer(env, hit.serverId) };
}

/** Bỏ bộ nhớ đệm sổ máy chủ và nhân vật của isolate này; lần đọc sổ sau đọc D1 (bỏ qua bản chụp KV) rồi ghi lại KV. */
export function forgetRegistry(): void {
  mem = null;
  skipKv = true;
  roleCache.clear();
}
