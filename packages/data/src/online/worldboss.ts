// Boss thế giới (giai đoạn 2).
// Máu chung một ngày do apps/api objects/WorldBoss.ts chốt lúc instance của ngày mở lần đầu (worldBossMaxHp), lý do các số ở
// $comment của worldboss.json. Thưởng lượt và mốc vẫn theo bosses.json (tính trên máu riêng của từng người, core reducers/boss.ts);
// file này chỉ thêm thưởng ngã boss (thư cho mọi người đã đánh trong ngày) và thưởng hạng ngày (thư lúc chốt).
import data from './worldboss.json';
import type { Reward } from '../items';

export interface WorldBossMailText {
  source: string;
  /** Chữ có chỗ thay {boss}, {day}, {rank}, {time}. */
  title: string;
  body: string;
  expireDays: number;
}

export interface WorldBossRankTier {
  /** Hạng tới (gồm) mốc này nhận reward; bậc xếp tăng dần theo upTo. */
  upTo: number;
  reward: Reward;
}

export interface OnlineWorldBossData {
  /** Máu khi ngày trước không có số liệu (ra mắt, instance hôm qua chưa mở). */
  startHp: number;
  /** Sàn máu chung. */
  minHp: number;
  /** Máu chung bằng phần này của tổng máu riêng những người đã đánh hôm qua. */
  refShare: number;
  /** Máu ngày sau không vượt maxGrow lần, không dưới maxShrink lần máu ngày trước. */
  maxGrow: number;
  maxShrink: number;
  /** Số người trong top của status. */
  topSize: number;
  /** Số thư gửi mỗi nhịp alarm. */
  mailBatch: number;
  /** Chờ trước khi gửi lại thư lỗi (mili giây). */
  mailRetryMs: number;
  /** Thưởng toàn server khi boss ngã (thư cho mọi người đã đánh trong ngày). */
  killReward: Reward;
  killMail: WorldBossMailText;
  /** Thưởng hạng ngày, gửi lúc chốt ngày. Ngoài bậc cuối không có thưởng. */
  rankRewards: WorldBossRankTier[];
  rankMail: WorldBossMailText;
}

export const onlineWorldBoss = data as unknown as OnlineWorldBossData;

/** Tóm tắt ngày trước cho công thức máu: máu chung, số người đánh, tổng máu riêng của họ. */
export interface WorldBossPrevDay {
  maxHp: number;
  hitters: number;
  refSum: number;
}

/** Máu chung của ngày khi biết ngày trước (null là không có số liệu). Xem $comment của worldboss.json. */
export function worldBossMaxHp(prev: WorldBossPrevDay | null, d: OnlineWorldBossData = onlineWorldBoss): number {
  if (!prev || prev.maxHp <= 0) return d.startHp;
  const want = Math.max(d.minHp, d.refShare * Math.max(0, prev.refSum));
  const lo = Math.max(d.minHp, prev.maxHp * d.maxShrink);
  const hi = Math.max(lo, prev.maxHp * d.maxGrow);
  return Math.round(Math.min(hi, Math.max(lo, want)));
}

/** Thưởng của hạng rank (từ 1), rỗng khi ngoài mọi bậc. */
export function worldBossRankReward(rank: number, d: OnlineWorldBossData = onlineWorldBoss): Reward {
  if (!Number.isInteger(rank) || rank < 1) return [];
  return d.rankRewards.find(t => rank <= t.upTo)?.reward ?? [];
}

/** Thay {khóa} trong chữ thư. */
export function worldBossText(s: string, vars: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}
