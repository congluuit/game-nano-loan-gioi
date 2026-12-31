// Thu lại Beta theo máy chủ (hợp đồng ở @nxt/core net-beta.ts): tắt Beta một máy chủ thì xóa mọi dữ liệu chơi
// của nhân vật ở đó như Xóa sạch (servers/ops/wipe.ts, kind beta_reset dùng chung runner) rồi ĐÓNG máy chủ (để
// người chơi sang máy chủ mới). Khác Xóa sạch: không bao giờ xóa tài khoản, tắt cờ Beta riêng ngay từ đầu,
// mặc định giữ log admin, mã quà, thư hàng loạt của máy chủ (tùy chọn dropLogs xóa luôn), giữ khóa srv:<id>:* (cờ Beta riêng tắt).
// File này giữ phần riêng của việc đó: dấu đang thu lại ở KV, bước đầu (khóa máy chủ, tắt cờ Beta riêng), nguồn bật Beta của từng
// máy chủ, số xem trước cho trang admin.
// Dấu KV srv:<id>:reset { prevStatus, prevRecommended, worldId, jobId, at }: ghi ở bước đầu, xóa khi đóng. Việc dừng giữa chừng
// (lỗi, Dò rác còn sót) thì máy chủ giữ Đang xóa và dấu còn, admin giao lại việc là chạy tiếp (hay chuyển sang Xóa sạch). Khóa
// srv:<id>:* không bị bước KV của việc này xóa (WipePlan.reset), Xóa sạch sau đó vẫn xóa nó.
import { BETA_FLAG, BETA_SOURCE, checkLiveFlags, isVirtualId } from '@nxt/core';
import type { BetaResetPreview, BetaSource, ServerStatus } from '@nxt/core';
import type { ServerPerks } from '@nxt/data';
import type { Env } from '../../env';
import { LIVE_FLAGS_KEY } from '../../admin/live-kv';
import { betaConfigOf, resetBetaCache, serverFlagsKey } from '../../objects/player-beta';
import { sharingServers, wipeLevel } from './wipe-plan';
import type { ServerRow } from './wipe-plan';

/** Trạng thái máy chủ thu lại được (wiping chỉ khi có dấu đang thu lại dở). */
const RESETTABLE = new Set<string>(['open', 'full', 'hidden', 'maintenance', 'soon']);

export const resetMarkKey = (serverId: string): string => `srv:${serverId}:reset`;

/** Dấu đang thu lại: trạng thái, Gợi ý, cụm lúc bắt đầu (ghi lại để tra cứu; máy chủ luôn đóng khi xong). */
export interface ResetMark {
  prevStatus: string;
  prevRecommended: boolean;
  worldId: string;
  jobId: string;
  at: number;
}

export async function readResetMark(env: Env, serverId: string): Promise<ResetMark | null> {
  const raw = await env.CONTENT.get(resetMarkKey(serverId));
  if (!raw) return null;
  try {
    const m = JSON.parse(raw) as Partial<ResetMark>;
    if (typeof m.prevStatus !== 'string' || !RESETTABLE.has(m.prevStatus)) return null;
    return { prevStatus: m.prevStatus, prevRecommended: m.prevRecommended === true, worldId: String(m.worldId ?? ''), jobId: String(m.jobId ?? ''), at: Number(m.at) || 0 };
  } catch {
    return null;
  }
}

/** Đọc một khóa cờ (live:flags hay srv:<id>:flags), hỏng thì {}. */
export async function readFlagsKey(env: Env, key: string): Promise<Record<string, unknown>> {
  const raw = await env.CONTENT.get(key);
  if (!raw) return {};
  try {
    const r = checkLiveFlags(JSON.parse(raw));
    return r.ok ? r.value : {};
  } catch {
    return {};
  }
}

/** Beta của máy chủ bật hay tắt nhờ đâu (cùng luật betaConfigOf). */
export function betaSourceOf(flags: Record<string, unknown>, own: Record<string, unknown>, perks: ServerPerks): BetaSource {
  if (typeof own[BETA_FLAG] === 'boolean') return 'server';
  if (perks.beta === true) return 'perks';
  if (flags[BETA_FLAG] === true) return 'global';
  return 'none';
}

/** Lý do máy chủ chưa thu lại được (rỗng là được). */
export function resetBlock(s: Pick<ServerRow, 'id' | 'status'>, mark: ResetMark | null): string {
  if (s.status === 'closed') return `Máy chủ ${s.id} đã đóng`;
  if (s.status === 'merged') return `Máy chủ ${s.id} đã gộp vào máy chủ khác, nhân vật ở máy chủ đích`;
  if (s.status === 'wiping') return mark ? '' : `Máy chủ ${s.id} đang Xóa sạch dở, chạy lại Xóa sạch ở trang Máy chủ`;
  return RESETTABLE.has(s.status) ? '' : `Máy chủ ${s.id} đang ở trạng thái ${s.status}`;
}

/**
 * Máy chủ khác chưa đóng còn dùng cụm của máy chủ này (đã gộp vào nó): đóng máy chủ này thì cụm mất máy chủ sống, nên chặn như Xóa
 * sạch (routes/admin-server-wipe.ts). Rỗng là được.
 */
export async function sharedBlock(db: D1Database, s: Pick<ServerRow, 'id' | 'world_id' | 'merged_into'>): Promise<string> {
  if (s.merged_into) return '';
  const others = await sharingServers(db, s.id, s.world_id);
  return others.length ? `Cụm của máy chủ ${s.id} còn máy chủ ${others.join(', ')} chưa đóng (đã gộp vào), xử lý các máy chủ đó trước` : '';
}

