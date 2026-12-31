// Kiếm tiền và quyền lợi: gói nạp ở products.json, VIP ở vip.json, Pass Mùa ở pass.json, chữ ở
// text/monetize.vi.json. Thanh toán thật gắn ở (RevenueCat) và 27 (web, Zalo); tới lúc đó lệnh grant_product của
// @nxt/core chỉ chạy khi ctx.purchase xác nhận (client dev giả lập). Logic quyền lợi ở @nxt/core reducers/entitlements.ts.
import type { Reward } from './items';
import { items, mergeReward } from './items';
import { validateSkins } from './skins';
import type { FeatureId } from './unlocks';
import productsJson from './products.json';
import vipJson from './vip.json';
import passJson from './pass.json';
import monetizeTextJson from './text/monetize.vi.json';

/** Quyền lợi bền của gói: Thẻ Tháng, Quỹ Trưởng Thành, Pass (thường hay Plus), Bỏ Quảng Cáo. */
export type EntitlementKind = 'monthly_card' | 'growth_fund' | 'pass' | 'pass_plus' | 'no_ads';

/** Kỳ giới hạn lượt mua: ngày, tuần, tháng theo ngày game; season theo mùa pass; life trọn đời. */
export type PurchasePeriod = 'day' | 'week' | 'month' | 'season' | 'life';

export interface ProductDef {
  id: string;
  /**
   * gems: gói kim cương; pack: gói vật phẩm có giới hạn; entitlement: gói quyền lợi; skin: gói trang phục, grants là
   * 1 vật phẩm skin_<id> của skins.json, limit life 1. Màn Nạp chia tab theo kind.
   */
  kind: 'gems' | 'pack' | 'entitlement' | 'skin';
  entitlement?: EntitlementKind;
  /** Giá VND. */
  price: number;
  /** Vật phẩm nhận ngay khi mua. */
  grants: Reward;
  limit?: { n: number; per: PurchasePeriod };
  /** Gói kim cương: lần mua đầu nhân đôi kim cương. */
  firstDouble?: boolean;
  /** Chỉ bán khi tính năng này mở. */
  feature?: FeatureId;
  /**
   * Gói lễ: chỉ bày ở màn Nạp khi một lượt của lễ này (holidays.json id, EventDef.holiday) đang chạy; thanh toán
   * xong muộn vẫn cấp được tới HOLIDAY_SALE_GRACE_MS sau khi lễ hết (core release.ts productReleaseError).
   */
  holiday?: string;
}

export interface ProductData {
  /** Điểm VIP mỗi đồng (0,001 là 1 điểm mỗi 1.000 VND). */
  vipPerVnd: number;
  /**
   * Nạp Đầu chia ba mốc: mốc 1 là hero (đã có thì heroShards mảnh) cộng reward, nhận ngay khi tổng nạp từ minPrice;
   * days[i] là mốc đăng nhập ngày i + 2 (ngày game tính từ ngày nhận mốc 1): heroShards mảnh của chính hero cộng reward.
   */
  firstTopup: { minPrice: number; hero: string; heroShards: number; reward: Reward; days: { heroShards: number; reward: Reward }[] };
  monthlyCard: { days: number; gemDaily: number; idleHours: number; quickExtra: number };
  growthFund: { milestones: { stage: number; reward: Reward }[] };
  products: ProductDef[];
}

export interface VipPerks {
  speed2?: boolean;
  speed3?: boolean;
  skip?: boolean;
  idleHours?: number;
  quickExtra?: number;
}

export interface VipLevelDef { level: number; exp: number; perks: VipPerks; reward: Reward }

export interface VipData {
  /** Mốc ải mở tốc độ khi chưa đủ VIP (x2, x3); bỏ qua trận mở khi đã thắng trận đó một lần. */
  gate: { speed2Stage: number; speed3Stage: number };
  levels: VipLevelDef[];
}

export interface PassData {
  feature: FeatureId;
  /** Mốc bắt đầu mùa 1, ISO có múi giờ. */
  epoch: string;
  seasonDays: number;
  levels: number;
  expPerLevel: number;
  /** Pass+ nhảy ngay số cấp này. */
  plusLevels: number;
  /** Thưởng cấp 1 tới levels; ở ô theo chủ đề (themed) là bản dự phòng cùng giá trị, dùng khi chủ đề không có tướng. */
  free: Reward[];
  premium: Reward[];
  /** Ô đổi theo chủ đề mùa (season.json heroes), thay ô gốc cùng track, level. */
  themed?: PassThemedSlot[];
}

export type PassTrack = 'free' | 'premium';

