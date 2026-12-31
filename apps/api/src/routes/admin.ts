// Route admin /v1/admin/*. Hợp đồng ở @nxt/core net-admin.ts.
// index.ts đã gắn adminCors, requireAdmin trước (c.var.adminEmail là người thao tác). Mỗi thao tác ghi admin_audit
// (migrations/0005_admin.sql, admin/audit.ts). Logic nằm ở admin/**, file này chỉ đọc thân, gọi và ghi nhật ký.
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AdminMailJob } from '@nxt/core';
import type { AppEnv } from '../env';
import { ApiError } from './errors';
import { sendSystemMail } from '../mail';
import { clearAudit, listAudit, writeAudit } from '../admin/audit';
import { setBan } from '../admin/bans';
import { activateContent, listContent } from '../admin/content';
import { createGiftcodes, disableGiftcode, listGiftcodes } from '../admin/giftcodes';
import {
  eventArtKeys, postLiveReview, putLiveDefs, putLiveEvents, putLiveFlags, putLivePatch, putLiveRelease, putLiveSeasons, putLiveWeekly,
  readLiveConfig, resetLiveEvents, upcomingLiveItems
} from '../admin/live-kv';
import { checkDevCmd, runDevCmd } from '../admin/dev';
import { adminDeletePlayer } from '../admin/delete-player';
import { removeIds } from '../virtual/players';
import { isVirtualId } from '@nxt/core';
import { checkMailContent, createMailJob, getMailJob, stepMailJob } from '../admin/mail-jobs';
import { ownerOf, playerDetail, playerExists, searchPlayers } from '../admin/players';
import { bad, checkPlayerId, checkText, jsonBody } from '../admin/validate';
import { serverQuery } from '../admin/server-filter';
import { roleServer } from '../servers/registry';

export const adminRoutes = new Hono<AppEnv>();

const actor = (c: Context<AppEnv>) => c.var.adminEmail ?? 'unknown';
/** serverId: máy chủ của thao tác (admin_audit.server_id), rỗng là việc chung. */
const audit = (c: Context<AppEnv>, action: string, target: string, detail: unknown, serverId = '') =>
  writeAudit(c.env.DB, actor(c), action, target, detail, { serverId });
/** Máy chủ của nhân vật (playerId là roleId) để ghi nhật ký. */
const serverOf = async (c: Context<AppEnv>, id: string) => (await roleServer(c.env, id)).serverId;

/** Chạy việc nền sau khi trả lời (job thư). Không có executionCtx (test gọi app.request) thì chạy luôn. */
function background(c: Context<AppEnv>, p: Promise<unknown>): void {
  const run = p.catch(e => console.error('admin: việc nền lỗi', e));
  try {
    c.executionCtx.waitUntil(run);
  } catch {
    /* không có executionCtx: promise vẫn chạy */
  }
}

adminRoutes.get('/admin/me', c => c.json({ email: actor(c) }));

// Người chơi

adminRoutes.get('/admin/players', async c => c.json({ players: await searchPlayers(c.env, c.req.query('q') ?? '', serverQuery(c)) }));

adminRoutes.get('/admin/players/:id', async c => {
  const detail = await playerDetail(c.env, checkPlayerId(c.req.param('id')));
  if (!detail) throw new ApiError(404, 'Không có người chơi này');
  return c.json(detail);
});

adminRoutes.post('/admin/players/:id/grant', async c => {
  const id = checkPlayerId(c.req.param('id'));
  const mail = checkMailContent(await jsonBody(c.req));
  if (!(await playerExists(c.env, id))) throw new ApiError(404, 'Không có người chơi này');
  const mailId = `grant:${Date.now().toString(36)}${crypto.randomUUID().slice(0, 8)}`;
  const out = await sendSystemMail(c.env, id, { mailId, source: 'admin', ...mail });
  if (typeof out === 'object') throw new ApiError(502, `Gửi thư lỗi: ${out.error}`);
  await audit(c, 'grant', id, { mailId, ...mail }, await serverOf(c, id));
  return c.json({ ok: true as const });
});

