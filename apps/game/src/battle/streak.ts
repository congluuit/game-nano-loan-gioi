// Liên trảm: số địch gục trong một cửa sổ STREAK_WINDOW giây sim. HUD đếm sống bằng
// StreakCounter (đọc chuyển còn sống sang gục của Battle.units mỗi khung), màn kết quả tính lại từ BattleLog bằng bestStreak để
// ra cùng một số kể cả khi người chơi bỏ qua trận. Chỉ là lớp nhìn: không đụng sim, không ghi vào BattleLog.
import type { BattleLog, UnitSnap } from '@nxt/sim';

/** Cửa sổ đếm liên trảm, giây sim. */
export const STREAK_WINDOW = 3;
/** Từ mức này mới hiện chữ Liên trảm. */
export const STREAK_MIN = 2;
/** Từ mức này rung màn nhẹ. */
export const STREAK_SHAKE = 3;

/** Đơn vị nào tính là "địch gục" cho liên trảm: phe phải, không phải đơn vị tạm (triệu hồi, bù nhìn) hay Cổng. */
export function streakTarget(u: Pick<UnitSnap, 'side' | 'spawn'>): boolean {
  return u.side === 1 && u.spawn !== 'summon' && u.spawn !== 'decoy' && u.spawn !== 'gate';
}

/** Đếm liên trảm theo thời điểm gục: push(t) trả số địch gục trong STREAK_WINDOW giây tính tới t; best là mức cao nhất. */
export class StreakCounter {
  private times: number[] = [];
  best = 0;
  push(t: number): number {
    const from = t - STREAK_WINDOW;
    while (this.times.length && this.times[0]! < from) this.times.shift();
    this.times.push(t);
    const n = this.times.length;
    if (n > this.best) this.best = n;
    return n;
  }
  reset() { this.times = []; this.best = 0; }
}

/** Liên trảm cao nhất của một trận từ BattleLog (sự kiện có hits, died). Gục hai lần một đơn vị (đã hồi sinh) tính hai lần. */
export function bestStreak(log: BattleLog): number {
  const target = new Map<string, boolean>();
  for (const u of log.units) target.set(u.uid, streakTarget(u));
  const dead = new Set<string>();
  const c = new StreakCounter();
  for (const e of log.events) {
    if (e.t === 'spawn') { target.set(e.unit.uid, streakTarget(e.unit)); continue; }
    if (!('hits' in e)) continue;
    for (const h of e.hits) {
      if (h.kind === 'revive') { dead.delete(h.target); continue; }
      if (h.kind !== 'damage' || !h.died || dead.has(h.target)) continue;
      dead.add(h.target);
      if (target.get(h.target)) c.push(e.time);
    }
  }
  return c.best;
}

/** Số tướng phe ta (không tính đơn vị sinh giữa trận) gục ở cuối trận. */
export function fallenHeroes(log: BattleLog): number {
  return log.units.filter(u => u.side === 0 && !u.spawn && (log.finalHp[u.uid] ?? 0) <= 0).length;
}
