// Bảng D1 của push (migrations/0009_push.sql): thiết bị, lựa chọn bật tắt, đếm số tin trong ngày.
// Thiết bị theo tài khoản, thông báo theo nhân vật.
//   push_tokens.player_id là tài khoản chủ thiết bị (userId; nhân vật cũ roleId = userId nên dữ liệu cũ vẫn đúng).
//   push_prefs.player_id là nhân vật (roleId) kèm server_id: lựa chọn bật tắt và lượt trong ngày tính riêng từng nhân vật.
//   Gửi cho một nhân vật là gửi tới mọi thiết bị của tài khoản sở hữu nó (roles.user_id, không có dòng roles thì chính id đó).
//   Thông báo toàn server (broadcastPage) gom theo tài khoản: mỗi tài khoản một nhân vật đại diện để một máy không nhận trùng tin.
import type { PushKind, PushPrefs, PushTokenBody, PushTransport } from '@nxt/core';
import { onlinePush, PUSH_KINDS } from '@nxt/data';
import { roleServerSql } from '../account/roles';
import { allowedPushEndpoint } from './endpoints';
import { parseSubscription } from './webpush';

export interface PushDevice {
  tokenKey: string;
  playerId: string;
  transport: PushTransport;
  token: string;
  platform: string;
  updatedAt: number;
}

interface TokenRow { token_key: string; player_id: string; transport: string; token: string; platform: string; updated_at: number }
type PrefsRow = Record<PushKind, number> & { day: string; sent: number };

export const KINDS = PUSH_KINDS as readonly PushKind[];

export function defaultPrefs(): PushPrefs {
  return { ...onlinePush.defaults } as PushPrefs;
}

const MAX_TOKEN_LEN = 4096;

/**
 * Kiểm thân POST /v1/push/token, trả khóa duy nhất của thiết bị hoặc lỗi. Web push chỉ nhận endpoint https của dịch vụ push đã
 * biết (endpoints.ts) và lưu lại JSON gọn (endpoint, keys) thay cho chuỗi client gửi.
 */
export function normalizeToken(body: Partial<PushTokenBody> | null): { key: string; token: string; transport: PushTransport; platform: PushTokenBody['platform'] } | { error: string } {
  if (!body || typeof body !== 'object') return { error: 'Thiếu thân' };
  const platform = body.platform;
  if (platform !== 'android' && platform !== 'ios' && platform !== 'web') return { error: 'platform sai' };
  if (typeof body.token !== 'string' || !body.token || body.token.length > MAX_TOKEN_LEN) return { error: 'token sai' };
  if (body.transport === 'fcm') {
    if (!/^[\w:.-]{20,}$/.test(body.token)) return { error: 'token FCM sai định dạng' };
    return { key: body.token, token: body.token, transport: 'fcm', platform };
  }
  if (body.transport === 'webpush') {
    const sub = parseSubscription(body.token);
    if (!sub) return { error: 'PushSubscription sai' };
    if (!allowedPushEndpoint(sub.endpoint)) return { error: 'endpoint không thuộc dịch vụ push được nhận' };
    return { key: sub.endpoint, token: JSON.stringify(sub), transport: 'webpush', platform };
  }
  return { error: 'transport sai' };
}

/** Tài khoản chủ thiết bị của một nhân vật (biểu thức SQL trên tham số param). */
const ownerSql = (param: string) => `COALESCE((SELECT user_id FROM roles WHERE role_id = ${param}), ${param})`;

/**
 * Thêm hoặc làm mới thiết bị của tài khoản ownerId (chuyển chủ nếu thiết bị đổi tài khoản), giữ tối đa maxDevices thiết bị mới
 * nhất; tạo lựa chọn mặc định cho nhân vật roleId (thiếu là ownerId, nhân vật cũ).
 */