adminRoutes.post('/admin/players/:id/ban', async c => {
  const id = checkPlayerId(c.req.param('id'));
  const body = await jsonBody(c.req);
  if (typeof body['banned'] !== 'boolean') bad('banned phải là true hoặc false');
  const banned = body['banned'];
  const reason = checkText(body['reason'], 'reason', 200, banned);
  if (!(await playerExists(c.env, id))) throw new ApiError(404, 'Không có người chơi này');
  // Khóa tài khoản sở hữu nhân vật (roles.user_id), middleware/ban.ts kiểm cả id tài khoản và id nhân vật. Mở khóa gỡ cả
  // hai mức.
  const owner = await ownerOf(c.env, id);
  await setBan(c.env.DB, owner, banned ? { reason, at: Date.now(), by: actor(c) } : null);
  if (owner !== id && !banned) await setBan(c.env.DB, id, null);
  await audit(c, banned ? 'ban' : 'unban', id, { reason, ...(owner !== id ? { account: owner } : {}) }, await serverOf(c, id));
  const detail = await playerDetail(c.env, id);
  if (!detail) throw new ApiError(404, 'Không có người chơi này');
  return c.json(detail);
});

// Xóa ngay tài khoản (dọn tài khoản test). Thân { confirm: <id>, reason }: confirm phải đúng id để tránh bấm nhầm. Chạy cả
// production. Sau khi xóa, thiết bị cũ còn token khách sẽ nhận 401 và tạo tài khoản khách mới.
adminRoutes.post('/admin/players/:id/delete', async c => {
  const id = checkPlayerId(c.req.param('id'));
  const body = await jsonBody(c.req);
  if (body['confirm'] !== id) bad('confirm phải đúng id người chơi');
  const reason = checkText(body['reason'], 'reason', 200, false);
  if (!(await playerExists(c.env, id))) throw new ApiError(404, 'Không có người chơi này');
  const before = await playerDetail(c.env, id);
  const srv = await serverOf(c, id);
  // Người ảo xóa bằng đường của virtual/players.ts (dọn cả bảng xếp hạng, virtual_players, bang ảo).
  if (isVirtualId(id)) {
    const v = await removeIds(c.env, [id], Date.now());
    await audit(c, 'delete_player', id, { reason, name: before?.row.name ?? '', virtual: true, failed: v.failed }, srv);
    return c.json({ ok: true as const, hadUser: false, wasGuest: false, providers: [], guild: '', guildError: v.failed[0]?.error ?? '' });
  }
  const res = await adminDeletePlayer(c.env, id);
  await audit(c, 'delete_player', id, {
    reason, name: before?.row.name ?? '', stage: before?.row.stage ?? 0, wasGuest: res.wasGuest, providers: res.providers,
    guild: res.guild, guildError: res.guildError || undefined
  }, srv);
  return c.json({ ok: true as const, ...res });
});

adminRoutes.post('/admin/players/:id/dev', async c => {
  const id = checkPlayerId(c.req.param('id'));
  if (c.env.ENV_NAME === 'production') throw new ApiError(403, 'Cheat thử chỉ chạy ở dev và staging');
  const cmd = checkDevCmd((await jsonBody(c.req))['cmd']);
  if (!(await playerExists(c.env, id))) throw new ApiError(404, 'Không có người chơi này');
  const res = await runDevCmd(c.env, id, cmd);
  await audit(c, 'dev_cmd', id, res.ok ? { cmd } : { cmd, error: res.error }, await serverOf(c, id));
  if (!res.ok) throw new ApiError(400, res.error);
  const detail = await playerDetail(c.env, id);
  if (!detail) throw new ApiError(404, 'Không có người chơi này');
  return c.json(detail);
});

// Thư hàng loạt

