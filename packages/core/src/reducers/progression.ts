// Tiến trình tướng: công thức chi phí, trạng thái tướng cho UI, điểm Thiên Thư Lục và các lệnh
// level_up, level_up_max, breakthrough, star_up, awaken, reset_hero, claim_codex, unlock_hero, dev_remove_hero.
// Mọi số nằm trong packages/data/src/progression.json (ctx.content.progression). Cấp của tướng suy ra toàn bộ
// vàng, kinh nghiệm, Đá Đột Phá đã tiêu (resetRefund), nên state không cần ghi lịch sử chi tiêu.
// Mọi lệnh: không sửa state đầu vào, thưởng qua grant, chi phí qua spend, thông điệp lỗi tiếng Việt hiện thẳng ở UI.
import type { Bonus, Rarity } from '@nxt/sim';
import { gameWeekKey, mergeReward } from '@nxt/data';
import type { EconomyDef, ProgressionData, Reward } from '@nxt/data';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { freshHero } from '../migrate';
import { contentReleaseAt, heroReleased } from '../release';
import type { HeroState, Lineups, PlayerState } from '../state';
import { unequipHero } from './equipment';
import { GEM_ITEM } from './hero';
import { GOLD_ITEM } from './idle';
import { grant, spend } from './items';
import { inResonance } from './resonance';
import { weaponResetHero } from './weapon';
import { fail, isInt, ok } from './util';

/** Tướng đang ở ô Cộng Hưởng: cấp theo Năm Trụ, không lên cấp, đột phá, đặt lại được. */
const RESONANCE_LOCK = 'Tướng đang Cộng Hưởng, cấp theo Năm Trụ. Gỡ khỏi ô Cộng Hưởng trước.';

export const EXP_ITEM = 'kinhnghiem';
export const STONE_ITEM = 'da_dotpha';
/** Id mảnh riêng của tướng (items.json liệt kê tường minh, validateItems bắt thiếu). */
export const shardItem = (heroId: string): string => `manh_${heroId}`;

// Công thức thuần

/** Vàng để lên từ cấp level sang level + 1. */
export function levelGoldCost(level: number, p: ProgressionData): number {
  return Math.round(p.level.goldBase * Math.pow(level, p.level.goldExp));
}

/** Kinh nghiệm để lên từ cấp level sang level + 1. */
export function levelExpCost(level: number, p: ProgressionData): number {
  return Math.round(p.level.expBase * Math.pow(level, p.level.expExp));
}

/** Chi phí lên một cấp từ cấp level (vàng rồi kinh nghiệm). Không áp dụng ở mốc đột phá. */
export function levelCost(level: number, p: ProgressionData): Reward {
  return [{ item: GOLD_ITEM, qty: levelGoldCost(level, p) }, { item: EXP_ITEM, qty: levelExpCost(level, p) }];
}

/** Trần cấp theo sao. */
export function levelCap(star: number, p: ProgressionData): number {
  return p.levelCapByStar[Math.min(star, p.levelCapByStar.length - 1)] ?? 0;
}

/** Cấp level là mốc đột phá (20, 40, 60...): muốn lên tiếp phải breakthrough thay vì level_up. */
export function isBreakLevel(level: number, p: ProgressionData): boolean {
  return level > 0 && level % p.breakthrough.every === 0;
}

/** Chi phí đột phá tại mốc level (Đá Đột Phá rồi vàng). Gọi khi isBreakLevel(level). */
export function breakthroughCost(level: number, p: ProgressionData): Reward {
  const i = Math.max(0, level / p.breakthrough.every - 1);
  const stones = p.breakthrough.stones[Math.min(i, p.breakthrough.stones.length - 1)] ?? 0;
  const gold = p.breakthrough.gold[Math.min(i, p.breakthrough.gold.length - 1)] ?? 0;
  return [{ item: STONE_ITEM, qty: stones }, { item: GOLD_ITEM, qty: gold }];
}

export type LevelBlock = 'ok' | 'break' | 'cap';

