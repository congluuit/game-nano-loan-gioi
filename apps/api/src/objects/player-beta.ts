// Beta trong PlayerActor (beta theo máy chủ). Hợp đồng ở @nxt/core net-beta.ts.
//   readBeta(env, serverId, now): beta của một máy chủ, giữ BETA_KEEP_MS trong isolate theo từng máy chủ (một isolate phục vụ nhiều
//     máy chủ). Cờ: KV srv:<id>:flags (serverFlagsKey) đè lên cờ chung live:flags. Bật khi:
//       - cờ máy chủ có BETA_FLAG kiểu bool: theo cờ đó (admin tắt riêng beta của Alpha được);
//       - không thì máy chủ có perks.beta (servers.perks_json, Alpha Test) hoặc cờ chung BETA_FLAG bằng true.
//     startGems theo BETA_GEMS_FLAG đã gộp (máy chủ đè chung), không có thì onlineBeta.startGems. Route /v1/beta/* và betaWelcome
//     dùng chung. Đọc KV lỗi thì giữ bản đang có (chưa có thì coi như tắt).
//   betaWelcome(deps): beta của máy chủ nhân vật đang bật và nhân vật chưa nhận thì chạy lệnh system_grant
//     { grantId: BETA_WELCOME_GRANT, source: 'beta', reward: [{ item: 'kimcuong', qty: startGems }] } qua PlayerCore.system.
//     Chống trùng hai lớp: grantId trong state (core trả meta.dup) và cờ đã nhận trong bảng beta_mark của SQLite DO, nên nhân vật
//     đã nhận không đọc KV nữa. Cấp xong ghi một dòng D1 beta_welcome (migration 0016, server_id ở 0022, INSERT OR IGNORE) để trang
//     admin đếm; D1 lỗi chỉ ghi log. startGems là 0 thì bỏ qua, không đánh dấu (admin tăng lại thì người chưa nhận vẫn được cấp).
//     PlayerActor.getState gọi trước khi trả state, lỗi không được làm hỏng getState (betaStep bắt lỗi).
//   Quyết định gọn: máy chủ có perks.welcome (Alpha) thì quà máy chủ thay quà Beta. betaWelcome không cấp gì ở máy chủ đó;
//     quà máy chủ cấp lúc tạo nhân vật (player-server.ts serverWelcome, PlayerActor.initRole) và đánh dấu beta_mark luôn, nên một
//     nhân vật không bao giờ nhận cả hai. Nhân vật cũ ở Alpha (trước đây, không qua initRole) chưa nhận quà Beta thì nhận bù
//     quà máy chủ bằng thư một lần (player-server.ts legacyServerWelcome, cũng đánh dấu beta_mark).
import { ALPHA_SERVER_ID, BETA_FLAG, BETA_GEMS_FLAG, BETA_SOURCE, BETA_WELCOME_GRANT, checkLiveFlags } from '@nxt/core';
import { onlineBeta } from '@nxt/data';
import type { ServerPerks } from '@nxt/data';
import type { Env } from '../env';
import { LIVE_FLAGS_KEY } from '../admin/live-kv';
import { getServer } from '../servers/registry';
import type { PlayerCore } from './player-core';

export interface BetaDeps {
  env: Env;
  core: PlayerCore;
  sql: SqlStorage;
  playerId: string;
  /** Máy chủ của nhân vật (beta bật theo máy chủ). Thiếu là alpha. */
  serverId?: string;
  now: number;
}

export interface BetaConfig {
  enabled: boolean;
  /** Kim Cương khởi đầu mỗi nhân vật (cờ BETA_GEMS_FLAG hợp lệ, không thì onlineBeta.startGems). */
  startGems: number;
  /** Máy chủ có quà khởi đầu riêng (perks.welcome), quà Beta không cấp ở máy chủ này. */
  serverWelcome: boolean;
}

/** Thời gian giữ cờ beta trong isolate. Admin bật tắt thì chậm nhất chừng này mới có hiệu lực ở mọi isolate. */
export const BETA_KEEP_MS = 30_000;

/** Khóa KV cờ riêng của một máy chủ, cùng khuôn với live:flags. */
export const serverFlagsKey = (serverId: string): string => `srv:${serverId}:flags`;

const cached = new Map<string, { cfg: BetaConfig; at: number }>();

function gemsOf(flags: Record<string, unknown>): number {
  const gems = flags[BETA_GEMS_FLAG];
  const ok = typeof gems === 'number' && Number.isInteger(gems) && gems >= 0 && gems <= onlineBeta.maxGrantGems;
  return ok ? gems : onlineBeta.startGems;
}

