// Route Xóa sạch, Dò rác, Đóng máy chủ (hợp đồng ở @nxt/core net-server-ops.ts, 10.3).
// Đã qua adminCors, requireAdmin ở index.ts (gắn trước adminServersRoutes vì POST /admin/servers/:id bắt mọi đường con).
//   POST /v1/admin/servers/:id/wipe   AdminServerWipeBody  -> ServerOpJob
//        400 confirm khác id; 404 không có máy chủ; 409 máy chủ closed, cụm còn máy chủ khác chưa closed dùng chung (ví dụ S2 đã gộp
//        vào S1 thì xóa S1 bị chặn tới khi S2 xử lý xong), hay ServerOpsActor đang chạy việc khác. Máy chủ merged (đã gộp đi) xóa ở
//        mức nhân vật, không đụng dữ liệu cụm. Máy chủ đang wiping được giao lại (chạy lại từ đầu, phần đã xong làm lại vô hại).
//        Ghi một dòng audit hệ thống (server_id rỗng) server_wipe_start; xong việc runner ghi server_wipe.
//   POST /v1/admin/servers/:id/check  AdminServerCheckBody -> ServerOpJob    Dò rác riêng, không xóa gì. 404, 409 như trên.
//   POST /v1/admin/servers/:id/close  AdminServerCloseBody -> AdminServerRow
//        400 confirm sai; 404; 409 đã closed, còn nhân vật (roles), là cụm của máy chủ khác chưa closed, hay đang có việc nền với
//        máy chủ này. Đặt closed, bỏ Gợi ý, ghi KV servers, audit server_close (dòng hệ thống: log theo máy chủ bị xóa khi xóa sạch).
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AdminServerRow } from '@nxt/core';
import type { AppEnv } from '../env';
import { ApiError } from './errors';
import { writeAudit } from '../admin/audit';
import { bad, jsonBody } from '../admin/validate';
import { WORLD_ID_RE } from '../names';
import { readServers, serverStats, writeSnapshot } from './admin-servers';
import { opsStub, opsWaitMs } from './admin-server-ops';
import { readServer, sharingServers } from '../servers/ops/wipe-plan';
import type { ServerRow } from '../servers/ops/wipe-plan';

export const adminServerWipeRoutes = new Hono<AppEnv>();

type C = Context<AppEnv>;

const actor = (c: C) => c.var.adminEmail ?? 'unknown';

function idParam(c: C): string {
  const id = c.req.param('id') ?? '';
  if (!WORLD_ID_RE.test(id)) bad('id máy chủ sai');
  return id;
}

function checkConfirm(b: Record<string, unknown>, id: string): void {
  if (b['confirm'] !== id) bad(`Gõ lại đúng id máy chủ (${id}) vào confirm để xác nhận`);
}

async function mustServer(c: C, id: string): Promise<ServerRow> {
  const s = await readServer(c.env.DB, id);
  if (!s) throw new ApiError(404, 'Không có máy chủ này');
  return s;
}

/** Máy chủ khác chưa closed còn dùng cụm của máy chủ này (chặn xóa mức cụm và Đóng). Máy chủ đã gộp đi thì không xét. */
async function sharedBlock(c: C, s: ServerRow): Promise<string | null> {
  if (s.merged_into) return null;
  const others = await sharingServers(c.env.DB, s.id, s.world_id);
  return others.length
    ? `Cụm của máy chủ ${s.id} còn máy chủ ${others.join(', ')} chưa đóng (đã gộp vào), xử lý các máy chủ đó trước`
    : null;
}

adminServerWipeRoutes.post('/admin/servers/:id/wipe', async c => {
  const id = idParam(c);
  const b = await jsonBody(c.req);
  checkConfirm(b, id);
  const del = b['deleteOrphanAccounts'];
  if (del !== undefined && typeof del !== 'boolean') bad('deleteOrphanAccounts phải là true hoặc false');
  const s = await mustServer(c, id);
  if (s.status === 'closed') throw new ApiError(409, `Máy chủ ${id} đã đóng`);
  const block = await sharedBlock(c, s);
  if (block) throw new ApiError(409, block);
  const level = s.merged_into ? 'roles' : 'world';
  const res = await opsStub(c.env).start({
    kind: 'wipe', serverId: id, actor: actor(c),
    opts: { waitMs: opsWaitMs(c.env, b['waitMs']), deleteOrphanAccounts: del === true }
  });
  if (!res.ok) throw new ApiError(res.status, res.error);
  await writeAudit(c.env.DB, actor(c), 'server_wipe_start', id, { level, deleteOrphanAccounts: del === true, job: res.job.id }, { serverId: '' });
  return c.json(res.job);
});

adminServerWipeRoutes.post('/admin/servers/:id/check', async c => {
  const id = idParam(c);
  const b = await jsonBody(c.req);
  await mustServer(c, id);
  const res = await opsStub(c.env).start({ kind: 'check', serverId: id, actor: actor(c), opts: { waitMs: opsWaitMs(c.env, b['waitMs']) } });
  if (!res.ok) throw new ApiError(res.status, res.error);
  return c.json(res.job);
});

adminServerWipeRoutes.post('/admin/servers/:id/close', async c => {
  const id = idParam(c);
  const b = await jsonBody(c.req);
  checkConfirm(b, id);
  const s = await mustServer(c, id);
  if (s.status === 'closed') throw new ApiError(409, `Máy chủ ${id} đã đóng`);
  const roles = Number((await c.env.DB.prepare('SELECT COUNT(*) AS n FROM roles WHERE server_id = ?1').bind(id).first<{ n: number }>())?.n ?? 0);
  if (roles > 0) throw new ApiError(409, `Máy chủ ${id} còn ${roles} nhân vật, gộp đi hoặc xóa sạch trước`);
  const block = await sharedBlock(c, s);
  if (block) throw new ApiError(409, block);
  const cur = (await opsStub(c.env).list()).current;
  if (cur && (cur.serverId === id || cur.intoId === id)) throw new ApiError(409, `Đang chạy việc ${cur.kind} với máy chủ ${id} (${cur.id})`);
  const now = Date.now();
  await c.env.DB.prepare("UPDATE servers SET status = 'closed', recommended = 0, role_count = 0, updated_at = ?2 WHERE id = ?1").bind(id, now).run();
  await writeSnapshot(c.env);
  await writeAudit(c.env.DB, actor(c), 'server_close', id, { from: s.status }, { now, serverId: '' });
  const rec = (await readServers(c.env)).find(x => x.id === id);
  if (!rec) throw new ApiError(404, 'Không có máy chủ này');
  const st = (await serverStats(c.env)).get(id);
  const row: AdminServerRow = { ...rec, active1d: st?.active1d ?? 0, active7d: st?.active7d ?? 0, payers: st?.payers ?? 0 };
  return c.json(row);
});
