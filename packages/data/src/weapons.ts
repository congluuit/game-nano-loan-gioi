// Binh Khí Bản Mệnh. Số liệu ở weapons.json, chữ (tên món, câu hài, mô tả mốc) ở
// text/weapons.vi.json, logic mở và cường hóa ở @nxt/core reducers/weapon.ts, cộng vào trận qua heroInput (bonus và passives như
// bộ trang bị, không sửa sim).
// Quy ước:
//   - Mỗi tướng bậc rarities (SSR, UR; SSR đã Thăng UR vẫn tính) có một món riêng, mở khi đủ unlockStar sao bằng unlockCost.
//   - Cấp +0 tới +maxLevel. Hiệu ứng theo khuôn của vai (roles), không viết tay từng món:
//       perLevel: cấp L cộng L lần mỗi dòng (nghĩa Bonus của sim: hp, atk, def, spd phần trăm; crit, dodge, rageGain cộng thẳng);
//       milestone: từ mốc milestones[0] (+10) cộng thêm các dòng này;
//       passives20: từ mốc milestones[1] (+20) thêm nội tại (PassiveEffect sim đã có, chỉ loại áp được từ UnitInput.passives);
//       passives30: từ mốc milestones[2] (+30) thêm nội tại nữa, cộng dồn với passives20 (skillMod cùng chiêu thì mult nhân dồn).
//     overrides[heroId] đè từng phần của khuôn cho tướng có chất riêng (mô tả mốc đè ở text/weapons.vi.json cùng khóa).
//   - Giá cấp n (từ n - 1 lên n): material base + step x (n - 1), vàng goldBase + goldStep x (n - 1).
//   - Loại vũ khí (icon dùng chung tô màu theo phe) theo types[heroId], danh sách loại ở WEAPON_TYPES.
import type { Bonus, PassiveEffect, Role } from '@nxt/sim';
import type { FeatureId } from './unlocks';
import type { ItemId, Reward } from './items';
import weaponsJson from './weapons.json';
import weaponTextJson from './text/weapons.vi.json';

/** Khuôn hiệu ứng Binh Khí của một vai (hay phần đè của một tướng). */
export interface WeaponTemplate {
  /** Mỗi cấp cộng value của từng dòng (cấp L nhận L x value). */
  perLevel: Bonus[];
  /** Cộng thêm từ mốc milestones[0] (+10). */
  milestone: Bonus[];
  /** Nội tại từ mốc milestones[1] (+20). */
  passives20: PassiveEffect[];
  /** Nội tại thêm từ mốc milestones[2] (+30), cộng dồn với passives20. */
  passives30: PassiveEffect[];
}

export interface WeaponData {
  feature: FeatureId;
  rarities: string[];
  unlockStar: number;
  unlockCost: Reward;
  maxLevel: number;
  material: ItemId;
  levelCost: { base: number; step: number; goldBase: number; goldStep: number };
  milestones: number[];
  /** Khuôn theo vai (đủ 7 vai). */
  roles: Record<Role, WeaponTemplate>;
  /** Đè khuôn theo tướng (chỉ phần ghi). */
  overrides: Record<string, Partial<WeaponTemplate>>;
  /** Loại vũ khí của từng tướng (mọi tướng gacha, kể cả R, SR để dùng sau). */
  types: Record<string, string>;
}

export const weaponData = weaponsJson as unknown as WeaponData;

/**
 * Loại vũ khí để vẽ icon dùng chung (trắng xám, tô màu theo phe). core: có tướng SSR hay UR dùng, phải có icon ngay;
 * còn lại chỉ tướng R, SR dùng (chưa có Binh Khí), vẽ sau. Tên hiện ở text/weapons.vi.json khóa types.
 */
