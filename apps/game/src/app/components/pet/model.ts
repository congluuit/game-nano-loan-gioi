// Số liệu màn Linh Thú. Lấy từ hàm xem của @nxt/core reducers/pet.ts (petView, petHatchInfo, petNestInfo;
// ), đổi sang kiểu gọn cho màn. Riêng xem trước Lên 10 (số cấp lên được, tổng giá, lý do dừng) tính ở đây bằng
// petLevelCost của @nxt/data vì core chỉ có cấp kế và tối đa; reducer vẫn là bên quyết định.
import type { PetsState, PlayerState } from '@nxt/core';
import { defaultContent, petHatchInfo, petNestInfo, petView } from '@nxt/core';
import type { PetDef, PetSkillDef } from '@nxt/sim';
import { petData, petLevelCost } from '@nxt/data';
import type { ItemId } from '@nxt/data';

export const PET_ORDER: readonly string[] = petData.order;
export const MAX_STAR = petData.maxStar;

export interface PetCardView {
  id: string;
  def: PetDef;
  owned: boolean;
  level: number;
  star: number;
  cap: number;
  active: boolean;
  shardItem: ItemId;
  shards: number;
  /** Chưa có: số mảnh để mở; có rồi: số mảnh lên sao kế (0 khi đã tối đa). */
  need: number;
  canUnlock: boolean;
  canStar: boolean;
  atk: number;
  power: number;
  skill: PetSkillDef;
}

export function petCard(s: PlayerState, id: string): PetCardView | null {
  const v = petView(s, id, defaultContent());
  if (!v) return null;
  return {
    id, def: v.def, owned: v.owned, level: v.level, star: v.star, cap: v.cap, active: v.active,
    shardItem: v.shardItem, shards: v.shards, need: v.shardsNeed, canUnlock: v.canUnlock, canStar: v.canStarUp,
    atk: v.atk, power: v.power, skill: v.skill
  };
}

export const petCards = (s: PlayerState): PetCardView[] => PET_ORDER.map(id => petCard(s, id)).filter((v): v is PetCardView => !!v);

export const hasAnyPet = (p: PetsState) => Object.keys(p.owned).length > 0;
/** Màn mời chọn con đầu: chưa có con nào và chưa nhận quà khởi đầu. */
export const needsStarter = (p: PetsState) => !hasAnyPet(p) && !p.starter;

export interface LevelPlan {
  /** Số cấp lên được (0 khi không lên được cấp nào). */
  levels: number;
  food: number;
  gold: number;
  /** Lý do dừng trước số cấp muốn: chạm trần, thiếu Linh Thực, thiếu vàng. */
  block: 'cap' | 'food' | 'gold' | null;
  /** Giá cấp kế tiếp (để hiện khi không lên được cấp nào). */
  next: { food: number; gold: number } | null;
  foodItem: ItemId;
}

const have = (s: PlayerState, item: string) => s.items[item] ?? 0;

/** Xem trước lên tối đa want cấp từ cấp hiện tại: dừng ở trần cấp theo sao hoặc khi hết Linh Thực, vàng. */
export function levelPlan(s: PlayerState, v: PetCardView, want: number): LevelPlan {
  const foodItem = petData.levelCost.food;
  let food = 0, gold = 0, levels = 0;
  let block: LevelPlan['block'] = null;
  let next: LevelPlan['next'] = null;
  const foodHave = have(s, foodItem), goldHave = have(s, 'vang');
  for (let lv = v.level + 1; levels < want; lv++) {
    if (lv > v.cap) { block = 'cap'; break; }
    const c = petLevelCost(lv);
    const f = c.filter(x => x.item === foodItem).reduce((a, x) => a + x.qty, 0);
    const g = c.filter(x => x.item === 'vang').reduce((a, x) => a + x.qty, 0);
    if (levels === 0) next = { food: f, gold: g };
    if (food + f > foodHave) { block = 'food'; break; }
    if (gold + g > goldHave) { block = 'gold'; break; }
    food += f; gold += g; levels++;
  }
  return { levels, food, gold, block, next, foodItem };
}

/** Số cấp tối đa có thể muốn (tới trần theo sao). */
export const levelsToCap = (v: PetCardView) => Math.max(0, v.cap - v.level);

export interface Milestone { star: number; kind: 'upgrade' | 'aura'; desc: string; reached: boolean }

/** Nâng chiêu và hào quang theo sao, xếp theo sao; reached là đã đạt ở sao hiện tại. */
export function milestones(v: PetCardView): Milestone[] {
  const star = v.owned ? v.star : 0;
  const list: Milestone[] = [
    ...(v.def.upgrades ?? []).map(u => ({ star: u.star, kind: 'upgrade' as const, desc: u.desc, reached: u.star <= star })),
    ...(v.def.aura ?? []).map(a => ({ star: a.star, kind: 'aura' as const, desc: a.desc, reached: a.star <= star }))
  ];
  return list.sort((a, b) => a.star - b.star || (a.kind === b.kind ? 0 : a.kind === 'aura' ? 1 : -1));
}

// Ấp Trứng

export interface HatchPlan { count: 1 | 10; free: number; eggs: number; gems: number; ok: boolean; gemHave: number }

export interface HatchView {
  freeLeft: number; freePerDay: number; eggs: number; price: number; one: HatchPlan; ten: HatchPlan;
  /** Mảnh thưởng thêm khi ấp 10 một lần và con nhận (rỗng: chưa mang con nào, thưởng cho con ra nhiều nhất). */
  tenBonus: number; tenBonusPet: string;
}

/** Ấp Trứng ở thời điểm now: lượt miễn phí còn của ngày game, trứng, giá cho 1 và 10 quả (lượt miễn phí, rồi trứng, rồi Kim Cương). */
export function hatchView(s: PlayerState, now: number): HatchView {
  const h = petHatchInfo(s, now, defaultContent());
  const plan = (count: 1 | 10, p: typeof h.one): HatchPlan => ({ count, free: p.free, eggs: p.eggs, gems: p.gems, ok: p.canPay, gemHave: h.gemsHave });
  return {
    freeLeft: h.freeLeft, freePerDay: h.freePerDay, eggs: h.eggs, price: h.diamondPrice, one: plan(1, h.one), ten: plan(10, h.ten),
    tenBonus: h.tenBonus, tenBonusPet: h.tenBonusPet
  };
}

/** Từng quả của meta.rolls ("ho_bao:3,kim_quy:2") theo thứ tự ấp; chuỗi lạ thì rỗng. */
export function parseRolls(rolls: unknown): Array<{ petId: string; qty: number }> {
  if (typeof rolls !== 'string' || !rolls) return [];
  return rolls.split(',').map(r => {
    const [petId = '', q = '0'] = r.split(':');
    return { petId, qty: Number(q) || 0 };
  }).filter(r => r.petId && r.qty > 0);
}

// Ổ Linh Thú

export interface NestView { started: boolean; food: number; max: number; full: boolean; fullAt: number | null; perHour: number; capHours: number }

export function nestView(s: PlayerState, now: number): NestView {
  const n = petNestInfo(s, now);
  return {
    started: n.started, food: n.ready, max: n.cap, full: n.full,
    fullAt: n.started && !n.full ? now + n.msToFull : null,
    perHour: n.perHour, capHours: petData.nest.capHours
  };
}

/** Chấm son cho tab Ổ: có từ một giờ Linh Thực trở lên. */
export const nestDot = (n: NestView) => n.food >= n.perHour;
