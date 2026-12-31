// Bảng xếp hạng (thưởng chốt kỳ theo hạng thêm ở đây).
// Mỗi bảng một kỳ (period): mùa đấu trường, trọn đời (tháp, Vượt Ải chiến dịch: không chốt, chỉ vinh danh), tuần Giữ Cổng, ngày Săn Boss. mode 'max' chỉ nâng điểm
// khi cao hơn (kỷ lục), 'set' đặt đúng điểm hiện tại, có thể giảm (đấu trường). Chốt kỳ gửi thư thưởng theo bậc hạng: bậc đầu
// tiên có upTo lớn hơn hoặc bằng hạng. Bảng không có rewards thì chốt không gửi gì. Chữ thư có {period}, {rank}.
// Bảng arena (mùa) là bảng điểm cũ: bảng Đấu trường là bậc thang (ArenaLadder của api, thưởng mùa seatSeasonReward
// qua thư của bậc thang), bảng điểm thôi nhận điểm, chỉ còn cho route ?prev=1 đọc kỳ cũ; nên không có thư, thưởng, và settle false
// để cron không chốt kỳ.
// Bảng power (trọn đời, chỉ vinh danh) là lực chiến cao nhất từng đạt của đội chiến dịch (hooks/leaderboard.ts gửi khi tướng, đồ, đội đổi).
// Bảng boss (ngày) không có thưởng ở đây: thưởng hạng Săn Boss ngày do Boss thế giới gửi lúc chốt (online/worldboss rankRewards, thư wbr:<ngày>).
// Bảng endless (mùa Ải Vô Tận, 4 tuần): điểm gộp tầng và thời gian thắng tầng đó như Vượt Ải (campaignBoardScore).
import data from './boards.json';
import type { Reward } from '../items';

export type BoardId = 'arena' | 'tower' | 'gate' | 'boss' | 'campaign' | 'power' | 'endless' | 'duel';
/** Kỳ của bảng: mùa đấu trường, trọn đời, tuần (thứ hai 05:00), ngày (05:00), mùa Ải Vô Tận (endless.json). */
export type BoardPeriod = 'season' | 'forever' | 'week' | 'day' | 'endless';
/** max: chỉ nâng khi cao hơn; set: đặt đúng điểm gửi lên (đấu trường, điểm có thể giảm). */
export type BoardMode = 'max' | 'set';

export interface BoardRewardTier {
  /** Hạng cuối của bậc (gồm cả hạng này). */
  upTo: number;
  reward: Reward;
}

export interface BoardDef {
  period: BoardPeriod;
  mode: BoardMode;
  /** Thư chốt kỳ; thiếu là bảng không gửi thưởng. */
  mail?: { title: string; body: string };
  /** Bậc thưởng theo hạng, upTo tăng dần. */
  rewards?: BoardRewardTier[];
  /** false: cron không chốt kỳ (bảng thôi nhận điểm, như arena). Thiếu là có chốt khi period không phải forever. */
  settle?: boolean;
}

export interface OnlineBoardsData {
  /** Số người giữ trong bảng (top N). */
  size: number;
  /** Chu kỳ chụp bảng sang D1 (mili giây). */
  snapshotMs: number;
  /** Số dòng đầu route trả về. */
  showTop: number;
  /** Số người mỗi bên quanh tôi khi tôi ngoài top hiển thị. */
  around: number;
  /** Số thư gửi song song mỗi lô khi chốt kỳ. */
  mailBatch: number;
  /** Thư thưởng hạng hết hạn sau số ngày này. */
  mailExpireDays: number;
  boards: Record<BoardId, BoardDef>;
}

export const BOARD_IDS: readonly BoardId[] = ['arena', 'tower', 'gate', 'boss', 'campaign', 'power', 'endless', 'duel'];

export const onlineBoards = data as OnlineBoardsData;

/**
 * Tiêu chuẩn bảng Vượt Ải: xếp theo ải chiến dịch xa nhất đã qua; bằng ải thì ai đánh thắng ải đó nhanh hơn
 * (thời gian trận, sim tính, server phát lại xác thực) đứng trên; bằng nữa thì ai đạt trước. Bảng chỉ so một số nên gộp hai tiêu
 * chí vào điểm: ải x 1000 + (999 - thời gian theo phần mười giây). Trận dài nhất 90 giây (900 phần mười) nên không tràn sang ải.
 * Không rõ thời gian (lệnh dev, người chơi cũ gửi bù, thắng không qua trận xác thực) tính chậm nhất (999).
 */
export const CAMPAIGN_BOARD_SLOT = 1000;

