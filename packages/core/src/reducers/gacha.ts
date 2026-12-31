// Gacha: quay theo tỷ lệ banners.json, bảo đảm SR mỗi srEvery lượt, pity SSR có tăng mềm, banner giới hạn
// chia SSR cho tướng nổi bật, trùng ra mảnh, lịch sử, Ước Nguyện. Mọi ngẫu nhiên lấy từ ctx.rng.
// Pity đếm theo pityGroup (state.gacha.pity[nhóm]): ssr là số lượt từ lần cuối ra SSR, sr là số lượt từ lần cuối ra SR
// trở lên. Lượt kế tiếp là lượt thứ n = ssr + 1. Banner pityGroup null không đếm, không pity, không bảo đảm SR.
// Thứ tự một lượt: một rng.next() chọn bậc theo urRateAt rồi ssrRateAt, R ở lượt bảo đảm SR thì nâng lên SR; banner giới hạn
// ra SSR thì thêm một rng.next() chọn tướng nổi bật; cuối cùng rng.int chọn tướng trong pool của bậc.
// UR: banner có rates.UR dương mới ra UR. Pity UR đếm ở trường ur của cùng pity[nhóm] (giữ qua
// mọi banner cùng nhóm, Banner Tuần dùng nhóm riêng), cấu hình bằng urPity, urSoftFrom, urSoftStep (UrPityDef). Ra UR tính là
// ra SSR trở lên nên đặt lại cả ba bộ đếm. Banner rates.UR 0 không đụng tới trường ur, quay y như trước đây.
// Banner Tuần (lịch ở reducers/weekly.ts): banner kind weekly được resolveBanner điền tướng nổi bật của
// tuần game tại ctx.now. UR ra luôn là UR nổi bật (featured, không 50/50); SSR ra thì một rng.next() chọn SSR tăng tỷ lệ
// (featuredSsr, được ra dù nằm trong limitedOnly như Na Tra) với xác suất featuredShare, còn lại lấy đều trong pool SSR thường
// (bỏ limitedOnly). Trước epoch hay trước start banner đóng. Pity nhóm tuan không gắn với tuần nên đổi tướng nổi bật không reset.
// Lịch sử không thêm trường: tuần của một lượt suy ra từ at qua weeklyBannerAt (cùng lịch, cùng overrides).
// Máy chủ còn khóa UR (ctx.ext.server.urOpenAt, lockWeeklyUr ở weekly.ts) thì Banner Tuần quay như banner rates.UR 0
// với SSR cộng phần tỷ lệ UR; gachaStatus trả banner đã khóa (màn Chiêu Mộ hiện đúng tỷ lệ) và urOpenAt để hiện mốc mở.
// Bảo đảm tướng nổi bật: ở banner có SSR nổi bật (giới hạn: featured; Banner Tuần: SSR tăng tỷ lệ
// featuredSsr), SSR ra mà không phải tướng nổi bật thì ghi pity[nhóm].lost = true; SSR kế tiếp ở banner đó cùng nhóm chắc chắn
// là tướng nổi bật (không thêm rng.next()) và xóa lost. Nên tối đa 2 lần trần pity SSR là chắc có tướng nổi bật; tướng nổi bật
// chiếm 1 / (2 - featuredShare) số SSR (giới hạn 0,5 ra khoảng 2/3, Banner Tuần hạ featuredShare xuống 0,3 ra khoảng 59% để
// không dễ hơn quá nhiều mà vẫn có trần cho người cày chay). lost đi theo nhóm pity: ở Banner Tuần trượt tuần này thì lần bảo
// đảm có thể rơi vào SSR tăng tỷ lệ của tuần sau.
// Gộp banner giới hạn cũ (Na Tra hết hạn, Banner Tuần mở 16/11): banner có pityFrom thì lần đầu dùng nhóm pity của nó
// (pity[pityGroup] chưa có) mang ssr, sr của pity[pityFrom] sang và đặt nhóm nguồn về 0 (chuyển, không chép, để một banner giới
// hạn mở lại sau này cùng nhóm không nhận pity hai lần). Người chơi không mất pity SSR đang tích ở banner giới hạn. Không mang ur
// (nhóm limited không có banner UR) và không cần migrate: state không đổi kiểu, việc mang xảy ra trong gachaPull.
// Release.ts: tướng chưa ra mắt lúc ctx.now không vào hồ nào (bannerPools, firstPullPool), không là
// tướng nổi bật (releasedBanner bỏ featured, featuredSsr chưa ra mắt: Banner Tuần quay SSR đều trong hồ thường), không đổi bằng
// Ước Nguyện. gachaStatus trả banner đã lọc nên màn Chiêu Mộ không hiện tướng chưa ra mắt.
import type { Rarity } from '@nxt/sim';
import { mergeReward } from '@nxt/data';
import type { BannerDef, Reward } from '@nxt/data';
import type { ApplyResult, Command, GachaPull } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { freshHero } from '../migrate';
import type { GachaPity, GachaRecord, HeroState, PlayerState } from '../state';
import { heroReleased, unreleasedHeroes } from '../release';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { GEM_ITEM } from './hero';
import { grant, spend } from './items';
import { shardItem } from './progression';
import { fail, ok } from './util';
import { lockWeeklyUr, resolveBanner, weeklyBannerAt, weeklyBannerSchedule, weeklyUrLocked } from './weekly';
import type { WeeklyBannerWeek } from './weekly';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;
type Pay = 'free' | 'ticket' | 'gem';

