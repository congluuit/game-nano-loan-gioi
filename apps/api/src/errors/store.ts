// Ghi và đọc nhóm lỗi client trên D1 (migrations/0013_client_errors.sql).
// Mỗi lô: gộp lỗi cùng dấu vân tay, mỗi nhóm một D1 batch (upsert nhóm, ghi người gặp, đếm người, thêm một mẫu, cắt mẫu cũ).
// Nhóm "fixed" mở lại khi lỗi tới từ build đã biết và khác fixed_build. Nhóm "ignored" giữ nguyên, chỉ đếm tiếp.
import type { AdminErrorGroup, AdminErrorSample, ErrorGroupStatus } from '@nxt/core';
import { ERROR_GROUP_STATUSES } from '@nxt/core';
import { onlineErrors } from '@nxt/data';
import { fingerprintOf } from './report';
import type { CleanReport } from './report';

const DAY = 86_400_000;

interface GroupRow {
  fingerprint: string;
  kind: string;
  message: string;
  stack: string;
  count: number;
  players: number;
  first_seen: number;
  last_seen: number;
  first_build: string;
  last_build: string;
  platforms: string;
  status: string;
  fixed_build: string;
  status_at: number;
}

const GROUP_COLS =
  'fingerprint, kind, message, stack, count, players, first_seen, last_seen, first_build, last_build, platforms, status, fixed_build, status_at';

export function toGroup(r: GroupRow): AdminErrorGroup {
  return {
    fingerprint: r.fingerprint,
    kind: r.kind as AdminErrorGroup['kind'],
    message: r.message,
    stack: r.stack,
    count: r.count,
    players: r.players,
    firstSeen: r.first_seen,
    lastSeen: r.last_seen,
    firstBuild: r.first_build,
    lastBuild: r.last_build,
    platforms: r.platforms ? r.platforms.split(',') : [],
    status: (ERROR_GROUP_STATUSES as readonly string[]).includes(r.status) ? (r.status as ErrorGroupStatus) : 'open',
    fixedBuild: r.fixed_build,
    statusAt: r.status_at
  };
}

interface Bucket { fp: string; first: CleanReport; last: CleanReport; count: number; platforms: Set<string> }

/** Ghi một lô đã kiểm. Trả số nhóm đã chạm. serverId: máy chủ của nhân vật (rỗng là chưa đăng nhập). */
export async function recordErrors(db: D1Database, player: string, reports: CleanReport[], now: number, serverId = ''): Promise<number> {
  const buckets = new Map<string, Bucket>();
  for (const r of reports) {
    const fp = await fingerprintOf(r.kind, r.message, r.stack);
    const b = buckets.get(fp);
    if (b) {
      b.count += r.count;
      if (r.at >= b.last.at) b.last = r;
      b.platforms.add(r.platform);
    } else {
      buckets.set(fp, { fp, first: r, last: r, count: r.count, platforms: new Set([r.platform]) });
    }
  }
  for (const b of buckets.values()) {
    const at = Math.min(now, b.last.at);
    const plats = [...b.platforms].sort();
    await db.batch([
      db.prepare(
        `INSERT INTO client_error_groups (fingerprint, kind, message, stack, count, players, first_seen, last_seen, first_build, last_build, platforms, status, fixed_build, status_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?6, ?7, ?7, ?8, 'open', '', 0)
         ON CONFLICT (fingerprint) DO UPDATE SET
           count = count + excluded.count,
           last_seen = max(last_seen, excluded.last_seen),
           last_build = CASE WHEN excluded.last_build <> '' THEN excluded.last_build ELSE last_build END,
           first_build = CASE WHEN first_build = '' THEN excluded.first_build ELSE first_build END,
           stack = CASE WHEN stack = '' THEN excluded.stack ELSE stack END,
           status = CASE WHEN status = 'fixed' AND excluded.last_build <> '' AND excluded.last_build <> fixed_build THEN 'open' ELSE status END,
           status_at = CASE WHEN status = 'fixed' AND excluded.last_build <> '' AND excluded.last_build <> fixed_build THEN ?9 ELSE status_at END`
      ).bind(b.fp, b.first.kind, b.first.message, b.first.stack, b.count, at, b.last.build, plats.join(','), now),
      // Thêm nền tảng mới vào danh sách (chuỗi phân cách dấu phẩy, ít giá trị nên so chuỗi được).
      ...plats.map(p =>
        db.prepare(
          `UPDATE client_error_groups SET platforms = CASE WHEN platforms = '' THEN ?2 ELSE platforms || ',' || ?2 END
           WHERE fingerprint = ?1 AND instr(',' || platforms || ',', ',' || ?2 || ',') = 0`
        ).bind(b.fp, p)
      ),
      db.prepare('INSERT OR IGNORE INTO client_error_players (fingerprint, player, server_id) VALUES (?1, ?2, ?3)').bind(b.fp, player, serverId),
      // changes() là số hàng câu ngay trước vừa chèn (0 khi người này đã có), cùng kết nối trong một batch.
      db.prepare('UPDATE client_error_groups SET players = players + changes() WHERE fingerprint = ?1').bind(b.fp),
      db.prepare(
        'INSERT INTO client_error_samples (fingerprint, at, player, build, platform, screen, message, stack, server_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)'
      ).bind(b.fp, at, player, b.last.build, b.last.platform, b.last.screen, b.last.message, b.last.stack, serverId),
      db.prepare(
        `DELETE FROM client_error_samples WHERE fingerprint = ?1 AND id NOT IN
           (SELECT id FROM client_error_samples WHERE fingerprint = ?1 ORDER BY id DESC LIMIT ?2)`
      ).bind(b.fp, onlineErrors.samplesPerGroup)
    ]);
  }
  return buckets.size;
}

