// Trang phục tướng. Số liệu ở skins.json, chữ ở text/skins.vi.json, luật sở hữu và mặc ở
// @nxt/core reducers/skin.ts (lệnh skin_equip, skinOf, skinsView). Skin chỉ đổi hình và tiếng, không đổi chỉ số, không vào sim.
// Quy ước:
//   - Mỗi skin thuộc đúng một tướng; một tướng có thể có nhiều skin; mặc tối đa một skin mỗi tướng (không mặc là hình gốc).
//   - kind shop: mua gói nạp product (products.json, kind 'skin', grants 1 vật phẩm item, limit life 1).
//   - kind pass: cấp cuối nhánh trả phí của mùa pass season thêm 1 vật phẩm item (nối vào pass).
//   - kind awaken: tự có khi HeroState.awakened; không có vật phẩm.
//   - Art theo id skin (rig, tranh, ảnh nhỏ, ảnh thẻ), xem $comment của skins.json.
import type { FeatureId } from './unlocks';
import type { ItemDef, ItemId, Reward } from './items';
import type { PassData, ProductData } from './monetize';
import skinsJson from './skins.json';
import skinTextJson from './text/skins.vi.json';

export type SkinKind = 'shop' | 'pass' | 'awaken';

export interface SkinDef {
  id: string;
  heroId: string;
  kind: SkinKind;
  /** Vật phẩm chứng nhận sở hữu (shop, pass). awaken không có. */
  item?: ItemId;
  /** Gói nạp bán skin (kind shop). */
  product?: string;
  /** Mùa pass có skin ở cấp cuối nhánh trả phí (kind pass), mùa thứ 1 trở đi như pass.json. */
  season?: number;
  /** Kind pass: quà thay khi nhận cấp cuối mà đã có skin rồi (cùng giá trị). */
  passFallback?: Reward;
  /** Màu chủ đạo (viền thẻ, chữ tên). */
  tint: string;
  /** Dải 4 màu tối tới sáng thay màu VFX tuyệt kỹ và Chiêu Thiên Mệnh khi mặc. */
  ultRamp: [string, string, string, string];
}

export interface SkinData {
  /** Tính năng mở Phòng Thay Đồ (cùng màn Tướng). */
  feature: FeatureId;
  /** Khoảng giá VND hợp lệ của gói skin. */
  price: { min: number; max: number };
  skins: SkinDef[];
}

/** Chữ của một skin (text/skins.vi.jsonịch bản điền). */
export interface SkinText {
  name: string;
  /** Danh hiệu ngắn dưới tên khi mặc. */
  title: string;
  /** Mô tả hài một hai câu ở Phòng Thay Đồ. */
  desc: string;
  /** Câu nói khi mặc lần đầu và ở màn mở skin. */
  quote: string;
  /**
   * Câu nói trong trận thay câu gốc khi mặc, cùng loại với barks của tướng (apps/game/src/story/barks.ts). Thiếu loại nào thì dùng
   * câu gốc loại đó.
   */
  barks?: Partial<Record<'enter' | 'ult' | 'kill' | 'hurt' | 'win' | 'lose', string[]>>;
}

export const skinData: Readonly<SkinData> = skinsJson as unknown as SkinData;

const byId = new Map(skinData.skins.map(s => [s.id, s]));

export function skinDef(id: string): SkinDef | undefined {
  return byId.get(id);
}

/** Mọi skin của một tướng theo thứ tự trong skins.json. */
export function skinsOfHero(heroId: string): SkinDef[] {
  return skinData.skins.filter(s => s.heroId === heroId);
}

/** Skin ứng với vật phẩm (skin_<id>), không có thì undefined. */
export function skinOfItem(item: ItemId): SkinDef | undefined {
  return skinData.skins.find(s => s.item === item);
}

const skinText = (skinTextJson as unknown as { skins: Record<string, SkinText> }).skins;

/** Chữ của skin; chưa viết thì tên là id để UI vẫn hiện được. */
export function skinTextOf(id: string): SkinText {
  return skinText[id] ?? { name: id, title: '', desc: '', quote: '' };
}

