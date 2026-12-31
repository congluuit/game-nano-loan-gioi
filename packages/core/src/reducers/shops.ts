// Cửa hàng: mọi cửa hàng từ một bảng (@nxt/data shops.json), quy ước sinh hàng ở đầu shops.ts của @nxt/data.
//   - shopPeriod: khóa kỳ làm mới theo refresh.kind (none 'all', daily dayKey, weekly weekKey, hours `${dayKey}#<chỉ số mốc giờ>`).
//   - shopView: hàng của kỳ hiện tại (sinh tất định từ shop, period, rolls, profile.createdAt), giá sau giảm, lượt còn, giá làm mới tay.
//   - shop_buy, shop_refresh: lệnh. Làm mới tay đếm theo ngày ở daily.counters[shopRefreshCounter(id)].
//   - Tăng thưởng sự kiện (Tuần Chợ Đen): eventShopDiscount giảm thêm trên giá đã giảm (nhân dồn, làm tròn lên, tối
//     thiểu 1); eventFreeRefresh là số lần làm mới tay đầu tiên trong ngày không tốn gì (refreshCost qty 0), sau đó mới tính
//     manual.costs từ đầu. Hết sự kiện thì lần đã dùng vẫn đếm trong ngày.
//   - (Tuần Chiêu Mộ): eventShopExtra cộng thêm lượt mua mỗi kỳ vào món có giới hạn (ShopOffer.limit đã gồm phần thêm);
//     hết sự kiện thì giới hạn về như cũ, lượt đã mua vẫn đếm trong kỳ.
//   - Món pet 'active': mảnh của Linh Thú đang mang lúc bày hàng (không gọi Rng), chưa mang con nào thì bỏ ô.
//   - Món shard có choose (Phòng Nhân Sự): không chọn tướng lúc bày hàng, không gọi Rng; shop_buy nhận heroId trong
//     shardPool cùng bậc (shardChoices), món khác gửi heroId thì từ chối.
//   - Cửa hàng bang (guild.json shop) và Tiệm Bang Chiến (guildwar.json shop): chỉ mở khi state.guild.id có
//     (isGuildShop, guildShopOk), shop_buy từ chối khi chưa ở bang; màn Cửa hàng ẩn hai tab này khi chưa ở bang.
// Thứ tự gọi Rng khi sinh hàng cố định (đổi thứ tự là đổi hàng của mọi save):
//   1. cửa hàng có slots: chọn lần lượt từng ô theo weight trong các món đạt minStage chưa chọn, mỗi ô một lần next();
//   2. với từng món đã chọn theo thứ tự pool: món shard gọi int() chọn tướng, rồi món có khoảng giảm giá gọi int() chọn phần trăm.
// Ô hàng (ShopOffer.slot) là chỉ số của món trong pool, nên lượt đã mua bám đúng món kể cả khi hàng bày đổi vì vừa qua ải minStage.
import { EQUIP_SLOTS, guildWarData, maxTierAt, msIntoGameDay as gameMsInto, petShardItem } from '@nxt/data';
import type { EquipRarity, RewardEntry, ShopDef, ShopGoodDef } from '@nxt/data';
import { Rng, hashSeed } from '@nxt/sim';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { rollEquip } from '../equipment/generate';
import type { EquipState, PlayerState, ShopState } from '../state';
import { hasUnreleasedShards, unreleasedHeroes } from '../release';
import { isUnlocked } from '../unlocks';
import { dayKey } from './daily';
import { addEquips, bagFree } from './equipment';
import { petDefOf, petsOf } from './pet';
import { addShopSaved, eventFreeRefresh, eventShopDiscount, eventShopDiscountCap, eventShopDiscountUncapped, eventShopExtra, SAVED_ITEM } from './events';
import type { ShopDiscountCap } from './events';
import { grant, spend } from './items';
import { fortuneShopPct, fortuneShopUsed } from '../features/fortune';
import { shardItem, weekKey } from './progression';
import { countError, fail, ok } from './util';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Khóa đếm làm mới tay trong ngày của cửa hàng id (daily.counters). */
export const shopRefreshCounter = (id: string) => `shop_refresh:${id}`;

