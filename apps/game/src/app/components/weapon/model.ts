// Dữ liệu cho tab Bản Mệnh: gom weaponView, talentView của @nxt/core về dạng màn đọc thẳng (chữ khóa đủ câu, mốc kèm
// phần thêm riêng, cây xếp tầng). Số và luật nằm ở @nxt/core và @nxt/data; màn không tự đặt số.
import { defaultContent, talentView, weaponView } from '@nxt/core';
import type { PlayerState, TalentNodeView } from '@nxt/core';
import { content, talentTextOf, unlockById, weaponData, weaponEffect } from '@nxt/data';
import type { Reward } from '@nxt/data';
import type { Bonus, PassiveEffect } from '@nxt/sim';
import { heroTier } from '../../rarity';

// Binh Khí

export type WeaponLock = '' | 'rarity' | 'feature' | 'star';

export interface WeaponMilestone {
  at: number;
  reached: boolean;
  /** Chỉ số mốc này cộng thêm so với cấp ngay dưới, trừ phần cộng đều mỗi cấp. */
  bonus: Bonus[];
  /** Nội tại mới mở ở mốc này. */
  passives: PassiveEffect[];
}

export interface WeaponModel {
  heroId: string;
  role: string;
  faction: string;
  /** Bậc tính Thăng UR (khung icon SSR hay UR). */
  rarity: string;
  /** Loại vũ khí (icon dùng chung tô màu phe). */
  type: string;
  lock: WeaponLock;
  /** Chữ khóa đủ câu ('' là không khóa). */
  lockText: string;
  /** Đã mở (HeroState.weapon có giá trị). */
  unlocked: boolean;
  level: number;
  max: number;
  star: number;
  needStar: number;
  unlockCost: Reward;
  canUnlock: boolean;
  /** Giá lên cấp kế; null khi đã tối đa hoặc chưa mở. */
  nextCost: Reward | null;
  /** Số cấp rèn được ngay bằng vật liệu đang có (0 là không rèn được cấp nào) và tổng giá. */
  maxLevels: number;
  maxCost: Reward;
  bonus: Bonus[];
  passives: PassiveEffect[];
  /** Chỉ số ở cấp kế (null khi tối đa hay chưa mở), để hiện cột "cấp kế". */
  nextBonus: Bonus[] | null;
  milestones: WeaponMilestone[];
  /** Mốc kế chưa đạt (null khi đã qua hết). */
  nextMilestone: number | null;
  material: string;
}

/** Bonus cộng dồn theo stat (một dòng một chỉ số). */
export function sumBonus(list: readonly Bonus[]): Bonus[] {
  const out: Bonus[] = [];
  for (const b of list) {
    const o = out.find(x => x.stat === b.stat);
    if (o) o.value += b.value; else out.push({ stat: b.stat, value: b.value });
  }
  return out;
}

function diffBonus(cur: Bonus[], prev: Bonus[]): Bonus[] {
  return cur.map(b => ({ stat: b.stat, value: b.value - (prev.find(p => p.stat === b.stat)?.value ?? 0) })).filter(b => b.value > 1e-9);
}

/** Câu khóa tính năng: "Binh Khí mở ở ải 6-20." */
function featureText(lock: string): string {
  const name = unlockById(weaponData.feature)?.name ?? 'Binh Khí';
  return lock ? `${name} ${lock.replace(/^Mở/, 'mở')}.` : '';
}