/** Cấu hình pity UR của một banner: urPity, urSoftFrom, urSoftStep trong BannerDef. */
export type UrPityDef = Pick<BannerDef, 'urPity' | 'urSoftFrom' | 'urSoftStep'>;

/** Giữ tên cũ cho nơi đã dùng: GachaPity đã có ur. */
export type GachaPityUr = GachaPity;

const urDef = (b: BannerDef): UrPityDef => b;
/** Tỷ lệ UR gốc của banner (banner cũ không có khóa UR thì 0). */
const urBase = (b: BannerDef): number => b.rates.UR ?? 0;

const PAY_ORDER: readonly Pay[] = ['free', 'ticket', 'gem'];
const RARITIES: readonly Rarity[] = ['R', 'SR', 'SSR'];

/** Banner đang mở ở thời điểm now (không có start, end là thường trực). */
export function bannerOpen(b: BannerDef, now: number): boolean {
  if (b.start && now < Date.parse(b.start)) return false;
  if (b.end && now >= Date.parse(b.end)) return false;
  return true;
}

/** Khóa đếm lượt miễn phí trong daily.counters. */
export const freeCounterKey = (bannerId: string) => `gacha_free:${bannerId}`;

/**
 * Tỷ lệ SSR ở lượt thứ n kể từ lần cuối ra SSR (n bắt đầu từ 1).
 * Tăng mềm: từ lượt softFrom tỷ lệ là rates.SSR + softStep * (n - softFrom + 1), nghĩa là lượt softFrom đã cộng một bước
 * (dữ liệu hiện tại: lượt 50 là 10%, lượt 59 là 55%). Lượt ssrPity trở đi là 100%. Trần 1.
 */
export function ssrRateAt(b: BannerDef, n: number): number {
  if (b.pityGroup === null) return b.rates.SSR;
  if (b.ssrPity !== null && n >= b.ssrPity) return 1;
  if (b.softFrom !== null && n >= b.softFrom) return Math.min(1, b.rates.SSR + b.softStep * (n - b.softFrom + 1));
  return b.rates.SSR;
}

/**
 * Tỷ lệ UR ở lượt thứ n kể từ lần cuối ra UR (n bắt đầu từ 1), cùng cách tính với ssrRateAt: tăng mềm từ urSoftFrom, chắc chắn
 * từ urPity. Banner rates.UR 0 luôn 0 (không ra UR, bỏ qua cấu hình pity UR).
 */
export function urRateAt(b: BannerDef, n: number): number {
  const base = urBase(b);
  if (base <= 0) return 0;
  if (b.pityGroup === null) return base;
  const c = urDef(b);
  if (c.urPity != null && n >= c.urPity) return 1;
  if (c.urSoftFrom != null && n >= c.urSoftFrom) return Math.min(1, base + (c.urSoftStep ?? 0) * (n - c.urSoftFrom + 1));
  return base;
}

/** Tướng UR nổi bật của banner: featured là tướng UR có trong dữ liệu. UR ra luôn là tướng này (không 50/50). */
function featuredUr(b: BannerDef, content: GameContent): string | null {
  return b.featured && content.sim.heroes[b.featured]?.rarity === 'UR' ? b.featured : null;
}

