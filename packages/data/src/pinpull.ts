// Rút chốt hằng ngày. Số liệu ở pinpull.json, kho màn ở pinpull_pool.json.
// Kho màn sinh bằng apps/game/src/minigame/gen (vật lý chạy không đầu), mỗi màn ghi sẵn mọi thứ tự rút chốt thắng (wins). Server
// không chạy vật lý: lệnh pinpull_win của @nxt/core chỉ kiểm thứ tự người chơi gửi có nằm trong wins của màn hôm nay không.
// Hình học màn (tường, chốt, hạt) nằm ở apps/game/src/minigame/pool/pool.json, cùng thứ tự và id với kho ở đây.
// Quy ước:
//   - Ngày game là chuỗi YYYY-MM-DD (dayKey của core). pinpullDayIndex là số ngày kể từ epoch.
//   - Màn của ngày (pinpullOfDay): mỗi bậc một màn. Kho mỗi bậc xáo một lần theo hạt cố định, ngày thứ d dùng phần tử d mod n của
//     hoán vị đó, nên n ngày liền bất kỳ (30, 36, 24) không lặp màn nào của bậc; bộ ba trùng hẳn sau 360 ngày (bội chung nhỏ nhất).
//   - Rương của một màn thắng: vàng bằng goldMinutes phút treo máy ở ải đã qua, roll chance phần trăm ra 1 chanceItem.
import poolJson from './pinpull_pool.json';
import dataJson from './pinpull.json';
import type { ItemId, Reward } from './items';

export interface PinpullLevel {
  id: string;
  title: string;
  tier: 1 | 2 | 3;
  pins: string[];
  /** Mọi thứ tự rút (kể cả rút thiếu) thắng theo mô phỏng. */
  wins: string[][];
}

export interface PinpullTier {
  tier: 1 | 2 | 3;
  goldMinutes: number;
  /** Phần trăm ra 1 chanceItem. */
  chance: number;
}

export interface PinpullData {
  unlockStage: number;
  epoch: string;
  tiers: PinpullTier[];
  chanceItem: ItemId;
  streakDays: number;
  streakReward: Reward;
}

export const pinpullData = dataJson as unknown as PinpullData;
export const pinpullPool = poolJson as unknown as PinpullLevel[];

const DAY_MS = 86_400_000;

/** Số ngày từ epoch tới ngày game day (YYYY-MM-DD), có thể âm. */
export function pinpullDayIndex(day: string, d: PinpullData = pinpullData): number {
  const a = Date.parse(`${d.epoch}T00:00:00Z`), b = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / DAY_MS);
}

/** Hoán vị 0..n-1 tất định theo hạt (Fisher-Yates với mulberry32). */
function shuffled(n: number, seed: number): number[] {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Màn của một bậc ở ngày thứ index (kể từ epoch). */
export function pinpullTierLevel(tier: 1 | 2 | 3, index: number, pool: readonly PinpullLevel[] = pinpullPool): PinpullLevel | null {
  const list = pool.filter(l => l.tier === tier);
  const n = list.length;
  if (!n) return null;
  const at = ((index % n) + n) % n;
  return list[shuffled(n, tier * 7919 + 17)[at]!]!;
}

/** Ba màn của ngày game day theo bậc tăng dần (bỏ bậc không có màn). */
export function pinpullOfDay(day: string, pool: readonly PinpullLevel[] = pinpullPool, d: PinpullData = pinpullData): PinpullLevel[] {
  const i = pinpullDayIndex(day, d);
  return d.tiers.map(t => pinpullTierLevel(t.tier, i, pool)).filter((x): x is PinpullLevel => !!x);
}

export function pinpullLevel(id: string, pool: readonly PinpullLevel[] = pinpullPool): PinpullLevel | undefined {
  return pool.find(l => l.id === id);
}

/** Thứ tự order có là một thứ tự thắng của màn không (so khớp đúng từng phần tử). */
export function pinpullOrderWins(level: PinpullLevel, order: readonly string[]): boolean {
  return level.wins.some(w => w.length === order.length && w.every((x, i) => x === order[i]));
}

export function pinpullTier(tier: number, d: PinpullData = pinpullData): PinpullTier | undefined {
  return d.tiers.find(t => t.tier === tier);
}

/** Lỗi dữ liệu rút chốt; rỗng là đúng. */
export function validatePinpull(itemIds: ReadonlySet<string>, pool: readonly PinpullLevel[] = pinpullPool, d: PinpullData = pinpullData): string[] {
  const errs: string[] = [];
  if (!(d.unlockStage >= 0)) errs.push('unlockStage sai');
  if (!Number.isFinite(Date.parse(`${d.epoch}T00:00:00Z`))) errs.push('epoch sai');
  if (!itemIds.has(d.chanceItem)) errs.push(`chanceItem lạ ${d.chanceItem}`);
  for (const r of d.streakReward) if (!itemIds.has(r.item)) errs.push(`streakReward lạ ${r.item}`);
  for (const t of d.tiers) {
    if (!(t.goldMinutes >= 0) || !(t.chance >= 0 && t.chance <= 100)) errs.push(`bậc ${t.tier} sai số`);
    if (!pool.some(l => l.tier === t.tier)) errs.push(`bậc ${t.tier} không có màn`);
  }
  const ids = new Set<string>();
  for (const l of pool) {
    if (ids.has(l.id)) errs.push(`trùng id ${l.id}`);
    ids.add(l.id);
    if (!l.wins.length) errs.push(`${l.id} không có thứ tự thắng`);
    for (const w of l.wins) if (w.some(p => !l.pins.includes(p)) || new Set(w).size !== w.length) errs.push(`${l.id} có thứ tự thắng sai chốt`);
  }
  return errs;
}
