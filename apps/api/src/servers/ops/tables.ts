// Bảng D1 theo máy chủ, theo cụm, theo nhân vật cho xóa sạch và Dò rác.
// Dò bằng sqlite_master và PRAGMA table_info (như virtual/players.ts) nên bảng mới thêm cột server_id, world_id hay cột người chơi
// tự được xóa mà không phải sửa file này.
//   - Bảng tài khoản (KEEP_TABLES) không bao giờ bị đụng: nhân vật cũ ở Alpha có role_id = user.id nên xóa theo id dễ trúng nhầm.
//   - servers: sổ máy chủ, chỉ đổi trạng thái. roles (server_id) và world_objects (world_id) là sổ của việc xóa: giữ tới bước
//     Đóng (sau khi Dò rác sạch) để chạy lại việc còn tìm được nhân vật và DO, nên deletePlayerRows, deleteScopeRows bỏ qua chúng.
//   - player_bans: khóa tài khoản ghi theo user.id, nên id nhân vật cũ (role_id = user_id) không xóa ở bảng này.
//   - guilds.leader_id: không xóa theo người (xóa dòng bang khi GuildActor còn thành viên là hỏng bang); mức cụm xóa theo world_id,
//     mức nhân vật để Dò rác báo nếu bang trưởng chưa được chuyển.
//   - Thu lại Beta (kind beta_reset, xong cũng đóng máy chủ): tham số keep (RESET_KEEP) giữ bảng cấu hình và log theo máy chủ trừ
//     khi admin chọn dropLogs; mọi hàm xóa và đếm nhận cùng keep để Dò rác không báo phần cố ý giữ.
const ID_CHUNK = 100;

/**
 * Bảng giữ khi xóa theo máy chủ hay theo nhân vật: null là giữ cả bảng, chuỗi là chỉ xóa (và đếm) dòng khớp điều kiện SQL đó.
 * Thiếu bảng là xóa như thường.
 */
export type ScopeKeep = Readonly<Record<string, string | null>>;

/**
 * Thu lại Beta (mặc định, không chọn dropLogs): giữ log admin, mã quà của máy chủ, thư hàng loạt đã giao. Đơn thanh toán, hoàn tiền và mọi biên
 * lai của nhân vật máy chủ đó đều xóa: trong Beta nạp là bấm một lần hoàn tất ngay, không gọi cổng thanh toán nào, nên không có gì
 * cần đối soát.
 */
export const RESET_KEEP: ScopeKeep = {
  admin_audit: null,
  giftcodes: null,
  admin_mail_jobs: null
};

const NO_KEEP: ScopeKeep = {};

/** Bảng bị bỏ hẳn theo keep. */
const skipped = (keep: ScopeKeep, t: string): boolean => keep[t] === null;
/** Điều kiện thêm (AND ...) theo keep. */
const extra = (keep: ScopeKeep, t: string): string => (typeof keep[t] === 'string' ? ` AND (${keep[t]})` : '');

/** Bảng giữ theo tài khoản và bảng hệ thống không theo máy chủ. */
export const KEEP_TABLES = new Set([
  'user', 'session', 'account', 'verification', 'guest_device', 'account_deletions', 'account_deletion_log', 'push_tokens',
  'user_legal', 'meta', 'servers', 'client_error_groups'
]);

/** Sổ của việc xóa, xóa ở bước cuối. */
export const LEDGER_TABLES = new Set(['roles', 'world_objects']);

/** Cột chứa id nhân vật (roleId). */
export const PLAYER_COLS = [
  'player_id', 'role_id', 'leader_id', 'other_id', 'friend_id', 'to_id', 'blocked_id', 'target_id', 'owner_id', 'reporter_id', 'player'
] as const;

/** Bảng khóa theo tài khoản dù cột là player_id: không xóa id nhân vật cũ (role_id = user_id). */
export const ACCOUNT_KEYED = new Set(['player_bans']);

export interface TableCol {
  table: string;
  col: string;
}

