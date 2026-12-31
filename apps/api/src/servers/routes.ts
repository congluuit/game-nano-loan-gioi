// Route máy chủ và nhân vật (7, 8). Hợp đồng dây ở @nxt/core net-servers.ts.
// index.ts gắn: /v1/servers công khai (rateLimitRead), /v1/roles và /v1/roles/* qua requireSession, banCheck.
//   GET  /v1/servers       danh sách người chơi thấy: bỏ closed, wiping, merged; hidden chỉ hiện với tài khoản đã có nhân vật ở đó
//                          (có phiên thì đọc, không phiên thì bỏ hidden); soon tới open_at thì là open (registry effectiveStatus).
//   GET /v1/roles nhân vật của tài khoản (c.var.userId) ở từng máy chủ, legalVersion từ user_legal. Nhân vật ở
//                          máy chủ đã gộp (merged) vẫn hiện và vào chơi được (serverPlayable, cụm theo servers.world_id đã đổi);
//                          chỉ bỏ máy chủ closed, wiping. GET /v1/servers không hiện merged nên người mới không tạo nhân vật ở đó.
//   POST /v1/roles         { serverId } tạo nhân vật: 404 server_unknown, 403 server_closed, 409 server_full, role_exists. Sức chứa
//                          giữ bằng một câu UPDATE có điều kiện role_count < capacity (hai người tạo cùng lúc không vượt trần), rồi
//                          ghi roles (UNIQUE(user_id, server_id) chặn tạo trùng, trùng thì trả lại suất). roleId r_<16 chữ số>.
//                          skipTutorial khi tài khoản đã có nhân vật tutorial_done; legal từ user_legal. PlayerActor.initRole.
//   GET  /v1/roles/name    ?name= tên còn trống trong cụm của nhân vật đang chơi (X-Role) không.
// ServerInfo.urOpenAt: mốc Banner Tuần của máy chủ ra UR (serverUrOpenAt), game hiện tỷ lệ.
import { Hono } from 'hono';
import { roleNameKey, serverAcceptsRoles, serverCrowd } from '@nxt/core';
import type {
  CreateRoleBody, CreateRoleResponse, RoleInfo, RoleInit, RoleNameCheckResponse, RolesResponse, ServerInfo, ServersResponse
} from '@nxt/core';
import { onlineServers, serverUrOpenAt } from '@nxt/data';
import type { AppEnv, Env } from '../env';
import { sessionUserId } from '../auth';
import { forgetRegistry, forgetRoles, getServer, listServers } from './registry';
import { nameTakenIn } from './roles';
import type { ServerRecord } from './registry';

export const serversRoutes = new Hono<AppEnv>();

/** Trạng thái không bao giờ hiện trong danh sách máy chủ (merged: đã gộp, người mới vào máy chủ đích). */
const GONE = new Set(['closed', 'wiping', 'merged']);
const SERVER_ID_RE = /^[a-z0-9_]{1,16}$/;
/** Độ dài tên tối đa khi tra (profileData cắt ở core; đây chỉ chặn chuỗi quá dài). */
const NAME_MAX = 40;
/** Số nhân vật cũ tối đa nhìn trạng thái tutorial thật khi D1 chưa đồng bộ. */
const PEEK_MAX = 5;

const errBody = (code: string, error: string, extra: Record<string, unknown> = {}) => ({ error, code, ...extra });

function infoOf(s: ServerRecord, now: number): ServerInfo {
  return {
    id: s.id, name: s.name, status: s.status, crowd: serverCrowd(s, onlineServers.busyRatio), openAt: s.openAt,
    isNew: s.openAt > 0 && now - s.openAt < onlineServers.newDays * 86_400_000, recommended: s.recommended, beta: !!s.perks.beta,
    urOpenAt: serverUrOpenAt(s)
  };
}

/** Máy chủ gợi ý: cờ recommended còn nhận nhân vật, không có thì máy chủ mới nhất còn chỗ. */
function pickRecommended(list: readonly ServerRecord[]): string {
  const open = list.filter(s => serverAcceptsRoles(s.status) && s.roleCount < s.capacity);
  const flagged = open.filter(s => s.recommended);
  const pool = flagged.length ? flagged : open;
  const best = [...pool].sort((a, b) => (b.openAt || b.createdAt) - (a.openAt || a.createdAt))[0];
  return best?.id ?? '';
}

async function userServerIds(env: Env, userId: string): Promise<Set<string>> {
  try {
    const { results } = await env.DB.prepare('SELECT server_id FROM roles WHERE user_id = ?1').bind(userId).all<{ server_id: string }>();
    return new Set(results.map(r => r.server_id));
  } catch {
    return new Set();
  }
}

