// Linh Thú (số liệu @nxt/data pets.ts, phần trong trận @nxt/sim battle/pet.ts).
//   - Mọi lệnh từ chối khi chưa mở tính năng petData.feature, id Linh Thú không có trong game, thiếu tài nguyên; không số nào âm.
//   - pet_starter { petId }: một lần (starter chưa đặt, chưa sở hữu con nào); con đó vào owned ở petData.starter, thành con đang
//     mang, ổ bắt đầu tính từ ctx.now. meta level, star.
//   - pet_unlock { petId }: trừ unlockShards mảnh riêng, con mới ở cấp 1 sao 1. Chưa từng mang con nào (active thiếu) thì mang luôn;
//     ổ chưa có mốc thì bắt đầu tính từ lúc này. meta level, star.
//   - pet_level_up { levels? }: lên tối đa levels cấp (mặc định 1), dừng khi thiếu Linh Thực, vàng hay chạm petLevelCap(sao); không
//     lên được cấp nào thì từ chối. meta level (cấp mới), from, levels.
//   - pet_star_up: trừ petStarCost(sao) mảnh riêng, sao + 1 (cấp giữ nguyên, trần cấp mới theo sao mới). meta star.
//   - pet_equip { petId | null }: mang con đã sở hữu cho mọi đội, null là không mang. meta pet (id hay chuỗi rỗng).
//   - pet_hatch { count: 1 | 10 }: mỗi quả trả theo thứ tự lượt miễn phí còn của ngày game (dayKey, hatchDay khác ngày đọc như 0),
//     rồi Trứng Linh Thú, còn thiếu thì diamondPrice Kim Cương mỗi quả; không đủ Kim Cương thì từ chối cả lệnh. Mỗi quả một
//     rng.next() chọn con theo petHatchTable rồi một rng.int ra số mảnh trong [shardsMin, shardsMax]. reward là mảnh gộp; meta free,
//     eggs, gems (số quả trả bằng mỗi cách), rolls (chuỗi "petId:mảnh" theo thứ tự quả, nối dấu phẩy). Ấp 10 quả một lần (mọi cách
//     trả) thì thêm hatch.tenBonusActive mảnh của con đang mang; không mang thì của con ra nhiều mảnh nhất trong lần ấp, hòa thì
//     theo petData.order. Phần thêm đã gộp vào reward, meta ghi riêng bonusPet, bonus (0 và chuỗi rỗng khi không có).
//   - pet_collect: Linh Thực ổ sinh từ nestAt tới ctx.now (petNestFood, kẹp capHours giờ). 0 thì từ chối. Đầy trần thì nestAt về
//     ctx.now; chưa đầy thì nestAt tiến đúng phần thời gian đã quy ra Linh Thực (phần lẻ phút để lần sau). meta food, full.
//   - Lực chiến: teamPetPower (petPower con đang mang) cộng vào lực chiến đội ở arenaPower.
import { mergeReward, petData, petHatchTable, petLevelCap, petLevelCost, petNestFood, petPower, petShardItem, petStarCost } from '@nxt/data';
import type { ItemId, PetData, Reward } from '@nxt/data';
import { petAtk, petAura, petSkillAt } from '@nxt/sim';
import type { Bonus, PetDef, PetInput, PetSkillDef } from '@nxt/sim';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { PetsState, PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { GEM_ITEM } from './hero';
import { eventPetNestExtra } from './events';
import { grant, spend } from './items';
import { fail, isInt, ok } from './util';

const EMPTY: PetsState = { owned: {} };
const HOUR_MS = 3600000;

/** Nhánh Linh Thú của save (thiếu thì rỗng, không sửa state). */
export function petsOf(state: PlayerState): PetsState {
  return state.pets ?? EMPTY;
}

/** Linh Thú đang mang để đưa vào TeamInput.pet của mọi trận phe ta; không mang hay dữ liệu không còn thì undefined. */
export function petInputOf(state: PlayerState, content: GameContent): PetInput | undefined {
  const p = petsOf(state);
  const id = p.active;
  if (!id) return undefined;
  const own = p.owned[id];
  if (!own || !content.sim.pets?.[id] || !content.sim.petGrowth) return undefined;
  return { petId: id, level: own.level, star: own.star };
}

/** Lực chiến Linh Thú đang mang (0 khi không mang), cộng vào lực chiến đội người chơi. */
export function teamPetPower(state: PlayerState, content: GameContent): number {
  const p = petInputOf(state, content);
  return p ? petPower(p.petId, p.level, p.star) : 0;
}

/**
 * Linh Thú trong ảnh chụp đội người thật (bậc thang Đấu trường, Bang chiến, Giải Đỉnh Cao, Giao Hữu) đọc từ JSON lạ.
 * petId phải có trong petData và content.sim.pets; level, star là số nguyên, star kẹp [1, maxStar], level kẹp [1, trần cấp của
 * sao đó]. Thiếu hay hỏng thì undefined (trận và lực chiến như ảnh chụp không có Linh Thú).
 */
export function cleanPetInput(x: unknown, content: Pick<GameContent, 'sim'>): PetInput | undefined {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined;
  const o = x as Record<string, unknown>;
  const id = o['petId'];
  if (typeof id !== 'string' || !petData.pets[id] || !content.sim.pets?.[id] || !content.sim.petGrowth) return undefined;
  if (!isInt(o['level']) || !isInt(o['star'])) return undefined;
  const star = Math.min(Math.max(1, o['star']), petData.maxStar);
  const level = Math.min(Math.max(1, o['level']), petLevelCap(star));
  return { petId: id, level, star };
}

/** Lực chiến của Linh Thú ảnh chụp (0 khi không có). */
export const petInputPower = (p: PetInput | undefined): number => (p ? petPower(p.petId, p.level, p.star) : 0);

export const petDefOf = (content: GameContent, petId: unknown): PetDef | undefined =>
  typeof petId === 'string' && petData.pets[petId] ? content.sim.pets?.[petId] : undefined;

/** Lượt ấp miễn phí đã dùng trong ngày day (hatchDay khác ngày đọc như 0). */
function freeUsed(p: PetsState, day: string): number {
  return p.hatchDay === day ? Math.max(0, p.hatchFree ?? 0) : 0;
}

/** Số cấp lên liên tiếp được từ level (dừng ở cap) với kho items, và tổng giá. */
function affordable(items: Readonly<Record<string, number>>, level: number, cap: number): { levels: number; cost: Reward } {
  const left = new Map<string, number>();
  const spent: Reward = [];
  let n = 0;
  for (let lv = level + 1; lv <= cap; lv++) {
    const cost = mergeReward(petLevelCost(lv));
    if (!cost.every(c => (left.get(c.item) ?? items[c.item] ?? 0) >= c.qty)) break;
    for (const c of cost) left.set(c.item, (left.get(c.item) ?? items[c.item] ?? 0) - c.qty);
    spent.push(...cost);
    n++;
  }
  return { levels: n, cost: mergeReward(spent) };
}

// Hàm xem cho màn

export interface PetAuraTier {
  star: number;
  desc: string;
  bonus: Bonus[];
}

export interface PetView {
  petId: string;
  def: PetDef;
  /** Đã sở hữu; chưa thì level, star là mức sẽ có khi mở (cấp 1 sao 1) để màn xem trước Công, chiêu. */
  owned: boolean;
  /** Con đang mang. */
  active: boolean;
  level: number;
  /** Trần cấp ở sao hiện tại. */
  cap: number;
  star: number;
  maxStar: number;
  /** Giá lên cấp kế (Linh Thực, vàng); null khi chưa sở hữu hay đã chạm trần. */
  nextCost: Reward | null;
  canLevel: boolean;
  /** Số cấp lên liên tiếp được với kho hiện có (nút tối đa) và tổng giá. */
  maxLevels: number;
  maxCost: Reward;
  /** Vật liệu cấp và số đang có. */
  food: ItemId;
  foodHave: number;
  /** Mảnh riêng: id, số có, số cần (mở khi chưa sở hữu, lên sao kế khi đã sở hữu; 0 khi đã tối đa sao). */
  shardItem: ItemId;
  shards: number;
  shardsNeed: number;
  canUnlock: boolean;
  canStarUp: boolean;
  /** Công (petAtk) và lực chiến (petPower) ở cấp, sao hiện tại. */
  atk: number;
  power: number;
  /** Chiêu sau các bậc nâng tới sao hiện tại, và chiêu ở sao kế (null khi tối đa). */
  skill: PetSkillDef;
  nextSkill: PetSkillDef | null;
  /** Bậc nâng chiêu kế tiếp chưa có (null khi đã có hết). */
  nextUpgrade: { star: number; desc: string } | null;
  /** Hào quang đang có (gộp mọi bậc star <= sao), các bậc đang có, bậc kế tiếp (null khi đã có hết). */
  aura: Bonus[];
  auraTiers: PetAuraTier[];
  nextAura: PetAuraTier | null;
}

/** Trạng thái một Linh Thú cho màn; null khi id không có trong game. */
export function petView(state: PlayerState, petId: string, content: GameContent): PetView | null {
  const def = petDefOf(content, petId);
  if (!def) return null;
  const d = petData;
  const p = petsOf(state);
  const own = p.owned[petId];
  const level = own?.level ?? 1;
  const star = own?.star ?? 1;
  const cap = petLevelCap(star);
  const shardItem = petShardItem(petId);
  const shards = state.items[shardItem] ?? 0;
  const shardsNeed = own ? petStarCost(star) : d.unlockShards;
  const nextCost = own && level < cap ? mergeReward(petLevelCost(level + 1)) : null;
  const canLevel = !!nextCost && nextCost.every(c => (state.items[c.item] ?? 0) >= c.qty);
  const max = own ? affordable(state.items, level, cap) : { levels: 0, cost: [] };
  const growth = content.sim.petGrowth ?? d.growth;
  const tiers = (def.aura ?? []).map(a => ({ star: a.star, desc: a.desc, bonus: [...a.bonus] }));
  const up = (def.upgrades ?? []).find(u => u.star > star);
  return {
    petId, def, owned: !!own, active: !!own && p.active === petId,
    level, cap, star, maxStar: d.maxStar,
    nextCost, canLevel, maxLevels: max.levels, maxCost: max.cost,
    food: d.levelCost.food, foodHave: state.items[d.levelCost.food] ?? 0,
    shardItem, shards, shardsNeed,
    canUnlock: !own && shards >= d.unlockShards,
    canStarUp: !!own && star < d.maxStar && shardsNeed > 0 && shards >= shardsNeed,
    atk: Math.round(petAtk(def, level, star, growth)),
    power: petPower(petId, level, star),
    skill: petSkillAt(def, star),
    nextSkill: star < d.maxStar ? petSkillAt(def, star + 1) : null,
    nextUpgrade: up ? { star: up.star, desc: up.desc } : null,
    aura: petAura(def, star),
    auraTiers: tiers.filter(a => a.star <= star),
    nextAura: tiers.find(a => a.star > star) ?? null
  };
}

/** Mọi Linh Thú theo petData.order (bỏ id không có trong nội dung). */
export function petList(state: PlayerState, content: GameContent): PetView[] {
  return petData.order.map(id => petView(state, id, content)).filter((v): v is PetView => !!v);
}

export interface PetHatchPlan {
  count: number;
  /** Số quả trả bằng lượt miễn phí, Trứng, Kim Cương; gems là tổng Kim Cương. */
  free: number;
  eggs: number;
  gemEggs: number;
  gems: number;
  canPay: boolean;
}

export interface PetHatchInfo {
  featureOpen: boolean;
  lock: string;
  freePerDay: number;
  freeLeft: number;
  egg: ItemId;
  eggs: number;
  diamondPrice: number;
  gemsHave: number;
  /** Mảnh thưởng thêm khi ấp 10 quả một lần, và con nhận (con đang mang; chuỗi rỗng là chưa mang, thưởng cho con ra nhiều nhất). */
  tenBonus: number;
  tenBonusPet: string;
  one: PetHatchPlan;
  ten: PetHatchPlan;
}

function hatchPlan(state: PlayerState, count: number, freeLeft: number): PetHatchPlan {
  const d = petData.hatch;
  const free = Math.min(count, freeLeft);
  const eggs = Math.min(count - free, Math.max(0, state.items[d.egg] ?? 0));
  const gemEggs = count - free - eggs;
  const gems = gemEggs * d.diamondPrice;
  return { count, free, eggs, gemEggs, gems, canPay: (state.items[GEM_ITEM] ?? 0) >= gems };
}

/** Thông tin Ấp Trứng ở thời điểm now (ms): lượt miễn phí còn của ngày game, trứng, giá cho 1 và 10 quả. */
export function petHatchInfo(state: PlayerState, now: number, content: GameContent): PetHatchInfo {
  const d = petData;
  const featureOpen = isUnlocked(d.feature, state, content);
  const freeLeft = Math.max(0, d.hatch.freePerDay - freeUsed(petsOf(state), dayKey(now, content.economy.daily)));
  return {
    featureOpen, lock: featureOpen ? '' : unlockLabel(d.feature, content),
    freePerDay: d.hatch.freePerDay, freeLeft,
    egg: d.hatch.egg, eggs: state.items[d.hatch.egg] ?? 0,
    diamondPrice: d.hatch.diamondPrice, gemsHave: state.items[GEM_ITEM] ?? 0,
    tenBonus: tenBonusQty(), tenBonusPet: activeBonusPet(state, content) ?? '',
    one: hatchPlan(state, 1, freeLeft), ten: hatchPlan(state, 10, freeLeft)
  };
}

export interface PetNestInfo {
  /** Ổ đã chạy chưa (có mốc nestAt, tức đã có con đầu tiên). */
  started: boolean;
  food: ItemId;
  /** Linh Thực đang chờ nhận, trần, mỗi giờ. */
  ready: number;
  cap: number;
  perHour: number;
  full: boolean;
  /** Mili giây tới khi đầy (0 khi đã đầy hay chưa chạy). */
  msToFull: number;
}

/**
 * Khoảng thời gian ổ đã sinh mà lần nhận lúc now quy ra (nestAt tới mốc ổ mới). Đầy trần thì tới nestAt cộng capHours giờ;
 * chưa đầy thì tới phần đã quy ra Linh Thực (nestAt mới), phần lẻ để lần sau nên các lần nhận không chồng nhau.
 */
function nestSpan(at: number, now: number): { from: number; to: number; food: number; full: boolean; nextAt: number } {
  const n = petData.nest;
  const minutes = Math.floor(Math.max(0, now - at) / 60000);
  const food = petNestFood(minutes);
  const full = minutes >= n.capHours * 60;
  const nextAt = full ? now : at + Math.ceil((food * HOUR_MS) / n.perHour);
  return { from: at, to: full ? at + n.capHours * HOUR_MS : Math.min(now, nextAt), food, full, nextAt };
}

/** Linh Thực thêm của boost pet_nest (Tuần Linh Thú) cho lần nhận lúc now; 0 khi không có content hay không có boost. */
function nestBonus(at: number, now: number, content?: GameContent): number {
  if (!content) return 0;
  const s = nestSpan(at, now);
  return s.food > 0 ? eventPetNestExtra(s.from, s.to, petData.nest.perHour, content) : 0;
}

/**
 * Ổ Linh Thú ở thời điểm now (ms). Có content thì ready cộng phần thêm của boost pet_nest (đúng số pet_collect sẽ nhận);
 * full, cap vẫn theo phần gốc.
 */
export function petNestInfo(state: PlayerState, now: number, content?: GameContent): PetNestInfo {
  const n = petData.nest;
  const at = petsOf(state).nestAt;
  const cap = petNestFood(n.capHours * 60);
  if (typeof at !== 'number' || !Number.isFinite(at)) {
    return { started: false, food: n.food, ready: 0, cap, perHour: n.perHour, full: false, msToFull: 0 };
  }
  const elapsed = Math.max(0, now - at);
  const base = petNestFood(Math.floor(elapsed / 60000));
  const ready = base + nestBonus(at, now, content);
  return {
    started: true, food: n.food, ready, cap, perHour: n.perHour, full: base >= cap,
    msToFull: Math.max(0, n.capHours * HOUR_MS - elapsed)
  };
}

// Lệnh

const petName = (ctx: Ctx, petId: string) => ctx.content.sim.pets?.[petId]?.name ?? petId;
const itemName = (ctx: Ctx, item: string) => ctx.content.items[item]?.name ?? item;

function missingText(state: PlayerState, cost: Reward, ctx: Ctx): string {
  const lines = mergeReward(cost)
    .filter(c => (state.items[c.item] ?? 0) < c.qty)
    .map(c => `${itemName(ctx, c.item)} (cần ${c.qty}, có ${state.items[c.item] ?? 0})`);
  return `Không đủ ${lines.join('; ')}`;
}

/** Tính năng đã mở; trả chữ lỗi hay null. */
function featureError(state: PlayerState, ctx: Ctx): string | null {
  return isUnlocked(petData.feature, state, ctx.content) ? null : unlockLabel(petData.feature, ctx.content);
}

/** Kiểm tra chung cho lệnh có petId: tính năng mở, id có trong game. */
function checkPet(state: PlayerState, petId: unknown, ctx: Ctx): string | null {
  const f = featureError(state, ctx);
  if (f) return f;
  if (!petDefOf(ctx.content, petId)) return `Không có Linh Thú ${String(petId)} trong game`;
  return null;
}

const withPets = (state: PlayerState, pets: PetsState): PlayerState => ({ ...state, pets });

export function petStarter(state: PlayerState, cmd: Extract<Command, { kind: 'pet_starter' }>, ctx: Ctx) {
  const e = checkPet(state, cmd.petId, ctx);
  if (e) return fail(e);
  const p = petsOf(state);
  if (p.starter || Object.keys(p.owned).length > 0) return fail('Đã nhận Linh Thú đầu tiên');
  const { level, star } = petData.starter;
  const pets: PetsState = { ...p, owned: { ...p.owned, [cmd.petId]: { level, star } }, active: cmd.petId, starter: true, nestAt: p.nestAt ?? ctx.now };
  return ok(withPets(state, pets), { reward: [], cost: [], meta: { level, star } });
}

export function petUnlock(state: PlayerState, cmd: Extract<Command, { kind: 'pet_unlock' }>, ctx: Ctx) {
  const e = checkPet(state, cmd.petId, ctx);
  if (e) return fail(e);
  const p = petsOf(state);
  if (p.owned[cmd.petId]) return fail(`Đã có ${petName(ctx, cmd.petId)}`);
  const cost: Reward = [{ item: petShardItem(cmd.petId), qty: petData.unlockShards }];
  const paid = spend(state, cost, ctx);
  if (!paid) return fail(missingText(state, cost, ctx));
  const pets: PetsState = {
    ...p, owned: { ...p.owned, [cmd.petId]: { level: 1, star: 1 } },
    active: p.active === undefined ? cmd.petId : p.active, nestAt: p.nestAt ?? ctx.now
  };
  return ok(withPets(paid, pets), { reward: [], cost, meta: { level: 1, star: 1 } });
}

export function petLevelUp(state: PlayerState, cmd: Extract<Command, { kind: 'pet_level_up' }>, ctx: Ctx) {
  const want = cmd.levels ?? 1;
  if (!isInt(want) || want < 1) return fail('Số cấp phải là số nguyên từ 1');
  const e = checkPet(state, cmd.petId, ctx);
  if (e) return fail(e);
  const p = petsOf(state);
  const own = p.owned[cmd.petId];
  if (!own) return fail(`Chưa có ${petName(ctx, cmd.petId)}`);
  const cap = petLevelCap(own.star);
  const from = own.level;
  if (from >= cap) return fail(own.star >= petData.maxStar ? 'Linh Thú đã tối đa cấp' : `Đã lên hết cấp ${cap}, lên sao để mở tiếp`);
  let cur = state;
  let lv = from;
  const spent: Reward = [];
  while (lv - from < want && lv < cap) {
    const cost = mergeReward(petLevelCost(lv + 1));
    const paid = spend(cur, cost, ctx);
    if (!paid) {
      if (lv === from) return fail(missingText(cur, cost, ctx));
      break;
    }
    cur = paid;
    spent.push(...cost);
    lv++;
  }
  const pets: PetsState = { ...p, owned: { ...p.owned, [cmd.petId]: { ...own, level: lv } } };
  return ok(withPets(cur, pets), { reward: [], cost: mergeReward(spent), meta: { level: lv, from, levels: lv - from } });
}

export function petStarUp(state: PlayerState, cmd: Extract<Command, { kind: 'pet_star_up' }>, ctx: Ctx) {
  const e = checkPet(state, cmd.petId, ctx);
  if (e) return fail(e);
  const p = petsOf(state);
  const own = p.owned[cmd.petId];
  if (!own) return fail(`Chưa có ${petName(ctx, cmd.petId)}`);
  const need = petStarCost(own.star);
  if (own.star >= petData.maxStar || need <= 0) return fail('Linh Thú đã tối đa sao');
  const cost: Reward = [{ item: petShardItem(cmd.petId), qty: need }];
  const paid = spend(state, cost, ctx);
  if (!paid) return fail(missingText(state, cost, ctx));
  const star = own.star + 1;
  const pets: PetsState = { ...p, owned: { ...p.owned, [cmd.petId]: { ...own, star } } };
  return ok(withPets(paid, pets), { reward: [], cost, meta: { star } });
}

export function petEquip(state: PlayerState, cmd: Extract<Command, { kind: 'pet_equip' }>, ctx: Ctx) {
  const f = featureError(state, ctx);
  if (f) return fail(f);
  const p = petsOf(state);
  if (cmd.petId === null) {
    if (!p.active) return fail('Đang không mang Linh Thú nào');
    return ok(withPets(state, { ...p, active: null }), { reward: [], cost: [], meta: { pet: '' } });
  }
  if (!petDefOf(ctx.content, cmd.petId)) return fail(`Không có Linh Thú ${String(cmd.petId)} trong game`);
  if (!p.owned[cmd.petId]) return fail(`Chưa có ${petName(ctx, cmd.petId)}`);
  if (p.active === cmd.petId) return fail(`Đang mang ${petName(ctx, cmd.petId)}`);
  return ok(withPets(state, { ...p, active: cmd.petId }), { reward: [], cost: [], meta: { pet: cmd.petId } });
}

/** Chọn một con theo trọng số bằng một rng.next(). */
function rollPet(table: ReadonlyArray<{ petId: string; weight: number }>, ctx: Ctx): string {
  const total = table.reduce((s, t) => s + Math.max(0, t.weight), 0);
  let pick = ctx.rng.next() * total;
  for (const t of table) {
    pick -= Math.max(0, t.weight);
    if (pick < 0) return t.petId;
  }
  return table[table.length - 1]!.petId;
}

/** Số mảnh thêm khi ấp 10 quả. */
const tenBonusQty = (): number => Math.max(0, Math.floor(petData.hatch.tenBonusActive ?? 0));

/** Con đang mang hợp lệ (sở hữu, có trong game) để nhận thưởng ấp 10. */
function activeBonusPet(state: PlayerState, content: GameContent): string | undefined {
  const p = petsOf(state);
  return p.active && p.owned[p.active] && petDefOf(content, p.active) ? p.active : undefined;
}

export function petHatch(state: PlayerState, cmd: Extract<Command, { kind: 'pet_hatch' }>, ctx: Ctx) {
  if (cmd.count !== 1 && cmd.count !== 10) return fail('Chỉ ấp 1 hoặc 10 trứng');
  const f = featureError(state, ctx);
  if (f) return fail(f);
  const d: PetData = petData;
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  const p = petsOf(state);
  const used = freeUsed(p, day);
  const plan = hatchPlan(state, cmd.count, Math.max(0, d.hatch.freePerDay - used));
  const cost: Reward = mergeReward([{ item: d.hatch.egg, qty: plan.eggs }, { item: GEM_ITEM, qty: plan.gems }]).filter(c => c.qty > 0);
  const paid = spend(state, cost, ctx);
  if (!paid) return fail(missingText(state, cost, ctx));
  const table = petHatchTable().filter(t => petDefOf(ctx.content, t.petId));
  if (!table.length) return fail('Chưa có Linh Thú nào để ấp');
  const lo = Math.max(1, Math.floor(d.hatch.shardsMin));
  const hi = Math.max(lo, Math.floor(d.hatch.shardsMax));
  const rolls: string[] = [];
  const out: Reward = [];
  for (let i = 0; i < cmd.count; i++) {
    const petId = rollPet(table, ctx);
    const qty = lo + ctx.rng.int(hi - lo + 1);
    out.push({ item: petShardItem(petId), qty });
    rolls.push(`${petId}:${qty}`);
  }
  let bonusPet = '';
  let bonus = 0;
  if (cmd.count === 10 && tenBonusQty() > 0) {
    bonus = tenBonusQty();
    bonusPet = activeBonusPet(state, ctx.content) ?? (() => {
      const got = new Map<string, number>();
      for (const r of rolls) {
        const [id, q] = r.split(':');
        got.set(id!, (got.get(id!) ?? 0) + Number(q));
      }
      let best = '';
      for (const t of table) if (best === '' || (got.get(t.petId) ?? 0) > (got.get(best) ?? 0)) best = t.petId;
      return best;
    })();
    out.push({ item: petShardItem(bonusPet), qty: bonus });
  }
  const reward = mergeReward(out);
  const g = grant(paid, reward, ctx);
  if (!g.ok) return fail(g.error);
  const pets: PetsState = plan.free > 0 ? { ...p, hatchDay: day, hatchFree: used + plan.free } : p;
  return ok(withPets(g.state, pets), {
    reward, cost,
    meta: { free: plan.free, eggs: plan.eggs, gems: plan.gems, rolls: rolls.join(','), bonusPet, bonus }
  });
}

export function petCollect(state: PlayerState, _cmd: Extract<Command, { kind: 'pet_collect' }>, ctx: Ctx) {
  const f = featureError(state, ctx);
  if (f) return fail(f);
  const p = petsOf(state);
  const n = petData.nest;
  if (typeof p.nestAt !== 'number' || !Number.isFinite(p.nestAt)) return fail('Chưa có Linh Thú nào, ổ chưa chạy');
  const span = nestSpan(p.nestAt, ctx.now);
  const { food, full } = span;
  if (food <= 0) return fail('Ổ chưa có Linh Thực');
  // Boost pet_nest nhân phần giờ nằm trong lượt boost; nestAt vẫn tiến theo phần gốc.
  const bonus = eventPetNestExtra(span.from, span.to, n.perHour, ctx.content);
  const reward: Reward = [{ item: n.food, qty: food + bonus }];
  const g = grant(state, reward, ctx);
  if (!g.ok) return fail(g.error);
  return ok(withPets(g.state, { ...p, nestAt: span.nextAt }), { reward, cost: [], meta: { food: food + bonus, full, ...(bonus > 0 ? { bonus } : {}) } });
}