/**
 * Pity đầu vào của banner b. Nhóm chưa có mà banner có pityFrom (nhóm khác) đang tích dở thì mang ssr, sr của nhóm nguồn sang;
 * from là nhóm nguồn đã mang (gachaPull đặt nhóm đó về 0), null khi không mang.
 */
function startPity(state: PlayerState, b: BannerDef): { p: GachaPityUr; from: string | null } {
  const none = { p: { ssr: 0, sr: 0 }, from: null };
  if (b.pityGroup === null) return none;
  const cur = state.gacha.pity[b.pityGroup];
  if (cur) return { p: cur, from: null };
  const from = b.pityFrom;
  const src = from && from !== b.pityGroup ? state.gacha.pity[from] : undefined;
  if (!from || !src || (src.ssr <= 0 && src.sr <= 0)) return none;
  return { p: { ssr: src.ssr, sr: src.sr }, from };
}

/** Banner Tuần đang có tuần chạy (trước epoch thì không); banner khác luôn đúng. Không xét start, end (bannerOpen làm). */
function weeklyLive(b: BannerDef, ctx: Pick<Ctx, 'now' | 'content'>): boolean {
  return b.kind !== 'weekly' || weeklyBannerAt(ctx.now, ctx.content) !== null;
}

/** Tướng SSR nổi bật chia phần SSR: featured của banner giới hạn, featuredSsr của Banner Tuần; phải là tướng bậc SSR. */
function featuredSsrOf(b: BannerDef, content: GameContent): string | null {
  const id = b.kind === 'limited' ? b.featured : b.kind === 'weekly' ? b.featuredSsr : undefined;
  return id && content.sim.heroes[id]?.rarity === 'SSR' ? id : null;
}

/** Banner áp luật bảo đảm tướng nổi bật sau khi trượt: banner giới hạn và Banner Tuần (SSR tăng tỷ lệ), có nhóm pity. */
export function guaranteeFeatured(b: BannerDef): boolean {
  return (b.kind === 'limited' || b.kind === 'weekly') && b.pityGroup !== null;
}

/** Lượt thứ n kể từ lần cuối ra SR trở lên có được bảo đảm SR không. */
function srGuaranteed(b: BannerDef, n: number): boolean {
  return b.pityGroup !== null && b.srEvery !== null && n >= b.srEvery;
}

/**
 * Banner bỏ tướng nổi bật (featured, featuredSsr) chưa ra mắt lúc now. Banner giới hạn mà tướng nổi bật chưa ra mắt vẫn
 * quay được nhưng không chia phần SSR (giới hạn đúng thì có start trùng ngày ra mắt). Không có gì để bỏ thì trả nguyên.
 */
export function releasedBanner(b: BannerDef, content: GameContent, now: number): BannerDef {
  const dropUr = !!b.featured && !heroReleased(content, b.featured, now);
  const dropSsr = !!b.featuredSsr && !heroReleased(content, b.featuredSsr, now);
  if (!dropUr && !dropSsr) return b;
  const out: BannerDef = { ...b };
  if (dropUr) delete out.featured;
  if (dropSsr) delete out.featuredSsr;
  return out;
}

/** Pool tướng theo bậc của banner: tướng gacha (heroOrder) đã ra mắt lúc now, bỏ limitedOnly; banner phe chỉ lấy phe faction. */
function bannerPools(b: BannerDef, content: GameContent, now: number, faction?: string): Record<Rarity, string[]> {
  const pools: Record<Rarity, string[]> = { R: [], SR: [], SSR: [], UR: [] };
  const limited = new Set(content.gacha.limitedOnly);
  const off = unreleasedHeroes(content, now);
  for (const id of content.heroOrder) {
    const def = content.sim.heroes[id];
    if (!def || limited.has(id) || off.has(id)) continue;
    if (b.kind === 'faction' && def.faction !== faction) continue;
    pools[def.rarity].push(id);
  }
  return pools;
}

/** Lượt miễn phí đã dùng trong ngày game hiện tại (daily.date cũ nghĩa là ngày mới, chưa dùng lượt nào). */
function freeUsed(state: PlayerState, b: BannerDef, ctx: Pick<Ctx, 'now' | 'content'>): number {
  if (state.daily.date !== dayKey(ctx.now, ctx.content.economy.daily)) return 0;
  return state.daily.counters[freeCounterKey(b.id)] ?? 0;
}

