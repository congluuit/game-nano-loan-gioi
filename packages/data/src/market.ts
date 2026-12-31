// Chợ Phiên Giành Sạp: số liệu ở market.json, chữ ở text/market.vi.json, luật ở @nxt/core features/market.ts.
import { MAX_ON_FIELD } from '@nxt/sim';
import type { GameDaily } from './game-time';
import { gameDayKey, gameDayStart, msIntoGameDay } from './game-time';
import type { ItemId, Reward } from './items';
import type { FeatureId } from './unlocks';
import marketJson from './market.json';
import textJson from './text/market.vi.json';

export interface MarketTier { weight: number; minutes: number; coins: number }

export interface MarketData {
  feature: FeatureId;
  bg: string;
  coin: ItemId;
  shop: string;
  /** Giờ địa phương mở phiên, tăng dần trong một ngày game. */
  sessions: number[];
  slots: number;
  tiers: MarketTier[];
  fast: { rarity: string; mult: number };
  raid: {
    /** Bậc thấp nhất giành được. */
    minTier: number;
    perDay: number;
    lostPerDay: number;
    share: number;
    shieldMinutes: number;
    /** Kiện sắp giao trong ngần này giây thì không mở trận giành nữa. */
    marginSeconds: number;
    team: number;
    maxTime: number;
    home: number;
  };
  guard: { minutes: number; reward: Reward };
  debt: { days: number; max: number };
  neighbors: number;
  /** Kiện gánh xong để quá ngần này ngày thì bỏ. */
  keepDays: number;
  /** Tổng kiện đã giao để sạp lên cấp hình (không cộng chỉ số). */
  levels: number[];
}

export const marketData = marketJson as unknown as MarketData;
export const marketText = textJson;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export interface MarketSession {
  /** Ngày game và số thứ tự phiên, ví dụ 2026-12-25.1. */
  id: string;
  index: number;
  start: number;
  end: number;
}

/** Phiên chứa now. Trước phiên đầu của ngày thì vẫn là phiên cuối hôm qua. */
export function marketSession(now: number, daily: GameDaily, d: MarketData = marketData): MarketSession {
  const today = gameDayStart(gameDayKey(now, daily), daily);
  const offs = d.sessions.map(h => ((h - daily.resetHour + 24) % 24) * HOUR);
  const passed = offs.filter(o => o <= msIntoGameDay(now, daily)).length;
  const index = passed ? passed - 1 : offs.length - 1;
  const base = passed ? today : today - DAY;
  const start = base + offs[index]!;
  const end = passed === offs.length ? today + DAY + offs[0]! : today + offs[passed]!;
  return { id: `${gameDayKey(base, daily)}.${index}`, index, start, end };
}

/** Bậc 1 đến 5 ứng với pick trong [0, 1). */
export function marketTierAt(pick: number, d: MarketData = marketData): number {
  let left = pick * d.tiers.reduce((a, t) => a + t.weight, 0);
  for (let i = 0; i < d.tiers.length; i++) {
    left -= d.tiers[i]!.weight;
    if (left < 0) return i + 1;
  }
  return d.tiers.length;
}

/** Xu Chợ người giành lấy và phần chủ sạp giữ. */
export function marketSplit(tier: number, d: MarketData = marketData): { taken: number; kept: number } {
  const coins = d.tiers[tier - 1]!.coins;
  const taken = Math.round(coins * d.raid.share);
  return { taken, kept: coins - taken };
}

/** Xu Chợ trung bình một ngày của người vào đủ phiên, không bị giành và không đi giành. */
export function marketDailyCoins(d: MarketData = marketData): number {
  const w = d.tiers.reduce((a, t) => a + t.weight, 0);
  return d.sessions.length * d.slots * d.tiers.reduce((a, t) => a + (t.weight / w) * t.coins, 0);
}

/** Lỗi dữ liệu Chợ Phiên; rỗng là đúng. */
export function validateMarket(itemIds: ReadonlySet<string>, shopIds: ReadonlySet<string>, d: MarketData = marketData): string[] {
  const errs: string[] = [];
  const natural = (n: number) => Number.isInteger(n) && n > 0;
  const r = d.raid;
  for (const [k, n] of Object.entries({
    slots: d.slots, neighbors: d.neighbors, keepDays: d.keepDays, 'raid.perDay': r.perDay, 'raid.lostPerDay': r.lostPerDay,
    'raid.shieldMinutes': r.shieldMinutes, 'raid.marginSeconds': r.marginSeconds, 'raid.team': r.team, 'raid.maxTime': r.maxTime,
    'guard.minutes': d.guard.minutes, 'debt.days': d.debt.days, 'debt.max': d.debt.max
  })) if (!natural(n)) errs.push(`${k} phải nguyên dương`);
  if (!d.sessions.length || d.sessions.some((h, i) => !Number.isInteger(h) || h < 0 || h > 23 || (i > 0 && h <= d.sessions[i - 1]!))) errs.push('sessions phải là giờ tăng dần');
  if (d.tiers.length !== 5) errs.push('cần đúng 5 bậc kiện');
  d.tiers.forEach((t, i) => {
    if (!natural(t.weight) || !natural(t.minutes) || !natural(t.coins)) errs.push(`bậc ${i + 1} số sai`);
    const prev = d.tiers[i - 1];
    if (prev && (t.minutes <= prev.minutes || t.coins <= prev.coins)) errs.push(`bậc ${i + 1} phải lâu và nhiều Xu Chợ hơn bậc dưới`);
  });
  if (r.team > MAX_ON_FIELD) errs.push('raid.team vượt số tướng trên sân');
  if (r.minTier < 2 || r.minTier > d.tiers.length) errs.push('raid.minTier sai');
  if (!(r.share > 0 && r.share < 1)) errs.push('raid.share phải giữa 0 và 1');
  if (!(r.home >= 0 && r.home < 1)) errs.push('raid.home sai');
  if (!(d.fast.mult > 0 && d.fast.mult <= 1)) errs.push('fast.mult sai');
  if (d.levels[0] !== 0 || d.levels.some((n, i) => i > 0 && n <= d.levels[i - 1]!)) errs.push('levels phải tăng dần từ 0');
  for (const i of [d.coin, ...d.guard.reward.map(x => x.item)]) if (!itemIds.has(i)) errs.push(`vật phẩm lạ ${i}`);
  if (!shopIds.has(d.shop)) errs.push(`cửa hàng lạ ${d.shop}`);
  if (marketText.crates.length !== d.tiers.length) errs.push('thiếu tên kiện');
  return errs;
}
