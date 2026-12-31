// Thư hàng loạt của admin (bảng admin_mail_jobs). Không cần Queue hay DO riêng:
//   - POST /v1/admin/mail tạo job (createMailJob) rồi chạy một nhịp trong waitUntil (stepMailJob, tối đa onlineAdmin.mailStepMs).
//   - Mỗi lần GET /v1/admin/mail/:jobId (trang admin hỏi định kỳ) chạy tiếp một nhịp trong waitUntil nếu job chưa xong.
//   - pumpMailJobs (cho cron gọi) chạy tiếp các job còn dở khi không ai mở trang.
// Mỗi nhịp lấy quyền chạy bằng lease_until (một tiến trình mỗi lúc), gửi từng lô onlineAdmin.mailBatch thư qua sendSystemMails,
// ghi con trỏ sau mỗi lô. Thư là system_mail với mailId `adm:<jobId>` nên chạy lại một lô (lease hết giữa chừng) không gửi trùng.
// Người nhận 'all' là mọi nhân vật của máy chủ server_id của job (thân AdminMailBody thêm serverId; rỗng là mọi nhân vật
// của mọi máy chủ), duyệt bảng roles theo role_id tăng dần (nhân vật tạo giữa chừng có id lớn hơn con trỏ thì cũng nhận). Người chơi
// ảo (v_) không nhận, như trước đây (họ không có dòng user). Danh sách playerIds là roleId, gửi đúng danh sách.
import { ALPHA_SERVER_ID } from '@nxt/core';
import type { AdminMailJob } from '@nxt/core';
import { onlineAdmin } from '@nxt/data';
import type { Env } from '../env';
import { sendSystemMails } from '../mail';
import type { SystemMail } from '../mail';
import { bad, checkInt, checkPlayerId, checkReward, checkText } from './validate';

interface JobRow {
  id: string;
  at: number;
  actor: string;
  mail: string;
  target: string;
  total: number;
  cursor: string;
  sent: number;
  dup: number;
  failed: number;
  errors: string;
  done: number;
  lease_until: number;
  /** Máy chủ của thư hàng loạt, rỗng là mọi máy chủ. */
  server_id: string;
}

const ERRORS_KEEP = 20;
/** Lease dài hơn một nhịp một chút để nhịp đang chạy không bị tiến trình khác giành. */
const leaseMs = () => onlineAdmin.mailStepMs + 15_000;

export interface MailContent {
  title: string;
  body: string;
  reward: SystemMail['reward'];
  expireDays?: number;
}

/** Kiểm phần thư (dùng chung cho cấp thưởng một người và thư hàng loạt). */
export function checkMailContent(raw: Record<string, unknown>): MailContent {
  const title = checkText(raw['title'], 'title', 60, true);
  const body = checkText(raw['body'], 'body', 500, false);
  const reward = checkReward(raw['reward']);
  const out: MailContent = { title, body, reward };
  if (raw['expireDays'] !== undefined) out.expireDays = checkInt(raw['expireDays'], 'expireDays', 1, 90);
  return out;
}

function toJob(r: JobRow): AdminMailJob {
  return {
    jobId: r.id, total: Number(r.total), sent: Number(r.sent), failed: Number(r.failed), done: !!r.done, at: Number(r.at),
    dup: Number(r.dup), errors: JSON.parse(r.errors || '[]') as AdminMailJob['errors']
  };
}

export async function getMailJob(db: D1Database, jobId: string): Promise<AdminMailJob | null> {
  const r = await db.prepare('SELECT * FROM admin_mail_jobs WHERE id = ?').bind(jobId).first<JobRow>();
  return r ? toJob(r) : null;
}

/** Id máy chủ của job (cùng khuôn WORLD_ID_RE ở names.ts), rỗng là mọi máy chủ. */
const SERVER_RE = /^[a-z0-9_]{1,16}$/;

/** Kiểm serverId của thân AdminMailBody (nhận cả `server`). Thiếu hay rỗng là mọi máy chủ. */
export function checkMailServer(raw: Record<string, unknown>): string {
  const v = raw['serverId'] ?? raw['server'];
  if (v === undefined || v === null || v === '') return '';
  if (typeof v !== 'string' || !SERVER_RE.test(v)) bad('serverId sai');
  return v as string;
}

/**
 * Nhân vật nhận thư 'all': mọi dòng roles, cộng tài khoản chưa có nhân vật nào trong roles (nhân vật cũ roleId = userId ở Alpha, ví dụ
 * tài khoản tạo sau migration 0020 bằng client cũ). Tham số ?1 là máy chủ (rỗng là mọi máy chủ). Bỏ người chơi ảo.
 */
const ALL_ROLES = `(SELECT role_id AS id, server_id AS sid FROM roles
  UNION SELECT u.id AS id, '${ALPHA_SERVER_ID}' AS sid FROM "user" u WHERE NOT EXISTS (SELECT 1 FROM roles r WHERE r.user_id = u.id))
  WHERE (?1 = '' OR sid = ?1) AND substr(id, 1, 2) <> 'v_'`;

