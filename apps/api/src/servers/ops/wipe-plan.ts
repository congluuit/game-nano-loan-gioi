// Danh sách của một việc xóa sạch hay Dò rác (nhân vật, tài khoản, chat riêng, DO thế giới) cất trong c.store
// theo từng mảnh để không vượt giới hạn một giá trị storage của DO (128 KiB), và bước gom danh sách dùng chung cho wipe và check.
// Mức xóa (WipePlan.level):
//   world: máy chủ là máy chủ duy nhất chưa closed của cụm, không gộp đi: xóa nhân vật cộng mọi dữ liệu cụm (DO thế giới, dòng
//          world_id).
//   roles: máy chủ đã gộp đi (merged_into khác rỗng) hay cụm còn máy chủ khác chưa closed: chỉ xóa nhân vật của máy chủ (rời bang,
//          gỡ bảng xếp hạng kỳ này, kỳ trước và bậc thang của cụm, gỡ khỏi Giải Đỉnh Cao, Bang chiến và hàng thư thưởng của cụm),
//          không đụng dữ liệu cụm.
import { ALPHA_SERVER_ID, ALPHA_WORLD_ID, isVirtualId } from '@nxt/core';
import { onlineServers } from '@nxt/data';
import type { Env } from '../../env';
import { dmName, dmPair } from '../../chat/core';
import { guildName, guildPartyName, worldName } from '../../names';
import { HUB_NAME, warName } from '../../guildwar/schedule';
import type { OpStore } from './engine';
import { DAY_RE, legacyNames, objKey, parseObjKey } from './legacy';
import type { ObjKey } from './legacy';

/** Số phần tử mỗi mảnh danh sách trong c.store. */
const CHUNK = 400;
const ID_CHUNK = 100;

export type WipeLevel = 'world' | 'roles';

export interface ServerRow {
  id: string;
  world_id: string;
  status: string;
  merged_into: string;
  created_at: number;
}

export interface WipePlan {
  serverId: string;
  worldId: string;
  level: WipeLevel;
  /** Trạng thái máy chủ lúc gom. */
  status: string;
  roles: number;
  users: number;
  dms: number;
  objects: number;
  guilds: number;
  /** Mức nhân vật: số DO Giải Đỉnh Cao, Bang chiến của cụm cần gỡ nhân vật (opsForget). Kế hoạch cũ thiếu trường này là 0. */
  forget?: number;
  /**
   * Máy chủ đã gộp đi: cụm cũ của nó (id máy chủ, Alpha là '') khi không còn máy chủ nào trỏ vào, để xóa lịch sử hạng kỳ đã chốt
   * mà việc gộp giữ lại (board_snapshots, board_periods). Không có thì null.
   */
  historyWorld?: string | null;
  /**
   * Thu lại Beta (kind beta_reset): không xóa tài khoản, giữ khóa KV srv:<id>:* (cờ Beta riêng đã tắt), giữ bảng tables.ts
   * RESET_KEEP trừ khi dropLogs. Thiếu là Xóa sạch.
   */
  reset?: boolean;
  /** Thu lại Beta: xóa luôn log admin, mã quà, thư hàng loạt của máy chủ (opts.dropLogs). */
  dropLogs?: boolean;
}

export const LIST_ROLES = 'roles';
/** Tài khoản của nhân vật thật (không phải người ảo). */
export const LIST_USERS = 'users';
/** Nhân vật cũ có role_id = user_id (không xóa ở bảng khóa theo tài khoản). */
export const LIST_ACCOUNT_IDS = 'acct';
export const LIST_DMS = 'dms';
export const LIST_OBJECTS = 'objs';
export const LIST_GUILDS = 'guilds';
/** Mức nhân vật: DO Giải Đỉnh Cao, hub và cặp Bang chiến của cụm (ObjKey) để gỡ nhân vật đã xóa (ghép). */
export const LIST_FORGET = 'forget';

const pad = (i: number) => String(i).padStart(5, '0');

/** Ghi đè danh sách name (xóa mảnh cũ). */
export async function putList(store: OpStore, name: string, items: readonly string[]): Promise<void> {
  for (;;) {
    const old = await store.list<unknown>(`${name}:`, 200);
    if (!old.size) break;
    for (const k of old.keys()) await store.delete(k);
  }
  for (let i = 0; i * CHUNK < items.length; i++) await store.put(`${name}:${pad(i)}`, items.slice(i * CHUNK, (i + 1) * CHUNK));
  await store.put(`${name}#n`, items.length);
}

export async function listLength(store: OpStore, name: string): Promise<number> {
  return Number((await store.get<number>(`${name}#n`)) ?? 0);
}

