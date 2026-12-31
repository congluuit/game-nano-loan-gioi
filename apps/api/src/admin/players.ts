// Tra người chơi cho admin: bảng user, session, account của better-auth (D1) cộng PlayerActor.peekState (tên trong game,
// ải). Bản dev cho tra cả người chơi `dev_<x>` (X-Dev-Player, không có dòng user) bằng id đúng.
// Người chơi ảo (D1 virtual_players, không có dòng user) cũng tìm thấy (tìm có chữ), cờ virtual true, isGuest
// false, lastSeen là lần cuối người ảo tự làm gì; chi tiết mở được với providers ['virtual'].
// Nhân vật (bảng roles, playerId = roleId). Nhân vật cũ có role_id = user.id; nhân vật thứ hai trở đi của tài khoản không
// có dòng user nên tra qua roles (tài khoản ở roles.user_id). searchPlayers nhận server để lọc theo bộ chọn máy chủ. Không chọn
// máy chủ thì vẫn tìm cả tên nhân vật (roles.name) và id nhân vật ở mọi máy chủ; dòng nào là nhân vật đều ghi serverId.
import { ALPHA_SERVER_ID, isVirtualId } from '@nxt/core';
import type { AdminPlayerDetail, AdminPlayerRow, PlayerState } from '@nxt/core';
import { onlineAdmin } from '@nxt/data';
import type { Env } from '../env';
import { readBan } from './bans';

interface UserRow {
  id: string;
  name: string;
  email: string;
  isGuest: number | null;
  createdAt: string | number;
  lastSeen: string | number | null;
  banned: number;
}

/** better-auth trên D1 lưu ngày dạng chuỗi ISO (bản cũ có thể là số ms). */
const ms = (v: string | number | null | undefined): number => (typeof v === 'number' ? v : v ? Date.parse(v) || 0 : 0);

const USER_SELECT = `SELECT u.id, u.name, u.email, u.isGuest, u.createdAt,
  (SELECT MAX(s.updatedAt) FROM session s WHERE s.userId = u.id) AS lastSeen,
  EXISTS (SELECT 1 FROM player_bans b WHERE b.player_id = u.id) AS banned
  FROM "user" u`;

interface VirtualRow {
  id: string;
  name: string;
  created_at: number;
  last_act_at: number;
  banned: number;
}

const VIRTUAL_SELECT = `SELECT v.id, v.name, v.created_at, v.last_act_at,
  EXISTS (SELECT 1 FROM player_bans b WHERE b.player_id = v.id) AS banned
  FROM virtual_players v`;

function virtualRowOf(v: VirtualRow, state: PlayerState | null): AdminPlayerRow {
  return {
    playerId: v.id,
    name: state?.profile.name || v.name,
    isGuest: false,
    createdAt: v.created_at,
    lastSeen: v.last_act_at,
    stage: state?.campaign.cleared ?? 0,
    banned: !!v.banned,
    virtual: true
  };
}

async function virtualById(env: Env, id: string): Promise<VirtualRow | null> {
  if (!isVirtualId(id)) return null;
  try {
    return await env.DB.prepare(`${VIRTUAL_SELECT} WHERE v.id = ?`).bind(id).first<VirtualRow>();
  } catch {
    return null; // chưa có migration 0017
  }
}

async function searchVirtual(env: Env, term: string, like: string, limit: number): Promise<AdminPlayerRow[]> {
  let found: VirtualRow[];
  try {
    found = (await env.DB.prepare(`${VIRTUAL_SELECT} WHERE v.id = ?1 OR v.id LIKE ?2 ESCAPE '\\' OR v.name LIKE ?2 ESCAPE '\\' ORDER BY (v.id = ?1) DESC, v.created_at DESC LIMIT ?3`)
      .bind(term, like, limit).all<VirtualRow>()).results;
  } catch {
    return [];
  }
  return Promise.all(found.map(async v => virtualRowOf(v, await peek(env, v.id))));
}

const devId = (env: Env, id: string) => env.ENV_NAME !== 'production' && /^dev_[A-Za-z0-9_-]{1,60}$/.test(id);

async function peek(env: Env, id: string): Promise<PlayerState | null> {
  try {
    return await env.PLAYER.get(env.PLAYER.idFromName(id)).peekState();
  } catch (e) {
    console.error('admin: peekState lỗi', id, e);
    return null;
  }
}

function toRow(u: UserRow, state: PlayerState | null): AdminPlayerRow {
  return {
    playerId: u.id,
    name: state?.profile.name || u.name,
    isGuest: !!u.isGuest,
    createdAt: ms(u.createdAt) || state?.profile.createdAt || 0,
    lastSeen: ms(u.lastSeen),
    stage: state?.campaign.cleared ?? 0,
    banned: !!u.banned
  };
}

interface RoleRow {
  role_id: string;
  user_id: string;
  server_id: string;
  name: string;
  created_at: number;
  last_seen_at: number;
  u_name: string | null;
  u_created: string | number | null;
  isGuest: number | null;
  banned: number;
}

