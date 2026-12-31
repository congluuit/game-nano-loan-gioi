// Trang admin Máy chủ. Hợp đồng dây ở @nxt/core net-servers.ts (phần Admin). Đã qua adminCors,
// requireAdmin ở index.ts (gắn trước adminRoutes vì adminRoutes có all('/admin/*') bắt mọi đường).
//   GET   /v1/admin/servers                             -> AdminServersResponse
//         Đọc thẳng D1 servers (nguồn thật, gồm cả hidden, merged, closed), kèm active1d, active7d (roles.last_seen_at) và payers
//         (số nhân vật có biên lai granted tiền thật; purchases.server_id nếu đã có cột và khác rỗng, không thì nối qua roles).
//   POST  /v1/admin/servers   AdminServerCreateBody      -> AdminServerRow  (audit server_open, 409 id hay cụm trùng)
//         Cụm mới = id, sức chứa mặc định onlineServers.defaultCapacity, openAt tương lai thì status soon, không thì open.
//   PATCH /v1/admin/servers/:id AdminServerUpdateBody     -> AdminServerRow  (audit server_update, 404 không có, 409 máy chủ đang
//         gộp, đóng, xóa sạch). POST cùng đường cũng nhận (adminCors chưa cho PATCH qua preflight; trang admin gọi POST).
// Ghi D1 xong thì ghi lại bản chụp KV servers (SERVERS_KV_KEY, JSON { at, servers: ServerRecord[] }) và forgetRegistry() để
// isolate này đọc lại. Trạng thái soon đã tới giờ mở hiện là open (effectiveStatus).
// Đặt Gợi ý cho một máy chủ thì bỏ Gợi ý của mọi máy chủ khác. Gộp, Đóng, Xóa sạch là.
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AdminServerRow, AdminServersResponse, ServerStatus } from '@nxt/core';
import { items, onlineServers } from '@nxt/data';
import type { RewardEntry, ServerPerks } from '@nxt/data';
import type { AppEnv, Env } from '../env';
import { ApiError } from './errors';
import { writeAudit } from '../admin/audit';
import { hasColumn } from '../admin/server-filter';
import { bad, checkInt, checkText, jsonBody } from '../admin/validate';
import { WORLD_ID_RE } from '../names';
import { SERVERS_KV_KEY, effectiveStatus, forgetRegistry, listServers } from '../servers/registry';
import type { ServerRecord } from '../servers/registry';

export const adminServersRoutes = new Hono<AppEnv>();

const DAY = 86_400_000;
export const SERVER_NAME_MAX = 40;
export const SERVER_CAPACITY_MAX = 1_000_000;
const WELCOME_MAX_LINES = 20;
const WELCOME_MAX_QTY = 1_000_000_000;
/** Trạng thái admin đặt tay ở. */
const EDITABLE: readonly ServerStatus[] = ['open', 'full', 'maintenance', 'hidden'];
/** Máy chủ ở các trạng thái này chỉ (gộp, đóng, xóa sạch) đụng tới. */
const LOCKED: readonly ServerStatus[] = ['merged', 'closed', 'wiping'];

const actor = (c: Context<AppEnv>) => c.var.adminEmail ?? 'unknown';

interface ServerDbRow {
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

function parsePerks(raw: string): ServerPerks {
  try {
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as ServerPerks) : {};
  } catch {
    return {};
  }
}

/** status soon đã tới giờ mở thì là open (effectiveStatus của registry, tính lúc đọc). */
function toRecord(r: ServerDbRow, now = Date.now()): ServerRecord {
  return {
    id: r.id, name: r.name, worldId: r.world_id, status: effectiveStatus({ status: r.status as ServerStatus, openAt: Number(r.open_at) }, now), capacity: Number(r.capacity),
    roleCount: Number(r.role_count), openAt: Number(r.open_at), recommended: !!r.recommended, perks: parsePerks(r.perks_json),
    mergedInto: r.merged_into, createdAt: Number(r.created_at), updatedAt: Number(r.updated_at)
  };
}

