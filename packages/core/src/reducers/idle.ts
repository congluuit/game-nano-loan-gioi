// Treo máy v2: claim_idle nhận từ idle.lastClaimAt tới ctx.now, quick_idle nhận ngay vài giờ bằng
// kim cương, dev_skip_time lùi mốc để thử. Số liệu ở content.idle (idle.json), tra theo ải cao nhất đã qua (idleRate của @nxt/data):
//   - vàng, kinh nghiệm mỗi phút nội suy trong chương, lấy phần nguyên của phút × tỷ lệ (không gọi rng);
//   - trang bị khi campaign.cleared >= equip.fromStage, bậc theo trọng số tiers của chương, phẩm theo drops.rarityWeights.idle;
//   - Đá Cường Hóa theo stonesPerMinute, Đá Đột Phá theo breakStones (từ chương 2);
//   - trần theo capHours của chương (12 giờ, 24 giờ từ chương 5).
// Số món, số đá ra tất định gọn: kỳ vọng = phút × tỷ lệ, lấy phần nguyên, phần lẻ thêm 1 với một lượt rng.chance(phần lẻ).
// Thứ tự gọi rng cố định, giữ nguyên tiền tố: chance cho số món, rồi mỗi món (bậc một lần rng.next, rồi rollEquip),
// rồi chance cho Đá Cường Hóa; thêm chance cho Đá Đột Phá ở cuối. Không có gì để rơi thì không gọi rng.
// Quảng cáo nhân đôi (ad: true): mọi số lượng nhân idle.ad.mult sau khi quay (số món cũng nhân, mỗi món quay riêng),
// phần phân rã của món tràn kho không nhân thêm. Kho đầy: món tràn đổi ra dismantleValue cộng vào reward, meta.overflow là số món tràn.
// Quyền lợi (reducers/entitlements.ts): trần cộng idleBonusHours (Thẻ Tháng còn hạn, VIP); lượt nhận nhanh thêm
// quickExtraOf lượt, giá như lượt cuối bảng idle.quick.gem; Bỏ Quảng Cáo (entitlements.noAds) làm claim_idle luôn nhân idle.ad.mult,
// không cần ctx.ad, không tốn lượt quảng cáo. Sự kiện tăng rơi (eventDropMult 'idle_equip') nhân số món sau khi quay: phần lẻ thêm
// một lượt rng.chance, hệ số nguyên thì không gọi thêm rng.
import type { IdleRate, Reward } from '@nxt/data';
import { idleChapter, idleRate, mergeReward } from '@nxt/data';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { rollEquip } from '../equipment/generate';
import { releasedMaxStage } from '../release';
import type { EquipState, PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dormIdleGold, dormQuickGold } from '../features/dorm';
import { fortuneQuick } from '../features/fortune';
import { dayKey } from './daily';
import { idleBonusHours, quickExtraOf } from './entitlements';
import { addEquips, dismantleValue, ENHANCE_STONE_ITEM } from './equipment';
import { eventDropMult } from './events';
import { grant, spend } from './items';
import { fail, ok } from './util';

export const GOLD_ITEM = 'vang';
const EXP_ITEM = 'kinhnghiem';
const BREAK_STONE_ITEM = 'da_dotpha';
const GEM_ITEM = 'kimcuong';
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** Khóa đếm trong daily.counters: số lần nhận nhanh, số lần quảng cáo nhân đôi trong ngày game (reset 05:00). */
export const IDLE_QUICK_COUNTER = 'idle_quick';
export const IDLE_AD_COUNTER = 'idle_ad';