export interface ListQuery { days: number; status: ErrorGroupStatus | 'all'; limit: number }

export async function listGroups(db: D1Database, q: ListQuery, now: number) {
  const since = now - q.days * DAY;
  const rows = q.status === 'all'
    ? await db.prepare(`SELECT ${GROUP_COLS} FROM client_error_groups WHERE last_seen >= ?1 ORDER BY count DESC, last_seen DESC LIMIT ?2`)
      .bind(since, q.limit).all<GroupRow>()
    : await db.prepare(`SELECT ${GROUP_COLS} FROM client_error_groups WHERE last_seen >= ?1 AND status = ?2 ORDER BY count DESC, last_seen DESC LIMIT ?3`)
      .bind(since, q.status, q.limit).all<GroupRow>();
  const counts = await db.prepare('SELECT status, count(*) AS n FROM client_error_groups WHERE last_seen >= ?1 GROUP BY status')
    .bind(since).all<{ status: string; n: number }>();
  const byStatus: Record<ErrorGroupStatus, number> = { open: 0, ignored: 0, fixed: 0 };
  for (const c of counts.results) if (c.status in byStatus) byStatus[c.status as ErrorGroupStatus] = c.n;
  return { groups: rows.results.map(toGroup), byStatus };
}

export async function getGroup(db: D1Database, fingerprint: string): Promise<AdminErrorGroup | null> {
  const r = await db.prepare(`SELECT ${GROUP_COLS} FROM client_error_groups WHERE fingerprint = ?1`).bind(fingerprint).first<GroupRow>();
  return r ? toGroup(r) : null;
}

export async function listSamples(db: D1Database, fingerprint: string): Promise<AdminErrorSample[]> {
  const { results } = await db.prepare(
    'SELECT id, at, player, build, platform, screen, message, stack FROM client_error_samples WHERE fingerprint = ?1 ORDER BY id DESC LIMIT ?2'
  ).bind(fingerprint, onlineErrors.samplesPerGroup).all<AdminErrorSample>();
  return results;
}

/** Đổi trạng thái. "fixed" ghi lại build gần nhất đang có lỗi để biết build nào là build mới. */
export async function setGroupStatus(db: D1Database, fingerprint: string, status: ErrorGroupStatus, now: number): Promise<AdminErrorGroup | null> {
  await db.prepare(
    `UPDATE client_error_groups SET status = ?2, status_at = ?3, fixed_build = CASE WHEN ?2 = 'fixed' THEN last_build ELSE '' END WHERE fingerprint = ?1`
  ).bind(fingerprint, status, now).run();
  return getGroup(db, fingerprint);
}

/** Cron: xóa nhóm lâu không gặp (kèm người và mẫu của nhóm) và mẫu quá cũ. */
export async function purgeClientErrors(db: D1Database, now: number): Promise<number> {
  const groupCut = now - onlineErrors.keepDays * DAY;
  const sampleCut = now - onlineErrors.sampleKeepDays * DAY;
  const res = await db.batch([
    db.prepare('DELETE FROM client_error_players WHERE fingerprint IN (SELECT fingerprint FROM client_error_groups WHERE last_seen < ?1)').bind(groupCut),
    db.prepare('DELETE FROM client_error_samples WHERE at < ?1 OR fingerprint IN (SELECT fingerprint FROM client_error_groups WHERE last_seen < ?2)').bind(sampleCut, groupCut),
    db.prepare('DELETE FROM client_error_groups WHERE last_seen < ?1').bind(groupCut)
  ]);
  return res.reduce((n, r) => n + (r.meta.changes ?? 0), 0);
}
