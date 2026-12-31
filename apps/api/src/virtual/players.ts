// Tạo, liệt kê, xóa người chơi ảo. Hợp đồng ở @nxt/core net-virtual.ts.
// create: sinh lô (thiếu thì server sinh), id v_<batch>_<n> nối tiếp số lớn nhất của lô, tên từ bot_names (kiểu fakeChat của
//   home_chat.ts, không trùng trong lô), ngày theo day hoặc ngẫu nhiên trong days; ghi D1 virtual_players trước, rồi core
//   virtualState và PlayerActor.virtualInit (ghi state, đẩy lên bảng Tháp, Đấu trường như người thật). Người lỗi bị dọn sạch và vào
//   failed, không hỏng cả lô. guilds hay guildIds thì gọi social.ts virtualJoinGuilds (lỗi ghi vào failed). Không vượt
//   virtualData.maxTotal người cùng lúc. Chạy song song tối đa POOL người để 200 người không quá giờ request.
// list: D1 virtual_players (tối đa LIST_LIMIT dòng) + peekState (tên, chân dung, ải, lực chiến) + bang (guild_players, guilds),
//   lô, bang có người ảo (cờ virtualOwned theo virtual_guilds).
// delete: theo id, lô, hoặc hết. Mỗi người: GuildActor.virtualLeave (bang ảo hết người thì giải tán, có người thật thì trao bang
//   chủ), PlayerActor.wipe; rồi gỡ khỏi mọi bảng xếp hạng kỳ hiện tại và kỳ trước (SeasonLeaderboard.removeMany) và bậc thang
//   Đấu trường (ArenaLadder.remove), xóa D1 mọi bảng
//   có cột player_id (virtual_players, guild_players, guild_applications, player_bans, push, board_snapshots...), virtual_guilds của
//   bang đã giải tán, đã trao hay không còn.
// check: dò chỗ sót: D1 (mọi bảng có cột player_id, userId, leader_id, bảng user), KV (khóa nhắc id v_), bảng xếp hạng kỳ hiện tại
//   và kỳ trước. Người ảo còn sống (có dòng virtual_players) không tính là sót, trừ các bảng người ảo không bao giờ được có
//   (tài khoản, phễu, biên lai).
// createVirtual nhận opts.build để test thay core virtualState khi còn là stub.
// Mỗi lô thuộc một máy chủ (body.serverId, mặc định alpha). Người ảo có dòng roles (role_id = user_id = id,
//   không có tài khoản; không tính vào role_count), PlayerActor.virtualInit nhận serverId nên hook đẩy vào cụm của máy chủ. Xóa gỡ
//   bảng xếp hạng, bậc thang theo cụm của từng người (worldName) và xóa dòng roles. Dò rác quét bảng xếp hạng, bậc thang mọi cụm.
import { ALPHA_SERVER_ID, arenaPower, defaultContent, isVirtualId, virtualState, VIRTUAL_CONFIG_KEY, VIRTUAL_PREFIX } from '@nxt/core';
import type {
  AdminVirtualCheckResponse, AdminVirtualCreateBody, AdminVirtualCreateResponse, AdminVirtualDeleteResponse, AdminVirtualGuildRow,
  AdminVirtualListResponse, AdminVirtualRow, PlayerState, VirtualFail, VirtualSpec
} from '@nxt/core';
import { BOARD_IDS, botNames, onlineBoards, virtualData } from '@nxt/data';
import type { Env } from '../env';
import { boardName, boardPeriod, guildName, previousBoardPeriod, worldName } from '../names';
import { getServer, listServers } from '../servers/registry';
import { writeRoleSnapshot } from '../servers/roles';
import { LADDER_NAME } from '../arena/ladder';
import { forgetBan } from '../admin/bans';
import { readVirtualConfig } from './config';
import { virtualJoinGuilds } from './social';
import { friendLeftovers, virtualFriendsAfterCreate } from './friends';

