// Mã quà do admin tạo (bảng giftcodes, giftcode_redeems). Route admin tạo, liệt kê, tắt; hook giftcode của PlayerActor
// (objects/hooks/giftcode.ts) tra mã trước lệnh redeem_code (checkGiftcode) và ghi lượt dùng sau khi lệnh thành công (recordRedeem).
// Mã lưu dạng chuẩn hóa (normalizeCode: bỏ khoảng trắng, viết hoa). Mỗi tài khoản một lần mỗi mã (khóa chính của giftcode_redeems,
// thêm mail.redeemed `gc:<mã>` trong state). prepare giữ chỗ ngay (reserveRedeem: ghi dòng lượt dùng và used + 1 trong
// một batch, chỉ khi còn lượt), lệnh bị từ chối thì trả chỗ (releaseRedeem). Migration 0024 thêm giftcode_redeems.user_id (chủ tài
// khoản của nhân vật) kèm chỉ mục duy nhất (code, user_id): một tài khoản nhiều nhân vật ở nhiều máy chủ vẫn chỉ dùng một lần (
// "mỗi tài khoản một lần"). D1 chưa có cột thì vẫn giữ chỗ nhưng tính theo nhân vật như cũ.
// giftcodes.server_id (migration 0022) khác rỗng là mã riêng một máy chủ (objects/hooks/account.ts chặn khi đổi mã);
// admin tạo bằng serverId trong thân, danh sách lọc theo bộ chọn máy chủ (mã của máy chủ đó cộng mã mọi máy chủ).
import type { AdminGiftcode, AdminGiftcodeBody, ServerExt } from '@nxt/core';
import { normalizeCode, onlineAdmin } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { ApiError } from '../routes/errors';
import { bad, checkInt, checkReward, checkText } from './validate';
import { hasColumn } from './server-filter';
import { WORLD_ID_RE } from '../names';

export const GIFTCODE_RE = /^[A-Z0-9]{4,32}$/;
const PREFIX_RE = /^[A-Z0-9]{0,12}$/;
/** Bỏ 0, O, 1, I, L cho khỏi đọc nhầm. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

interface GiftcodeRow {
  code: string;
  reward: string;
  title: string;
  max_uses: number;
  used: number;
  starts_at: number;
  expires_at: number;
  disabled: number;
  note: string;
  created_by: string;
  created_at: number;
  server_id?: string;
}

const COLS = 'code, reward, title, max_uses, used, starts_at, expires_at, disabled, note, created_by, created_at';

function toGiftcode(r: GiftcodeRow): AdminGiftcode {
  return {
    code: r.code, reward: JSON.parse(r.reward) as Reward, maxUses: Number(r.max_uses), used: Number(r.used),
    startsAt: Number(r.starts_at), expiresAt: Number(r.expires_at), disabled: !!r.disabled, note: r.note,
    createdBy: r.created_by, createdAt: Number(r.created_at), title: r.title, ...(r.server_id ? { serverId: r.server_id } : {})
  };
}

/** Cột để đọc cho admin: thêm server_id khi D1 đã có migration 0022. */
async function adminCols(db: D1Database): Promise<string> {
  return (await hasColumn(db, 'giftcodes', 'server_id')) ? `${COLS}, server_id` : COLS;
}

export function randomCode(prefix: string, len = onlineAdmin.giftcodeRandomLen): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let s = prefix;
  for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
  return s;
}

/** server khác rỗng: mã của máy chủ đó cộng mã mọi máy chủ (server_id rỗng). */
export async function listGiftcodes(db: D1Database, limit = 500, server = ''): Promise<AdminGiftcode[]> {
  const cols = await adminCols(db);
  const byServer = server && cols !== COLS;
  const { results } = await db.prepare(`SELECT ${cols} FROM giftcodes${byServer ? " WHERE server_id = ?2 OR server_id = ''" : ''} ORDER BY created_at DESC, code LIMIT ?1`)
    .bind(...(byServer ? [limit, server] : [limit])).all<GiftcodeRow>();
  return results.map(toGiftcode);
}

export async function getGiftcode(db: D1Database, code: string): Promise<AdminGiftcode | null> {
  const r = await db.prepare(`SELECT ${await adminCols(db)} FROM giftcodes WHERE code = ?`).bind(code).first<GiftcodeRow>();
  return r ? toGiftcode(r) : null;
}

