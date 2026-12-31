// Tiếng màn Rút Chốt. PinPull.tsx đưa pinpullSfx.frame vào MiniGame onEvents; pinPlan là phần thuần (test dùng).
// Mini game không tự gọi audio để bản playable (minigame.html) không kéo theo bộ sinh tiếng.
import type { GameEvent } from '../minigame/game';
import type { WorldEvent } from '../minigame/physics';
import { playBoss } from './boss';
import type { BossStep } from './boss';

const semis = (n: number) => Math.pow(2, n / 12);

/** Số tiếng xu tối đa một khung: cả vốc vàng đổ xuống cùng lúc vẫn nghe ra từng đồng. */
export const COIN_CAP = 3;

/** Tiếng của một khung: mỗi loại kêu một lần, vàng về rải tối đa COIN_CAP đồng, đồng sau cao hơn đồng trước. */
export function pinPlan(game: readonly GameEvent[], world: readonly WorldEvent[]): BossStep[] {
  const out: BossStep[] = [];
  if (game.some(e => e.t === 'pin')) out.push({ id: 'pp_pin', rate: 1, at: 0 });
  const got = Math.min(COIN_CAP, game.filter(e => e.t === 'collect').length);
  for (let i = 0; i < got; i++) out.push({ id: 'pp_coin', rate: semis(i * 2), at: i * 0.05 });
  if (world.some(e => e.t === 'steam' || e.t === 'melt' || e.t === 'burn')) out.push({ id: 'pp_hiss', rate: 1, at: 0 });
  if (world.some(e => e.t === 'kill' || e.t === 'shatter')) out.push({ id: 'pp_squash', rate: 1, at: 0 });
  if (game.some(e => e.t === 'win')) out.push({ id: 'pz_solved', rate: 1, at: 0.1 });
  if (game.some(e => e.t === 'lose')) out.push({ id: 'pz_fail', rate: 1, at: 0.1 });
  return out;
}

export const pinpullSfx = {
  frame(game: readonly GameEvent[], world: readonly WorldEvent[]): void { playBoss(pinPlan(game, world)); }
};
