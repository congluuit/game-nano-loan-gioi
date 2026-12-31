// Tiến trình tướng: số liệu ở progression.json, file này chỉ ép kiểu và kiểm tra.
// Phần sim cần (hệ số sao, bậc, cấp) là ProgressionDef của @nxt/sim; phần kinh tế (chi phí, Lục) chỉ core và UI dùng.
import type { ProgressionDef, Rarity } from '@nxt/sim';
import type { ItemId, Reward } from './items';
import progressionJson from './progression.json';

export interface CodexMilestone { points: number; reward: Reward }

export interface ProgressionData extends ProgressionDef {
  /** Sao tối đa theo bậc gacha. */
  starMax: Record<Rarity, number>;
  /** Trần cấp theo sao, chỉ số là sao (phần tử 0 bỏ trống). */
  levelCapByStar: number[];
  /** Chi phí lên một cấp từ cấp lv: vàng goldBase × lv^goldExp, kinh nghiệm expBase × lv^expExp. */
  level: { goldBase: number; goldExp: number; expBase: number; expExp: number };
  /** Đột phá ở mỗi mốc cấp chia hết cho every: stones[i] Đá Đột Phá và gold[i] vàng cho mốc thứ i (0 là mốc 20). */
  breakthrough: { every: number; stones: number[]; gold: number[] };
  /** Mảnh riêng để lên sao kế tiếp, chỉ số là (sao hiện tại - sao khởi điểm). */
  starShards: Record<Rarity, number[]>;
  /** Mảnh Vạn Năng theo bậc và tỷ lệ tối đa thay mảnh riêng mỗi lần lên sao. */
  universalShard: Partial<Record<Rarity, ItemId>>;
  universalMaxRate: number;
  /** Mảnh riêng để mở tướng chưa sở hữu. */
  unlockShards: Record<Rarity, number>;
  awaken: { star: number; cost: Reward };
  /**
   * Siêu Việt: tướng SSR (cả UR) đủ star sao lên bậc 1 tới max; cost[i] là chi phí lên bậc i + 1. Bậc lưu ở
   * HeroState.transcend, hệ số chỉ số ở transcendMult, chiêu thứ 4 ở transcendSkill (ProgressionDef của sim).
   */
  transcend: { star: number; max: number; cost: Reward[] };
  reset: { gem: number; freePerWeek: number };
  codex: {
    pointsPerStar: Record<Rarity, number>;
    awakenPoints: Record<Rarity, number>;
    /** Mỗi 100 điểm cộng bonusPer100 Máu và Công cho mọi tướng, tối đa maxBonus. */
    bonusPer100: number;
    maxBonus: number;
    milestones: CodexMilestone[];
  };
}

export const progression = progressionJson as unknown as ProgressionData;

