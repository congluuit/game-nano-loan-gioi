// Chốt kỳ bảng xếp hạng và gửi thư thưởng theo hạng. api-cron gọi settleBoard(env, board, period) khi kỳ vừa hết.
// Kỳ chưa hết (hay bảng trọn đời) thì từ chối. Thứ tự: bảng đã gửi xong (settledAt) thì bỏ qua; close() (một lần, bảng thành
// chỉ đọc); mỗi người có thưởng theo bậc (boardRewardOf) một thư mailId `board:<board>:<period>` qua mail.ts; đủ hết thì
// markSettled. Có người gửi lỗi thì ném sau khi gửi xong lượt, để cron không ghi mốc và lần sau gọi lại: thư đã tới bị bỏ qua
// nhờ chống lặp theo mailId.
// Bảng thuộc một cụm (worldId, Alpha là ''): DO `worldName(cụm, <board>:<period>)`. Thư theo người nên mailId không đổi.
import { boardRewardOf, onlineBoards } from '@nxt/data';
import type { BoardId } from '@nxt/data';
import type { Env } from '../env';
import { boardName, boardPeriodRange, worldName } from '../names';
import { sendSystemMails } from '../mail';
import type { MailDelivery } from '../mail';

export interface SettleReport {
  worldId: string;
  board: BoardId;
  period: string;
  /** Số người trong danh sách cuối. */
  count: number;
  sent: number;
  dup: number;
  /** Đã chốt và gửi từ trước, lần này không làm gì. */
  skipped: boolean;
}

/** Khóa kỳ dạng người đọc: ngày `2026-11-04` thành `04/11/2026`, còn lại giữ nguyên. */
export function periodLabel(period: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(period);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : period;
}

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all));

export async function settleBoard(env: Env, board: BoardId, period: string, now = Date.now(), worldId = ''): Promise<SettleReport> {
  const def = onlineBoards.boards[board];
  const range = boardPeriodRange(board, period);
  if (!range) throw new Error(`Bảng ${board} kỳ ${period} không chốt được`);
  // Chặn chốt nhầm kỳ đang chạy.
  if (range.end > now) throw new Error(`Kỳ ${board}:${period} chưa hết`);
  const stub = env.BOARD.get(env.BOARD.idFromName(worldName(worldId, boardName(board, period))));
  const info = await stub.info();
  if (info.settledAt) return { worldId, board, period, count: info.count, sent: 0, dup: 0, skipped: true };
  const list = await stub.close();
  const deliveries: MailDelivery[] = [];
  if (def.mail && def.rewards) {
    const label = periodLabel(period);
    for (const e of list) {
      const reward = boardRewardOf(board, e.rank);
      if (!reward.length) continue;
      const v = { period: label, rank: e.rank };
      deliveries.push({
        playerId: e.playerId,
        mail: {
          mailId: `board:${board}:${period}`, source: board, title: fill(def.mail.title, v), body: fill(def.mail.body, v),
          reward, expireDays: onlineBoards.mailExpireDays
        }
      });
    }
  }
  const report = await sendSystemMails(env, deliveries);
  if (report.failed.length) {
    const first = report.failed[0]!;
    throw new Error(`settleBoard ${worldName(worldId, `${board}:${period}`)}: ${report.failed.length} thư lỗi (ví dụ ${first.playerId}: ${first.error})`);
  }
  await stub.markSettled();
  return { worldId, board, period, count: list.length, sent: report.sent, dup: report.dup, skipped: false };
}
