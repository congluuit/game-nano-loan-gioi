// Trang bị: số liệu ở equipment/sets.json, tiers.json, drops.json; file này chỉ ép kiểu và kiểm tra.
// Logic sinh món ở @nxt/core equipment/generate.ts, các lệnh ở @nxt/core reducers/equipment.ts.
// Quy ước chỉ số: main và subs của một món là Bonus của @nxt/sim, nên hp, atk, def, spd là phần trăm (0,05 là +5%),
// crit, dodge, rageGain cộng thẳng. Trang bị chỉ đổ vào UnitInput.bonus (món, bộ 2 món) và UnitInput.passives (bộ 4 món),
// sim không biết gì về trang bị.
//   Chỉ số chính ở +0 = main[stat của ô] × mainGrowth^(bậc - 1) × mainMult của phẩm.
//   Đã cường hóa = chỉ số +0 × (1 + enhance.rate × plus).
//   Dòng phụ: subs của phẩm dòng, stat khác nhau và khác stat chính, giá trị đều trong [min, max] × subGrowth^(bậc - 1).
import { validatePassive } from '@nxt/sim';
import type { Bonus, Content, PassiveEffect, StatKey } from '@nxt/sim';
import type { ItemId } from './items';
import setsJson from './equipment/sets.json';
import tiersJson from './equipment/tiers.json';
import dropsJson from './equipment/drops.json';

/** Ô trang bị theo thứ tự trong HeroState.equip (chỉ số 0 đến 3); chỉ số 4 là ô Bảo Vật (mục 4.4, chưa làm). */
export type EquipSlot = 'weapon' | 'armor' | 'helmet' | 'boots';
export const EQUIP_SLOTS: readonly EquipSlot[] = ['weapon', 'armor', 'helmet', 'boots'];

/** Phẩm từ thấp tới cao: Thường, Tốt, Hiếm, Sử Thi, Truyền Thuyết. */
export type EquipRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export const EQUIP_RARITIES: readonly EquipRarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

/**
 * Nguồn sinh món, mỗi nguồn một bảng trọng số phẩm ở drops.json. dungeon: phó bản Lò Rèn, shop: món trang bị
 * bán ở cửa hàng không ghi phẩm cố định.
 */
export type EquipSource = 'idle' | 'forge' | 'merge' | 'dev' | 'dungeon' | 'shop';

export interface EquipSlotDef { id: EquipSlot; name: string; main: StatKey }
export interface EquipPieceDef { name: string; desc: string }

export interface EquipSetDef {
  id: string;
  name: string;
  /** Màu nhận diện bộ (viền chấm bộ, chữ tên bộ). */
  color: string;
  desc: string;
  /** Chỉ có từ sự kiện: không rơi ở treo máy, không ra khi rèn hay cấp dev ngẫu nhiên. */
  event?: boolean;
  /** Mặc đủ 2 món cùng bộ. */
  two: { desc: string; bonus: Bonus[] };
  /**
   * Mặc đủ 4 món cùng bộ (cộng thêm cả phần 2 món).
   * scoreAs: hiệu ứng nội tại quy đổi ra Bonus tương đương, dùng để chấm điểm Mặc tốt nhất (loadoutScore ở @nxt/core) và, từ nhóm
   * B, để lực chiến tính bộ 4 món (heroInput ghi vào UnitInput.powerBonus, teamPower cộng vào, sim bỏ qua trong trận).
   * Không vào trận. Số đo bằng sim (scripts/set-lib.ts, pnpm --filter @nxt/data exec tsx scripts/sets.ts): mười đội ngày 30 soi gương,
   * người mang có nội tại so với có +15% stat của scoreAs, lấy trung bình hai cách quy đổi (chênh máu còn lại, điểm thắng thua).
   * Trước là ước lượng tay, đo lại thì (cũ thành mới): Văn Phòng +12% Công thành +5% (30 nộ đầu trận chỉ sớm tuyệt kỹ
   * đầu một chút); Phông Bạt +9% thành +10% Công; Treo Máy +15% thành +33% Máu (hồi 2% mỗi 4 giây suốt trận mạnh hơn ước lượng);
   * Chuyển Việc giữ +12% Công; Đa Nghi +8% thành +4% Công; Gánh Team +10% thành +29% Thủ (người hàng trước); Nạp Đầu +8% thành
   * +3% Công. needsUlt: hiệu ứng chỉ có ích khi tướng có tuyệt kỹ (tướng R tính 0, cả ở lực chiến).
   */
  four: { desc: string; bonus?: Bonus[]; passive?: PassiveEffect[]; scoreAs?: Bonus[]; needsUlt?: boolean };
  pieces: Record<EquipSlot, EquipPieceDef>;
}

/** Một mẫu món (bộ x ô), id dạng `<bộ>_<ô>`. EquipState.def trỏ tới đây; ảnh ở public/ui/equip/<id>.webp. */
export interface EquipDef { id: string; set: string; slot: EquipSlot; name: string; desc: string }