/** Kiểm tra progression.json; trả danh sách lỗi, rỗng là hợp lệ. itemIds để soát id vật phẩm trong chi phí và thưởng. */
export function validateProgression(p: ProgressionData = progression, itemIds: readonly string[] = []): string[] {
  const errs: string[] = [];
  const rarities: Rarity[] = ['R', 'SR', 'SSR', 'UR'];
  const has = (id: string) => itemIds.length === 0 || itemIds.includes(id);
  for (const r of rarities) {
    const start = p.starStart[r], max = p.starMax[r];
    if (!(start >= 1 && max >= start)) errs.push(`sao ${r}: khởi điểm ${start}, tối đa ${max} không hợp lệ`);
    if (p.starShards[r].length !== max - start) errs.push(`starShards ${r} cần ${max - start} mốc, có ${p.starShards[r].length}`);
    if (!(p.rarityMult[r] > 0)) errs.push(`rarityMult ${r} phải dương`);
    // UR không có Mảnh Vạn Năng: mảnh UR chỉ từ Banner Tuần và sự kiện.
    const uni = p.universalShard[r];
    if (r === 'UR') { if (uni !== undefined) errs.push(`universalShard UR phải bỏ trống`); }
    else if (uni === undefined || !has(uni)) errs.push(`universalShard ${r}: không có vật phẩm ${uni}`);
  }
  const topStar = Math.max(...rarities.map(r => p.starMax[r]));
  if (p.levelCapByStar.length < topStar + 1) errs.push(`levelCapByStar thiếu mốc tới sao ${topStar}`);
  if (p.starMult.length < topStar + 1) errs.push(`starMult thiếu mốc tới sao ${topStar}`);
  for (let s = 2; s <= topStar; s++) {
    if (!(p.levelCapByStar[s]! > p.levelCapByStar[s - 1]!)) errs.push(`levelCapByStar phải tăng ở sao ${s}`);
    if (!(p.starMult[s]! > p.starMult[s - 1]!)) errs.push(`starMult phải tăng ở sao ${s}`);
  }
  const topCap = p.levelCapByStar[topStar]!;
  const breaks = Math.floor((topCap - 1) / p.breakthrough.every);
  if (p.breakthrough.stones.length < breaks || p.breakthrough.gold.length < breaks) errs.push(`breakthrough cần ${breaks} mốc tới cấp ${topCap}`);
  for (const c of p.awaken.cost) if (!has(c.item)) errs.push(`awaken: không có vật phẩm ${c.item}`);
  // Siêu Việt: SSR và UR lên được (cùng giá, cùng hệ số), cần đủ sao; mỗi bậc một chi phí; hệ số và chiêu thứ 4 theo bậc.
  const t = p.transcend;
  const tcTop = Math.min(p.starMax.SSR, p.starMax.UR);
  if (!(Number.isInteger(t.max) && t.max >= 1)) errs.push(`transcend.max ${t.max} phải là số nguyên từ 1`);
  if (!(t.star >= 1 && t.star <= tcTop)) errs.push(`transcend.star ${t.star} phải trong 1 tới sao tối đa SSR, UR ${tcTop}`);
  if (t.cost.length !== t.max) errs.push(`transcend.cost cần ${t.max} bậc, có ${t.cost.length}`);
  t.cost.forEach((cost, i) => {
    if (cost.length === 0) errs.push(`transcend.cost bậc ${i + 1} rỗng`);
    for (const c of cost) {
      if (!has(c.item)) errs.push(`transcend.cost bậc ${i + 1}: không có vật phẩm ${c.item}`);
      if (!(Number.isInteger(c.qty) && c.qty > 0)) errs.push(`transcend.cost bậc ${i + 1}: số lượng ${c.item} phải nguyên dương`);
    }
  });
  if (p.transcendMult.length !== t.max + 1) errs.push(`transcendMult cần ${t.max + 1} mốc (bậc 0 tới ${t.max}), có ${p.transcendMult.length}`);
  if (p.transcendMult[0] !== 1) errs.push('transcendMult bậc 0 phải là 1');
  for (let i = 1; i < p.transcendMult.length; i++) {
    if (!(p.transcendMult[i]! > p.transcendMult[i - 1]!)) errs.push(`transcendMult phải tăng ở bậc ${i}`);
  }
  const ts = p.transcendSkill;
  if (ts) {
    if (!(Number.isInteger(ts.unlock) && ts.unlock >= 1 && ts.unlock <= t.max)) errs.push(`transcendSkill.unlock ${ts.unlock} phải trong 1 tới ${t.max}`);
    if (!(ts.cooldown > 0)) errs.push('transcendSkill.cooldown phải dương');
    if (!(ts.first >= 0)) errs.push('transcendSkill.first không được âm');
    if (ts.urCut !== undefined && !(ts.urCut >= 0 && ts.urCut * t.max < ts.cooldown)) errs.push(`transcendSkill.urCut ${ts.urCut} phải từ 0 và cắt hết ${t.max} bậc vẫn còn hồi`);
  }
  let last = 0;
  p.codex.milestones.forEach((m, i) => {
    if (!(m.points > last)) errs.push(`codex milestone ${i} phải tăng dần`);
    last = m.points;
    for (const r of m.reward) if (!has(r.item)) errs.push(`codex milestone ${i}: không có vật phẩm ${r.item}`);
  });
  return errs;
}