export const WEAPON_TYPES: readonly { id: string; core: boolean; look: string }[] = [
  { id: 'kiem', core: true, look: 'kiếm thẳng hai lưỡi, chuôi tròn, tua kiếm' },
  { id: 'dao', core: true, look: 'đao ngắn lưỡi cong một bản (song đao, đại đao cầm tay)' },
  { id: 'dao_gam', core: true, look: 'dao găm ngắn, chuôi có đính đá' },
  { id: 'dai_dao', core: true, look: 'đại đao cán dài lưỡi trăng khuyết (Thanh Long Yển Nguyệt)' },
  { id: 'kich', core: true, look: 'kích cán dài: mũi giáo kèm lưỡi trăng non một bên hay hai bên' },
  { id: 'giao', core: true, look: 'giáo, thương cán dài mũi nhọn, có tua dưới mũi' },
  { id: 'dinh_ba', core: true, look: 'đinh ba (chĩa ba) cán dài' },
  { id: 'quat', core: true, look: 'quạt xòe nửa vòng (quạt lông, quạt nan)' },
  { id: 'cung', core: true, look: 'cung gỗ có dây, hay nỏ tay' },
  { id: 'gay', core: true, look: 'gậy, côn trơn cán dài hai đầu bịt (Như Ý, gậy trúc, gậy tự sướng)' },
  { id: 'truong', core: true, look: 'pháp trượng đầu có vật (hồ lô, gương, đầu lâu, đuốc, nụ hoa)' },
  { id: 'thien_truong', core: true, look: 'thiền trượng nhà sư: đầu xẻng nguyệt nha hay vòng tích trượng' },
  { id: 'bua', core: true, look: 'búa, rìu đốn củi cán gỗ' },
  { id: 'roi', core: true, look: 'roi sắt, giản: thanh cứng có đốt' },
  { id: 'am_khi', core: true, look: 'ám khí ném: chiếc dép, hòn sạn, túi đá (vẽ một chiếc dép lê kèm ba hòn sạn)' },
  { id: 'kim', core: false, look: 'kim châm cứu to' },
  { id: 'phat_tran', core: false, look: 'phất trần cán gỗ, chùm lông trắng' },
  { id: 'but', core: false, look: 'bút lông to' },
  { id: 'sach', core: false, look: 'quyển binh thư đóng chỉ' },
  { id: 'nhac_cu', core: false, look: 'sáo trúc' },
  { id: 'quyen', core: false, look: 'nắm đấm quấn vải (tay không)' }
];

/** Phần cộng vào trận của Binh Khí cấp level (0 là +0 đã mở): Bonus cộng chỉ số, passives nội tại. */
export interface WeaponEffect {
  bonus: Bonus[];
  passives: PassiveEffect[];
}

/** Giá lên cấp level (từ level - 1). */
export function weaponLevelCost(level: number, d: WeaponData = weaponData): Reward {
  const n = Math.max(1, Math.floor(level));
  const c = d.levelCost;
  return [{ item: d.material, qty: c.base + c.step * (n - 1) }, { item: 'vang', qty: c.goldBase + c.goldStep * (n - 1) }];
}

/** Tổng giá từ cấp from lên cấp to (from < to; dùng cho rèn nhiều cấp, hoàn vật liệu). Gộp theo vật phẩm. */
export function weaponCostRange(from: number, to: number, d: WeaponData = weaponData): Reward {
  const sum = new Map<string, number>();
  for (let n = Math.max(0, Math.floor(from)) + 1; n <= Math.min(d.maxLevel, Math.floor(to)); n++) {
    for (const r of weaponLevelCost(n, d)) sum.set(r.item, (sum.get(r.item) ?? 0) + r.qty);
  }
  return [...sum].map(([item, qty]) => ({ item, qty }));
}

/** Tướng heroId có Binh Khí không (theo bậc trong dữ liệu tướng; core truyền rarity đã tính Thăng UR). */
export function weaponEligible(rarity: string, d: WeaponData = weaponData): boolean {
  return d.rarities.includes(rarity);
}

/** Khuôn đã đè của tướng heroId (vai role). Vai lạ thì khuôn rỗng. */
export function weaponTemplateOf(heroId: string, role: string, d: WeaponData = weaponData): WeaponTemplate {
  const base = d.roles[role as Role] ?? { perLevel: [], milestone: [], passives20: [], passives30: [] };
  return { ...base, ...(d.overrides[heroId] ?? {}) };
}

const round4 = (v: number) => Math.round(v * 10000) / 10000;

