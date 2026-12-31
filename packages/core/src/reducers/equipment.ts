// Lệnh trang bị: equip, unequip, equip_best, unequip_all, enhance, transfer_plus, merge, dismantle, forge,
// expand_bag, dev_grant_equip. Số liệu ở ctx.content.equipment; sinh món và chỉ số ở equipment/generate.ts.
// Bất biến (giữ, test kiểm): mỗi món có owner thì đúng HeroState.equip[ô của món] của tướng đó trỏ về món,
// và ngược lại; số món không vượt equipBag.cap; id món là `e<seq>` cấp tăng dần, không dùng lại.
// Riêng save cũ có thể có số món vượt cap (migrate nâng cap tới số món); khi đó lệnh thêm món bị từ chối tới khi bớt món.
// Mọi lệnh: không sửa state đầu vào, chỉ sao chép nhánh equipment, heroes, items, equipBag khi đổi; chi phí qua spend,
// thưởng qua grant; ngẫu nhiên chỉ qua ctx.rng (merge, forge, dev_grant_equip).
import { EQUIP_RARITIES, EQUIP_SLOTS, equipSlotIndex, mergeReward } from '@nxt/data';
import type { EquipData, EquipRarity, Reward } from '@nxt/data';
import type { ApplyResult, Command } from '../commands';
import type { Ctx } from '../ctx';
import { bestLoadout, rollEquip, scoreOptsOf, slotOf } from '../equipment/generate';
import type { EquipState, HeroState, PlayerState } from '../state';
import { grant, spend } from './items';
import { fail, isInt, ok } from './util';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;

export const ENHANCE_STONE_ITEM = 'da_cuonghoa';
export const DUST_ITEM = 'bui_tinhluyen';
export const blueprintItem = (tier: number) => `ban_ve_t${tier}`;
const GOLD = 'vang';
const GEM = 'kimcuong';

const nonZero = (r: Reward): Reward => r.filter(x => x.qty > 0);
const tierCostMult = (tier: number, data: EquipData) => Math.pow(data.enhance.tierCostGrowth, tier - 1);

// Kho

export const equipIdOf = (seq: number) => `e${seq}`;

/** Số món đang có (cả đang mặc). */
export const bagCount = (state: PlayerState) => Object.keys(state.equipment).length;
/** Số ô trống trong kho. */
export const bagFree = (state: PlayerState) => Math.max(0, state.equipBag.cap - bagCount(state));

/**
 * Thêm món mới vào kho (ép owner null): cấp id `e<seq+1>`, `e<seq+2>`... theo thứ tự. Món vượt số ô trống không vào kho mà trả
 * ở overflow để nơi gọi xử lý (treo máy đổi ra bụi, rèn thì từ chối trước khi gọi). Không sửa state đầu vào.
 */
export function addEquips(state: PlayerState, list: readonly EquipState[]): { state: PlayerState; ids: string[]; overflow: EquipState[] } {
  const room = bagFree(state);
  const take = list.slice(0, room);
  const overflow = list.slice(room);
  if (take.length === 0) return { state, ids: [], overflow };
  const equipment = { ...state.equipment };
  const ids: string[] = [];
  let seq = state.equipBag.seq;
  for (const eq of take) {
    const id = equipIdOf(++seq);
    equipment[id] = { ...eq, owner: null };
    ids.push(id);
  }
  return { state: { ...state, equipment, equipBag: { ...state.equipBag, seq } }, ids, overflow };
}

// Chi phí và giá trị (UI hiện, lệnh dùng)

/** Chi phí cường hóa từ +plus lên +plus+1; null khi đã tới maxPlus. */
export function enhanceCost(eq: Pick<EquipState, 'tier' | 'plus'>, data: EquipData): Reward | null {
  if (eq.plus >= data.enhance.maxPlus) return null;
  const m = tierCostMult(eq.tier, data);
  return [
    { item: GOLD, qty: Math.round(data.enhance.gold[eq.plus]! * m) },
    { item: ENHANCE_STONE_ITEM, qty: Math.round(data.enhance.stone[eq.plus]! * m) }
  ];
}

/** Đá Cường Hóa đã tiêu để lên tới +plus (cộng từng bậc như enhanceCost). */
export function stonesSpent(eq: Pick<EquipState, 'tier' | 'plus'>, data: EquipData): number {
  const m = tierCostMult(eq.tier, data);
  let sum = 0;
  for (let i = 0; i < Math.min(eq.plus, data.enhance.maxPlus); i++) sum += Math.round(data.enhance.stone[i]! * m);
  return sum;
}

