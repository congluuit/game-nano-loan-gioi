// Stunt mùa: giao diện Hội chiếm app trong lúc sự kiện có theme chạy
// (go_quang_cao, theme hoi_chiem_app). Số ở EventDef.stunt của @nxt/data (dismiss, dismissDaily, apology).
//   - stunt_dismiss { event }: bấm "Để sau" ở hộp thoại Thông Báo Cập Nhật. Nhận khi sự kiện event có theme và stunt, lượt đang chạy
//     tại ctx.now (activeEventsFor), Cài đặt chưa tắt giao diện stunt (settings.hideStunt), hôm nay (ngày game) còn lượt
//     (stunt.dismissDaily). Cộng stunt.dismiss, đếm ở EventProgress.stunt { day, n } của lượt (lệch ngày đọc như 0). Không xét tính
//     năng sự kiện đã mở: giao diện stunt hiện với mọi người. Lệnh tất định (không rng, không ext) nên client chạy trước như
//     event_claim, không vào SERVER_RESOLVED.
//   - stuntApology(state, ctx): apply gọi trước mọi lệnh (sau holidayCoinRollover). Lượt của sự kiện có stunt đã hết (now >= endAt),
//     tiến độ của lượt còn trong state (khóa id hay id~prev) có điểm và chưa có stunt.mailed thì gửi một thư hệ thống (chữ
//     text/mail.vi.json khóa stunt.apology.mail, nguồn STUNT_MAIL_SOURCE) kèm stunt.apology.reward, ghi stunt.mailed. Tiến độ bị
//     trackEventPoints dọn sau graceDays (chạy sau lệnh) nên lệnh đầu tiên sau khi lượt hết luôn gửi trước khi dọn. Hàm thuần theo
//     ctx.now, lệnh hỏng thì apply bỏ cả phần thư, lệnh thành công kế tiếp làm lại y hệt; client và server ra cùng kết quả.
//   - stuntView(state, now, content): cho giao diện stunt: lượt có theme đang chạy, đã tắt trong Cài đặt chưa, lượt
//     "Để sau" còn hôm nay.
// Kiểu StuntProgress nằm ở đây; migrate giữ trường này.
import { mailTextOf, mergeReward } from '@nxt/data';
import type { EventDef, EventTheme, Reward, StuntDef } from '@nxt/data';
import type { ApplyResult, Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { EventProgress, PlayerState } from '../state';
import { stripUnreleasedShards } from '../release';
import { dayKey } from './daily';
import { activeEventsFor, progressOf, withProgress } from './events';
import { grant } from './items';
import { addMail } from './mail';
import { fail, ok } from './util';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;

/** Đếm "Để sau" của một lượt stunt: day ngày game của lần bấm gần nhất, n số lần ngày đó; mailed đã gửi thư xin lỗi. */
export interface StuntProgress { day: string; n: number; mailed?: boolean }
/** EventProgress có trường stunt (chờ chép vào state.ts). */
export type StuntEventProgress = EventProgress & { stunt?: StuntProgress };

/** Nguồn thư xin lỗi khi lượt stunt hết (Mail.source). */
export const STUNT_MAIL_SOURCE = 'stunt';
const PREV = '~prev';

/** Xem giao diện stunt của lượt có theme đang chạy (null là giao diện thường). */
export interface StuntView {
  event: string;
  run: string;
  theme: EventTheme;
  endAt: number;
  /** Người chơi đã tắt giao diện stunt trong Cài đặt (settings.hideStunt): client vẽ giao diện thường, không hiện hộp thoại. */
  hidden: boolean;
  /** Lượt "Để sau" còn nhận được hôm nay, mỗi ngày và thưởng mỗi lần; 0 khi sự kiện không có stunt. */
  dismissLeft: number;
  dismissDaily: number;
  dismissReward: Reward;
}

const stuntOf = (p: EventProgress | undefined): StuntProgress | undefined => (p as StuntEventProgress | undefined)?.stunt;

/** Số lần đã bấm "Để sau" hôm nay (lệch ngày là 0). */
const usedToday = (p: EventProgress | undefined, today: string): number => {
  const s = stuntOf(p);
  return s && s.day === today ? s.n : 0;
};

/**
 * Lượt có theme đang chạy tại now cho giao diện stunt (lượt đầu theo thứ tự activeEventsFor). Gỡ đủ biển chung sớm thì server trả
 * cleared ở GET /v1/events/boss/:event, client tự tắt giao diện; hàm này chỉ xét lịch.
 */
export function stuntView(state: PlayerState, now: number, content: GameContent): StuntView | null {
  const r = activeEventsFor(state, now, content).find(x => !!x.def.theme);
  if (!r || !r.def.theme) return null;
  const s = r.def.stunt;
  const today = dayKey(now, content.economy.daily);
  const daily = s ? Math.max(0, Math.floor(s.dismissDaily)) : 0;
  return {
    event: r.def.id, run: r.run, theme: r.def.theme, endAt: r.endAt, hidden: state.settings.hideStunt === true,
    dismissLeft: Math.max(0, daily - usedToday(progressOf(state, r.def.id, r.run), today)), dismissDaily: daily,
    dismissReward: s ? [...s.dismiss] : []
  };
}

export function stuntDismiss(state: PlayerState, cmd: Cmd<'stunt_dismiss'>, ctx: Ctx): ApplyResult {
  const { content } = ctx;
  if (typeof cmd.event !== 'string') return fail(`Sự kiện ${String(cmd.event)} không hợp lệ`);
  const def = content.events.events.find(e => e.id === cmd.event);
  if (!def) return fail(`Không có sự kiện ${cmd.event}`);
  if (!def.theme || !def.stunt) return fail('Sự kiện này không đổi giao diện, không có nút Để sau');
  const r = activeEventsFor(state, ctx.now, content).find(x => x.def.id === def.id);
  if (!r) return fail('Hội đã rút khỏi app, hết chỗ bấm Để sau');
  const s: StuntDef = r.def.stunt ?? def.stunt;
  if (state.settings.hideStunt === true) return fail('Sếp đã tắt giao diện Hội chiếm app trong Cài đặt');
  const today = dayKey(ctx.now, content.economy.daily);
  const p = progressOf(state, def.id, r.run);
  const used = usedToday(p, today);
  const daily = Math.max(0, Math.floor(s.dismissDaily));
  if (used >= daily) return fail(`Hôm nay đã bấm Để sau đủ ${daily} lần, mai Hội lại nhắc`);
  const reward = mergeReward(stripUnreleasedShards(s.dismiss, content, ctx.now));
  const g = grant(state, reward, ctx);
  if (!g.ok) return fail(g.error);
  const prev = stuntOf(p);
  const n = used + 1;
  const next: StuntEventProgress = { ...p, stunt: { ...(prev?.mailed ? { mailed: true } : {}), day: today, n } };
  return ok(withProgress(g.state, def.id, next, content), {
    reward, cost: [], meta: { event: def.id, run: r.run, n, left: Math.max(0, daily - n) }
  });
}

/** Mốc ms bắt đầu, kết thúc và khóa lượt của sự kiện cố định def (null khi không phải sự kiện cố định hợp lệ). */
function fixedRunOf(def: EventDef, content: GameContent): { run: string; endAt: number } | null {
  if (!def.start || !def.end) return null;
  const startAt = Date.parse(def.start);
  const endAt = Date.parse(def.end);
  if (!Number.isFinite(startAt) || !Number.isFinite(endAt) || !(startAt < endAt)) return null;
  return { run: `${def.id}@${dayKey(startAt, content.economy.daily)}`, endAt };
}

/** Thư xin lỗi khi lượt stunt hết (mô tả đầu file). Không có gì đổi thì trả đúng state vào. */
export function stuntApology(state: PlayerState, ctx: Ctx): PlayerState {
  let out = state;
  for (const def of ctx.content.events.events) {
    const ap = def.stunt?.apology;
    if (!ap) continue;
    const fr = fixedRunOf(def, ctx.content);
    if (!fr || ctx.now < fr.endAt) continue;
    for (const key of [def.id, `${def.id}${PREV}`]) {
      const p = out.events[key] as StuntEventProgress | undefined;
      if (!p || p.run !== fr.run || !(p.points > 0) || p.stunt?.mailed) continue;
      const t = mailTextOf(ap.mail);
      const reward = mergeReward(stripUnreleasedShards(ap.reward, ctx.content, ctx.now));
      const mail = addMail(out.mail, STUNT_MAIL_SOURCE, t.title, t.body, reward, ctx).mail;
      const marked: StuntEventProgress = { ...p, stunt: { day: p.stunt?.day ?? '', n: p.stunt?.n ?? 0, mailed: true } };
      out = { ...out, mail, events: { ...out.events, [key]: marked } };
    }
  }
  return out;
}
