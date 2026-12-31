// Route Gộp máy chủ (hợp đồng ở @nxt/core net-server-ops.ts, runner ở servers/ops/merge.ts).
// Đã qua adminCors, requireAdmin ở index.ts (gắn trước adminRoutes và trước adminServersRoutes vì /admin/servers/:id của
// adminServersRoutes bắt POST /admin/servers/merge).
//   GET  /v1/admin/servers/merge-preview?from=&into=  -> MergePreview (kèm blocker "đang có việc nền khác")
//   POST /v1/admin/servers/merge  AdminServerMergeBody -> ServerOpJob
//        400 thân sai hay confirm khác fromId; chạy lại xem trước, có blockers thì 409 { error, blockers } (dev, staging với
//        ignoreBlockers thì cho qua); giao việc kind merge cho ServerOpsActor (409 khi đang có việc khác); audit server_merge
//        (serverId nguồn) sau khi giao được.
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AdminServerMergeBody, MergePreview } from '@nxt/core';
import type { AppEnv, Env } from '../env';
import { ApiError } from './errors';
import { writeAudit } from '../admin/audit';
import { bad, jsonBody } from '../admin/validate';
import { WORLD_ID_RE } from '../names';
import { mergePreview } from '../servers/ops/merge';
import { opsStub, opsWaitMs } from './admin-server-ops';

export const adminServerMergeRoutes = new Hono<AppEnv>();

const actor = (c: Context<AppEnv>) => c.var.adminEmail ?? 'unknown';

/** Xem trước kèm việc nền đang chạy (runner không tự hỏi ServerOpsActor vì chạy bên trong nó). */
async function previewWithOps(env: Env, fromId: string, intoId: string, now: number): Promise<MergePreview> {
  const p = await mergePreview(env, fromId, intoId, now);
  const cur = (await opsStub(env).list()).current;
  if (cur) {
    p.blockers.push(`Đang có việc nền ${cur.kind} máy chủ ${cur.serverId} (${cur.id})`);
    p.ok = false;
  }
  return p;
}

adminServerMergeRoutes.get('/admin/servers/merge-preview', async c => {
  const from = c.req.query('from') ?? '';
  const into = c.req.query('into') ?? '';
  return c.json(await previewWithOps(c.env, from, into, Date.now()));
});

adminServerMergeRoutes.post('/admin/servers/merge', async c => {
  const b = (await jsonBody(c.req)) as Partial<AdminServerMergeBody>;
  const fromId = typeof b.fromId === 'string' ? b.fromId.trim() : '';
  const intoId = typeof b.intoId === 'string' ? b.intoId.trim() : '';
  if (!WORLD_ID_RE.test(fromId) || !WORLD_ID_RE.test(intoId)) bad('fromId, intoId phải là id máy chủ (ví dụ s2, s1)');
  if (b.confirm !== fromId) bad(`Gõ lại đúng id máy chủ nguồn (${fromId}) vào ô xác nhận`);
  const now = Date.now();
  const preview = await previewWithOps(c.env, fromId, intoId, now);
  const ignore = c.env.ENV_NAME !== 'production' && b.ignoreBlockers === true;
  if (preview.blockers.length && !ignore) {
    return c.json({ error: `Chưa gộp được: ${preview.blockers.join('; ')}`, blockers: preview.blockers }, 409);
  }
  const res = await opsStub(c.env).start({
    kind: 'merge', serverId: fromId, intoId, actor: actor(c), opts: { waitMs: opsWaitMs(c.env, b.waitMs), ignoreBlockers: ignore }
  });
  if (!res.ok) throw new ApiError(res.status, res.error);
  await writeAudit(c.env.DB, actor(c), 'server_merge', fromId, {
    intoId, jobId: res.job.id, fromRoles: preview.fromRoles, intoRoles: preview.intoRoles, nameClashes: preview.nameClashes.length,
    guildClashes: preview.guildClashes.length, warnings: preview.warnings, ...(ignore && preview.blockers.length ? { ignoredBlockers: preview.blockers } : {})
  }, { now, serverId: fromId });
  return c.json(res.job);
});
