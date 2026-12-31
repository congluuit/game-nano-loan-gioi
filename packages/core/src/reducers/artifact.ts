// Bảo Vật; quy ước dữ liệu ở artifacts.ts của @nxt/data.
//   - heroArtifact: Bảo Vật của tướng và hiệu ứng ở cấp hiện tại (bonus, passives), heroInput đổ vào UnitInput.
//   - artifactStatus: trạng thái cho tab Bảo Vật ở màn Tướng chi tiết.
//   - artifact_unlock, artifact_upgrade: mở và nâng (luật ở commands.ts); upgrade với times dừng khi thiếu tài nguyên hay tới
//     maxLevel, chỉ từ chối khi không lên được cấp nào. Thông điệp thiếu ghi từng món cần và có.
//   - Dev_set_hero_extra: đặt thẳng cấp Bảo Vật, bậc Siêu Việt, sao.
import { artifactCost, artifactEffects, artifactOf, artifactTier, mergeReward } from '@nxt/data';
import type { ArtifactDef, ArtifactTier, Reward } from '@nxt/data';
import type { Bonus, PassiveEffect } from '@nxt/sim';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { HeroId, PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { spend } from './items';
import { fail, isInt, ok } from './util';

export interface HeroArtifact {
  def: ArtifactDef | undefined;
  lv: number;
  bonus: Bonus[];
  passives: PassiveEffect[];
}

const NONE: HeroArtifact = { def: undefined, lv: 0, bonus: [], passives: [] };

/** Bảo Vật đang có của tướng sở hữu (cấp 0 hay chưa sở hữu là rỗng). */
export function heroArtifact(state: PlayerState, heroId: HeroId, content: GameContent): HeroArtifact {
  const h = state.heroes[heroId];
  const def = artifactOf(heroId, content.artifacts);
  if (!h || !def) return { ...NONE, def };
  const lv = Math.min(content.artifacts.maxLevel, Math.max(0, h.artifactLv | 0));
  return { def, lv, ...artifactEffects(def, lv) };
}

export interface ArtifactStatus {
  def: ArtifactDef;
  /** Bảo Vật riêng của SSR (false là chung theo vai). */
  own: boolean;
  lv: number;
  max: number;
  /** Tính năng artifact đã mở. */
  unlocked: boolean;
  lock: string;
  /** Sao cần để mở. */
  star: number;
  /** Lý do không mở hay nâng được lúc này (rỗng là được, trừ thiếu tài nguyên xem canPay). */
  block: string;
  /** Chi phí mở (lv 0) hay lên cấp kế; null là đã tối đa. */
  cost: Reward | null;
  canPay: boolean;
  bonus: Bonus[];
  tier: ArtifactTier | undefined;
  /** Hiệu ứng ở cấp kế (null là đã tối đa). */
  next: { bonus: Bonus[]; tier: ArtifactTier | undefined } | null;
}

export function artifactStatus(state: PlayerState, heroId: HeroId, ctx: { now: number; content: GameContent }): ArtifactStatus | null {
  const { content } = ctx;
  const d = content.artifacts;
  const def = artifactOf(heroId, d);
  if (!def) return null;
  const h = state.heroes[heroId];
  const lv = h ? Math.min(d.maxLevel, Math.max(0, h.artifactLv | 0)) : 0;
  const unlocked = isUnlocked(d.feature, state, content);
  const cost = artifactCost(lv, d);
  const block = !unlocked ? unlockLabel(d.feature, content)
    : !h ? 'Chưa sở hữu tướng'
      : lv === 0 && h.star < d.star ? `Cần ${d.star} sao`
        : cost === null ? 'Đã tối đa' : '';
  const canPay = !!cost && cost.every(c => (state.items[c.item] ?? 0) >= c.qty);
  return {
    def, own: !!def.hero, lv, max: d.maxLevel, unlocked, lock: unlocked ? '' : unlockLabel(d.feature, content), star: d.star,
    block, cost, canPay, bonus: artifactEffects(def, lv).bonus, tier: artifactTier(def, lv),
    next: lv < d.maxLevel ? { bonus: artifactEffects(def, lv + 1).bonus, tier: artifactTier(def, lv + 1) } : null
  };
}

const heroName = (ctx: Ctx, heroId: HeroId) => ctx.content.sim.heroes[heroId]?.name ?? heroId;
const itemName = (ctx: Ctx, item: string) => ctx.content.items[item]?.name ?? item;

/** Thông điệp thiếu tài nguyên: "Không đủ Mảnh Bảo Vật (cần 30, có 12)". */
function missingText(state: PlayerState, cost: Reward, ctx: Ctx): string {
  const lines = mergeReward(cost)
    .filter(c => (state.items[c.item] ?? 0) < c.qty)
    .map(c => `${itemName(ctx, c.item)} (cần ${c.qty}, có ${state.items[c.item] ?? 0})`);
  return `Không đủ ${lines.join('; ')}`;
}

/** Điều kiện chung của hai lệnh: tính năng mở, tướng sở hữu, có Bảo Vật. */
function checkHero(state: PlayerState, heroId: HeroId, ctx: Ctx): { ok: true; def: ArtifactDef; lv: number } | { ok: false; error: string } {
  const d = ctx.content.artifacts;
  if (!isUnlocked(d.feature, state, ctx.content)) return { ok: false, error: unlockLabel(d.feature, ctx.content) };
  const h = state.heroes[heroId];
  if (!h) return { ok: false, error: `Chưa sở hữu tướng ${heroName(ctx, heroId)}` };
  const def = artifactOf(heroId, d);
  if (!def) return { ok: false, error: `${heroName(ctx, heroId)} không có Bảo Vật` };
  return { ok: true, def, lv: Math.min(d.maxLevel, Math.max(0, h.artifactLv | 0)) };
}

const withArtifactLv = (state: PlayerState, heroId: HeroId, lv: number): PlayerState =>
  ({ ...state, heroes: { ...state.heroes, [heroId]: { ...state.heroes[heroId]!, artifactLv: lv } } });

export function artifactUnlock(state: PlayerState, cmd: Extract<Command, { kind: 'artifact_unlock' }>, ctx: Ctx) {
  const d = ctx.content.artifacts;
  const c = checkHero(state, cmd.heroId, ctx);
  if (!c.ok) return fail(c.error);
  if (c.lv > 0) return fail('Bảo Vật đã mở');
  if (state.heroes[cmd.heroId]!.star < d.star) return fail(`Cần ${d.star} sao để mở Bảo Vật`);
  const paid = spend(state, d.unlock, ctx);
  if (!paid) return fail(missingText(state, d.unlock, ctx));
  return ok(withArtifactLv(paid, cmd.heroId, 1), { reward: [], cost: mergeReward(d.unlock), meta: { levels: 1, level: 1 } });
}

export function artifactUpgrade(state: PlayerState, cmd: Extract<Command, { kind: 'artifact_upgrade' }>, ctx: Ctx) {
  const d = ctx.content.artifacts;
  const times = cmd.times ?? 1;
  if (!isInt(times) || times < 1) return fail('Số lần nâng phải là số nguyên từ 1');
  const c = checkHero(state, cmd.heroId, ctx);
  if (!c.ok) return fail(c.error);
  if (c.lv === 0) return fail('Chưa mở Bảo Vật');
  if (c.lv >= d.maxLevel) return fail('Bảo Vật đã tối đa');
  let cur = state;
  let lv = c.lv;
  const spent: Reward = [];
  while (lv - c.lv < times) {
    const cost = artifactCost(lv, d);
    if (!cost) break;
    const paid = spend(cur, cost, ctx);
    if (!paid) {
      if (lv === c.lv) return fail(missingText(cur, cost, ctx));
      break;
    }
    cur = paid;
    spent.push(...cost);
    lv++;
  }
  return ok(withArtifactLv(cur, cmd.heroId, lv), { reward: [], cost: mergeReward(spent), meta: { levels: lv - c.lv, level: lv } });
}

/** Dev: đặt cấp Bảo Vật, bậc Siêu Việt, sao (kẹp trong miền hợp lệ), bỏ qua điều kiện và chi phí. */
export function devSetHeroExtra(state: PlayerState, cmd: Extract<Command, { kind: 'dev_set_hero_extra' }>, ctx: Ctx) {
  const h = state.heroes[cmd.heroId];
  const def = ctx.content.sim.heroes[cmd.heroId];
  if (!h || !def) return fail(`Chưa sở hữu tướng ${cmd.heroId}`);
  const p = ctx.content.progression;
  const next = { ...h };
  if (cmd.star !== undefined) {
    if (!isInt(cmd.star)) return fail('Sao phải là số nguyên');
    next.star = Math.min(p.starMax[def.rarity], Math.max(p.starStart[def.rarity], cmd.star));
  }
  if (cmd.artifactLv !== undefined) {
    if (!isInt(cmd.artifactLv)) return fail('Cấp Bảo Vật phải là số nguyên');
    next.artifactLv = Math.min(ctx.content.artifacts.maxLevel, Math.max(0, cmd.artifactLv));
  }
  if (cmd.transcend !== undefined) {
    if (!isInt(cmd.transcend)) return fail('Bậc Siêu Việt phải là số nguyên');
    next.transcend = def.rarity === 'SSR' || def.rarity === 'UR' ? Math.min(p.transcend.max, Math.max(0, cmd.transcend)) : 0;
  }
  return ok({ ...state, heroes: { ...state.heroes, [cmd.heroId]: next } }, { reward: [], cost: [] });
}