/** Một ô hàng của kỳ hiện tại. */
export interface ShopOffer {
  /** Chỉ số của món trong pool của cửa hàng (khóa của ShopState.bought, gửi lại ở shop_buy.slot). Không phải vị trí trong offers. */
  slot: number;
  good: ShopGoodDef;
  /** Vật phẩm nhận mỗi lượt (shard đã chọn tướng ra manh_<heroId>); món trang bị thì undefined. */
  item?: string;
  /** Tướng của món shard. */
  heroId?: string;
  qty: number;
  /** Giá mỗi lượt sau giảm (làm tròn lên). */
  price: RewardEntry;
  /** Giá gốc mỗi lượt. */
  basePrice: RewardEntry;
  /** Phần giảm 0 đến dưới 1 (0 là không giảm), đã gồm phần giảm thêm của sự kiện. */
  discount: number;
  /** Lượt mua tối đa trong kỳ (gồm lượt thêm của sự kiện, boost shop_extra); null là không giới hạn. */
  limit: number | null;
  bought: number;
  /** Lượt còn mua được; null là không giới hạn. */
  left: number | null;
  /**
   * Món giá kim cương đang hưởng boost có trần (Thứ Sáu Đen maxSaved): giá mỗi lượt khi không có boost đó và kim cương còn
   * tiết kiệm được; price là giá lượt kế tiếp đã tính trần. shopBuy tính từng lượt khi mua nhiều.
   */
  capped?: { noCap: number; full: number; left: number };
}

export interface ShopView {
  def: ShopDef;
  unlocked: boolean;
  /** Khóa kỳ hiện tại. */
  period: string;
  /** Mốc làm mới tự động kế tiếp (ms epoch); null là không tự làm mới. */
  nextRefreshAt: number | null;
  offers: ShopOffer[];
  /** Giá làm mới tay lần kế (qty 0 là lượt miễn phí của sự kiện); null là cửa hàng không cho hoặc hết lượt trong ngày. */
  refreshCost: RewardEntry | null;
  /** Số lần làm mới tay còn trong ngày (gồm lượt miễn phí). */
  refreshLeft: number;
  /** Số lần làm mới tay miễn phí còn trong ngày nhờ sự kiện. */
  refreshFree: number;
  /** Phần trăm giảm thêm của sự kiện đang chạy (0 là không có). */
  eventDiscount: number;
}

// Kỳ làm mới

/** Số mili giây đã trôi trong ngày game của now (0 là đúng mốc resetHour giờ địa phương). */
function msIntoGameDay(now: number, content: GameContent): number {
  return gameMsInto(now, content.economy.daily);
}

/** Các mốc giờ của cửa hàng hours, xếp theo thứ tự trong ngày game: [giờ, số giờ tính từ đầu ngày game]. */
function hourMarks(def: ShopDef, content: GameContent): [number, number][] {
  const reset = content.economy.daily.resetHour;
  const hours = [...new Set(def.refresh.hours ?? [])];
  return hours.map(h => [h, (h - reset + 24) % 24] as [number, number]).sort((a, b) => a[1] - b[1]);
}

/** Khóa kỳ làm mới của cửa hàng lúc now. */
export function shopPeriod(def: ShopDef, now: number, content: GameContent): string {
  const daily = content.economy.daily;
  switch (def.refresh.kind) {
    case 'none': return 'all';
    case 'daily': return dayKey(now, daily);
    case 'weekly': return weekKey(now, daily);
    case 'hours': {
      const marks = hourMarks(def, content);
      if (marks.length === 0) return dayKey(now, daily);
      const into = msIntoGameDay(now, content);
      let idx = -1;
      for (let i = 0; i < marks.length; i++) if (marks[i]![1] * HOUR_MS <= into) idx = i;
      // Trước mốc đầu của ngày game (mốc đầu không trùng giờ reset): vẫn thuộc mốc cuối của ngày game trước.
      if (idx < 0) return `${dayKey(now - into - 1, daily)}#${marks.length - 1}`;
      return `${dayKey(now, daily)}#${idx}`;
    }
  }
}

/** Mốc làm mới tự động kế tiếp sau now (ms epoch); null là không tự làm mới. */
export function shopNextRefresh(def: ShopDef, now: number, content: GameContent): number | null {
  const dayStart = now - msIntoGameDay(now, content);
  switch (def.refresh.kind) {
    case 'none': return null;
    case 'daily': return dayStart + DAY_MS;
    case 'weekly': {
      const d = new Date(`${dayKey(now, content.economy.daily)}T00:00:00Z`);
      const dow = (d.getUTCDay() + 6) % 7; // thứ Hai là 0
      return dayStart + (7 - dow) * DAY_MS;
    }
    case 'hours': {
      const marks = hourMarks(def, content);
      if (marks.length === 0) return dayStart + DAY_MS;
      const into = now - dayStart;
      for (const [, at] of marks) if (at * HOUR_MS > into) return dayStart + at * HOUR_MS;
      return dayStart + DAY_MS + marks[0]![1] * HOUR_MS;
    }
  }
}