/** Kiểm thân POST /v1/admin/giftcodes. */
export function checkGiftcodeBody(raw: Record<string, unknown>, now: number): Required<Omit<AdminGiftcodeBody, 'code' | 'prefix' | 'count'>> & { code: string; prefix: string; count: number } {
  const serverId = raw['serverId'] === undefined || raw['serverId'] === null ? '' : checkText(raw['serverId'], 'serverId', 16, false);
  if (serverId && !WORLD_ID_RE.test(serverId)) bad('serverId phải là id máy chủ (chữ thường, số, gạch dưới)');
  const reward = checkReward(raw['reward']);
  const maxUses = checkInt(raw['maxUses'] ?? 0, 'maxUses', 0, 100_000_000);
  const expiresAt = checkInt(raw['expiresAt'], 'expiresAt', 0, Number.MAX_SAFE_INTEGER);
  const startsAt = raw['startsAt'] === undefined ? now : checkInt(raw['startsAt'], 'startsAt', 0, Number.MAX_SAFE_INTEGER);
  if (!(expiresAt > now)) bad('expiresAt phải sau bây giờ');
  if (!(startsAt < expiresAt)) bad('startsAt phải trước expiresAt');
  const note = checkText(raw['note'], 'note', 200, false);
  const title = checkText(raw['title'], 'title', 60, false);
  const code = raw['code'] === undefined || raw['code'] === '' ? '' : normalizeCode(checkText(raw['code'], 'code', 40, true));
  if (code && !GIFTCODE_RE.test(code)) bad('Mã chỉ gồm chữ không dấu và số, dài 4 tới 32 ký tự');
  const prefix = normalizeCode(checkText(raw['prefix'], 'prefix', 12, false));
  if (!PREFIX_RE.test(prefix)) bad('prefix chỉ gồm chữ không dấu và số, tối đa 12 ký tự');
  const count = code ? 1 : checkInt(raw['count'] ?? 1, 'count', 1, onlineAdmin.giftcodeMaxCount);
  return { code, prefix, count, reward, maxUses, startsAt, expiresAt, note, title, serverId };
}

/** Tạo mã cố định (trùng thì 409) hoặc count mã ngẫu nhiên (trùng thì sinh lại). */
export async function createGiftcodes(db: D1Database, raw: Record<string, unknown>, actor: string, now = Date.now()): Promise<AdminGiftcode[]> {
  const b = checkGiftcodeBody(raw, now);
  if (b.serverId && !(await hasColumn(db, 'giftcodes', 'server_id'))) bad('D1 chưa có cột giftcodes.server_id (migration 0022), chưa tạo được mã riêng máy chủ');
  const insert = (code: string) => b.serverId
    ? db.prepare(`INSERT OR IGNORE INTO giftcodes (${COLS}, server_id) VALUES (?, ?, ?, ?, 0, ?, ?, 0, ?, ?, ?, ?)`)
      .bind(code, JSON.stringify(b.reward), b.title, b.maxUses, b.startsAt, b.expiresAt, b.note, actor, now, b.serverId)
    : db.prepare(`INSERT OR IGNORE INTO giftcodes (${COLS}) VALUES (?, ?, ?, ?, 0, ?, ?, 0, ?, ?, ?)`)
      .bind(code, JSON.stringify(b.reward), b.title, b.maxUses, b.startsAt, b.expiresAt, b.note, actor, now);
  if (b.code) {
    const res = await insert(b.code).run();
    if (!res.meta.changes) throw new ApiError(409, `Mã ${b.code} đã có`);
    return [(await getGiftcode(db, b.code))!];
  }
  const made: string[] = [];
  for (let round = 0; round < 5 && made.length < b.count; round++) {
    const want = new Set<string>();
    while (want.size < b.count - made.length) want.add(randomCode(b.prefix));
    const list = [...want];
    for (let i = 0; i < list.length; i += 50) {
      const chunk = list.slice(i, i + 50);
      const res = await db.batch(chunk.map(insert));
      res.forEach((r, k) => { if (r.meta.changes) made.push(chunk[k]!); });
    }
  }
  if (made.length < b.count) throw new ApiError(500, `Chỉ sinh được ${made.length} mã, thử tiền tố khác`);
  const out: AdminGiftcode[] = [];
  for (let i = 0; i < made.length; i += 90) {
    const chunk = made.slice(i, i + 90);
    const { results } = await db.prepare(`SELECT ${await adminCols(db)} FROM giftcodes WHERE code IN (${chunk.map(() => '?').join(',')})`).bind(...chunk).all<GiftcodeRow>();
    out.push(...results.map(toGiftcode));
  }
  return out.sort((x, y) => x.code.localeCompare(y.code));
}

export async function disableGiftcode(db: D1Database, code: string): Promise<AdminGiftcode | null> {
  await db.prepare('UPDATE giftcodes SET disabled = 1 WHERE code = ?').bind(code).run();
  return getGiftcode(db, code);
}

/**
 * Tra mã cho lệnh redeem_code của playerId. Không có trong D1 thì undefined (core dùng bảng băm offline). Có mà không dùng được thì
 * { code, error } (core từ chối bằng câu đó), dùng được thì { code, reward, title }.
 */
