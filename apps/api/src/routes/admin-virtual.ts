// /v1/admin/virtual* (route mỏng, logic ở virtual/**). Đã qua adminCors, requireAdmin ở index.ts (gắn trước
// adminRoutes). Hợp đồng ở @nxt/core net-virtual.ts. Mọi route gọi virtualBlocked trước: bị chặn thì 403 { error, code: 'virtual_off' }
// (GET danh sách vẫn trả 200 với allowed false để trang admin hiện lý do).
// POST nhận serverId (mặc định alpha; máy chủ lạ hay đã đóng thì 400), GET lọc ?server=<id>.
import { Hono } from 'hono';
import type { Context } from 'hono';
import { VIRTUAL_EVENT_POINTS_MAX } from '@nxt/core';
import type { AdminVirtualActionBody, AdminVirtualCreateBody, VirtualActionKind, VirtualConfig } from '@nxt/core';
import { virtualData } from '@nxt/data';
import type { AppEnv } from '../env';
import { writeAudit } from '../admin/audit';
import { bad, checkInt, jsonBody } from '../admin/validate';
import { virtualBlocked } from '../virtual/gate';
import { checkVirtualLeftovers, createVirtual, deleteVirtual, listVirtual } from '../virtual/players';
import type { CreateBodyServer } from '../virtual/players';
import { getServer } from '../servers/registry';
import { runVirtualAction } from '../virtual/social';
import { readVirtualConfig, writeVirtualConfig } from '../virtual/config';

export const adminVirtualRoutes = new Hono<AppEnv>();

const actor = (c: Context<AppEnv>) => c.var.adminEmail ?? 'unknown';
const ACTIONS: readonly VirtualActionKind[] = [
  'guild_join', 'guild_create', 'guild_leave', 'chat', 'set_defense', 'arena_fight', 'friend_invite', 'guild_war_signup',
  // Mùa 2 con-lai: người ảo đánh Boss Sự Kiện, cộng điểm sự kiện (công cụ thử dev, staging).
  'event_boss_fight', 'event_points'
];

function blocked(c: Context<AppEnv>): Response | null {
  const why = virtualBlocked(c.env);
  return why ? c.json({ error: why, code: 'virtual_off' }, 403) : null;
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const strList = (v: unknown, max: number): string[] | undefined =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, max) : undefined;

adminVirtualRoutes.get('/admin/virtual', async c => {
  const why = virtualBlocked(c.env);
  if (why) {
    return c.json({ allowed: false, reason: why, config: await readVirtualConfig(c.env), total: 0, rows: [], batches: [], guilds: [] });
  }
  return c.json(await listVirtual(c.env, { batch: str(c.req.query('batch')), q: str(c.req.query('q')), server: str(c.req.query('server')) }));
});

adminVirtualRoutes.get('/admin/virtual/check', async c => blocked(c) ?? c.json(await checkVirtualLeftovers(c.env, Date.now())));