/** Vàng để đổi cấp cường hóa của from sang to. */
export function transferCost(from: Pick<EquipState, 'plus'>, to: Pick<EquipState, 'tier'>, data: EquipData): Reward {
  return nonZero([{ item: GOLD, qty: Math.round(data.transfer.goldPerPlus * from.plus * tierCostMult(to.tier, data)) }]);
}

/** Vàng để hợp nhất 3 món bậc tier; null khi tier là bậc cao nhất hoặc sai. */
export function mergeCost(tier: number, data: EquipData): Reward | null {
  const g = data.merge.gold[tier - 1];
  return g === undefined || tier < 1 ? null : [{ item: GOLD, qty: g }];
}

/** Bản Vẽ và vàng để rèn một món bậc tier; null khi tier sai. */
export function forgeCost(tier: number, data: EquipData): Reward | null {
  const g = data.forge.gold[tier - 1];
  if (g === undefined || tier < 1 || !Number.isInteger(tier)) return null;
  return [{ item: blueprintItem(tier), qty: data.forge.blueprints }, { item: GOLD, qty: g }];
}

/** Nhận được khi phân rã một món: Bụi Tinh Luyện, vàng, hoàn stoneRefund Đá Cường Hóa đã tiêu (làm tròn xuống). */
export function dismantleValue(eq: Pick<EquipState, 'tier' | 'rarity' | 'plus'>, data: EquipData): Reward {
  const m = Math.pow(data.dismantle.tierGrowth, eq.tier - 1);
  return nonZero([
    { item: DUST_ITEM, qty: Math.round(data.dismantle.dust[eq.rarity] * m) },
    { item: GOLD, qty: Math.round(data.dismantle.gold[eq.rarity] * m) },
    { item: ENHANCE_STONE_ITEM, qty: Math.floor(stonesSpent(eq, data) * data.dismantle.stoneRefund) }
  ]);
}

/** Kim cương để mở rộng kho thêm bag.step ô; null khi đã tới bag.max. */
export function expandCost(state: PlayerState, data: EquipData): Reward | null {
  return state.equipBag.cap >= data.bag.max ? null : [{ item: GEM, qty: data.bag.gem }];
}

// Tiện ích lệnh

/** Giới hạn số món mỗi lần dev_grant_equip (bằng kho gốc, chỉ để chặn lệnh dev quá lớn). */
const DEV_GRANT_MAX = 200;

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const itemName = (ctx: Ctx, item: string) => ctx.content.items[item]?.name ?? item;
const heroName = (ctx: Ctx, heroId: string) => ctx.content.sim.heroes[heroId]?.name ?? heroId;

/** Tên món cho thông điệp: tên mẫu, kèm +plus khi đã cường hóa. */
function equipName(eq: EquipState, data: EquipData): string {
  const name = data.defs[eq.def]?.name ?? eq.def;
  return eq.plus > 0 ? `${name} +${eq.plus}` : name;
}

/** Thông điệp thiếu tài nguyên: "Không đủ Vàng (cần 400, có 0); Đá Cường Hóa (cần 1, có 0)". */
function missingText(state: PlayerState, cost: Reward, ctx: Ctx): string {
  const lines = mergeReward(cost)
    .filter(c => (state.items[c.item] ?? 0) < c.qty)
    .map(c => `${itemName(ctx, c.item)} (cần ${c.qty}, có ${state.items[c.item] ?? 0})`);
  return `Không đủ ${lines.join('; ')}`;
}

/** Trừ cost, trả state mới hoặc thông điệp thiếu. */
function pay(state: PlayerState, cost: Reward, ctx: Ctx): { ok: true; state: PlayerState } | { ok: false; error: string } {
  const after = spend(state, cost, ctx);
  return after ? { ok: true, state: after } : { ok: false, error: missingText(state, cost, ctx) };
}

function ownedHero(state: PlayerState, heroId: string, ctx: Ctx): HeroState | string {
  if (typeof heroId !== 'string' || !has(state.heroes, heroId)) return `Chưa sở hữu tướng ${heroName(ctx, String(heroId))}`;
  return state.heroes[heroId]!;
}

