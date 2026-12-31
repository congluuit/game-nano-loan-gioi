// Đội qua ải nhiều nhất (bảng ở migrations/0028_stage_teams.sql).
//   - stageTeamOf: đội chiến dịch vừa qua ải mới bằng trận thật; mượn tướng, qua ải nhiều bậc một lúc hay ải dưới MIN_STAGE thì bỏ.
//   - topStageTeams: gộp theo tập tướng trong SAMPLE dòng mới nhất của ải ở cụm, nhớ ở stage_team_top tới hết ngày game.
//   - Dọn: dòng cũ ngoài SAMPLE xóa lúc tính lại, dòng quá KEEP_DAYS ngày xóa ở cron ngày.
import { dayKey, encodeTeam } from '@nxt/core';
import type { Command, PlayerState, StageTeam } from '@nxt/core';
import { economy } from '@nxt/data';

export const MIN_STAGE = 10;
export const SAMPLE = 300;
export const TOP = 3;
export const KEEP_DAYS = 90;

export interface StageTeamRow { stage: number; heroes: string; code: string }

export function stageTeamOf(cmd: Command, before: PlayerState, after: PlayerState): StageTeamRow | null {
  const stage = after.campaign.cleared;
  const session = before.battle?.session;
  if (cmd.kind !== 'submit_battle' || stage !== before.campaign.cleared + 1 || stage < MIN_STAGE) return null;
  if (session?.spec.mode !== 'campaign' || session.borrowed) return null;
  const slots = before.lineups.campaign.filter(s => before.heroes[s.heroId]);
  const code = encodeTeam(slots, before.pets?.active);
  return code ? { stage, heroes: slots.map(s => s.heroId).sort().join(','), code } : null;
}

export async function saveStageTeam(db: D1Database, playerId: string, worldId: string, serverId: string, row: StageTeamRow, now: number): Promise<void> {
  await db.prepare(`INSERT INTO stage_teams (player_id, stage, world_id, server_id, heroes, code, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
    ON CONFLICT (player_id, stage) DO UPDATE SET world_id = ?3, server_id = ?4, heroes = ?5, code = ?6, at = ?7`)
    .bind(playerId, row.stage, worldId, serverId, row.heroes, row.code, now).run();
}

export async function topStageTeams(db: D1Database, worldId: string, stage: number, now: number): Promise<StageTeam[]> {
  const day = dayKey(now, economy.daily);
  const hit = await db.prepare('SELECT json FROM stage_team_top WHERE world_id = ?1 AND stage = ?2 AND day = ?3').bind(worldId, stage, day).first<{ json: string }>();
  if (hit) return JSON.parse(hit.json) as StageTeam[];
  // SQLite lấy code của đúng dòng có at lớn nhất trong nhóm.
  const { results } = await db.prepare(`SELECT code, COUNT(*) AS n, MAX(at) AS last FROM
      (SELECT heroes, code, at FROM stage_teams WHERE world_id = ?1 AND stage = ?2 ORDER BY at DESC LIMIT ${SAMPLE})
    GROUP BY heroes ORDER BY n DESC, last DESC LIMIT ${TOP}`).bind(worldId, stage).all<{ code: string; n: number }>();
  const top = results.map(r => ({ code: r.code, count: Number(r.n) }));
  // Ải chưa ai qua thì không nhớ, để người đầu tiên qua là có ngay.
  if (top.length === 0) return top;
  await db.batch([
    db.prepare(`INSERT INTO stage_team_top (world_id, stage, day, json) VALUES (?1, ?2, ?3, ?4)
      ON CONFLICT (world_id, stage) DO UPDATE SET day = ?3, json = ?4`).bind(worldId, stage, day, JSON.stringify(top)),
    db.prepare(`DELETE FROM stage_teams WHERE world_id = ?1 AND stage = ?2 AND at <
      (SELECT at FROM stage_teams WHERE world_id = ?1 AND stage = ?2 ORDER BY at DESC LIMIT 1 OFFSET ${SAMPLE - 1})`).bind(worldId, stage)
  ]);
  return top;
}

/** Gỡ dòng của người chơi (xóa tài khoản). Bảng nhớ theo ải chỉ có tướng và số người nên không cần gỡ. */
export async function removeStageTeams(db: D1Database, playerId: string): Promise<void> {
  await db.prepare('DELETE FROM stage_teams WHERE player_id = ?1').bind(playerId).run();
}

export async function purgeStageTeams(db: D1Database, now: number): Promise<number> {
  const r = await db.prepare('DELETE FROM stage_teams WHERE at < ?1').bind(now - KEEP_DAYS * 86_400_000).run();
  return r.meta.changes ?? 0;
}
