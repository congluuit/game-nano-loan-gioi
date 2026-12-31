// Gacha: số liệu ở banners.json, file này chỉ ép kiểu và kiểm tra. Logic quay ở @nxt/core reducers/gacha.ts.
import type { Rarity } from '@nxt/sim';
import type { ItemId } from './items';
import type { FeatureId } from './unlocks';
import bannersJson from './banners.json';

/** weekly: Banner Tuần, tướng nổi bật đổi mỗi tuần theo GachaData.weekly (core reducers/weekly.ts). */
export type BannerKind = 'standard' | 'limited' | 'faction' | 'common' | 'weekly';

export interface BannerDef {
  id: string;
  name: string;
  kind: BannerKind;
  /** Tính năng phải mở mới quay được (Banner Tuần mở ở ải 240, unlocks.json weekly_banner). */
  feature?: FeatureId;
  /** Tướng nổi bật (banner giới hạn) và phần của nó trong số SSR ra. */
  featured?: string;
  featuredShare?: number;
  /**
   * SSR tăng tỷ lệ của Banner Tuần (chiếm featuredShare số SSR ra). Banner kind weekly không ghi featured, featuredSsr
   * trong JSON: core resolveBanner điền theo lịch tuần (featured là UR nổi bật, featuredSsr là SSR tăng tỷ lệ).
   */
  featuredSsr?: string;
  /** Nhóm đếm pity, giữ qua mọi banner cùng nhóm; null là không có pity. */
  pityGroup: string | null;
  /**
   * Lần đầu dùng nhóm pityGroup (state chưa có nhóm đó) thì chuyển ssr, sr đang tích ở nhóm này sang, nhóm nguồn về 0
   * (Banner Tuần nhận pity SSR của banner giới hạn cũ). Không ghi là không mang.
   */
  pityFrom?: string;
  /** Xác suất mỗi lượt theo bậc, tổng bằng 1. */
  rates: Record<Rarity, number>;
  /** Bảo đảm SR trở lên mỗi srEvery lượt (lượt thứ srEvery kể từ lần cuối ra SR hoặc SSR). */
  srEvery: number | null;
  /** Bảo đảm SSR ở lượt thứ ssrPity kể từ lần cuối ra SSR. */
  ssrPity: number | null;
  /** Từ lượt thứ softFrom (tính như ssrPity) tỷ lệ SSR cộng softStep mỗi lượt. */
  softFrom: number | null;
  softStep: number;
  /** Bảo đảm UR ở lượt thứ urPity kể từ lần cuối ra UR, đếm theo pityGroup. Không ghi là không có. */
  urPity?: number | null;
  /** Từ lượt thứ urSoftFrom (tính như urPity) tỷ lệ UR cộng urSoftStep mỗi lượt. */
  urSoftFrom?: number | null;
  urSoftStep?: number;
  /** Lượt ở banner này tích điểm Ước Nguyện. */
  wish: boolean;
  /** Giá một lượt: một phù ticket, hoặc gem kim cương (gem10 cho 10 lượt); null là không nhận kim cương. */
  cost: { ticket: ItemId; gem: number | null; gem10: number | null };
  /** Số lượt miễn phí mỗi ngày game (đếm ở daily.counters). */
  freeDaily?: number;
  /** ISO có múi giờ; không có là thường trực. */
  start?: string;
  end?: string;
  /** Câu hài in dưới tỷ lệ. */
  joke: string;
}

/** Một ô lịch Banner Tuần: UR nổi bật và SSR tăng tỷ lệ của tuần đó. */
export interface WeeklyBannerSlot { ur: string; ssr: string }

/**
 * Lịch Banner Tuần. Tuần game thứ k kể từ epoch (thứ Hai, đổi lúc giờ reset economy.daily, cùng mốc với
 * sự kiện tuần) chạy rotation[k % độ dài], trừ khi overrides có khóa tuần đó. Trước epoch không có Banner Tuần.
 */
export interface WeeklyBannerData {
  /** Id banner kind weekly dùng lịch này. */
  banner: string;
  /** Thứ Hai (ngày game YYYY-MM-DD) của tuần chạy rotation[0]. */
  epoch: string;
  rotation: WeeklyBannerSlot[];
  /** Số tuần lịch công bố trước (ô "Tuần sau" ở màn Chiêu Mộ hiện chừng này tuần sau tuần hiện tại). */
  announceWeeks: number;
  /**
   * SSR tăng tỷ lệ đè theo tuần ngay trong dữ liệu (khóa thứ Hai YYYY-MM-DD, giá trị id SSR), UR nổi bật
   * vẫn theo rotation. Dùng cho tướng mới của mùa (tuần ra mắt và một tuần nữa) mà không đổi vòng đã công bố. Đè của admin
   * (overrides) thắng ssrWeeks. Đọc qua weeklyDataSlot.
   */
  ssrWeeks?: Record<string, string>;
  /** Đè lịch theo tuần (khóa là thứ Hai YYYY-MM-DD). Không ghi trong JSON: applyLiveEvents của core chép từ live:events (admin). */
  overrides?: Record<string, WeeklyBannerSlot>;
}