/** Số người xử lý cùng lúc (RPC PlayerActor, GuildActor). */
export const POOL = 10;
const LIST_LIMIT = 500;
/** Số id mỗi câu D1 (truyền qua json_each nên chỉ một tham số). */
const ID_CHUNK = 100;
const DEFAULT_DAY = 7;
/** Bảng D1 người ảo không bao giờ được có dòng (không đăng nhập, không phễu, không nạp). */
const NEVER_TABLES = new Set([
  'user', 'session', 'account', 'guest_device', 'account_deletions', 'funnel_players', 'funnel_days', 'funnel_ftue', 'funnel_exps',
  'purchases', 'pay_orders', 'refunds'
]);
/** Cột chứa id người chơi mà check dò. */
const PLAYER_COLS = ['player_id', 'userId', 'leader_id', 'role_id'];
/** Id người ảo trong chuỗi (khóa KV). */
const VIRTUAL_ID_RE = /v_[a-z0-9]{1,12}_\d+/;

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const likeEscape = (s: string): string => s.replace(/[\\%_]/g, c => `\\${c}`);
const VIRTUAL_LIKE = `${likeEscape(VIRTUAL_PREFIX)}%`;

/** Chạy fn trên từng phần tử, tối đa n việc cùng lúc, giữ thứ tự kết quả. */
export async function pool<T, R>(items: readonly T[], n: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, n), items.length) }, worker));
  return out;
}

const chunks = <T>(xs: readonly T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
};

/** Số ngẫu nhiên [0, 1) từ crypto. */
const rand = (): number => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;

/** FNV-1a 32 bit: hạt giống tất định theo id người ảo. */
export function seedOf(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Tên bot không trùng trong used (kiểu fakeChat: tên có hậu tố thì thêm _<4 số>). Thêm vào used. */
export function pickVirtualName(used: Set<string>, rnd: () => number = rand): string {
  const list = botNames.names;
  for (let t = 0; t < 40 && list.length; t++) {
    const n = list[Math.floor(rnd() * list.length)]!;
    const name = n.suffix ? `${n.name}_${1000 + Math.floor(rnd() * 9000)}` : n.name;
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  const base = list.length ? list[Math.floor(rnd() * list.length)]!.name.slice(0, 16) : 'NguoiAo';
  let i = 2;
  while (used.has(`${base}_${i}`)) i++;
  used.add(`${base}_${i}`);
  return `${base}_${i}`;
}

function newBatchId(now: number): string {
  const tail = Math.floor(rand() * 36 * 36).toString(36).padStart(2, '0');
  return `${now.toString(36).slice(-5)}${tail}`;
}

/** Số thứ tự trong id v_<batch>_<n>. */
const indexOf = (id: string): number => Number(id.slice(id.lastIndexOf('_') + 1)) || 0;

const playerStub = (env: Env, id: string) => env.PLAYER.get(env.PLAYER.idFromName(id));
const boardStub = (env: Env, name: string) => env.BOARD.get(env.BOARD.idFromName(name));
/** Bậc thang Đấu trường của cụm (tên DO worldName(cụm, LADDER_NAME), Alpha giữ tên cũ). */
const ladderIn = (env: Env, worldId: string) => env.LADDER.get(env.LADDER.idFromName(worldName(worldId, LADDER_NAME)));
/** Trạng thái máy chủ không nhận người ảo mới. */
const SERVER_GONE = new Set(['closed', 'wiping', 'merged']);

/** Cột của dòng roles theo từng người ảo (thiếu dòng là Alpha, người ảo tạo trước đây). */
async function rolesCol(env: Env, ids: readonly string[], col: 'world_id' | 'server_id'): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const part of chunks(ids, ID_CHUNK)) {
    try {
      const { results } = await env.DB.prepare(`SELECT role_id AS id, ${col} AS v FROM roles WHERE role_id IN (SELECT value FROM json_each(?1))`)
        .bind(JSON.stringify(part)).all<{ id: string; v: string }>();
      for (const r of results) out.set(r.id, r.v);
    } catch (e) {
      console.warn(`virtual roles: ${errText(e)}`);
    }
  }
  return out;
}

/** Mọi cụm đang có (sổ máy chủ, luôn kèm Alpha ''). */
async function allWorlds(env: Env): Promise<string[]> {
  const set = new Set<string>(['']);
  for (const s of await listServers(env)) set.add(s.worldId);
  return [...set];
}

