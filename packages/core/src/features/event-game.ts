// Phần chung của ba khuôn sự kiện Lô Tô, Cá Ngựa, Ghép Tranh: lượt chơi và phần dọn save.
//   - Tiến độ nằm ở EventProgress.game nên theo khóa lượt của sự kiện và bị trackEventPoints dọn khi lượt quá hạn.
//   - trackEventTurns: apply gọi sau trackEventPoints, cộng lượt theo game.turns.rules, tối đa turns.daily mỗi ngày game.
import { eventGamesData, isEventGameKind } from '@nxt/data';
import type { EventDef, EventGame, EventGameKind, Reward } from '@nxt/data';
import type { ApplyResult } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { eventMatches } from '../events';
import type { GameEvent } from '../events';
import type { EventProgress, PlayerState } from '../state';
import { dayKey } from '../reducers/daily';
import { activeEventsFor, eventLocked, progressOf, withProgress } from '../reducers/events';
import type { ActiveEvent } from '../reducers/events';
import { spend } from '../reducers/items';
import { fail, isInt, ok } from '../reducers/util';
import type { FeatureModule } from './types';

export interface LotoState { sheet: number; called: number[]; /** Lượt liên tiếp không ra hàng. */ dry: number }
export interface HorseState { pos: number; laps: number }
export interface PiecesState {
  /** Số mảnh đang có, bức thứ p mảnh thứ i ở p * 9 + i. */
  have: number[];
  /** Bức đã nhận thưởng. */
  done: number[];
  /** Đã nhận thưởng đủ bộ. */
  full?: true;
  ask?: { day: string; piece: number };
  gave?: { day: string; n: number };
  /** Id lời xin đã tặng và mảnh được tặng đã nhận, chống tính hai lần khi server gửi lại. */
  gaveIds: string[];
  tookIds: string[];
}

export interface EventGameState {
  /** Tổng lượt kiếm và mua được (chưa tính turns.start) và tổng lượt đã dùng. */
  extra: number;
  used: number;
  day: string;
  earned: number;
  bought: number;
  loto?: LotoState;
  horse?: HorseState;
  pieces?: PiecesState;
}

export type EventGameCommand =
  | { kind: 'event_turn_buy'; event: string }
  /** near: đưa tới sát phần thưởng lớn kế tiếp. */
  | { kind: 'dev_event_game'; event: string; turns?: number; near?: boolean };

const EMPTY: EventGameState = { extra: 0, used: 0, day: '', earned: 0, bought: 0 };

export interface GameRun { def: EventDef & { kind: EventGameKind; game: EventGame }; run: ActiveEvent; p: EventProgress; g: EventGameState }

/** Tiến độ với đếm trong ngày đã về 0 nếu sang ngày mới. */
export function gameStateOf(p: EventProgress, now: number, content: GameContent): EventGameState {
  const day = dayKey(now, content.economy.daily);
  const g = p.game ?? EMPTY;
  return g.day === day ? g : { ...g, day, earned: 0, bought: 0 };
}

export const turnsLeft = (game: EventGame, g: EventGameState | undefined): number =>
  Math.max(0, game.turns.start + (g?.extra ?? 0) - (g?.used ?? 0));

const asGame = (def: EventDef): GameRun['def'] | null => (isEventGameKind(def.kind) && def.game ? (def as GameRun['def']) : null);

/** Lượt đang chạy của sự kiện trò chơi id, kiểm luôn mở khóa và đúng khuôn kind. */
export function findGame(state: PlayerState, id: unknown, kind: EventGameKind | null, ctx: Pick<Ctx, 'now' | 'content'>): GameRun | string {
  const run = activeEventsFor(state, ctx.now, ctx.content).find(r => r.def.id === id);
  if (!run) return 'Sự kiện chưa mở hoặc đã kết thúc';
  const def = asGame(run.def);
  if (!def || (kind && def.kind !== kind)) return 'Sự kiện này không có trò chơi đó';
  const lock = eventLocked(state, def, ctx.content);
  if (lock) return lock;
  const p = progressOf(state, def.id, run.run);
  return { def, run, p, g: gameStateOf(p, ctx.now, ctx.content) };
}