serversRoutes.get('/servers', async c => {
  const now = Date.now();
  const all = await listServers(c.env);
  const hasHidden = all.some(s => s.status === 'hidden');
  let mine = new Set<string>();
  if (hasHidden) {
    try {
      const userId = await sessionUserId(c);
      if (userId) mine = await userServerIds(c.env, userId);
    } catch {
      mine = new Set();
    }
  }
  const list = all.filter(s => !GONE.has(s.status) && (s.status !== 'hidden' || mine.has(s.id)));
  const body: ServersResponse = { servers: list.map(s => infoOf(s, now)), recommended: pickRecommended(list), serverNow: now };
  return c.json(body);
});

interface RoleRow {
  role_id: string;
  server_id: string;
  name: string;
  stage: number;
  power: number;
  tutorial_done: number;
  last_seen_at: number;
  created_at: number;
}

function roleInfo(r: RoleRow, serverName: string): RoleInfo {
  return {
    roleId: r.role_id, serverId: r.server_id, serverName, name: r.name, stage: Number(r.stage) || 0, power: Number(r.power) || 0,
    lastSeenAt: Number(r.last_seen_at) || 0, createdAt: Number(r.created_at) || 0
  };
}

async function legalOf(env: Env, userId: string): Promise<{ version: number; birthYear: number } | null> {
  try {
    const row = await env.DB.prepare('SELECT birth_year, legal_version FROM user_legal WHERE user_id = ?1').bind(userId)
      .first<{ birth_year: number; legal_version: number }>();
    return row && row.legal_version > 0 ? { version: Number(row.legal_version), birthYear: Number(row.birth_year) || 0 } : null;
  } catch {
    return null;
  }
}

const ROLE_COLS = 'role_id, server_id, name, stage, power, tutorial_done, last_seen_at, created_at';

serversRoutes.get('/roles', async c => {
  const userId = c.var.userId;
  const [servers, rows, legal] = await Promise.all([
    listServers(c.env),
    c.env.DB.prepare(`SELECT ${ROLE_COLS} FROM roles WHERE user_id = ?1 ORDER BY last_seen_at DESC, created_at`).bind(userId).all<RoleRow>(),
    legalOf(c.env, userId)
  ]);
  const byId = new Map(servers.map(s => [s.id, s]));
  // Máy chủ merged vẫn hiện (người chơi cũ của máy chủ đã gộp vào chơi tiếp ở cụm đích).
  const roles = rows.results
    .filter(r => {
      const s = byId.get(r.server_id);
      return !s || (s.status !== 'closed' && s.status !== 'wiping');
    })
    .map(r => roleInfo(r, byId.get(r.server_id)?.name ?? r.server_id));
  const body: RolesResponse = { roles, legalVersion: legal?.version ?? 0 };
  return c.json(body);
});

/** roleId mới: r_ + 16 ký tự chữ số (DirectChat đọc id bằng [A-Za-z0-9_-]). */
export function newRoleId(): string {
  const abc = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let out = 'r_';
  for (const b of bytes) out += abc[b % abc.length];
  return out;
}