/** Tên mọi bảng xếp hạng kỳ hiện tại và kỳ trước (kỳ trước có thể chưa chốt, chưa gửi thư). */
export function activeBoardNames(now: number): string[] {
  const out = new Set<string>();
  for (const b of BOARD_IDS) {
    out.add(boardName(b, boardPeriod(b, now)));
    const prev = previousBoardPeriod(b, now);
    if (prev) out.add(boardName(b, prev));
  }
  return [...out];
}

// Tạo

export interface CreateOpts {
  /** Dựng state (mặc định core virtualState với defaultContent). Test thay khi core còn stub. */
  build?: (spec: VirtualSpec, now: number) => PlayerState;
}

export async function createVirtual(env: Env, body: AdminVirtualCreateBody, now: number, opts: CreateOpts = {}): Promise<AdminVirtualCreateResponse> {
  const failed: VirtualFail[] = [];
  const serverId = (body as CreateBodyServer).serverId || ALPHA_SERVER_ID;
  const server = await getServer(env, serverId);
  if (!server || SERVER_GONE.has(server.status)) {
    return { batch: body.batch ?? '', created: [], failed: [{ error: `Không có máy chủ ${serverId} hoặc máy chủ đã đóng` }], guilds: [] };
  }
  const worldId = server.worldId;
  const want = Math.max(1, Math.min(virtualData.maxBatch, Math.floor(body.count) || 1));
  let batch = body.batch && /^[a-z0-9]{1,12}$/.test(body.batch) ? body.batch : '';
  if (!batch) {
    for (let t = 0; t < 5 && !batch; t++) {
      const b = newBatchId(now + t);
      if (!(await env.DB.prepare('SELECT 1 AS x FROM virtual_players WHERE batch = ? LIMIT 1').bind(b).first())) batch = b;
    }
    if (!batch) batch = newBatchId(now + 99);
  }

  const total = (await env.DB.prepare('SELECT COUNT(*) AS n FROM virtual_players').first<{ n: number }>())?.n ?? 0;
  const count = Math.min(want, Math.max(0, virtualData.maxTotal - total));
  if (count < want) failed.push({ error: `Giới hạn ${virtualData.maxTotal} người ảo cùng lúc: chỉ tạo được ${count} trên ${want}` });
  if (count === 0) return { batch, created: [], failed, guilds: [] };

  const old = (await env.DB.prepare('SELECT id, name FROM virtual_players WHERE batch = ?').bind(batch).all<{ id: string; name: string }>()).results;
  const used = new Set(old.map(r => r.name));
  let next = old.reduce((m, r) => Math.max(m, indexOf(r.id)), 0) + 1;
  const days = (body.days ?? []).filter(d => Number.isFinite(d) && d >= 1);
  const specs: VirtualSpec[] = [];
  const ids: string[] = [];
  for (let k = 0; k < count; k++) {
    const id = `${VIRTUAL_PREFIX}${batch}_${next++}`;
    const day = Math.floor(days.length ? days[Math.floor(rand() * days.length)]! : (body.day ?? DEFAULT_DAY));
    const spec: VirtualSpec = { day: Math.max(1, day), seed: seedOf(id), name: pickVirtualName(used), batch };
    if (body.stage !== undefined) spec.stage = body.stage;
    specs.push(spec);
    ids.push(id);
  }

  // D1 trước để người lỗi giữa chừng vẫn có dòng cho xóa, dò rác thấy. Dòng roles để PlayerActor, admin biết máy chủ của người ảo.
  for (const part of chunks(specs.map((s, i) => ({ s, id: ids[i]! })), 25)) {
    await env.DB.batch(part.flatMap(({ s, id }) => [
      env.DB.prepare(
        'INSERT OR REPLACE INTO virtual_players (id, name, batch, day, guild_id, created_at, last_act_at) VALUES (?1, ?2, ?3, ?4, \'\', ?5, 0)'
      ).bind(id, s.name, batch, s.day, now),
      env.DB.prepare(
        `INSERT OR REPLACE INTO roles (role_id, user_id, server_id, world_id, name, name_key, stage, power, tutorial_done, created_at, last_seen_at)
         VALUES (?1, ?1, ?2, ?3, ?4, '', 0, 0, 1, ?5, ?5)`
      ).bind(id, serverId, worldId, s.name, now)
    ]));
  }

  const content = defaultContent();
  const build = opts.build ?? ((spec: VirtualSpec, at: number) => virtualState(spec, at, content));
  const bad: string[] = [];
  const created: string[] = [];
  await pool(specs, POOL, async (spec, i) => {
    const id = ids[i]!;
    try {
      const state = build(spec, now);
      const res = await playerStub(env, id).virtualInit(state, serverId);
      if (!res.ok) throw new Error(res.error);
      if (res.boardErrors.length) console.warn(`virtual ${id}: ${res.boardErrors.join('; ')}`);
      created.push(id);
      try {
        // Tên trùng người khác trong cụm thì giữ tên, bỏ name_key (người thật vẫn đặt được tên đó).
        await writeRoleSnapshot(env, id, {
          name: state.profile.name || spec.name, stage: state.campaign.cleared ?? 0, power: res.power, tutorialDone: true, seenAt: now
        });
      } catch (e) {
        console.warn(`virtual ${id} roles: ${errText(e)}`);
      }
    } catch (e) {
      bad.push(id);
      failed.push({ id, error: errText(e) });
    }
  });
  if (bad.length) {
    const r = await removeIds(env, bad, now);
    failed.push(...r.failed);
  }
  created.sort((a, b) => indexOf(a) - indexOf(b));

  let guilds: string[] = [];
  const wantGuilds = (body.guilds ?? 0) > 0 || (body.guildIds?.length ?? 0) > 0;
  if (wantGuilds && created.length) {
    try {
      const r = await virtualJoinGuilds(env, created, {
        ...(body.guilds ? { newGuilds: body.guilds } : {}), ...(body.guildIds?.length ? { guildIds: body.guildIds } : {}), batch
      }, now);
      guilds = r.guilds;
      failed.push(...r.failed);
    } catch (e) {
      failed.push({ error: `Vào bang: ${errText(e)}` });
    }
  }
  // Tướng trợ giúp cho người ảo mới, friendTo (mã hay id người chơi thật) thì cả lô gửi lời mời tới người đó.
  try {
    failed.push(...(await virtualFriendsAfterCreate(env, created, (body as CreateBodyFriends).friendTo, now)));
  } catch (e) {
    failed.push({ error: `Bạn bè: ${errText(e)}` });
  }
  return { batch, created, failed, guilds };
}

