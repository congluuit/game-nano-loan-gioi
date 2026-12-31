// Việc chung của route Giải Đỉnh Cao, hook dự đoán và lịch người ảo.
// Mỗi cụm một giải mỗi tuần (`<cụm>/summit:<tuần>`), chọn người từ bậc thang của cụm đó. worldId mặc định '' (Alpha)
// chỉ để code ngoài vùng api-world (virtual/summit.ts) chưa truyền cụm vẫn biên dịch.
import type { PlayerState, SummitStatus } from '@nxt/core';
import { summitData } from '@nxt/data';
import type { Env } from '../env';
import { worldName } from '../names';
import { actorName, addDays, isWeek, weekAt } from './schedule';

/** Worker không gắn SUMMIT (test cũ) thì các chỗ gọi bỏ qua. */
export const hasSummit = (env: Env): boolean => !!(env as { SUMMIT?: unknown }).SUMMIT;

export const summitOf = (env: Env, week: string, worldId = '') => env.SUMMIT.get(env.SUMMIT.idFromName(worldName(worldId, actorName(week))));

/** Giờ dùng cho route và hook (bản dev cộng DEV_NOW_OFFSET_MS như PlayerActor). */
export function summitNow(env: Env): number {
  const off = env.ENV_NAME === 'dev' ? Number(env.DEV_NOW_OFFSET_MS ?? 0) : 0;
  return Date.now() + (Number.isFinite(off) ? off : 0);
}

/** Số tuần cũ còn xem được bằng ?week=. */
export const KEEP_WEEKS = 52;

/** Tuần hợp lệ để đọc: thứ Hai, không sau tuần hiện tại, không cũ quá KEEP_WEEKS tuần. */
export function readableWeek(week: unknown, now: number): week is string {
  if (!isWeek(week)) return false;
  const cur = weekAt(now);
  return week <= cur && week >= addDays(cur, -7 * KEEP_WEEKS);
}

export const coinsOf = (s: PlayerState): number => Math.max(0, Math.floor(Number(s.items?.[summitData.predict.currency] ?? 0)));

/** Trạng thái tuần hiện tại của cụm worldId cho người playerId; chưa có nhà vô địch thì hiện nhà vô địch tuần trước. */
export async function summitStatus(env: Env, playerId: string, worldId: string, state?: PlayerState): Promise<SummitStatus> {
  const now = summitNow(env);
  const week = weekAt(now);
  const stub = summitOf(env, week, worldId);
  await stub.touch(week);
  const v = await stub.view(week, playerId);
  const s = state ?? (await env.PLAYER.get(env.PLAYER.idFromName(playerId)).peekState());
  const out: SummitStatus = { week: v.week, phase: v.phase, nextAt: v.nextAt, entrant: v.entrant, coins: coinsOf(s) };
  if (v.reached) out.reached = v.reached;
  if (v.champion) out.champion = v.champion;
  else {
    const prev = addDays(week, -7);
    const c = await summitOf(env, prev, worldId).champion(prev).catch(() => null);
    if (c) out.champion = c;
  }
  return out;
}