/** ShopState của kỳ period: lệch kỳ (hoặc chưa có) đọc như rỗng. */
function liveState(state: PlayerState, id: string, period: string): ShopState {
  const st = state.shops[id];
  return st && st.period === period ? st : { period, rolls: 0, bought: {} };
}

// Sinh hàng

/** Tướng gacha bậc rarity (theo heroOrder), bỏ tướng chỉ có ở banner giới hạn và tướng chưa ra mắt lúc now. */
function shardPool(rarity: string, content: GameContent, now: number): string[] {
  const limited = new Set(content.gacha.limitedOnly);
  const off = unreleasedHeroes(content, now);
  return content.heroOrder.filter(id => content.sim.heroes[id]?.rarity === rarity && !limited.has(id) && !off.has(id));
}

/** Tướng chọn được của món shard có choose: như shardPool, theo heroOrder. */
export function shardChoices(rarity: string, content: GameContent, now: number): string[] {
  return shardPool(rarity, content, now);
}

/** Chỉ số pool của các món bày trong kỳ (theo thứ tự pool). */
function pickSlots(def: ShopDef, cleared: number, rng: Rng, petId: string | null): number[] {
  // Món pet chỉ dự chọn ô khi đang mang Linh Thú (không thì cửa hàng có slots vẫn đủ ô bằng món khác).
  const eligible = def.pool.map((g, i) => [g, i] as const).filter(([g]) => (g.minStage ?? 0) <= cleared && (g.pet === undefined || petId !== null));
  if (def.slots === undefined) return eligible.map(([, i]) => i);
  const left = [...eligible];
  const chosen: number[] = [];
  while (chosen.length < def.slots && left.length > 0) {
    const total = left.reduce((s, [g]) => s + Math.max(0, g.weight ?? 0), 0);
    let at = left.length - 1;
    if (total > 0) {
      let x = rng.next() * total;
      for (let k = 0; k < left.length; k++) {
        const w = Math.max(0, left[k]![0].weight ?? 0);
        if (x < w) { at = k; break; }
        x -= w;
      }
    }
    chosen.push(left[at]![1]);
    left.splice(at, 1);
  }
  return chosen.sort((a, b) => a - b);
}