/** Phần tử [start, start + count) của danh sách. */
export async function listRange(store: OpStore, name: string, start: number, count: number): Promise<string[]> {
  const out: string[] = [];
  if (count <= 0) return out;
  const end = start + count;
  for (let ci = Math.floor(start / CHUNK); ci * CHUNK < end; ci++) {
    const chunk = await store.get<string[]>(`${name}:${pad(ci)}`);
    if (!chunk || !chunk.length) break;
    const base = ci * CHUNK;
    for (let j = Math.max(0, start - base); j < chunk.length && base + j < end; j++) out.push(chunk[j]!);
  }
  return out;
}

export async function listAll(store: OpStore, name: string): Promise<string[]> {
  return listRange(store, name, 0, await listLength(store, name));
}

export async function readServer(db: D1Database, id: string): Promise<ServerRow | null> {
  return db.prepare('SELECT id, world_id, status, merged_into, created_at FROM servers WHERE id = ?1').bind(id).first<ServerRow>();
}

/** Máy chủ khác chưa closed dùng chung cụm worldId. */
export async function sharingServers(db: D1Database, serverId: string, worldId: string): Promise<string[]> {
  const { results } = await db.prepare("SELECT id FROM servers WHERE world_id = ?1 AND id <> ?2 AND status <> 'closed' ORDER BY id")
    .bind(worldId, serverId).all<{ id: string }>();
  return results.map(r => r.id);
}

/** Mức xóa của máy chủ (xem đầu file). */
export async function wipeLevel(db: D1Database, s: ServerRow): Promise<WipeLevel> {
  if (s.merged_into) return 'roles';
  return (await sharingServers(db, s.id, s.world_id)).length ? 'roles' : 'world';
}

const DAY_MS = 86_400_000;
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Ngày đầu dò tên DO cũ của cụm: legacyFrom, hay ngày tạo sớm nhất của các máy chủ trong cụm nếu muộn hơn (cụm Alpha luôn legacyFrom). */
async function legacyFromOf(db: D1Database, worldId: string): Promise<string> {
  const from = DAY_RE.test(onlineServers.ops.legacyFrom) ? onlineServers.ops.legacyFrom : '2026-10-01';
  if (!worldId) return from;
  const row = await db.prepare('SELECT MIN(created_at) AS t FROM servers WHERE world_id = ?1').bind(worldId).first<{ t: number | null }>();
  const t = Number(row?.t ?? 0);
  if (!t) return from;
  const d = isoDay(t - DAY_MS);
  return d > from ? d : from;
}

export interface CollectOpts {
  /** Dò thêm tên DO cũ (legacy.ts). Việc xóa luôn bật; Dò rác riêng chỉ bật khi máy chủ đã wiping, closed (DO đã có bia mộ). */
  legacy: boolean;
  /** Hỏi GuildWarHub các cặp đã ghép. Dò rác riêng chỉ hỏi khi hub có trong sổ (hỏi hub chưa có là dựng nó). */
  askHub: 'always' | 'if_listed';
  /** Thu lại Beta (WipePlan.reset, dropLogs). */
  reset?: boolean;
  dropLogs?: boolean;
}