export interface EquipRarityDef {
  id: EquipRarity;
  name: string;
  color: string;
  /** Số dòng phụ. */
  subs: number;
  /** Hệ số chỉ số chính. */
  mainMult: number;
}

export interface EquipTierDef {
  tier: number;
  /** Chương mở bậc này (rơi ở treo máy, rèn được). */
  chapter: number;
}

export interface EquipData {
  slots: EquipSlotDef[];
  sets: EquipSetDef[];
  /** Mọi mẫu món, sinh từ sets theo thứ tự bộ rồi ô. */
  defs: Readonly<Record<string, EquipDef>>;
  defOrder: readonly string[];
  tiers: EquipTierDef[];
  mainGrowth: number;
  subGrowth: number;
  rarities: EquipRarityDef[];
  /** Chỉ số chính ở bậc 1, phẩm Thường, +0, theo stat chính của ô. */
  main: Partial<Record<StatKey, number>>;
  /** Khoảng giá trị dòng phụ ở bậc 1. */
  subs: Record<StatKey, [number, number]>;
  /**
   * Cường hóa từ +n lên +n+1 tốn gold[n] vàng và stone[n] Đá Cường Hóa, nhân tierCostGrowth^(bậc - 1), làm tròn.
   * Luôn thành công.
   */
  enhance: { maxPlus: number; rate: number; gold: number[]; stone: number[]; tierCostGrowth: number };
  /** Đổi cấp cường hóa giữa hai món cùng ô: goldPerPlus × plus của món nguồn × tierCostGrowth^(bậc món đích - 1). */
  transfer: { goldPerPlus: number };
  /** Hợp nhất 3 món bậc T cùng phẩm: gold[T - 1] vàng. Bậc cao nhất không hợp nhất được. */
  merge: { gold: number[] };
  /**
   * Phân rã: dust[phẩm] Bụi Tinh Luyện và gold[phẩm] vàng, cả hai nhân tierGrowth^(bậc - 1) rồi làm tròn,
   * cộng stoneRefund phần Đá Cường Hóa đã tiêu cho plus (làm tròn xuống).
   */
  dismantle: { dust: Record<EquipRarity, number>; gold: Record<EquipRarity, number>; tierGrowth: number; stoneRefund: number };
  /** Rèn bậc T: blueprints Bản Vẽ `ban_ve_t<T>` và gold[T - 1] vàng, phẩm theo drops.rarityWeights.forge. */
  forge: { gold: number[]; blueprints: number };
  /** Kho: base ô, mỗi lần mở rộng thêm step ô với gem kim cương, tối đa max. */
  bag: { base: number; step: number; gem: number; max: number };
  /**
   * gearScore (@nxt/core equipment/generate.ts): trọng số mỗi stat là chênh lệch powerOf trên chỉ số trung bình roster ở
   * cấp refLevel, refStar sao; powerOf không tính Hồi Nộ nên +x rageGain tính như +x Công nhân rageGainAsAtk.
   * Chỉ dùng xếp hạng món, không ảnh hưởng trận.
   */
  score: { refLevel: number; refStar: number; rageGainAsAtk: number };
  /** Trọng số phẩm theo nguồn. */
  drops: { rarityWeights: Record<EquipSource, Record<EquipRarity, number>> };
}

const sets = setsJson as unknown as { slots: EquipSlotDef[]; sets: EquipSetDef[] };
const tiers = tiersJson as unknown as Omit<EquipData, 'slots' | 'sets' | 'defs' | 'defOrder' | 'drops'>;

export const equipDefId = (setId: string, slot: EquipSlot) => `${setId}_${slot}`;

function buildDefs(list: readonly EquipSetDef[]): EquipDef[] {
  const out: EquipDef[] = [];
  for (const s of list) {
    for (const slot of EQUIP_SLOTS) {
      const p = s.pieces[slot];
      if (p) out.push({ id: equipDefId(s.id, slot), set: s.id, slot, name: p.name, desc: p.desc });
    }
  }
  return out;
}

const defList = buildDefs(sets.sets);

export const equipment: EquipData = {
  slots: sets.slots,
  sets: sets.sets,
  defs: Object.fromEntries(defList.map(d => [d.id, d])),
  defOrder: defList.map(d => d.id),
  ...tiers,
  drops: dropsJson as unknown as EquipData['drops']
};

export const equipSetById: Readonly<Record<string, EquipSetDef>> = Object.fromEntries(equipment.sets.map(s => [s.id, s]));
export const equipRarityById: Readonly<Record<EquipRarity, EquipRarityDef>> =
  Object.fromEntries(equipment.rarities.map(r => [r.id, r])) as Record<EquipRarity, EquipRarityDef>;

/** Chỉ số 0 đến 3 của ô trong HeroState.equip. */
export const equipSlotIndex = (slot: EquipSlot) => EQUIP_SLOTS.indexOf(slot);

