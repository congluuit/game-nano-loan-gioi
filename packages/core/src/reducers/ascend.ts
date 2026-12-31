// Thăng UR; số liệu ở ascend.json (@nxt/data ascendData, ascendOf).
//   - ascendStatus: trạng thái cho tab Thăng UR ở màn Tướng chi tiết (điều kiện, chi phí, chiêu Thiên Mệnh và hồi khi thăng).
//   - ascendHero (lệnh ascend_hero): SSR sở hữu có trong ascend.json, đủ ascendData.star sao, đã thức tỉnh nếu ascendData.awakened,
//     chưa thăng; tiêu ascendData.cost, đặt HeroState.ascended. meta title (danh hiệu mới).
// Sau khi thăng: heroInput truyền ascended (và tcCooldown nếu ascend.json ghi), heroTier ở client trả UR, Lục tính hàng UR,
// transcendStatus theo luật UR. Sao, mảnh vẫn theo bảng SSR.
import { ascendData, ascendOf, mergeReward } from '@nxt/data';
import type { AscendHeroDef, Reward } from '@nxt/data';
import { tcCooldownOf } from '@nxt/sim';
import type { TranscendSkillDef } from '@nxt/sim';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { HeroId, PlayerState } from '../state';
import { spend } from './items';
import { fail, ok } from './util';

export interface AscendStatus {
  /** Định nghĩa thăng của tướng (danh hiệu, câu thoại, hồi riêng). */
  def: AscendHeroDef;
  /** Đã thăng. */
  ascended: boolean;
  owned: boolean;
  star: number;
  needStar: number;
  awakened: boolean;
  needAwakened: boolean;
  cost: Reward;
  canPay: boolean;
  /** Lý do chưa thăng được (rỗng là được nếu canPay); đã thăng thì 'Đã thăng'. */
  block: string;
  /** Chiêu Thiên Mệnh (chiêu thứ 4 có sẵn của tướng) và giây hồi ở bậc Siêu Việt hiện tại khi đã thăng. */
  skill: TranscendSkillDef | null;
  cooldown: number | null;
}

/** Trạng thái thăng UR của tướng; null khi tướng không có trong ascend.json. */
export function ascendStatus(state: PlayerState, heroId: HeroId, content: GameContent): AscendStatus | null {
  const ad = ascendOf(heroId);
  const def = content.sim.heroes[heroId];
  if (!ad || !def) return null;
  const h = state.heroes[heroId];
  const cost = ascendData.cost;
  const canPay = cost.every(c => (state.items[c.item] ?? 0) >= c.qty);
  const star = h?.star ?? 0;
  const awakened = !!h?.awakened;
  const ascended = !!h?.ascended;
  const block = ascended ? 'Đã thăng'
    : def.rarity !== 'SSR' ? 'Chỉ SSR thăng được'
      : !h ? 'Chưa sở hữu tướng'
        : star < ascendData.star ? `Cần ${ascendData.star} sao`
          : ascendData.awakened && !awakened ? 'Cần Thức Tỉnh' : '';
  const tc = def.transcend ?? null;
  const ts = content.progression.transcendSkill;
  const cooldown = tc && ts ? tcCooldownOf(def, tc, h?.transcend ?? 0, ts, true, ad.cooldown) : null;
  return {
    def: ad, ascended, owned: !!h, star, needStar: ascendData.star, awakened, needAwakened: ascendData.awakened,
    cost, canPay, block, skill: tc, cooldown
  };
}

export function ascendHero(state: PlayerState, cmd: Extract<Command, { kind: 'ascend_hero' }>, ctx: Ctx) {
  const name = ctx.content.sim.heroes[cmd.heroId]?.name ?? cmd.heroId;
  const st = ascendStatus(state, cmd.heroId, ctx.content);
  if (!st) return fail(`${name} không thăng UR được`);
  if (st.ascended) return fail(`${name} đã thăng UR`);
  if (st.block) return fail(`${st.block} để thăng UR`);
  const paid = spend(state, st.cost, ctx);
  if (!paid) {
    const lines = mergeReward(st.cost)
      .filter(c => (state.items[c.item] ?? 0) < c.qty)
      .map(c => `${ctx.content.items[c.item]?.name ?? c.item} (cần ${c.qty}, có ${state.items[c.item] ?? 0})`);
    return fail(`Không đủ ${lines.join('; ')}`);
  }
  const heroes = { ...paid.heroes, [cmd.heroId]: { ...paid.heroes[cmd.heroId]!, ascended: true } };
  return ok({ ...paid, heroes }, { reward: [], cost: mergeReward(st.cost), meta: { title: st.def.title } });
}