const ROLE_SELECT = `SELECT r.role_id, r.user_id, r.server_id, r.name, r.created_at, r.last_seen_at, u.name AS u_name, u.createdAt AS u_created,
  u.isGuest, EXISTS (SELECT 1 FROM player_bans b WHERE b.player_id = r.role_id OR b.player_id = r.user_id) AS banned
  FROM roles r LEFT JOIN "user" u ON u.id = r.user_id`;

function roleRowOf(r: RoleRow, state: PlayerState | null): AdminPlayerRow {
  const virtual = isVirtualId(r.role_id);
  return {
    playerId: r.role_id,
    // Tên trong máy chủ (roles.name) trước, chưa đặt thì tên trong state.
    name: r.name || state?.profile.name || r.u_name || '',
    isGuest: !virtual && !!r.isGuest,
    createdAt: Number(r.created_at) || ms(r.u_created) || state?.profile.createdAt || 0,
    lastSeen: Number(r.last_seen_at) || 0,
    stage: state?.campaign.cleared ?? 0,
    banned: !!r.banned,
    serverId: r.server_id,
    ...(r.user_id !== r.role_id ? { userId: r.user_id } : {}),
    ...(virtual ? { virtual: true } : {})
  };
}

async function roleById(env: Env, id: string): Promise<RoleRow | null> {
  try {
    return await env.DB.prepare(`${ROLE_SELECT} WHERE r.role_id = ?`).bind(id).first<RoleRow>();
  } catch {
    return null; // chưa có migration 0020
  }
}

/** Nhân vật của một máy chủ (bộ chọn máy chủ). Người chơi ảo chưa có dòng roles tính là của Alpha. */
async function searchServer(env: Env, server: string, term: string, limit: number): Promise<AdminPlayerRow[]> {
  const like = `%${term.replace(/[\\%_]/g, c => `\\${c}`)}%`;
  const found = term
    ? (await env.DB.prepare(`${ROLE_SELECT} WHERE r.server_id = ?1 AND (r.role_id = ?2 OR r.role_id LIKE ?3 ESCAPE '\\' OR r.name LIKE ?3 ESCAPE '\\' OR u.name LIKE ?3 ESCAPE '\\' OR u.email LIKE ?3 ESCAPE '\\') ORDER BY (r.role_id = ?2) DESC, r.created_at DESC LIMIT ?4`)
      .bind(server, term, like, limit).all<RoleRow>()).results
    : (await env.DB.prepare(`${ROLE_SELECT} WHERE r.server_id = ?1 ORDER BY r.created_at DESC LIMIT ?2`).bind(server, limit).all<RoleRow>()).results;
  const rows = await Promise.all(found.map(async r => roleRowOf(r, await peek(env, r.role_id))));
  if (term && server === ALPHA_SERVER_ID && rows.length < limit) {
    const seen = new Set(rows.map(r => r.playerId));
    for (const v of await searchVirtual(env, term, like, limit - rows.length)) {
      if (seen.has(v.playerId) || (await roleById(env, v.playerId))) continue;
      rows.push({ ...v, serverId: ALPHA_SERVER_ID });
    }
  }
  return rows;
}

/** Nhân vật mọi máy chủ khớp id (đúng hoặc một phần) hay tên trong máy chủ (roles.name). D1 chưa có bảng roles thì rỗng. */
async function searchRoles(env: Env, term: string, like: string, limit: number): Promise<RoleRow[]> {
  if (limit <= 0) return [];
  try {
    return (await env.DB.prepare(`${ROLE_SELECT} WHERE r.role_id = ?1 OR r.role_id LIKE ?2 ESCAPE '\\' OR r.name LIKE ?2 ESCAPE '\\' ORDER BY (r.role_id = ?1) DESC, r.created_at DESC LIMIT ?3`)
      .bind(term, like, limit).all<RoleRow>()).results;
  } catch {
    return [];
  }
}

/** Máy chủ của các id là nhân vật (dòng roles); D1 chưa có bảng roles thì rỗng. */
async function serversOf(env: Env, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  try {
    const { results } = await env.DB.prepare('SELECT role_id, server_id FROM roles WHERE role_id IN (SELECT value FROM json_each(?1))')
      .bind(JSON.stringify(ids)).all<{ role_id: string; server_id: string }>();
    for (const r of results) out.set(r.role_id, r.server_id);
  } catch {
    /* chưa có migration 0020 */
  }
  return out;
}

/**
 * Tìm theo id (đúng hoặc một phần), tên tài khoản, email, và tên nhân vật ở mọi máy chủ; q rỗng là người mới tạo gần nhất. Dòng nào
 * là nhân vật (có dòng roles) đều ghi serverId.
 */
