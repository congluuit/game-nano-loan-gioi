// Linh Thú. Số liệu và chiêu ở pets.json, chữ giao diện màn Linh Thú ở text/pets.vi.json,
// luật nuôi ở @nxt/core reducers/pet.ts, phần trong trận ở @nxt/sim battle/pet.ts (Công theo petAtk, chiêu theo petSkillAt).
// Quy ước:
//   - 5 Linh Thú, mỗi phe một con, thứ tự hiển thị petData.order. Mỗi đội mang một con (PlayerState.pets.active, dùng cho mọi đội).
//   - Mở bằng unlockShards mảnh riêng (petShardItem), hoặc nhận một con miễn phí lần đầu vào màn (starter).
//   - Cấp 1 tới levelCapByStar[sao - 1]; lên cấp n (từ n - 1) tốn levelCost (Linh Thực và vàng).
//   - Sao 1 tới maxStar; lên sao s + 1 tốn starShards[s - 1] mảnh riêng.
//   - Ấp Trứng: mỗi trứng ra shardsMin tới shardsMax mảnh của một con ngẫu nhiên (trọng số đều nếu không ghi); miễn phí freePerDay
//     quả mỗi ngày, thiếu trứng thì trả diamondPrice Kim Cương mỗi quả.
//   - Ổ Linh Thú: Linh Thực tự sinh perHour mỗi giờ, giữ tối đa capHours giờ.
import type { PetDef, PetGrowth } from '@nxt/sim';
import { petAtk } from '@nxt/sim';
import type { FeatureId } from './unlocks';
import type { ItemId, Reward } from './items';
import petsJson from './pets.json';

export interface PetData {
  feature: FeatureId;
  order: string[];
  growth: PetGrowth;
  maxStar: number;
  levelCapByStar: number[];
  unlockShards: number;
  starShards: number[];
  levelCost: { food: ItemId; base: number; step: number; goldBase: number; goldStep: number };
  starter: { level: number; star: number };
  /**
   * tenBonusActive: ấp 10 quả một lần thì được thêm chừng ấy mảnh của Linh Thú đang mang (chưa mang thì của con ra nhiều nhất);
   * thiếu hay 0 là không có thưởng thêm.
   */
  hatch: { egg: ItemId; diamondPrice: number; freePerDay: number; shardsMin: number; shardsMax: number; weights?: Record<string, number>; tenBonusActive?: number };
  nest: { food: ItemId; perHour: number; capHours: number };
  /** Lực chiến mỗi điểm Công của Linh Thú (petPower), chỉnh để Linh Thú khoảng 8 đến 12% lực chiến đội cùng mức đầu tư. */
  powerPerAtk: number;
  pets: Record<string, PetDef>;
}

export const petData = petsJson as unknown as PetData;
/** Định nghĩa Linh Thú theo id (đưa vào Content.pets cho sim). */
export const petDefs: Readonly<Record<string, PetDef>> = petData.pets;
export const petGrowth: PetGrowth = petData.growth;

/** Id vật phẩm mảnh riêng của Linh Thú petId. */
export function petShardItem(petId: string): ItemId {
  return `manh_${petId}`;
}

/** Cấp tối đa ở sao star. */
export function petLevelCap(star: number, d: PetData = petData): number {
  const s = Math.min(Math.max(1, Math.floor(star)), d.levelCapByStar.length);
  return d.levelCapByStar[s - 1] ?? 1;
}

/** Giá lên cấp level (từ level - 1). */
export function petLevelCost(level: number, d: PetData = petData): Reward {
  const n = Math.max(1, Math.floor(level) - 1);
  const c = d.levelCost;
  return [{ item: c.food, qty: c.base + c.step * (n - 1) }, { item: 'vang', qty: c.goldBase + c.goldStep * (n - 1) }];
}

/** Số mảnh để lên từ sao star lên star + 1; 0 khi đã tối đa. */
export function petStarCost(star: number, d: PetData = petData): number {
  if (star >= d.maxStar) return 0;
  return d.starShards[Math.max(1, Math.floor(star)) - 1] ?? 0;
}