adminVirtualRoutes.post('/admin/virtual', async c => {
  const stop = blocked(c);
  if (stop) return stop;
  const b = await jsonBody(c.req);
  const guildIds = strList(b['guildIds'], 50);
  const batch = str(b['batch']);
  // friendTo là mã hay id người chơi thật, cả lô gửi lời mời kết bạn tới người đó.
  const friendTo = str(b['friendTo'])?.slice(0, 64);
  const serverId = str(b['serverId']);
  if (serverId) {
    const srv = /^[a-z0-9_]{1,16}$/.test(serverId) ? await getServer(c.env, serverId) : null;
    if (!srv || srv.status === 'closed' || srv.status === 'wiping' || srv.status === 'merged') bad(`Không có máy chủ ${serverId} hoặc máy chủ đã đóng`);
  }
  const body: AdminVirtualCreateBody & CreateBodyServer = {
    count: checkInt(b['count'], 'count', 1, virtualData.maxBatch),
    ...(b['day'] !== undefined ? { day: checkInt(b['day'], 'day', 1, 365) } : {}),
    ...(Array.isArray(b['days']) ? { days: b['days'].slice(0, 20).map(d => checkInt(d, 'days', 1, 365)) } : {}),
    ...(b['stage'] !== undefined ? { stage: checkInt(b['stage'], 'stage', 1, 100_000) } : {}),
    ...(b['guilds'] !== undefined ? { guilds: checkInt(b['guilds'], 'guilds', 0, 50) } : {}),
    ...(guildIds ? { guildIds } : {}),
    ...(batch ? { batch } : {}),
    ...(friendTo ? { friendTo } : {}),
    ...(serverId ? { serverId } : {})
  };
  if (body.batch && !/^[a-z0-9]{1,12}$/.test(body.batch)) bad('batch chỉ gồm chữ thường, số, 1 đến 12 ký tự');
  const res = await createVirtual(c.env, body, Date.now());
  await writeAudit(c.env.DB, actor(c), 'virtual_create', res.batch, { body, created: res.created.length, failed: res.failed.length });
  return c.json(res);
});

adminVirtualRoutes.post('/admin/virtual/action', async c => {
  const stop = blocked(c);
  if (stop) return stop;
  const b = await jsonBody(c.req);
  const action = b['action'] as VirtualActionKind;
  if (!ACTIONS.includes(action)) bad('action không hợp lệ');
  const t = (b['target'] ?? {}) as Record<string, unknown>;
  const ids = strList(t['ids'], virtualData.maxTotal);
  const batch = str(t['batch']);
  const target = { ...(ids ? { ids } : {}), ...(batch ? { batch } : {}), ...(t['all'] === true ? { all: true } : {}) };
  if (!target.ids?.length && !target.batch && !target.all) bad('target cần ids, batch hoặc all');
  const opt = (k: string) => (str(b[k]) ? { [k]: str(b[k])! } : {});
  const body: AdminVirtualActionBody = {
    action, target,
    ...opt('guildId'), ...opt('guildName'), ...opt('text'), ...opt('topic'), ...opt('toPlayerId'), ...opt('event'),
    ...(b['count'] !== undefined ? { count: checkInt(b['count'], 'count', 1, 10) } : {}),
    ...(b['points'] !== undefined ? { points: checkInt(b['points'], 'points', 1, VIRTUAL_EVENT_POINTS_MAX) } : {})
  };
  if (action === 'event_points' && (!body.event || body.points === undefined)) bad('event_points cần event và points');
  const res = await runVirtualAction(c.env, body, Date.now());
  await writeAudit(c.env.DB, actor(c), 'virtual_action', action, { body, done: res.done, failed: res.failed.length });
  return c.json(res);
});

adminVirtualRoutes.put('/admin/virtual/config', async c => {
  const stop = blocked(c);
  if (stop) return stop;
  const b = await jsonBody(c.req);
  if (typeof b['enabled'] !== 'boolean') bad('enabled phải là true hoặc false');
  const cfg: VirtualConfig = {
    enabled: b['enabled'] as boolean,
    chatPerHour: checkInt(b['chatPerHour'], 'chatPerHour', 0, 120),
    arenaPerDay: checkInt(b['arenaPerDay'], 'arenaPerDay', 0, 10)
  };
  await writeVirtualConfig(c.env, cfg);
  await writeAudit(c.env.DB, actor(c), 'virtual_config', 'virtual', cfg);
  return c.json(cfg);
});

adminVirtualRoutes.delete('/admin/virtual', async c => {
  const stop = blocked(c);
  if (stop) return stop;
  const q = { batch: str(c.req.query('batch')), id: str(c.req.query('id')) };
  const res = await deleteVirtual(c.env, q, Date.now());
  await writeAudit(c.env.DB, actor(c), 'virtual_delete', q.id ?? q.batch ?? 'all', { deleted: res.deleted, failed: res.failed.length });
  return c.json(res);
});
