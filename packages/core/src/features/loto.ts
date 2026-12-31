// Lô Tô: tờ 5x5 dựng theo seed của người chơi, lượt sự kiện và số thứ tự tờ nên không lưu tờ vào save.
// Cột thứ i lấy 5 trong 8 số của khoảng i. Mỗi lượt kêu một số chưa kêu trong tờ này. Qua dryCalls lượt không ra hàng thì các lượt
// kế chỉ kêu số đang thiếu của hàng gần xong nhất, tới khi ra hàng.
import { eventGamesData, mergeReward } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { hashSeed, Rng } from '@nxt/sim';
import type { ApplyResult } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { PlayerState } from '../state';
import { grant } from '../reducers/items';
import { fail, ok } from '../reducers/util';
import { eventTurnsView, findGame, gameOver, saveGame, turnsLeft } from './event-game';
import type { EventTurnsView, GameRun, LotoState } from './event-game';
import type { FeatureModule } from './types';

export type LotoCommand = { kind: 'loto_call'; event: string };

const SIZE = eventGamesData.loto.size;

/** Chỉ số ô của 12 hàng: 5 ngang, 5 dọc, 2 chéo. */
export const LOTO_LINES: readonly (readonly number[])[] = (() => {
  const at = Array.from({ length: SIZE }, (_, i) => i);
  return [
    ...at.map(r => at.map(c => r * SIZE + c)), ...at.map(c => at.map(r => r * SIZE + c)),
    at.map(i => i * SIZE + i), at.map(i => i * SIZE + SIZE - 1 - i)
  ];
})();

/** 25 số của tờ thứ sheet, theo hàng ngang. */
export function lotoSheet(createdAt: number, run: string, sheet: number): number[] {
  const rng = new Rng(hashSeed(createdAt, run, 'loto', sheet));
  const span = eventGamesData.loto.numbers / SIZE;
  const out: number[] = new Array<number>(SIZE * SIZE);
  for (let c = 0; c < SIZE; c++) {
    const bag = Array.from({ length: span }, (_, i) => c * span + i + 1);
    const col = Array.from({ length: SIZE }, () => bag.splice(rng.int(bag.length), 1)[0]!).sort((a, b) => a - b);
    col.forEach((n, r) => { out[r * SIZE + c] = n; });
  }
  return out;
}

const linesDone = (sheet: readonly number[], called: ReadonlySet<number>): number[] =>
  LOTO_LINES.flatMap((line, i) => (line.every(k => called.has(sheet[k]!)) ? [i] : []));

export interface LotoView {
  turns: EventTurnsView;
  /** Tờ đang chơi, từ 0; bằng max là đã kín hết. */
  sheet: number;
  max: number;
  numbers: number[];
  called: number[];
  lines: number[];
  /** Lượt kế chắc chắn trúng số của hàng gần xong nhất. */
  sure: boolean;
  /** Còn bao nhiêu lượt không ra hàng nữa thì tới mức đó. */
  toSure: number;
  small: Reward;
  big: Reward[];
}

const lotoOf = (r: GameRun): LotoState => r.g.loto ?? { sheet: 0, called: [], dry: 0 };

export function lotoView(state: PlayerState, event: string, opts: { now: number; content: GameContent }): LotoView | null {
  const r = findGame(state, event, 'loto', opts);
  if (typeof r === 'string') return null;
  const l = lotoOf(r);
  const { small, big } = r.def.game;
  const numbers = lotoSheet(state.profile.createdAt, r.run.run, Math.min(l.sheet, big.length - 1));
  const { dryCalls } = eventGamesData.loto;
  const over = l.sheet >= big.length;
  return {
    turns: eventTurnsView(state, r), sheet: l.sheet, max: big.length, numbers, called: over ? numbers : l.called,
    lines: linesDone(numbers, new Set(over ? numbers : l.called)), sure: !over && l.dry >= dryCalls, toSure: Math.max(0, dryCalls - l.dry), small, big
  };
}

/** Số còn thiếu của hàng chưa xong thiếu ít số nhất (nhiều hàng bằng nhau thì gộp). */
function nearest(sheet: readonly number[], called: ReadonlySet<number>): number[] {
  const miss = LOTO_LINES.map(line => line.map(k => sheet[k]!).filter(n => !called.has(n))).filter(m => m.length > 0);
  const least = Math.min(...miss.map(m => m.length));
  return [...new Set(miss.filter(m => m.length === least).flat())];
}

function call(state: PlayerState, event: string, ctx: Ctx): ApplyResult {
  const r = findGame(state, event, 'loto', ctx);
  if (typeof r === 'string') return fail(r);
  const { game } = r.def;
  if (gameOver(r.def, r.g)) return fail('Kín hết các tờ rồi, nhà cái đang dọn hàng');
  if (turnsLeft(game, r.g) <= 0) return fail('Hết lượt kêu, làm nhiệm vụ ngày để lấy thêm');
  const l = lotoOf(r);
  const sheet = lotoSheet(state.profile.createdAt, r.run.run, l.sheet);
  const before = new Set(l.called);
  const sure = l.dry >= eventGamesData.loto.dryCalls;
  const rest = Array.from({ length: eventGamesData.loto.numbers }, (_, i) => i + 1).filter(n => !before.has(n));
  const pool = sure ? nearest(sheet, before) : rest;
  const number = pool[ctx.rng.int(pool.length)]!;
  const called = new Set(before).add(number);
  const old = linesDone(sheet, before);
  const lines = linesDone(sheet, called).filter(i => !old.includes(i));
  const full = sheet.every(n => called.has(n));
  const reward = mergeReward([...lines.flatMap(() => game.small), ...(full ? game.big[l.sheet]! : [])]);
  const loto: LotoState = full ? { sheet: l.sheet + 1, called: [], dry: 0 } : { ...l, called: [...l.called, number], dry: lines.length > 0 ? 0 : l.dry + 1 };
  const granted = grant(saveGame(state, r, { ...r.g, used: r.g.used + 1, loto }, ctx), reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, { reward, cost: [], meta: { event: r.def.id, number, hit: sheet.includes(number), lines: lines.length, full, sheet: l.sheet, sure } });
}

export const lotoFeature: FeatureModule<LotoCommand> = { kinds: ['loto_call'], apply: (state, cmd, ctx) => call(state, cmd.event, ctx) };
