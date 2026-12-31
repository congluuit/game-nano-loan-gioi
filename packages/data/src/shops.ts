// Cửa hàng: mọi cửa hàng là một ShopDef trong shops.json, một màn hình chung có tab.
// Số liệu ở shops.json; chữ (tên, câu chủ tiệm) ở text/shops.vi.json; logic (kỳ làm mới, sinh hàng, mua, làm mới tay) ở
// @nxt/core reducers/shops.ts.
// Quy ước:
//   - Hàng của một kỳ sinh tất định từ (cửa hàng, khóa kỳ, số lần làm mới tay trong kỳ, profile.createdAt) bằng Rng có seed
//     của @nxt/sim, không dùng ctx.rng: màn hình xem được hàng của kỳ mới mà không cần lệnh, server tính lại ra cùng hàng.
//   - slots ghi số ô thì mỗi kỳ chọn ngần ấy món trong pool theo weight, không lặp; không ghi thì bày cả pool theo thứ tự.
//   - Món shard ra mảnh riêng của một tướng gacha bậc đó chọn khi sinh hàng (trừ tướng chỉ có ở banner giới hạn).
//   - Món equip ra một món trang bị sinh lúc mua bằng ctx.rng (rollEquip của @nxt/core); choose thì người mua chọn bộ và ô (ô để
//     trống là ngẫu nhiên). set ghi id bộ cố định (bộ thường, không phải bộ sự kiện): món luôn ra đúng bộ đó; kèm choose thì
//     người mua chỉ chọn ô (lệnh gửi set thì phải trùng bộ cố định).
//   - Món pet 'active' ra mảnh của Linh Thú đang mang (manh_<petId>), tính lúc bày hàng nên đổi con mang là đổi
//     món; chưa mang con nào thì ô đó không bày. Là nguồn "mảnh chọn con" của người không nạp (scripts/pet-lib.ts PET_F2P_SOURCES).
//   - Món chỉ bày khi campaign.cleared đạt minStage. Ô hàng là chỉ số món trong pool (lượt mua ghi theo ô), nên thêm món mới
//     vào cuối pool, chèn giữa là đổi ô của món cũ trong kỳ đang chạy.
//   - discount là khoảng giảm giá [thấp, cao] (0,2 là giảm 20%) quay theo phần trăm nguyên khi sinh hàng, gồm cả hai đầu;
//     discount ghi ở món thắng discount của cửa hàng; giá sau giảm làm tròn lên số nguyên.
//   - limit là lượt mua mỗi kỳ làm mới (0 là không giới hạn); mỗi lượt nhận qty, trả price.
import type { EquipRarity } from './equipment';
import type { ItemId } from './items';
import type { FeatureId } from './unlocks';
import shopsJson from './shops.json';
import shopTextJson from './text/shops.vi.json';

export type ShopId = string;
export type ShardRarity = 'R' | 'SR' | 'SSR';

/**
 * Lịch làm mới tự động. none: không làm mới (hàng cố định, limit tính trọn đời save); daily: mỗi ngày game (05:00);
 * weekly: mỗi tuần game (weekKey); hours: các mốc giờ địa phương trong ngày (ví dụ [5, 12, 19]).
 */
export interface ShopRefreshDef { kind: 'none' | 'daily' | 'weekly' | 'hours'; hours?: number[] }

export interface ShopPrice { item: ItemId; qty: number }

/**
 * Trang bị bán ở cửa hàng. tier 'max' là bậc cao nhất đã mở theo chương (maxTierAt). Không ghi rarity thì quay theo drops.shop.
 * set: bộ cố định (id trong equipment sets, không phải bộ sự kiện); choose: người mua chọn bộ (khi không có set) và ô.
 */
export interface ShopEquipGood { tier: number | 'max'; rarity?: EquipRarity; choose?: boolean; set?: string }