/** Mọi dòng D1 servers, cũ trước. D1 chưa có bảng (không lẽ xảy ra sau migration 0020) thì sổ của registry. */
export async function readServers(env: Env): Promise<ServerRecord[]> {
  try {
    const { results } = await env.DB.prepare('SELECT * FROM servers ORDER BY created_at, id').all<ServerDbRow>();
    return results.map(toRecord);
  } catch (e) {
    console.error('admin servers: đọc D1 servers lỗi', e);
    return listServers(env);
  }
}

async function readOne(env: Env, id: string): Promise<ServerRecord | null> {
  const r = await env.DB.prepare('SELECT * FROM servers WHERE id = ?1').bind(id).first<ServerDbRow>();
  return r ? toRecord(r) : null;
}

/** Ghi lại bản chụp KV từ D1 (dạng { at, servers } như registry.ts) rồi bỏ đệm của isolate này. */
export async function writeSnapshot(env: Env): Promise<void> {
  const list = await readServers(env);
  await env.CONTENT.put(SERVERS_KV_KEY, JSON.stringify({ at: Date.now(), servers: list }));
  forgetRegistry();
}

interface Stats {
  active1d: number;
  active7d: number;
  payers: number;
}

/** Số liệu theo máy chủ. Lỗi từng phần (bảng, cột chưa có) thì phần đó 0. */
export async function serverStats(env: Env, now = Date.now()): Promise<Map<string, Stats>> {
  const out = new Map<string, Stats>();
  const get = (id: string) => {
    let s = out.get(id);
    if (!s) out.set(id, (s = { active1d: 0, active7d: 0, payers: 0 }));
    return s;
  };
  try {
    const { results } = await env.DB.prepare(
      'SELECT server_id, SUM(CASE WHEN last_seen_at >= ?1 THEN 1 ELSE 0 END) AS a1, SUM(CASE WHEN last_seen_at >= ?2 THEN 1 ELSE 0 END) AS a7 FROM roles WHERE last_seen_at >= ?2 GROUP BY server_id'
    ).bind(now - DAY, now - 7 * DAY).all<{ server_id: string; a1: number; a7: number }>();
    for (const r of results) Object.assign(get(r.server_id), { active1d: Number(r.a1 ?? 0), active7d: Number(r.a7 ?? 0) });
  } catch (e) {
    console.error('admin servers: đếm hoạt động lỗi', e);
  }
  try {
    // Người nạp: biên lai đã cấp, tiền thật (bỏ dòng cấp lại của admin số tiền 0 và nạp một bấm của Beta).
    const paid = "p.status = 'granted' AND p.amount_vnd > 0 AND p.refunded_at IS NULL";
    // Máy chủ của biên lai: cột purchases.server_id (migration 0022) nếu có và khác rỗng, không thì máy chủ của nhân vật (roles),
    // không có dòng roles là Alpha.
    const srv = (await hasColumn(env.DB, 'purchases', 'server_id'))
      ? "COALESCE(NULLIF(p.server_id, ''), r.server_id, 'alpha')"
      : "COALESCE(r.server_id, 'alpha')";
    const sql = `SELECT ${srv} AS server_id, COUNT(DISTINCT p.player_id) AS n FROM purchases p LEFT JOIN roles r ON r.role_id = p.player_id WHERE ${paid} GROUP BY 1`;
    const { results } = await env.DB.prepare(sql).all<{ server_id: string; n: number }>();
    for (const r of results) get(r.server_id).payers = Number(r.n ?? 0);
  } catch (e) {
    console.error('admin servers: đếm người nạp lỗi', e);
  }
  return out;
}

function toRow(s: ServerRecord, st: Stats | undefined): AdminServerRow {
  return { ...s, active1d: st?.active1d ?? 0, active7d: st?.active7d ?? 0, payers: st?.payers ?? 0 };
}