/** Xem trước rương treo máy cho màn Nhà (UI không tự tính). */
export interface IdlePreview {
  /** Thời gian đã tính (đã cắt trần), trần hiện tại theo chương, đã đầy chưa. */
  elapsedMs: number;
  capMs: number;
  full: boolean;
  /** Thưởng nếu nhận bây giờ: vàng, kinh nghiệm, đá theo kỳ vọng làm tròn xuống (trang bị không tính, xem equipExpected). */
  reward: Reward;
  /** Thưởng mỗi phút ở ải hiện tại (số lẻ giữ nguyên để hiện "0,05 đá mỗi phút"). */
  perMinute: Reward;
  /** Số món trang bị kỳ vọng nếu nhận bây giờ (0 khi chưa tới ải rơi). */
  equipExpected: number;
  /**
   * Nhận nhanh: số giờ, lượt còn, tổng lượt trong ngày, giá lượt kế (null là hết lượt), đã mở chưa (isUnlocked 'idle_quick'),
   * thưởng kỳ vọng của một lần (làm tròn xuống như reward) và số món kỳ vọng.
   */
  quick: { hours: number; left: number; max: number; gem: number | null; unlocked: boolean; reward: Reward; equipExpected: number; cozyGold: number };
  /** Quảng cáo nhân đôi: lượt còn, tổng lượt trong ngày, hệ số nhân, đã mở chưa (isUnlocked 'idle_ad'). */
  ad: { left: number; max: number; mult: number; unlocked: boolean };
  /** Vàng Khu Tập Thể cộng thêm khi nhận bây giờ (Tiện Nghi, features/dorm.ts), chưa nằm trong reward, đã nhân sẵn khi autoDouble. */
  cozyGold: number;
  /** Có Bỏ Quảng Cáo: claim_idle tự nhân ad.mult (reward, equipExpected ở trên đã nhân sẵn), UI ẩn nút quảng cáo. */
  autoDouble: boolean;
}

/** Tỷ lệ mỗi phút ở ải cao nhất đã qua. */
/**
 * Ải tính treo máy lúc now: ải cao nhất đã qua, không vượt ải cuối các chương đã mở (release.ts; admin dời ngày mở chương về
 * sau thì ải đã qua trong chương đó không tính).
 */
function idleStage(state: PlayerState, now: number, content: GameContent): number {
  return Math.min(state.campaign.cleared, releasedMaxStage(content, now));
}

function rateOf(state: PlayerState, now: number, content: GameContent): IdleRate {
  const s = idleStage(state, now, content);
  return idleRate(s, content.stageChapter(s), content.campaign.stagesPerChapter, content.idle);
}

/** Trần treo máy (ms) theo chương của ải cao nhất đã qua, cộng giờ của Thẻ Tháng còn hạn và VIP. */
export function idleCapMs(state: PlayerState, now: number, content: GameContent): number {
  return (rateOf(state, now, content).capHours + idleBonusHours(state, now, content)) * HOUR_MS;
}

/** Số lượt nhận nhanh miễn phí mỗi ngày (idle.quick.free), dùng trước các lượt trả kim cương. */
const quickFree = (content: GameContent) => Math.max(0, content.idle.quick.free ?? 0);

/** Số lượt nhận nhanh mỗi ngày: lượt miễn phí, bảng idle.quick.gem, cộng lượt thêm của quyền lợi và Lộc Ngày (features/fortune.ts). */
function quickMax(state: PlayerState, now: number, content: GameContent): number {
  return quickFree(content) + content.idle.quick.gem.length + quickExtraOf(state, now, content) + fortuneQuick(state, 0, now, content).extra;
}

/**
 * Giá lượt nhận nhanh thứ used (0-based) trong ngày: các lượt miễn phí giá 0, sau đó theo bảng gem; lượt thêm giá như lượt cuối
 * bảng; hết lượt là undefined.
 */
function quickPrice(state: PlayerState, used: number, now: number, content: GameContent): number | undefined {
  const gem = content.idle.quick.gem;
  if (used >= quickMax(state, now, content)) return undefined;
  const free = quickFree(content);
  const loc = fortuneQuick(state, used, now, content);
  if (loc.free || loc.used < free) return 0;
  return gem[Math.min(loc.used - free, gem.length - 1)];
}

/** Số lần đã dùng khóa key trong ngày game của now (daily.date khác ngày thì coi như 0, chờ daily_reset). */
function usedToday(state: PlayerState, key: string, now: number, content: GameContent): number {
  return state.daily.date === dayKey(now, content.economy.daily) ? (state.daily.counters[key] ?? 0) : 0;
}

