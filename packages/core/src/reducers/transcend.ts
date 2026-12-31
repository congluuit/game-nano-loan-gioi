// Siêu Việt; số liệu ở progression.json (transcend, transcendMult, transcendSkill).
//   - transcendStatus: trạng thái cho phần Siêu Việt ở màn Tướng chi tiết (bậc, chi phí, hệ số, chiêu thứ 4).
//   - transcend: lên một bậc (luật ở commands.ts): SSR hoặc UR sở hữu, đủ progression.transcend.star sao, dưới max, tiêu
//     cost[bậc hiện tại] (Tinh Thể Siêu Việt và vàng). meta level là bậc mới (sự kiện hero_transcended). Thông điệp thiếu ghi từng
//     món cần và có.
// UR: Siêu Việt như SSR (cùng giá, cùng transcendMult), không thêm chiêu thứ 5; chiêu thứ 4 (Chiêu Thiên
// Mệnh) có từ 1 sao, mỗi bậc giảm hồi progression.transcendSkill.urCut giây.
import { ascendOf, mergeReward } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { hasTcSkill, tcCooldownOf } from '@nxt/sim';
import type { TranscendSkillDef } from '@nxt/sim';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { HeroId, PlayerState } from '../state';
import { spend } from './items';
import { fail, ok } from './util';

export interface TranscendStatus {
  /** Bậc hiện tại (0 là chưa). */
  level: number;
  max: number;
  /** Tướng SSR hoặc UR (chỉ hai bậc này Siêu Việt được). */
  eligible: boolean;
  /** Sao cần để Siêu Việt. */
  star: number;
  /** Lý do chưa lên bậc được (rỗng là được, trừ thiếu tài nguyên xem canPay). */
  block: string;
  /** Chi phí lên bậc kế; null là đã tối đa hoặc không đủ điều kiện bậc. */
  cost: Reward | null;
  canPay: boolean;
  /** Hệ số chỉ số ở bậc hiện tại và bậc kế (null là đã tối đa). */
  mult: number;
  nextMult: number | null;
  /** Chiêu Siêu Việt của tướng (null là tướng không có trong dữ liệu). */
  skill: TranscendSkillDef | null;
  /** Bậc mở chiêu Siêu Việt và chiêu đã mở chưa (UR: 0 và luôn mở, Chiêu Thiên Mệnh có từ 1 sao). */
  skillUnlock: number;
  skillOpen: boolean;
  /** Giây hồi chiêu thứ 4 ở bậc hiện tại và bậc kế (UR giảm theo bậc; null là không có chiêu hoặc đã tối đa). */
  skillCooldown: number | null;
  nextSkillCooldown: number | null;
}

export function transcendStatus(state: PlayerState, heroId: HeroId, content: GameContent): TranscendStatus | null {
  const def = content.sim.heroes[heroId];
  if (!def) return null;
  const p = content.progression;
  const t = p.transcend;
  const h = state.heroes[heroId];
  const level = h ? Math.min(t.max, Math.max(0, h.transcend | 0)) : 0;
  const eligible = (def.rarity === 'SSR' || def.rarity === 'UR') && !def.monster;
  const cost = eligible && level < t.max ? t.cost[level] ?? null : null;
  const block = !eligible ? 'Chỉ tướng SSR, UR Siêu Việt được'
    : !h ? 'Chưa sở hữu tướng'
      : level >= t.max ? 'Đã tối đa'
        : h.star < t.star ? `Cần ${t.star} sao` : '';
  // Thăng UR: SSR đã thăng theo luật UR (chiêu thứ 4 mở sẵn, hồi riêng ở ascend.json, giảm urCut mỗi bậc).
  const asc = def.rarity === 'SSR' && !!h?.ascended;
  const ur = def.rarity === 'UR' || asc;
  const skillUnlock = ur ? 0 : p.transcendSkill?.unlock ?? 1;
  const mult = p.transcendMult[Math.min(level, p.transcendMult.length - 1)] ?? 1;
  const tc = def.transcend ?? null;
  const override = asc ? ascendOf(heroId)?.cooldown : undefined;
  const cd = (lv: number) => (tc && p.transcendSkill ? tcCooldownOf(def, tc, lv, p.transcendSkill, asc, override) : null);
  return {
    level, max: t.max, eligible, star: t.star, block, cost,
    canPay: !!cost && cost.every(c => (state.items[c.item] ?? 0) >= c.qty),
    mult, nextMult: level < t.max ? p.transcendMult[Math.min(level + 1, p.transcendMult.length - 1)] ?? null : null,
    skill: tc, skillUnlock, skillOpen: hasTcSkill(def, level, p, asc),
    skillCooldown: cd(level), nextSkillCooldown: level < t.max ? cd(level + 1) : null
  };
}

export function transcendHero(state: PlayerState, cmd: Extract<Command, { kind: 'transcend' }>, ctx: Ctx) {
  const st = transcendStatus(state, cmd.heroId, ctx.content);
  if (!st) return fail(`Không có tướng ${cmd.heroId}`);
  const name = ctx.content.sim.heroes[cmd.heroId]?.name ?? cmd.heroId;
  if (!st.eligible) return fail(`${name} không phải SSR hay UR, không Siêu Việt được`);
  if (!state.heroes[cmd.heroId]) return fail(`Chưa sở hữu tướng ${name}`);
  if (st.level >= st.max) return fail('Siêu Việt đã tối đa');
  if (st.block) return fail(`${st.block} để Siêu Việt`);
  const cost = st.cost;
  if (!cost) return fail('Thiếu chi phí Siêu Việt trong dữ liệu');
  const paid = spend(state, cost, ctx);
  if (!paid) {
    const lines = mergeReward(cost)
      .filter(c => (state.items[c.item] ?? 0) < c.qty)
      .map(c => `${ctx.content.items[c.item]?.name ?? c.item} (cần ${c.qty}, có ${state.items[c.item] ?? 0})`);
    return fail(`Không đủ ${lines.join('; ')}`);
  }
  const level = st.level + 1;
  const heroes = { ...paid.heroes, [cmd.heroId]: { ...paid.heroes[cmd.heroId]!, transcend: level } };
  return ok({ ...paid, heroes }, { reward: [], cost: mergeReward(cost), meta: { level } });
}