/** Kiểm perks: beta boolean, welcome là danh sách vật phẩm có trong @nxt/data items, số nguyên dương, không lặp. */
export function checkPerks(raw: unknown): ServerPerks {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) bad('perks phải là object { beta?, welcome? }');
  const x = raw as Record<string, unknown>;
  const out: ServerPerks = {};
  if (x['beta'] !== undefined) {
    if (typeof x['beta'] !== 'boolean') bad('perks.beta phải là true hoặc false');
    if (x['beta']) out.beta = true;
  }
  if (x['welcome'] !== undefined) {
    const w = x['welcome'];
    if (!Array.isArray(w)) bad('perks.welcome phải là danh sách vật phẩm');
    if (w.length > WELCOME_MAX_LINES) bad(`perks.welcome tối đa ${WELCOME_MAX_LINES} dòng`);
    const list: RewardEntry[] = [];
    for (const e of w as unknown[]) {
      const r = (e ?? {}) as Record<string, unknown>;
      const item = r['item'];
      const qty = r['qty'];
      if (typeof item !== 'string' || !items[item]) bad(`Quà khởi đầu: không có vật phẩm ${String(item)}`);
      if (typeof qty !== 'number' || !Number.isInteger(qty) || qty <= 0 || qty > WELCOME_MAX_QTY) bad(`Quà khởi đầu: số lượng ${item} phải là số nguyên dương`);
      if (list.some(l => l.item === item)) bad(`Quà khởi đầu: ${item} bị lặp, gộp lại một dòng`);
      list.push({ item, qty });
    }
    if (list.length) out.welcome = list;
  }
  return out;
}

const checkName = (raw: unknown) => checkText(raw, 'name', SERVER_NAME_MAX, true);
const checkCapacity = (raw: unknown) => checkInt(raw, 'capacity', 1, SERVER_CAPACITY_MAX);
const checkOpenAt = (raw: unknown) => checkInt(raw, 'openAt', 0, Number.MAX_SAFE_INTEGER);
function checkBool(raw: unknown, field: string): boolean {
  if (typeof raw !== 'boolean') bad(`${field} phải là true hoặc false`);
  return raw;
}

async function respond(c: Context<AppEnv>, id: string) {
  const s = await readOne(c.env, id);
  if (!s) throw new ApiError(404, 'Không có máy chủ này');
  return c.json(toRow(s, (await serverStats(c.env)).get(id)));
}

adminServersRoutes.get('/admin/servers', async c => {
  const [list, stats] = await Promise.all([readServers(c.env), serverStats(c.env)]);
  const body: AdminServersResponse = { servers: list.map(s => toRow(s, stats.get(s.id))) };
  return c.json(body);
});

adminServersRoutes.post('/admin/servers', async c => {
  const b = await jsonBody(c.req);
  const id = b['id'];
  if (typeof id !== 'string' || !WORLD_ID_RE.test(id)) bad('id máy chủ chỉ gồm chữ thường không dấu, số, gạch dưới, 1 tới 16 ký tự (ví dụ s1)');
  const name = checkName(b['name']);
  const capacity = b['capacity'] === undefined ? onlineServers.defaultCapacity : checkCapacity(b['capacity']);
  const openAtIn = b['openAt'] === undefined ? 0 : checkOpenAt(b['openAt']);
  const recommended = b['recommended'] === undefined ? false : checkBool(b['recommended'], 'recommended');
  const perks = checkPerks(b['perks']);
  const now = Date.now();
  const soon = openAtIn > now;
  const status: ServerStatus = soon ? 'soon' : 'open';
  // Ngày mở luôn ghi (mở ngay là bây giờ) để nhãn Mới và cột Ngày mở đúng.
  const openAt = openAtIn > 0 ? openAtIn : now;
  // Cụm mới = id. Cụm đã có người dùng (máy chủ khác gộp vào cụm tên này) thì cũng 409.
  const clash = await c.env.DB.prepare('SELECT id FROM servers WHERE id = ?1 OR world_id = ?1 LIMIT 1').bind(id).first<{ id: string }>();
  if (clash) throw new ApiError(409, clash.id === id ? `Máy chủ ${id} đã có` : `Cụm ${id} đang là cụm của máy chủ ${clash.id}`);
  const stmts = [
    c.env.DB.prepare(
      `INSERT OR IGNORE INTO servers (id, name, world_id, status, capacity, role_count, open_at, recommended, perks_json, merged_into, created_at, updated_at)
       VALUES (?1, ?2, ?1, ?3, ?4, 0, ?5, ?6, ?7, '', ?8, ?8)`
    ).bind(id, name, status, capacity, openAt, recommended ? 1 : 0, JSON.stringify(perks), now)
  ];
  if (recommended) stmts.push(c.env.DB.prepare('UPDATE servers SET recommended = 0, updated_at = ?2 WHERE id <> ?1 AND recommended = 1').bind(id, now));
  const res = await c.env.DB.batch(stmts);
  if (!res[0]!.meta.changes) throw new ApiError(409, `Máy chủ ${id} đã có`);
  await writeSnapshot(c.env);
  await writeAudit(c.env.DB, actor(c), 'server_open', id, { name, capacity, status, openAt, recommended, perks }, { now, serverId: id });
  return respond(c, id);
});