function freeLeft(state: PlayerState, b: BannerDef, ctx: Pick<Ctx, 'now' | 'content'>): number {
  return Math.max(0, (b.freeDaily ?? 0) - freeUsed(state, b, ctx));
}

/** Giá count lượt theo cách trả; null là banner không nhận cách này cho count lượt. Lượt miễn phí giá rỗng. */
function payCost(b: BannerDef, count: number, how: Pay): Reward | null {
  if (how === 'free') return count === 1 && (b.freeDaily ?? 0) > 0 ? [] : null;
  if (how === 'ticket') return [{ item: b.cost.ticket, qty: count }];
  const gem = count === 1 ? b.cost.gem : count === 10 ? b.cost.gem10 : null;
  return gem === null ? null : [{ item: GEM_ITEM, qty: gem }];
}

/** Trả được count lượt bằng cách how không (đủ lượt miễn phí, đủ phù, đủ kim cương). */
function canPay(state: PlayerState, b: BannerDef, count: number, how: Pay, ctx: Pick<Ctx, 'now' | 'content'>): boolean {
  const cost = payCost(b, count, how);
  if (!cost) return false;
  if (how === 'free') return freeLeft(state, b, ctx) > 0;
  return cost.every(c => (state.items[c.item] ?? 0) >= c.qty);
}

/** Trạng thái banner cho UI (màn Chiêu Mộ). null khi không có banner. */
export function gachaStatus(state: PlayerState, bannerId: string, ctx: Pick<Ctx, 'now' | 'content' | 'ext'>): GachaStatus | null {
  const raw = ctx.content.gacha.banners.find(b => b.id === bannerId);
  if (!raw) return null;
  // Banner Tuần điền tướng nổi bật của tuần đang chạy (featured UR, featuredSsr). Máy chủ còn khóa UR.
  const resolved = releasedBanner(resolveBanner(raw, ctx.now, ctx.content), ctx.content, ctx.now);
  const urLocked = weeklyUrLocked(resolved, ctx);
  const banner = lockWeeklyUr(resolved, ctx);
  const weekly = banner.kind === 'weekly'
    ? { current: weeklyBannerAt(ctx.now, ctx.content), next: weeklyBannerSchedule(ctx.now, ctx.content).filter(w => w.startAt > ctx.now) }
    : null;
  // Banner có feature (Banner Tuần mở ở ải 240) chưa mở thì lock là nhãn "Mở ở ải X", open false.
  const lock = banner.feature && !isUnlocked(banner.feature, state, ctx.content) ? unlockLabel(banner.feature, ctx.content) : '';
  const open = lock === '' && bannerOpen(banner, ctx.now) && weeklyLive(banner, ctx);
  const group = banner.pityGroup;
  // Banner Tuần chưa quay lần nào hiện sẵn pity SSR mang từ banner giới hạn (pityFrom).
  const p = startPity(state, banner).p;
  const can = (count: number) => open && PAY_ORDER.some(how => canPay(state, banner, count, how, ctx));
  return {
    banner,
    open,
    pity: group !== null ? p.ssr : 0,
    pityMax: group !== null ? banner.ssrPity : null,
    srIn: group !== null && banner.srEvery !== null ? Math.max(1, banner.srEvery - p.sr) : null,
    nextSsrRate: ssrRateAt(banner, p.ssr + 1),
    urPity: group !== null ? p.ur ?? 0 : 0,
    urPityMax: group !== null && urBase(banner) > 0 ? urDef(banner).urPity ?? null : null,
    nextUrRate: urRateAt(banner, (p.ur ?? 0) + 1),
    free: freeLeft(state, banner, ctx),
    tickets: state.items[banner.cost.ticket] ?? 0,
    can1: can(1),
    can10: can(10),
    wish: state.gacha.wish,
    wishPulls: state.gacha.wishPulls,
    firstSsr: firstPullPool(state, banner, ctx.content, ctx.now) !== null,
    weekly,
    lock,
    urOpenAt: urLocked ? ctx.ext!.server!.urOpenAt : 0,
    featuredSure: guaranteeFeatured(banner) && featuredSsrOf(banner, ctx.content) !== null && group !== null && p.lost === true
  };
}