/** Skin ở cấp cuối nhánh trả phí của mùa pass season (kind pass), không có thì undefined. */
export function passSkinOf(season: number): SkinDef | undefined {
  return skinData.skins.find(s => s.kind === 'pass' && s.season === season);
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Lỗi dữ liệu skin (rỗng là hợp lệ): id trùng, tướng có thật, item có trong items và loại cosmetic (awaken không có item),
 * item không dùng chung hai skin, product kind skin giá trong price, grants đúng 1 vật phẩm item, limit life 1; season nguyên từ 1,
 * mỗi mùa tối đa một skin pass, passFallback hợp lệ; tint, ultRamp màu hex 6 số. Gọi từ validateMonetize.
 */
export function validateSkins(
  products: ProductData, pass: PassData, itemDefs: Readonly<Record<string, Pick<ItemDef, 'type'>>>, heroIds: readonly string[],
  d: SkinData = skinData
): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  const usedItem = new Set<string>();
  const seasons = new Set<number>();
  if (!(d.price.min > 0 && d.price.max >= d.price.min)) errs.push('skins: price hỏng');
  for (const s of d.skins) {
    const tag = `skins ${s.id}`;
    if (seen.has(s.id)) errs.push(`skins: trùng id ${s.id}`);
    seen.add(s.id);
    if (!/^[a-z0-9_]+$/.test(s.id)) errs.push(`${tag}: id chỉ gồm a-z, 0-9, gạch dưới`);
    if (!heroIds.includes(s.heroId)) errs.push(`${tag}: không có tướng ${s.heroId}`);
    if (s.kind !== 'shop' && s.kind !== 'pass' && s.kind !== 'awaken') errs.push(`${tag}: kind hỏng ${String(s.kind)}`);
    if (s.kind === 'awaken') {
      if (s.item || s.product || s.season !== undefined) errs.push(`${tag}: awaken không có item, product, season`);
    } else if (!s.item) {
      errs.push(`${tag}: thiếu item`);
    } else {
      const it = itemDefs[s.item];
      if (!it) errs.push(`${tag}: không có vật phẩm ${s.item}`);
      else if (it.type !== 'cosmetic') errs.push(`${tag}: vật phẩm ${s.item} phải loại cosmetic`);
      if (usedItem.has(s.item)) errs.push(`${tag}: vật phẩm ${s.item} dùng chung skin khác`);
      usedItem.add(s.item);
    }
    if (s.kind === 'shop') {
      const p = s.product ? products.products.find(x => x.id === s.product) : undefined;
      if (!p) errs.push(`${tag}: không có gói ${String(s.product)}`);
      else {
        if (p.kind !== 'skin') errs.push(`${tag}: gói ${p.id} phải kind skin`);
        if (!(p.price >= d.price.min && p.price <= d.price.max)) errs.push(`${tag}: giá ${p.price} ngoài khoảng ${d.price.min} tới ${d.price.max}`);
        if (p.grants.length !== 1 || p.grants[0]!.item !== s.item || p.grants[0]!.qty !== 1) errs.push(`${tag}: gói ${p.id} phải grants đúng 1 ${String(s.item)}`);
        if (!p.limit || p.limit.n !== 1 || p.limit.per !== 'life') errs.push(`${tag}: gói ${p.id} phải limit life 1`);
      }
    } else if (s.product) errs.push(`${tag}: chỉ kind shop có product`);
    if (s.kind === 'pass') {
      if (!(Number.isInteger(s.season) && s.season! >= 1)) errs.push(`${tag}: season hỏng`);
      else if (seasons.has(s.season!)) errs.push(`${tag}: mùa ${s.season} đã có skin pass khác`);
      else seasons.add(s.season!);
      const fb = s.passFallback;
      if (!fb || fb.length === 0 || fb.some(x => !itemDefs[x.item] || !(Number.isInteger(x.qty) && x.qty > 0))) errs.push(`${tag}: passFallback hỏng`);
      if (!(pass.levels >= 1)) errs.push(`${tag}: pass không có cấp`);
    } else if (s.season !== undefined || s.passFallback) errs.push(`${tag}: chỉ kind pass có season, passFallback`);
    if (!HEX.test(s.tint)) errs.push(`${tag}: tint phải màu hex #rrggbb`);
    if (!Array.isArray(s.ultRamp) || s.ultRamp.length !== 4 || s.ultRamp.some(c => !HEX.test(c))) errs.push(`${tag}: ultRamp phải 4 màu hex #rrggbb`);
  }
  for (const p of products.products) {
    if (p.kind === 'skin' && !d.skins.some(s => s.kind === 'shop' && s.product === p.id)) errs.push(`gói ${p.id}: kind skin mà không skin nào bán`);
  }
  return errs;
}