export interface Schema {
  /** Bảng có cột server_id (trừ KEEP_TABLES). */
  serverTables: string[];
  /** Bảng có cột world_id (trừ KEEP_TABLES). */
  worldTables: string[];
  /** Bảng và cột id nhân vật (trừ KEEP_TABLES). */
  playerCols: TableCol[];
}

const chunks = <T>(xs: readonly T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
};

/** Đọc cấu trúc D1. */
export async function scanSchema(db: D1Database): Promise<Schema> {
  const tables = (await db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'"
  ).all<{ name: string }>()).results.map(r => r.name).filter(n => /^[A-Za-z0-9_]+$/.test(n) && !KEEP_TABLES.has(n)).sort();
  const out: Schema = { serverTables: [], worldTables: [], playerCols: [] };
  for (const part of chunks(tables, 20)) {
    const infos = await db.batch(part.map(t => db.prepare(`PRAGMA table_info("${t}")`)));
    part.forEach((t, i) => {
      const cols = ((infos[i]?.results ?? []) as Array<{ name: string }>).map(c => c.name);
      if (cols.includes('server_id')) out.serverTables.push(t);
      if (cols.includes('world_id')) out.worldTables.push(t);
      for (const c of PLAYER_COLS) if (cols.includes(c)) out.playerCols.push({ table: t, col: c });
    });
  }
  return out;
}

const sumChanges = (res: D1Result[]): number => res.reduce((n, r) => n + Number(r.meta?.changes ?? 0), 0);

/** Cột người chơi được xóa theo id (bỏ sổ và guilds.leader_id). */
export function deletablePlayerCols(schema: Schema): TableCol[] {
  return schema.playerCols.filter(c => !LEDGER_TABLES.has(c.table) && !(c.table === 'guilds' && c.col === 'leader_id'));
}

/** Cột người chơi Dò rác đếm (bỏ sổ, roles đếm riêng ở bước Đóng). */
export function checkedPlayerCols(schema: Schema): TableCol[] {
  return schema.playerCols.filter(c => !LEDGER_TABLES.has(c.table));
}

/**
 * Xóa mọi dòng có cột người chơi thuộc ids, cộng virtual_players. accountIds: id nhân vật cũ trùng id tài khoản, không xóa ở bảng
 * ACCOUNT_KEYED. Trả số dòng đã xóa.
 */
export async function deletePlayerRows(
  db: D1Database, schema: Schema, ids: readonly string[], accountIds: ReadonlySet<string>, keep: ScopeKeep = NO_KEEP
): Promise<number> {
  let n = 0;
  const cols = deletablePlayerCols(schema).filter(c => !skipped(keep, c.table));
  for (const part of chunks(ids, ID_CHUNK)) {
    const list = JSON.stringify(part);
    const roleOnly = JSON.stringify(part.filter(id => !accountIds.has(id)));
    const stmts = [
      db.prepare('DELETE FROM virtual_players WHERE id IN (SELECT value FROM json_each(?1))').bind(list),
      ...cols.map(c => db.prepare(`DELETE FROM "${c.table}" WHERE "${c.col}" IN (SELECT value FROM json_each(?1))${extra(keep, c.table)}`)
        .bind(ACCOUNT_KEYED.has(c.table) ? roleOnly : list))
    ];
    n += sumChanges(await db.batch(stmts));
  }
  return n;
}

/**
 * Xóa dòng theo máy chủ (server_id) và, khi worldId khác null, theo cụm (world_id), bỏ sổ. Rồi virtual_guilds của bang đã xóa
 * (guildIds) hay không còn. Trả số dòng đã xóa.
 */