/** AdminVirtualCreateBody thêm friendTo. */
type CreateBodyFriends = AdminVirtualCreateBody & { friendTo?: string };
/** Máy chủ của lô (thiếu là alpha). Chờ thêm serverId vào AdminVirtualCreateBody ở net-virtual.ts. */
export type CreateBodyServer = AdminVirtualCreateBody & { serverId?: string };

// Liệt kê

interface VRow {
  id: string;
  name: string;
  batch: string;
  day: number;
  guild_id: string;
  created_at: number;
  last_act_at: number;
}

async function peek(env: Env, id: string): Promise<PlayerState | null> {
  try {
    return await playerStub(env, id).peekState();
  } catch {
    return null;
  }
}

export async function listVirtual(env: Env, q: { batch?: string; q?: string; server?: string }): Promise<AdminVirtualListResponse> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (q.batch) { params.push(q.batch); where.push(`batch = ?${params.length}`); }
  // Lọc theo máy chủ (người ảo không có dòng roles là Alpha).
  if (q.server) {
    params.push(q.server);
    where.push(q.server === ALPHA_SERVER_ID
      ? `(id IN (SELECT role_id FROM roles WHERE server_id = ?${params.length}) OR id NOT IN (SELECT role_id FROM roles))`
      : `id IN (SELECT role_id FROM roles WHERE server_id = ?${params.length})`);
  }
  if (q.q) {
    params.push(`%${likeEscape(q.q.slice(0, 64))}%`);
    where.push(`(id LIKE ?${params.length} ESCAPE '\\' OR name LIKE ?${params.length} ESCAPE '\\')`);
  }
  params.push(LIST_LIMIT);
  const sql = `SELECT id, name, batch, day, guild_id, created_at, last_act_at FROM virtual_players${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC, id LIMIT ?${params.length}`;
  const [rowsRes, totalRow, batchesRes, gpRes, guildRes, config] = await Promise.all([
    env.DB.prepare(sql).bind(...params).all<VRow>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM virtual_players').first<{ n: number }>(),
    env.DB.prepare('SELECT batch, COUNT(*) AS count, MIN(created_at) AS createdAt FROM virtual_players GROUP BY batch ORDER BY createdAt DESC')
      .all<{ batch: string; count: number; createdAt: number }>(),
    env.DB.prepare(`SELECT gp.player_id AS id, gp.guild_id AS gid, COALESCE(g.name, '') AS gname FROM guild_players gp
      LEFT JOIN guilds g ON g.id = gp.guild_id WHERE gp.player_id IN (SELECT id FROM virtual_players)`)
      .all<{ id: string; gid: string; gname: string }>(),
    env.DB.prepare(`SELECT g.id, g.name, g.member_count AS members,
        (SELECT COUNT(*) FROM guild_players gp WHERE gp.guild_id = g.id AND gp.player_id IN (SELECT id FROM virtual_players)) AS vm,
        EXISTS (SELECT 1 FROM virtual_guilds vg WHERE vg.guild_id = g.id) AS owned
      FROM guilds g
      WHERE g.id IN (SELECT guild_id FROM guild_players WHERE player_id IN (SELECT id FROM virtual_players))
         OR g.id IN (SELECT guild_id FROM virtual_guilds)
      ORDER BY g.name`).all<{ id: string; name: string; members: number; vm: number; owned: number }>(),
    readVirtualConfig(env)
  ]);
  const guildOf = new Map(gpRes.results.map(r => [r.id, r]));
  const serverOf = await rolesCol(env, rowsRes.results.map(r => r.id), 'server_id');
  const content = defaultContent();
  const rows: AdminVirtualRow[] = await pool(rowsRes.results, POOL, async r => {
    const state = await peek(env, r.id);
    let power = 0;
    if (state) { try { power = arenaPower(state, content); } catch { power = 0; } }
    const g = guildOf.get(r.id);
    const row: AdminVirtualRow = {
      playerId: r.id,
      name: state?.profile.name || r.name,
      avatar: state?.profile.avatar ?? '',
      batch: r.batch,
      day: r.day,
      stage: state?.campaign.cleared ?? 0,
      power,
      guildId: g?.gid ?? (state?.guild?.id || r.guild_id || ''),
      guildName: g?.gname ?? '',
      createdAt: r.created_at,
      lastActAt: r.last_act_at
    };
    // Máy chủ của người ảo (chờ thêm serverId vào AdminVirtualRow ở net-virtual.ts; trang admin đọc được ngay).
    return Object.assign(row, { serverId: serverOf.get(r.id) ?? ALPHA_SERVER_ID });
  });
  const guilds: AdminVirtualGuildRow[] = guildRes.results.map(g => ({
    id: g.id, name: g.name, members: g.members, virtualMembers: g.vm, virtualOwned: !!g.owned
  }));
  return { allowed: true, config, total: totalRow?.n ?? 0, rows, batches: batchesRes.results, guilds };
}

