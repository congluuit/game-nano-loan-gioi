// Chạy một màn không cần hình: rút chốt theo thứ tự cho trước, mỗi lần đợi mọi thứ lắng xuống. Dùng để kiểm tra
// lời giải của màn mới có thắng thật không và các thứ tự sai có thua không.
import { PinGame } from './game';
import type { LevelDef, LevelResult } from './types';

const DT = 1 / 60;

/** settleSeconds: thời gian chờ lắng sau mỗi lần rút; để nhỏ (1,5) để thử người chơi rút nhanh (bộ sinh màn gen/). */
export function simulate(level: LevelDef, order: string[], maxSeconds = 30, settleSeconds = 6): LevelResult & { seconds: number } {
  const g = new PinGame(level);
  const settle = (limit: number) => {
    let calm = 0;
    for (let t = 0; t < limit && g.status === 'play'; t += DT) {
      g.update(DT);
      g.events.length = 0;
      g.world.events.length = 0;
      calm = g.world.maxSpeed() < 30 ? calm + DT : 0;
      if (calm > 0.4 && g.pins.every(p => p.mode === 'in' || p.mode === 'out')) return;
    }
  };
  settle(1);
  for (const id of order) {
    const p = g.pin(id);
    if (!p) throw new Error(`Màn ${level.id} không có chốt ${id}`);
    g.pullOut(p);
    settle(settleSeconds);
  }
  settle(maxSeconds);
  return { ...g.result(), seconds: g.time };
}

/** Mọi hoán vị của danh sách chốt, kể cả rút thiếu, để dò thứ tự sai nào lại thắng. */
export function allOrders(ids: string[]): string[][] {
  const out: string[][] = [];
  const walk = (prefix: string[], rest: string[]) => {
    if (prefix.length) out.push(prefix);
    rest.forEach((id, i) => walk([...prefix, id], [...rest.slice(0, i), ...rest.slice(i + 1)]));
  };
  walk([], ids);
  return out;
}
