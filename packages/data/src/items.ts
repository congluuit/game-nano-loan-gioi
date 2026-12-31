// Kho vật phẩm chung: mọi thứ người chơi sở hữu là một ItemId, kể cả tiền tệ.
// Số liệu nằm trong items.json, chests.json, economy.json; file này chỉ ép kiểu và kiểm tra.
import itemList from './items.json';
import chestList from './chests.json';
import economyJson from './economy.json';
import type { FeatureId } from './unlocks';

export type ItemId = string;
export type ItemType = 'currency' | 'material' | 'ticket' | 'shard' | 'chest' | 'cosmetic';
/** Bậc hiếm 1 đến 5, quyết định màu viền khi nhận thưởng. */
export type ItemRarity = 1 | 2 | 3 | 4 | 5;

export interface RewardEntry { item: ItemId; qty: number }
/** Một kiểu duy nhất cho mọi phần thưởng và chi phí. */
export type Reward = RewardEntry[];

export interface ItemDef {
  id: ItemId;
  name: string;
  type: ItemType;
  rarity: ItemRarity;
  /** Chữ viết tắt hiện trên nền màu khi chưa có ảnh. */
  short: string;
  desc: string;
  /** Đường dẫn ảnh trong public, ví dụ /ui/items/vang.webp. Không có hoặc ảnh lỗi thì ItemIcon hiện short. */
  icon?: string;
  /** Ảnh đổi theo số lượng (kinh nghiệm: bình Sơ, Trung, Cao). Lấy mục có min lớn nhất không vượt qty. */
  iconTiers?: { min: number; icon: string }[];
  /** Hiện trên thanh tiền tệ. */
  bar?: boolean;
  /** Vé: số phát mỗi ngày và trần tích lũy. */
  daily?: number;
  cap?: number;
  /**
   * Vé chỉ được phát mỗi ngày (daily, cap) khi tính năng này đã mở (@nxt/core reducers/tickets.ts refillTickets).
   * Vé có daily mà không ghi feature thì chưa phát tự động (chế độ của phase sau gắn feature khi làm).
   */
  feature?: FeatureId;
  /** Vé mua thêm bằng kim cương: giá lần 1, lần 2... trong ngày, mỗi lần 1 vé; hết bảng thì hết lượt mua (lệnh buy_ticket). */
  buyGem?: number[];
  /** Mảnh tướng riêng: id tướng. */
  hero?: string;
}

export interface ChestPoolEntry {
  item: ItemId;
  /** Số cố định hoặc khoảng [min, max] lấy đều. */
  qty: number | [number, number];
  weight: number;
}

/** Rương: fixed là thưởng cố định; pool là bảng trọng số, mỗi lần mở quay `rolls` lần. */
export interface ChestDef {
  id: ItemId;
  rolls: number;
  fixed?: Reward;
  pool?: ChestPoolEntry[];
  /** Rương không nhân theo boost rơi của sự kiện (quà lễ qua_*: giá trị cố định thay đúng món chung, không nhân đôi ở Tuần Rương). */
  noBoost?: boolean;
}

export interface EconomyDef {
  /** heroes: bộ tướng của save mới (giữ 12 tướng gốc; thu lại khi có gacha). */
  starter: { items: Record<ItemId, number>; heroes: string[] };
  /**
   * bossFirstClearTicket: Phù Thiên Thư thưởng lần đầu qua ải boss (ải 10, 20, 30 mỗi chương), nguồn phù đều tay của luồng người
   * mới thay cho bộ 12 tướng tặng sẵn trước đây; không ghi là 0.
   */
  stage: { replayGoldRate: number; firstClearGem: number; bossFirstClearGem: number; bossFirstClearTicket?: number };
  /** Mốc reset ngày: resetHour giờ địa phương tại múi utcOffsetHours. */
  daily: { resetHour: number; utcOffsetHours: number };
  /**
   * Truyện (core reducers/story.ts): chapterEndTickets meme ticket khi đọc hết thoại kết chương,
   * tutorialIdleGiftHours giờ treo máy tặng sẵn ở bước idle_claim của tutorial.
   */
  story: { chapterEndTickets: number; tutorialIdleGiftHours: number };
}

export const itemOrder: readonly ItemId[] = (itemList as unknown as ItemDef[]).map(i => i.id);
export const items: Readonly<Record<ItemId, ItemDef>> = Object.fromEntries(
  (itemList as unknown as ItemDef[]).map(i => [i.id, i])
);
export const chests: Readonly<Record<ItemId, ChestDef>> = Object.fromEntries(
  (chestList as unknown as ChestDef[]).map(c => [c.id, c])
);
export const economy = economyJson as unknown as EconomyDef;