// Xóa

/** Xóa theo id, theo lô, hoặc hết (cả hai thiếu). */
export async function deleteVirtual(env: Env, q: { batch?: string; id?: string }, now: number): Promise<AdminVirtualDeleteResponse> {
  let ids: string[];
  if (q.id) {
    if (!isVirtualId(q.id)) return { deleted: 0, guildsDissolved: 0, guildsHandedOver: 0, failed: [{ id: q.id, error: 'không phải người chơi ảo' }] };
    ids = [q.id];
  } else if (q.batch) {
    ids = (await env.DB.prepare('SELECT id FROM virtual_players WHERE batch = ?').bind(q.batch).all<{ id: string }>()).results.map(r => r.id);
  } else {
    ids = (await env.DB.prepare('SELECT id FROM virtual_players').all<{ id: string }>()).results.map(r => r.id);
  }
  return removeIds(env, ids, now);
}

/** Bảng D1 và cột có id người chơi (đọc sqlite_master, PRAGMA). */
async function playerColumns(db: D1Database): Promise<Array<{ table: string; col: string }>> {
  const tables = (await db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'"
  ).all<{ name: string }>()).results.map(r => r.name).filter(n => /^[A-Za-z0-9_]+$/.test(n));
  const out: Array<{ table: string; col: string }> = [];
  for (const part of chunks(tables, 20)) {
    const infos = await db.batch(part.map(t => db.prepare(`PRAGMA table_info("${t}")`)));
    part.forEach((t, i) => {
      const cols = ((infos[i]?.results ?? []) as Array<{ name: string }>).map(c => c.name);
      for (const c of PLAYER_COLS) if (cols.includes(c)) out.push({ table: t, col: c });
      if (t === 'user' && cols.includes('id')) out.push({ table: t, col: 'id' });
    });
  }
  return out;
}

