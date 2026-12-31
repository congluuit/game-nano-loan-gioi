// /v1/admin/errors*. Đã qua adminCors, requireAdmin ở index.ts. Hợp đồng ở @nxt/core
// net-errors.ts:
//   GET /admin/errors?days=7&status=open|ignored|fixed|all&limit=200  -> AdminErrorList (sắp theo số lần, giảm dần)
//       Server=<id> chỉ giữ nhóm lỗi có người chơi ở máy chủ đó (client_error_players.server_id, migration 0022);
//       số lần và số người của nhóm vẫn là tổng mọi máy chủ.
//   GET /admin/errors/:fingerprint                                    -> AdminErrorDetail
//   PUT /admin/errors/:fingerprint { status }                         -> AdminErrorGroup (ghi admin_audit)
import { Hono } from 'hono';
import { ERROR_GROUP_STATUSES } from '@nxt/core';
import type { AdminErrorDetail, AdminErrorList, ErrorGroupStatus } from '@nxt/core';
import type { AppEnv } from '../env';
import { writeAudit } from '../admin/audit';
import { getGroup, listGroups, listSamples, setGroupStatus } from '../errors/store';
import { errorJson } from './errors';
import { hasColumn, serverQuery } from '../admin/server-filter';

const FP_RE = /^[0-9a-f]{16}$/;

const isStatus = (v: unknown): v is ErrorGroupStatus => typeof v === 'string' && (ERROR_GROUP_STATUSES as readonly string[]).includes(v);

export const adminErrorRoutes = new Hono<AppEnv>();

adminErrorRoutes.get('/admin/errors', async c => {
  const days = Math.min(90, Math.max(1, Math.floor(Number(c.req.query('days') ?? 7)) || 7));
  const limit = Math.min(500, Math.max(1, Math.floor(Number(c.req.query('limit') ?? 200)) || 200));
  const s = c.req.query('status') ?? 'open';
  const status = s === 'all' ? 'all' : isStatus(s) ? s : null;
  if (!status) return errorJson(c, 400, 'status phải là open, ignored, fixed hoặc all');
  const server = serverQuery(c);
  const now = Date.now();
  if (server && (await hasColumn(c.env.DB, 'client_error_players', 'server_id'))) {
    const [all, counts] = await Promise.all([
      listGroups(c.env.DB, { days, status, limit: 500 }, now),
      c.env.DB.prepare(
        'SELECT status, count(*) AS n FROM client_error_groups WHERE last_seen >= ?1 AND fingerprint IN (SELECT fingerprint FROM client_error_players WHERE server_id = ?2) GROUP BY status'
      ).bind(now - days * 86_400_000, server).all<{ status: string; n: number }>()
    ]);
    const fps = new Set((await c.env.DB.prepare('SELECT DISTINCT fingerprint FROM client_error_players WHERE server_id = ?1').bind(server).all<{ fingerprint: string }>()).results.map(r => r.fingerprint));
    const byStatus: AdminErrorList['byStatus'] = { open: 0, ignored: 0, fixed: 0 };
    for (const r of counts.results) if (isStatus(r.status)) byStatus[r.status] = Number(r.n);
    const res: AdminErrorList = { groups: all.groups.filter(g => fps.has(g.fingerprint)).slice(0, limit), byStatus, days };
    return c.json(res);
  }
  const { groups, byStatus } = await listGroups(c.env.DB, { days, status, limit }, now);
  const res: AdminErrorList = { groups, byStatus, days };
  return c.json(res);
});

adminErrorRoutes.get('/admin/errors/:fingerprint', async c => {
  const fp = c.req.param('fingerprint');
  if (!FP_RE.test(fp)) return errorJson(c, 400, 'Dấu vân tay sai khuôn');
  const group = await getGroup(c.env.DB, fp);
  if (!group) return errorJson(c, 404, 'Không có nhóm lỗi này');
  const res: AdminErrorDetail = { group, samples: await listSamples(c.env.DB, fp) };
  return c.json(res);
});

adminErrorRoutes.put('/admin/errors/:fingerprint', async c => {
  const fp = c.req.param('fingerprint');
  if (!FP_RE.test(fp)) return errorJson(c, 400, 'Dấu vân tay sai khuôn');
  const body = await c.req.json<{ status?: unknown }>().catch(() => null);
  if (!body || !isStatus(body.status)) return errorJson(c, 400, 'status phải là open, ignored hoặc fixed');
  const group = await setGroupStatus(c.env.DB, fp, body.status, Date.now());
  if (!group) return errorJson(c, 404, 'Không có nhóm lỗi này');
  await writeAudit(c.env.DB, c.var.adminEmail ?? 'unknown', 'error_status', fp, { status: group.status, fixedBuild: group.fixedBuild, message: group.message });
  return c.json(group);
});