export async function deleteScopeRows(
  db: D1Database, schema: Schema, serverId: string, worldId: string | null, guildIds: readonly string[], keep: ScopeKeep = NO_KEEP
): Promise<number> {
  const stmts = schema.serverTables.filter(t => !LEDGER_TABLES.has(t) && !skipped(keep, t))
    .map(t => db.prepare(`DELETE FROM "${t}" WHERE server_id = ?1${extra(keep, t)}`).bind(serverId));
  if (worldId !== null) {
    for (const t of schema.worldTables) {
      if (!LEDGER_TABLES.has(t) && !skipped(keep, t)) stmts.push(db.prepare(`DELETE FROM "${t}" WHERE world_id = ?1${extra(keep, t)}`).bind(worldId));
    }
  }
  let n = 0;
  for (const part of chunks(stmts, 20)) n += sumChanges(await db.batch(part));
  for (const part of chunks(guildIds, ID_CHUNK)) {
    n += sumChanges(await db.batch([db.prepare('DELETE FROM virtual_guilds WHERE guild_id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(part))]));
  }
  n += sumChanges(await db.batch([db.prepare('DELETE FROM virtual_guilds WHERE guild_id NOT IN (SELECT id FROM guilds)')]));
  return n;
}

/** Đếm dòng còn theo cột người chơi (khóa `bảng.cột`), cùng luật như deletePlayerRows nhưng tính cả guilds.leader_id. */
export async function countPlayerRows(
  db: D1Database, schema: Schema, ids: readonly string[], accountIds: ReadonlySet<string>, keep: ScopeKeep = NO_KEEP
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const cols = checkedPlayerCols(schema).filter(c => !skipped(keep, c.table));
  for (const part of chunks(ids, ID_CHUNK)) {
    const list = JSON.stringify(part);
    const roleOnly = JSON.stringify(part.filter(id => !accountIds.has(id)));
    const all = [
      { key: 'virtual_players.id', sql: 'SELECT COUNT(*) AS n FROM virtual_players WHERE id IN (SELECT value FROM json_each(?1))', arg: list },
      ...cols.map(c => ({
        key: `${c.table}.${c.col}`,
        sql: `SELECT COUNT(*) AS n FROM "${c.table}" WHERE "${c.col}" IN (SELECT value FROM json_each(?1))${extra(keep, c.table)}`,
        arg: ACCOUNT_KEYED.has(c.table) ? roleOnly : list
      }))
    ];
    for (const sub of chunks(all, 25)) {
      const res = await db.batch(sub.map(q => db.prepare(q.sql).bind(q.arg)));
      sub.forEach((q, i) => {
        const n = Number((res[i]?.results?.[0] as { n?: number } | undefined)?.n ?? 0);
        if (n > 0) out.set(q.key, (out.get(q.key) ?? 0) + n);
      });
    }
  }
  return out;
}

/** Đếm dòng còn theo máy chủ và cụm (bỏ sổ), cộng virtual_guilds của guildIds. Khóa `bảng.cột`. */
export async function countScopeRows(
  db: D1Database, schema: Schema, serverId: string, worldId: string | null, guildIds: readonly string[], keep: ScopeKeep = NO_KEEP
): Promise<Map<string, number>> {
  const qs: Array<{ key: string; stmt: D1PreparedStatement }> = schema.serverTables.filter(t => !LEDGER_TABLES.has(t) && !skipped(keep, t))
    .map(t => ({ key: `${t}.server_id`, stmt: db.prepare(`SELECT COUNT(*) AS n FROM "${t}" WHERE server_id = ?1${extra(keep, t)}`).bind(serverId) }));
  if (worldId !== null) {
    for (const t of schema.worldTables) {
      if (!LEDGER_TABLES.has(t) && !skipped(keep, t)) {
        qs.push({ key: `${t}.world_id`, stmt: db.prepare(`SELECT COUNT(*) AS n FROM "${t}" WHERE world_id = ?1${extra(keep, t)}`).bind(worldId) });
      }
    }
  }
  for (const part of chunks(guildIds, ID_CHUNK)) {
    qs.push({ key: 'virtual_guilds.guild_id', stmt: db.prepare('SELECT COUNT(*) AS n FROM virtual_guilds WHERE guild_id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(part)) });
  }
  const out = new Map<string, number>();
  for (const part of chunks(qs, 25)) {
    const res = await db.batch(part.map(q => q.stmt));
    part.forEach((q, i) => {
      const n = Number((res[i]?.results?.[0] as { n?: number } | undefined)?.n ?? 0);
      if (n > 0) out.set(q.key, (out.get(q.key) ?? 0) + n);
    });
  }
  return out;
}