export async function upsertToken(
  db: D1Database,
  ownerId: string,
  t: { key: string; token: string; transport: PushTransport; platform: string },
  now: number,
  roleId: string = ownerId
): Promise<void> {
  const playerId = ownerId;
  await db.batch([
    db.prepare(
      `insert into push_tokens (token_key, player_id, transport, token, platform, created_at, updated_at) values (?1, ?2, ?3, ?4, ?5, ?6, ?6)
       on conflict (token_key) do update set player_id = excluded.player_id, transport = excluded.transport, token = excluded.token,
         platform = excluded.platform, updated_at = excluded.updated_at`
    ).bind(t.key, playerId, t.transport, t.token, t.platform, now),
    db.prepare(
      `delete from push_tokens where player_id = ?1 and token_key not in
         (select token_key from push_tokens where player_id = ?1 order by updated_at desc limit ?2)`
    ).bind(playerId, Math.max(1, onlinePush.maxDevices)),
    ensurePrefsStmt(db, roleId, now)
  ]);
}

function ensurePrefsStmt(db: D1Database, playerId: string, now: number): D1PreparedStatement {
  const d = defaultPrefs();
  return db.prepare(
    `insert or ignore into push_prefs (player_id, idle_full, expedition_back, boss_new, event_start, updated_at, server_id)
     values (?1, ?2, ?3, ?4, ?5, ?6, ${roleServerSql('?1')})`
  ).bind(playerId, +d.idle_full, +d.expedition_back, +d.boss_new, +d.event_start, now);
}

/** Gỡ một thiết bị của chính tài khoản ownerId (token FCM, JSON PushSubscription hoặc endpoint). */
export async function removeToken(db: D1Database, ownerId: string, token: string): Promise<number> {
  const playerId = ownerId;
  const sub = parseSubscription(token);
  const key = sub ? sub.endpoint : token;
  const r = await db.prepare('delete from push_tokens where token_key = ?1 and player_id = ?2').bind(key, playerId).run();
  return r.meta.changes ?? 0;
}

/** Xóa token chết (dịch vụ push trả 404, 410). */
export async function removeDead(db: D1Database, keys: string[]): Promise<void> {
  if (!keys.length) return;
  await db.batch(keys.map(k => db.prepare('delete from push_tokens where token_key = ?1').bind(k)));
}

/** Xóa mọi dữ liệu push của một id (thiết bị nếu là tài khoản, lựa chọn nếu là nhân vật). */
export async function removePlayer(db: D1Database, playerId: string): Promise<void> {
  await db.batch([
    db.prepare('delete from push_tokens where player_id = ?1').bind(playerId),
    db.prepare('delete from push_prefs where player_id = ?1').bind(playerId)
  ]);
}

/** Xóa tài khoản: thiết bị của tài khoản userId và lựa chọn của mọi nhân vật roleIds. */
export async function removeAccount(db: D1Database, userId: string, roleIds: readonly string[]): Promise<void> {
  const ids = [...new Set([userId, ...roleIds])];
  await db.batch([
    db.prepare('delete from push_tokens where player_id = ?1').bind(userId),
    ...ids.map(id => db.prepare('delete from push_prefs where player_id = ?1').bind(id))
  ]);
}

function rowToDevice(r: TokenRow): PushDevice {
  return { tokenKey: r.token_key, playerId: r.player_id, transport: r.transport as PushTransport, token: r.token, platform: r.platform, updatedAt: r.updated_at };
}

/** Thiết bị nhận tin của nhân vật playerId: mọi thiết bị của tài khoản sở hữu nó. */
export async function listDevices(db: D1Database, playerId: string): Promise<PushDevice[]> {
  const r = await db.prepare(`select * from push_tokens where player_id = ${ownerSql('?1')} order by updated_at desc`).bind(playerId).all<TokenRow>();
  return (r.results ?? []).map(rowToDevice);
}

export interface PrefsInfo { prefs: PushPrefs; devices: number; day: string; sent: number }

/** Lựa chọn và số thiết bị. Chưa đăng ký lần nào thì trả mặc định, 0 thiết bị. */
export async function getPrefs(db: D1Database, playerId: string): Promise<PrefsInfo> {
  const [p, n] = await db.batch([
    db.prepare('select * from push_prefs where player_id = ?1').bind(playerId),
    db.prepare(`select count(*) as n from push_tokens where player_id = ${ownerSql('?1')}`).bind(playerId)
  ]);
  const row = (p?.results?.[0] ?? null) as PrefsRow | null;
  const devices = Number((n?.results?.[0] as { n?: number } | undefined)?.n ?? 0);
  const prefs = defaultPrefs();
  if (row) for (const k of KINDS) prefs[k] = row[k] === 1;
  return { prefs, devices, day: row?.day ?? '', sent: row?.sent ?? 0 };
}

