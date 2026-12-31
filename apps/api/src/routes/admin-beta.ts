// /v1/admin/beta*. Đã qua adminCors, requireAdmin ở index.ts (gắn trước adminRoutes).
// Hợp đồng ở @nxt/core net-beta.ts: GET, PUT /v1/admin/beta, POST /v1/admin/beta/grant. Ghi admin_audit: beta_set, beta_grant.
//   GET  : enabled theo cờ live BETA_FLAG, startGems theo cờ BETA_GEMS_FLAG (không có thì onlineBeta.startGems), welcomed đếm bảng
//          beta_welcome (null khi bảng chưa có), purchases đếm biên lai source 'beta'.
//   PUT  : ghi hai cờ vào live:flags, đọc bản mới nhất (không cache) và giữ nguyên cờ khác.
//   grant: cấp thẳng Kim Cương bằng lệnh system_grant, grantId "beta:admin:<id lần cấp>" không trùng giữa các lần. Cấp được cả khi
//          beta đang tắt (admin chủ động). Người không có hay DO từ chối thì vào failed, người khác vẫn được cấp.
// Beta theo máy chủ, objects/player-beta.ts readBeta: query server=<id> (bộ chọn máy chủ của admin; PUT nhận cả
// serverId trong thân):
//   GET  : enabled, startGems là cấu hình thật của máy chủ đó (perks.beta hoặc cờ chung, cờ KV srv:<id>:flags đè), welcomed và
//          purchases chỉ đếm dòng có server_id của máy chủ.
//   PUT  : ghi hai cờ vào srv:<id>:flags (giữ cờ khác của máy chủ), không đụng live:flags; audit beta_set target beta:<id>.
//   Không có server là cờ chung live:flags.
// Thu lại Beta theo máy chủ (phần chạy nền ở servers/ops/beta-reset.ts và wipe.ts kind beta_reset):
//   GET  /admin/beta/servers     Beta của mọi máy chủ chưa đóng: bật nhờ cờ riêng, đặc quyền hay cờ chung, đồ Beta còn (quà Beta,
//                                biên lai nạp thử), đang thu lại dở. Tắt cờ chung (PUT không server) không xóa gì: trang admin dùng
//                                danh sách này để thu lại từng máy chủ.
//   GET  /admin/beta/:server/off xem trước (BetaResetPreview), không đổi gì. 404 không có máy chủ.
//   POST /admin/beta/:server/off { confirm, dropLogs?, waitMs? } -> ServerOpJob. 400 confirm khác id, dropLogs không phải bool;
//                                404; 409 khi xem trước có blockers hay ServerOpsActor đang bận. Xong việc máy chủ đóng hẳn.
//                                Audit beta_reset_start, xong việc runner ghi beta_reset: server_id của máy chủ, dropLogs (xóa cả log
//                                admin, mã quà, thư hàng loạt của máy chủ) thì dòng hệ thống server_id rỗng như Xóa sạch.
import { Hono } from 'hono';
import type { Context } from 'hono';
import { BETA_FLAG, BETA_GEMS_FLAG, BETA_SOURCE, checkLiveFlags } from '@nxt/core';
import type { AdminBetaGrantResponse, AdminBetaServerRow, AdminBetaServersResponse, AdminBetaView, BetaResetPreview } from '@nxt/core';
import { ApiError } from './errors';
import { readServers } from './admin-servers';
import { opsStub, opsWaitMs } from './admin-server-ops';
import { readServer } from '../servers/ops/wipe-plan';
import { betaSourceOf, readFlagsKey, readResetMark, resetPreview } from '../servers/ops/beta-reset';
import { LIVE_FLAGS_KEY } from '../admin/live-kv';
import { onlineBeta } from '@nxt/data';
import type { AppEnv, Env } from '../env';
import { writeAudit } from '../admin/audit';
import { putLiveFlags, readLiveConfig } from '../admin/live-kv';
import { bad, checkInt, checkText, jsonBody } from '../admin/validate';
import { playerExists } from '../purchases/grant';
import { betaConfigOf, resetBetaCache, serverFlagsKey } from '../objects/player-beta';
import { getServer } from '../servers/registry';