/** Món theo id, kèm kiểm tra mẫu có trong dữ liệu (ô suy ra từ mẫu). */
function findEquip(state: PlayerState, id: unknown, data: EquipData): EquipState | string {
  if (typeof id !== 'string' || !has(state.equipment, id)) return `Không có món trang bị ${String(id)}`;
  const eq = state.equipment[id]!;
  if (!data.defs[eq.def]) return `Món ${id} có mẫu lạ ${eq.def}`;
  return eq;
}

/** Danh sách món không trùng, đều có và đang ở kho (merge, dismantle). verb là việc định làm, cho thông điệp. */
function freeList(state: PlayerState, ids: unknown, ctx: Ctx, verb: string): { id: string; eq: EquipState }[] | string {
  if (!Array.isArray(ids)) return 'Danh sách món không hợp lệ';
  const data = ctx.content.equipment;
  const seen = new Set<string>();
  const out: { id: string; eq: EquipState }[] = [];
  for (const id of ids) {
    const eq = findEquip(state, id, data);
    if (typeof eq === 'string') return eq;
    if (seen.has(id)) return `${equipName(eq, data)} bị chọn trùng`;
    seen.add(id);
    if (eq.owner !== null) return `${equipName(eq, data)} đang được ${heroName(ctx, eq.owner)} mặc, tháo ra trước khi ${verb}`;
    if (eq.locked) return `${equipName(eq, data)} đang khóa, mở khóa trước khi ${verb}`;
    out.push({ id, eq });
  }
  return out;
}

/**
 * Bản nháp của hai nhánh equipment và heroes: sao chép nông một lần, từng món, từng tướng sao chép khi đổi.
 * Mọi thay đổi owner đi qua detach, attach để hai phía luôn khớp.
 */
interface Draft { equipment: Record<string, EquipState>; heroes: Record<string, HeroState> }

const draftOf = (s: PlayerState): Draft => ({ equipment: { ...s.equipment }, heroes: { ...s.heroes } });
const commit = (s: PlayerState, d: Draft): PlayerState => ({ ...s, equipment: d.equipment, heroes: d.heroes });

function setHeroSlot(d: Draft, heroId: string, idx: number, id: string | null) {
  const h = d.heroes[heroId];
  if (!h) return;
  const equip = [...h.equip];
  equip[idx] = id;
  d.heroes[heroId] = { ...h, equip };
}

/** Tháo món id khỏi tướng đang mặc (nếu có), món về kho. */
function detach(d: Draft, id: string, data: EquipData) {
  const eq = d.equipment[id];
  if (!eq || eq.owner === null) return;
  const idx = equipSlotIndex(slotOf(eq, data));
  if (has(d.heroes, eq.owner) && d.heroes[eq.owner]!.equip[idx] === id) setHeroSlot(d, eq.owner, idx, null);
  d.equipment[id] = { ...eq, owner: null };
}

/** Mặc món id cho tướng heroId: tháo món khỏi tướng cũ, món đang ở ô đó của heroId về kho. */
function attach(d: Draft, id: string, heroId: string, data: EquipData) {
  detach(d, id, data);
  const idx = equipSlotIndex(slotOf(d.equipment[id]!, data));
  const old = d.heroes[heroId]!.equip[idx];
  if (old && has(d.equipment, old)) detach(d, old, data);
  setHeroSlot(d, heroId, idx, id);
  d.equipment[id] = { ...d.equipment[id]!, owner: heroId };
}

/** Bỏ các món khỏi equipment (merge, dismantle; các món này đang ở kho). */
function removeEquips(state: PlayerState, ids: readonly string[]): PlayerState {
  const equipment = { ...state.equipment };
  for (const id of ids) delete equipment[id];
  return { ...state, equipment };
}

/**
 * Tháo mọi món của tướng về kho (unequip_all, reset_hero, dev_remove_hero): món có owner là tướng này về null, ô 0 đến 3
 * của tướng (nếu còn) về null. Không có gì để tháo thì trả nguyên state.
 */