export const saveGame = (state: PlayerState, r: GameRun, g: EventGameState, ctx: Pick<Ctx, 'content'>, points = r.p.points): PlayerState =>
  withProgress(state, r.def.id, { ...r.p, points, game: g }, ctx.content);

/** Đã hết phần chơi: lô tô kín mọi tờ, ghép tranh đủ bộ. Cá ngựa chạy tiếp để lấy hạng nên không bao giờ hết. */
export function gameOver(def: EventDef, g: EventGameState | undefined): boolean {
  if (def.kind === 'loto') return (g?.loto?.sheet ?? 0) >= (def.game?.big.length ?? 0);
  return def.kind === 'ghep_tranh' && !!g?.pieces?.full;
}

/** Còn lượt để chơi (chấm đỏ của thẻ sự kiện). */
export const gameReady = (def: EventDef, p: EventProgress): boolean => {
  const d = asGame(def);
  return !!d && !gameOver(d, p.game) && turnsLeft(d.game, p.game) > 0;
};

export interface EventTurnsView {
  left: number;
  earned: number;
  daily: number;
  buy: { item: string; qty: number; left: number; have: number } | null;
  over: boolean;
}

export function eventTurnsView(state: PlayerState, r: GameRun): EventTurnsView {
  const { game } = r.def;
  return {
    left: turnsLeft(game, r.g), earned: r.g.earned, daily: game.turns.daily, over: gameOver(r.def, r.g),
    buy: game.buy ? { item: game.buy.item, qty: game.buy.qty, left: Math.max(0, game.buy.daily - r.g.bought), have: state.items[game.buy.item] ?? 0 } : null
  };
}

export function trackEventTurns(state: PlayerState, events: readonly GameEvent[], ctx: Ctx): PlayerState {
  if (events.length === 0) return state;
  let out = state;
  for (const run of activeEventsFor(state, ctx.now, ctx.content)) {
    const def = asGame(run.def);
    if (!def || (def.serverOnly && !ctx.system) || eventLocked(state, def, ctx.content)) continue;
    let n = 0;
    for (const e of events) for (const rule of def.game.turns.rules) if (eventMatches(e, rule.event, rule.filter)) n += rule.points * e.n;
    if (n <= 0) continue;
    const p = progressOf(out, def.id, run.run);
    const g = gameStateOf(p, ctx.now, ctx.content);
    const gain = Math.min(Math.floor(n), def.game.turns.daily - g.earned);
    if (gain <= 0 || gameOver(def, g)) continue;
    out = withProgress(out, def.id, { ...p, game: { ...g, earned: g.earned + gain, extra: g.extra + gain } }, ctx.content);
  }
  return out;
}

function buy(state: PlayerState, event: string, ctx: Ctx): ApplyResult {
  const r = findGame(state, event, null, ctx);
  if (typeof r === 'string') return fail(r);
  const b = r.def.game.buy;
  if (!b || b.item === 'kimcuong') return fail('Sự kiện này không bán lượt');
  if (gameOver(r.def, r.g)) return fail('Chơi hết phần rồi, giữ xu lại mà tiêu');
  if (r.g.bought >= b.daily) return fail('Hôm nay mua hết lượt rồi, mai quay lại');
  const cost: Reward = [{ item: b.item, qty: b.qty }];
  const paid = spend(state, cost, ctx);
  if (!paid) return fail(`Không đủ ${ctx.content.items[b.item]?.name ?? b.item}`);
  return ok(saveGame(paid, r, { ...r.g, bought: r.g.bought + 1, extra: r.g.extra + 1 }, ctx), { reward: [], cost, meta: { event: r.def.id, turns: 1 } });
}

