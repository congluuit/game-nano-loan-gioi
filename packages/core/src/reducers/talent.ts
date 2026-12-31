// Thiên Phú (@nxt/data talents.ts). Lệnh nối ở apply.ts qua reducers/weapon.ts (export lại).
//   - talent_pick { heroId, node }: tướng sở hữu có cây theo vai (talentTreeOf), cấp lưu đủ mở (talentUnlocked), rồi talentCanPick
//     (nút có trong cây, chưa chọn, đủ nút yêu cầu, đủ điểm còn lại). meta node, points (tổng), used (đã dùng sau khi chọn).
//   - talent_reset { heroId }: miễn phí, xóa hết nút (từ chối khi chưa chọn nút nào). meta points (điểm trả lại).
//   - Điểm: talentPoints(cấp lưu, số mốc đột phá đã qua), số mốc là số cấp đột phá nhỏ hơn cấp lưu (đột phá ở cấp 20 xong thì lên 21).
//     Dùng cấp lưu, không dùng cấp Cộng Hưởng: Thiên Phú là phần nuôi của bản thân tướng.
//   - talentView: trạng thái tab Thiên Phú (điểm, cây với từng nút đã chọn, chọn được, khóa và lý do).
//   - talentFitLevel: Truyền Công đổi cấp lưu thì xóa nút của tướng không còn đủ cấp mở hay đủ điểm (không mất tài nguyên).
import { talentBreaks, talentCanPick, talentData, talentEffect, talentPoints, talentSpent, talentTreeOf, talentUnlocked } from '@nxt/data';
import type { ProgressionData } from '@nxt/data';
import type { Bonus, PassiveEffect } from '@nxt/sim';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { HeroId, HeroState, PlayerState } from '../state';
import { fail, ok } from './util';

/** Tổng điểm Thiên Phú của tướng theo cấp lưu (0 khi chưa đủ cấp mở). */
export function heroTalentPoints(hero: HeroState, p: ProgressionData): number {
  return talentPoints(hero.level, talentBreaks(hero.level, p.breakthrough.every));
}

/** Hiệu ứng Thiên Phú của tướng (vai role); không có nút là rỗng. */
export function talentEffectOf(hero: HeroState, role: string): { bonus: Bonus[]; passives: PassiveEffect[] } {
  const picks = hero.talents;
  if (!picks || picks.length === 0) return { bonus: [], passives: [] };
  return talentEffect(role, picks);
}

/** Tướng hero sau khi cấp lưu đổi: còn đủ cấp mở và đủ điểm thì giữ nút, không thì bỏ trường talents. */
export function talentFitLevel(hero: HeroState, role: string, p: ProgressionData): HeroState {
  if (!hero.talents) return hero;
  const ok = talentUnlocked(hero.level) && talentSpent(role, hero.talents) <= heroTalentPoints(hero, p);
  if (ok && hero.talents.length > 0) return hero;
  const { talents: _t, ...rest } = hero;
  return rest;
}

// Hàm xem

export type TalentNodeState = 'picked' | 'open' | 'locked';

export interface TalentNodeView {
  id: string;
  branch: string;
  cost: number;
  requires: string[];
  /** picked đã chọn, open chọn được ngay, locked chưa (reason ghi lý do). */
  state: TalentNodeState;
  reason: string;
  bonus: Bonus[];
  passives: PassiveEffect[];
}

export interface TalentView {
  heroId: HeroId;
  role: string;
  owned: boolean;
  /** Vai có cây không (false thì màn ẩn tab). */
  hasTree: boolean;
  /** Đủ cấp mở; unlockLevel là cấp cần, level là cấp lưu. */
  unlocked: boolean;
  unlockLevel: number;
  level: number;
  /** Tổng điểm, đã dùng, còn lại. */
  points: number;
  used: number;
  left: number;
  picks: string[];
  branches: { id: string; nodes: TalentNodeView[] }[];
  /** Tổng hiệu ứng các nút đã chọn. */
  effect: { bonus: Bonus[]; passives: PassiveEffect[] };
  /** Đặt lại được (có nút đã chọn). */
  canReset: boolean;
}