/**
 * Ô lịch Banner Tuần của tuần week (thứ Hai YYYY-MM-DD) theo dữ liệu: rotation[k % độ dài] với SSR đè bởi ssrWeeks, chưa
 * tính đè của admin (overrides). null khi tuần hỏng, trước epoch hay vòng rỗng. Core weeklyBannerWeek dùng hàm này cho phần không
 * có đè của admin.
 */
export function weeklyDataSlot(w: WeeklyBannerData, week: string): WeeklyBannerSlot | null {
  if (w.rotation.length === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(week)) return null;
  const k = Math.round((Date.parse(`${week}T00:00:00Z`) - Date.parse(`${w.epoch}T00:00:00Z`)) / (7 * 86_400_000));
  if (!(k >= 0)) return null;
  const slot = w.rotation[k % w.rotation.length]!;
  const ssr = w.ssrWeeks?.[week];
  return ssr ? { ur: slot.ur, ssr } : slot;
}

/** Banner tân thủ (lý do số ở banners.json rookie.$comment). */
export interface RookieBannerDef {
  /** Banner lấy hồ và tỷ lệ. */
  base: string;
  /** Số tướng mỗi lần quay. */
  count: number;
  /** Giá lần quay đầu (các lần quay lại miễn phí). */
  cost: { item: string; qty: number }[];
  /** Tổng số lần quay tối đa, tính cả lần đầu; lần cuối tự chốt. */
  rolls: number;
  minSsr: number;
  minSr: number;
}

export interface GachaData {
  /** Mảnh riêng khi quay trùng tướng đã có, theo bậc. */
  dupeShards: Record<Rarity, number>;
  historyMax: number;
  /** Mỗi every lượt ở banner wish tích 1 điểm; cost điểm đổi 1 SSR bất kỳ không nằm trong limitedOnly. */
  wish: { every: number; cost: number };
  /** Tướng chỉ ra ở banner giới hạn (không vào pool thường, không đổi Ước Nguyện). */
  limitedOnly: string[];
  /**
   * Luồng người mới: lượt đầu tiên ở banner này (gacha.pulls[banner] bằng 0) chắc ra SSR, chọn đều trong pool.
   * Không ghi là không có bảo đảm.
   */
  firstPull?: { banner: string; pool: string[] };
  /** Banner tân thủ: một lần mỗi tài khoản, quay lại kết quả vài lần rồi chốt. Không ghi là không có. */
  rookie?: RookieBannerDef;
  /** Lịch Banner Tuần. Không ghi là không có Banner Tuần. */
  weekly?: WeeklyBannerData;
  banners: BannerDef[];
}

export const gacha = bannersJson as unknown as GachaData;
export const bannerById: Readonly<Record<string, BannerDef>> = Object.fromEntries(gacha.banners.map(b => [b.id, b]));

/** Bậc và phe của tướng, đủ cho kiểm tra lịch Banner Tuần (HeroDef của content.heroes khớp kiểu này). */
export type BannerHeroInfo = Readonly<Record<string, { rarity: string; faction: string } | undefined>>;

/**
 * Lỗi dữ liệu gacha (rỗng là hợp lệ). heroIds là tướng gacha (heroOrder), itemIds là vật phẩm (itemOrder). heroInfo (content.heroes)
 * có thì kiểm thêm bậc, phe của lịch Banner Tuần (validateWeeklyBanner).
 */
export function validateBanners(g: GachaData, heroIds: readonly string[], itemIds: readonly string[], heroInfo?: BannerHeroInfo): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const id of g.limitedOnly) if (!heroIds.includes(id)) errors.push(`limitedOnly: không có tướng ${id}`);
  for (const b of g.banners) {
    if (ids.has(b.id)) errors.push(`${b.id}: trùng id`);
    ids.add(b.id);
    const sum = b.rates.R + b.rates.SR + b.rates.SSR + (b.rates.UR ?? 0);
    if ((b.urPity != null || b.urSoftFrom != null) && b.pityGroup === null) errors.push(`${b.id}: có pity UR mà không có pityGroup`);
    if (Math.abs(sum - 1) > 1e-9) errors.push(`${b.id}: tổng tỷ lệ ${sum}`);
    if (!itemIds.includes(b.cost.ticket)) errors.push(`${b.id}: không có vật phẩm ${b.cost.ticket}`);
    if (b.kind === 'limited' && (!b.featured || !heroIds.includes(b.featured))) errors.push(`${b.id}: thiếu tướng nổi bật`);
    if (b.ssrPity !== null && b.pityGroup === null) errors.push(`${b.id}: có ssrPity mà không có pityGroup`);
    for (const t of [b.start, b.end]) if (t !== undefined && Number.isNaN(Date.parse(t))) errors.push(`${b.id}: thời gian ${t} sai`);
    if (b.pityFrom !== undefined && (b.pityGroup === null || b.pityFrom === b.pityGroup)) errors.push(`${b.id}: pityFrom ${b.pityFrom} cần pityGroup khác nó`);
  }
  if (g.firstPull) {
    const fp = g.firstPull;
    if (!g.banners.some(b => b.id === fp.banner)) errors.push(`firstPull: không có banner ${fp.banner}`);
    if (fp.pool.length === 0) errors.push('firstPull: pool rỗng');
    for (const id of fp.pool) {
      if (!heroIds.includes(id)) errors.push(`firstPull: không có tướng ${id}`);
      if (g.limitedOnly.includes(id)) errors.push(`firstPull: ${id} chỉ có ở banner giới hạn`);
    }
  }
  if (g.rookie) {
    const r = g.rookie;
    if (!g.banners.some(b => b.id === r.base)) errors.push(`rookie: không có banner ${r.base}`);
    if (!(r.count >= 1 && r.count <= 10) || !(r.rolls >= 1 && r.rolls <= 10)) errors.push('rookie: count, rolls phải từ 1 tới 10');
    if (r.minSsr + r.minSr > r.count) errors.push('rookie: minSsr cộng minSr vượt count');
    if (!r.cost.length || r.cost.some(c => !(c.qty > 0))) errors.push('rookie: cost sai');
  }
  if (g.weekly) errors.push(...validateWeeklyBanner(g, heroIds, heroInfo));
  return errors;
}