export function weaponModel(state: PlayerState, heroId: string): WeaponModel {
  const def = content.heroes[heroId]!;
  const v = weaponView(state, heroId, defaultContent())!;
  const role = def.role;

  let lock: WeaponLock = '';
  let lockText = '';
  if (!v.eligible) { lock = 'rarity'; lockText = 'Chỉ tướng SSR và UR có Binh Khí Bản Mệnh. Tướng này đánh tay không vẫn vui.'; }
  else if (!v.featureOpen) { lock = 'feature'; lockText = featureText(v.lock); }
  else if (!v.opened && v.star < v.needStar) { lock = 'star'; lockText = `Cần ${v.needStar} sao để mở Binh Khí. Tướng đang ${v.star} sao.`; }

  // Mốc: phần thêm riêng = hiệu ứng ở mốc trừ cấp ngay dưới, trừ tiếp phần cộng đều một cấp (cấp 1 trừ cấp 0).
  const fx = (n: number) => weaponEffect(heroId, role, n);
  const step = diffBonus(sumBonus(fx(1).bonus), sumBonus(fx(0).bonus));
  const milestones = v.milestones.map(at => {
    const e = fx(at), prev = fx(at - 1);
    const extra = diffBonus(sumBonus(e.bonus), sumBonus(prev.bonus));
    const own = extra.map(b => ({ stat: b.stat, value: b.value - (step.find(s => s.stat === b.stat)?.value ?? 0) })).filter(b => b.value > 1e-9);
    return { at, reached: v.opened && v.level >= at, bonus: own, passives: e.passives.slice(prev.passives.length) };
  });

  return {
    heroId, role, faction: def.faction, rarity: heroTier(def, state.heroes[heroId]), type: v.type, lock, lockText, unlocked: v.opened, level: v.level, max: v.max,
    star: v.star, needStar: v.needStar,
    unlockCost: !v.opened && v.cost ? v.cost : weaponData.unlockCost,
    canUnlock: !v.opened && v.block === '' && v.canPay,
    nextCost: v.opened ? v.cost : null,
    maxLevels: v.maxLevels, maxCost: v.maxCost,
    bonus: sumBonus(v.effect.bonus), passives: v.effect.passives,
    nextBonus: v.opened && v.next ? sumBonus(v.next.bonus) : null,
    milestones,
    nextMilestone: v.nextMilestone?.level ?? null,
    material: v.material
  };
}

// Thiên Phú

export type TalentNodeState = TalentNodeView['state'];

export interface TalentNodeModel {
  view: TalentNodeView;
  /** Tầng trong nhánh (0 là gốc), theo chuỗi requires. */
  tier: number;
}

export interface TalentModel {
  heroId: string;
  role: string;
  /** '' là mở; khác rỗng là chữ khóa. */
  lockText: string;
  unlockLevel: number;
  level: number;
  points: number;
  used: number;
  left: number;
  canReset: boolean;
  branches: { id: string; nodes: TalentNodeModel[] }[];
  picks: string[];
}

function tierOf(id: string, all: Map<string, TalentNodeView>, seen = new Set<string>()): number {
  const n = all.get(id);
  if (!n || !n.requires.length || seen.has(id)) return 0;
  seen.add(id);
  return 1 + Math.max(...n.requires.map(r => tierOf(r, all, seen)));
}

export function talentModel(state: PlayerState, heroId: string): TalentModel {
  const def = content.heroes[heroId]!;
  const v = talentView(state, heroId, defaultContent())!;
  const all = new Map<string, TalentNodeView>();
  for (const b of v.branches) for (const n of b.nodes) all.set(n.id, n);

  let lockText = '';
  if (!v.owned) lockText = 'Chưa có tướng này. Chiêu mộ rồi mới mở Thiên Phú.';
  else if (!v.hasTree) lockText = 'Cây Thiên Phú của vai này đang được vẽ. Sếp quay lại sau.';
  else if (!v.unlocked) lockText = `Thiên Phú mở khi tướng đạt cấp ${v.unlockLevel}. Tướng đang cấp ${v.level}.`;

  return {
    heroId, role: def.role, lockText, unlockLevel: v.unlockLevel, level: v.level, points: v.points, used: v.used, left: v.left,
    canReset: v.canReset, picks: v.picks,
    branches: v.branches.map(b => ({ id: b.id, nodes: b.nodes.map(n => ({ view: n, tier: tierOf(n.id, all) })) }))
  };
}

/** Tên và mô tả nút, nhánh (chữ ịch bản, text/talents.vi.json). */
export const talentName = (kind: 'branch' | 'node', id: string) => talentTextOf(kind, id);
