// Gửi thư hệ thống cho một hay nhiều người chơi: mỗi thư là lệnh system_mail chạy qua PlayerActor.system của người nhận.
// Dùng chung cho chốt kỳ bảng xếp hạng (objects/board-settle.ts), boss thế giới, đấu trường, cron.
// Chống lặp nằm ở core: cùng mailId gửi lại thì người đó không nhận thêm (meta.dup), nên gọi lại sau lỗi là an toàn.
// Gửi theo lô song song (onlineBoards.mailBatch) để không mở quá nhiều subrequest cùng lúc; lỗi của một người không chặn người khác.
import type { Command } from '@nxt/core';
import type { Reward } from '@nxt/data';
import { onlineBoards } from '@nxt/data';
import type { Env } from './env';

export interface SystemMail {
  /** Khóa chống lặp, tối đa 80 ký tự (ví dụ `board:gate:43`). */
  mailId: string;
  /** Nguồn thư, client lọc theo đây (ví dụ `arena` ở màn Đấu trường). */
  source: string;
  title: string;
  body: string;
  reward: Reward;
  expireDays?: number;
}

export interface MailDelivery {
  playerId: string;
  mail: SystemMail;
}

export interface MailReport {
  /** Số người nhận được thư mới. */
  sent: number;
  /** Số người đã có thư cùng mailId từ trước. */
  dup: number;
  failed: { playerId: string; error: string }[];
}

type MailOutcome = 'sent' | 'dup' | { error: string };

/** Gửi một thư cho một người. Không ném: lỗi trả { error }. */
export async function sendSystemMail(env: Env, playerId: string, mail: SystemMail): Promise<MailOutcome> {
  try {
    const stub = env.PLAYER.get(env.PLAYER.idFromName(playerId));
    const cmd: Command = { kind: 'system_mail', ...mail };
    const res = await stub.system(cmd);
    if (!res.ok) return { error: res.error };
    return res.result.meta?.['dup'] ? 'dup' : 'sent';
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** Gửi nhiều thư (mỗi người một thư riêng), batch thư mỗi lô chạy song song. */
export async function sendSystemMails(env: Env, list: readonly MailDelivery[], batch = onlineBoards.mailBatch): Promise<MailReport> {
  const report: MailReport = { sent: 0, dup: 0, failed: [] };
  const size = Math.max(1, Math.floor(batch));
  for (let i = 0; i < list.length; i += size) {
    const chunk = list.slice(i, i + size);
    const out = await Promise.all(chunk.map(d => sendSystemMail(env, d.playerId, d.mail)));
    out.forEach((o, k) => {
      if (o === 'sent') report.sent++;
      else if (o === 'dup') report.dup++;
      else report.failed.push({ playerId: chunk[k]!.playerId, error: o.error });
    });
  }
  return report;
}

/** Cùng một thư cho nhiều người (thưởng toàn server khi boss ngã, bù lỗi). */
export function sendSystemMailToAll(env: Env, playerIds: readonly string[], mail: SystemMail, batch?: number): Promise<MailReport> {
  return sendSystemMails(env, [...new Set(playerIds)].map(playerId => ({ playerId, mail })), batch);
}