/** Hàng của kỳ: ô, món, tướng của món shard, phần trăm giảm. Hàm thuần theo (state, def, period, rolls). */
function generateOffers(state: PlayerState, def: ShopDef, period: string, live: ShopState, now: number, content: GameContent, extra: number, cap: { uncapped: number; info: ShopDiscountCap } | null = null, loc = 0): ShopOffer[] {
  const rng = new Rng(hashSeed('shop', def.id, period, live.rolls, state.profile.createdAt));
  const pets = petsOf(state);
  const petId = pets.active && pets.owned[pets.active] && petDefOf(content, pets.active) ? pets.active : null;
  const slots = pickSlots(def, state.campaign.cleared, rng, petId);
  const usedHeroes = new Set<string>();
  const offers: ShopOffer[] = [];
  for (const slot of slots) {
    const good = def.pool[slot]!;
    let item = good.item;
    let heroId: string | undefined;
    if (good.shard !== undefined && good.choose) {
      // món chọn tướng không chọn lúc sinh hàng (không gọi Rng), người mua gửi heroId ở shop_buy.
      if (shardPool(good.shard, content, now).length === 0) continue;
    } else if (good.shard !== undefined) {
      const pool = shardPool(good.shard, content, now);
      const fresh = pool.filter(id => !usedHeroes.has(id));
      const from = fresh.length > 0 ? fresh : pool;
      if (from.length === 0) continue; // không có tướng bậc này: bỏ ô
      heroId = from[rng.int(from.length)]!;
      usedHeroes.add(heroId);
      item = shardItem(heroId);
    }
    if (good.pet === 'active') item = petShardItem(petId!); // pickSlots đã bỏ món pet khi chưa mang con nào
    // Món ghi sẵn mảnh của tướng chưa ra mắt thì bỏ ô.
    if (item !== undefined && hasUnreleasedShards([{ item, qty: 1 }], content, now)) continue;
    const range = good.discount ?? def.discount;
    let pct = 0;
    if (range) {
      const lo = Math.round(range[0] * 100);
      const hi = Math.round(range[1] * 100);
      pct = lo + rng.int(hi - lo + 1);
    }
    const basePrice = { item: good.price.item, qty: good.price.qty };
    // Lộc Ngày chỉ giảm món giá vàng, nhân dồn với hai phần giảm kia.
    const off = good.price.item === 'vang' ? loc : 0;
    const at = (x: number) => Math.max(1, Math.ceil((good.price.qty * (100 - pct) * (100 - x) * (100 - off)) / 1000000));
    const price = { item: good.price.item, qty: at(extra) };
    // Boost có trần (Thứ Sáu Đen) chỉ giảm món giá kim cương tới hết phần còn tiết kiệm được của người này.
    let capped: ShopOffer['capped'];
    if (cap && good.price.item === SAVED_ITEM && cap.info.pct > cap.uncapped) {
      const noCap = at(cap.uncapped);
      const full = price.qty;
      capped = { noCap, full, left: cap.info.left };
      price.qty = Math.max(full, noCap - cap.info.left);
    }
    const bought = live.bought[String(slot)] ?? 0;
    const limit = good.limit > 0 ? good.limit + eventShopExtra(now, def.id, good.id, content) : null;
    // Đồ trang trí chỉ mua được một lần; đã có từ nguồn khác (thư, sự kiện) cũng coi như đã mua.
    if (item !== undefined && content.items[item]?.type === 'cosmetic') {
      const owned = (state.items[item] ?? 0) >= 1;
      offers.push({ slot, good, item, qty: 1, price, basePrice, discount: (10000 - (100 - pct) * (100 - extra)) / 10000, limit: 1, bought: owned ? 1 : 0, left: owned ? 0 : 1 });
      continue;
    }
    offers.push({
      slot, good, ...(item !== undefined ? { item } : {}), ...(heroId !== undefined ? { heroId } : {}),
      qty: good.qty, price, basePrice, discount: capped ? 1 - price.qty / Math.max(1, good.price.qty) : (1000000 - (100 - pct) * (100 - extra) * (100 - off)) / 1000000, limit, bought, left: limit === null ? null : Math.max(0, limit - bought),
      ...(capped ? { capped } : {})
    });
  }
  return offers;
}

/** Số lần làm mới tay đã dùng trong ngày game của now (daily.date khác ngày thì coi như 0). */
function refreshesUsed(state: PlayerState, id: string, now: number, content: GameContent): number {
  return state.daily.date === dayKey(now, content.economy.daily) ? (state.daily.counters[shopRefreshCounter(id)] ?? 0) : 0;
}

/**
 * Cửa hàng chỉ dành cho người đang ở bang: Cửa hàng Bang (guild.json shop) và Tiệm Bang Chiến (guildwar.json shop,
 * ). Rời bang thì tiền Công Đức, Huy Chương vẫn giữ, vào bang khác là tiêu được tiếp.
 */
export function isGuildShop(id: string, content: GameContent): boolean {
  return id === content.guild.shop || id === guildWarData.shop;
}

/** Cửa hàng bang chỉ mở khi đang ở bang; cửa hàng khác luôn đúng. */
function guildShopOk(def: ShopDef, state: PlayerState, content: GameContent): boolean {
  return !isGuildShop(def.id, content) || state.guild.id !== '';
}

/** Hàng của cửa hàng id lúc now (null nếu không có cửa hàng đó). Hàm thuần, không đổi state. */
export function shopView(state: PlayerState, id: string, opts: { now: number; content: GameContent }): ShopView | null {
  const { now, content } = opts;
  const def = content.shops.shops.find(s => s.id === id);
  if (!def) return null;
  const period = shopPeriod(def, now, content);
  const live = liveState(state, id, period);
  const used = refreshesUsed(state, id, now, content);
  const costs = def.manual?.costs ?? [];
  const free = def.manual ? eventFreeRefresh(now, id, content) : 0;
  const extra = eventShopDiscount(now, id, content);
  const capInfo = eventShopDiscountCap(state, now, id, content);
  const cap = capInfo ? { uncapped: eventShopDiscountUncapped(now, id, content), info: capInfo } : null;
  const paidUsed = used - free;
  return {
    def,
    unlocked: isUnlocked(def.feature, state, content) && guildShopOk(def, state, content),
    period,
    nextRefreshAt: shopNextRefresh(def, now, content),
    offers: generateOffers(state, def, period, live, now, content, extra, cap, fortuneShopPct(state, now, id, content)),
    refreshCost: !def.manual ? null : paidUsed < 0 ? { item: def.manual.item, qty: 0 } : paidUsed < costs.length ? { item: def.manual.item, qty: costs[paidUsed]! } : null,
    refreshLeft: Math.max(0, costs.length + free - used),
    refreshFree: Math.max(0, free - used),
    eventDiscount: extra
  };
}