async function update(c: Context<AppEnv>) {
  const id = c.req.param('id') ?? '';
  if (!WORLD_ID_RE.test(id)) bad('id máy chủ sai');
  const b = await jsonBody(c.req);
  const cur = await readOne(c.env, id);
  if (!cur) throw new ApiError(404, 'Không có máy chủ này');
  if (LOCKED.includes(cur.status)) throw new ApiError(409, `Máy chủ ${id} đang ở trạng thái ${cur.status}, chỉ thao tác vận hành máy chủ đổi được`);
  const now = Date.now();
  const next = { ...cur };
  const changes: Record<string, unknown> = {};
  if (b['name'] !== undefined) next.name = checkName(b['name']);
  if (b['capacity'] !== undefined) next.capacity = checkCapacity(b['capacity']);
  if (b['recommended'] !== undefined) next.recommended = checkBool(b['recommended'], 'recommended');
  if (b['perks'] !== undefined) next.perks = checkPerks(b['perks']);
  let wantStatus: ServerStatus | undefined;
  if (b['status'] !== undefined) {
    const s = b['status'];
    if (typeof s !== 'string' || !EDITABLE.includes(s as ServerStatus)) bad(`status phải là một trong ${EDITABLE.join(', ')}`);
    wantStatus = s as ServerStatus;
  }
  if (b['openAt'] !== undefined) {
    const at = checkOpenAt(b['openAt']);
    next.openAt = at > 0 ? at : now;
  }
  // Giờ mở và trạng thái: hẹn giờ tương lai thì soon (trừ khi admin đặt bảo trì, ẩn, đầy); đặt open khi đang hẹn là mở ngay.
  if (wantStatus) next.status = wantStatus;
  if (wantStatus === 'open' && next.openAt > now && b['openAt'] === undefined) next.openAt = now;
  if (next.openAt > now && (next.status === 'open' || (next.status === 'soon' && !wantStatus))) next.status = 'soon';
  if (next.status === 'soon' && next.openAt <= now) next.status = 'open';
  for (const k of ['name', 'capacity', 'status', 'openAt', 'recommended', 'perks'] as const) {
    if (JSON.stringify(next[k]) !== JSON.stringify(cur[k])) changes[k] = { from: cur[k], to: next[k] };
  }
  if (Object.keys(changes).length === 0) return respond(c, id);
  const stmts = [
    c.env.DB.prepare('UPDATE servers SET name = ?2, capacity = ?3, status = ?4, open_at = ?5, recommended = ?6, perks_json = ?7, updated_at = ?8 WHERE id = ?1')
      .bind(id, next.name, next.capacity, next.status, next.openAt, next.recommended ? 1 : 0, JSON.stringify(next.perks), now)
  ];
  if (next.recommended && !cur.recommended) {
    stmts.push(c.env.DB.prepare('UPDATE servers SET recommended = 0, updated_at = ?2 WHERE id <> ?1 AND recommended = 1').bind(id, now));
  }
  await c.env.DB.batch(stmts);
  await writeSnapshot(c.env);
  await writeAudit(c.env.DB, actor(c), 'server_update', id, changes, { now, serverId: id });
  return respond(c, id);
}

adminServersRoutes.patch('/admin/servers/:id', update);
adminServersRoutes.post('/admin/servers/:id', update);