/** Tướng ở cấp level, sao star lên cấp được không: 'cap' đụng trần sao, 'break' cần đột phá, 'ok' lên cấp thường. */
export function levelBlock(level: number, star: number, p: ProgressionData): LevelBlock {
  if (level >= levelCap(star, p)) return 'cap';
  if (isBreakLevel(level, p)) return 'break';
  return 'ok';
}

/** Số mảnh riêng để lên từ sao star sang star + 1; null khi đã tối đa. */
export function starShardCost(rarity: Rarity, star: number, p: ProgressionData): number | null {
  if (star >= p.starMax[rarity]) return null;
  const i = star - p.starStart[rarity];
  const cost = p.starShards[rarity][i];
  return typeof cost === 'number' ? cost : null;
}

/** Số Mảnh Vạn Năng tối đa được thay cho một lần lên sao tốn `shards` mảnh. */
export function universalMax(shards: number, p: ProgressionData): number {
  return Math.floor(shards * p.universalMaxRate);
}

/** Mảnh riêng để mở tướng chưa sở hữu. */
export function unlockCost(heroId: string, rarity: Rarity, p: ProgressionData): Reward {
  return [{ item: shardItem(heroId), qty: p.unlockShards[rarity] }];
}

/**
 * Hoàn trả khi Đặt Lại về cấp 1: toàn bộ vàng, kinh nghiệm của các cấp thường và Đá Đột Phá, vàng của các mốc đã qua.
 * Tính từ cấp 1 tới level - 1 (cấp level hiện tại chưa trả gì cho cấp kế).
 */
export function resetRefund(level: number, p: ProgressionData): Reward {
  let gold = 0, exp = 0, stones = 0;
  for (let lv = 1; lv < level; lv++) {
    if (isBreakLevel(lv, p)) {
      const c = breakthroughCost(lv, p);
      stones += c[0]!.qty;
      gold += c[1]!.qty;
    } else {
      gold += levelGoldCost(lv, p);
      exp += levelExpCost(lv, p);
    }
  }
  const out: Reward = [];
  if (gold > 0) out.push({ item: GOLD_ITEM, qty: gold });
  if (exp > 0) out.push({ item: EXP_ITEM, qty: exp });
  if (stones > 0) out.push({ item: STONE_ITEM, qty: stones });
  return out;
}

/** Khóa tuần game: ngày đầu tuần (thứ Hai) của ngày game chứa now, dạng YYYY-MM-DD theo mốc reset của economy.daily. */
export function weekKey(now: number, daily: EconomyDef['daily']): string {
  return gameWeekKey(now, daily);
}

/** Số lần đặt lại miễn phí còn trong tuần chứa now. */
export function freeResetsLeft(state: PlayerState, now: number, content: GameContent): number {
  const week = weekKey(now, content.economy.daily);
  const used = state.heroReset.week === week ? state.heroReset.used : 0;
  return Math.max(0, content.progression.reset.freePerWeek - used);
}

// Thiên Thư Lục

/** Điểm Lục của một tướng đã sở hữu: sao × pointsPerStar, cộng awakenPoints khi đã thức tỉnh. */
export function heroCodexPoints(rarity: Rarity, hero: HeroState, p: ProgressionData): number {
  return hero.star * p.codex.pointsPerStar[rarity] + (hero.awakened ? p.codex.awakenPoints[rarity] : 0);
}

/** Tổng điểm Lục của người chơi. */
export function codexPoints(state: PlayerState, content: GameContent): number {
  let total = 0;
  for (const [id, h] of Object.entries(state.heroes)) {
    const def = content.sim.heroes[id];
    // Thăng UR: tính theo hàng UR.
    if (def) total += heroCodexPoints(def.rarity === 'SSR' && h.ascended ? 'UR' : def.rarity, h, content.progression);
  }
  return total;
}

/** Tỷ lệ cộng Máu và Công cho mọi tướng theo điểm Lục: bonusPer100 mỗi 100 điểm, tối đa maxBonus. */
export function codexRate(points: number, p: ProgressionData): number {
  return Math.min(p.codex.maxBonus, Math.floor(points / 100) * p.codex.bonusPer100);
}

/** Bonus Lục dạng Bonus[] để gắn vào UnitInput.bonus; rỗng khi chưa đủ 100 điểm. */
export function codexBonus(points: number, p: ProgressionData): Bonus[] {
  const rate = codexRate(points, p);
  return rate > 0 ? [{ stat: 'hp', value: rate }, { stat: 'atk', value: rate }] : [];
}

