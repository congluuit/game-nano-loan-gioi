// Boss Sự Kiện phía server. Máu chung theo cụm và lượt sự kiện nằm ở D1
// (migration 0023: event_boss, event_boss_hits), cộng bằng một câu UPDATE nên nhiều PlayerActor ghi cùng lúc không mất phần nào.
//   - hpMax chốt lúc dòng của lượt được tạo lần đầu (route xem, hook prepare của lệnh đánh, hay lượt đánh đầu): EventDef.boss.hp
//     nhân bossHpScale(số người đã đánh Boss thế giới hôm trước của cụm) nhân máu theo người đánh hôm qua. Cố định
//     cả lượt để phần trăm (mốc milestones) chỉ tăng.
//   - Sau event_boss_fight thành công hook cộng result.meta.damage vào hp_lost (kẹp hp_max) và sát thương, lượt của người đánh.
//   - pct = floor(hpLost x 100 / hpMax), nguyên 0 tới 100 (EventBossState, ctx.ext.eventBoss).
//   - (stunt Gỡ Quảng Cáo, EventDef.boss.shared 'points'): máu chung là số biển, trừ theo điểm sự kiện của mọi người trong
//     cụm. Hook gọi pointsEventBoss với điểm hiện tại của người chơi trong lượt (EventProgress.points sau lệnh); event_boss_hits.damage
//     của người đó giữ số điểm cao nhất đã cộng, hp_lost chỉ cộng phần vượt số đó. Cùng một điểm gửi lại (lệnh chạy lại, hook gọi
//     hai lần) không cộng thêm; hook lỗi một lần thì lần ghi sau bù đủ. Lượt đánh boss của sự kiện này không cộng damage (điểm của
//     lượt đánh đã nằm trong points). fighters là số người đã góp.
//   - EventBossState có shared (đơn vị máu) và cleared (hết máu, stunt tắt giao diện sớm).
import type { EventBossState } from '@nxt/core';
import type { EventDef } from '@nxt/data';
import type { Env } from '../env';
import { prevDay, worldBossDay, worldBossStub } from '../objects/worldboss-ops';

/** def.boss.hp là máu cho đúng chừng này người đánh; đông hơn hay ít hơn thì nhân tuyến tính. */
export const EVENT_BOSS_REF_FIGHTERS = 20;
/** Trần hệ số nhân máu. */
export const EVENT_BOSS_MAX_SCALE = 50;

/** Sàn hệ số nhân máu, bằng 2 người: một người chơi đều cả lễ bào khoảng 3/4 máu, hai người là hạ được. */
export const EVENT_BOSS_MIN_SCALE = 0.1;

/** Hệ số máu theo số người đánh hôm trước, trong EVENT_BOSS_MIN_SCALE tới EVENT_BOSS_MAX_SCALE. Không biết số người (null) thì 1. */
export function bossHpScale(fighters: number | null): number {
  if (fighters === null || Number.isNaN(fighters)) return 1;
  return Math.min(EVENT_BOSS_MAX_SCALE, Math.max(EVENT_BOSS_MIN_SCALE, fighters / EVENT_BOSS_REF_FIGHTERS));
}

/** Phần trăm đã mất, nguyên 0 tới 100. */
export function bossPctOf(hpLost: number, hpMax: number): number {
  if (!(hpMax > 0) || !(hpLost > 0)) return 0;
  return Math.max(0, Math.min(100, Math.floor((hpLost * 100) / hpMax)));
}

interface BossRow {
  hp_max: number;
  hp_lost: number;
  fighters: number;
}

const stateOf = (event: string, run: string, row: BossRow): EventBossState => ({
  event, run, hpMax: row.hp_max, hpLost: row.hp_lost, pct: bossPctOf(row.hp_lost, row.hp_max), fighters: row.fighters,
  cleared: row.hp_max > 0 && row.hp_lost >= row.hp_max
});

/** Đơn vị máu chung của sự kiện (không ghi là 'damage'). */
export const sharedOf = (def: EventDef | undefined): 'damage' | 'points' => (def?.boss?.shared === 'points' ? 'points' : 'damage');

/** Trạng thái cho route, kèm đơn vị máu chung. */
export const withShared = (st: EventBossState, def: EventDef): EventBossState => ({ ...st, shared: sharedOf(def) });

/** Số người đã đánh Boss thế giới hôm trước của cụm (null khi không có binding hay đọc lỗi). */
async function fightersYesterday(env: Env, worldId: string, now: number): Promise<number | null> {
  if (!(env as { WORLD_BOSS?: unknown }).WORLD_BOSS) return null;
  try {
    const s = await worldBossStub(env, prevDay(worldBossDay(now)), worldId).summary();
    return s?.hitters ?? 0;
  } catch (e) {
    console.warn(`event boss: đọc Boss thế giới hôm trước lỗi: ${String(e)}`);
    return null;
  }
}