adminRoutes.post('/admin/mail', async c => {
  const body = await jsonBody(c.req);
  const job = await createMailJob(c.env.DB, body, actor(c));
  const mailServer = typeof body['serverId'] === 'string' ? body['serverId'] : '';
  await audit(c, 'mail', job.jobId, { target: body['target'] === 'all' ? 'all' : job.count, title: body['title'], reward: body['reward'] }, mailServer);
  background(c, stepMailJob(c.env, job.jobId));
  return c.json(job);
});

adminRoutes.get('/admin/mail/:jobId', async c => {
  const job: AdminMailJob | null = await getMailJob(c.env.DB, c.req.param('jobId'));
  if (!job) throw new ApiError(404, 'Không có job thư này');
  if (!job.done) background(c, stepMailJob(c.env, job.jobId));
  return c.json(job);
});

// Mã quà

adminRoutes.get('/admin/giftcodes', async c => c.json({ codes: await listGiftcodes(c.env.DB, 500, serverQuery(c)) }));

adminRoutes.post('/admin/giftcodes', async c => {
  const codes = await createGiftcodes(c.env.DB, await jsonBody(c.req), actor(c));
  const first = codes[0]!;
  await audit(c, 'giftcode_create', codes.length === 1 ? first.code : `${codes.length} mã`, {
    codes: codes.slice(0, 20).map(x => x.code), reward: first.reward, maxUses: first.maxUses, expiresAt: first.expiresAt
  }, first.serverId ?? '');
  return c.json({ codes });
});

adminRoutes.post('/admin/giftcodes/:code/disable', async c => {
  const code = c.req.param('code').toUpperCase();
  const gc = await disableGiftcode(c.env.DB, code);
  if (!gc) throw new ApiError(404, 'Không có mã này');
  await audit(c, 'giftcode_disable', code, {});
  return c.json(gc);
});

// Live-ops

adminRoutes.get('/admin/live', async c => c.json(await readLiveConfig(c.env, false)));

adminRoutes.put('/admin/live/events', async c => {
  const value = await putLiveEvents(c.env, await jsonBody(c.req));
  await audit(c, 'live_events', value.until ? `${value.week} tới ${value.until}` : value.week, value.events);
  return c.json(await readLiveConfig(c.env, false));
});

adminRoutes.post('/admin/live/events/reset', async c => {
  await resetLiveEvents(c.env);
  await audit(c, 'live_events_reset', '', {});
  return c.json(await readLiveConfig(c.env, false));
});

// Đè lịch Banner Tuần, tắt sự kiện tuần theo tuần (thân LiveWeeklyBody, kiểm ở admin/live-kv.ts putLiveWeekly).
adminRoutes.put('/admin/live/weekly', async c => {
  const body = await jsonBody(c.req);
  const { changed } = await putLiveWeekly(c.env, body);
  await audit(c, 'live_weekly', changed.join(', ').slice(0, 200), body);
  return c.json(await readLiveConfig(c.env, false));
});

// Đè chủ đề mùa nội dung, tắt bản lễ (thân LiveSeasonsBody, kiểm ở admin/live-kv.ts putLiveSeasons).
adminRoutes.put('/admin/live/seasons', async c => {
  const body = await jsonBody(c.req);
  const { changed } = await putLiveSeasons(c.env, body);
  await audit(c, 'live_seasons', changed.join(', ').slice(0, 200), body);
  return c.json(await readLiveConfig(c.env, false));
});

// Sự kiện admin tạo (thân LiveDefsBody, kiểm ở admin/live-kv.ts putLiveDefs bằng validateLiveDefs của core). Lỗi dữ liệu
// thì 400 { error, errors } (errors là từng lỗi validateLiveDefs trả), không ghi. GET trả { defs } đang lưu.
adminRoutes.get('/admin/live/defs', async c => {
  const live = await readLiveConfig(c.env, false);
  return c.json({ defs: live.events?.defs ?? [] });
});