export function unequipHero(state: PlayerState, heroId: string): PlayerState {
  const ids = Object.keys(state.equipment).filter(id => state.equipment[id]!.owner === heroId);
  const hero = has(state.heroes, heroId) ? state.heroes[heroId]! : undefined;
  const worn = !!hero && hero.equip.some((x, i) => i < EQUIP_SLOTS.length && x !== null);
  if (ids.length === 0 && !worn) return state;
  let { equipment, heroes } = state;
  if (ids.length > 0) {
    equipment = { ...equipment };
    for (const id of ids) equipment[id] = { ...equipment[id]!, owner: null };
  }
  if (hero && worn) {
    heroes = { ...heroes, [heroId]: { ...hero, equip: hero.equip.map((x, i) => (i < EQUIP_SLOTS.length ? null : x)) } };
  }
  return { ...state, equipment, heroes };
}

// Lệnh

/** Mặc món vào ô của nó; món cũ trong ô về kho, món đang ở tướng khác thì tháo khỏi tướng đó. */
export function equip(state: PlayerState, cmd: Cmd<'equip'>, ctx: Ctx) {
  const data = ctx.content.equipment;
  const hero = ownedHero(state, cmd.heroId, ctx);
  if (typeof hero === 'string') return fail(hero);
  const eq = findEquip(state, cmd.equipId, data);
  if (typeof eq === 'string') return fail(eq);
  if (eq.owner === cmd.heroId) return fail(`${heroName(ctx, cmd.heroId)} đang mặc ${equipName(eq, data)} rồi`);
  const slot = slotOf(eq, data);
  const old = hero.equip[equipSlotIndex(slot)];
  const d = draftOf(state);
  attach(d, cmd.equipId, cmd.heroId, data);
  const meta: Record<string, string> = { slot };
  if (old && has(state.equipment, old)) meta['replaced'] = old;
  if (eq.owner !== null) meta['from'] = eq.owner;
  return ok(commit(state, d), { reward: [], cost: [], meta });
}

/** Tháo món về kho. */
export function unequip(state: PlayerState, cmd: Cmd<'unequip'>, ctx: Ctx) {
  const data = ctx.content.equipment;
  const eq = findEquip(state, cmd.equipId, data);
  if (typeof eq === 'string') return fail(eq);
  if (eq.owner === null) return fail(`${equipName(eq, data)} đang ở kho, không có ai mặc`);
  const d = draftOf(state);
  detach(d, cmd.equipId, data);
  return ok(commit(state, d), { reward: [], cost: [], meta: { heroId: eq.owner } });
}

/**
 * Mỗi ô chọn món gearScore cao nhất trong kho và món tướng đang mặc ở ô đó (không lấy của tướng khác). Bằng điểm thì giữ
 * món đang mặc, giữa các món trong kho thì lấy món đứng trước trong equipment.
 */
export function equipBest(state: PlayerState, cmd: Cmd<'equip_best'>, ctx: Ctx) {
  const data = ctx.content.equipment;
  const hero = ownedHero(state, cmd.heroId, ctx);
  if (typeof hero === 'string') return fail(hero);
  // Ứng viên mỗi ô: món đang mặc (hợp lệ) trước, rồi món trong kho. Chọn cả bộ đồ theo loadoutScore (tính hiệu ứng bộ),
  // nên không phá bộ 4 món khi bộ đáng giá hơn phần chỉ số món lẻ tốt hơn.
  const candidates: { id: string; eq: EquipState }[][] = EQUIP_SLOTS.map(() => []);
  const current: (string | null)[] = EQUIP_SLOTS.map((_, idx) => {
    const id = hero.equip[idx];
    if (!id || !has(state.equipment, id)) return null;
    const eq = state.equipment[id]!;
    if (eq.owner !== cmd.heroId || !data.defs[eq.def]) return null;
    candidates[idx]!.push({ id, eq });
    return id;
  });
  for (const [id, eq] of Object.entries(state.equipment)) {
    if (eq.owner !== null || !data.defs[eq.def]) continue;
    candidates[equipSlotIndex(slotOf(eq, data))]!.push({ id, eq });
  }
  const best = bestLoadout(candidates, current, data, scoreOptsOf(cmd.heroId, ctx.content));
  const d = draftOf(state);
  let changed = 0;
  best.forEach((id, idx) => {
    if (id && id !== current[idx]) {
      attach(d, id, cmd.heroId, data);
      changed++;
    }
  });
  if (changed === 0) return fail(`${heroName(ctx, cmd.heroId)} đang mặc đồ tốt nhất trong kho rồi`);
  return ok(commit(state, d), { reward: [], cost: [], meta: { changed } });
}