/** Gom danh sách vào store, trả kế hoạch. */
export async function collectPlan(env: Env, store: OpStore, s: ServerRow, now: number, opts: CollectOpts): Promise<WipePlan> {
  const db = env.DB;
  const level = await wipeLevel(db, s);
  const worldId = s.world_id ?? '';

  const roleRows = (await db.prepare('SELECT role_id, user_id FROM roles WHERE server_id = ?1 ORDER BY role_id').bind(s.id)
    .all<{ role_id: string; user_id: string }>()).results;
  const roles = roleRows.map(r => r.role_id);
  const users = [...new Set(roleRows.filter(r => !isVirtualId(r.role_id) && r.user_id).map(r => r.user_id))].sort();
  const accountIds = roleRows.filter(r => r.role_id === r.user_id && !isVirtualId(r.role_id)).map(r => r.role_id);

  // Chat riêng: gom trước khi xóa nhân vật (PlayerActor.wipe xóa dm_threads).
  const dms = new Set<string>();
  for (let i = 0; i < roles.length; i += ID_CHUNK) {
    const list = JSON.stringify(roles.slice(i, i + ID_CHUNK));
    const { results } = await db.prepare(
      'SELECT player_id AS a, other_id AS b FROM dm_threads WHERE player_id IN (SELECT value FROM json_each(?1)) OR other_id IN (SELECT value FROM json_each(?1))'
    ).bind(list).all<{ a: string; b: string }>();
    for (const r of results) {
      const p = dmPair(r.a, r.b);
      if (p) dms.add(dmName(p[0], p[1]));
    }
  }

  const objs = new Set<ObjKey>();
  let guilds: string[] = [];
  if (level === 'world') {
    const listed = (await db.prepare('SELECT ns, name FROM world_objects WHERE world_id = ?1').bind(worldId).all<{ ns: string; name: string }>()).results;
    for (const r of listed) if (WORLD_NS.has(r.ns)) objs.add(objKey(r.ns as never, r.name));
    guilds = (await db.prepare('SELECT id FROM guilds WHERE world_id = ?1').bind(worldId).all<{ id: string }>()).results.map(r => r.id);
    for (const g of guilds) {
      objs.add(objKey('GUILD', guildName(g)));
      objs.add(objKey('GUILD_PARTY', guildPartyName(g)));
    }
    if (opts.legacy) {
      const periods = (await db.prepare('SELECT board, period FROM board_periods WHERE world_id = ?1').bind(worldId)
        .all<{ board: string; period: string }>()).results;
      for (const k of legacyNames(worldId, await legacyFromOf(db, worldId), now, periods)) objs.add(k);
    }
    const hubName = worldName(worldId, HUB_NAME);
    if (opts.askHub === 'always' || objs.has(objKey('GUILD_WAR_HUB', hubName))) {
      const hub = env.GUILD_WAR_HUB.get(env.GUILD_WAR_HUB.idFromName(hubName));
      for (const w of await hub.opsWarIds()) objs.add(objKey('GUILD_WAR', worldName(worldId, warName(w))));
    }
  }
  // Mức nhân vật: cụm còn sống, nhân vật bị xóa vẫn có thể nằm trong Giải Đỉnh Cao, ảnh chụp và đóng góp Bang chiến, hàng thư thưởng;
  // thư gửi tới id đã xóa sẽ dựng lại PlayerActor. Gom các DO đó để gỡ (opsForget) trước khi xóa nhân vật.
  const forget = new Set<ObjKey>();
  if (level === 'roles') {
    const listed = (await db.prepare("SELECT ns, name FROM world_objects WHERE world_id = ?1 AND ns IN ('SUMMIT', 'GUILD_WAR_HUB', 'GUILD_WAR')")
      .bind(worldId).all<{ ns: string; name: string }>()).results;
    for (const r of listed) forget.add(objKey(r.ns as never, r.name));
    forget.add(objKey('GUILD_WAR_HUB', worldName(worldId, HUB_NAME)));
  }

  // Hub trước: tắt alarm điều phối trước khi xóa các cặp Bang chiến.
  const objList = [...objs].sort((a, b) => {
    const ha = parseObjKey(a).ns === 'GUILD_WAR_HUB' ? 0 : 1;
    const hb = parseObjKey(b).ns === 'GUILD_WAR_HUB' ? 0 : 1;
    return ha - hb || (a < b ? -1 : a > b ? 1 : 0);
  });

  let historyWorld: string | null = null;
  if (level === 'roles' && s.merged_into) {
    const own = s.id === ALPHA_SERVER_ID ? ALPHA_WORLD_ID : s.id;
    const used = await db.prepare('SELECT COUNT(*) AS n FROM servers WHERE world_id = ?1').bind(own).first<{ n: number }>();
    if (!Number(used?.n ?? 0)) historyWorld = own;
  }

  await putList(store, LIST_ROLES, roles);
  await putList(store, LIST_USERS, users);
  await putList(store, LIST_ACCOUNT_IDS, accountIds);
  await putList(store, LIST_DMS, [...dms].sort());
  await putList(store, LIST_OBJECTS, objList);
  await putList(store, LIST_GUILDS, guilds);
  await putList(store, LIST_FORGET, [...forget].sort());
  const plan: WipePlan = {
    serverId: s.id, worldId, level, status: s.status, roles: roles.length, users: users.length, dms: dms.size, objects: objList.length,
    guilds: guilds.length, forget: forget.size, historyWorld, ...(opts.reset ? { reset: true, ...(opts.dropLogs ? { dropLogs: true } : {}) } : {})
  };
  await store.put('plan', plan);
  return plan;
}

const WORLD_NS = new Set(['BOARD', 'WORLD_BOSS', 'LADDER', 'WORLD_CHAT', 'GUILD', 'GUILD_WAR_HUB', 'GUILD_WAR', 'SUMMIT']);

export async function readPlan(store: OpStore): Promise<WipePlan> {
  const p = await store.get<WipePlan>('plan');
  if (!p) throw new Error('Mất kế hoạch của việc (store plan)');
  return p;
}
