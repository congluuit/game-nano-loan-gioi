// Lịch Banner Tuần (số liệu ở @nxt/data banners.json khóa weekly). Hàm thuần, dùng chung cho gacha,
// sự kiện tuần (mảnh UR nổi bật của mốc, món), màn Chiêu Mộ (ô "Tuần sau"), admin (xem và đè lịch 10 tuần), server.
// Tuần game: từ đầu ngày game thứ Hai (giờ reset economy.daily, cùng mốc với sự kiện tuần) tới đầu thứ Hai sau, khóa là thứ Hai
// YYYY-MM-DD (weekKey của reducers/progression.ts). Tuần thứ k kể từ weekly.epoch chạy rotation[k % độ dài], trừ khi
// weekly.overrides có khóa tuần đó (admin đè qua live:events, applyLiveEvents chép vào). Trước epoch không có Banner Tuần.
// Ô đè chỉ dùng khi ur là tướng bậc UR và ssr là tướng bậc SSR có trong dữ liệu; ô hỏng (admin gõ nhầm) thì tuần đó chạy theo
// rotation, để banner không đóng cả tuần vì một lỗi nhập. Gacha nối ở reducers/gacha.ts (gachaPull, gachaStatus).
// UR mở theo tuổi máy chủ: máy chủ chưa tới ctx.ext.server.urOpenAt thì Banner Tuần chỉ có SSR tăng tỷ lệ
// LockWeeklyUr: rates.UR về 0, phần đó cộng vào SSR; urRateAt của banner UR 0 luôn 0 nên không ra UR qua pity, và rollRarity
// giữ nguyên pity ur (không đếm). Thiếu ext.server (offline, test cũ) thì không khóa.
import type { BannerDef, WeeklyBannerSlot } from '@nxt/data';
import { gameDayStart } from '@nxt/data';
import type { Ctx, GameContent } from '../ctx';
import { weekKey } from './progression';

const HOUR_MS = 3_600_000;
const WEEK_MS = 7 * 24 * HOUR_MS;
const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Một tuần của Banner Tuần. k là số tuần kể từ epoch; overridden là tuần do admin đè. */
export interface WeeklyBannerWeek extends WeeklyBannerSlot {
  week: string;
  k: number;
  startAt: number;
  endAt: number;
  overridden: boolean;
}

/** Mốc ms bắt đầu tuần game week (thứ Hai YYYY-MM-DD); hỏng thì NaN. Khớp dayStart của reducers/events.ts. */
export function weekStartAt(week: string, content: GameContent): number {
  if (!WEEK_RE.test(week)) return NaN;
  return gameDayStart(week, content.economy.daily);
}

/** Thứ Hai (ngày game) của tuần chứa now. */
export const weekOfNow = (now: number, content: GameContent): string => weekKey(now, content.economy.daily);