export const adminBetaRoutes = new Hono<AppEnv>();

const actor = (c: Context<AppEnv>) => c.var.adminEmail ?? 'unknown';
const PLAYER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const BETA_ADMIN_GRANT_PREFIX = 'beta:admin:';

async function countOrNull(db: D1Database, sql: string, ...args: unknown[]): Promise<number | null> {
  try {
    const row = await db.prepare(sql).bind(...args).first<{ n: number }>();
    return Number(row?.n ?? 0);
  } catch {
    return null;
  }
}

const SERVER_RE = /^[a-z0-9_]{1,16}$/;

/** Máy chủ của request admin (query server, PUT nhận thêm serverId trong thân). Rỗng là cờ chung. */
function serverOf(c: Context<AppEnv>, body?: Record<string, unknown>): string {
  const raw = c.req.query('server') ?? body?.['serverId'] ?? '';
  if (raw === '' || raw === null) return '';
  if (typeof raw !== 'string' || !SERVER_RE.test(raw)) bad('server sai');
  return raw as string;
}

/** Cờ riêng của máy chủ (KV srv:<id>:flags, đọc thẳng không cache). */
async function readServerFlags(env: Env, serverId: string): Promise<Record<string, unknown>> {
  const raw = await env.CONTENT.get(serverFlagsKey(serverId));
  if (!raw) return {};
  try {
    const r = checkLiveFlags(JSON.parse(raw));
    return r.ok ? r.value : {};
  } catch {
    return {};
  }
}

export async function betaView(env: Env, now = Date.now(), serverId = ''): Promise<AdminBetaView> {
  const { flags } = await readLiveConfig(env, false, now);
  if (serverId) {
    const [own, server] = await Promise.all([readServerFlags(env, serverId), getServer(env, serverId)]);
    const cfg = betaConfigOf(flags, own, server?.perks ?? {});
    const [welcomed, purchases] = await Promise.all([
      countOrNull(env.DB, 'SELECT COUNT(*) AS n FROM beta_welcome WHERE server_id = ?1', serverId),
      countOrNull(env.DB, 'SELECT COUNT(*) AS n FROM purchases WHERE source = ?1 AND server_id = ?2', BETA_SOURCE, serverId)
    ]);
    return { enabled: cfg.enabled, startGems: cfg.startGems, welcomed, purchases: purchases ?? 0, at: now };
  }
  const gems = flags[BETA_GEMS_FLAG];
  const [welcomed, purchases] = await Promise.all([
    countOrNull(env.DB, 'SELECT COUNT(*) AS n FROM beta_welcome'),
    countOrNull(env.DB, 'SELECT COUNT(*) AS n FROM purchases WHERE source = ?1', BETA_SOURCE)
  ]);
  return {
    enabled: flags[BETA_FLAG] === true,
    startGems: typeof gems === 'number' && Number.isInteger(gems) && gems >= 0 ? gems : onlineBeta.startGems,
    welcomed,
    purchases: purchases ?? 0,
    at: now
  };
}

adminBetaRoutes.get('/admin/beta', async c => c.json<AdminBetaView>(await betaView(c.env, Date.now(), serverOf(c))));