function bumpToday(state: PlayerState, key: string, ctx: Ctx): PlayerState {
  const date = dayKey(ctx.now, ctx.content.economy.daily);
  const counters = state.daily.date === date ? state.daily.counters : {};
  return { ...state, daily: { date, counters: { ...counters, [key]: (counters[key] ?? 0) + 1 } } };
}

/** Phần chắc chắn có (không gọi rng): vàng, kinh nghiệm lấy phần nguyên; đá theo kỳ vọng làm tròn xuống (dùng cho xem trước). */
function expectedReward(rate: IdleRate, minutes: number): Reward {
  return [
    { item: GOLD_ITEM, qty: Math.floor(minutes * rate.gold) },
    { item: EXP_ITEM, qty: Math.floor(minutes * rate.exp) },
    { item: ENHANCE_STONE_ITEM, qty: Math.floor(minutes * rate.stones) },
    { item: BREAK_STONE_ITEM, qty: Math.floor(minutes * rate.breakStones) }
  ].filter(x => x.qty > 0);
}

function equipExpectedOf(state: PlayerState, minutes: number, now: number, content: GameContent): number {
  const e = content.idle.equip;
  return state.campaign.cleared >= e.fromStage ? Math.min(e.maxPerClaim, minutes * e.perMinute) * eventDropMult(now, 'idle_equip', content) : 0;
}

/** Hệ số nhân của claim_idle không quảng cáo: Bỏ Quảng Cáo thì idle.ad.mult, không thì 1. */
function autoMult(state: PlayerState, content: GameContent): number {
  return state.entitlements.noAds ? content.idle.ad.mult : 1;
}

/** Xem trước treo máy ở thời điểm now theo idle.json (cùng công thức với claim_idle, phần ngẫu nhiên lấy kỳ vọng làm tròn xuống). */
export function idlePreview(state: PlayerState, now: number, content: GameContent): IdlePreview {
  const rate = rateOf(state, now, content);
  const capMs = idleCapMs(state, now, content);
  const elapsedMs = Math.max(0, Math.min(capMs, now - state.idle.lastClaimAt));
  const minutes = elapsedMs / MINUTE_MS;
  const idle = content.idle;
  const quickUsed = usedToday(state, IDLE_QUICK_COUNTER, now, content);
  const adUsed = usedToday(state, IDLE_AD_COUNTER, now, content);
  const quickMinutes = idle.quick.hours * 60;
  const quickTotal = quickMax(state, now, content);
  const mult = autoMult(state, content);
  return {
    elapsedMs,
    capMs,
    full: elapsedMs >= capMs,
    reward: expectedReward(rate, minutes).map(x => ({ item: x.item, qty: x.qty * mult })),
    perMinute: [
      { item: GOLD_ITEM, qty: rate.gold },
      { item: EXP_ITEM, qty: rate.exp },
      { item: ENHANCE_STONE_ITEM, qty: rate.stones },
      { item: BREAK_STONE_ITEM, qty: rate.breakStones }
    ].filter(x => x.qty > 0),
    equipExpected: equipExpectedOf(state, minutes, now, content) * mult,
    quick: {
      hours: idle.quick.hours,
      left: Math.max(0, quickTotal - quickUsed),
      max: quickTotal,
      gem: quickPrice(state, quickUsed, now, content) ?? null,
      unlocked: isUnlocked('idle_quick', state, content),
      reward: expectedReward(rate, quickMinutes),
      equipExpected: equipExpectedOf(state, quickMinutes, now, content),
      cozyGold: dormQuickGold(state, Math.floor(quickMinutes * rate.gold))
    },
    cozyGold: dormIdleGold(state, Math.floor(minutes * rate.gold), now, capMs) * mult,
    ad: { left: Math.max(0, idle.ad.perDay - adUsed), max: idle.ad.perDay, mult: idle.ad.mult, unlocked: isUnlocked('idle_ad', state, content) },
    autoDouble: state.entitlements.noAds
  };
}