/** Tháo mọi món của tướng về kho. */
export function unequipAll(state: PlayerState, cmd: Cmd<'unequip_all'>, ctx: Ctx) {
  const hero = ownedHero(state, cmd.heroId, ctx);
  if (typeof hero === 'string') return fail(hero);
  const count = Object.values(state.equipment).filter(eq => eq.owner === cmd.heroId).length;
  if (count === 0) return fail(`${heroName(ctx, cmd.heroId)} không mặc món nào`);
  return ok(unequipHero(state, cmd.heroId), { reward: [], cost: [], meta: { count } });
}

/** Cường hóa times cấp liên tiếp (mặc định 1), dừng khi thiếu tài nguyên hay tới maxPlus. */
export function enhance(state: PlayerState, cmd: Cmd<'enhance'>, ctx: Ctx) {
  const data = ctx.content.equipment;
  const eq = findEquip(state, cmd.equipId, data);
  if (typeof eq === 'string') return fail(eq);
  const times = cmd.times ?? 1;
  if (!isInt(times) || times < 1) return fail(`Số lần cường hóa phải là số nguyên dương, nhận ${times}`);
  let s = state;
  let cur = eq;
  let levels = 0;
  const costs: Reward = [];
  while (levels < times) {
    const c = enhanceCost(cur, data);
    if (!c) break;
    const after = spend(s, c, ctx);
    if (!after) {
      if (levels === 0) return fail(missingText(state, c, ctx));
      break;
    }
    s = after;
    costs.push(...c);
    cur = { ...cur, plus: cur.plus + 1 };
    levels++;
  }
  if (levels === 0) return fail(`${equipName(eq, data)} đã cường hóa tối đa +${data.enhance.maxPlus}`);
  const next: PlayerState = { ...s, equipment: { ...s.equipment, [cmd.equipId]: cur } };
  return ok(next, { reward: [], cost: mergeReward(costs), meta: { levels, plus: cur.plus } });
}

/** Đổi cấp cường hóa giữa hai món cùng ô (from có plus lớn hơn 0), tốn vàng theo transferCost. */
export function transferPlus(state: PlayerState, cmd: Cmd<'transfer_plus'>, ctx: Ctx) {
  const data = ctx.content.equipment;
  const from = findEquip(state, cmd.from, data);
  if (typeof from === 'string') return fail(from);
  const to = findEquip(state, cmd.to, data);
  if (typeof to === 'string') return fail(to);
  if (cmd.from === cmd.to) return fail('Chọn hai món khác nhau để chuyển cấp');
  if (slotOf(from, data) !== slotOf(to, data)) return fail('Chỉ chuyển cấp được giữa hai món cùng ô');
  if (from.plus <= 0) return fail(`${equipName(from, data)} chưa cường hóa, không có cấp để chuyển`);
  const cost = transferCost(from, to, data);
  const paid = pay(state, cost, ctx);
  if (!paid.ok) return fail(paid.error);
  const equipment = { ...paid.state.equipment, [cmd.from]: { ...from, plus: to.plus }, [cmd.to]: { ...to, plus: from.plus } };
  return ok({ ...paid.state, equipment }, { reward: [], cost, meta: { plus: from.plus } });
}

/** Hợp nhất đúng 3 món cùng bậc, cùng phẩm, ở kho thành 1 món bậc trên (xem commands.ts). */
export function merge(state: PlayerState, cmd: Cmd<'merge'>, ctx: Ctx) {
  const data = ctx.content.equipment;
  if (!Array.isArray(cmd.equipIds) || cmd.equipIds.length !== 3) return fail('Hợp nhất cần đúng 3 món');
  const list = freeList(state, cmd.equipIds, ctx, 'hợp nhất');
  if (typeof list === 'string') return fail(list);
  const { tier, rarity } = list[0]!.eq;
  if (list.some(x => x.eq.tier !== tier)) return fail('3 món phải cùng bậc');
  if (list.some(x => x.eq.rarity !== rarity)) return fail('3 món phải cùng phẩm');
  const cost = tier < data.tiers.length ? mergeCost(tier, data) : null;
  if (!cost) return fail(`Bậc ${tier} là bậc cao nhất, không hợp nhất được`);
  const paid = pay(state, cost, ctx);
  if (!paid.ok) return fail(paid.error);
  const base = ctx.rng.pick(list).eq;
  const rolled = rollEquip({ tier: tier + 1, source: 'merge', rarity, set: base.set, slot: slotOf(base, data) }, ctx);
  const plus = Math.min(data.enhance.maxPlus, Math.max(...list.map(x => x.eq.plus)));
  const added = addEquips(removeEquips(paid.state, list.map(x => x.id)), [{ ...rolled, plus }]);
  return ok(added.state, { reward: [], cost, equips: added.ids, meta: { tier: tier + 1, plus } });
}