adminBetaRoutes.put('/admin/beta', async c => {
  const body = await jsonBody(c.req);
  if (typeof body['enabled'] !== 'boolean') bad('enabled phải là true hoặc false');
  const enabled = body['enabled'];
  const startGems = body['startGems'] === undefined ? undefined : checkInt(body['startGems'], 'startGems', 0, onlineBeta.maxGrantGems);
  const serverId = serverOf(c, body);
  if (serverId) {
    const own = await readServerFlags(c.env, serverId);
    const next = { ...own, [BETA_FLAG]: enabled, ...(startGems === undefined ? {} : { [BETA_GEMS_FLAG]: startGems }) };
    await c.env.CONTENT.put(serverFlagsKey(serverId), JSON.stringify(next));
    resetBetaCache();
    await writeAudit(c.env.DB, actor(c), 'beta_set', `beta:${serverId}`, {
      enabled,
      ...(startGems === undefined ? {} : { startGems }),
      before: { ...(own[BETA_FLAG] === undefined ? {} : { enabled: own[BETA_FLAG] }), ...(own[BETA_GEMS_FLAG] === undefined ? {} : { startGems: own[BETA_GEMS_FLAG] }) }
    }, { serverId });
    return c.json<AdminBetaView>(await betaView(c.env, Date.now(), serverId));
  }
  const { flags } = await readLiveConfig(c.env, false);
  const next = { ...flags, [BETA_FLAG]: enabled, ...(startGems === undefined ? {} : { [BETA_GEMS_FLAG]: startGems }) };
  await putLiveFlags(c.env, next);
  resetBetaCache();
  await writeAudit(c.env.DB, actor(c), 'beta_set', 'beta', {
    enabled,
    ...(startGems === undefined ? {} : { startGems }),
    before: { enabled: flags[BETA_FLAG] === true, ...(flags[BETA_GEMS_FLAG] === undefined ? {} : { startGems: flags[BETA_GEMS_FLAG] }) }
  });
  return c.json<AdminBetaView>(await betaView(c.env));
});

function checkPlayerIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) bad('playerIds phải là danh sách id');
  const ids = [...new Set((raw as unknown[]).map(x => (typeof x === 'string' ? x.trim() : x)))];
  if (ids.length < 1 || ids.length > onlineBeta.maxGrantPlayers) bad(`playerIds phải có từ 1 tới ${onlineBeta.maxGrantPlayers} người`);
  for (const id of ids) if (typeof id !== 'string' || !PLAYER_ID_RE.test(id)) bad(`Id người chơi sai: ${String(id)}`);
  return ids as string[];
}

adminBetaRoutes.post('/admin/beta/grant', async c => {
  const body = await jsonBody(c.req);
  const playerIds = checkPlayerIds(body['playerIds']);
  const gems = checkInt(body['gems'], 'gems', 1, onlineBeta.maxGrantGems);
  const note = checkText(body['note'], 'note', 200, false);
  const runId = `${Date.now().toString(36)}${crypto.randomUUID().slice(0, 8)}`;
  const grantId = BETA_ADMIN_GRANT_PREFIX + runId;
  const failed: AdminBetaGrantResponse['failed'] = [];
  let granted = 0;
  for (const playerId of playerIds) {
    try {
      if (!(await playerExists(c.env, playerId))) {
        failed.push({ playerId, error: 'Không có người chơi này' });
        continue;
      }
      const stub = c.env.PLAYER.get(c.env.PLAYER.idFromName(playerId));
      const res = await stub.system({ kind: 'system_grant', grantId, source: 'beta_admin', reward: [{ item: 'kimcuong', qty: gems }] });
      if (res.ok) granted++;
      else failed.push({ playerId, error: res.error });
    } catch (e) {
      failed.push({ playerId, error: e instanceof Error ? e.message : String(e) });
    }
  }
  await writeAudit(c.env.DB, actor(c), 'beta_grant', playerIds.length === 1 ? playerIds[0]! : `${playerIds.length} người`, {
    grantId,
    gems,
    playerIds,
    granted,
    ...(failed.length ? { failed } : {}),
    ...(note ? { note } : {})
  });
  return c.json<AdminBetaGrantResponse>({ granted, failed });
});

// Thu lại Beta theo máy chủ