export interface ShopGoodDef {
  /** Id món trong cửa hàng (duy nhất trong một cửa hàng). */
  id: string;
  /** Đúng một trong bốn: item cố định, shard (mảnh riêng ngẫu nhiên theo bậc), equip (trang bị), pet (mảnh Linh Thú đang mang). */
  item?: ItemId;
  shard?: ShardRarity;
  /**
   * Chỉ với shard (Phòng Nhân Sự): người mua chọn tướng (shop_buy.heroId) trong các tướng gacha bậc đó, không chọn
   * khi sinh hàng (không gọi Rng) nên offer không có item, heroId.
   */
  choose?: boolean;
  equip?: ShopEquipGood;
  pet?: 'active';
  /** Số nhận mỗi lượt mua (equip luôn là 1 món). */
  qty: number;
  price: ShopPrice;
  /** Lượt mua mỗi kỳ làm mới; 0 là không giới hạn. */
  limit: number;
  /** Trọng số xuất hiện khi cửa hàng có slots. */
  weight?: number;
  /** Khoảng giảm giá riêng của món, thay discount của cửa hàng. */
  discount?: [number, number];
  /** Chỉ bày khi campaign.cleared đạt ngần này. */
  minStage?: number;
}

export interface ShopDef {
  id: ShopId;
  /** Cửa hàng mở khi tính năng này mở (unlocks.json). */
  feature: FeatureId;
  refresh: ShopRefreshDef;
  /** Làm mới tay: giá lần 1, lần 2... trong ngày game bằng item; hết bảng thì hết lượt. Không ghi là không cho làm mới tay. */
  manual?: { item: ItemId; costs: number[] };
  /** Số ô hàng mỗi kỳ (chọn từ pool theo weight). Không ghi thì bày cả pool. */
  slots?: number;
  /** Khoảng giảm giá mặc định cho mọi món (Chợ Đen). */
  discount?: [number, number];
  pool: ShopGoodDef[];
}

export interface ShopData { shops: ShopDef[] }

export const shopData = shopsJson as unknown as ShopData;
export const shopById: Readonly<Record<ShopId, ShopDef>> = Object.fromEntries(shopData.shops.map(s => [s.id, s]));

export interface ShopText {
  name: string;
  /** Một câu dưới tên tab. */
  tagline: string;
  /** Câu chủ tiệm nói ngẫu nhiên (khi mở tab, mua, làm mới). */
  keeper: string[];
}

const shopText = shopTextJson as unknown as { shops: Record<ShopId, ShopText> };

/** Chữ của cửa hàng; chưa viết thì lấy id làm tên. */
export function shopTextOf(id: ShopId): ShopText {
  return shopText.shops[id] ?? { name: id, tagline: '', keeper: [] };
}

const inRange = (r: unknown): r is [number, number] =>
  Array.isArray(r) && r.length === 2 && typeof r[0] === 'number' && typeof r[1] === 'number' && r[0] >= 0 && r[1] >= r[0] && r[1] < 1;

/**
 * Lỗi dữ liệu cửa hàng (rỗng là hợp lệ). itemIds: mọi id trong items.json; features: mọi FeatureId có trong unlocks.json;
 * maxTier: số bậc trang bị.
 */
