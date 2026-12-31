// Ghép Tranh: 4 bức x 9 mảnh.
//   - piece_open mở túi ra mảnh ngẫu nhiên; piece_swap đổi 3 mảnh thừa lấy một mảnh thiếu.
//   - piece_ask, piece_give, piece_take xin và tặng qua server (hook pieces của apps/api điền ctx.ext.pieces); offline bị từ chối.
//   - Bức đủ 9 mảnh thì trả thưởng ngay ở lệnh làm nó đủ, đủ bốn bức trả thêm big và khung.
import { eventGamesData, mergeReward } from '@nxt/data';
import type { PictureSet, Reward } from '@nxt/data';
import type { ApplyResult } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { PlayerState } from '../state';
import { dayKey } from '../reducers/daily';
import { grant } from '../reducers/items';
import { fail, isInt, ok } from '../reducers/util';
import { eventTurnsView, findGame, saveGame, turnsLeft } from './event-game';
import type { EventGameState, EventTurnsView, GameRun, PiecesState } from './event-game';
import { cosmeticOwned } from './meme';
import type { FeatureModule } from './types';

/** Một lời xin: mỗi người một lời mỗi ngày của một lượt sự kiện. */
export const pieceAskId = (playerId: string, day: string): string => `${playerId}:${day}`;

export interface PiecesExt {
  /** Lời xin đã giữ chỗ cho lệnh piece_give; error là lý do không tặng được. */
  give?: { id: string; run: string; piece: number } | { error: string };
  /** Mảnh người khác đã tặng, chưa đánh dấu nhận. */
  take?: { id: string; run: string; piece: number }[];
  /** Có server để ghi lời xin. */
  ask?: true;
}

export type PiecesCommand =
  | { kind: 'piece_open'; event: string; count?: number }
  | { kind: 'piece_swap'; event: string; want: number }
  | { kind: 'piece_ask'; event: string; piece: number }
  | { kind: 'piece_give'; event: string; to: string; day: string }
  | { kind: 'piece_take'; event: string };

const PER = eventGamesData.pieces.perPicture;
const setOf = (r: GameRun): PictureSet => eventGamesData.sets[r.def.game.set!]!;
const sizeOf = (r: GameRun): number => setOf(r).pictures.length * PER;

function piecesOf(r: GameRun): PiecesState {
  const p = r.g.pieces;
  const have = Array.from({ length: sizeOf(r) }, (_, i) => p?.have[i] ?? 0);
  return p ? { ...p, have } : { have, done: [], gaveIds: [], tookIds: [] };
}

const spareOf = (have: readonly number[]): number => have.reduce((n, x) => n + Math.max(0, x - 1), 0);

export interface PiecesView {
  turns: EventTurnsView;
  run: string;
  set: string;
  pictures: { item: string; have: number[]; count: number; done: boolean }[];
  frame: string;
  full: boolean;
  spare: number;
  swap: number;
  perBag: number;
  /** Mảnh xin hôm nay, null là chưa xin. */
  asked: number | null;
  /** Mảnh xin hôm nay đã nhận về. */
  askGot: boolean;
  giveLeft: number;
  small: Reward;
  big: Reward;
}

export function piecesView(state: PlayerState, event: string, opts: { now: number; content: GameContent }): PiecesView | null {
  const r = findGame(state, event, 'ghep_tranh', opts);
  if (typeof r === 'string') return null;
  const day = dayKey(opts.now, opts.content.economy.daily);
  const p = piecesOf(r);
  const set = setOf(r);
  return {
    turns: eventTurnsView(state, r), run: r.run.run, set: r.def.game.set!, frame: set.frame, full: !!p.full,
    pictures: set.pictures.map((item, i) => {
      const have = p.have.slice(i * PER, (i + 1) * PER);
      return { item, have, count: have.filter(n => n > 0).length, done: p.done.includes(i) };
    }),
    spare: spareOf(p.have), swap: eventGamesData.pieces.swap, perBag: r.def.game.perBag ?? 1,
    asked: p.ask?.day === day ? p.ask.piece : null,
    askGot: p.tookIds.some(id => id.endsWith(`:${day}`)),
    giveLeft: Math.max(0, eventGamesData.pieces.givePerDay - (p.gave?.day === day ? p.gave.n : 0)),
    small: r.def.game.small, big: r.def.game.big[0] ?? []
  };
}

/** Đồ trang trí chưa có thì trao, có rồi (bộ tranh lặp lại mỗi năm) thì trả quà thay. */
const cosmetic = (state: PlayerState, item: string, instead: Reward): Reward => (cosmeticOwned(state, item) ? instead : [{ item, qty: 1 }]);

/** Ghi kho mảnh mới, trả thưởng các bức vừa đủ. */
function settle(state: PlayerState, r: GameRun, g: EventGameState, p: PiecesState, base: Reward, meta: Record<string, string | number | boolean>, ctx: Ctx): ApplyResult {
  const set = setOf(r);
  const { ownedPicture, ownedFrame } = eventGamesData.pieces;
  const reward = [...base];
  const fresh = set.pictures.flatMap((_, i) => (!p.done.includes(i) && p.have.slice(i * PER, (i + 1) * PER).every(n => n > 0) ? [i] : []));
  for (const i of fresh) reward.push(...r.def.game.small, ...cosmetic(state, set.pictures[i]!, ownedPicture));
  const next: PiecesState = { ...p, done: [...p.done, ...fresh] };
  const full = !p.full && next.done.length === set.pictures.length;
  if (full) {
    reward.push(...(r.def.game.big[0] ?? []), ...cosmetic(state, set.frame, ownedFrame));
    next.full = true;
  }
  const merged = mergeReward(reward);
  const granted = grant(saveGame(state, r, { ...g, pieces: next }, ctx), merged, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, { reward: merged, cost: [], meta: { event: r.def.id, run: r.run.run, ...meta, done: fresh.join(','), full } });
}