function dev(state: PlayerState, cmd: Extract<EventGameCommand, { kind: 'dev_event_game' }>, ctx: Ctx): ApplyResult {
  if (!ctx.dev) return fail('Lệnh dev_event_game chỉ chạy ở bản dev');
  const r = findGame(state, cmd.event, null, ctx);
  if (typeof r === 'string') return fail(r);
  const g = { ...r.g };
  if (cmd.turns !== undefined) {
    if (!isInt(cmd.turns) || cmd.turns < 0 || cmd.turns > 500) return fail('turns phải từ 0 tới 500');
    g.extra += cmd.turns;
  }
  if (cmd.near) {
    const { loto, horse, pieces, sets } = eventGamesData;
    if (r.def.kind === 'loto') g.loto = { sheet: g.loto?.sheet ?? 0, called: Array.from({ length: loto.numbers - 1 }, (_, i) => i + 1), dry: 0 };
    if (r.def.kind === 'ca_ngua') g.horse = { pos: horse.cells.length - 1, laps: g.horse?.laps ?? 0 };
    if (r.def.kind === 'ghep_tranh') {
      const n = sets[r.def.game.set!]!.pictures.length * pieces.perPicture;
      const have = Array.from({ length: n }, (_, i) => (i % pieces.perPicture === 0 ? 0 : 3));
      g.pieces = { done: [], gaveIds: [], tookIds: [], ...g.pieces, have };
    }
  }
  return ok(saveGame(state, r, g, ctx), { reward: [], cost: [], meta: { event: r.def.id } });
}

export const eventGameFeature: FeatureModule<EventGameCommand> = {
  kinds: ['event_turn_buy', 'dev_event_game'],
  apply: (state, cmd, ctx) => (cmd.kind === 'event_turn_buy' ? buy(state, cmd.event, ctx) : dev(state, cmd, ctx))
};

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const count = (x: unknown, max = 1e6): number => (isInt(x) && x > 0 ? Math.min(max, x) : 0);
const ids = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string').slice(-200) : []);
const ints = (x: unknown, lo: number, hi: number): number[] => (Array.isArray(x) ? [...new Set(x.filter((v): v is number => isInt(v) && v >= lo && v <= hi))] : []);

/** Dọn EventProgress.game khi nạp save (migrate.ts cleanEvents gọi); hỏng thì bỏ cả nhánh. */
export function cleanEventGame(x: unknown): EventGameState | undefined {
  if (!isObj(x)) return undefined;
  const { loto, horse, pieces, sets } = eventGamesData;
  const out: EventGameState = { extra: count(x['extra']), used: count(x['used']), day: typeof x['day'] === 'string' ? x['day'] : '', earned: count(x['earned']), bought: count(x['bought']) };
  const l = x['loto'];
  if (isObj(l)) out.loto = { sheet: count(l['sheet'], 20), called: ints(l['called'], 1, loto.numbers), dry: count(l['dry']) };
  const h = x['horse'];
  if (isObj(h)) out.horse = { pos: count(h['pos'], horse.cells.length - 1), laps: count(h['laps']) };
  const q = x['pieces'];
  if (isObj(q) && Array.isArray(q['have'])) {
    const max = Math.max(...Object.values(sets).map(s => s.pictures.length));
    const ask = q['ask'];
    const gave = q['gave'];
    out.pieces = {
      have: Array.from({ length: max * pieces.perPicture }, (_, i) => count((q['have'] as unknown[])[i])),
      done: ints(q['done'], 0, max - 1), gaveIds: ids(q['gaveIds']), tookIds: ids(q['tookIds']),
      ...(q['full'] === true ? { full: true as const } : {}),
      ...(isObj(ask) && typeof ask['day'] === 'string' && isInt(ask['piece']) ? { ask: { day: ask['day'], piece: ask['piece'] } } : {}),
      ...(isObj(gave) && typeof gave['day'] === 'string' ? { gave: { day: gave['day'], n: count(gave['n']) } } : {})
    };
  }
  return out;
}