/** setIds: id các bộ trang bị bán được (không gồm bộ sự kiện); không truyền thì bỏ qua kiểm equip.set. */
export function validateShops(
  d: ShopData, itemIds: ReadonlySet<string>, features: ReadonlySet<string>, maxTier: number, setIds?: ReadonlySet<string>
): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const s of d.shops) {
    if (!/^[a-z][a-z0-9_]*$/.test(s.id)) errors.push(`cửa hàng ${s.id}: id không hợp lệ`);
    if (seen.has(s.id)) errors.push(`cửa hàng ${s.id} trùng`);
    seen.add(s.id);
    if (!features.has(s.feature)) errors.push(`${s.id}: feature ${s.feature} không có trong unlocks.json`);
    const k = s.refresh?.kind;
    if (k !== 'none' && k !== 'daily' && k !== 'weekly' && k !== 'hours') errors.push(`${s.id}: refresh.kind ${k} không hợp lệ`);
    if (k === 'hours' && !(s.refresh.hours?.length && s.refresh.hours.every(h => Number.isInteger(h) && h >= 0 && h < 24))) {
      errors.push(`${s.id}: refresh.hours cần các giờ nguyên 0 đến 23`);
    }
    if (s.manual) {
      if (k === 'none') errors.push(`${s.id}: refresh none không được làm mới tay (làm mới xóa lượt mua trọn đời)`);
      if (!itemIds.has(s.manual.item)) errors.push(`${s.id}: manual.item ${s.manual.item} không có`);
      if (!(s.manual.costs.length > 0 && s.manual.costs.every(c => Number.isInteger(c) && c > 0))) errors.push(`${s.id}: manual.costs phải là số nguyên dương`);
    }
    if (s.discount !== undefined && !inRange(s.discount)) errors.push(`${s.id}: discount phải là [thấp, cao] trong 0 đến dưới 1`);
    if (s.pool.length === 0) errors.push(`${s.id}: pool rỗng`);
    if (s.slots !== undefined) {
      if (!(Number.isInteger(s.slots) && s.slots > 0)) errors.push(`${s.id}: slots phải nguyên dương`);
      if (s.pool.length < s.slots) errors.push(`${s.id}: pool ít hơn slots`);
    }
    const goods = new Set<string>();
    for (const g of s.pool) {
      const at = `${s.id}.${g.id}`;
      if (goods.has(g.id)) errors.push(`${at} trùng`);
      goods.add(g.id);
      const kinds = [g.item, g.shard, g.equip, g.pet].filter(x => x !== undefined).length;
      if (kinds !== 1) errors.push(`${at}: cần đúng một trong item, shard, equip, pet`);
      if (g.pet !== undefined && g.pet !== 'active') errors.push(`${at}: pet ${g.pet} không hợp lệ (chỉ 'active')`);
      if (g.item !== undefined && !itemIds.has(g.item)) errors.push(`${at}: item ${g.item} không có`);
      if (g.shard !== undefined && g.shard !== 'R' && g.shard !== 'SR' && g.shard !== 'SSR') errors.push(`${at}: shard ${g.shard} không hợp lệ`);
      if (g.choose !== undefined && (g.shard === undefined || typeof g.choose !== 'boolean')) errors.push(`${at}: choose chỉ dùng với shard`);
      if (g.equip !== undefined) {
        const t = g.equip.tier;
        if (t !== 'max' && !(Number.isInteger(t) && t >= 1 && t <= maxTier)) errors.push(`${at}: equip.tier ${t} ngoài 1 đến ${maxTier}`);
        if (g.qty !== 1) errors.push(`${at}: trang bị qty phải là 1`);
        if (g.equip.set !== undefined && setIds && !setIds.has(g.equip.set)) errors.push(`${at}: equip.set ${g.equip.set} không phải bộ thường`);
      }
      if (!(Number.isInteger(g.qty) && g.qty > 0)) errors.push(`${at}: qty phải nguyên dương`);
      if (!itemIds.has(g.price?.item)) errors.push(`${at}: giá bằng ${g.price?.item} không có`);
      if (!(Number.isInteger(g.price?.qty) && g.price.qty > 0)) errors.push(`${at}: giá phải nguyên dương`);
      if (!(Number.isInteger(g.limit) && g.limit >= 0)) errors.push(`${at}: limit phải nguyên không âm`);
      if (s.slots !== undefined && !(g.weight! > 0)) errors.push(`${at}: cửa hàng có slots thì món cần weight dương`);
      if (g.discount !== undefined && !inRange(g.discount)) errors.push(`${at}: discount phải là [thấp, cao] trong 0 đến dưới 1`);
    }
  }
  return errors;
}