export interface CodexMilestoneStatus {
  index: number;
  points: number;
  reward: Reward;
  claimed: boolean;
  /** Đủ điểm và chưa nhận. */
  claimable: boolean;
}

export function codexMilestones(state: PlayerState, content: GameContent): CodexMilestoneStatus[] {
  const points = codexPoints(state, content);
  return content.progression.codex.milestones.map((m, index) => {
    const claimed = state.codex.claimed.includes(index);
    return { index, points: m.points, reward: m.reward, claimed, claimable: !claimed && points >= m.points };
  });
}

// Trạng thái một tướng cho UI

export interface StarCost {
  /** Tổng mảnh cần. */
  shards: number;
  ownItem: string;
  /** Mảnh riêng đang có. */
  own: number;
  universalItem: string;
  universalHave: number;
  /** Số vạn năng tối đa được dùng lần này. */
  universalMax: number;
  /** Số vạn năng phải dùng để đủ (0 nếu mảnh riêng đã đủ); null nếu dùng hết mức vẫn thiếu. */
  universalNeeded: number | null;
}

export interface HeroStatus {
  heroId: string;
  rarity: Rarity;
  owned: boolean;
  level: number;
  star: number;
  starStart: number;
  starMax: number;
  /** Trần cấp theo sao hiện tại. */
  cap: number;
  awakened: boolean;
  block: LevelBlock;
  /** Chi phí lên một cấp; null khi block không phải 'ok'. */
  levelCost: Reward | null;
  canLevel: boolean;
  /** Chi phí đột phá; null khi block không phải 'break'. */
  breakCost: Reward | null;
  canBreak: boolean;
  /** null khi đã tối đa sao. */
  starCost: StarCost | null;
  canStar: boolean;
  awakenStar: number;
  /** null khi đã thức tỉnh. */
  awakenCost: Reward | null;
  canAwaken: boolean;
  resetRefund: Reward;
  resetFree: boolean;
  /** Rỗng khi miễn phí. */
  resetCost: Reward;
  canReset: boolean;
  /** Mảnh để mở khi chưa sở hữu. */
  unlockCost: Reward;
  canUnlock: boolean;
  /**
   * Tướng đã ra mắt lúc now chưa. false thì Thiên Thư Lục hiện ô "Sắp ra mắt" bóng đen kèm ngày
   * releaseAt (ms); releaseAt null khi đã ra mắt hay không hẹn giờ.
   */
  released: boolean;
  releaseAt: number | null;
}

const have = (state: PlayerState, item: string) => state.items[item] ?? 0;
const canPay = (state: PlayerState, cost: Reward) => cost.every(c => have(state, c.item) >= c.qty);