/** Tạo job từ thân AdminMailBody. Trả id và số người nhận dự kiến. */
export async function createMailJob(db: D1Database, raw: Record<string, unknown>, actor: string, now = Date.now()): Promise<{ jobId: string; count: number }> {
  const mail = checkMailContent(raw);
  const serverId = checkMailServer(raw);
  const t = raw['target'];
  let target: string;
  let total: number;
  if (t === 'all') {
    target = 'all';
    const row = await db.prepare(`SELECT COUNT(*) AS n FROM ${ALL_ROLES}`).bind(serverId).first<{ n: number }>();
    total = Number(row?.n ?? 0);
  } else if (t && typeof t === 'object' && Array.isArray((t as { playerIds?: unknown }).playerIds)) {
    const ids = [...new Set(((t as { playerIds: unknown[] }).playerIds).map(checkPlayerId))];
    if (ids.length === 0) bad('Danh sách người nhận rỗng');
    if (ids.length > onlineAdmin.mailMaxTargets) bad(`Tối đa ${onlineAdmin.mailMaxTargets} người nhận mỗi lần`);
    target = JSON.stringify(ids);
    total = ids.length;
  } else {
    bad("target phải là 'all' hoặc { playerIds: [...] }");
  }
  const jobId = `m${now.toString(36)}${crypto.randomUUID().slice(0, 6)}`;
  await db.prepare('INSERT INTO admin_mail_jobs (id, at, actor, mail, target, total, done, server_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(jobId, now, actor, JSON.stringify(mail), target, total, total === 0 ? 1 : 0, serverId).run();
  return { jobId, count: total };
}

/** Lô người nhận kế tiếp từ con trỏ; next là con trỏ mới, rỗng là hết. */
async function nextRecipients(db: D1Database, job: JobRow, size: number): Promise<{ ids: string[]; next: string; end: boolean }> {
  if (job.target === 'all') {
    const { results } = await db.prepare(`SELECT id FROM ${ALL_ROLES} AND id > ?2 ORDER BY id LIMIT ?3`)
      .bind(job.server_id ?? '', job.cursor, size).all<{ id: string }>();
    const ids = results.map(r => r.id);
    return { ids, next: ids.at(-1) ?? job.cursor, end: ids.length < size };
  }
  const list = JSON.parse(job.target) as string[];
  const from = Number(job.cursor || 0);
  const ids = list.slice(from, from + size);
  return { ids, next: String(from + ids.length), end: from + ids.length >= list.length };
}

/**
 * Chạy job tối đa budgetMs. Không lấy được lease (nhịp khác đang chạy) hay job đã xong thì trả trạng thái hiện tại.
 * Lỗi giữa chừng để lease tự hết, nhịp sau chạy lại lô đó (system_mail chống trùng).
 */
export async function stepMailJob(env: Env, jobId: string, budgetMs = onlineAdmin.mailStepMs, now = Date.now): Promise<AdminMailJob | null> {
  const db = env.DB;
  const start = now();
  const lease = await db.prepare('UPDATE admin_mail_jobs SET lease_until = ? WHERE id = ? AND done = 0 AND lease_until < ?')
    .bind(start + leaseMs(), jobId, start).run();
  if (!lease.meta.changes) return getMailJob(db, jobId);
  let job = (await db.prepare('SELECT * FROM admin_mail_jobs WHERE id = ?').bind(jobId).first<JobRow>())!;
  const mail = JSON.parse(job.mail) as MailContent;
  const sys: SystemMail = { mailId: `adm:${job.id}`, source: 'admin', ...mail };
  const batch = Math.max(1, onlineAdmin.mailBatch);
  while (!job.done && now() - start < budgetMs) {
    const { ids, next, end } = await nextRecipients(db, job, batch);
    const rep = ids.length ? await sendSystemMails(env, ids.map(playerId => ({ playerId, mail: sys })), batch) : { sent: 0, dup: 0, failed: [] };
    const errors = [...(JSON.parse(job.errors || '[]') as unknown[]), ...rep.failed].slice(0, ERRORS_KEEP);
    job = {
      ...job, cursor: next, sent: job.sent + rep.sent, dup: job.dup + rep.dup, failed: job.failed + rep.failed.length,
      errors: JSON.stringify(errors), done: end ? 1 : 0
    };
    await db.prepare('UPDATE admin_mail_jobs SET cursor = ?, sent = ?, dup = ?, failed = ?, errors = ?, done = ? WHERE id = ?')
      .bind(job.cursor, job.sent, job.dup, job.failed, job.errors, job.done, job.id).run();
  }
  await db.prepare('UPDATE admin_mail_jobs SET lease_until = 0 WHERE id = ?').bind(jobId).run();
  return toJob(job);
}

/** Cron: chạy tiếp các job chưa xong (cũ trước), mỗi job một nhịp, tổng không quá budgetMs. Trả số job đã chạm tới. */
export async function pumpMailJobs(env: Env, budgetMs = onlineAdmin.mailStepMs): Promise<number> {
  const start = Date.now();
  const { results } = await env.DB.prepare('SELECT id FROM admin_mail_jobs WHERE done = 0 ORDER BY at LIMIT 10').all<{ id: string }>();
  let n = 0;
  for (const { id } of results) {
    const left = budgetMs - (Date.now() - start);
    if (left <= 0) break;
    await stepMailJob(env, id, left);
    n++;
  }
  return n;
}
