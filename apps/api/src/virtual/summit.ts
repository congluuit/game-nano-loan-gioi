// Giải Đỉnh Cao của người chơi ảo. Người ảo có ghế trên ArenaLadder như người thật nên lúc chốt họ
// vào giải theo hạng như mọi người (không cần làm gì ở đây). Phần này chỉ cho người ảo dự đoán (để thử trả thưởng):
//   - tickSummit (virtual/tick.ts gọi mỗi lượt cron): đánh thức SummitActor của tuần hiện tại (đặt alarm chốt); tuần có trận còn
//     nhận dự đoán thì chọn ngẫu nhiên tối đa TICK_MAX_PREDICTS người ảo, mỗi người đặt một trận chưa đặt (trận sắp đóng trước),
//     bên chọn ngẫu nhiên, số xu ngẫu nhiên trong [min, max] của data và không quá xu đang có. Lệnh đi qua PlayerActor.command như client (summit_predict, hook summit
//     kiểm trận và ghi vào SummitActor).
// Mỗi cụm đang mở một giải; người ảo dự đoán ở giải của cụm mình (dòng roles; người ảo cũ không có dòng roles
// là cụm Alpha), chung ngân sách lượt.
import { summitData } from '@nxt/data';
import type { VirtualFail } from '@nxt/core';
import type { Env } from '../env';
import { coinsOf, hasSummit, summitNow, summitOf } from '../summit/ops';
import { weekAt } from '../summit/schedule';
import { eachLimit, touchVirtual, virtualCmd } from './social';
import { activeWorlds } from '../servers/world-objects';

export const TICK_MAX_PREDICTS = 4;
/** Mỗi người xét tối đa chừng này trận sắp đóng. */
const NEAREST = 8;

export interface SummitTickResult {
  predicts: number;
  failed: VirtualFail[];
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Số xu đặt: ngẫu nhiên trong [min, max], không quá coins; null khi không đủ min. */
export function virtualStake(coins: number, rand: () => number = Math.random): number | null {
  const { min, max } = summitData.predict;
  const top = Math.min(max, Math.floor(coins));
  if (top < min) return null;
  return min + Math.floor(rand() * (top - min + 1));
}

export async function tickSummit(env: Env, _now: number, maxPredicts = TICK_MAX_PREDICTS, rand: () => number = Math.random): Promise<SummitTickResult> {
  const out: SummitTickResult = { predicts: 0, failed: [] };
  if (!hasSummit(env) || maxPredicts <= 0) return out;
  for (const w of await activeWorlds(env)) {
    const left = maxPredicts - out.predicts;
    if (left <= 0) break;
    await tickWorld(env, left, rand, w, out);
  }
  return out;
}

/** Một cụm của lượt tick (cộng dồn vào out). */
async function tickWorld(env: Env, maxPredicts: number, rand: () => number, worldId: string, out: SummitTickResult): Promise<void> {
  const now = summitNow(env);
  const week = weekAt(now);
  const stub = summitOf(env, week, worldId);
  // Đánh thức instance tuần hiện tại (đặt alarm chốt) dù chưa ai mở màn giải.
  await stub.touch(week);
  const open = (await stub.openMatches(week)).sort((a, b) => a.predictUntil - b.predictUntil).slice(0, NEAREST);
  if (!open.length) return;
  const ids = (await env.DB.prepare(`SELECT id FROM virtual_players WHERE id IN (SELECT role_id FROM roles WHERE world_id = ?2)
      OR (?2 = '' AND id NOT IN (SELECT role_id FROM roles)) ORDER BY RANDOM() LIMIT ?1`)
    .bind(maxPredicts, worldId).all<{ id: string }>()).results.map(r => r.id);
  const done: string[] = [];
  await eachLimit(ids, 4, async id => {
    try {
      const mine = new Set((await stub.predictions(week, id)).map(p => p.matchId));
      const cands = open.filter(m => !mine.has(m.id));
      if (!cands.length) return;
      const m = cands[Math.floor(rand() * cands.length)]!;
      const s = await env.PLAYER.get(env.PLAYER.idFromName(id)).peekState();
      const amount = virtualStake(coinsOf(s), rand);
      if (amount === null) return;
      const pick = rand() < 0.5 ? 0 : 1;
      const r = await virtualCmd(env, id, { kind: 'summit_predict', matchId: m.id, pick, amount }, s);
      if (r.ok) {
        out.predicts++;
        done.push(id);
      } else out.failed.push({ id, error: r.error });
    } catch (e) {
      out.failed.push({ id, error: errText(e) });
    }
  });
  await touchVirtual(env, done, now);
}