/** Phân rã các món ở kho: Bụi Tinh Luyện, vàng, hoàn một phần Đá Cường Hóa (dismantleValue). */
export function dismantle(state: PlayerState, cmd: Cmd<'dismantle'>, ctx: Ctx) {
  const data = ctx.content.equipment;
  const list = freeList(state, cmd.equipIds, ctx, 'phân rã');
  if (typeof list === 'string') return fail(list);
  if (list.length === 0) return fail('Chọn ít nhất một món để phân rã');
  const reward = mergeReward(list.flatMap(x => dismantleValue(x.eq, data)));
  const granted = grant(removeEquips(state, list.map(x => x.id)), reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, { reward, cost: [], meta: { count: list.length } });
}

/** Rèn một món bậc tier từ Bản Vẽ và vàng; bộ, ô ngẫu nhiên, phẩm theo drops.forge. */
export function forge(state: PlayerState, cmd: Cmd<'forge'>, ctx: Ctx) {
  const data = ctx.content.equipment;
  const tier = cmd.tier;
  const cost = isInt(tier) && tier <= data.tiers.length ? forgeCost(tier, data) : null;
  if (!cost) return fail(`Bậc rèn ${tier} không hợp lệ (1 đến ${data.tiers.length})`);
  if (bagFree(state) < 1) return fail('Kho trang bị đầy, phân rã bớt hoặc mở rộng kho');
  const paid = pay(state, cost, ctx);
  if (!paid.ok) return fail(paid.error);
  const added = addEquips(paid.state, [rollEquip({ tier, source: 'forge' }, ctx)]);
  return ok(added.state, { reward: [], cost, equips: added.ids });
}

/** Mở rộng kho thêm bag.step ô (không vượt bag.max). */
export function expandBag(state: PlayerState, _cmd: Cmd<'expand_bag'>, ctx: Ctx) {
  const data = ctx.content.equipment;
  const cost = expandCost(state, data);
  if (!cost) return fail(`Kho đã tối đa ${data.bag.max} ô`);
  const paid = pay(state, cost, ctx);
  if (!paid.ok) return fail(paid.error);
  const cap = Math.min(data.bag.max, state.equipBag.cap + data.bag.step);
  return ok({ ...paid.state, equipBag: { ...paid.state.equipBag, cap } }, { reward: [], cost, meta: { cap } });
}

/** Dev: cấp count món (dừng khi đầy kho); tier, rarity, set có ghi thì cố định, không thì ngẫu nhiên. */
export function devGrantEquip(state: PlayerState, cmd: Cmd<'dev_grant_equip'>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_grant_equip chỉ chạy ở bản dev');
  const data = ctx.content.equipment;
  const { count, tier, rarity, set } = cmd;
  if (!isInt(count) || count < 1 || count > DEV_GRANT_MAX) return fail(`Số món phải là số nguyên từ 1 đến ${DEV_GRANT_MAX}`);
  if (tier !== undefined && (!isInt(tier) || tier < 1 || tier > data.tiers.length)) {
    return fail(`Bậc ${tier} không hợp lệ (1 đến ${data.tiers.length})`);
  }
  if (rarity !== undefined && !EQUIP_RARITIES.includes(rarity as EquipRarity)) return fail(`Không có phẩm ${rarity}`);
  if (set !== undefined && !data.sets.some(x => x.id === set)) return fail(`Không có bộ trang bị ${set}`);
  const n = Math.min(count, bagFree(state));
  if (n === 0) return fail('Kho trang bị đầy');
  const list: EquipState[] = [];
  for (let i = 0; i < n; i++) {
    const t = tier ?? 1 + ctx.rng.int(data.tiers.length);
    list.push(rollEquip({ tier: t, source: 'dev', ...(rarity ? { rarity } : {}), ...(set ? { set } : {}) }, ctx));
  }
  const added = addEquips(state, list);
  return ok(added.state, { reward: [], cost: [], equips: added.ids, meta: { count: n, requested: count } });
}