export async function checkGiftcode(db: D1Database, code: string, playerId: string, now: number, userId = ''): Promise<ServerExt['giftcode']> {
  const byUser = !!userId && (await hasColumn(db, 'giftcode_redeems', 'user_id'));
  const r = await db.prepare(`SELECT ${COLS}, EXISTS (SELECT 1 FROM giftcode_redeems WHERE code = ?1 AND (player_id = ?2${byUser ? ' OR user_id = ?3' : ''})) AS mine FROM giftcodes WHERE code = ?1`)
    .bind(...(byUser ? [code, playerId, userId] : [code, playerId])).first<GiftcodeRow & { mine: number }>();
  if (!r) return undefined;
  if (r.disabled) return { code, error: 'Mã này đã bị tắt' };
  if (now < Number(r.starts_at)) return { code, error: 'Mã này chưa tới giờ dùng' };
  if (now >= Number(r.expires_at)) return { code, error: 'Mã này hết hạn rồi' };
  if (r.mine) return { code, error: 'Mã này đã dùng rồi, mỗi người một lần thôi' };
  if (Number(r.max_uses) > 0 && Number(r.used) >= Number(r.max_uses)) return { code, error: 'Mã này hết lượt rồi, người khác nhanh tay hơn' };
  return { code, reward: JSON.parse(r.reward) as Reward, ...(r.title ? { title: r.title } : {}) };
}

/**
 * Giữ một lượt cho nhân vật playerId (tài khoản userId) trong một batch: ghi dòng lượt dùng chỉ khi mã còn bật và còn lượt (INSERT OR
 * IGNORE, trùng nhân vật hay trùng tài khoản thì bỏ qua), rồi used + 1 chỉ khi câu trước đã ghi (changes() = 1). D1 chạy batch tuần tự
 * trong một giao dịch nên hai người cùng lúc không vượt max_uses. Trả true khi đã giữ được chỗ.
 */
export async function reserveRedeem(db: D1Database, code: string, playerId: string, userId: string, serverId: string, now: number): Promise<boolean> {
  const byUser = await hasColumn(db, 'giftcode_redeems', 'user_id');
  const open = 'EXISTS (SELECT 1 FROM giftcodes WHERE code = ?1 AND disabled = 0 AND (max_uses = 0 OR used < max_uses)';
  // Có cột user_id (0024) thì chắc có server_id (0022): mã riêng máy chủ khác không giữ chỗ (hook account báo lý do).
  const insert = byUser
    ? db.prepare(`INSERT OR IGNORE INTO giftcode_redeems (code, player_id, user_id, server_id, at) SELECT ?1, ?2, ?3, ?4, ?5 WHERE ${open} AND (server_id = '' OR server_id = ?4))`)
      .bind(code, playerId, userId || playerId, serverId, now)
    : db.prepare(`INSERT OR IGNORE INTO giftcode_redeems (code, player_id, at) SELECT ?1, ?2, ?3 WHERE ${open})`).bind(code, playerId, now);
  const [ins] = await db.batch([insert, db.prepare('UPDATE giftcodes SET used = used + 1 WHERE code = ?1 AND changes() = 1').bind(code)]);
  return Number(ins?.meta.changes ?? 0) > 0;
}

/** Trả lượt đã giữ (lệnh bị từ chối): xóa dòng lượt dùng của nhân vật, used - 1 chỉ khi đã xóa được. */
export async function releaseRedeem(db: D1Database, code: string, playerId: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM giftcode_redeems WHERE code = ?1 AND player_id = ?2').bind(code, playerId),
    db.prepare('UPDATE giftcodes SET used = MAX(used - 1, 0) WHERE code = ?1 AND changes() = 1').bind(code)
  ]);
}

/** Ghi lượt dùng (lặp lại vô hại) và đếm lại used từ bảng lượt dùng. Dự phòng khi lệnh thành công mà prepare chưa giữ chỗ. */
export async function recordRedeem(db: D1Database, code: string, playerId: string, now: number, userId = ''): Promise<void> {
  const byUser = await hasColumn(db, 'giftcode_redeems', 'user_id');
  await db.batch([
    byUser
      ? db.prepare('INSERT OR IGNORE INTO giftcode_redeems (code, player_id, user_id, at) VALUES (?, ?, ?, ?)').bind(code, playerId, userId || playerId, now)
      : db.prepare('INSERT OR IGNORE INTO giftcode_redeems (code, player_id, at) VALUES (?, ?, ?)').bind(code, playerId, now),
    db.prepare('UPDATE giftcodes SET used = (SELECT COUNT(*) FROM giftcode_redeems WHERE code = ?1) WHERE code = ?1').bind(code)
  ]);
}
