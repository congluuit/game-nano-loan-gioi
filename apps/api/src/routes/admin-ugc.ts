// /v1/admin/ugc*. Đã qua adminCors, requireAdmin ở index.ts. server=<id> chọn cụm của máy chủ đó, bỏ trống là Alpha.
//   GET  /admin/ugc                  -> AdminUgc: Đề Tuyển của tuần gần nhất và đề đang ẩn, kèm lời giải mẫu
//   POST /admin/ugc/:id { action }   -> AdminUgc sau khi làm (ghi admin_audit)
//        publish: công bố ngay đề đang chờ và trả thưởng; drop: loại khỏi Đề Tuyển (chưa công bố) rồi đôn đề kế;
//        hide: ẩn đề; show: mở lại đề, bỏ các báo xấu cũ
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Slot, UgcSnap } from '@nxt/core';
import type { AppEnv } from '../env';
import { writeAudit } from '../admin/audit';
import { serverQuery } from '../admin/server-filter';
import { worldOfServer } from '../servers/registry';
import { lineupOf } from '../ugc/store';
import type { PuzzleRow } from '../ugc/store';
import { fillPicks, payPicks, publishPicks } from '../ugc/weekly';
import { errorJson } from './errors';

export interface AdminUgcRow {
  id: string;
  title: [string, string];
  ownerId: string;
  owner: string;
  at: number;
  defense: Slot[];
  basket: string[];
  solution: Slot[];
  state: string;
  players: number;
  solves: number;
  raters: number;
  fun: number;
  hard: number;
  reports: number;
  reasons: Record<string, number>;
  pick?: { week: string; rank: number; state: string; paid: boolean };
}
export interface AdminUgc { picks: AdminUgcRow[]; hidden: AdminUgcRow[] }

type Row = PuzzleRow & { name: string | null; week?: string; rank?: number; pick_state?: string; paid?: number; reasons: string | null };

const avg = (sum: number, n: number) => (n ? Math.round((sum / n) * 10) / 10 : 0);

const toRow = (r: Row): AdminUgcRow => ({
  id: r.id, title: [r.title_a, r.title_b], ownerId: r.owner_id, owner: r.name ?? '', at: r.created_at,
  ...lineupOf(JSON.parse(r.data) as UgcSnap), solution: JSON.parse(r.solution) as Slot[],
  state: r.state, players: r.players, solves: r.solves, raters: r.raters, fun: avg(r.fun_sum, r.raters), hard: avg(r.hard_sum, r.raters),
  reports: r.reports, reasons: r.reasons ? (JSON.parse(r.reasons) as Record<string, number>) : {},
  ...(r.week ? { pick: { week: r.week, rank: r.rank ?? 0, state: r.pick_state ?? '', paid: r.paid === 1 } } : {})
});

const REASONS = `(SELECT json_group_object(reason, n) FROM (SELECT reason, COUNT(*) AS n FROM ugc_reports x WHERE x.puzzle_id = p.id GROUP BY reason)) AS reasons`;

async function view(db: D1Database, world: string): Promise<AdminUgc> {
  const [picks, hidden] = await db.batch<Row>([
    db.prepare(`SELECT p.*, c.name, k.week, k.rank, k.state AS pick_state, k.paid, ${REASONS} FROM ugc_picks k JOIN ugc_puzzles p ON p.id = k.puzzle_id
      LEFT JOIN player_card c ON c.player_id = p.owner_id
      WHERE k.world_id = ?1 AND k.week = (SELECT MAX(week) FROM ugc_picks WHERE world_id = ?1) ORDER BY k.rank`).bind(world),
    db.prepare(`SELECT p.*, c.name, ${REASONS} FROM ugc_puzzles p LEFT JOIN player_card c ON c.player_id = p.owner_id
      WHERE p.world_id = ?1 AND p.state = 'hidden' ORDER BY p.reports DESC, p.created_at DESC LIMIT 100`).bind(world)
  ]);
  return { picks: (picks?.results ?? []).map(toRow), hidden: (hidden?.results ?? []).map(toRow) };
}

const worldOf = async (c: Context<AppEnv>): Promise<string> => {
  const server = serverQuery(c);
  return server ? worldOfServer(c.env, server) : '';
};

export const adminUgcRoutes = new Hono<AppEnv>();

adminUgcRoutes.get('/admin/ugc', async c => c.json(await view(c.env.DB, await worldOf(c))));

adminUgcRoutes.post('/admin/ugc/:id', async c => {
  const id = c.req.param('id');
  const world = await worldOf(c);
  const action = (await c.req.json<{ action?: unknown }>().catch(() => null))?.action;
  const db = c.env.DB;
  const now = Date.now();
  let changed = 0;
  if (action === 'publish') {
    changed = await publishPicks(c.env, world, now, id);
    if (changed) await payPicks(c.env, world);
  } else if (action === 'drop') {
    changed = (await db.prepare("UPDATE ugc_picks SET state = 'out' WHERE puzzle_id = ?1 AND world_id = ?2 AND state = 'wait'").bind(id, world).run()).meta.changes ?? 0;
    if (changed) await fillPicks(c.env, now, world);
  } else if (action === 'hide') {
    changed = (await db.prepare("UPDATE ugc_puzzles SET state = 'hidden' WHERE id = ?1 AND world_id = ?2 AND state = 'open'").bind(id, world).run()).meta.changes ?? 0;
  } else if (action === 'show') {
    changed = (await db.prepare("UPDATE ugc_puzzles SET state = 'open', reports = 0, reviewed_at = ?3 WHERE id = ?1 AND world_id = ?2 AND state = 'hidden'")
      .bind(id, world, now).run()).meta.changes ?? 0;
  } else return errorJson(c, 400, 'action phải là publish, drop, hide hoặc show');
  if (!changed) return errorJson(c, 409, 'Đề đã đổi trạng thái, tải lại trang');
  await writeAudit(db, c.var.adminEmail ?? 'unknown', `ugc_${action}`, id, { world });
  return c.json(await view(db, world));
});