/** Bảng ấp trứng: id Linh Thú và trọng số (đều nhau nếu dữ liệu không ghi). */
export function petHatchTable(d: PetData = petData): Array<{ petId: string; weight: number }> {
  return d.order.map(petId => ({ petId, weight: d.hatch.weights?.[petId] ?? 1 }));
}

/** Linh Thực ổ sinh được sau minutes phút (đã kẹp trần capHours). */
export function petNestFood(minutes: number, d: PetData = petData): number {
  const m = Math.min(Math.max(0, minutes), d.nest.capHours * 60);
  return Math.floor((d.nest.perHour * m) / 60);
}

/**
 * Lực chiến của Linh Thú (cộng vào lực chiến đội đang mang): Công nhân powerPerAtk. Linh Thú tăng cùng nhịp với tướng (cấp và sao),
 * nên phần của nó trong lực chiến đội giữ khoảng 8 đến 12% ở mọi mốc người không nạp (đo ở scripts/pet-lib powerShare).
 */
export function petPower(petId: string, level: number, star: number, d: PetData = petData): number {
  const def = d.pets[petId];
  if (!def) return 0;
  return Math.round(petAtk(def, level, star, d.growth) * d.powerPerAtk);
}

/** Tổng mảnh để lên từ sao 1 tới sao star (không tính mở). */
export function petShardsToStar(star: number, d: PetData = petData): number {
  let sum = 0;
  for (let s = 1; s < Math.min(star, d.maxStar); s++) sum += petStarCost(s, d);
  return sum;
}

/** Giá cộng dồn lên từ cấp from tới cấp to (Linh Thực và vàng). */
export function petLevelCostRange(from: number, to: number, d: PetData = petData): Reward {
  let food = 0, gold = 0;
  for (let lv = Math.max(1, Math.floor(from)) + 1; lv <= to; lv++) {
    const c = petLevelCost(lv, d);
    food += c.find(r => r.item === d.levelCost.food)?.qty ?? 0;
    gold += c.find(r => r.item === 'vang')?.qty ?? 0;
  }
  return [{ item: d.levelCost.food, qty: food }, { item: 'vang', qty: gold }];
}

/**
 * Lỗi dữ liệu Linh Thú (phần số và cấu trúc; hiệu ứng chiêu kiểm bằng validateEffects của sim ở test vì cần Content).
 * itemIds: mọi id vật phẩm; factionIds: mọi id phe.
 */