/** Đọc dòng máu chung; null khi lượt chưa có dòng. */
export async function readEventBoss(env: Env, worldId: string, event: string, run: string): Promise<EventBossState | null> {
  const row = await env.DB.prepare('SELECT hp_max, hp_lost, fighters FROM event_boss WHERE world_id = ?1 AND event_id = ?2 AND run = ?3')
    .bind(worldId, event, run).first<BossRow>();
  return row ? stateOf(event, run, row) : null;
}

/** Đọc hoặc tạo dòng máu chung của lượt đang chạy (hpMax chốt lần đầu). */
export async function ensureEventBoss(env: Env, worldId: string, def: EventDef, run: string, now: number): Promise<EventBossState> {
  const have = await readEventBoss(env, worldId, def.id, run);
  if (have) return have;
  const base = Math.max(1, Math.round(def.boss?.hp ?? 1));
  const hpMax = Math.max(1, Math.round(base * bossHpScale(await fightersYesterday(env, worldId, now))));
  await env.DB.prepare(
    'INSERT OR IGNORE INTO event_boss (world_id, event_id, run, hp_max, hp_lost, fighters, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 0, 0, ?5, ?5)'
  ).bind(worldId, def.id, run, hpMax, now).run();
  return (await readEventBoss(env, worldId, def.id, run)) ?? { event: def.id, run, hpMax, hpLost: 0, pct: 0, fighters: 0, cleared: false };
}

/** Trạng thái để xem khi không được tạo dòng (lượt đã hết chưa ai đánh): máu gốc, chưa mất gì. */
export function emptyEventBoss(def: EventDef, run: string): EventBossState {
  return { event: def.id, run, hpMax: Math.max(1, Math.round(def.boss?.hp ?? 1)), hpLost: 0, pct: 0, fighters: 0, cleared: false };
}

/** Cộng sát thương một lượt đánh của playerId vào máu chung (kẹp hpMax), trả trạng thái sau. */
export async function hitEventBoss(env: Env, worldId: string, def: EventDef, run: string, playerId: string, damage: number, now: number): Promise<EventBossState> {
  await ensureEventBoss(env, worldId, def, run, now);
  const dmg = Number.isFinite(damage) ? Math.max(0, Math.round(damage)) : 0;
  const key = [worldId, def.id, run] as const;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO event_boss_hits (world_id, event_id, run, player_id, damage, fights, at) VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6)
       ON CONFLICT (world_id, event_id, run, player_id) DO UPDATE SET damage = damage + excluded.damage, fights = fights + 1, at = excluded.at`
    ).bind(...key, playerId, dmg, now),
    env.DB.prepare(
      `UPDATE event_boss SET hp_lost = MIN(hp_max, hp_lost + ?4), updated_at = ?5,
         fighters = (SELECT COUNT(*) FROM event_boss_hits h WHERE h.world_id = ?1 AND h.event_id = ?2 AND h.run = ?3)
       WHERE world_id = ?1 AND event_id = ?2 AND run = ?3`
    ).bind(...key, dmg, now)
  ]);
  return (await readEventBoss(env, worldId, def.id, run))!;
}

/**
 * Máu chung theo điểm (boss.shared 'points'). points là điểm sự kiện hiện tại của playerId trong lượt; cộng vào hp_lost
 * phần vượt số điểm đã ghi của người đó (event_boss_hits.damage), rồi nâng số đã ghi lên points. Một batch D1 (một giao dịch): câu
 * UPDATE đọc số đã ghi trước khi câu upsert nâng nó, nên gửi lại cùng điểm cộng 0. fights đếm số lần ghi có tăng.
 */
export async function pointsEventBoss(env: Env, worldId: string, def: EventDef, run: string, playerId: string, points: number, now: number): Promise<EventBossState> {
  await ensureEventBoss(env, worldId, def, run, now);
  const pts = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0;
  const key = [worldId, def.id, run] as const;
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE event_boss SET hp_lost = MIN(hp_max, hp_lost + MAX(0, ?4 - COALESCE((SELECT damage FROM event_boss_hits h
         WHERE h.world_id = ?1 AND h.event_id = ?2 AND h.run = ?3 AND h.player_id = ?5), 0))), updated_at = ?6
       WHERE world_id = ?1 AND event_id = ?2 AND run = ?3`
    ).bind(...key, pts, playerId, now),
    env.DB.prepare(
      `INSERT INTO event_boss_hits (world_id, event_id, run, player_id, damage, fights, at) VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6)
       ON CONFLICT (world_id, event_id, run, player_id) DO UPDATE SET
         fights = fights + (CASE WHEN excluded.damage > damage THEN 1 ELSE 0 END), damage = MAX(damage, excluded.damage), at = excluded.at`
    ).bind(...key, playerId, pts, now),
    env.DB.prepare(
      `UPDATE event_boss SET fighters = (SELECT COUNT(*) FROM event_boss_hits h WHERE h.world_id = ?1 AND h.event_id = ?2 AND h.run = ?3)
       WHERE world_id = ?1 AND event_id = ?2 AND run = ?3`
    ).bind(...key)
  ]);
  return (await readEventBoss(env, worldId, def.id, run))!;
}