/**
 * Lỗi lịch Banner Tuần. heroIds như validateBanners. Banner phải ra UR (rates.UR dương, có urPity).
 * heroInfo (content.heroes) có thì kiểm thêm: ur là bậc UR, ssr là bậc SSR, không hai tuần liền cùng phe UR (tính cả tuần cuối
 * nối về tuần đầu của vòng).
 */
export function validateWeeklyBanner(g: GachaData, heroIds: readonly string[], heroInfo?: BannerHeroInfo): string[] {
  const w = g.weekly;
  if (!w) return [];
  const errors: string[] = [];
  const b = g.banners.find(x => x.id === w.banner);
  if (!b) errors.push(`weekly: không có banner ${w.banner}`);
  else if (b.kind !== 'weekly') errors.push(`weekly: banner ${w.banner} không phải kind weekly`);
  if (b && !((b.rates.UR ?? 0) > 0)) errors.push(`weekly: banner ${w.banner} cần rates.UR dương`);
  if (b && !(typeof b.urPity === 'number' && b.urPity > 0)) errors.push(`weekly: banner ${w.banner} cần urPity`);
  if (b && b.pityGroup === null) errors.push(`weekly: banner ${w.banner} cần pityGroup`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(w.epoch) || new Date(`${w.epoch}T00:00:00Z`).getUTCDay() !== 1) errors.push('weekly.epoch phải là thứ Hai YYYY-MM-DD');
  if (w.rotation.length === 0) errors.push('weekly.rotation rỗng');
  if (!(Number.isInteger(w.announceWeeks) && w.announceWeeks >= 0)) errors.push('weekly.announceWeeks phải nguyên không âm');
  for (const [i, s] of w.rotation.entries()) {
    if (!heroIds.includes(s.ur)) errors.push(`weekly.rotation[${i}]: không có tướng ${s.ur}`);
    if (!heroIds.includes(s.ssr)) errors.push(`weekly.rotation[${i}]: không có tướng ${s.ssr}`);
    if (!heroInfo) continue;
    const ur = heroInfo[s.ur];
    const ssr = heroInfo[s.ssr];
    if (ur && ur.rarity !== 'UR') errors.push(`weekly.rotation[${i}]: ${s.ur} là ${ur.rarity}, cần UR`);
    if (ssr && ssr.rarity !== 'SSR') errors.push(`weekly.rotation[${i}]: ${s.ssr} là ${ssr.rarity}, cần SSR`);
    const n = w.rotation.length;
    const next = w.rotation[(i + 1) % n]!;
    const nf = heroInfo[next.ur]?.faction;
    if (n > 1 && ur && nf === ur.faction) errors.push(`weekly.rotation[${i}] và [${(i + 1) % n}]: hai tuần liền cùng phe ${ur.faction}`);
  }
  // ssrWeeks khóa thứ Hai từ epoch, đúng nhịp tuần, tướng có thật, bậc SSR.
  for (const [week, ssr] of Object.entries(w.ssrWeeks ?? {})) {
    const t = Date.parse(`${week}T00:00:00Z`);
    const offWeek = (t - Date.parse(`${w.epoch}T00:00:00Z`)) % (7 * 86_400_000) !== 0;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || new Date(t).getUTCDay() !== 1 || t < Date.parse(`${w.epoch}T00:00:00Z`) || offWeek) errors.push(`weekly.ssrWeeks ${week}: khóa phải là thứ Hai từ epoch`);
    if (!heroIds.includes(ssr)) errors.push(`weekly.ssrWeeks ${week}: không có tướng ${ssr}`);
    else if (heroInfo && heroInfo[ssr] && heroInfo[ssr]!.rarity !== 'SSR') errors.push(`weekly.ssrWeeks ${week}: ${ssr} là ${heroInfo[ssr]!.rarity}, cần SSR`);
  }
  return errors;
}