// Giảm việc tay

/** Khóa hay mở khóa một món (đang mặc hay ở kho đều được). */
export function equipLock(state: PlayerState, cmd: Cmd<'equip_lock'>, ctx: Ctx) {
  const eq = findEquip(state, cmd.equipId, ctx.content.equipment);
  if (typeof eq === 'string') return fail(eq);
  if (typeof cmd.locked !== 'boolean') return fail(`Cờ khóa không hợp lệ: ${String(cmd.locked)}`);
  const { locked: _old, ...rest } = eq;
  const next: EquipState = cmd.locked ? { ...rest, locked: true } : rest;
  return ok({ ...state, equipment: { ...state.equipment, [cmd.equipId]: next } }, { reward: [], cost: [], meta: { locked: cmd.locked } });
}

/**
 * Hợp nhất hàng loạt: lặp từ bậc thấp lên, mỗi nhóm cùng bậc, cùng phẩm (rarities có ghi thì chỉ các phẩm đó) gồm các món ở kho,
 * không khóa; mỗi 3 món (xếp theo cấp cường hóa giảm dần rồi id) gộp một lần như merge (món ra có thể gộp tiếp ở bậc trên nếu
 * bậc đó không quá maxTier). Dừng khi hết bộ 3 hay hết vàng. Không có lần nào thì từ chối. meta: count (số lần gộp), stopped (lý do dừng sớm).
 */
export function mergeBulk(state: PlayerState, cmd: Cmd<'merge_bulk'>, ctx: Ctx) {
  const data = ctx.content.equipment;
  const top = data.tiers.length;
  if (!isInt(cmd.maxTier) || cmd.maxTier < 1 || cmd.maxTier >= top) return fail(`Bậc hợp nhất phải từ 1 đến ${top - 1}, nhận ${String(cmd.maxTier)}`);
  if (cmd.rarities !== undefined && (!Array.isArray(cmd.rarities) || cmd.rarities.some(r => !EQUIP_RARITIES.includes(r)))) {
    return fail('Danh sách phẩm không hợp lệ');
  }
  const only = cmd.rarities && cmd.rarities.length > 0 ? new Set(cmd.rarities) : null;
  let s = state;
  const costs: Reward = [];
  const equips: string[] = [];
  let count = 0;
  let broke = '';
  for (let tier = 1; tier <= cmd.maxTier && !broke; tier++) {
    for (const rarity of EQUIP_RARITIES) {
      if (only && !only.has(rarity)) continue;
      for (;;) {
        const pool = Object.entries(s.equipment)
          .filter(([, eq]) => eq.owner === null && !eq.locked && eq.tier === tier && eq.rarity === rarity)
          .sort((a, b) => b[1].plus - a[1].plus || Number(a[0].slice(1)) - Number(b[0].slice(1)));
        if (pool.length < 3) break;
        const r = merge(s, { kind: 'merge', equipIds: pool.slice(0, 3).map(([id]) => id) }, ctx);
        if (!r.ok) {
          broke = r.error;
          break;
        }
        s = r.state;
        costs.push(...r.result.cost);
        equips.push(...(r.result.equips ?? []));
        count++;
      }
      if (broke) break;
    }
  }
  if (count === 0) return fail(broke || 'Không có bộ 3 món cùng bậc, cùng phẩm nào để hợp nhất');
  // Món vừa ra mà đã bị gộp tiếp thì không còn trong kho.
  const alive = equips.filter(id => has(s.equipment, id));
  return ok(s, { reward: [], cost: mergeReward(costs), equips: alive, meta: { count, ...(broke ? { stopped: broke } : {}) } });
}

/**
 * Cường hóa mọi món tướng heroId đang mặc, mỗi món tối đa times cấp (mặc định 1). Lên từng cấp một vòng qua các ô theo thứ tự ô,
 * nên thiếu tài nguyên thì các món lên đều nhau. Món đã tối đa bỏ qua. Không món nào lên được thì từ chối.
 * meta: levels (tổng cấp đã lên), items (số món có lên cấp).
 */
