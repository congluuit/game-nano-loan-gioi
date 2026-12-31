// Phòng Nhân Sự: công dụng cho tướng R. Số liệu ở retire.json, luật ở @nxt/core reducers/retire.ts.
//   - Phân rã mảnh riêng thừa của tướng bậc trong rarities ra currency, perShard mỗi mảnh.
//   - Cho nghỉ việc cả tướng: bỏ khỏi sở hữu, nhận currency theo mảnh đã tiêu (mở tướng và lên sao) cộng hoàn tài nguyên đã đầu tư.
//   - collection: thưởng một lần mỗi tướng lần đầu đủ sao tối đa.
//   - Tiền tiêu ở cửa hàng shop (shops.json), món shard có choose cho người mua chọn tướng.
import type { ItemId, Reward } from './items';
import retireJson from './retire.json';

export interface RetireData {
  /** Vật phẩm tiền nhận khi phân rã (items.json). */
  currency: ItemId;
  /** Bậc tướng được phân rã, cho nghỉ việc (đợt này chỉ R). */
  rarities: string[];
  /** Tiền mỗi mảnh riêng. */
  perShard: number;
  /** Cửa hàng tiêu tiền này (shops.json). */
  shop: string;
  /** Thưởng sưu tầm một lần mỗi tướng lần đầu đủ sao tối đa. */
  collection: { reward: Reward };
}

export const retireData = retireJson as unknown as RetireData;

/** Tướng bậc rarity có được phân rã, cho nghỉ việc không. */
export function retireRarity(rarity: string, d: RetireData = retireData): boolean {
  return d.rarities.includes(rarity);
}

/** Tiền nhận khi phân rã qty mảnh riêng. */
export function retireShardYield(qty: number, d: RetireData = retireData): number {
  return Math.max(0, Math.floor(qty)) * d.perShard;
}

/** Lỗi dữ liệu (rỗng là hợp lệ). itemIds: mọi id trong items.json; shopIds: id các cửa hàng. */
export function validateRetire(d: RetireData, itemIds: ReadonlySet<string>, shopIds: ReadonlySet<string>): string[] {
  const errors: string[] = [];
  if (!itemIds.has(d.currency)) errors.push(`currency ${d.currency} không có trong items.json`);
  if (!(Number.isInteger(d.perShard) && d.perShard > 0)) errors.push('perShard phải nguyên dương');
  if (d.rarities.length === 0) errors.push('rarities rỗng');
  for (const r of d.rarities) if (r !== 'R') errors.push(`bậc ${r}: đợt này chỉ cho phân rã R`);
  if (!shopIds.has(d.shop)) errors.push(`shop ${d.shop} không có trong shops.json`);
  for (const r of d.collection.reward) {
    if (!itemIds.has(r.item)) errors.push(`collection: ${r.item} không có`);
    if (!(Number.isInteger(r.qty) && r.qty > 0)) errors.push(`collection: số ${r.item} phải nguyên dương`);
  }
  return errors;
}