function open(state: PlayerState, r: GameRun, count: number, ctx: Ctx): ApplyResult {
  if (r.g.pieces?.full) return fail('Đủ bốn bức rồi, không cần mở thêm túi');
  if (!isInt(count) || count < 1 || count > 100) return fail('Số túi mở phải từ 1 tới 100');
  if (turnsLeft(r.def.game, r.g) < count) return fail('Hết túi mảnh, làm nhiệm vụ hoặc Săn Boss để lấy thêm');
  const p = piecesOf(r);
  const have = [...p.have];
  const got: number[] = [];
  const isNew: number[] = [];
  let used = 0;
  // Mở nhiều túi thì dừng ngay khi đủ bộ để không tốn túi thừa.
  while (used < count && have.some(n => n === 0)) {
    used++;
    for (let k = 0; k < (r.def.game.perBag ?? 1); k++) {
      const i = ctx.rng.int(have.length);
      if (have[i] === 0) isNew.push(i);
      have[i]!++;
      got.push(i);
    }
  }
  return settle(state, r, { ...r.g, used: r.g.used + used }, { ...p, have }, [], { got: got.join(','), isNew: isNew.join(',') }, ctx);
}

function swap(state: PlayerState, r: GameRun, want: number, ctx: Ctx): ApplyResult {
  const p = piecesOf(r);
  if (!isInt(want) || want < 0 || want >= p.have.length) return fail('Không có mảnh này');
  if (p.have[want]! > 0) return fail('Mảnh này có rồi, đổi mảnh đang thiếu thôi');
  const n = eventGamesData.pieces.swap;
  if (spareOf(p.have) < n) return fail(`Cần ${n} mảnh thừa để đổi`);
  const have = [...p.have];
  for (let k = 0; k < n; k++) have[have.indexOf(Math.max(...have))]!--;
  have[want] = 1;
  return settle(state, r, r.g, { ...p, have }, [], { got: String(want), isNew: String(want), swapped: n }, ctx);
}

const OFFLINE = 'Xin và tặng mảnh cần kết nối mạng';

function ask(state: PlayerState, r: GameRun, piece: number, ctx: Ctx): ApplyResult {
  if (!ctx.ext?.pieces?.ask) return fail(OFFLINE);
  const p = piecesOf(r);
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  if (!isInt(piece) || piece < 0 || piece >= p.have.length) return fail('Không có mảnh này');
  if (p.ask?.day === day) return fail('Hôm nay xin rồi, mai xin tiếp');
  if (p.have[piece]! > 0) return fail('Mảnh này có rồi, xin mảnh đang thiếu thôi');
  return settle(state, r, r.g, { ...p, ask: { day, piece } }, [], { piece, day }, ctx);
}

function give(state: PlayerState, r: GameRun, ctx: Ctx): ApplyResult {
  const x = ctx.ext?.pieces?.give;
  if (!x) return fail(OFFLINE);
  if ('error' in x) return fail(x.error);
  if (x.run !== r.run.run) return fail('Lời xin này của đợt trước rồi');
  const p = piecesOf(r);
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  const n = p.gave?.day === day ? p.gave.n : 0;
  if (p.gaveIds.includes(x.id)) return fail('Đã tặng mảnh này rồi');
  if (n >= eventGamesData.pieces.givePerDay) return fail('Hôm nay tặng đủ rồi, mai tặng tiếp');
  if ((p.have[x.piece] ?? 0) < 2) return fail('Không có mảnh thừa loại này để tặng');
  const have = p.have.map((v, i) => (i === x.piece ? v - 1 : v));
  return settle(state, r, r.g, { ...p, have, gave: { day, n: n + 1 }, gaveIds: [...p.gaveIds, x.id] }, eventGamesData.pieces.giveThanks, { piece: x.piece, ask: x.id }, ctx);
}

function take(state: PlayerState, r: GameRun, ctx: Ctx): ApplyResult {
  const list = ctx.ext?.pieces?.take;
  if (!list) return fail(OFFLINE);
  const p = piecesOf(r);
  const mine = list.filter(x => x.run === r.run.run && x.piece >= 0 && x.piece < p.have.length);
  if (mine.length === 0) return fail('Chưa có ai tặng mảnh');
  const fresh = mine.filter(x => !p.tookIds.includes(x.id));
  const have = [...p.have];
  const isNew = fresh.filter(x => have[x.piece] === 0).map(x => x.piece);
  for (const x of fresh) have[x.piece]!++;
  return settle(state, r, r.g, { ...p, have, tookIds: [...p.tookIds, ...fresh.map(x => x.id)] }, [], { got: fresh.map(x => x.piece).join(','), isNew: isNew.join(','), ids: mine.map(x => x.id).join(',') }, ctx);
}

export const piecesFeature: FeatureModule<PiecesCommand> = {
  kinds: ['piece_open', 'piece_swap', 'piece_ask', 'piece_give', 'piece_take'],
  apply(state, cmd, ctx) {
    const r = findGame(state, cmd.event, 'ghep_tranh', ctx);
    if (typeof r === 'string') return fail(r);
    switch (cmd.kind) {
      case 'piece_open': return open(state, r, cmd.count ?? 1, ctx);
      case 'piece_swap': return swap(state, r, cmd.want, ctx);
      case 'piece_ask': return ask(state, r, cmd.piece, ctx);
      case 'piece_give': return give(state, r, ctx);
      case 'piece_take': return take(state, r, ctx);
    }
  }
};