/** Phần nguyên của kỳ vọng, cộng 1 với xác suất phần lẻ (chỉ gọi rng khi phần lẻ dương). */
function rollCount(expected: number, rng: Ctx['rng']): number {
  if (!(expected > 0)) return 0;
  const whole = Math.floor(expected);
  const frac = expected - whole;
  return whole + (frac > 0 && rng.chance(frac) ? 1 : 0);
}

/** Bậc theo trọng số, khóa duyệt theo bậc tăng dần để không phụ thuộc thứ tự khóa JSON; một lần rng.next(). */
function rollTier(weights: Record<string, number>, rng: Ctx['rng']): number {
  const rows = Object.entries(weights)
    .map(([k, w]) => [Number(k), Math.max(0, w)] as const)
    .filter(([, w]) => w > 0)
    .sort((a, b) => a[0] - b[0]);
  if (rows.length === 0) throw new Error('Bảng bậc rơi treo máy rỗng');
  const total = rows.reduce((a, [, w]) => a + w, 0);
  let x = rng.next() * total;
  for (const [tier, w] of rows) {
    if (x < w) return tier;
    x -= w;
  }
  return rows[rows.length - 1]![0];
}

/** Quay thưởng của minutes phút ở ải hiện tại, mọi số lượng nhân mult. Thứ tự gọi rng như ghi ở đầu file. */
function rollLoot(state: PlayerState, minutes: number, mult: number, ctx: Ctx): { reward: Reward; drops: EquipState[] } {
  const rate = rateOf(state, ctx.now, ctx.content);
  const idle = ctx.content.idle;
  const reward: Reward = [
    { item: GOLD_ITEM, qty: Math.floor(minutes * rate.gold) * mult },
    { item: EXP_ITEM, qty: Math.floor(minutes * rate.exp) * mult }
  ];
  const drops: EquipState[] = [];
  if (state.campaign.cleared >= idle.equip.fromStage) {
    const tiers = idleChapter(ctx.content.stageChapter(idleStage(state, ctx.now, ctx.content)), idle).tiers;
    const base = Math.min(idle.equip.maxPerClaim, rollCount(minutes * idle.equip.perMinute, ctx.rng));
    const count = rollCount(base * eventDropMult(ctx.now, 'idle_equip', ctx.content), ctx.rng) * mult;
    for (let i = 0; i < count; i++) drops.push(rollEquip({ tier: rollTier(tiers, ctx.rng), source: 'idle' }, ctx));
  }
  reward.push({ item: ENHANCE_STONE_ITEM, qty: rollCount(minutes * rate.stones, ctx.rng) * mult });
  reward.push({ item: BREAK_STONE_ITEM, qty: rollCount(minutes * rate.breakStones, ctx.rng) * mult });
  return { reward: reward.filter(x => x.qty > 0), drops };
}

/** Cất món vào kho (tràn thì phân rã) rồi cộng vật phẩm. */
function applyLoot(state: PlayerState, loot: { reward: Reward; drops: EquipState[] }, ctx: Ctx) {
  const reward = [...loot.reward];
  let base = state;
  let ids: string[] = [];
  let overflow = 0;
  if (loot.drops.length > 0) {
    const added = addEquips(state, loot.drops);
    base = added.state;
    ids = added.ids;
    overflow = added.overflow.length;
    for (const eq of added.overflow) reward.push(...dismantleValue(eq, ctx.content.equipment));
  }
  const granted = grant(base, reward, ctx);
  if (!granted.ok) return granted;
  return { ok: true as const, state: granted.state, reward: mergeReward(reward), ids, overflow };
}