async function deleteD1(env: Env, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const cols = (await playerColumns(env.DB)).filter(c => c.col === 'player_id');
  for (const part of chunks(ids, ID_CHUNK)) {
    const list = JSON.stringify(part);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM virtual_players WHERE id IN (SELECT value FROM json_each(?1))').bind(list),
      env.DB.prepare('DELETE FROM roles WHERE role_id IN (SELECT value FROM json_each(?1))').bind(list),
      ...cols.map(c => env.DB.prepare(`DELETE FROM "${c.table}" WHERE player_id IN (SELECT value FROM json_each(?1))`).bind(list))
    ]);
  }
}

/** Gỡ người ảo: rời bang, wipe PlayerActor, gỡ khỏi bảng xếp hạng, xóa D1. Người wipe lỗi giữ dòng D1 để xóa lại được. */
export async function removeIds(env: Env, ids: readonly string[], now: number): Promise<AdminVirtualDeleteResponse> {
  const list = [...new Set(ids.filter(isVirtualId))];
  const failed: VirtualFail[] = [];
  if (!list.length) return { deleted: 0, guildsDissolved: 0, guildsHandedOver: 0, failed };

  const guildOf = new Map<string, string>();
  for (const part of chunks(list, ID_CHUNK)) {
    const j = JSON.stringify(part);
    const [vp, gp] = await Promise.all([
      env.DB.prepare("SELECT id, guild_id AS gid FROM virtual_players WHERE guild_id <> '' AND id IN (SELECT value FROM json_each(?1))").bind(j).all<{ id: string; gid: string }>(),
      env.DB.prepare('SELECT player_id AS id, guild_id AS gid FROM guild_players WHERE player_id IN (SELECT value FROM json_each(?1))').bind(j).all<{ id: string; gid: string }>()
    ]);
    for (const r of vp.results) guildOf.set(r.id, r.gid);
    for (const r of gp.results) guildOf.set(r.id, r.gid);
  }

  const worldOf = await rolesCol(env, list, 'world_id');
  const dissolved = new Set<string>();
  const handed = new Set<string>();
  const done: string[] = [];
  await pool(list, POOL, async id => {
    const gid = guildOf.get(id);
    if (gid) {
      try {
        const r = await env.GUILD.get(env.GUILD.idFromName(guildName(gid))).virtualLeave(id);
        if (r.ok && r.dissolved) dissolved.add(gid);
        if (r.ok && r.handedTo) handed.add(gid);
      } catch (e) {
        console.error(`virtual xóa ${id}: rời bang ${gid} lỗi, bỏ qua`, e);
      }
    }
    try {
      await playerStub(env, id).wipe();
      done.push(id);
    } catch (e) {
      failed.push({ id, error: `wipe: ${errText(e)}` });
    }
  });

  // Gỡ theo cụm của từng người.
  const byWorld = new Map<string, string[]>();
  for (const id of done) {
    const w = worldOf.get(id) ?? '';
    byWorld.set(w, [...(byWorld.get(w) ?? []), id]);
  }
  for (const [world, ids] of byWorld) {
    for (const base of activeBoardNames(now)) {
      const name = worldName(world, base);
      for (const part of chunks(ids, 500)) {
        try {
          await boardStub(env, name).removeMany(part);
        } catch (e) {
          failed.push({ error: `bảng ${name}: ${errText(e)}` });
        }
      }
    }
    // Gỡ khỏi bậc thang Đấu trường (người dưới dồn lên một ghế).
    try {
      await ladderIn(env, world).remove(ids);
    } catch (e) {
      failed.push({ error: `bậc thang Đấu trường${world ? ` cụm ${world}` : ''}: ${errText(e)}` });
    }
  }

  await deleteD1(env, done);
  const gone = [...new Set([...dissolved, ...handed])];
  await env.DB.batch([
    env.DB.prepare('DELETE FROM virtual_guilds WHERE guild_id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(gone)),
    env.DB.prepare('DELETE FROM virtual_guilds WHERE guild_id NOT IN (SELECT id FROM guilds)')
  ]);
  for (const id of done) forgetBan(id);
  return { deleted: done.length, guildsDissolved: dissolved.size, guildsHandedOver: handed.size, failed };
}

// Dò rác

export async function checkVirtualLeftovers(env: Env, now: number): Promise<AdminVirtualCheckResponse> {
  const leftovers: string[] = [];
  const live = new Set((await env.DB.prepare('SELECT id FROM virtual_players').all<{ id: string }>()).results.map(r => r.id));

  // D1: mọi bảng có cột id người chơi.
  const cols = (await playerColumns(env.DB)).filter(c => c.table !== 'virtual_players');
  for (const part of chunks(cols, 20)) {
    const res = await env.DB.batch(part.map(c => {
      const strict = NEVER_TABLES.has(c.table);
      return env.DB.prepare(
        `SELECT COUNT(*) AS n FROM "${c.table}" WHERE "${c.col}" LIKE ?1 ESCAPE '\\'${strict ? '' : ` AND "${c.col}" NOT IN (SELECT id FROM virtual_players)`}`
      ).bind(VIRTUAL_LIKE);
    }));
    part.forEach((c, i) => {
      const n = Number((res[i]?.results?.[0] as { n?: number } | undefined)?.n ?? 0);
      if (n > 0) {
        const why = NEVER_TABLES.has(c.table) ? 'người ảo không được có ở đây' : 'của người ảo đã xóa';
        leftovers.push(`D1 ${c.table}.${c.col}: ${n} dòng v_* (${why})`);
      }
    });
  }
  const vg = await env.DB.prepare('SELECT COUNT(*) AS n FROM virtual_guilds WHERE guild_id NOT IN (SELECT id FROM guilds)').first<{ n: number }>();
  if (vg?.n) leftovers.push(`D1 virtual_guilds: ${vg.n} bang ảo đã không còn`);

  // KV: khóa nhắc id người ảo không còn.
  try {
    const keys: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 20; page++) {
      const r: KVNamespaceListResult<unknown, string> = await env.CONTENT.list(cursor ? { cursor } : {});
      for (const k of r.keys) {
        if (k.name === VIRTUAL_CONFIG_KEY) continue;
        const m = VIRTUAL_ID_RE.exec(k.name);
        if (m && !live.has(m[0])) keys.push(k.name);
      }
      if (r.list_complete) break;
      cursor = r.cursor;
    }
    if (keys.length) leftovers.push(`KV: ${keys.length} khóa nhắc người ảo đã xóa (${keys.slice(0, 3).join(', ')})`);
  } catch (e) {
    leftovers.push(`KV: không đọc được (${errText(e)})`);
  }

  // Bậc thang Đấu trường (mọi cụm).
  const worlds = await allWorlds(env);
  for (const world of worlds) {
    const label = `bậc thang Đấu trường${world ? ` cụm ${world}` : ''}`;
    try {
      const n = (await ladderIn(env, world).ids(VIRTUAL_PREFIX)).filter(id => !live.has(id)).length;
      if (n > 0) leftovers.push(`${label}: ${n} người ảo đã xóa`);
    } catch (e) {
      leftovers.push(`${label}: không đọc được (${errText(e)})`);
    }
  }

  // Cột thứ hai của bảng bạn bè (cột player_id đã quét ở trên).
  try {
    leftovers.push(...(await friendLeftovers(env)));
  } catch (e) {
    leftovers.push(`bạn bè: không đọc được (${errText(e)})`);
  }

  // Bảng xếp hạng kỳ hiện tại và kỳ trước.
  await pool(worlds.flatMap(w => activeBoardNames(now).map(n => worldName(w, n))), 4, async name => {
    try {
      const top = await boardStub(env, name).top(onlineBoards.size);
      const n = top.filter(e => isVirtualId(e.playerId) && !live.has(e.playerId)).length;
      if (n > 0) leftovers.push(`${name}: ${n} người ảo đã xóa`);
    } catch (e) {
      leftovers.push(`${name}: không đọc được (${errText(e)})`);
    }
  });

  return { leftovers, at: now };
}
