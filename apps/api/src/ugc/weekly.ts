// Đề Tuyển hằng tuần, chạy trong cron ngày cho từng cụm:
//   1. Đề đang chờ quá reviewHours giờ thì công bố. Admin loại đề trước lúc đó thì đề hạng kế được đôn lên.
//   2. Tuần này chưa có đề nào thì chọn: điểm hay cao nhất trong các đề đủ người thử, đủ người chấm, tỷ lệ giải trong khoảng.
//   3. Trả thưởng tác giả bằng thư và danh hiệu, gửi hỏng thì cron hôm sau gửi lại (mailId và lệnh ugc_picked đều chống lặp).
import { SIM_VERSION } from '@nxt/sim';
import { defaultContent, weekKey } from '@nxt/core';
import type { GameContent } from '@nxt/core';
import { ugcData, ugcText, ugcTitleText } from '@nxt/data';
import type { Env } from '../env';
import { sendSystemMail } from '../mail';
import { titleOf, UgcDb } from './store';
import type { PuzzleRow } from './store';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Số đề đầu bảng đem xét mỗi lần. */
const SCAN = 100;

/** Thêm đề vào tuần cho đủ weekly.count; trả số đề thêm. */
export async function fillPicks(env: Env, now: number, world: string, content: GameContent = defaultContent()): Promise<number> {
  const w = ugcData.weekly;
  const week = weekKey(now, content.economy.daily);
  const have = (await env.DB.prepare("SELECT owner_id, rank, state FROM ugc_picks WHERE world_id = ?1 AND week = ?2").bind(world, week)
    .all<{ owner_id: string; rank: number; state: string }>()).results;
  const kept = have.filter(x => x.state !== 'out');
  let need = w.count - kept.length;
  if (need <= 0) return 0;
  const { results } = await env.DB.prepare(`SELECT * FROM ugc_puzzles p WHERE p.world_id = ?1 AND p.state = 'open' AND p.sim = ?2 AND p.created_at >= ?3
      AND p.players >= ?4 AND p.raters >= ?5 AND p.solves >= p.players * ?6 AND p.solves <= p.players * ?7
      AND NOT EXISTS (SELECT 1 FROM ugc_picks k WHERE k.puzzle_id = p.id)
    ORDER BY p.score DESC, p.raters DESC, p.created_at LIMIT ${SCAN}`)
    .bind(world, SIM_VERSION, now - w.maxAgeDays * DAY_MS, w.minPlayers, w.minRaters, w.minSolveRate, w.maxSolveRate).all<PuzzleRow>();
  const perOwner = new Map<string, number>();
  for (const x of kept) perOwner.set(x.owner_id, (perOwner.get(x.owner_id) ?? 0) + 1);
  let rank = have.reduce((m, x) => Math.max(m, x.rank), 0);
  const db = new UgcDb(env.DB, now);
  let added = 0;
  for (const p of results) {
    if (need <= 0) break;
    const n = perOwner.get(p.owner_id) ?? 0;
    if (n >= w.perOwner || !(await db.verify(p, content))) continue;
    await env.DB.prepare('INSERT OR IGNORE INTO ugc_picks (puzzle_id, owner_id, server_id, world_id, week, rank, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
      .bind(p.id, p.owner_id, p.server_id, world, week, ++rank, now).run();
    perOwner.set(p.owner_id, n + 1);
    need--;
    added++;
  }
  return added;
}

/** Đề bị ẩn hay gỡ trong lúc chờ thì không công bố. */
export async function publishPicks(env: Env, world: string, before: number, puzzleId?: string): Promise<number> {
  const only = puzzleId ? ' AND puzzle_id = ?3' : '';
  const args = puzzleId ? [world, before, puzzleId] : [world, before];
  const [, live] = await env.DB.batch([
    env.DB.prepare(`UPDATE ugc_picks SET state = 'out' WHERE world_id = ?1 AND state = 'wait' AND at <= ?2${only}
      AND NOT EXISTS (SELECT 1 FROM ugc_puzzles p WHERE p.id = ugc_picks.puzzle_id AND p.state = 'open')`).bind(...args),
    env.DB.prepare(`UPDATE ugc_picks SET state = 'live' WHERE world_id = ?1 AND state = 'wait' AND at <= ?2${only}`).bind(...args)
  ]);
  return live?.meta.changes ?? 0;
}

export async function payPicks(env: Env, world: string): Promise<number> {
  const { results } = await env.DB.prepare(`SELECT k.puzzle_id, k.owner_id, p.title_a, p.title_b FROM ugc_picks k JOIN ugc_puzzles p ON p.id = k.puzzle_id
    WHERE k.world_id = ?1 AND k.state = 'live' AND k.paid = 0 LIMIT 50`).bind(world)
    .all<{ puzzle_id: string; owner_id: string; title_a: string; title_b: string }>();
  let paid = 0;
  for (const r of results) {
    const mail = await sendSystemMail(env, r.owner_id, {
      mailId: `ugc:${r.puzzle_id}`, source: 'ugc', title: ugcText.mail.title,
      body: ugcText.mail.body.replace('{title}', ugcTitleText(titleOf(r))), reward: ugcData.weekly.reward, expireDays: ugcData.weekly.mailDays
    });
    if (typeof mail !== 'string') { console.warn(`ugc thưởng ${r.puzzle_id}: ${mail.error}`); continue; }
    try {
      const res = await env.PLAYER.get(env.PLAYER.idFromName(r.owner_id)).system({ kind: 'ugc_picked', puzzle: r.puzzle_id });
      if (!res.ok) { console.warn(`ugc danh hiệu ${r.puzzle_id}: ${res.error}`); continue; }
    } catch (e) {
      console.warn(`ugc danh hiệu ${r.puzzle_id}: ${String(e)}`);
      continue;
    }
    await env.DB.prepare('UPDATE ugc_picks SET paid = 1 WHERE puzzle_id = ?1').bind(r.puzzle_id).run();
    paid++;
  }
  return paid;
}

export async function runUgcWeekly(env: Env, now: number, world: string): Promise<string> {
  const live = await publishPicks(env, world, now - ugcData.weekly.reviewHours * HOUR_MS);
  const week = weekKey(now, defaultContent().economy.daily);
  const has = await env.DB.prepare("SELECT 1 AS x FROM ugc_picks WHERE world_id = ?1 AND week = ?2 AND state <> 'out' LIMIT 1").bind(world, week).first();
  const added = has ? 0 : await fillPicks(env, now, world);
  return `chọn ${added}, công bố ${live}, trả thưởng ${await payPicks(env, world)}`;
}
