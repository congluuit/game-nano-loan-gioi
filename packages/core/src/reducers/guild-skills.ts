// Kỹ năng bang (số liệu ở @nxt/data guild_skills.ts).
//   - guild_skill_up { skill }: đang ở bang (state.guild.id) và ctx.ext.guild cùng bang (server cấp, có cấp bang); cấp mới không
//     vượt guildSkillCap theo cấp bang và tối đa của kỹ năng; trừ Công Đức theo bảng giá. meta: skill, level, cap.
//   - guildSkillBonus: Bonus thêm cho một tướng theo vai, chỉ khi đang ở bang. Rỗng khi chưa học hay không ở bang, nên đầu vào sim
//     của người chưa học không đổi.
//   - guildIdleExtra: phần thưởng treo máy cộng thêm (vàng, kinh nghiệm) cho một reward treo máy, chỉ khi đang ở bang. apply gọi qua
//     afterDot4 sau claim_idle, quick_idle thành công.
import { guildIdleBonus, guildRoleBonus, guildSkillCap, guildSkillCost, guildSkillDef, guildSkillDefs, guildSkillsData } from '@nxt/data';
import type { Reward } from '@nxt/data';
import type { Bonus } from '@nxt/sim';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { HeroId, PlayerState } from '../state';
import { spend } from './items';
import { fail, ok } from './util';

export function guildSkillLevels(state: PlayerState): Readonly<Record<string, number>> {
  return state.guildSkills ?? {};
}

/** Kỹ năng bang có hiệu lực: đang ở bang. */
export function guildSkillsActive(state: PlayerState): boolean {
  return !!state.guild?.id && !!state.guildSkills && Object.keys(state.guildSkills).length > 0;
}

/** Bonus kỹ năng vai cho tướng heroId (rỗng khi không có hiệu lực). */
export function guildSkillBonus(state: PlayerState, heroId: HeroId, content: GameContent): Bonus[] {
  if (!guildSkillsActive(state)) return [];
  const role = content.sim.heroes[heroId]?.role;
  return role ? guildRoleBonus(guildSkillLevels(state), role) : [];
}

/** Phần cộng thêm cho reward treo máy (chỉ vật phẩm có kỹ năng tiện ích), rỗng khi không có hiệu lực. */
export function guildIdleExtra(state: PlayerState, reward: Reward): Reward {
  if (!guildSkillsActive(state)) return [];
  const out: Reward = [];
  for (const r of reward) {
    const k = guildIdleBonus(guildSkillLevels(state), r.item);
    const add = Math.floor(r.qty * k);
    if (add > 0) out.push({ item: r.item, qty: add });
  }
  return out;
}

export interface GuildSkillView {
  id: string;
  level: number;
  max: number;
  /** Cấp tối đa theo cấp bang hiện tại. */
  cap: number;
  /** Giá lên cấp kế (null khi đã tối đa). */
  cost: number | null;
}

/** Bảng kỹ năng cho màn Bang theo cấp bang guildLevel. */
export function guildSkillsView(state: PlayerState, guildLevel: number): GuildSkillView[] {
  const lv = guildSkillLevels(state);
  return guildSkillDefs().map(d => {
    const level = lv[d.id] ?? 0;
    return { id: d.id, level, max: d.max, cap: guildSkillCap(d, guildLevel), cost: guildSkillCost(d, level + 1) };
  });
}

/** Học lên một cấp (mô tả ở đầu file). */
export function guildSkillUp(state: PlayerState, cmd: Extract<Command, { kind: 'guild_skill_up' }>, ctx: Ctx) {
  const def = typeof cmd.skill === 'string' ? guildSkillDef(cmd.skill) : undefined;
  if (!def) return fail('Không có kỹ năng bang này');
  const g = ctx.ext?.guild;
  if (!state.guild.id || !g || g.id !== state.guild.id) return fail('Phải ở trong bang mới học được kỹ năng bang');
  const level = (state.guildSkills?.[def.id] ?? 0) + 1;
  const cap = guildSkillCap(def, g.level);
  if (level > def.max) return fail('Kỹ năng này đã học tới cấp cao nhất');
  if (level > cap) return fail(`Bang cần lên cấp ${level} để học cấp ${level} của kỹ năng này`);
  const price = guildSkillCost(def, level);
  if (price === null) return fail('Không có giá cho cấp này');
  const cost: Reward = [{ item: guildSkillsData.currency, qty: price }];
  const paid = spend(state, cost, ctx);
  if (!paid) return fail('Không đủ Công Đức');
  const next: PlayerState = { ...paid, guildSkills: { ...(state.guildSkills ?? {}), [def.id]: level } };
  return ok(next, { reward: [], cost, meta: { skill: def.id, level, cap } });
}

/** Dev: đặt cấp kỹ năng bang (bỏ qua cấp bang và giá). */
export function devGuildSkill(state: PlayerState, cmd: Extract<Command, { kind: 'dev_guild_skill' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_guild_skill chỉ chạy ở bản dev');
  const def = guildSkillDef(cmd.skill);
  if (!def) return fail('Không có kỹ năng bang này');
  const lv = Math.max(0, Math.min(def.max, Math.floor(cmd.level)));
  const gs = { ...(state.guildSkills ?? {}) };
  if (lv > 0) gs[def.id] = lv; else delete gs[def.id];
  return ok({ ...state, guildSkills: gs }, { reward: [], cost: [] });
}