// Lệnh

/** Bậc trang bị của món equip: 'max' là bậc cao nhất đã mở theo chương của ải cao nhất đã qua. */
function equipTier(good: ShopGoodDef, state: PlayerState, content: GameContent): number {
  const t = good.equip!.tier;
  return t === 'max' ? maxTierAt(content.stageChapter(state.campaign.cleared), content.equipment) : t;
}

export function shopBuy(state: PlayerState, cmd: Extract<Command, { kind: 'shop_buy' }>, ctx: Ctx) {
  const { content } = ctx;
  const count = cmd.count ?? 1;
  const badCount = countError(count, 'lượt mua');
  if (badCount) return fail(badCount);
  const view = shopView(state, cmd.shop, { now: ctx.now, content });
  if (!view) return fail(`Không có cửa hàng ${cmd.shop}`);
  if (!guildShopOk(view.def, state, content)) return fail('Cửa hàng bang chỉ mua được khi đang ở bang');
  if (!view.unlocked) return fail(`Cửa hàng ${cmd.shop} chưa mở`);
  const offer = view.offers.find(o => o.slot === cmd.slot);
  if (!offer) return fail(`Kỳ này cửa hàng ${cmd.shop} không bày ô ${cmd.slot}`);
  const good = offer.good;
  if (offer.left === 0 && offer.item !== undefined && content.items[offer.item]?.type === 'cosmetic') return fail('Món này đã có rồi, tiệm không bán lần hai');
  if (offer.left !== null && count > offer.left) return fail(`Món ${good.id} còn ${offer.left} lượt mua trong kỳ, cần ${count}`);

  // món chọn tướng cần heroId trong các tướng bày được cùng bậc; món khác không nhận heroId.
  let chosen: string | undefined;
  if (good.shard !== undefined && good.choose) {
    if (cmd.heroId === undefined) return fail(`Món ${good.id} cần chọn tướng`);
    if (!shardPool(good.shard, content, ctx.now).includes(cmd.heroId)) return fail(`Món ${good.id} không bán mảnh ${cmd.heroId}`);
    chosen = shardItem(cmd.heroId);
  } else if (cmd.heroId !== undefined) return fail(`Món ${good.id} không cho chọn tướng`);

  const eq = good.equip;
  // Bộ của món: bộ cố định (equip.set) hay bộ người mua chọn (choose không có set).
  const fixedSet = eq?.set;
  if (fixedSet !== undefined) {
    if (cmd.set !== undefined && cmd.set !== fixedSet) return fail(`Món ${good.id} chỉ ra bộ ${fixedSet}`);
    if (!eq!.choose && cmd.equipSlot !== undefined) return fail(`Món ${good.id} không cho chọn ô`);
  } else if (!eq?.choose && (cmd.set !== undefined || cmd.equipSlot !== undefined)) return fail(`Món ${good.id} không cho chọn bộ hay ô`);
  const setId = fixedSet ?? (eq?.choose ? cmd.set : undefined);
  if (eq) {
    if (eq.choose && setId === undefined) return fail(`Món ${good.id} cần chọn bộ trang bị`);
    if (setId !== undefined) {
      const set = content.equipment.sets.find(s => s.id === setId);
      if (!set) return fail(`Không có bộ trang bị ${setId}`);
      if (set.event) return fail(`Bộ ${setId} chỉ có ở sự kiện`);
    }
    if (eq.choose && cmd.equipSlot !== undefined && !EQUIP_SLOTS.includes(cmd.equipSlot)) return fail(`Không có ô trang bị ${cmd.equipSlot}`);
    const free = bagFree(state);
    if (free < count) return fail(`Kho trang bị còn ${free} ô, cần ${count}; phân rã bớt hoặc mở rộng kho`);
  }

  // Món đang hưởng boost có trần thì tính từng lượt: tiết kiệm mỗi lượt không vượt phần còn lại của trần.
  let saved = 0;
  let total = offer.price.qty * count;
  if (offer.capped) {
    const { noCap, full } = offer.capped;
    let left = offer.capped.left;
    total = 0;
    for (let i = 0; i < count; i++) {
      const s = Math.min(noCap - full, Math.max(0, left));
      total += noCap - s;
      left -= s;
      saved += s;
    }
  }
  const cost = [{ item: offer.price.item, qty: total }];
  const paid = spend(state, cost, ctx);
  if (!paid) return fail(`Không đủ ${ctx.content.items[offer.price.item]?.name ?? offer.price.item} (cần ${cost[0]!.qty}, có ${state.items[offer.price.item] ?? 0})`);

  let next = paid;
  let reward: RewardEntry[] = [];
  let equips: string[] | undefined;
  if (eq) {
    const tier = equipTier(good, state, content);
    const list: EquipState[] = [];
    for (let i = 0; i < count; i++) {
      list.push(rollEquip({
        tier, source: 'shop',
        ...(eq.rarity ? { rarity: eq.rarity as EquipRarity } : {}),
        ...(setId ? { set: setId } : {}),
        ...(eq.choose && cmd.equipSlot ? { slot: cmd.equipSlot } : {})
      }, ctx));
    }
    const added = addEquips(next, list);
    next = added.state;
    equips = added.ids;
  } else {
    reward = [{ item: chosen ?? offer.item!, qty: offer.qty * count }];
    const granted = grant(next, reward, ctx);
    if (!granted.ok) return fail(granted.error);
    next = granted.state;
  }

  const live = liveState(state, cmd.shop, view.period);
  const key = String(offer.slot);
  const shop: ShopState = { period: view.period, rolls: live.rolls, bought: { ...live.bought, [key]: (live.bought[key] ?? 0) + count } };
  next = { ...next, shops: { ...next.shops, [cmd.shop]: shop } };
  if (saved > 0) {
    const capInfo = eventShopDiscountCap(state, ctx.now, cmd.shop, content);
    if (capInfo) next = addShopSaved(next, capInfo, saved, content);
  }
  const loc = offer.price.item === 'vang' ? fortuneShopPct(state, ctx.now, cmd.shop, content) : 0;
  if (loc > 0) next = fortuneShopUsed(next, loc);
  return ok(next, {
    reward, cost, ...(equips ? { equips } : {}),
    meta: { shop: cmd.shop, good: good.id, slot: offer.slot, count, ...(cmd.heroId !== undefined ? { heroId: cmd.heroId } : {}) }
  });
}