/** Vật phẩm hiện trên thanh tiền tệ, theo thứ tự trong items.json. */
export const BAR_ITEMS: readonly ItemId[] = itemOrder.filter(id => items[id]!.bar);

export function itemDef(id: ItemId): ItemDef {
  const d = items[id];
  if (!d) throw new Error(`Không có vật phẩm ${id}`);
  return d;
}

/** Ảnh phù hợp với số lượng, hoặc undefined khi chưa có ảnh. */
export function itemIcon(id: ItemId, qty = 1): string | undefined {
  const d = items[id];
  if (!d) return undefined;
  if (d.iconTiers?.length) {
    let pick = d.iconTiers[0]!;
    for (const t of d.iconTiers) if (qty >= t.min) pick = t;
    return pick.icon;
  }
  return d.icon;
}

/** Gộp các dòng trùng item, bỏ dòng qty 0, giữ thứ tự xuất hiện. */
export function mergeReward(reward: Reward): Reward {
  const out: Reward = [];
  for (const r of reward) {
    const hit = out.find(o => o.item === r.item);
    if (hit) hit.qty += r.qty;
    else out.push({ item: r.item, qty: r.qty });
  }
  return out.filter(r => r.qty !== 0);
}

const ITEM_TYPES: ReadonlySet<string> = new Set(['currency', 'material', 'ticket', 'shard', 'chest', 'cosmetic']);

/** Kiểm tra items.json và chests.json; trả danh sách lỗi, rỗng là hợp lệ. */
export function validateItems(heroIds: readonly string[] = []): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  for (const d of Object.values(items)) {
    if (!/^[a-z][a-z0-9_]*$/.test(d.id)) errs.push(`id ${d.id} không hợp lệ`);
    if (seen.has(d.id)) errs.push(`id ${d.id} trùng`);
    seen.add(d.id);
    if (!d.name) errs.push(`${d.id} thiếu tên`);
    if (!ITEM_TYPES.has(d.type)) errs.push(`${d.id} kiểu ${d.type} không hợp lệ`);
    if (!(d.rarity >= 1 && d.rarity <= 5)) errs.push(`${d.id} bậc hiếm ${d.rarity} không hợp lệ`);
    if (!d.short || d.short.length > 3) errs.push(`${d.id} chữ viết tắt phải 1 đến 3 ký tự`);
    if (d.hero && !heroIds.includes(d.hero)) errs.push(`${d.id} trỏ tới tướng ${d.hero} không có`);
    if (d.type === 'chest' && !chests[d.id]) errs.push(`rương ${d.id} không có trong chests.json`);
    if (d.feature !== undefined && !(d.daily! > 0 && d.cap! >= d.daily!)) errs.push(`${d.id} có feature thì cần daily dương và cap không nhỏ hơn daily`);
    if (d.buyGem !== undefined && !(d.buyGem.length > 0 && d.buyGem.every(g => Number.isInteger(g) && g > 0))) errs.push(`${d.id} buyGem phải là các số nguyên dương`);
  }
  for (const h of heroIds) if (!items[`manh_${h}`]) errs.push(`thiếu mảnh manh_${h}`);
  for (const c of Object.values(chests)) {
    if (!items[c.id] || items[c.id]!.type !== 'chest') errs.push(`rương ${c.id} không có trong items.json với kiểu chest`);
    if (!(c.rolls >= 1)) errs.push(`rương ${c.id} rolls phải từ 1`);
    if (!c.fixed && !c.pool) errs.push(`rương ${c.id} phải có fixed hoặc pool`);
    for (const r of c.fixed ?? []) {
      if (!items[r.item]) errs.push(`rương ${c.id} thưởng ${r.item} không có`);
      if (!(r.qty > 0)) errs.push(`rương ${c.id} thưởng ${r.item} số lượng phải dương`);
    }
    for (const p of c.pool ?? []) {
      if (!items[p.item]) errs.push(`rương ${c.id} pool ${p.item} không có`);
      if (!(p.weight > 0)) errs.push(`rương ${c.id} pool ${p.item} trọng số phải dương`);
      const [lo, hi] = Array.isArray(p.qty) ? p.qty : [p.qty, p.qty];
      if (!(lo > 0 && hi >= lo)) errs.push(`rương ${c.id} pool ${p.item} số lượng không hợp lệ`);
    }
  }
  return errs;
}