/** Tóm tắt mọi thứ màn Tướng cần biết về một tướng. Trả null khi tướng không có trong nội dung game. now để tính lượt đặt lại miễn phí. */
export function heroStatus(state: PlayerState, heroId: string, content: GameContent, now: number): HeroStatus | null {
  const def = content.sim.heroes[heroId];
  if (!def) return null;
  const p = content.progression;
  const rarity = def.rarity;
  const owned = heroId in state.heroes;
  const hero: HeroState = state.heroes[heroId] ?? { level: 1, star: p.starStart[rarity], awakened: false, transcend: 0, equip: [], artifactLv: 0 };
  const block = levelBlock(hero.level, hero.star, p);
  const lvCost = block === 'ok' ? levelCost(hero.level, p) : null;
  const brCost = block === 'break' ? breakthroughCost(hero.level, p) : null;

  let starCost: StarCost | null = null;
  const shards = starShardCost(rarity, hero.star, p);
  if (shards !== null) {
    const ownItem = shardItem(heroId);
    const own = have(state, ownItem);
    // UR không có Mảnh Vạn Năng: universalItem rỗng, trần 0.
    const universalItem = p.universalShard[rarity] ?? '';
    const universalHave = universalItem ? have(state, universalItem) : 0;
    const uMax = universalItem ? universalMax(shards, p) : 0;
    const missing = Math.max(0, shards - own);
    const universalNeeded = missing === 0 ? 0 : missing <= Math.min(uMax, universalHave) ? missing : null;
    starCost = { shards, ownItem, own, universalItem, universalHave, universalMax: uMax, universalNeeded };
  }

  const awakenCost = hero.awakened ? null : p.awaken.cost;
  const refund = resetRefund(hero.level, p);
  const resetFree = freeResetsLeft(state, now, content) > 0;
  const resetCost: Reward = resetFree ? [] : [{ item: GEM_ITEM, qty: p.reset.gem }];
  const unlock = unlockCost(heroId, rarity, p);
  const released = heroReleased(content, heroId, now);

  return {
    heroId, rarity, owned,
    level: hero.level, star: hero.star, starStart: p.starStart[rarity], starMax: p.starMax[rarity],
    cap: levelCap(hero.star, p), awakened: hero.awakened,
    block,
    levelCost: lvCost, canLevel: owned && lvCost !== null && canPay(state, lvCost),
    breakCost: brCost, canBreak: owned && brCost !== null && canPay(state, brCost),
    starCost, canStar: owned && starCost !== null && starCost.universalNeeded !== null,
    awakenStar: p.awaken.star,
    awakenCost, canAwaken: owned && awakenCost !== null && hero.star >= p.awaken.star && canPay(state, awakenCost),
    resetRefund: refund, resetFree, resetCost, canReset: owned && hero.level > 1 && canPay(state, resetCost),
    unlockCost: unlock, canUnlock: !owned && released && canPay(state, unlock),
    released, releaseAt: released ? null : contentReleaseAt(content, 'hero', heroId)
  };
}

// Lệnh

type HeroCmd = { heroId: string };

const heroName = (ctx: Ctx, heroId: string) => ctx.content.sim.heroes[heroId]?.name ?? heroId;
const itemName = (ctx: Ctx, item: string) => ctx.content.items[item]?.name ?? item;

/** Thông điệp thiếu tài nguyên: "Không đủ Vàng (cần 80, có 0); Kinh Nghiệm Tướng (cần 60, có 0)". */
function missingText(state: PlayerState, cost: Reward, ctx: Ctx): string {
  const lines = mergeReward(cost)
    .filter(c => have(state, c.item) < c.qty)
    .map(c => `${itemName(ctx, c.item)} (cần ${c.qty}, có ${have(state, c.item)})`);
  return `Không đủ ${lines.join('; ')}`;
}

/** Trừ cost, trả state mới hoặc thông điệp thiếu. */
function pay(state: PlayerState, cost: Reward, ctx: Ctx): { ok: true; state: PlayerState } | { ok: false; error: string } {
  const after = spend(state, cost, ctx);
  return after ? { ok: true, state: after } : { ok: false, error: missingText(state, cost, ctx) };
}

/** Thay HeroState của một tướng, sao chép nông heroes. */
function withHero(state: PlayerState, heroId: string, hero: HeroState): PlayerState {
  return { ...state, heroes: { ...state.heroes, [heroId]: hero } };
}

function ownedHero(state: PlayerState, cmd: HeroCmd, ctx: Ctx): { hero: HeroState; rarity: Rarity } | string {
  const hero = state.heroes[cmd.heroId];
  if (!hero) return `Chưa sở hữu tướng ${heroName(ctx, cmd.heroId)}`;
  const def = ctx.content.sim.heroes[cmd.heroId];
  if (!def) return `Không có tướng ${cmd.heroId} trong game`;
  return { hero, rarity: def.rarity };
}

/** Lý do không lên cấp thường được ở block 'cap' hoặc 'break'. */
function blockText(hero: HeroState, block: LevelBlock): string {
  return block === 'cap'
    ? `Cấp ${hero.level} là trần của ${hero.star} sao, cần lên sao`
    : `Cấp ${hero.level} cần đột phá`;
}