/** Thông tin một banner cho màn Chiêu Mộ (tỷ lệ, pity, giá, lượt miễn phí). */
export interface GachaStatus {
  banner: BannerDef;
  open: boolean;
  /** Lượt đã quay kể từ lần cuối ra SSR, và trần pity (null là không có). */
  pity: number;
  pityMax: number | null;
  /** Lượt còn lại tới bảo đảm SR (null là không có). */
  srIn: number | null;
  /** Tỷ lệ SSR của lượt kế tiếp (đã cộng tăng mềm). */
  nextSsrRate: number;
  /** Lượt kể từ lần cuối ra UR, trần pity UR (null là banner không ra UR hay không có pity UR), tỷ lệ UR lượt kế (0 là không ra). */
  urPity: number;
  urPityMax: number | null;
  nextUrRate: number;
  /** Lượt miễn phí còn trong ngày game hiện tại. */
  free: number;
  /** Số phù đang có, và có đủ trả 1 lượt, 10 lượt bằng phù hoặc kim cương không. */
  tickets: number;
  can1: boolean;
  can10: boolean;
  wish: number;
  wishPulls: number;
  /** Lượt kế tiếp là lượt đầu của luồng người mới, chắc ra SSR (banners.json firstPull). */
  firstSsr: boolean;
  /**
   * Chỉ banner kind weekly (null với banner khác): tuần đang chạy (null trước epoch) và các tuần công bố trước
   * (announceWeeks, cho ô "Tuần sau"). banner ở trên đã điền featured, featuredSsr của tuần đang chạy.
   */
  weekly: { current: WeeklyBannerWeek | null; next: WeeklyBannerWeek[] } | null;
  /** Nhãn khóa tính năng của banner ("Mở ở ải 8-30"), rỗng là đã mở. */
  lock: string;
  /** Banner Tuần đang khóa UR theo tuổi máy chủ thì là mốc (ms) mở UR, 0 là không khóa. */
  urOpenAt: number;
  /** banner giới hạn mà lần SSR trước đã trượt tướng nổi bật, nên SSR kế tiếp chắc chắn là tướng nổi bật. */
  featuredSure: boolean;
}

/** Chọn bậc một lượt theo pity p, trả bậc và pity sau lượt (chưa ghi vào state). */
function rollRarity(b: BannerDef, p: GachaPityUr, ctx: Ctx): { rarity: Rarity; pity: GachaPityUr } {
  const urRate = urRateAt(b, (p.ur ?? 0) + 1);
  // UR lấy trước; SSR lấy phần còn lại (pity SSR cứng cùng lượt pity UR thì UR thắng).
  const ssrRate = Math.min(1 - urRate, ssrRateAt(b, p.ssr + 1));
  // Phần không phải UR, SSR chia cho SR và R theo tỷ lệ gốc, nên tăng mềm chỉ lấy bớt từ hai bậc kia.
  const rest = b.rates.R + b.rates.SR;
  const srRate = rest > 0 ? (1 - urRate - ssrRate) * (b.rates.SR / rest) : 0;
  const r = ctx.rng.next();
  let rarity: Rarity = r < urRate ? 'UR' : r < urRate + ssrRate ? 'SSR' : r < urRate + ssrRate + srRate ? 'SR' : 'R';
  if (rarity === 'R' && srGuaranteed(b, p.sr + 1)) rarity = 'SR';
  const next: GachaPity = rarity === 'UR' || rarity === 'SSR' ? { ssr: 0, sr: 0 }
    : rarity === 'SR' ? { ssr: p.ssr + 1, sr: 0 } : { ssr: p.ssr + 1, sr: p.sr + 1 };
  // Banner ra UR thì đếm ur; banner khác cùng nhóm giữ nguyên ur đang có.
  const base: GachaPityUr = urBase(b) > 0 ? { ...next, ur: rarity === 'UR' ? 0 : (p.ur ?? 0) + 1 }
    : p.ur !== undefined ? { ...next, ur: p.ur } : next;
  // Cờ trượt tướng nổi bật giữ nguyên ở đây; gachaPull đặt hay xóa khi biết tướng ra.
  const pity: GachaPityUr = p.lost ? { ...base, lost: true } : base;
  return { rarity, pity };
}