/**
 * Bước đầu của việc: kiểm trạng thái, ghi dấu đang thu lại (lần đầu), tắt cờ Beta riêng của máy chủ (giữ cờ khác). Trả dấu, hay
 * chuỗi lỗi khi không chạy được. Gọi lại (việc giao lại) thì giữ dấu cũ, chỉ đổi jobId.
 */
export async function beginReset(env: Env, s: ServerRow, jobId: string, now: number): Promise<ResetMark | string> {
  const old = await readResetMark(env, s.id);
  const block = resetBlock(s, old) || (await sharedBlock(env.DB, s));
  if (block) return block;
  let mark: ResetMark;
  if (old) mark = { ...old, jobId };
  else {
    const rec = await env.DB.prepare('SELECT recommended FROM servers WHERE id = ?1').bind(s.id).first<{ recommended: number }>();
    mark = { prevStatus: s.status, prevRecommended: Number(rec?.recommended ?? 0) === 1, worldId: s.world_id ?? '', jobId, at: now };
  }
  await env.CONTENT.put(resetMarkKey(s.id), JSON.stringify(mark));
  const own = await readFlagsKey(env, serverFlagsKey(s.id));
  if (own[BETA_FLAG] !== false) await env.CONTENT.put(serverFlagsKey(s.id), JSON.stringify({ ...own, [BETA_FLAG]: false }));
  resetBetaCache();
  return mark;
}

const num = async (db: D1Database, sql: string, ...args: unknown[]): Promise<number> => {
  try {
    return Number((await db.prepare(sql).bind(...args).first<{ n: number }>())?.n ?? 0);
  } catch {
    return 0;
  }
};

export interface PreviewInput {
  server: ServerRow & { name: string; perks: ServerPerks };
  /** Việc nền đang chạy (mô tả), rỗng là không có. */
  busy: string;
}

/** Số xem trước (không đổi gì). */
export async function resetPreview(env: Env, input: PreviewInput): Promise<BetaResetPreview> {
  const db = env.DB;
  const s = input.server;
  const [flags, own, mark] = await Promise.all([readFlagsKey(env, LIVE_FLAGS_KEY), readFlagsKey(env, serverFlagsKey(s.id)), readResetMark(env, s.id)]);
  const cfg = betaConfigOf(flags, own, s.perks);
  const level = await wipeLevel(db, s);
  const roleRows = (await db.prepare('SELECT role_id, user_id FROM roles WHERE server_id = ?1').bind(s.id).all<{ role_id: string; user_id: string }>()).results;
  const real = roleRows.filter(r => !isVirtualId(r.role_id));
  const accounts = new Set(real.map(r => r.user_id).filter(Boolean)).size;
  const guilds = level === 'world'
    ? await num(db, 'SELECT COUNT(*) AS n FROM guilds WHERE world_id = ?1', s.world_id)
    : await num(db, 'SELECT COUNT(DISTINCT gp.guild_id) AS n FROM guild_players gp JOIN roles r ON r.role_id = gp.player_id WHERE r.server_id = ?1', s.id);
  const [welcomed, betaPurchases, realPurchases] = await Promise.all([
    num(db, 'SELECT COUNT(*) AS n FROM beta_welcome WHERE server_id = ?1', s.id),
    num(db, 'SELECT COUNT(*) AS n FROM purchases WHERE server_id = ?1 AND source = ?2', s.id, BETA_SOURCE),
    num(db, 'SELECT COUNT(*) AS n FROM purchases WHERE server_id = ?1 AND source <> ?2', s.id, BETA_SOURCE)
  ]);
  const blockers: string[] = [];
  const block = resetBlock(s, mark) || (await sharedBlock(db, s));
  if (block) blockers.push(block);
  if (input.busy) blockers.push(input.busy);
  const warnings: string[] = ['Xong việc máy chủ đóng hẳn: không ai vào được, không tạo nhân vật mới được. Người chơi sang máy chủ khác đang mở.'];
  if (mark) warnings.push('Lần thu lại trước chưa xong, chạy lại sẽ làm tiếp rồi đóng máy chủ.');
  if (level === 'world') warnings.push('Xóa cả dữ liệu chung của máy chủ: bang, bảng xếp hạng, Boss, bậc thang, chat, Bang chiến, Giải Đỉnh Cao.');
  else warnings.push('Cụm dùng chung với máy chủ khác: chỉ xóa nhân vật của máy chủ này (rời bang, gỡ khỏi bảng xếp hạng), dữ liệu cụm giữ.');
  if (realPurchases > 0) warnings.push(`Có ${realPurchases} biên lai không phải nạp thử Beta: cũng bị xóa cùng nhân vật (Beta không có nạp thật).`);
  if (!cfg.enabled && welcomed + betaPurchases === 0) warnings.push('Beta đang tắt và không thấy đồ Beta nào ở máy chủ này.');
  return {
    serverId: s.id, name: s.name, status: s.status as ServerStatus, worldId: s.world_id, level, enabled: cfg.enabled,
    source: betaSourceOf(flags, own, s.perks), roles: real.length, virtual: roleRows.length - real.length, accounts, guilds, welcomed,
    betaPurchases, realPurchases, blockers, warnings, ok: blockers.length === 0
  };
}