adminRoutes.put('/admin/live/defs', async c => {
  const body = await jsonBody(c.req);
  const r = await putLiveDefs(c.env, body, Date.now(), await eventArtKeys(c.env));
  if (!r.ok) return c.json({ error: `Sự kiện admin tạo có ${r.errors.length} lỗi: ${r.errors.slice(0, 3).join('; ')}`, errors: r.errors }, 400);
  await audit(c, 'live_defs', r.defs.map(d => d.id).join(', ').slice(0, 200), { defs: r.defs });
  return c.json(await readLiveConfig(c.env, false));
});

// Đè ngày ra mắt nội dung hẹn giờ (thân LiveReleaseBody), sửa thưởng lượt sắp chạy (LivePatchBody;
// lượt đã bắt đầu thì 400; validateLivePatch báo lỗi thì 400 { error, errors }), đánh dấu đã soát (LiveReviewBody), danh sách tự chạy
// days ngày tới (upcomingLive của core). Việc chung mọi máy chủ như các route live khác.
adminRoutes.put('/admin/live/release', async c => {
  const body = await jsonBody(c.req);
  const { changed } = await putLiveRelease(c.env, body);
  await audit(c, 'live_release', changed.join(', ').slice(0, 200), body);
  return c.json(await readLiveConfig(c.env, false));
});

adminRoutes.put('/admin/live/patches', async c => {
  const body = await jsonBody(c.req);
  const r = await putLivePatch(c.env, body);
  if (!r.ok) return c.json({ error: `Sửa thưởng có ${r.errors.length} lỗi: ${r.errors.slice(0, 3).join('; ')}`, errors: r.errors }, 400);
  await audit(c, 'live_patch', String(body['run']), { patch: body['patch'], startAt: r.startAt });
  return c.json(await readLiveConfig(c.env, false));
});

adminRoutes.post('/admin/live/review', async c => {
  const { key } = await postLiveReview(c.env, await jsonBody(c.req), actor(c));
  await audit(c, 'live_review', key, {});
  return c.json(await readLiveConfig(c.env, false));
});

adminRoutes.get('/admin/live/upcoming', async c => c.json(await upcomingLiveItems(c.env, c.req.query('days'))));

adminRoutes.put('/admin/live/flags', async c => {
  const flags = await putLiveFlags(c.env, await jsonBody(c.req));
  await audit(c, 'live_flags', '', flags);
  return c.json(await readLiveConfig(c.env, false));
});

// Nội dung

adminRoutes.get('/admin/content', async c => c.json(await listContent(c.env)));

adminRoutes.post('/admin/content/activate', async c => {
  const version = checkText((await jsonBody(c.req))['version'], 'version', 64, true);
  const r = await activateContent(c.env, version);
  if (!r) throw new ApiError(404, `Không có bundle nội dung ${version} trong KV`);
  await audit(c, 'content_activate', version, { previous: r.previous });
  return c.json({ active: r.active });
});

// Nhật ký

adminRoutes.get('/admin/audit', async c => {
  const rows = await listAudit(c.env.DB, Number(c.req.query('limit') ?? 100), c.req.query('action') || undefined, serverQuery(c));
  return c.json({ rows });
});

// Chỉ quản trị viên cấp cao (middleware/admin.ts requireSuper); production chỉ xóa dòng cũ hơn AUDIT_KEEP_DAYS ngày.
const AUDIT_KEEP_DAYS = 90;

adminRoutes.delete('/admin/audit', async c => {
  const keepDays = c.env.ENV_NAME === 'production' ? AUDIT_KEEP_DAYS : 0;
  const deleted = await clearAudit(c.env.DB, keepDays ? Date.now() - keepDays * 86_400_000 : 0);
  await audit(c, 'audit_clear', '', { deleted, ...(keepDays ? { keepDays } : {}) });
  return c.json({ deleted, ...(keepDays ? { keepDays } : {}) });
});

adminRoutes.all('/admin/*', c => {
  throw new ApiError(404, `Không có route admin ${c.req.method} ${c.req.path}`);
});