/** Thứ Hai cách week n tuần (n âm là lùi). */
export function addWeeks(week: string, n: number): string {
  const d = new Date(`${week}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 7 * n);
  return d.toISOString().slice(0, 10);
}

/** Banner kind weekly của lịch (null khi dữ liệu không có Banner Tuần). */
export function weeklyBannerDef(content: GameContent): BannerDef | null {
  const w = content.gacha.weekly;
  if (!w) return null;
  return content.gacha.banners.find(b => b.id === w.banner && b.kind === 'weekly') ?? null;
}

/** Ô lịch của tuần week (thứ Hai YYYY-MM-DD); null khi không có lịch, tuần hỏng hay trước epoch. */
export function weeklyBannerWeek(week: string, content: GameContent): WeeklyBannerWeek | null {
  const w = content.gacha.weekly;
  if (!w || w.rotation.length === 0 || !WEEK_RE.test(week)) return null;
  const k = Math.round((Date.parse(`${week}T00:00:00Z`) - Date.parse(`${w.epoch}T00:00:00Z`)) / WEEK_MS);
  if (!(k >= 0)) return null;
  const raw = w.overrides?.[week];
  const over = raw && content.sim.heroes[raw.ur]?.rarity === 'UR' && content.sim.heroes[raw.ssr]?.rarity === 'SSR' ? raw : undefined;
  // SSR tăng tỷ lệ đè theo tuần trong dữ liệu (banners.json weekly.ssrWeeks, như weeklyDataSlot của data), admin đè thắng.
  const base = w.rotation[k % w.rotation.length]!;
  const dataSsr = (w as { ssrWeeks?: Record<string, string> }).ssrWeeks?.[week];
  const slot = over ?? (dataSsr && content.sim.heroes[dataSsr]?.rarity === 'SSR' ? { ur: base.ur, ssr: dataSsr } : base);
  const startAt = weekStartAt(week, content);
  return { week, k, startAt, endAt: startAt + WEEK_MS, ur: slot.ur, ssr: slot.ssr, overridden: !!over };
}

/** Tuần Banner Tuần đang chạy tại now; null trước epoch hay khi không có lịch. Không xét start, end của banner (bannerOpen làm). */
export function weeklyBannerAt(now: number, content: GameContent): WeeklyBannerWeek | null {
  return weeklyBannerWeek(weekOfNow(now, content), content);
}

/**
 * Lịch count tuần bắt đầu từ tuần hiện tại (trước epoch thì bắt đầu từ tuần epoch). Mặc định là tuần này cộng announceWeeks tuần
 * công bố trước (ô "Tuần sau"); admin xem 10 tuần thì truyền count 10.
 */
export function weeklyBannerSchedule(now: number, content: GameContent, count?: number): WeeklyBannerWeek[] {
  const w = content.gacha.weekly;
  if (!w) return [];
  const n = count ?? w.announceWeeks + 1;
  const cur = weekOfNow(now, content);
  const first = Date.parse(`${cur}T00:00:00Z`) < Date.parse(`${w.epoch}T00:00:00Z`) ? w.epoch : cur;
  const out: WeeklyBannerWeek[] = [];
  for (let i = 0; i < n; i++) {
    const x = weeklyBannerWeek(addWeeks(first, i), content);
    if (x) out.push(x);
  }
  return out;
}

/** UR nổi bật của tuần week (mốc, món featuredShards của sự kiện tuần); null khi tuần đó không có Banner Tuần. */
export function featuredUrOfWeek(week: string, content: GameContent): string | null {
  return weeklyBannerWeek(week, content)?.ur ?? null;
}

/**
 * Banner cụ thể tại now: banner kind weekly được điền featured (UR nổi bật) và featuredSsr (SSR tăng tỷ lệ) của tuần đang chạy;
 * banner khác trả nguyên. Trước epoch banner weekly trả nguyên (không có tướng nổi bật, gacha từ chối quay).
 */
export function resolveBanner(b: BannerDef, now: number, content: GameContent): BannerDef {
  if (b.kind !== 'weekly') return b;
  const wk = weeklyBannerAt(now, content);
  return wk ? { ...b, featured: wk.ur, featuredSsr: wk.ssr } : b;
}

/** Máy chủ của nhân vật còn khóa UR lúc now (trước ctx.ext.server.urOpenAt). Thiếu ext.server (offline) là không khóa. */
export function serverUrLocked(ctx: Pick<Ctx, 'now' | 'ext'>): boolean {
  const s = ctx.ext?.server;
  return !!s && typeof s.urOpenAt === 'number' && Number.isFinite(s.urOpenAt) && ctx.now < s.urOpenAt;
}

/** Banner Tuần đang khóa UR theo tuổi máy chủ (serverUrLocked). Banner khác thì không. */
export function weeklyUrLocked(b: BannerDef, ctx: Pick<Ctx, 'now' | 'ext'>): boolean {
  return b.kind === 'weekly' && serverUrLocked(ctx);
}

/** Banner Tuần lúc máy chủ còn khóa UR: rates.UR về 0, phần tỷ lệ UR dồn về SSR. Không khóa thì trả nguyên. */
export function lockWeeklyUr(b: BannerDef, ctx: Pick<Ctx, 'now' | 'ext'>): BannerDef {
  if (!weeklyUrLocked(b, ctx)) return b;
  const ur = b.rates.UR ?? 0;
  return { ...b, rates: { ...b.rates, SSR: b.rates.SSR + ur, UR: 0 } };
}