export function enhanceHero(state: PlayerState, cmd: Cmd<'enhance_hero'>, ctx: Ctx) {
  const data = ctx.content.equipment;
  const hero = ownedHero(state, cmd.heroId, ctx);
  if (typeof hero === 'string') return fail(hero);
  const times = cmd.times ?? 1;
  if (!isInt(times) || times < 1 || times > data.enhance.maxPlus) return fail(`Số cấp phải là số nguyên từ 1 đến ${data.enhance.maxPlus}, nhận ${String(times)}`);
  const ids = hero.equip.filter((id): id is string => typeof id === 'string' && has(state.equipment, id));
  if (ids.length === 0) return fail(`${heroName(ctx, cmd.heroId)} không mặc món nào`);
  let s = state;
  const costs: Reward = [];
  const bySlot: Record<string, number> = {};
  let levels = 0;
  let firstMissing = '';
  for (let round = 0; round < times; round++) {
    let moved = false;
    for (const id of ids) {
      const cur = s.equipment[id]!;
      const c = enhanceCost(cur, data);
      if (!c) continue;
      const after = spend(s, c, ctx);
      if (!after) {
        if (!firstMissing) firstMissing = missingText(s, c, ctx);
        continue;
      }
      s = { ...after, equipment: { ...after.equipment, [id]: { ...cur, plus: cur.plus + 1 } } };
      costs.push(...c);
      bySlot[id] = (bySlot[id] ?? 0) + 1;
      levels++;
      moved = true;
    }
    if (!moved) break;
  }
  if (levels === 0) return fail(firstMissing || `Đồ của ${heroName(ctx, cmd.heroId)} đã cường hóa tối đa +${data.enhance.maxPlus}`);
  return ok(s, { reward: [], cost: mergeReward(costs), meta: { levels, items: Object.keys(bySlot).length } });
}

/** Đặt phẩm tự phân rã (rỗng là tắt). */
export function equipAutoDismantle(state: PlayerState, cmd: Cmd<'equip_auto_dismantle'>, _ctx: Ctx) {
  if (!Array.isArray(cmd.rarities) || cmd.rarities.some(r => !EQUIP_RARITIES.includes(r))) return fail('Danh sách phẩm không hợp lệ');
  const rarities = EQUIP_RARITIES.filter(r => cmd.rarities.includes(r));
  const { auto: _old, ...bag } = state.equipBag;
  return ok({ ...state, equipBag: rarities.length > 0 ? { ...bag, auto: rarities } : bag }, { reward: [], cost: [], meta: { rarities: rarities.join(',') } });
}

/** Lệnh có món rơi tự phân rã được (không áp cho rèn, hợp nhất, mua: người chơi chủ động chọn món). */
const AUTO_DISMANTLE_FROM: ReadonlySet<Command['kind']> = new Set<Command['kind']>([
  'claim_idle', 'quick_idle', 'dungeon_win', 'dungeon_sweep', 'submit_battle', 'open_chest', 'claim_mail', 'claim_all_mail'
]);

/**
 * apply gọi sau mọi lệnh thành công: món mới của lệnh (result.equips) có phẩm nằm trong equipBag.auto, ở kho, chưa khóa thì
 * phân rã ngay (dismantleValue), thưởng cộng vào result.reward, id bỏ khỏi result.equips, meta.autoDismantled là số món.
 */
export function autoDismantle(kind: Command['kind'], r: ApplyResult, ctx: Ctx): ApplyResult {
  if (!r.ok || !AUTO_DISMANTLE_FROM.has(kind)) return r;
  const auto = r.state.equipBag.auto;
  const ids = r.result.equips;
  if (!auto || auto.length === 0 || !ids || ids.length === 0) return r;
  const want = new Set(auto);
  const data = ctx.content.equipment;
  const pick = ids.filter(id => {
    const eq = r.state.equipment[id];
    return !!eq && eq.owner === null && !eq.locked && want.has(eq.rarity);
  });
  if (pick.length === 0) return r;
  const value = mergeReward(pick.flatMap(id => dismantleValue(r.state.equipment[id]!, data)));
  const granted = grant(removeEquips(r.state, pick), value, ctx);
  if (!granted.ok) return r;
  const left = ids.filter(id => !pick.includes(id));
  const result = { ...r.result, reward: mergeReward([...r.result.reward, ...value]), meta: { ...r.result.meta, autoDismantled: pick.length } };
  if (left.length > 0) result.equips = left;
  else delete result.equips;
  return { ok: true, state: granted.state, result };
}