/** Điểm bảng Vượt Ải từ ải xa nhất và thời gian thắng ải đó (giây); time thiếu là chậm nhất. */
export function campaignBoardScore(stage: number, time?: number): number {
  const s = Math.max(0, Math.floor(stage));
  const tenths = time === undefined || !Number.isFinite(time) || time < 0 ? CAMPAIGN_BOARD_SLOT - 1 : Math.min(CAMPAIGN_BOARD_SLOT - 1, Math.round(time * 10));
  return s * CAMPAIGN_BOARD_SLOT + (CAMPAIGN_BOARD_SLOT - 1 - tenths);
}

/** Tách điểm bảng Vượt Ải: ải xa nhất và thời gian (giây, null khi không rõ). */
export function campaignBoardParts(score: number): { stage: number; time: number | null } {
  const v = Math.max(0, Math.floor(score));
  const stage = Math.floor(v / CAMPAIGN_BOARD_SLOT);
  const tenths = CAMPAIGN_BOARD_SLOT - 1 - (v % CAMPAIGN_BOARD_SLOT);
  return { stage, time: tenths >= CAMPAIGN_BOARD_SLOT - 1 ? null : tenths / 10 };
}

/** Điểm bảng Giải Cân Não (tuần): số lượt đủ trận thắng, bằng nhau thì ai thua ít trận hơn trong các lượt đó đứng trên. */
export function duelBoardScore(perfect: number, losses: number): number {
  return perfect <= 0 ? 0 : Math.floor(perfect) * CAMPAIGN_BOARD_SLOT + Math.max(0, CAMPAIGN_BOARD_SLOT - 1 - Math.floor(losses));
}
export const duelBoardParts = (score: number): { perfect: number; losses: number } =>
  ({ perfect: Math.floor(score / CAMPAIGN_BOARD_SLOT), losses: score <= 0 ? 0 : CAMPAIGN_BOARD_SLOT - 1 - (score % CAMPAIGN_BOARD_SLOT) });

/** Bảng có cron chốt kỳ: có kỳ (không phải forever) và không tắt settle. */
export function boardSettles(board: BoardId, d: OnlineBoardsData = onlineBoards): boolean {
  const b = d.boards[board];
  return b.period !== 'forever' && b.settle !== false;
}

/** Thưởng của hạng rank ở bảng board (rỗng khi ngoài mọi bậc hay bảng không thưởng). */
export function boardRewardOf(board: BoardId, rank: number, d: OnlineBoardsData = onlineBoards): Reward {
  const tiers = d.boards[board].rewards ?? [];
  return tiers.find(t => rank >= 1 && rank <= t.upTo)?.reward ?? [];
}

/** Lỗi dữ liệu bảng xếp hạng; itemIds là id vật phẩm hợp lệ. Rỗng là đúng. */
export function validateOnlineBoards(itemIds: ReadonlySet<string>, d: OnlineBoardsData = onlineBoards): string[] {
  const errs: string[] = [];
  const posInt = (x: unknown) => Number.isInteger(x) && (x as number) > 0;
  for (const k of ['size', 'snapshotMs', 'showTop', 'around', 'mailBatch', 'mailExpireDays'] as const) {
    if (!posInt(d[k])) errs.push(`${k} phải nguyên dương`);
  }
  if (d.showTop > d.size) errs.push('showTop lớn hơn size');
  for (const id of BOARD_IDS) {
    const b = d.boards[id];
    if (!b) { errs.push(`thiếu bảng ${id}`); continue; }
    if (!['season', 'forever', 'week', 'day', 'endless'].includes(b.period)) errs.push(`${id}: period sai`);
    if (b.mode !== 'max' && b.mode !== 'set') errs.push(`${id}: mode sai`);
    if (b.settle === false && b.rewards) errs.push(`${id}: không chốt kỳ thì không có thưởng`);
    if (!b.rewards) continue;
    if (b.period === 'forever') errs.push(`${id}: bảng trọn đời không chốt nên không có thưởng`);
    if (!b.mail?.title || !b.mail.body) errs.push(`${id}: có thưởng mà thiếu chữ thư`);
    let prev = 0;
    for (const t of b.rewards) {
      if (!posInt(t.upTo) || t.upTo <= prev) errs.push(`${id}: upTo phải tăng dần`);
      if (t.upTo > d.size) errs.push(`${id}: upTo ${t.upTo} vượt size`);
      prev = t.upTo;
      if (!t.reward.length) errs.push(`${id}: bậc ${t.upTo} rỗng`);
      for (const r of t.reward) {
        if (!itemIds.has(r.item)) errs.push(`${id}: không có vật phẩm ${r.item}`);
        if (!posInt(r.qty)) errs.push(`${id}: số lượng ${r.item} sai`);
      }
    }
  }
  return errs;
}