/**
 * Pool SSR chắc ra của lượt đầu tiên ở banner b (luồng người mới, banners.json firstPull), null khi không áp dụng: banner khác,
 * đã quay banner này rồi, hay pool không còn tướng nào có trong dữ liệu. Có now thì bỏ tướng chưa ra mắt.
 */
export function firstPullPool(state: PlayerState, b: BannerDef, content: GameContent, now?: number): string[] | null {
  const fp = content.gacha.firstPull;
  if (!fp || fp.banner !== b.id || (state.gacha.pulls[b.id] ?? 0) > 0) return null;
  const pool = fp.pool.filter(id => content.sim.heroes[id] && !content.gacha.limitedOnly.includes(id) && (now === undefined || heroReleased(content, id, now)));
  return pool.length ? pool : null;
}

/** Thêm tướng vào heroes nếu chưa có, trùng thì trả số mảnh riêng (chưa cộng vào items). Dùng chung cho gacha và quà đăng nhập. */
export function receiveHero(heroes: Record<string, HeroState>, heroId: string, rarity: Rarity, ctx: Ctx): { isNew: boolean; shards: number } {
  if (heroes[heroId]) return { isNew: false, shards: ctx.content.gacha.dupeShards[rarity] };
  heroes[heroId] = { ...freshHero(heroId), star: ctx.content.progression.starStart[rarity] };
  return { isNew: true, shards: 0 };
}