/**
 * Hàm thuần: dựng cấu hình từ cờ chung, cờ của máy chủ (thiếu là {}) và đặc quyền máy chủ (thiếu là không có).
 */
export function betaConfigOf(flags: Record<string, unknown>, serverFlags: Record<string, unknown> = {}, perks: ServerPerks = {}): BetaConfig {
  const own = serverFlags[BETA_FLAG];
  const enabled = typeof own === 'boolean' ? own : perks.beta === true || flags[BETA_FLAG] === true;
  return { enabled, startGems: gemsOf({ ...flags, ...serverFlags }), serverWelcome: (perks.welcome?.length ?? 0) > 0 };
}

async function readFlags(kv: KVNamespace, key: string): Promise<Record<string, unknown>> {
  const raw = await kv.get(key);
  if (!raw) return {};
  let parsed: unknown = {};
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = {};
  }
  const flags = checkLiveFlags(parsed);
  return flags.ok ? flags.value : {};
}

export async function readBeta(env: Env, serverId: string = ALPHA_SERVER_ID, now = Date.now()): Promise<BetaConfig> {
  const id = serverId || ALPHA_SERVER_ID;
  const hit = cached.get(id);
  if (hit && now - hit.at >= 0 && now - hit.at < BETA_KEEP_MS) return hit.cfg;
  try {
    const [flags, own, server] = await Promise.all([
      readFlags(env.CONTENT, LIVE_FLAGS_KEY),
      readFlags(env.CONTENT, serverFlagsKey(id)),
      getServer(env, id)
    ]);
    const cfg = betaConfigOf(flags, own, server?.perks ?? {});
    cached.set(id, { cfg, at: now });
    return cfg;
  } catch (e) {
    console.error(`beta: đọc cờ máy chủ ${id} lỗi`, e);
    if (!hit) return { enabled: false, startGems: onlineBeta.startGems, serverWelcome: false };
    cached.set(id, { cfg: hit.cfg, at: now });
    return hit.cfg;
  }
}

/** Bỏ bản giữ trong isolate (test, và route admin gọi sau khi ghi cờ để isolate đó thấy ngay). */
export function resetBetaCache(): void {
  cached.clear();
}

const MARK_SCHEMA = 'CREATE TABLE IF NOT EXISTS beta_mark (k TEXT PRIMARY KEY, v INTEGER NOT NULL)';
const WELCOME_KEY = 'welcome';

export function welcomed(sql: SqlStorage): boolean {
  sql.exec(MARK_SCHEMA);
  return sql.exec('SELECT 1 AS x FROM beta_mark WHERE k = ?', WELCOME_KEY).toArray().length > 0;
}

/** Đánh dấu nhân vật đã nhận quà khởi đầu (Beta hoặc quà máy chủ thay thế). */
export function markWelcomed(sql: SqlStorage, now: number): void {
  sql.exec(MARK_SCHEMA);
  sql.exec('INSERT OR IGNORE INTO beta_mark (k, v) VALUES (?, ?)', WELCOME_KEY, now);
}

function seed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}

/** true khi vừa cấp quà khởi đầu (PlayerActor chạy publishHooks theo core.takeApplied như các lệnh hệ thống khác). */
export async function betaWelcome(deps: BetaDeps): Promise<boolean> {
  const { env, core, sql, playerId, now } = deps;
  const serverId = deps.serverId || ALPHA_SERVER_ID;
  if (welcomed(sql)) return false;
  const cfg = await readBeta(env, serverId, now);
  if (!cfg.enabled || cfg.startGems <= 0 || cfg.serverWelcome) return false;
  // Giữa lúc đọc KV và lúc chạy lệnh có thể có lần gọi khác chen vào; grantId trong state chặn cấp hai lần.
  if (welcomed(sql)) return false;
  const res = core.system(
    { kind: 'system_grant', grantId: BETA_WELCOME_GRANT, source: BETA_SOURCE, reward: [{ item: 'kimcuong', qty: cfg.startGems }] },
    now,
    seed()
  );
  if (!res.ok) {
    console.error(`beta: không cấp quà khởi đầu cho ${playerId}: ${res.error}`);
    return false;
  }
  markWelcomed(sql, now);
  if (res.result.meta?.['dup'] === true) {
    core.takeApplied();
    return false;
  }
  try {
    await env.DB.prepare('INSERT OR IGNORE INTO beta_welcome (player_id, gems, at, server_id) VALUES (?1, ?2, ?3, ?4)')
      .bind(playerId, cfg.startGems, now, serverId).run();
  } catch (e) {
    console.error(`beta: không ghi được beta_welcome cho ${playerId}`, e);
  }
  return true;
}
