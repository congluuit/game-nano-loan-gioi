// Ải Vô Tận theo mùa (số liệu và cách sinh tầng ở @nxt/data endless.ts).
//   - Vào trận bằng start_battle { mode: 'endless', season, floor }, nộp bằng submit_battle; thắng thì chạy endless_win bên trong.
//     Đội là đội chiến dịch, không vé, thua không mất gì.
//   - state.endless ghi mùa của lần leo gần nhất. Sang mùa mới thì đọc như tầng 0, tầng cũ thành prev (endlessProgress), lần thắng
//     hay đi nhanh đầu tiên của mùa mới ghi lại.
//   - endless_sweep: đi nhanh tới tầng prev - sweepBack, nhận đủ thưởng các tầng đó, dùng được khi đang đứng dưới tầng ấy.
//   - endlessIdleExtra: phần treo máy cộng thêm theo tầng của mùa đang chạy; dot4.ts gọi sau claim_idle, quick_idle.
import { endlessFloor, endlessIdleBonus, endlessRewardRange, endlessSeasonAt, endlessSeasonRange } from '@nxt/data';
import type { EndlessFloorDef, Reward } from '@nxt/data';
import type { ApplyResult, Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { releaseDateText } from '../release';
import type { EndlessState, PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { grant } from './items';
import { fail, isInt, ok } from './util';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;

export interface EndlessView {
  season: number;
  /** Mùa đang chạy (mùa 0 là quãng chờ mùa 1). */
  start: number;
  end: number;
  /** Lý do chưa vào được, rỗng là vào được. */
  lock: string;
  /** Tầng cao nhất đã qua trong mùa, tầng cuối mùa trước, tầng cao nhất mọi mùa. */
  floor: number;
  prev: number;
  best: number;
  next: EndlessFloorDef | null;
  /** Tầng đi nhanh tới được và thưởng gộp; 0 là không có gì để đi nhanh. */
  sweepTo: number;
  sweepReward: Reward;
  /** Phần treo máy đang cộng (0,02 là 2%), tầng của bậc kế (null là đã tối đa). */
  idle: number;
  nextIdleAt: number | null;
  canFight: boolean;
}

/** Tiến độ của mùa tại now (đã đổi mùa thì tầng về 0, tầng cũ thành prev). */
export function endlessProgress(state: PlayerState, now: number, content: GameContent): EndlessState {
  const season = endlessSeasonAt(now, content.endless);
  const e = state.endless;
  if (!e) return { season, floor: 0, prev: 0, best: 0 };
  return e.season >= season ? e : { season, floor: 0, prev: e.floor, best: e.best };
}

/** Lý do chưa vào được, rỗng là vào được. */
export function endlessLock(state: PlayerState, now: number, content: GameContent): string {
  const d = content.endless;
  if (!isUnlocked(d.feature, state, content)) return unlockLabel(d.feature, content);
  if (endlessSeasonAt(now, d) < 1) return `Mùa 1 mở ngày ${releaseDateText(Date.parse(d.epoch), content)}`;
  return '';
}

function sweepTarget(e: EndlessState, content: GameContent): number {
  const to = e.prev - content.endless.sweepBack;
  return to > e.floor ? to : 0;
}

export function endlessView(state: PlayerState, opts: { now: number; content: GameContent }): EndlessView {
  const { now, content } = opts;
  const d = content.endless;
  const e = endlessProgress(state, now, content);
  const lock = endlessLock(state, now, content);
  const sweepTo = lock ? 0 : sweepTarget(e, content);
  const idle = endlessIdleBonus(e.floor, d);
  return {
    season: e.season, ...endlessSeasonRange(e.season, d), lock, floor: e.floor, prev: e.prev, best: e.best,
    next: endlessFloor(e.season, e.floor + 1, d),
    sweepTo, sweepReward: sweepTo ? endlessRewardRange(e.floor + 1, sweepTo, d) : [],
    idle, nextIdleAt: idle >= d.idle.cap ? null : (Math.floor(e.floor / d.idle.every) + 1) * d.idle.every,
    canFight: !lock && state.lineups.campaign.length > 0
  };
}

/** Lỗi khi chưa đánh được tầng floor của mùa season, rỗng là đánh được. */
export function endlessFightError(state: PlayerState, season: number, floor: number, now: number, content: GameContent): string {
  const lock = endlessLock(state, now, content);
  if (lock) return `Ải Vô Tận chưa vào được: ${lock}`;
  const e = endlessProgress(state, now, content);
  if (season !== e.season) return `Mùa ${season} đã hết, mùa ${e.season} leo lại từ tầng 1`;
  if (floor !== e.floor + 1) return `Phải đánh tầng ${e.floor + 1}, nhận ${floor}`;
  return state.lineups.campaign.length === 0 ? 'Đội chiến dịch trống' : '';
}

const climbed = (state: PlayerState, e: EndlessState, floor: number): PlayerState => ({ ...state, endless: { ...e, floor, best: Math.max(e.best, floor) } });

export function endlessWin(state: PlayerState, cmd: Cmd<'endless_win'>, ctx: Ctx): ApplyResult {
  const { content, now } = ctx;
  if (!isInt(cmd.season) || !isInt(cmd.floor)) return fail('Tầng Ải Vô Tận không hợp lệ');
  const err = endlessFightError(state, cmd.season, cmd.floor, now, content);
  if (err) return fail(err);
  const def = endlessFloor(cmd.season, cmd.floor, content.endless)!;
  const g = grant(climbed(state, endlessProgress(state, now, content), cmd.floor), def.reward, ctx);
  if (!g.ok) return fail(g.error);
  return ok(g.state, { reward: def.reward, cost: [], meta: { floor: cmd.floor, season: cmd.season, milestone: def.milestone } });
}

export function endlessSweep(state: PlayerState, _cmd: Cmd<'endless_sweep'>, ctx: Ctx): ApplyResult {
  const { content, now } = ctx;
  const lock = endlessLock(state, now, content);
  if (lock) return fail(`Ải Vô Tận chưa vào được: ${lock}`);
  const e = endlessProgress(state, now, content);
  const to = sweepTarget(e, content);
  if (!to) return fail('Không có tầng nào để đi nhanh');
  const reward = endlessRewardRange(e.floor + 1, to, content.endless);
  const g = grant(climbed(state, e, to), reward, ctx);
  if (!g.ok) return fail(g.error);
  return ok(g.state, { reward, cost: [], meta: { floor: to, from: e.floor, season: e.season } });
}

/** Phần cộng thêm cho reward treo máy theo tầng của mùa đang chạy, rỗng khi chưa có. */
export function endlessIdleExtra(state: PlayerState, reward: Reward, now: number, content: GameContent): Reward {
  const d = content.endless;
  const k = state.endless ? endlessIdleBonus(endlessProgress(state, now, content).floor, d) : 0;
  if (k <= 0) return [];
  return reward.filter(r => d.idle.items.includes(r.item)).map(r => ({ item: r.item, qty: Math.floor(r.qty * k) })).filter(r => r.qty > 0);
}

export function devSetEndless(state: PlayerState, cmd: Cmd<'dev_set_endless'>, ctx: Ctx): ApplyResult {
  if (!ctx.dev) return fail('Lệnh dev_set_endless chỉ chạy ở bản dev');
  const prev = cmd.prev ?? 0;
  if (!isInt(cmd.floor) || cmd.floor < 0 || !isInt(prev) || prev < 0) return fail('Tầng phải là số nguyên từ 0 trở lên');
  const season = endlessSeasonAt(ctx.now, ctx.content.endless);
  return ok({ ...state, endless: { season, floor: cmd.floor, prev, best: Math.max(cmd.floor, prev) } }, { reward: [], cost: [], meta: { floor: cmd.floor } });
}