/** Ô Pass theo chủ đề: reward cố định cộng shards mảnh riêng của một tướng SSR phe chủ đề (core chọn tướng). */
export interface PassThemedSlot {
  track: PassTrack;
  level: number;
  reward: Reward;
  shards: number;
  /** Ô "chọn 1 trong 3 tướng" (giao diện hiện ba tướng; chưa có lệnh chọn nên core tự chọn). */
  pick?: boolean;
}

export const productData = productsJson as unknown as ProductData;
export const vipData = vipJson as unknown as VipData;
export const passData = passJson as unknown as PassData;

export function productById(id: string, d: ProductData = productData): ProductDef | undefined {
  return d.products.find(p => p.id === id);
}

/** Cấp VIP ứng với điểm exp (0 là chưa VIP). */
export function vipLevelOf(exp: number, d: VipData = vipData): number {
  let lv = 0;
  for (const l of d.levels) if (exp >= l.exp) lv = l.level;
  return lv;
}

/** Quyền lợi cộng dồn tới cấp VIP level: cờ bật nếu mốc nào bật, số cộng lại. */
export function vipPerksOf(level: number, d: VipData = vipData): Required<VipPerks> {
  const out: Required<VipPerks> = { speed2: false, speed3: false, skip: false, idleHours: 0, quickExtra: 0 };
  for (const l of d.levels) {
    if (l.level > level) continue;
    out.speed2 ||= !!l.perks.speed2;
    out.speed3 ||= !!l.perks.speed3;
    out.skip ||= !!l.perks.skip;
    out.idleHours += l.perks.idleHours ?? 0;
    out.quickExtra += l.perks.quickExtra ?? 0;
  }
  return out;
}

const DAY_MS = 24 * 3600 * 1000;

/** Mùa pass tại now (1 trở đi; 0 là trước mùa 1). */
export function passSeasonAt(now: number, d: PassData = passData): number {
  const t = now - Date.parse(d.epoch);
  return t < 0 ? 0 : Math.floor(t / (d.seasonDays * DAY_MS)) + 1;
}

/** Mốc bắt đầu và kết thúc (ms) của mùa season. */
export function passSeasonRange(season: number, d: PassData = passData): { start: number; end: number } {
  const start = Date.parse(d.epoch) + (season - 1) * d.seasonDays * DAY_MS;
  return { start, end: start + d.seasonDays * DAY_MS };
}

/** Ô theo chủ đề ở track, level (undefined là ô thường). */
export function passThemedSlot(track: PassTrack, level: number, d: PassData = passData): PassThemedSlot | undefined {
  return d.themed?.find(s => s.track === track && s.level === level);
}

/**
 * Thưởng ô track, level: ô theo chủ đề có shardItem (mảnh riêng của tướng đã chọn) thì là reward cộng shards mảnh đó, không có
 * shardItem (chủ đề không có tướng) hay ô thường thì là ô gốc trong free, premium.
 */
export function passSlotReward(track: PassTrack, level: number, shardItem: string | null, d: PassData = passData): Reward {
  const slot = passThemedSlot(track, level, d);
  if (slot && shardItem) return mergeReward([...slot.reward, ...(slot.shards > 0 ? [{ item: shardItem, qty: slot.shards }] : [])]);
  return d[track][level - 1] ?? [];
}

/** Cấp pass ứng với điểm exp (0 tới levels). */
export function passLevelOf(exp: number, d: PassData = passData): number {
  return Math.min(d.levels, Math.floor(Math.max(0, exp) / d.expPerLevel));
}

export interface MonetizeText {
  topup: { title: string; intro: string; buy: string; bought: string; limit: Record<PurchasePeriod, string>; firstDouble: string; fake: string };
  /** tiers: tên ba cuộn quà theo mốc; value: dòng trị giá thật, {n} là kim cương quy đổi. */
  firstTopup: { title: string; desc: string; claim: string; tiers: string[]; value: string };
  monthlyCard: { title: string; desc: string; daily: string; left: string };
  growthFund: { title: string; desc: string; at: string };
  pass: { title: string; intro: string; free: string; premium: string; buy: string; plus: string; level: string; claimAll: string; endsIn: string };
  noAds: { title: string; desc: string };
  vip: { title: string; intro: string; level: string; next: string; perks: Record<keyof VipPerks, string>; lines: string[] };
  /** Mô tả hài từng gói theo id sản phẩm. */
  products: Record<string, { name: string; desc: string }>;
  /** Lý do khóa tốc độ và Bỏ qua ở màn trận. */
  gate: { speed2: string; speed3: string; skip: string };
}

const monetizeText = monetizeTextJson as unknown as MonetizeText;