/** Tài khoản đã có nhân vật xong tutorial chưa. D1 chưa đồng bộ (nhân vật cũ chưa chơi lại từ khi có roles) thì nhìn state thật. */
async function accountTutorialDone(env: Env, userId: string): Promise<boolean> {
  const { results } = await env.DB.prepare('SELECT role_id, tutorial_done FROM roles WHERE user_id = ?1 ORDER BY tutorial_done DESC, last_seen_at DESC')
    .bind(userId).all<{ role_id: string; tutorial_done: number }>();
  if (results.some(r => r.tutorial_done)) return true;
  for (const r of results.slice(0, PEEK_MAX)) {
    try {
      const s = await env.PLAYER.get(env.PLAYER.idFromName(r.role_id)).peekState();
      if (s.story.tutorialDone) {
        await env.DB.prepare('UPDATE roles SET tutorial_done = 1 WHERE role_id = ?1').bind(r.role_id).run();
        return true;
      }
    } catch (e) {
      console.warn(`roles tutorial ${r.role_id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return false;
}

serversRoutes.post('/roles', async c => {
  const userId = c.var.userId;
  let body: Partial<CreateRoleBody>;
  try {
    body = await c.req.json<Partial<CreateRoleBody>>();
  } catch {
    return c.json(errBody('bad_request', 'Thân yêu cầu không phải JSON'), 400);
  }
  const serverId = typeof body?.serverId === 'string' ? body.serverId.trim() : '';
  if (!SERVER_ID_RE.test(serverId)) return c.json(errBody('bad_request', 'serverId không hợp lệ'), 400);
  const server = await getServer(c.env, serverId);
  if (!server || GONE.has(server.status)) return c.json(errBody('server_unknown', 'Không có máy chủ này'), 404);

  const db = c.env.DB;
  const existing = await db.prepare(`SELECT ${ROLE_COLS} FROM roles WHERE user_id = ?1 AND server_id = ?2`).bind(userId, serverId).first<RoleRow>();
  if (existing) return c.json(errBody('role_exists', 'Đã có nhân vật ở máy chủ này', { role: roleInfo(existing, server.name) }), 409);
  if (server.status === 'full') return c.json(errBody('server_full', 'Máy chủ đã đầy'), 409);
  if (!serverAcceptsRoles(server.status)) return c.json(errBody('server_closed', 'Máy chủ chưa mở tạo nhân vật', { status: server.status }), 403);

  const now = Date.now();
  // Giữ một suất. Máy chủ soon đã tới giờ thì D1 vẫn ghi soon: nhận cả soon có open_at đã qua và đổi luôn thành open.
  const take = await db.prepare(
    `UPDATE servers SET role_count = role_count + 1, updated_at = ?2,
       status = CASE WHEN status = 'soon' THEN 'open' ELSE status END
     WHERE id = ?1 AND role_count < capacity AND (status = 'open' OR (status = 'soon' AND open_at > 0 AND open_at <= ?2))`
  ).bind(serverId, now).run();
  if (Number(take.meta.changes ?? 0) === 0) {
    forgetRegistry();
    const fresh = await getServer(c.env, serverId);
    if (fresh && serverAcceptsRoles(fresh.status)) return c.json(errBody('server_full', 'Máy chủ đã đầy'), 409);
    return c.json(errBody('server_closed', 'Máy chủ chưa mở tạo nhân vật', { status: fresh?.status ?? server.status }), 403);
  }
  const release = () => db.prepare('UPDATE servers SET role_count = MAX(role_count - 1, 0) WHERE id = ?1').bind(serverId).run();

  const [skipTutorial, legal] = await Promise.all([accountTutorialDone(c.env, userId), legalOf(c.env, userId)]);
  const roleId = newRoleId();
  try {
    await db.prepare(
      `INSERT INTO roles (role_id, user_id, server_id, world_id, name, name_key, stage, power, tutorial_done, created_at, last_seen_at)
       VALUES (?1, ?2, ?3, ?4, '', '', 0, 0, ?5, ?6, ?6)`
    ).bind(roleId, userId, serverId, server.worldId, skipTutorial ? 1 : 0, now).run();
  } catch (e) {
    await release();
    const dup = await db.prepare(`SELECT ${ROLE_COLS} FROM roles WHERE user_id = ?1 AND server_id = ?2`).bind(userId, serverId).first<RoleRow>();
    if (dup) return c.json(errBody('role_exists', 'Đã có nhân vật ở máy chủ này', { role: roleInfo(dup, server.name) }), 409);
    throw e;
  }
  forgetRoles(userId, [roleId]);

  const init: RoleInit = { serverId, skipTutorial, ...(legal ? { legal } : {}) };
  try {
    const r = await c.env.PLAYER.get(c.env.PLAYER.idFromName(roleId)).initRole(init);
    if (!r.ok) throw new Error(r.error);
  } catch (e) {
    // Nhân vật chưa khởi tạo được: trả suất, bỏ dòng để người chơi tạo lại (roleId mới, PlayerActor cũ bỏ đi).
    console.error(`roles initRole ${roleId}: ${e instanceof Error ? e.message : String(e)}`);
    await db.prepare('DELETE FROM roles WHERE role_id = ?1').bind(roleId).run();
    await release();
    forgetRoles(userId, [roleId]);
    return c.json(errBody('bad_request', 'Chưa tạo được nhân vật, thử lại sau'), 500);
  }
  forgetRegistry();
  const row = await db.prepare(`SELECT ${ROLE_COLS} FROM roles WHERE role_id = ?1`).bind(roleId).first<RoleRow>();
  const out: CreateRoleResponse = {
    role: row ? roleInfo(row, server.name) : {
      roleId, serverId, serverName: server.name, name: '', stage: 0, power: 0, lastSeenAt: now, createdAt: now
    },
    skipTutorial
  };
  return c.json(out);
});

serversRoutes.get('/roles/name', async c => {
  const name = (c.req.query('name') ?? '').trim().replace(/\s+/g, ' ');
  if (!name || name.length > NAME_MAX) return c.json(errBody('bad_request', 'Tên không hợp lệ'), 400);
  const taken = await nameTakenIn(c.env, c.var.worldId, roleNameKey(name), c.var.playerId);
  const body: RoleNameCheckResponse = { name, available: !taken };
  return c.json(body);
});