/** Hiệu ứng Binh Khí của tướng heroId (vai role) ở cấp level: chỉ số mỗi cấp, mốc +10, nội tại +20 và +30. */
export function weaponEffect(heroId: string, role: string, level: number, d: WeaponData = weaponData): WeaponEffect {
  const lv = Math.min(d.maxLevel, Math.max(0, Math.floor(level)));
  if (!(lv > 0)) return { bonus: [], passives: [] };
  const t = weaponTemplateOf(heroId, role, d);
  const [m10 = Infinity, m20 = Infinity, m30 = Infinity] = d.milestones;
  const sum = new Map<Bonus['stat'], number>();
  const add = (bs: readonly Bonus[], k: number) => { for (const b of bs) sum.set(b.stat, (sum.get(b.stat) ?? 0) + b.value * k); };
  add(t.perLevel, lv);
  if (lv >= m10) add(t.milestone, 1);
  const bonus = [...sum].filter(([, v]) => v !== 0).map(([stat, v]) => ({ stat, value: round4(v) }));
  const passives = [...(lv >= m20 ? t.passives20 : []), ...(lv >= m30 ? t.passives30 : [])];
  return { bonus, passives };
}

/** Mốc đã đạt ở cấp level (theo milestones). */
export function weaponMilestonesReached(level: number, d: WeaponData = weaponData): number[] {
  return d.milestones.filter(m => level >= m);
}

/** Loại vũ khí để chọn icon (một id trong WEAPON_TYPES). Tướng chưa ghi (quái) thì 'kiem'. */
export function weaponTypeOf(heroId: string, d: WeaponData = weaponData): string {
  return d.types[heroId] ?? 'kiem';
}

// Chữ

export interface WeaponNameText {
  name: string;
  flavor: string;
  /** Mô tả mốc đè cho tướng có overrides (khóa m10, m20, m30), khớp số trong weapons.json. */
  m10?: string;
  m20?: string;
  m30?: string;
}

export interface WeaponText {
  ui: Record<string, string>;
  /** Tên loại vũ khí theo id trong WEAPON_TYPES. */
  types: Record<string, string>;
  /** Mô tả mốc theo vai (m10, m20, m30), khớp số trong khuôn của vai. */
  roles: Record<string, { m10: string; m20: string; m30: string }>;
  /** Tên và câu hài từng món theo heroId. */
  weapons: Record<string, WeaponNameText>;
}

const weaponText = weaponTextJson as unknown as WeaponText;

export function weaponTextOf(): WeaponText {
  return weaponText;
}

/** Tên Binh Khí của tướng (chưa có chữ thì "Binh Khí"). */
export function weaponName(heroId: string): string {
  return weaponText.weapons[heroId]?.name ?? weaponText.ui.title ?? 'Binh Khí';
}

/** Câu hài của Binh Khí (chưa có thì rỗng). */
export function weaponFlavor(heroId: string): string {
  return weaponText.weapons[heroId]?.flavor ?? '';
}

/** Tên loại vũ khí (chưa có thì id). */
export function weaponTypeName(type: string): string {
  return weaponText.types[type] ?? type;
}

/** Mô tả mốc at (một trong milestones) của Binh Khí tướng heroId vai role: chữ đè của tướng nếu có, không thì chữ của vai. */
export function weaponMilestoneDesc(heroId: string, role: string, at: number, d: WeaponData = weaponData): string {
  const i = d.milestones.indexOf(at);
  if (i < 0) return '';
  const key = (['m10', 'm20', 'm30'] as const)[i]!;
  return weaponText.weapons[heroId]?.[key] ?? weaponText.roles[role]?.[key] ?? '';
}

// Kiểm tra

export interface WeaponHeroRef { id: string; rarity: string; role: string; monster?: boolean }

/**
 * Lỗi dữ liệu Binh Khí (rỗng là hợp lệ): số chung hợp lệ, vật liệu có thật, mốc tăng trong 1 đến maxLevel, khuôn đủ vai, chỉ số
 * khuôn dương, đè chỉ cho tướng có Binh Khí, loại vũ khí đủ mọi tướng gacha và nằm trong WEAPON_TYPES, loại core phủ mọi tướng có
 * Binh Khí, chữ đủ tên, câu hài cho mọi tướng có Binh Khí, mô tả mốc cho mọi vai và mọi phần đè có nội tại hay chỉ số. Nội tại soát
 * bằng validatePassive của sim ở test (không lặp ở đây).
 */
