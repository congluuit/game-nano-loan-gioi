// Rút chốt hằng ngày (số liệu ở @nxt/data pinpull.ts).
//   - pinpullView: ba màn hôm nay, màn nào đã thắng, chìa còn lại, chuỗi ngày tròn, thưởng mỗi màn.
//   - pinpull_win { level, order }: màn phải là một trong ba màn hôm nay, chưa thắng hôm nay, order là một thứ tự thắng ghi sẵn
//     của màn (wins, sinh kèm kho màn bằng mô phỏng vật lý). Thưởng: vàng goldMinutes phút treo máy ở ải đã qua, roll chance
//     phần trăm ra 1 chanceItem bằng ctx.rng (nên lệnh nằm trong SERVER_RESOLVED). Thắng đủ ba màn là một ngày tròn: lastFull là
//     hôm qua thì streak tăng 1, không thì về 1; streak chia hết streakDays thì cộng streakReward. Phát sự kiện minigame_played.
//   - dev_pinpull { reset }: xóa màn đã thắng hôm nay để thử lại.
// Nhánh state.pinpull tùy chọn (thiếu là chưa chơi), không tăng STATE_VERSION; day lệch ngày game hiện tại thì won đọc như rỗng.
import { bossGold, pinpullData, pinpullOfDay, pinpullOrderWins, pinpullTier } from '@nxt/data';
import type { PinpullLevel, Reward } from '@nxt/data';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { GameEvent } from '../events';
import type { PinpullState, PlayerState } from '../state';
import { dayKey } from './daily';
import { grant } from './items';
import { fail, ok } from './util';

export const EMPTY_PINPULL: PinpullState = { day: '', won: [], streak: 0, lastFull: '', total: 0 };

export interface PinpullLevelView {
  level: PinpullLevel;
  won: boolean;
  /** Vàng của rương (phút treo máy ở ải đã qua). */
  gold: number;
  /** Phần trăm ra 1 Phù Thường. */
  chance: number;
}

export interface PinpullView {
  unlocked: boolean;
  /** Chữ khóa ("Mở ở ải 20"); rỗng khi mở. */
  lock: string;
  day: string;
  levels: PinpullLevelView[];
  /** Chìa còn lại hôm nay (số màn chưa thắng). */
  keys: number;
  /** Chuỗi ngày tròn còn hiệu lực (ngày tròn gần nhất là hôm nay hoặc hôm qua), không thì 0. */
  streak: number;
  /** Số ngày tròn còn thiếu tới quà chuỗi kế tiếp. */
  toStreakReward: number;
  total: number;
}

export function pinpullState(state: PlayerState): PinpullState {
  return state.pinpull ?? EMPTY_PINPULL;
}

function today(p: PinpullState, day: string): PinpullState {
  return p.day === day ? p : { ...p, day, won: [] };
}

export function pinpullUnlocked(state: PlayerState): boolean {
  return state.campaign.cleared >= pinpullData.unlockStage;
}

/** Trạng thái rút chốt lúc now. Hàm thuần. */
export function pinpullView(state: PlayerState, opts: { now: number; content: GameContent }): PinpullView {
  const day = dayKey(opts.now, opts.content.economy.daily);
  const yesterday = dayKey(opts.now - 86_400_000, opts.content.economy.daily);
  const p = today(pinpullState(state), day);
  const unlocked = pinpullUnlocked(state);
  const levels = pinpullOfDay(day).map(level => {
    const t = pinpullTier(level.tier);
    return { level, won: p.won.includes(level.id), gold: bossGold(state.campaign.cleared, t?.goldMinutes ?? 0), chance: t?.chance ?? 0 };
  });
  const streak = p.lastFull === day || p.lastFull === yesterday ? p.streak : 0;
  const every = Math.max(1, pinpullData.streakDays);
  return {
    unlocked, lock: unlocked ? '' : `Mở ở ải ${pinpullData.unlockStage}`, day, levels,
    keys: levels.filter(l => !l.won).length, streak, toStreakReward: every - (streak % every), total: p.total
  };
}

/** Thắng một màn rút chốt (mô tả ở đầu file). */
export function pinpullWin(state: PlayerState, cmd: Extract<Command, { kind: 'pinpull_win' }>, ctx: Ctx) {
  if (!pinpullUnlocked(state)) return fail(`Rút chốt chưa mở: qua ải ${pinpullData.unlockStage} đã`);
  if (typeof cmd.level !== 'string' || !Array.isArray(cmd.order) || cmd.order.some(x => typeof x !== 'string') || cmd.order.length > 12) {
    return fail('Lệnh rút chốt không đúng dạng');
  }
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  const level = pinpullOfDay(day).find(l => l.id === cmd.level);
  if (!level) return fail('Màn này không phải màn hôm nay');
  const p = today(pinpullState(state), day);
  if (p.won.includes(level.id)) return fail('Màn này hôm nay đã nhận thưởng rồi');
  if (!pinpullOrderWins(level, cmd.order)) return fail('Thứ tự rút chốt này không thắng được màn');
  const t = pinpullTier(level.tier);
  const reward: Reward = [];
  const gold = bossGold(state.campaign.cleared, t?.goldMinutes ?? 0);
  if (gold > 0) reward.push({ item: 'vang', qty: gold });
  const lucky = !!t && t.chance > 0 && ctx.rng.next() * 100 < t.chance;
  if (lucky) reward.push({ item: pinpullData.chanceItem, qty: 1 });
  const won = [...p.won, level.id];
  let next: PinpullState = { ...p, won };
  const full = pinpullOfDay(day).every(l => won.includes(l.id));
  let streakGift = false;
  if (full && p.lastFull !== day) {
    const yesterday = dayKey(ctx.now - 86_400_000, ctx.content.economy.daily);
    const streak = p.lastFull === yesterday ? p.streak + 1 : 1;
    next = { ...next, streak, lastFull: day, total: p.total + 1 };
    if (streak % Math.max(1, pinpullData.streakDays) === 0) {
      reward.push(...pinpullData.streakReward);
      streakGift = true;
    }
  }
  const g = grant({ ...state, pinpull: next }, reward, ctx);
  if (!g.ok) return fail(g.error);
  const events: GameEvent[] = [{ type: 'minigame_played', n: 1, tags: { game: 'pinpull', level: level.id } }];
  return ok(g.state, { reward, cost: [], meta: { level: level.id, lucky, full, streak: next.streak, streakGift }, events });
}

/** Dev: xóa màn đã thắng hôm nay. */
export function devPinpull(state: PlayerState, cmd: Extract<Command, { kind: 'dev_pinpull' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_pinpull chỉ chạy ở bản dev');
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  const p = today(pinpullState(state), day);
  return ok({ ...state, pinpull: cmd.reset ? { ...p, won: [] } : p }, { reward: [], cost: [] });
}