export async function searchPlayers(env: Env, q: string, server = ''): Promise<AdminPlayerRow[]> {
  const limit = onlineAdmin.playerSearchLimit;
  const term = q.trim().slice(0, 64);
  if (server) return searchServer(env, server, term, limit);
  let users: UserRow[];
  if (!term) {
    users = (await env.DB.prepare(`${USER_SELECT} ORDER BY u.createdAt DESC LIMIT ?`).bind(limit).all<UserRow>()).results;
  } else {
    const like = `%${term.replace(/[\\%_]/g, c => `\\${c}`)}%`;
    users = (await env.DB.prepare(`${USER_SELECT} WHERE u.id = ?1 OR u.id LIKE ?2 ESCAPE '\\' OR u.name LIKE ?2 ESCAPE '\\' OR u.email LIKE ?2 ESCAPE '\\' ORDER BY (u.id = ?1) DESC, u.createdAt DESC LIMIT ?3`)
      .bind(term, like, limit).all<UserRow>()).results;
  }
  const rows: AdminPlayerRow[] = await Promise.all(users.map(async u => toRow(u, await peek(env, u.id))));
  if (term && rows.length < limit) {
    const like = `%${term.replace(/[\\%_]/g, c => `\\${c}`)}%`;
    const seen = new Set(rows.map(r => r.playerId));
    for (const r of await searchRoles(env, term, like, limit - rows.length)) {
      if (seen.has(r.role_id)) continue;
      seen.add(r.role_id);
      rows.push(roleRowOf(r, await peek(env, r.role_id)));
    }
    for (const r of await searchVirtual(env, term, like, limit - rows.length)) if (!seen.has(r.playerId)) rows.push(r);
  }
  // Tài khoản cũng là nhân vật (nhân vật cũ role_id = user.id), người ảo có dòng roles: ghi máy chủ.
  const srv = await serversOf(env, rows.filter(r => !r.serverId).map(r => r.playerId));
  for (let i = 0; i < rows.length; i++) {
    const sid = srv.get(rows[i]!.playerId);
    if (sid) rows[i] = { ...rows[i]!, serverId: sid };
  }
  if (term && devId(env, term) && !rows.some(r => r.playerId === term)) {
    const d = await devRow(env, term);
    if (d) rows.unshift(d.row);
  }
  return rows;
}

async function devRow(env: Env, id: string): Promise<{ row: AdminPlayerRow; state: PlayerState } | null> {
  const state = await peek(env, id);
  if (!state) return null;
  const ban = await readBan(env.DB, id);
  return {
    row: { playerId: id, name: state.profile.name, isGuest: true, createdAt: state.profile.createdAt, lastSeen: 0, stage: state.campaign.cleared, banned: !!ban },
    state
  };
}

/** Tài khoản sở hữu nhân vật (roles.user_id); không có dòng roles thì chính id (nhân vật cũ, người ảo, dev_<x>). */
export async function ownerOf(env: Env, id: string): Promise<string> {
  return (await roleById(env, id))?.user_id || id;
}

/** Có tài khoản này không (dòng user, hoặc dev_<x> ở bản dev). */
export async function playerExists(env: Env, id: string): Promise<boolean> {
  if (devId(env, id)) return true;
  if (await virtualById(env, id)) return true;
  if (await env.DB.prepare('SELECT 1 AS x FROM "user" WHERE id = ?').bind(id).first()) return true;
  return !!(await roleById(env, id));
}

export async function playerDetail(env: Env, id: string): Promise<AdminPlayerDetail | null> {
  const u = await env.DB.prepare(`${USER_SELECT} WHERE u.id = ?`).bind(id).first<UserRow>();
  const ban = await readBan(env.DB, id);
  if (!u) {
    const role = await roleById(env, id);
    if (role && !isVirtualId(id)) {
      const state = await peek(env, id);
      if (!state) return null;
      // Khóa ở mức tài khoản (roles.user_id) cũng chặn nhân vật này (middleware/ban.ts).
      const own = ban ?? (await readBan(env.DB, role.user_id));
      return { row: roleRowOf(role, state), state, ban: own, providers: await providersOf(env, role.user_id, !!role.isGuest) };
    }
    const v = await virtualById(env, id);
    if (v) {
      const state = await peek(env, id);
      return state ? { row: virtualRowOf(v, state), state, ban, providers: ['virtual'] } : null;
    }
    if (!devId(env, id)) return null;
    const d = await devRow(env, id);
    return d ? { row: d.row, state: d.state, ban, providers: ['dev'] } : null;
  }
  const state = await peek(env, id);
  if (!state) return null;
  const role = await roleById(env, id);
  const row = toRow(u, state);
  if (role) row.serverId = role.server_id;
  return { row, state, ban, providers: await providersOf(env, id, !!u.isGuest) };
}

async function providersOf(env: Env, userId: string, guest: boolean): Promise<string[]> {
  const { results } = await env.DB.prepare('SELECT providerId FROM account WHERE userId = ? ORDER BY createdAt').bind(userId).all<{ providerId: string }>();
  const providers = [...new Set(results.map(r => r.providerId))];
  if (guest && !providers.includes('guest')) providers.unshift('guest');
  return providers;
}