export function gachaPull(state: PlayerState, cmd: Cmd<'gacha_pull'>, ctx: Ctx): ApplyResult {
  const g = ctx.content.gacha;
  const raw = g.banners.find(x => x.id === cmd.banner);
  if (!raw) return fail(`Không có banner ${cmd.banner}`);
  // Banner Tuần: điền UR nổi bật, SSR tăng tỷ lệ của tuần tại ctx.now (banner khác trả nguyên).
  const b = lockWeeklyUr(releasedBanner(resolveBanner(raw, ctx.now, ctx.content), ctx.content, ctx.now), ctx);
  if (cmd.count !== 1 && cmd.count !== 10) return fail(`Chỉ quay 1 hoặc 10 lượt, nhận ${cmd.count}`);
  if (!isUnlocked('summon', state, ctx.content)) return fail(`Chiêu Mộ ${unlockLabel('summon', ctx.content).toLowerCase()}`);
  if (b.feature && !isUnlocked(b.feature, state, ctx.content)) return fail(`${b.name} ${unlockLabel(b.feature, ctx.content).toLowerCase()}`);
  if (!bannerOpen(b, ctx.now) || !weeklyLive(b, ctx)) return fail(`Banner ${b.name} không mở lúc này`);
  if (cmd.pay !== undefined && !PAY_ORDER.includes(cmd.pay)) return fail(`Cách trả ${cmd.pay} không hợp lệ`);
  if (b.kind === 'faction') {
    if (!cmd.faction) return fail(`Banner ${b.name} cần chọn phe`);
    if (!ctx.content.sim.factions[cmd.faction]) return fail(`Không có phe ${cmd.faction}`);
  }
  const pools = bannerPools(b, ctx.content, ctx.now, cmd.faction);
  for (const r of RARITIES) if (pools[r].length === 0) return fail(`Banner ${b.name} không có tướng ${r} để ra`);
  const urPick = featuredUr(b, ctx.content);
  if (b.kind === 'weekly' && urBase(b) > 0 && !urPick) return fail(`Banner ${b.name} chưa có tướng UR nổi bật tuần này`);
  if (urBase(b) > 0 && !urPick && pools.UR.length === 0) return fail(`Banner ${b.name} không có tướng UR để ra`);
  // Tướng nổi bật chia phần SSR chỉ khi là SSR (banner giới hạn, SSR tăng tỷ lệ của Banner Tuần); tướng nổi bật UR đi đường urPick.
  const featured = featuredSsrOf(b, ctx.content);
  const offFeatured = featured ? pools.SSR.filter(id => id !== featured) : pools.SSR;
  const sure = guaranteeFeatured(b) && featured !== null;

  // Trả tiền trước khi quay: có pay thì chỉ thử cách đó, không thì lần lượt free, ticket, gem.
  const how = cmd.pay !== undefined
    ? (canPay(state, b, cmd.count, cmd.pay, ctx) ? cmd.pay : null)
    : PAY_ORDER.find(h => canPay(state, b, cmd.count, h, ctx)) ?? null;
  if (!how) {
    if (cmd.pay === 'free') return fail(b.freeDaily ? (cmd.count === 1 ? 'Hết lượt miễn phí hôm nay' : 'Lượt miễn phí chỉ quay 1 lượt') : `Banner ${b.name} không có lượt miễn phí`);
    if (cmd.pay === 'gem' && payCost(b, cmd.count, 'gem') === null) return fail(`Banner ${b.name} không nhận kim cương`);
    const need = payCost(b, cmd.count, cmd.pay ?? 'ticket')!;
    return fail(`Không đủ ${need.map(c => `${ctx.content.items[c.item]?.name ?? c.item} (cần ${c.qty}, có ${state.items[c.item] ?? 0})`).join(', ')}`);
  }
  const cost = payCost(b, cmd.count, how)!;
  let s = spend(state, cost, ctx);
  if (!s) return fail('Không trả được lượt quay');
  if (how === 'free') {
    const date = dayKey(ctx.now, ctx.content.economy.daily);
    const counters = state.daily.date === date ? state.daily.counters : {};
    const key = freeCounterKey(b.id);
    s = { ...s, daily: { date, counters: { ...counters, [key]: (counters[key] ?? 0) + 1 } } };
  }

  const heroes = { ...s.heroes };
  const pity = b.pityGroup !== null ? { ...s.gacha.pity } : s.gacha.pity;
  const start = startPity(s, b);
  let p: GachaPityUr = start.p;
  if (start.from !== null) {
    // Chuyển pity SSR từ nhóm nguồn (banner giới hạn cũ) sang: nhóm nguồn về 0, giữ ur nếu có.
    const src = pity[start.from]!;
    pity[start.from] = src.ur !== undefined ? { ssr: 0, sr: 0, ur: src.ur } : { ssr: 0, sr: 0 };
  }
  const pulls: GachaPull[] = [];
  const records: GachaRecord[] = [];
  const first = firstPullPool(state, b, ctx.content, ctx.now);
  for (let i = 0; i < cmd.count; i++) {
    if (i === 0 && first) {
      // Luồng người mới: lượt đầu tiên ở banner firstPull chắc SSR trong pool chọn sẵn, tính như ra SSR thường (reset pity).
      const heroId = first[ctx.rng.int(first.length)]!;
      if (b.pityGroup !== null) p = p.ur !== undefined ? { ssr: 0, sr: 0, ur: p.ur } : { ssr: 0, sr: 0 };
      const got = receiveHero(heroes, heroId, 'SSR', ctx);
      pulls.push({ heroId, rarity: 'SSR', isNew: got.isNew, shards: got.shards, featured: heroId === featured });
      records.push({ at: ctx.now, banner: b.id, heroId, rarity: 'SSR', isNew: got.isNew, shards: got.shards });
      continue;
    }
    const rolled = rollRarity(b, p, ctx);
    if (b.pityGroup !== null) p = rolled.pity;
    const rarity = rolled.rarity;
    let heroId: string;
    if (rarity === 'UR' && urPick) heroId = urPick;
    else if (rarity === 'SSR' && featured && (offFeatured.length === 0 || (sure && p.lost) || ctx.rng.next() < (b.featuredShare ?? 0.5))) heroId = featured;
    else {
      const pool = rarity === 'SSR' ? offFeatured : pools[rarity];
      heroId = pool[ctx.rng.int(pool.length)]!;
    }
    // Bảo đảm tướng nổi bật: ra SSR ở banner giới hạn thì trúng xóa cờ, trượt thì đặt cờ.
    if (sure && rarity === 'SSR' && b.pityGroup !== null) {
      const rest: GachaPityUr = { ...p };
      delete rest.lost;
      p = heroId === featured ? rest : { ...rest, lost: true };
    }
    const got = receiveHero(heroes, heroId, rarity, ctx);
    const isFeatured = rarity === 'UR' ? heroId === urPick : heroId === featured;
    pulls.push({ heroId, rarity, isNew: got.isNew, shards: got.shards, featured: isFeatured });
    records.push({ at: ctx.now, banner: b.id, heroId, rarity, isNew: got.isNew, shards: got.shards });
  }
  if (b.pityGroup !== null) pity[b.pityGroup] = p;

  const reward = mergeReward(pulls.filter(x => x.shards > 0).map(x => ({ item: shardItem(x.heroId), qty: x.shards })));
  const granted = grant({ ...s, heroes }, reward, ctx);
  if (!granted.ok) return fail(granted.error);

  let { wishPulls, wish } = s.gacha;
  if (b.wish) {
    wishPulls += cmd.count;
    wish += Math.floor(wishPulls / g.wish.every);
    wishPulls %= g.wish.every;
  }
  const gacha = {
    pity,
    wishPulls,
    wish,
    pulls: { ...s.gacha.pulls, [b.id]: (s.gacha.pulls[b.id] ?? 0) + cmd.count },
    history: [...s.gacha.history, ...records].slice(-g.historyMax)
  };
  return ok({ ...granted.state, gacha }, { reward, cost, gacha: pulls, meta: { pay: how } });
}

