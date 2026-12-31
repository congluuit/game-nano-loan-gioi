// Ngày game và truyện: dayKey theo mốc reset (economy.daily), daily_reset, mark_seen, set_tutorial_step.
import { gameDayKey, summitData } from '@nxt/data';
import type { EconomyDef } from '@nxt/data';
import type { Command } from '../commands';
import type { Ctx } from '../ctx';
import type { PlayerState } from '../state';
import { settleSeatDaily } from './arena';
import { summitDailyGrant } from './summit';
import { fail, ok } from './util';

/**
 * Khóa ngày game dạng YYYY-MM-DD. Lấy giờ địa phương theo utcOffsetHours rồi lùi resetHour giờ
 * trước khi cắt lấy ngày, nên 04:59 và 05:01 (giờ Việt Nam với cấu hình mặc định) rơi vào hai ngày khác nhau.
 */
export function dayKey(nowMs: number, daily: EconomyDef['daily']): string {
  // Một chỗ tính giờ game cho mọi nơi (@nxt/data game-time.ts).
  return gameDayKey(nowMs, daily);
}

/**
 * Sang ngày game mới nếu ctx.now đã qua mốc reset: đổi daily.date và xóa counters. Chưa qua thì giữ nguyên. Trả thưởng
 * ngày Đấu trường còn nợ trước (settleSeatDaily của reducers/arena.ts, mốc 21:00 riêng), meta.arenaDaily là số thư đã gửi.
 * Sang ngày mới thì phát Xu Dự Đoán Giải Đỉnh Cao (summitDailyGrant của reducers/summit.ts, có trần), reward và
 * meta.summitCoins ghi số xu.
 */
export function dailyReset(state: PlayerState, _cmd: Extract<Command, { kind: 'daily_reset' }>, ctx: Ctx) {
  const seat = settleSeatDaily(state, ctx);
  const s = seat.state;
  const extra: Record<string, number> = seat.paid.length ? { arenaDaily: seat.paid.length } : {};
  const key = dayKey(ctx.now, ctx.content.economy.daily);
  if (s.daily.date === key) return ok(s, { reward: [], cost: [], meta: { changed: false, date: key, ...extra } });
  const coin = summitDailyGrant({ ...s, daily: { date: key, counters: {} } }, ctx);
  if (coin.coins > 0) extra.summitCoins = coin.coins;
  const reward = coin.coins > 0 ? [{ item: summitData.predict.currency, qty: coin.coins }] : [];
  return ok(coin.state, { reward, cost: [], meta: { changed: true, date: key, ...extra } });
}

export function markSeen(state: PlayerState, cmd: Extract<Command, { kind: 'mark_seen' }>, _ctx: Ctx) {
  if (typeof cmd.id !== 'string' || cmd.id.length === 0) return fail('mark_seen cần id không rỗng');
  if (state.story.seen.includes(cmd.id)) return ok(state, { reward: [], cost: [], meta: { changed: false } });
  return ok({ ...state, story: { ...state.story, seen: [...state.story.seen, cmd.id] } }, { reward: [], cost: [], meta: { changed: true } });
}

/** Đặt bước tutorial hiện tại. done true đánh dấu đã xong (story.tutorialDone); bỏ trống thì giữ cờ cũ. */
export function setTutorialStep(state: PlayerState, cmd: Extract<Command, { kind: 'set_tutorial_step' }>, _ctx: Ctx) {
  if (cmd.step !== null && typeof cmd.step !== 'string') return fail('set_tutorial_step cần chuỗi hoặc null');
  if (cmd.done !== undefined && typeof cmd.done !== 'boolean') return fail('set_tutorial_step: done phải là đúng hoặc sai');
  const tutorialDone = cmd.done ?? state.story.tutorialDone;
  if (state.story.tutorialStep === cmd.step && state.story.tutorialDone === tutorialDone) return ok(state, { reward: [], cost: [] });
  return ok({ ...state, story: { ...state.story, tutorialStep: cmd.step, tutorialDone } }, { reward: [], cost: [] });
}