/** Bậc cao nhất đã mở ở chương chapter (ít nhất bậc 1). */
export function maxTierAt(chapter: number, d: EquipData = equipment): number {
  let t = 1;
  for (const x of d.tiers) if (chapter >= x.chapter) t = Math.max(t, x.tier);
  return t;
}

const STATS: readonly StatKey[] = ['hp', 'atk', 'def', 'spd', 'crit', 'dodge', 'rageGain'];

/**
 * Lỗi dữ liệu trang bị (rỗng là hợp lệ). itemIds là vật phẩm (itemOrder) để kiểm Bản Vẽ, Đá, Bụi; sim là nội dung trận để
 * kiểm nội tại bộ 4 món bằng validatePassive của @nxt/sim (cùng luật với nội tại tướng).
 */
export function validateEquipment(d: EquipData, itemIds: readonly ItemId[], sim: Content): string[] {
  const errors: string[] = [];
  const slotIds = d.slots.map(s => s.id);
  if (slotIds.join() !== EQUIP_SLOTS.join()) errors.push(`slots phải là ${EQUIP_SLOTS.join(', ')} theo đúng thứ tự`);
  for (const s of d.slots) if (d.main[s.main] === undefined) errors.push(`main: thiếu chỉ số chính ${s.main} của ô ${s.id}`);
  const ids = new Set<string>();
  for (const s of d.sets) {
    if (ids.has(s.id)) errors.push(`${s.id}: trùng id bộ`);
    ids.add(s.id);
    for (const slot of EQUIP_SLOTS) if (!s.pieces[slot]?.name) errors.push(`${s.id}: thiếu món ô ${slot}`);
    for (const b of [...s.two.bonus, ...(s.four.bonus ?? []), ...(s.four.scoreAs ?? [])]) {
      if (!STATS.includes(b.stat)) errors.push(`${s.id}: stat lạ ${b.stat}`);
      if (!(b.value > 0)) errors.push(`${s.id}: giá trị ${b.stat} phải dương`);
    }
    if (!s.four.bonus?.length && !s.four.passive?.length) errors.push(`${s.id}: bộ 4 món không có hiệu ứng`);
    // Nội tại bộ 4 món mà không quy đổi thì Mặc tốt nhất coi như không có, dễ phá bộ.
    if (s.four.passive?.length && !s.four.scoreAs?.length) errors.push(`${s.id}: bộ 4 món có nội tại nhưng thiếu scoreAs`);
    for (const p of s.four.passive ?? []) errors.push(...validatePassive(`bộ ${s.id}`, p, sim));
  }
  if (!d.sets.some(s => !s.event)) errors.push('cần ít nhất một bộ không phải sự kiện');
  const tierNums = d.tiers.map(t => t.tier);
  tierNums.forEach((t, i) => { if (t !== i + 1) errors.push(`tiers: bậc thứ ${i + 1} là ${t}`); });
  for (let i = 1; i < d.tiers.length; i++) if (d.tiers[i]!.chapter < d.tiers[i - 1]!.chapter) errors.push('tiers: chương mở phải tăng dần');
  if (d.rarities.map(r => r.id).join() !== EQUIP_RARITIES.join()) errors.push(`rarities phải là ${EQUIP_RARITIES.join(', ')} theo đúng thứ tự`);
  for (const r of d.rarities) if (r.subs < 0 || r.subs > STATS.length - 1) errors.push(`${r.id}: số dòng phụ ${r.subs} sai`);
  for (const k of STATS) {
    const range = d.subs[k];
    if (!range || !(range[0] > 0 && range[1] >= range[0])) errors.push(`subs.${k}: khoảng sai`);
  }
  const n = d.enhance.maxPlus;
  if (d.enhance.gold.length !== n || d.enhance.stone.length !== n) errors.push(`enhance: gold và stone cần ${n} phần tử`);
  if (d.merge.gold.length !== d.tiers.length - 1) errors.push(`merge.gold cần ${d.tiers.length - 1} phần tử`);
  if (d.forge.gold.length !== d.tiers.length) errors.push(`forge.gold cần ${d.tiers.length} phần tử`);
  for (const t of d.tiers) if (!itemIds.includes(`ban_ve_t${t.tier}`)) errors.push(`thiếu vật phẩm ban_ve_t${t.tier}`);
  for (const id of ['da_cuonghoa', 'bui_tinhluyen', 'vang', 'kimcuong']) if (!itemIds.includes(id)) errors.push(`thiếu vật phẩm ${id}`);
  for (const [src, w] of Object.entries(d.drops.rarityWeights)) {
    const sum = EQUIP_RARITIES.reduce((a, r) => a + (w[r] ?? 0), 0);
    if (!(sum > 0)) errors.push(`drops.${src}: tổng trọng số phải dương`);
  }
  if (!(d.bag.base > 0 && d.bag.max >= d.bag.base && d.bag.step > 0)) errors.push('bag: số ô sai');
  if (!(d.score.refLevel >= 1 && d.score.refStar >= 1 && d.score.rageGainAsAtk >= 0)) errors.push('score: số sai');
  return errors;
}