export function validateWeapons(d: WeaponData, itemIds: readonly string[], heroes: readonly WeaponHeroRef[], roles: readonly string[]): string[] {
  const errs: string[] = [];
  const has = (id: string) => itemIds.includes(id);
  if (!(Number.isInteger(d.maxLevel) && d.maxLevel >= 1)) errs.push('maxLevel phải nguyên từ 1');
  if (!(d.unlockStar >= 1)) errs.push('unlockStar phải từ 1');
  if (!has(d.material)) errs.push(`không có vật phẩm ${d.material}`);
  for (const r of d.unlockCost) if (!has(r.item) || !(r.qty > 0)) errs.push(`unlockCost ${r.item} không hợp lệ`);
  if (!d.unlockCost.some(r => r.item === d.material)) errs.push('unlockCost cần vật liệu');
  const c = d.levelCost;
  if (!(c.base > 0 && c.step >= 0 && c.goldBase > 0 && c.goldStep >= 0)) errs.push('levelCost phải dương');
  if (d.milestones.length !== 3) errs.push('milestones cần đúng 3 mốc (+10, +20, +30)');
  let last = 0;
  for (const m of d.milestones) {
    if (!(Number.isInteger(m) && m > last && m <= d.maxLevel)) errs.push(`mốc ${m} phải tăng trong 1 đến ${d.maxLevel}`);
    last = m;
  }
  const typeIds = new Set(WEAPON_TYPES.map(t => t.id));
  const coreIds = new Set(WEAPON_TYPES.filter(t => t.core).map(t => t.id));
  for (const t of WEAPON_TYPES) if (!weaponText.types[t.id]) errs.push(`loại ${t.id}: thiếu tên trong text/weapons.vi.json`);
  const checkBonus = (where: string, bs: readonly Bonus[] | undefined) => {
    for (const b of bs ?? []) if (!(Number.isFinite(b.value) && b.value > 0)) errs.push(`${where}: ${b.stat} phải dương`);
  };
  for (const r of roles) {
    const t = d.roles[r as Role];
    if (!t) { errs.push(`vai ${r}: chưa có khuôn`); continue; }
    if (!t.perLevel.length) errs.push(`vai ${r}: perLevel rỗng`);
    if (!t.milestone.length) errs.push(`vai ${r}: milestone rỗng`);
    if (!t.passives20.length) errs.push(`vai ${r}: passives20 rỗng`);
    if (!t.passives30.length) errs.push(`vai ${r}: passives30 rỗng`);
    checkBonus(`vai ${r} perLevel`, t.perLevel);
    checkBonus(`vai ${r} milestone`, t.milestone);
    const tx = weaponText.roles[r];
    if (!tx?.m10 || !tx.m20 || !tx.m30) errs.push(`vai ${r}: thiếu mô tả mốc trong text/weapons.vi.json`);
  }
  const byId = new Map(heroes.map(h => [h.id, h]));
  for (const [id, o] of Object.entries(d.overrides)) {
    const h = byId.get(id);
    if (!h || !weaponEligible(h.rarity, d)) { errs.push(`đè ${id}: không phải tướng có Binh Khí`); continue; }
    checkBonus(`đè ${id} perLevel`, o.perLevel);
    checkBonus(`đè ${id} milestone`, o.milestone);
    const tx = weaponText.weapons[id];
    if ((o.perLevel || o.milestone) && !tx?.m10) errs.push(`đè ${id}: đổi chỉ số thì cần m10 riêng`);
    if (o.passives20 && !tx?.m20) errs.push(`đè ${id}: thiếu m20 riêng`);
    if (o.passives30 && !tx?.m30) errs.push(`đè ${id}: thiếu m30 riêng`);
  }
  for (const [id, type] of Object.entries(d.types)) {
    if (!byId.has(id)) errs.push(`loại vũ khí: tướng lạ ${id}`);
    if (!typeIds.has(type)) errs.push(`loại vũ khí ${id}: loại lạ ${type}`);
  }
  for (const h of heroes) {
    if (h.monster) continue;
    if (!d.types[h.id]) errs.push(`${h.id}: chưa có loại vũ khí`);
    if (!weaponEligible(h.rarity, d)) continue;
    if (d.types[h.id] && !coreIds.has(d.types[h.id]!)) errs.push(`${h.id}: loại ${d.types[h.id]} chưa có trong bộ icon core`);
    const tx = weaponText.weapons[h.id];
    if (!tx?.name || !tx.flavor) errs.push(`${h.id}: thiếu tên hay câu hài Binh Khí`);
  }
  return errs;
}