/** Lên một cấp: vàng và kinh nghiệm theo levelCost. Ở mốc đột phá hay trần sao thì từ chối với lý do rõ. */
export function levelUp(state: PlayerState, cmd: Extract<Command, { kind: 'level_up' }>, ctx: Ctx) {
  const found = ownedHero(state, cmd, ctx);
  if (typeof found === 'string') return fail(found);
  const { hero } = found;
  if (inResonance(state, cmd.heroId, ctx.content)) return fail(RESONANCE_LOCK);
  const p = ctx.content.progression;
  const block = levelBlock(hero.level, hero.star, p);
  if (block !== 'ok') return fail(blockText(hero, block));
  const cost = levelCost(hero.level, p);
  const paid = pay(state, cost, ctx);
  if (!paid.ok) return fail(paid.error);
  const next = withHero(paid.state, cmd.heroId, { ...hero, level: hero.level + 1 });
  return ok(next, { reward: [], cost, meta: { level: hero.level + 1 } });
}

/**
 * Lên cấp liên tiếp tới khi thiếu tài nguyên, gặp mốc đột phá hoặc trần sao.
 * meta.levels số cấp đã lên, meta.level cấp mới, meta.stop lý do dừng ('break' | 'cap' | 'items').
 */
export function levelUpMax(state: PlayerState, cmd: Extract<Command, { kind: 'level_up_max' }>, ctx: Ctx) {
  const p = ctx.content.progression;
  const step: Extract<Command, { kind: 'level_up' }> = { kind: 'level_up', heroId: cmd.heroId };
  let cur = state;
  let levels = 0;
  const spent: Reward = [];
  for (;;) {
    const r = levelUp(cur, step, ctx);
    if (!r.ok) {
      if (levels === 0) return r;
      break;
    }
    cur = r.state;
    spent.push(...r.result.cost);
    levels++;
  }
  const hero = cur.heroes[cmd.heroId]!;
  const block = levelBlock(hero.level, hero.star, p);
  const stop: 'break' | 'cap' | 'items' = block === 'ok' ? 'items' : block;
  return ok(cur, { reward: [], cost: mergeReward(spent), meta: { levels, level: hero.level, stop } });
}

/** Đột phá ở mốc cấp chia hết cho every (dưới trần sao): tiêu Đá Đột Phá và vàng, lên một cấp. */
export function breakthrough(state: PlayerState, cmd: Extract<Command, { kind: 'breakthrough' }>, ctx: Ctx) {
  const found = ownedHero(state, cmd, ctx);
  if (typeof found === 'string') return fail(found);
  const { hero } = found;
  if (inResonance(state, cmd.heroId, ctx.content)) return fail(RESONANCE_LOCK);
  const p = ctx.content.progression;
  const block = levelBlock(hero.level, hero.star, p);
  if (block === 'cap') return fail(`Cấp ${hero.level} là trần của ${hero.star} sao, cần lên sao trước khi đột phá`);
  if (block === 'ok') {
    const nextBreak = Math.ceil(hero.level / p.breakthrough.every) * p.breakthrough.every;
    return fail(`Cấp ${hero.level} chưa tới mốc đột phá (mốc kế là cấp ${nextBreak})`);
  }
  const cost = breakthroughCost(hero.level, p);
  const paid = pay(state, cost, ctx);
  if (!paid.ok) return fail(paid.error);
  const next = withHero(paid.state, cmd.heroId, { ...hero, level: hero.level + 1 });
  return ok(next, { reward: [], cost, meta: { level: hero.level + 1 } });
}

