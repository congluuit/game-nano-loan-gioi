// Độ thân mật tướng (số liệu ở @nxt/data intimacy.ts).
//   - intimacyFromBattle: sau submit_battle thắng (apply gọi qua afterDot4), mỗi tướng đang sở hữu trong đội phe ta của trận được
//     battlePoints, tối đa battleDailyCap mỗi tướng mỗi ngày game, và đếm thêm một trận thắng (wins, thống kê không trần). Tướng khách, tướng mượn không tính. Không trừ cộng tài nguyên.
//   - intimacy_gift { heroId, gift }: tướng đang sở hữu, quà có trong intimacy.json, còn lượt tặng hôm nay (giftsPerDay mọi tướng),
//     trừ giá quà, cộng điểm. meta: heroId, gift, exp, level.
//   - intimacy_claim { heroId }: nhận thưởng bậc kế tiếp chưa nhận (claimed + 1) khi đã đủ điểm. meta: heroId, level.
// Nhánh state.intimacy tùy chọn; day lệch ngày game hiện tại thì battle, gifts đọc như rỗng.
import { intimacyData, intimacyGift, intimacyLevel, intimacyReward } from '@nxt/data';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { HeroId, HeroIntimacy, IntimacyState, PlayerState } from '../state';
import { dayKey } from './daily';
import { grant, spend } from './items';
import { shardItem } from './progression';
import { fail, ok } from './util';

const EMPTY: IntimacyState = { day: '', battle: {}, gifts: 0, heroes: {} };

function today(s: IntimacyState, day: string): IntimacyState {
  return s.day === day ? s : { ...s, day, battle: {}, gifts: 0 };
}

export function heroIntimacy(state: PlayerState, heroId: HeroId): HeroIntimacy {
  return state.intimacy?.heroes[heroId] ?? { exp: 0, claimed: 0 };
}

export interface IntimacyView {
  exp: number;
  level: number;
  /** Điểm của bậc kế (null khi đã tối đa). */
  next: number | null;
  /** Điểm của bậc hiện tại (0 ở bậc 0). */
  base: number;
  claimed: number;
  /** Có bậc đã đủ điểm mà chưa nhận. */
  claimable: boolean;
  /** Lượt tặng quà còn lại hôm nay (mọi tướng). */
  giftsLeft: number;
  /** Điểm trận đã nhận hôm nay của tướng này. */
  battleToday: number;
  /** Số trận thắng có tướng trong đội. */
  wins: number;
}

export function intimacyView(state: PlayerState, heroId: HeroId, now: number, content: GameContent): IntimacyView {
  const day = dayKey(now, content.economy.daily);
  const s = today(state.intimacy ?? EMPTY, day);
  const h = heroIntimacy(state, heroId);
  const level = intimacyLevel(h.exp);
  const d = intimacyData;
  return {
    exp: h.exp, level, next: d.levels[level]?.points ?? null, base: level > 0 ? d.levels[level - 1]!.points : 0, claimed: h.claimed,
    claimable: h.claimed < level, giftsLeft: Math.max(0, d.giftsPerDay - s.gifts), battleToday: s.battle[heroId] ?? 0, wins: h.wins ?? 0
  };
}

/** Số tướng có bậc thân mật chưa nhận thưởng (chấm đỏ). */
export function intimacyClaimableCount(state: PlayerState): number {
  let n = 0;
  for (const [id, h] of Object.entries(state.intimacy?.heroes ?? {})) if (state.heroes[id] && h.claimed < intimacyLevel(h.exp)) n++;
  return n;
}

/** Cộng điểm trận cho các tướng heroIds (bỏ tướng không sở hữu, trùng). Trả state cũ khi không đổi gì. */
export function intimacyFromBattle(state: PlayerState, heroIds: readonly HeroId[], ctx: Pick<Ctx, 'now' | 'content'>): PlayerState {
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  const d = intimacyData;
  let s = today(state.intimacy ?? EMPTY, day);
  let changed = false;
  for (const id of new Set(heroIds)) {
    if (!state.heroes[id]) continue;
    const got = s.battle[id] ?? 0;
    const add = Math.max(0, Math.min(d.battlePoints, d.battleDailyCap - got));
    const h = s.heroes[id] ?? { exp: 0, claimed: 0 };
    // Trận thắng luôn đếm (thống kê), điểm thì có trần mỗi ngày.
    s = { ...s, battle: add ? { ...s.battle, [id]: got + add } : s.battle, heroes: { ...s.heroes, [id]: { ...h, exp: h.exp + add, wins: (h.wins ?? 0) + 1 } } };
    changed = true;
  }
  return changed ? { ...state, intimacy: s } : state;
}

export function intimacyGiftCmd(state: PlayerState, cmd: Extract<Command, { kind: 'intimacy_gift' }>, ctx: Ctx) {
  if (typeof cmd.heroId !== 'string' || !state.heroes[cmd.heroId]) return fail('Chưa có tướng này để tặng quà');
  const gift = typeof cmd.gift === 'string' ? intimacyGift(cmd.gift) : undefined;
  if (!gift) return fail('Không có món quà này');
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  const s = today(state.intimacy ?? EMPTY, day);
  if (s.gifts >= intimacyData.giftsPerDay) return fail(`Hôm nay tặng đủ ${intimacyData.giftsPerDay} lần rồi, mai tặng tiếp`);
  const paid = spend(state, gift.cost, ctx);
  if (!paid) return fail(`Không đủ ${gift.cost.map(c => ctx.content.items[c.item]?.name ?? c.item).join(', ')} để mua ${gift.name}`);
  const h = s.heroes[cmd.heroId] ?? { exp: 0, claimed: 0 };
  const exp = h.exp + gift.points;
  const next: IntimacyState = { ...s, gifts: s.gifts + 1, heroes: { ...s.heroes, [cmd.heroId]: { ...h, exp } } };
  return ok({ ...paid, intimacy: next }, { reward: [], cost: gift.cost, meta: { heroId: cmd.heroId, gift: gift.id, exp, level: intimacyLevel(exp) } });
}

export function intimacyClaim(state: PlayerState, cmd: Extract<Command, { kind: 'intimacy_claim' }>, ctx: Ctx) {
  if (typeof cmd.heroId !== 'string' || !state.heroes[cmd.heroId]) return fail('Chưa có tướng này');
  const s = state.intimacy ?? EMPTY;
  const h = s.heroes[cmd.heroId] ?? { exp: 0, claimed: 0 };
  const level = h.claimed + 1;
  if (level > intimacyLevel(h.exp)) return fail('Chưa đủ thân để nhận quà bậc này');
  const reward = intimacyReward(level, cmd.heroId, shardItem);
  const g = grant({ ...state, intimacy: { ...s, heroes: { ...s.heroes, [cmd.heroId]: { ...h, claimed: level } } } }, reward, ctx);
  if (!g.ok) return fail(g.error);
  return ok(g.state, { reward, cost: [], meta: { heroId: cmd.heroId, level } });
}

export function devIntimacy(state: PlayerState, cmd: Extract<Command, { kind: 'dev_intimacy' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_intimacy chỉ chạy ở bản dev');
  if (!state.heroes[cmd.heroId]) return fail('Chưa có tướng này');
  const s = state.intimacy ?? EMPTY;
  const h = s.heroes[cmd.heroId] ?? { exp: 0, claimed: 0 };
  const exp = Math.max(0, Math.floor(cmd.exp));
  return ok({ ...state, intimacy: { ...s, heroes: { ...s.heroes, [cmd.heroId]: { exp, claimed: Math.min(h.claimed, intimacyLevel(exp)) } } } }, { reward: [], cost: [] });
}