export function monetizeTextOf(): MonetizeText {
  return monetizeText;
}

/** Lỗi dữ liệu gói nạp, VIP, pass (rỗng là hợp lệ). */
export function validateMonetize(p: ProductData, v: VipData, pass: PassData, itemIds: readonly string[], heroIds: readonly string[]): string[] {
  const errs: string[] = [];
  const badReward = (r: Reward) => r.some(x => !itemIds.includes(x.item) || !(x.qty > 0));
  const ids = new Set<string>();
  for (const x of p.products) {
    if (ids.has(x.id)) errs.push(`trùng gói ${x.id}`);
    ids.add(x.id);
    if (!(x.price > 0)) errs.push(`${x.id}: giá phải dương`);
    if (badReward(x.grants)) errs.push(`${x.id}: grants hỏng`);
    if (x.kind === 'entitlement' && !x.entitlement) errs.push(`${x.id}: gói quyền lợi thiếu entitlement`);
    if (x.limit && !(x.limit.n >= 1)) errs.push(`${x.id}: limit.n phải từ 1`);
    if (!monetizeText.products[x.id]) errs.push(`${x.id}: thiếu chữ trong text/monetize.vi.json`);
  }
  if (!heroIds.includes(p.firstTopup.hero)) errs.push(`firstTopup: không có tướng ${p.firstTopup.hero}`);
  if (badReward(p.firstTopup.reward)) errs.push('firstTopup.reward hỏng');
  if (p.firstTopup.days.length !== 2) errs.push('firstTopup.days phải có đúng 2 mốc (ngày 2, ngày 3)');
  p.firstTopup.days.forEach((d, i) => {
    if (!(d.heroShards >= 0) || badReward(d.reward) || (d.heroShards === 0 && d.reward.length === 0)) errs.push(`firstTopup.days[${i}] hỏng`);
  });
  if (monetizeText.firstTopup.tiers.length !== p.firstTopup.days.length + 1) errs.push('text firstTopup.tiers phải đủ tên mỗi mốc');
  if (!(p.monthlyCard.days > 0 && p.monthlyCard.gemDaily >= 0)) errs.push('monthlyCard hỏng');
  let last = 0;
  for (const m of p.growthFund.milestones) {
    if (!(m.stage > last)) errs.push(`growthFund: mốc ${m.stage} phải tăng dần`);
    last = m.stage;
    if (m.reward.length === 0 || badReward(m.reward)) errs.push(`growthFund: mốc ${m.stage} thưởng hỏng`);
  }
  let lastExp = 0;
  for (const [i, l] of v.levels.entries()) {
    if (l.level !== i + 1) errs.push(`vip: cấp ${l.level} phải là ${i + 1}`);
    if (!(l.exp > lastExp)) errs.push(`vip: cấp ${l.level} exp phải tăng dần`);
    lastExp = l.exp;
    if (badReward(l.reward)) errs.push(`vip: cấp ${l.level} thưởng hỏng`);
  }
  if (!(v.gate.speed2Stage >= 0 && v.gate.speed3Stage >= v.gate.speed2Stage)) errs.push('vip.gate hỏng');
  if (pass.free.length !== pass.levels || pass.premium.length !== pass.levels) errs.push('pass: free, premium phải đủ levels phần tử');
  for (const [i, r] of [...pass.free, ...pass.premium].entries()) if (badReward(r)) errs.push(`pass: thưởng thứ ${i} hỏng`);
  if (!(pass.seasonDays > 0 && pass.expPerLevel > 0 && pass.plusLevels >= 0 && pass.plusLevels <= pass.levels)) errs.push('pass: số hỏng');
  if (Number.isNaN(Date.parse(pass.epoch))) errs.push('pass.epoch hỏng');
  const slots = new Set<string>();
  for (const s of pass.themed ?? []) {
    const key = `${s.track}:${s.level}`;
    if (s.track !== 'free' && s.track !== 'premium') errs.push(`pass.themed: track hỏng ${String(s.track)}`);
    if (!(Number.isInteger(s.level) && s.level >= 1 && s.level <= pass.levels)) errs.push(`pass.themed ${key}: cấp hỏng`);
    if (slots.has(key)) errs.push(`pass.themed: trùng ô ${key}`);
    slots.add(key);
    if (!(Number.isInteger(s.shards) && s.shards > 0)) errs.push(`pass.themed ${key}: shards phải nguyên dương`);
    if (badReward(s.reward)) errs.push(`pass.themed ${key}: reward hỏng`);
  }
  // Trang phục (gói kind skin, skin cuối pass).
  errs.push(...validateSkins(p, pass, items, heroIds));
  return errs;
}