export function validatePetData(d: PetData, itemIds: readonly string[], factionIds: readonly string[]): string[] {
  const errs: string[] = [];
  const has = (id: string) => itemIds.includes(id);
  const incr = (xs: readonly number[]) => xs.every((x, i) => i === 0 || x > xs[i - 1]!);
  const ids = Object.keys(d.pets);
  if (d.order.length !== ids.length || !d.order.every(id => d.pets[id])) errs.push('order phải khớp đúng các id trong pets');
  if (new Set(d.order).size !== d.order.length) errs.push('order có id trùng');
  if (!(Number.isInteger(d.maxStar) && d.maxStar >= 2)) errs.push('maxStar phải nguyên từ 2');
  if (d.growth.starMult.length !== d.maxStar || !incr(d.growth.starMult) || d.growth.starMult[0] !== 1) errs.push('growth.starMult cần maxStar bậc tăng dần, bậc đầu 1');
  if (!(d.growth.levelRate > 0)) errs.push('growth.levelRate phải dương');
  if (d.levelCapByStar.length !== d.maxStar || !incr(d.levelCapByStar)) errs.push('levelCapByStar cần maxStar bậc tăng dần');
  if (d.starShards.length !== d.maxStar - 1 || !incr(d.starShards) || !d.starShards.every(n => Number.isInteger(n) && n > 0)) errs.push('starShards cần maxStar - 1 bậc nguyên dương tăng dần');
  if (!(Number.isInteger(d.unlockShards) && d.unlockShards > 0)) errs.push('unlockShards phải nguyên dương');
  const c = d.levelCost;
  if (!has(c.food)) errs.push(`không có vật phẩm ${c.food}`);
  if (!(c.base > 0 && c.step >= 0 && c.goldBase > 0 && c.goldStep >= 0)) errs.push('levelCost phải dương, bước không âm');
  if (!(d.starter.level >= 1 && d.starter.star >= 1 && d.starter.star <= d.maxStar)) errs.push('starter sai');
  const h = d.hatch;
  if (!has(h.egg)) errs.push(`không có vật phẩm ${h.egg}`);
  if (!(Number.isInteger(h.shardsMin) && h.shardsMin >= 1 && h.shardsMax >= h.shardsMin)) errs.push('hatch shardsMin, shardsMax sai');
  if (!(h.diamondPrice > 0 && h.freePerDay >= 0)) errs.push('hatch diamondPrice, freePerDay sai');
  if (h.tenBonusActive !== undefined && !(Number.isInteger(h.tenBonusActive) && h.tenBonusActive >= 0)) errs.push('hatch tenBonusActive phải nguyên không âm');
  for (const [id, w] of Object.entries(h.weights ?? {})) if (!d.pets[id] || !(w >= 0)) errs.push(`hatch weights ${id} sai`);
  if (!has(d.nest.food) || !(d.nest.perHour > 0 && d.nest.capHours > 0)) errs.push('nest sai');
  const seenFaction = new Set<string>();
  for (const id of ids) {
    const p = d.pets[id]!;
    const w = `Linh Thú ${id}`;
    if (p.id !== id) errs.push(`${w}: id trong dữ liệu là ${p.id}`);
    if (!/^[a-z][a-z_]*$/.test(id)) errs.push(`${w}: id phải không dấu, gạch dưới`);
    if (!has(petShardItem(id))) errs.push(`${w}: không có vật phẩm ${petShardItem(id)}`);
    if (!factionIds.includes(p.faction)) errs.push(`${w}: phe lạ ${p.faction}`);
    if (seenFaction.has(p.faction)) errs.push(`${w}: phe ${p.faction} đã có Linh Thú khác`);
    seenFaction.add(p.faction);
    if (!/^#[0-9a-f]{6}$/i.test(p.tint) || !/^#[0-9a-f]{6}$/i.test(p.skill.color ?? '')) errs.push(`${w}: màu sai`);
    if (!(p.atk > 0)) errs.push(`${w}: atk phải dương`);
    for (const k of ['name', 'title', 'quote'] as const) if (!p[k]?.trim()) errs.push(`${w}: thiếu ${k}`);
    if (!p.skill.name?.trim() || !p.skill.sub?.trim()) errs.push(`${w}: chiêu thiếu tên hoặc sub`);
    const s = p.skill;
    if (!(s.cooldown > 0 && s.first > 0 && s.first <= s.cooldown)) errs.push(`${w}: cần 0 < first <= cooldown`);
    if (!((s.cast ?? 0) > 0 && (s.cast ?? 0) < s.first)) errs.push(`${w}: cast phải dương và nhỏ hơn first`);
    if (!s.effects.length) errs.push(`${w}: chiêu không có hiệu ứng`);
    const ups = p.upgrades ?? [];
    if (!incr(ups.map(u => u.star)) || ups.some(u => !(u.star >= 2 && u.star <= d.maxStar))) errs.push(`${w}: upgrades cần sao tăng dần trong 2 tới maxStar`);
    for (const u of ups) {
      if (!u.desc?.trim()) errs.push(`${w}: nâng cấp sao ${u.star} thiếu desc`);
      if (!u.mult && !u.effects?.length) errs.push(`${w}: nâng cấp sao ${u.star} không đổi gì`);
      if (u.mult !== undefined && !(u.mult > 0)) errs.push(`${w}: nâng cấp sao ${u.star} mult phải dương`);
    }
    const aura = p.aura ?? [];
    if (!incr(aura.map(a => a.star)) || aura.some(a => !(a.star >= 1 && a.star <= d.maxStar))) errs.push(`${w}: aura cần sao tăng dần trong 1 tới maxStar`);
    for (const a of aura) if (!a.desc?.trim() || !a.bonus.length || a.bonus.some(b => !(b.value > 0))) errs.push(`${w}: hào quang sao ${a.star} sai`);
  }
  return errs;
}
