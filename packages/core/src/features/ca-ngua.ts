// Cá Ngựa: một ngựa chạy vòng 40 ô, xúc xắc do server đổ. Ô chỉ có tác dụng khi ngựa dừng lại nhờ xúc xắc, không
// tính ô bị đẩy tới. Thưởng ô và thưởng vòng dừng sau game.big.length vòng; EventProgress.points là quãng đường xa nhất để xếp hạng.
import { eventGamesData, mergeReward } from '@nxt/data';
import type { HorseCell, Reward } from '@nxt/data';
import type { ApplyResult } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { PlayerState } from '../state';
import { grant } from '../reducers/items';
import { fail, ok } from '../reducers/util';
import { eventTurnsView, findGame, saveGame, turnsLeft } from './event-game';
import type { EventTurnsView } from './event-game';
import type { FeatureModule } from './types';

export type HorseCommand = { kind: 'horse_roll'; event: string };

export interface HorseView {
  turns: EventTurnsView;
  run: string;
  pos: number;
  laps: number;
  /** Số vòng có thưởng. */
  max: number;
  cells: readonly HorseCell[];
  small: Reward;
  chest: Reward;
  big: Reward[];
}

/** Điểm bảng đua ngựa thành số vòng và ô. */
export const horseScore = (points: number): { lap: number; cell: number } => {
  const n = eventGamesData.horse.cells.length;
  return { lap: Math.floor(points / n), cell: points % n };
};

export function horseView(state: PlayerState, event: string, opts: { now: number; content: GameContent }): HorseView | null {
  const r = findGame(state, event, 'ca_ngua', opts);
  if (typeof r === 'string') return null;
  const { small, chest, big } = r.def.game;
  const h = r.g.horse ?? { pos: 0, laps: 0 };
  return { turns: eventTurnsView(state, r), run: r.run.run, ...h, max: big.length, cells: eventGamesData.horse.cells, small, chest: chest ?? [], big };
}

function roll(state: PlayerState, event: string, ctx: Ctx): ApplyResult {
  const r = findGame(state, event, 'ca_ngua', ctx);
  if (typeof r === 'string') return fail(r);
  const { game } = r.def;
  if (turnsLeft(game, r.g) <= 0) return fail('Hết xúc xắc, làm nhiệm vụ ngày để lấy thêm');
  const { cells, back, fwd } = eventGamesData.horse;
  const h = r.g.horse ?? { pos: 0, laps: 0 };
  const dice = ctx.rng.int(6) + 1;
  const far = h.pos + dice;
  const lapped = far >= cells.length;
  const laps = h.laps + (lapped ? 1 : 0);
  const land = far % cells.length;
  const cell = cells[land]!;
  const pos = cell === 'back' ? land - back : cell === 'fwd' ? land + fwd : land;
  const pays = laps < game.big.length;
  const reward = mergeReward([
    ...(lapped ? game.big[laps - 1] ?? [] : []),
    ...(pays && cell === 'gift' ? game.small : []), ...(pays && cell === 'chest' ? game.chest ?? [] : [])
  ]);
  const g = { ...r.g, used: r.g.used + 1, extra: r.g.extra + (cell === 'again' ? 1 : 0), horse: { pos, laps } };
  const points = Math.max(r.p.points, laps * cells.length + pos);
  const granted = grant(saveGame(state, r, g, ctx, points), reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, { reward, cost: [], meta: { event: r.def.id, dice, from: h.pos, land, pos, cell, lap: lapped ? laps : 0 } });
}

export const horseFeature: FeatureModule<HorseCommand> = { kinds: ['horse_roll'], apply: (state, cmd, ctx) => roll(state, cmd.event, ctx) };