async function countBy(db: D1Database, sql: string, ...args: unknown[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  try {
    const { results } = await db.prepare(sql).bind(...args).all<{ k: string; n: number }>();
    for (const r of results) out.set(r.k, Number(r.n) || 0);
  } catch {
    // bảng chưa có: mọi máy chủ 0
  }
  return out;
}

adminBetaRoutes.get('/admin/beta/servers', async c => {
  const env = c.env;
  const now = Date.now();
  const [flags, list, roles, welcomed, purchases] = await Promise.all([
    readFlagsKey(env, LIVE_FLAGS_KEY),
    readServers(env),
    countBy(env.DB, 'SELECT server_id AS k, COUNT(*) AS n FROM roles GROUP BY server_id'),
    countBy(env.DB, 'SELECT server_id AS k, COUNT(*) AS n FROM beta_welcome GROUP BY server_id'),
    countBy(env.DB, 'SELECT server_id AS k, COUNT(*) AS n FROM purchases WHERE source = ?1 GROUP BY server_id', BETA_SOURCE)
  ]);
  const servers: AdminBetaServerRow[] = [];
  for (const s of list) {
    if (s.status === 'closed') continue;
    const [own, mark] = await Promise.all([readFlagsKey(env, serverFlagsKey(s.id)), readResetMark(env, s.id)]);
    servers.push({
      id: s.id, name: s.name, status: s.status, worldId: s.worldId, enabled: betaConfigOf(flags, own, s.perks).enabled,
      source: betaSourceOf(flags, own, s.perks), roles: roles.get(s.id) ?? 0, welcomed: welcomed.get(s.id) ?? 0,
      betaPurchases: purchases.get(s.id) ?? 0, resetting: !!mark && s.status === 'wiping'
    });
  }
  return c.json<AdminBetaServersResponse>({ global: flags[BETA_FLAG] === true, servers, at: now });
});

/** Máy chủ của đường /admin/beta/:server/off và số xem trước. */
async function previewOf(c: Context<AppEnv>): Promise<BetaResetPreview> {
  const id = c.req.param('server') ?? '';
  if (!SERVER_RE.test(id)) bad('id máy chủ sai');
  const [row, rec] = await Promise.all([readServer(c.env.DB, id), readServers(c.env).then(l => l.find(s => s.id === id) ?? null)]);
  if (!row || !rec) throw new ApiError(404, 'Không có máy chủ này');
  const cur = (await opsStub(c.env).list()).current;
  const busy = cur && cur.state !== 'done' && cur.state !== 'failed' && cur.state !== 'leftovers'
    ? `Đang chạy việc nền ${cur.kind} máy chủ ${cur.serverId} (${cur.id}), chờ xong rồi làm`
    : '';
  return resetPreview(c.env, { server: { ...row, name: rec.name, perks: rec.perks }, busy });
}

adminBetaRoutes.get('/admin/beta/:server/off', async c => c.json<BetaResetPreview>(await previewOf(c)));

adminBetaRoutes.post('/admin/beta/:server/off', async c => {
  const id = c.req.param('server') ?? '';
  const b = await jsonBody(c.req);
  if (!SERVER_RE.test(id)) bad('id máy chủ sai');
  if (b['confirm'] !== id) bad(`Gõ lại đúng id máy chủ (${id}) vào confirm để xác nhận`);
  const drop = b['dropLogs'];
  if (drop !== undefined && typeof drop !== 'boolean') bad('dropLogs phải là true hoặc false');
  const dropLogs = drop === true;
  const p = await previewOf(c);
  if (!p.ok) throw new ApiError(409, p.blockers.join('; '));
  const res = await opsStub(c.env).start({
    kind: 'beta_reset', serverId: id, actor: actor(c), opts: { waitMs: opsWaitMs(c.env, b['waitMs']), dropLogs }
  });
  if (!res.ok) throw new ApiError(res.status, res.error);
  await writeAudit(c.env.DB, actor(c), 'beta_reset_start', id, {
    job: res.job.id, level: p.level, roles: p.roles, virtual: p.virtual, accounts: p.accounts, enabled: p.enabled, source: p.source, dropLogs
  }, { serverId: dropLogs ? '' : id });
  return c.json(res.job);
});