export function claimIdle(state: PlayerState, cmd: Extract<Command, { kind: 'claim_idle' }>, ctx: Ctx) {
  if (cmd.ad !== undefined && typeof cmd.ad !== 'boolean') return fail('claim_idle: ad phải là đúng hoặc sai');
  const idle = ctx.content.idle;
  // Bỏ Quảng Cáo: luôn nhân đôi, không xem quảng cáo, không tốn lượt (ad: true cũng đi đường này).
  const auto = state.entitlements.noAds;
  const watch = !!cmd.ad && !auto;
  if (watch) {
    if (!isUnlocked('idle_ad', state, ctx.content)) return fail(`Quảng cáo nhân đôi ${unlockLabel('idle_ad', ctx.content).toLowerCase()}`);
    if (usedToday(state, IDLE_AD_COUNTER, ctx.now, ctx.content) >= idle.ad.perDay) return fail('Hết lượt quảng cáo nhân đôi hôm nay');
    if (!ctx.ad?.('idle_double')) return fail('Chưa xem xong quảng cáo');
  }
  const capMs = idleCapMs(state, ctx.now, ctx.content);
  const elapsedMs = Math.max(0, Math.min(capMs, ctx.now - state.idle.lastClaimAt));
  const mult = watch ? idle.ad.mult : autoMult(state, ctx.content);
  const loot = rollLoot(state, elapsedMs / MINUTE_MS, mult, ctx);
  if (watch && loot.reward.length === 0 && loot.drops.length === 0) return fail('Rương trống, chưa có gì để nhân đôi');

  const applied = applyLoot(state, loot, ctx);
  if (!applied.ok) return fail(applied.error);
  let next: PlayerState = { ...applied.state, idle: { ...applied.state.idle, lastClaimAt: ctx.now } };
  if (watch) next = bumpToday(next, IDLE_AD_COUNTER, ctx);
  const meta = { elapsedMs, full: elapsedMs >= capMs, mult, auto, ...(loot.drops.length > 0 ? { overflow: applied.overflow } : {}) };
  return ok(next, { reward: applied.reward, cost: [], ...(applied.ids.length > 0 ? { equips: applied.ids } : {}), meta });
}

/**
 * Nhận nhanh idle.quick.hours giờ thưởng theo ải hiện tại bằng kim cương, giá theo lần trong ngày (lượt thêm của quyền lợi giá như
 * lượt cuối bảng). Không nhân đôi kể cả có Bỏ Quảng Cáo. Không đổi lastClaimAt.
 */
export function quickIdle(state: PlayerState, _cmd: Extract<Command, { kind: 'quick_idle' }>, ctx: Ctx) {
  if (!isUnlocked('idle_quick', state, ctx.content)) return fail(`Nhận nhanh ${unlockLabel('idle_quick', ctx.content).toLowerCase()}`);
  const idle = ctx.content.idle;
  const used = usedToday(state, IDLE_QUICK_COUNTER, ctx.now, ctx.content);
  const gem = quickPrice(state, used, ctx.now, ctx.content);
  if (gem === undefined) return fail('Hết lượt nhận nhanh hôm nay');
  // Lượt miễn phí (giá 0) không tiêu gì, cost rỗng.
  const cost: Reward = gem > 0 ? [{ item: GEM_ITEM, qty: gem }] : [];
  const paid = gem > 0 ? spend(state, cost, ctx) : state;
  if (!paid) return fail(`Không đủ kim cương (cần ${gem}, có ${state.items[GEM_ITEM] ?? 0})`);

  const minutes = idle.quick.hours * 60;
  const loot = rollLoot(paid, minutes, 1, ctx);
  const applied = applyLoot(paid, loot, ctx);
  if (!applied.ok) return fail(applied.error);
  const next = bumpToday(applied.state, IDLE_QUICK_COUNTER, ctx);
  const meta = { minutes, ...(loot.drops.length > 0 ? { overflow: applied.overflow } : {}) };
  return ok(next, { reward: applied.reward, cost, ...(applied.ids.length > 0 ? { equips: applied.ids } : {}), meta });
}

export function devSkipTime(state: PlayerState, cmd: Extract<Command, { kind: 'dev_skip_time' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_skip_time chỉ chạy ở bản dev');
  if (typeof cmd.ms !== 'number' || !Number.isFinite(cmd.ms) || cmd.ms <= 0) {
    return fail(`Số mili giây phải dương, nhận ${cmd.ms}`);
  }
  const next: PlayerState = { ...state, idle: { ...state.idle, lastClaimAt: state.idle.lastClaimAt - cmd.ms } };
  return ok(next, { reward: [], cost: [], meta: { skippedMs: cmd.ms } });
}