/** Lên một sao bằng mảnh riêng, universal Mảnh Vạn Năng cùng bậc thay vào (0 tới universalMax). Cấp giữ nguyên. */
export function starUp(state: PlayerState, cmd: Extract<Command, { kind: 'star_up' }>, ctx: Ctx) {
  const found = ownedHero(state, cmd, ctx);
  if (typeof found === 'string') return fail(found);
  const { hero, rarity } = found;
  const p = ctx.content.progression;
  const shards = starShardCost(rarity, hero.star, p);
  if (shards === null) return fail(`${heroName(ctx, cmd.heroId)} đã tối đa sao (${hero.star} sao)`);
  const universal = cmd.universal ?? 0;
  const uniItem = p.universalShard[rarity];
  const uMax = uniItem ? universalMax(shards, p) : 0;
  if (!isInt(universal) || universal < 0) return fail(`Số Mảnh Vạn Năng phải là số nguyên không âm, nhận ${universal}`);
  // UR không có Mảnh Vạn Năng: mảnh UR chỉ từ Banner Tuần và sự kiện.
  if (!uniItem && universal > 0) return fail(`Tướng ${rarity} không dùng Mảnh Vạn Năng, chỉ lên sao bằng mảnh riêng`);
  if (universal > uMax) return fail(`Chỉ được dùng tối đa ${uMax} Mảnh Vạn Năng cho lần lên sao này (cần ${shards} mảnh), nhận ${universal}`);
  const cost: Reward = [];
  if (shards - universal > 0) cost.push({ item: shardItem(cmd.heroId), qty: shards - universal });
  if (universal > 0 && uniItem) cost.push({ item: uniItem, qty: universal });
  const paid = pay(state, cost, ctx);
  if (!paid.ok) return fail(paid.error);
  const next = withHero(paid.state, cmd.heroId, { ...hero, star: hero.star + 1 });
  return ok(next, { reward: [], cost, meta: { star: hero.star + 1, universal } });
}

/** Thức tỉnh khi đủ sao, tiêu progression.awaken.cost. Mỗi tướng một lần. */
export function awaken(state: PlayerState, cmd: Extract<Command, { kind: 'awaken' }>, ctx: Ctx) {
  const found = ownedHero(state, cmd, ctx);
  if (typeof found === 'string') return fail(found);
  const { hero } = found;
  const p = ctx.content.progression;
  if (hero.awakened) return fail(`${heroName(ctx, cmd.heroId)} đã thức tỉnh rồi`);
  if (hero.star < p.awaken.star) return fail(`Cần ${p.awaken.star} sao để thức tỉnh, ${heroName(ctx, cmd.heroId)} đang ${hero.star} sao`);
  const cost = p.awaken.cost;
  const paid = pay(state, cost, ctx);
  if (!paid.ok) return fail(paid.error);
  const next = withHero(paid.state, cmd.heroId, { ...hero, awakened: true });
  return ok(next, { reward: [], cost, meta: { awakened: true } });
}

/**
 * Đặt lại về cấp 1: hoàn resetRefund(level). Còn lượt miễn phí trong tuần thì miễn phí và tăng heroReset.used,
 * không thì tốn progression.reset.gem kim cương. Sao và thức tỉnh giữ nguyên.
 * WeaponResetHero ở reducers/weapon.ts: Binh Khí về chưa mở, hoàn 100% vật liệu và vàng đã tiêu cho nó (giá mở cộng giá
 * mọi cấp, cùng tỷ lệ 100% như vàng, kinh nghiệm, Đá Đột Phá); Thiên Phú xóa hết. Tướng cấp 1 mà còn Binh Khí hay Thiên Phú vẫn
 * Đặt Lại được.
 */