/** Trạng thái tab Thiên Phú của tướng heroId; null khi tướng không có trong game. */
export function talentView(state: PlayerState, heroId: HeroId, content: GameContent): TalentView | null {
  const def = content.sim.heroes[heroId];
  if (!def) return null;
  const h = state.heroes[heroId];
  const tree = talentTreeOf(def.role);
  const level = h?.level ?? 0;
  const unlocked = !!h && !!tree && talentUnlocked(level);
  const picks = [...(h?.talents ?? [])];
  const points = h ? heroTalentPoints(h, content.progression) : 0;
  const used = talentSpent(def.role, picks);
  const left = Math.max(0, points - used);
  const branches = (tree?.branches ?? []).map(b => ({
    id: b.id,
    nodes: b.nodes.map((n): TalentNodeView => {
      const block = !h ? 'Chưa sở hữu tướng' : picks.includes(n.id) ? null
        : !unlocked ? `Cần cấp ${talentData.unlockLevel}` : talentCanPick(def.role, picks, n.id, points);
      const state: TalentNodeState = picks.includes(n.id) ? 'picked' : block === null ? 'open' : 'locked';
      return {
        id: n.id, branch: b.id, cost: n.cost, requires: [...(n.requires ?? [])], state, reason: state === 'locked' ? block! : '',
        bonus: [...(n.bonus ?? [])], passives: [...(n.passives ?? [])]
      };
    })
  }));
  return {
    heroId, role: def.role, owned: !!h, hasTree: !!tree, unlocked, unlockLevel: talentData.unlockLevel, level,
    points, used, left, picks, branches,
    effect: h && picks.length ? talentEffect(def.role, picks) : { bonus: [], passives: [] },
    canReset: picks.length > 0
  };
}

// Lệnh

const heroName = (ctx: Ctx, heroId: HeroId) => ctx.content.sim.heroes[heroId]?.name ?? heroId;

export function talentPick(state: PlayerState, cmd: Extract<Command, { kind: 'talent_pick' }>, ctx: Ctx) {
  const def = typeof cmd.heroId === 'string' ? ctx.content.sim.heroes[cmd.heroId] : undefined;
  if (!def) return fail(`Không có tướng ${String(cmd.heroId)} trong game`);
  const h = state.heroes[cmd.heroId];
  if (!h) return fail(`Chưa sở hữu tướng ${heroName(ctx, cmd.heroId)}`);
  const tree = talentTreeOf(def.role);
  if (!tree) return fail(`${heroName(ctx, cmd.heroId)} chưa có cây Thiên Phú`);
  if (!talentUnlocked(h.level)) return fail(`Cần cấp ${talentData.unlockLevel} để mở Thiên Phú, ${heroName(ctx, cmd.heroId)} đang cấp ${h.level}`);
  if (typeof cmd.node !== 'string') return fail('Không có nút này trong cây');
  const picks = h.talents ?? [];
  const points = heroTalentPoints(h, ctx.content.progression);
  const block = talentCanPick(def.role, picks, cmd.node, points);
  if (block) return fail(block);
  const next = [...picks, cmd.node];
  const heroes = { ...state.heroes, [cmd.heroId]: { ...h, talents: next } };
  return ok({ ...state, heroes }, { reward: [], cost: [], meta: { node: cmd.node, points, used: talentSpent(def.role, next) } });
}

export function talentReset(state: PlayerState, cmd: Extract<Command, { kind: 'talent_reset' }>, ctx: Ctx) {
  const def = typeof cmd.heroId === 'string' ? ctx.content.sim.heroes[cmd.heroId] : undefined;
  if (!def) return fail(`Không có tướng ${String(cmd.heroId)} trong game`);
  const h = state.heroes[cmd.heroId];
  if (!h) return fail(`Chưa sở hữu tướng ${heroName(ctx, cmd.heroId)}`);
  if (!h.talents || h.talents.length === 0) return fail('Chưa chọn nút Thiên Phú nào');
  const { talents: _t, ...rest } = h;
  const points = talentSpent(def.role, h.talents);
  return ok({ ...state, heroes: { ...state.heroes, [cmd.heroId]: rest } }, { reward: [], cost: [], meta: { points } });
}