export function claimWish(state: PlayerState, cmd: Cmd<'claim_wish'>, ctx: Ctx): ApplyResult {
  const g = ctx.content.gacha;
  const def = ctx.content.sim.heroes[cmd.heroId];
  if (!def || !ctx.content.heroOrder.includes(cmd.heroId)) return fail(`Không có tướng ${cmd.heroId} trong gacha`);
  // UR không đổi bằng Ước Nguyện: mảnh và tướng UR chỉ từ Banner Tuần và sự kiện.
  if (def.rarity === 'UR') return fail(`Ước Nguyện không đổi được tướng UR (${def.name})`);
  if (def.rarity !== 'SSR') return fail(`Ước Nguyện chỉ đổi tướng SSR, ${def.name} là ${def.rarity}`);
  if (g.limitedOnly.includes(cmd.heroId)) return fail(`${def.name} chỉ ra ở banner giới hạn`);
  if (!heroReleased(ctx.content, cmd.heroId, ctx.now)) return fail(`${def.name} chưa ra mắt`);
  if (state.gacha.wish < g.wish.cost) return fail(`Cần ${g.wish.cost} điểm Ước Nguyện, đang có ${state.gacha.wish}`);
  const heroes = { ...state.heroes };
  const got = receiveHero(heroes, cmd.heroId, 'SSR', ctx);
  const reward: Reward = got.shards > 0 ? [{ item: shardItem(cmd.heroId), qty: got.shards }] : [];
  const granted = grant({ ...state, heroes }, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const gacha = { ...state.gacha, wish: state.gacha.wish - g.wish.cost };
  return ok({ ...granted.state, gacha }, {
    reward, cost: [], gacha: [{ heroId: cmd.heroId, rarity: 'SSR', isNew: got.isNew, shards: got.shards, featured: false }],
    meta: { wish: g.wish.cost }
  });
}

/** Dev: đặt điểm Ước Nguyện và đếm pity SSR, SR, UR của một nhóm (thử tăng mềm, bảo đảm, đổi Ước Nguyện, pity UR). */
export function devSetGacha(state: PlayerState, cmd: Cmd<'dev_set_gacha'>, ctx: Ctx): ApplyResult {
  if (!ctx.dev) return fail('Lệnh dev_set_gacha chỉ chạy ở bản dev');
  const okCount = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0;
  if (cmd.wish !== undefined && !okCount(cmd.wish)) return fail(`Điểm Ước Nguyện ${cmd.wish} không hợp lệ`);
  if (cmd.pity && (!okCount(cmd.pity.ssr) || (cmd.pity.sr !== undefined && !okCount(cmd.pity.sr))
    || (cmd.pity.ur !== undefined && !okCount(cmd.pity.ur)))) return fail('Pity không hợp lệ');
  const gacha = { ...state.gacha, pity: { ...state.gacha.pity } };
  if (cmd.wish !== undefined) gacha.wish = cmd.wish;
  if (cmd.pity) {
    const cur: GachaPityUr | undefined = gacha.pity[cmd.pity.group];
    const next: GachaPityUr = { ssr: cmd.pity.ssr, sr: cmd.pity.sr ?? cur?.sr ?? 0 };
    const ur = cmd.pity.ur ?? cur?.ur;
    if (ur !== undefined) next.ur = ur;
    gacha.pity[cmd.pity.group] = next;
  }
  return ok({ ...state, gacha }, { reward: [], cost: [] });
}