export function resetHero(state: PlayerState, cmd: Extract<Command, { kind: 'reset_hero' }>, ctx: Ctx) {
  const found = ownedHero(state, cmd, ctx);
  if (typeof found === 'string') return fail(found);
  const { hero } = found;
  if (inResonance(state, cmd.heroId, ctx.content)) return fail(RESONANCE_LOCK);
  const p = ctx.content.progression;
  const wt = weaponResetHero(hero);
  if (hero.level <= 1 && wt.hero === hero) return fail(`${heroName(ctx, cmd.heroId)} đang ở cấp 1, không cần đặt lại`);
  const free = freeResetsLeft(state, ctx.now, ctx.content) > 0;
  const cost: Reward = free ? [] : [{ item: GEM_ITEM, qty: p.reset.gem }];
  const paid = pay(state, cost, ctx);
  if (!paid.ok) return fail(paid.error);
  const reward = wt.refund.length ? mergeReward([...resetRefund(hero.level, p), ...wt.refund]) : resetRefund(hero.level, p);
  const granted = grant(paid.state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  // Trang bị tháo hết về kho.
  let next = unequipHero(withHero(granted.state, cmd.heroId, { ...wt.hero, level: 1 }), cmd.heroId);
  if (free) {
    const week = weekKey(ctx.now, ctx.content.economy.daily);
    const used = state.heroReset.week === week ? state.heroReset.used : 0;
    next = { ...next, heroReset: { week, used: used + 1 } };
  }
  return ok(next, { reward, cost, meta: { free, level: 1 } });
}

/** Nhận mốc thưởng Lục thứ milestone khi đủ điểm và chưa nhận. */
export function claimCodex(state: PlayerState, cmd: Extract<Command, { kind: 'claim_codex' }>, ctx: Ctx) {
  const milestones = ctx.content.progression.codex.milestones;
  const i = cmd.milestone;
  if (!isInt(i) || i < 0 || i >= milestones.length) return fail(`Mốc Lục ${i} không hợp lệ (0 đến ${milestones.length - 1})`);
  if (state.codex.claimed.includes(i)) return fail(`Đã nhận mốc ${milestones[i]!.points} điểm Lục`);
  const m = milestones[i]!;
  const points = codexPoints(state, ctx.content);
  if (points < m.points) return fail(`Cần ${m.points} điểm Lục, đang có ${points}`);
  const reward = mergeReward(m.reward);
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const next: PlayerState = { ...granted.state, codex: { ...granted.state.codex, claimed: [...granted.state.codex.claimed, i] } };
  return ok(next, { reward, cost: [], meta: { milestone: i, points } });
}

/** Mở tướng chưa sở hữu bằng mảnh riêng. Tướng vào heroes ở cấp 1, sao khởi điểm theo bậc. */
export function unlockHero(state: PlayerState, cmd: Extract<Command, { kind: 'unlock_hero' }>, ctx: Ctx) {
  const def = ctx.content.sim.heroes[cmd.heroId];
  if (!def) return fail(`Không có tướng ${cmd.heroId} trong game`);
  if (state.heroes[cmd.heroId]) return fail(`Đã sở hữu ${def.name}`);
  const p = ctx.content.progression;
  if (!heroReleased(ctx.content, cmd.heroId, ctx.now)) return fail(`${def.name} chưa ra mắt`);
  const cost = unlockCost(cmd.heroId, def.rarity, p);
  const paid = pay(state, cost, ctx);
  if (!paid.ok) return fail(paid.error);
  const hero: HeroState = { ...freshHero(cmd.heroId), star: p.starStart[def.rarity] };
  return ok(withHero(paid.state, cmd.heroId, hero), { reward: [], cost, meta: { star: hero.star } });
}

/** Dev: bỏ tướng khỏi sở hữu và khỏi mọi đội hình trong lineups. */
/** Dev: mở mọi tướng trong heroOrder chưa sở hữu ở cấp 1, sao khởi điểm. Đã có đủ thì từ chối. */
export function devUnlockAllHeroes(state: PlayerState, _cmd: Extract<Command, { kind: 'dev_unlock_all_heroes' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_unlock_all_heroes chỉ chạy ở bản dev');
  const missing = ctx.content.heroOrder.filter(id => !state.heroes[id]);
  if (missing.length === 0) return fail('Đã sở hữu mọi tướng');
  const heroes = { ...state.heroes };
  for (const id of missing) {
    const def = ctx.content.sim.heroes[id];
    if (def) heroes[id] = { ...freshHero(id), star: ctx.content.progression.starStart[def.rarity] };
  }
  return ok({ ...state, heroes }, { reward: [], cost: [], meta: { added: missing.length } });
}

export function devRemoveHero(state: PlayerState, cmd: Extract<Command, { kind: 'dev_remove_hero' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_remove_hero chỉ chạy ở bản dev');
  if (!state.heroes[cmd.heroId]) return fail(`Chưa sở hữu tướng ${heroName(ctx, cmd.heroId)}`);
  // Món tướng đang mặc về kho trước khi bỏ tướng.
  const stripped = unequipHero(state, cmd.heroId);
  const heroes = { ...stripped.heroes };
  delete heroes[cmd.heroId];
  const lineups = { ...state.lineups };
  for (const k of Object.keys(lineups) as (keyof Lineups)[]) {
    if (lineups[k]?.some(s => s.heroId === cmd.heroId)) lineups[k] = lineups[k]!.filter(s => s.heroId !== cmd.heroId);
  }
  return ok({ ...stripped, heroes, lineups }, { reward: [], cost: [] });
}
