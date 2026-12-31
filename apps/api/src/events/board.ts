// Đua Top của sự kiện. Lượt sự kiện có EventDef.board có một bảng xếp hạng
// riêng theo cụm: DO SeasonLeaderboard tên worldName(cụm, eventBoardId(id, run)) (ví dụ `s1/ev:tet_2027@2027-02-05`, Alpha không
// tiền tố). Điểm là điểm sự kiện (EventProgress.points) của lượt.
//   - Ghi điểm: hook events (objects/hooks/events.ts) sau mỗi lệnh làm đổi points của lượt đang chạy có board thì gửi điểm mới.
//     Điểm trong một lượt chỉ tăng nên chế độ 'max' mặc định của SeasonLeaderboard (tên bảng `ev:` không nằm trong onlineBoards)
//     cho cùng kết quả với chế độ set. Bảng `ev:` không chụp sang D1 (alarm của SeasonLeaderboard bỏ qua tên lạ).
//   - Chốt: settleEventBoards(env, now) cho cron 05:00: mọi lượt có board đã hết trong SETTLE_BACK_DAYS ngày, ở từng cụm đang mở,
//     bảng chưa settledAt thì close() (một lần, bảng thành chỉ đọc), gửi thư thưởng theo board.rewards (upTo hạng, bậc tăng dần),
//     đủ hết mới markSettled. Thư lỗi thì ném sau khi gửi xong lượt để lần chạy sau làm lại; thư đã tới bị chống lặp theo mailId.
import { defaultContent } from '@nxt/core';
import type { ActiveEvent, BoardEntry, GameContent } from '@nxt/core';
import { eventBoardId, eventTextOf, onlineBoards } from '@nxt/data';
import type { EventDef, Reward } from '@nxt/data';
import type { Env } from '../env';
import { sendSystemMails } from '../mail';
import type { MailDelivery } from '../mail';
import { worldName } from '../names';
import { periodLabel } from '../objects/board-settle';
import { refreshLive } from '../objects/live-cache';
import { activeWorlds } from '../servers/world-objects';
import { DAY_MS, runsSince } from './runs';

/** Số ngày nhìn lại khi chốt (bù cron lỡ vài ngày, như CRON_LOOKBACK_DAYS). */
export const SETTLE_BACK_DAYS = 4;
export const EVENT_MAIL_SOURCE = 'event';

export const hasBoard = (d: EventDef): boolean => !!d.board && d.board.rewards.length > 0;

/** GET /v1/events/board/:event. */
export interface EventBoardResponse {
  event: string;
  run: string;
  /** eventBoardId(event, run). */
  board: string;
  top: BoardEntry[];
  me: BoardEntry | null;
  around?: BoardEntry[];
  updatedAt: number;
  /** Lúc lượt hết (mili giây). */
  endsAt: number;
  /** Đã chốt (thư thưởng đã hoặc đang gửi). */
  closed: boolean;
  count: number;
}

/** Stub bảng của lượt run sự kiện eventId trong cụm worldId. */
export function eventBoardStub(env: Env, eventId: string, run: string, worldId: string) {
  return env.BOARD.get(env.BOARD.idFromName(worldName(worldId, eventBoardId(eventId, run))));
}

/** Thưởng của hạng rank theo board.rewards (bậc đầu có rank <= upTo sau khi xếp upTo tăng dần); rỗng khi ngoài mọi bậc. */
export function eventBoardReward(def: EventDef, rank: number): Reward {
  if (!def.board || !Number.isInteger(rank) || rank < 1) return [];
  const tiers = [...def.board.rewards].sort((a, b) => a.upTo - b.upTo);
  return tiers.find(t => rank <= t.upTo)?.reward ?? [];
}

/** Chữ thư thưởng Đua Top. */
export function eventBoardMail(def: EventDef, run: ActiveEvent | { run: string }, rank: number): { title: string; body: string } {
  const name = eventTextOf(def.id, def).name;
  const day = periodLabel(run.run.split('@')[1] ?? '');
  return {
    title: `Đua Top ${name}: hạng ${rank}`,
    body: `Sếp về hạng ${rank} ở bảng Đua Top ${name} (lượt bắt đầu ${day}). Quà theo hạng gửi kèm thư này, nhận sớm kẻo hết hạn.`
  };
}

export interface EventBoardSettle {
  worldId: string;
  event: string;
  run: string;
  count: number;
  sent: number;
  dup: number;
  skipped: boolean;
}

/** Chốt bảng một lượt đã hết trong cụm worldId (gọi lại sau khi xong thì skipped). */
export async function settleEventBoard(env: Env, r: ActiveEvent, worldId: string, now: number): Promise<EventBoardSettle> {
  if (r.endAt > now) throw new Error(`Lượt ${r.run} chưa hết`);
  const stub = eventBoardStub(env, r.def.id, r.run, worldId);
  const base = { worldId, event: r.def.id, run: r.run };
  const info = await stub.info();
  if (info.settledAt) return { ...base, count: info.count, sent: 0, dup: 0, skipped: true };
  const list = await stub.close();
  const deliveries: MailDelivery[] = [];
  for (const e of list) {
    const reward = eventBoardReward(r.def, e.rank);
    if (!reward.length) continue;
    deliveries.push({
      playerId: e.playerId,
      mail: {
        mailId: `board:${eventBoardId(r.def.id, r.run)}`, source: EVENT_MAIL_SOURCE, ...eventBoardMail(r.def, r, e.rank),
        reward, expireDays: onlineBoards.mailExpireDays
      }
    });
  }
  const report = await sendSystemMails(env, deliveries);
  if (report.failed.length) {
    const first = report.failed[0]!;
    throw new Error(`settleEventBoard ${worldName(worldId, r.run)}: ${report.failed.length} thư lỗi (ví dụ ${first.playerId}: ${first.error})`);
  }
  await stub.markSettled();
  return { ...base, count: list.length, sent: report.sent, dup: report.dup, skipped: false };
}

export interface EventBoardsReport {
  done: EventBoardSettle[];
  failed: string[];
}

/**
 * Cron gọi mỗi lần chạy: chốt mọi lượt có board đã hết trong SETTLE_BACK_DAYS ngày ở từng cụm đang mở (worlds thiếu thì đọc sổ máy
 * chủ). content thiếu thì nội dung đang chạy có áp live:events (refreshLive). Không ném: lỗi từng bảng ghi vào failed.
 */
export async function settleEventBoards(env: Env, now = Date.now(), opts: { worlds?: readonly string[]; content?: GameContent } = {}): Promise<EventBoardsReport> {
  let content = opts.content;
  if (!content) {
    await refreshLive(env, now);
    content = defaultContent();
  }
  const ended = runsSince(content, now, SETTLE_BACK_DAYS * DAY_MS, hasBoard).filter(r => r.endAt <= now);
  const rep: EventBoardsReport = { done: [], failed: [] };
  if (!ended.length) return rep;
  let worlds = opts.worlds;
  if (!worlds) {
    try { worlds = await activeWorlds(env); } catch { worlds = ['']; }
  }
  for (const w of new Set(worlds.length ? worlds : [''])) {
    for (const r of ended) {
      try {
        rep.done.push(await settleEventBoard(env, r, w, now));
      } catch (e) {
        rep.failed.push(worldName(w, r.run));
        console.error(`settleEventBoards ${worldName(w, r.run)}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  return rep;
}
