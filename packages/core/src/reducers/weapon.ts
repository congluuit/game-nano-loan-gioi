// Binh Khí Bản Mệnh (@nxt/data weapons.ts; Thiên Phú ở reducers/talent.ts, export lại ở đây cho apply.ts).
//   - weapon_unlock: tính năng weaponData.feature đã mở, tướng sở hữu, bậc theo weaponEligible (SSR đã Thăng UR tính UR), đủ
//     unlockStar sao, chưa mở; trả unlockCost, Binh Khí về +0. meta level 0.
//   - weapon_upgrade { levels? }: lên tối đa levels cấp (mặc định 1), dừng khi thiếu vật liệu hay chạm maxLevel; không lên được cấp
//     nào thì từ chối. meta level (cấp mới), from (cấp cũ), levels (số cấp đã lên), milestones (chuỗi mốc vừa qua nối dấu phẩy,
//     ví dụ "10" hay "10,20", rỗng là không qua mốc; meta chỉ nhận số, chữ, cờ), milestone (mốc cao nhất vừa qua, 0 là không).
//   - heroWeaponTalent: Binh Khí (weaponEffect theo vai và cấp, khi đã mở) cộng Thiên Phú (talentEffect của các nút đã chọn) cho
//     heroInput. Tướng chưa mở cả hai trả rỗng nên UnitInput (và dấu vân tay trận cũ) không đổi.
//   - weaponView: trạng thái cho tab Binh Khí ở màn Tướng chi tiết.
//   - weaponSpent, weaponResetHero: phần Binh Khí và Thiên Phú của Đặt Lại tướng (reducers/progression.ts resetHero). Luật: hoàn 100%
//     vật liệu và vàng đã tiêu cho Binh Khí (giá mở cộng giá mọi cấp đã lên), cùng tỷ lệ 100% của vàng, kinh nghiệm, Đá Đột Phá khi
//     Đặt Lại; Binh Khí về chưa mở; Thiên Phú xóa hết (đặt lại vốn miễn phí, không có gì để hoàn).
//   - Truyền Công (reducers/transfer.ts): Binh Khí là của riêng tướng như Bảo Vật, không đổi chéo; sao không đổi nên điều kiện mở vẫn
//     đúng, không hoàn gì. Thiên Phú ở lại tướng; tướng sau khi đổi cấp không còn đủ cấp mở hay điểm có ít hơn điểm đã dùng thì xóa
//     nút của tướng đó (talentFitLevel), không mất tài nguyên vì Thiên Phú không tiêu vật phẩm.
import { mergeReward, weaponData, weaponEffect, weaponEligible, weaponLevelCost, weaponTypeOf } from '@nxt/data';
import type { ItemId, Reward, WeaponEffect } from '@nxt/data';
import type { Bonus, PassiveEffect } from '@nxt/sim';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { HeroId, HeroState, PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { spend } from './items';
import { talentEffectOf } from './talent';
import { fail, isInt, ok } from './util';

export { talentPick, talentReset } from './talent';

const EMPTY: WeaponEffect = { bonus: [], passives: [] };

/** Cấp Binh Khí đã kẹp trong [0, maxLevel]; null là chưa mở (save cũ không có trường cũng là chưa mở). */
export function weaponLevelOf(h: HeroState | undefined): number | null {
  if (!h || typeof h.weapon !== 'number' || !Number.isFinite(h.weapon)) return null;
  return Math.min(weaponData.maxLevel, Math.max(0, Math.floor(h.weapon)));
}

/** Bậc tính Binh Khí: UR khi SSR đã Thăng UR, không thì bậc gốc. */
function weaponRarity(state: PlayerState, heroId: HeroId, content: GameContent): string | undefined {
  const def = content.sim.heroes[heroId];
  if (!def) return undefined;
  return state.heroes[heroId]?.ascended ? 'UR' : def.rarity;
}

/** Tổng đã tiêu cho Binh Khí cấp level (giá mở cộng giá lên từng cấp 1 tới level); chưa mở (null) là rỗng. */
export function weaponSpent(level: number | null): Reward {
  if (level === null) return [];
  const out: Reward = [...weaponData.unlockCost];
  for (let n = 1; n <= level; n++) out.push(...weaponLevelCost(n));
  return mergeReward(out);
}

/** Mốc (milestones) nằm trong (from, to]. */
function milestonesPassed(from: number, to: number): number[] {
  return weaponData.milestones.filter(m => m > from && m <= to);
}

/** Số cấp lên liên tiếp được từ level với kho items (dừng ở maxLevel), và tổng giá. */
function affordable(items: Readonly<Record<string, number>>, level: number): { levels: number; cost: Reward } {
  const left = new Map<string, number>();
  const spent: Reward = [];
  let n = 0;
  for (let lv = level + 1; lv <= weaponData.maxLevel; lv++) {
    const cost = mergeReward(weaponLevelCost(lv));
    if (!cost.every(c => (left.get(c.item) ?? items[c.item] ?? 0) >= c.qty)) break;
    for (const c of cost) left.set(c.item, (left.get(c.item) ?? items[c.item] ?? 0) - c.qty);
    spent.push(...cost);
    n++;
  }
  return { levels: n, cost: mergeReward(spent) };
}

// Hiệu ứng vào trận

/** Phần Binh Khí và Thiên Phú của tướng heroId cộng vào UnitInput (heroInput gọi). Chưa sở hữu, chưa mở: rỗng. */
export function heroWeaponTalent(state: PlayerState, heroId: string, content: GameContent): { bonus: Bonus[]; passives: PassiveEffect[] } {
  const h = state.heroes[heroId];
  const def = content.sim.heroes[heroId];
  if (!h || !def) return { bonus: [], passives: [] };
  const lv = weaponLevelOf(h);
  const w = lv === null ? EMPTY : weaponEffect(heroId, def.role, lv);
  const t = talentEffectOf(h, def.role);
  if (!t.bonus.length && !t.passives.length) return { bonus: [...w.bonus], passives: [...w.passives] };
  return { bonus: [...w.bonus, ...t.bonus], passives: [...w.passives, ...t.passives] };
}

// Hàm xem cho màn

export interface WeaponView {
  heroId: HeroId;
  /** Loại vũ khí (icon dùng chung tô màu phe), theo weaponTypeOf. */
  type: string;
  /** Bậc tướng có Binh Khí (SSR, UR; SSR đã Thăng UR tính UR). False thì màn ẩn hay khóa tab. */
  eligible: boolean;
  /** Tính năng đã mở theo ải; lock là chữ "Mở ở ải ..." khi chưa. */
  featureOpen: boolean;
  lock: string;
  owned: boolean;
  /** Đã mở Binh Khí (cấp từ +0). */
  opened: boolean;
  /** Cấp hiện tại (0 khi chưa mở) và trần. */
  level: number;
  max: number;
  star: number;
  needStar: number;
  /**
   * Lý do chưa mở hay chưa rèn được lúc này, không tính thiếu vật liệu (xem canPay): "" là được. Ví dụ "Mở ở ải 6-20",
   * "Cần 5 sao", "Chỉ SSR, UR có Binh Khí", "Đã tối đa".
   */
  block: string;
  /** Giá mở (chưa mở) hay giá lên cấp kế (đã mở); null khi đã tối đa. */
  cost: Reward | null;
  canPay: boolean;
  /** Đã mở: số cấp rèn liên tiếp được với kho hiện có (nút "rèn tối đa") và tổng giá; chưa mở là 0, rỗng. */
  maxLevels: number;
  maxCost: Reward;
  /** Vật liệu rèn và số đang có. */
  material: ItemId;
  have: number;
  /** Hiệu ứng ở cấp hiện tại (rỗng khi chưa mở), ở cấp kế (null khi tối đa; chưa mở thì là hiệu ứng +0). */
  effect: WeaponEffect;
  next: WeaponEffect | null;
  /** Mọi mốc và mốc kế chưa qua (null khi đã qua hết) cùng hiệu ứng ở mốc đó. */
  milestones: number[];
  nextMilestone: { level: number; effect: WeaponEffect } | null;
}

/** Trạng thái tab Binh Khí của tướng heroId; null khi tướng không có trong game. */
export function weaponView(state: PlayerState, heroId: HeroId, content: GameContent): WeaponView | null {
  const def = content.sim.heroes[heroId];
  if (!def) return null;
  const d = weaponData;
  const h = state.heroes[heroId];
  const rarity = weaponRarity(state, heroId, content)!;
  const eligible = weaponEligible(rarity);
  const featureOpen = isUnlocked(d.feature, state, content);
  const lv = weaponLevelOf(h);
  const opened = lv !== null;
  const level = lv ?? 0;
  const star = h?.star ?? 0;
  const cost: Reward | null = !opened ? mergeReward(d.unlockCost) : level >= d.maxLevel ? null : mergeReward(weaponLevelCost(level + 1));
  const block = !eligible ? 'Chỉ SSR, UR có Binh Khí'
    : !featureOpen ? unlockLabel(d.feature, content)
      : !h ? 'Chưa sở hữu tướng'
        : !opened && star < d.unlockStar ? `Cần ${d.unlockStar} sao`
          : cost === null ? 'Đã tối đa' : '';
  const canPay = !!cost && cost.every(c => (state.items[c.item] ?? 0) >= c.qty);
  const max = opened ? affordable(state.items, level) : { levels: 0, cost: [] };
  const fx = (n: number) => weaponEffect(heroId, def.role, n);
  const nextM = d.milestones.find(m => m > (opened ? level : -1));
  return {
    heroId, type: weaponTypeOf(heroId), eligible, featureOpen, lock: featureOpen ? '' : unlockLabel(d.feature, content), owned: !!h,
    opened, level, max: d.maxLevel, star, needStar: d.unlockStar, block, cost, canPay,
    maxLevels: max.levels, maxCost: max.cost, material: d.material, have: state.items[d.material] ?? 0,
    effect: opened ? fx(level) : EMPTY,
    next: !opened ? fx(0) : level < d.maxLevel ? fx(level + 1) : null,
    milestones: [...d.milestones],
    nextMilestone: nextM !== undefined ? { level: nextM, effect: fx(nextM) } : null
  };
}

// Lệnh

const heroName = (ctx: Ctx, heroId: HeroId) => ctx.content.sim.heroes[heroId]?.name ?? heroId;
const itemName = (ctx: Ctx, item: string) => ctx.content.items[item]?.name ?? item;

/** "Không đủ Tinh Hồn Binh Khí (cần 20, có 12)". */
function missingText(state: PlayerState, cost: Reward, ctx: Ctx): string {
  const lines = mergeReward(cost)
    .filter(c => (state.items[c.item] ?? 0) < c.qty)
    .map(c => `${itemName(ctx, c.item)} (cần ${c.qty}, có ${state.items[c.item] ?? 0})`);
  return `Không đủ ${lines.join('; ')}`;
}

/** Điều kiện chung: tính năng mở, tướng có trong game và sở hữu, bậc có Binh Khí. */
function checkHero(state: PlayerState, heroId: HeroId, ctx: Ctx): { ok: true; hero: HeroState } | { ok: false; error: string } {
  const d = weaponData;
  if (typeof heroId !== 'string' || !ctx.content.sim.heroes[heroId]) return { ok: false, error: `Không có tướng ${String(heroId)} trong game` };
  if (!isUnlocked(d.feature, state, ctx.content)) return { ok: false, error: unlockLabel(d.feature, ctx.content) };
  const hero = state.heroes[heroId];
  if (!hero) return { ok: false, error: `Chưa sở hữu tướng ${heroName(ctx, heroId)}` };
  if (!weaponEligible(weaponRarity(state, heroId, ctx.content)!)) return { ok: false, error: `${heroName(ctx, heroId)} không có Binh Khí (chỉ SSR, UR)` };
  return { ok: true, hero };
}

const withWeapon = (state: PlayerState, heroId: HeroId, level: number): PlayerState =>
  ({ ...state, heroes: { ...state.heroes, [heroId]: { ...state.heroes[heroId]!, weapon: level } } });

export function weaponUnlock(state: PlayerState, cmd: Extract<Command, { kind: 'weapon_unlock' }>, ctx: Ctx) {
  const d = weaponData;
  const c = checkHero(state, cmd.heroId, ctx);
  if (!c.ok) return fail(c.error);
  if (weaponLevelOf(c.hero) !== null) return fail('Binh Khí đã mở');
  if (c.hero.star < d.unlockStar) return fail(`Cần ${d.unlockStar} sao để mở Binh Khí, ${heroName(ctx, cmd.heroId)} đang ${c.hero.star} sao`);
  const cost = mergeReward(d.unlockCost);
  const paid = spend(state, cost, ctx);
  if (!paid) return fail(missingText(state, cost, ctx));
  return ok(withWeapon(paid, cmd.heroId, 0), { reward: [], cost, meta: { level: 0 } });
}

export function weaponUpgrade(state: PlayerState, cmd: Extract<Command, { kind: 'weapon_upgrade' }>, ctx: Ctx) {
  const d = weaponData;
  const want = cmd.levels ?? 1;
  if (!isInt(want) || want < 1) return fail('Số cấp rèn phải là số nguyên từ 1');
  const c = checkHero(state, cmd.heroId, ctx);
  if (!c.ok) return fail(c.error);
  const from = weaponLevelOf(c.hero);
  if (from === null) return fail('Chưa mở Binh Khí');
  if (from >= d.maxLevel) return fail('Binh Khí đã tối đa');
  let cur = state;
  let lv = from;
  const spent: Reward = [];
  while (lv - from < want && lv < d.maxLevel) {
    const cost = mergeReward(weaponLevelCost(lv + 1));
    const paid = spend(cur, cost, ctx);
    if (!paid) {
      if (lv === from) return fail(missingText(cur, cost, ctx));
      break;
    }
    cur = paid;
    spent.push(...cost);
    lv++;
  }
  const passed = milestonesPassed(from, lv);
  return ok(withWeapon(cur, cmd.heroId, lv), {
    reward: [], cost: mergeReward(spent),
    meta: { level: lv, from, levels: lv - from, milestones: passed.join(','), milestone: passed[passed.length - 1] ?? 0 }
  });
}

// Đặt Lại tướng

/**
 * Phần Binh Khí và Thiên Phú khi Đặt Lại tướng (resetHero gọi): hero bỏ weapon, talents; refund là 100% đã tiêu cho Binh Khí
 * (weaponSpent). Tướng chưa mở gì thì hero giữ nguyên, refund rỗng.
 */
export function weaponResetHero(hero: HeroState): { hero: HeroState; refund: Reward } {
  if (hero.weapon === undefined && hero.talents === undefined) return { hero, refund: [] };
  const refund = weaponSpent(weaponLevelOf(hero));
  const { weapon: _w, talents: _t, ...rest } = hero;
  return { hero: rest, refund };
}