export function shopRefresh(state: PlayerState, cmd: Extract<Command, { kind: 'shop_refresh' }>, ctx: Ctx) {
  const { content } = ctx;
  const view = shopView(state, cmd.shop, { now: ctx.now, content });
  if (!view) return fail(`Không có cửa hàng ${cmd.shop}`);
  if (!view.unlocked) return fail(`Cửa hàng ${cmd.shop} chưa mở`);
  if (!view.def.manual) return fail(`Cửa hàng ${cmd.shop} không cho làm mới tay`);
  if (!view.refreshCost) return fail(`Hết lượt làm mới tay cửa hàng ${cmd.shop} trong ngày`);
  const cost = view.refreshCost.qty > 0 ? [view.refreshCost] : [];
  const paid = spend(state, cost, ctx);
  if (!paid) return fail(`Không đủ ${ctx.content.items[view.refreshCost.item]?.name ?? view.refreshCost.item} (cần ${view.refreshCost.qty}, có ${state.items[view.refreshCost.item] ?? 0})`);

  const date = dayKey(ctx.now, content.economy.daily);
  const key = shopRefreshCounter(cmd.shop);
  const counters = paid.daily.date === date ? paid.daily.counters : {};
  const live = liveState(state, cmd.shop, view.period);
  const rolls = live.rolls + 1;
  const next: PlayerState = {
    ...paid,
    daily: { date, counters: { ...counters, [key]: (counters[key] ?? 0) + 1 } },
    shops: { ...paid.shops, [cmd.shop]: { period: view.period, rolls, bought: {} } }
  };
  return ok(next, { reward: [], cost, meta: { shop: cmd.shop, rolls, left: view.refreshLeft - 1, ...(cost.length === 0 ? { free: true } : {}) } });
}