/** Đổi một phần lựa chọn (khóa lạ, giá trị không phải boolean thì bỏ qua). */
export async function setPrefs(db: D1Database, playerId: string, patch: Partial<Record<string, unknown>>, now: number): Promise<void> {
  const sets: string[] = [];
  const vals: number[] = [];
  for (const k of KINDS) {
    const v = patch[k];
    if (typeof v === 'boolean') { sets.push(`${k} = ?${vals.length + 3}`); vals.push(+v); }
  }
  const stmts = [ensurePrefsStmt(db, playerId, now)];
  if (sets.length) stmts.push(db.prepare(`update push_prefs set ${sets.join(', ')}, updated_at = ?2 where player_id = ?1`).bind(playerId, now, ...vals));
  await db.batch(stmts);
}

/**
 * Câu lệnh lấy một lượt trong ngày game day (tối đa max). changes = 1 là được gửi; 0 là hết lượt hoặc chưa có dòng
 * (chưa đăng ký thiết bị nào). Ngày đổi thì đếm lại từ 1.
 */
export function quotaStmt(db: D1Database, playerId: string, day: string, max: number): D1PreparedStatement {
  return db.prepare(
    `update push_prefs set sent = case when day = ?2 then sent + 1 else 1 end, day = ?2
     where player_id = ?1 and (day != ?2 or sent < ?3)`
  ).bind(playerId, day, max);
}

export async function takeQuota(db: D1Database, playerId: string, day: string, max: number): Promise<boolean> {
  const r = await quotaStmt(db, playerId, day, max).run();
  return (r.meta.changes ?? 0) > 0;
}

/**
 * Một trang tài khoản có nhân vật bật loại kind (theo tài khoản tăng dần sau cursor) kèm thiết bị, tối đa limit thiết bị. Mỗi tài
 * khoản một nhân vật đại diện (id nhỏ nhất trong các nhân vật bật loại này) để một máy không nhận trùng tin khi tài khoản có nhân vật
 * ở nhiều máy chủ. Khóa của players là roleId đại diện (lượt trong ngày tính theo nhân vật đó). Trang cắt ở ranh giới tài khoản để
 * không gửi nửa số máy của một người. more = còn tài khoản sau trang này; next là con trỏ tài khoản.
 */
export async function broadcastPage(db: D1Database, kind: PushKind, cursor: string, limit: number): Promise<{ players: Map<string, PushDevice[]>; next: string; more: boolean }> {
  if (!KINDS.includes(kind)) throw new Error(`kind lạ ${kind}`);
  const r = await db.prepare(
    `with p as (
       select coalesce(r.user_id, x.player_id) as owner, min(x.player_id) as role
       from push_prefs x left join roles r on r.role_id = x.player_id
       where x.${kind} = 1 group by owner
     )
     select p.role as role, t.* from p join push_tokens t on t.player_id = p.owner
     where p.owner > ?1 order by p.owner, t.updated_at desc limit ?2`
  ).bind(cursor, limit + 1).all<TokenRow & { role: string }>();
  const rows = (r.results ?? []).map(x => ({ owner: x.player_id, role: x.role, device: rowToDevice(x) }));
  const more = rows.length > limit;
  let take = rows.slice(0, limit);
  if (more && take.length) {
    // Bỏ tài khoản cuối nếu có máy của họ rơi sang trang sau (trừ khi một tài khoản đã chiếm cả trang).
    const last = take[take.length - 1]!.owner;
    if (rows[limit]!.owner === last) {
      const cut = take.filter(d => d.owner !== last);
      if (cut.length) take = cut;
    }
  }
  const players = new Map<string, PushDevice[]>();
  for (const d of take) {
    const list = players.get(d.role) ?? [];
    list.push(d.device);
    players.set(d.role, list);
  }
  const next = take.length ? take[take.length - 1]!.owner : cursor;
  return { players, next, more };
}
