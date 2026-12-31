// Khu Tập Thể: số liệu ở dorm.json, chữ ở text/dorm.vi.json, luật ở @nxt/core features/dorm.ts.
import type { ItemId } from './items';
import type { FeatureId } from './unlocks';
import dormJson from './dorm.json';
import textJson from './text/dorm.vi.json';

export type DormStationId = 'bep' | 'vuon' | 'san';
export interface DormStation {
  id: DormStationId;
  /** Trạm ra vật phẩm. */
  item?: ItemId;
  hoursPerItem?: number;
  /** Trạm ra kinh nghiệm: số phút treo máy quy ra mỗi giờ làm. */
  expMinutes?: number;
}
/** Chỗ đặt: ô ở sân hay ô treo tường. */
export type DormZone = 'san' | 'tuong';
export interface DormDecor {
  item: ItemId;
  zone: DormZone;
  points: number;
  /** Mua ngay trong khu. Không có price thì phải có from. */
  price?: { item: ItemId; qty: number };
  from?: 'ghep_tranh' | 'loto';
  /** Hai tướng rảnh ngồi hai bên món này, theo tư thế đã ghi. */
  pair?: 'dorm_sit' | 'dorm_meal';
}
export interface DormData {
  feature: FeatureId;
  perStation: number;
  hours: number[];
  hobbyPct: number;
  bondPct: number;
  stations: DormStation[];
  meal: { item: ItemId; perDay: number; pct: number; modes: string[] };
  /** Thăm nhà bạn. */
  visit: { waterFriends: number; waterMinutes: number; waterPerDorm: number; tim: number; board: number };
  /** Số tướng tối đa đi lại trong khu. */
  crew: number;
  upgrade: { pct: number; price: number[] };
  decor: { maxPoints: number; slots: Record<DormZone, { open: number; price: number[] }>; items: DormDecor[] };
}

export const dormData = dormJson as unknown as DormData;
export const dormText = textJson;

export const dormStation = (id: unknown, d: DormData = dormData): DormStation | undefined => d.stations.find(s => s.id === id);

export const dormDecor = (item: unknown, d: DormData = dormData): DormDecor | undefined => d.decor.items.find(x => x.item === item);

/** Mọi ô của một khu vực: s1, s2 ở sân, t1, t2 trên tường. Ô mở dần theo thứ tự này. */
export const dormSlots = (zone: DormZone, d: DormData = dormData): string[] =>
  Array.from({ length: d.decor.slots[zone].open + d.decor.slots[zone].price.length }, (_, i) => `${zone === 'san' ? 's' : 't'}${i + 1}`);

export const dormMaxLevel = (d: DormData = dormData): number => d.upgrade.price.length + 1;

/** Mức Tiện Nghi cao nhất còn hợp luật: 500 điểm là 5% Vàng treo máy. */
export const DORM_POINTS_CAP = 500;

/** Phần trăm cộng thêm của một tướng ở một trạm. */
export function dormPct(station: DormStationId, hobby: string | undefined, bond: number, d: DormData = dormData): number {
  return (hobby === station ? d.hobbyPct : 0) + bond * d.bondPct;
}

/** Công làm được của một ca, tính bằng phần trăm giờ (8 giờ không thưởng là 800) để cộng dồn bằng số nguyên. */
export const dormWork = (hours: number, pct: number): number => hours * (100 + pct);

/** Công cần cho một vật phẩm. */
export const dormItemWork = (s: DormStation): number => (s.hoursPerItem ?? 0) * 100;

/** Kinh nghiệm của phần công work, với expPerMinute là mức treo máy. */
export const dormExp = (s: DormStation, work: number, expPerMinute: number): number => Math.floor((work * (s.expMinutes ?? 0) * expPerMinute) / 100);

/** Chế độ không bao giờ được mang Cơm Hộp: đánh với người khác, hoặc có bảng xếp hạng điểm, sát thương, mùa. */
export const DORM_MEAL_BANNED: readonly string[] = ['arena', 'guild_war', 'duel', 'ugc', 'market', 'boss', 'guild_boss', 'gate', 'endless'];

export function validateDorm(itemIds: ReadonlySet<string>, heroes: readonly { id: string; hobby?: string }[], d: DormData = dormData): string[] {
  const errs: string[] = [];
  const natural = (n: number) => Number.isInteger(n) && n > 0;
  for (const [k, n] of Object.entries({ perStation: d.perStation, hobbyPct: d.hobbyPct, bondPct: d.bondPct, crew: d.crew, 'meal.perDay': d.meal.perDay })) {
    if (!natural(n)) errs.push(`${k} phải nguyên dương`);
  }
  if (!d.hours.length || d.hours.some((h, i) => !natural(h) || (i > 0 && h <= d.hours[i - 1]!))) errs.push('hours phải nguyên dương tăng dần');
  if (d.stations.map(s => s.id).sort().join() !== 'bep,san,vuon') errs.push('phải đủ ba trạm bep, vuon, san');
  const text = dormText.stations as Record<string, unknown>;
  for (const s of d.stations) {
    if (!text[s.id]) errs.push(`${s.id} thiếu chữ`);
    if (!!s.item === !!s.expMinutes) errs.push(`${s.id} phải ra vật phẩm hoặc kinh nghiệm`);
    if (s.item && !itemIds.has(s.item)) errs.push(`vật phẩm lạ ${s.item}`);
    if (s.item && !natural(s.hoursPerItem ?? 0)) errs.push(`${s.id} hoursPerItem sai`);
    if (s.expMinutes !== undefined && !(s.expMinutes > 0)) errs.push(`${s.id} expMinutes sai`);
  }
  const rising = (a: number[]) => a.length > 0 && a.every((n, i) => natural(n) && (i === 0 || n > a[i - 1]!));
  if (!natural(d.upgrade.pct) || !rising(d.upgrade.price)) errs.push('upgrade phải nguyên dương, giá tăng dần');
  for (const [k, n] of Object.entries(d.visit)) if (!natural(n)) errs.push(`visit.${k} phải nguyên dương`);
  // Tưới hết lượt vẫn phải còn ít nhất nửa ca dài.
  if (d.visit.waterPerDorm * d.visit.waterMinutes > Math.max(...d.hours) * 30) errs.push('visit tưới quá nửa ca');
  const { decor } = d;
  if (!natural(decor.maxPoints) || decor.maxPoints > DORM_POINTS_CAP) errs.push(`decor.maxPoints phải từ 1 tới ${DORM_POINTS_CAP}`);
  for (const [z, s] of Object.entries(decor.slots)) if (!natural(s.open) || !rising(s.price)) errs.push(`ô ${z} sai số ô hay giá`);
  if (new Set(decor.items.map(x => x.item)).size !== decor.items.length) errs.push('nội thất trùng');
  for (const x of decor.items) {
    if (!itemIds.has(x.item)) errs.push(`nội thất lạ ${x.item}`);
    if (!decor.slots[x.zone]) errs.push(`${x.item} sai zone`);
    if (!natural(x.points)) errs.push(`${x.item} points sai`);
    if (!!x.price === !!x.from) errs.push(`${x.item} phải có giá hoặc nguồn`);
    // Vé, phù, kim cương mua được bằng tiền thật nên không dùng làm giá nội thất.
    if (x.price && (!natural(x.price.qty) || !['vang', 'hc_cannao', 'meme_ticket'].includes(x.price.item))) errs.push(`${x.item} giá sai`);
  }
  if (!d.stations.some(s => s.item === d.meal.item)) errs.push('không trạm nào làm ra Cơm Hộp');
  if (!(d.meal.pct > 0 && d.meal.pct < 1)) errs.push('meal.pct phải giữa 0 và 1');
  for (const m of d.meal.modes) if (DORM_MEAL_BANNED.includes(m)) errs.push(`Cơm Hộp không được dùng ở ${m}`);
  const count = new Map(d.stations.map(s => [s.id as string, 0]));
  for (const h of heroes) {
    if (!h.hobby || !count.has(h.hobby)) errs.push(`${h.id} thiếu hobby`);
    else count.set(h.hobby, count.get(h.hobby)! + 1);
  }
  const n = [...count.values()];
  if (Math.max(...n) - Math.min(...n) > 1) errs.push(`hobby chia lệch: ${[...count].map(([k, v]) => `${k} ${v}`).join(', ')}`);
  return errs;
}
