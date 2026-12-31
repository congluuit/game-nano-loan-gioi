// Stunt mùa "Hội chiếm app": hàm thuần cho giao diện stunt, không đụng React.
//   stuntNow(state, now)    stuntView của core (lượt có theme hoi_chiem_app đang chạy theo activeEventsFor, nên admin đè lịch cũng
//                           theo; đã tắt trong Cài đặt chưa; lượt "Để sau" còn nhận kim cương hôm nay) cộng ngày game.
//   popupDue(log, now, ...) hộp thoại Thông Báo Cập Nhật có tới lượt nhảy ra chưa: chậm sau khi vào app, cách nhau đủ lâu, có trần mỗi ngày.
//   updateTarget(state,now) nút "Cập nhật" đi đâu: chương 15 nếu đã mở, không thì màn Sự kiện (thẻ Gỡ Quảng Cáo).
import { chapterStatus, dayKey, defaultContent, stuntView } from '@nxt/core';
import type { PlayerState, StuntView } from '@nxt/core';

export const STUNT_THEME = 'hoi_chiem_app';
/** Chương mở cùng ngày stunt: "Cập nhật thật là đi đánh Bản Cập Nhật 2". */
export const STUNT_CHAPTER = 15;

/** stuntView của core cộng ngày game của now (khóa đếm số lần hộp thoại hiện trong ngày). */
export type StuntNow = StuntView & { day: string };

export function stuntNow(state: PlayerState, now: number, content = defaultContent()): StuntNow | null {
  const v = stuntView(state, now, content);
  if (!v || v.theme !== STUNT_THEME) return null;
  return { ...v, day: dayKey(now, content.economy.daily) };
}

/** Nhịp hộp thoại: lần đầu sau FIRST_DELAY kể từ khi vào giao diện stunt, sau đó cách GAP, tối đa PER_DAY lần mỗi ngày game. */
export const POPUP_FIRST_DELAY = 20_000;
export const POPUP_GAP = 5 * 60_000;
export const POPUP_PER_DAY = 6;

/** Nhật ký hộp thoại (localStorage, mỗi máy một bản): ngày game, số lần đã hiện, lần hiện cuối (ms giờ game). */
export interface PopupLog { day: string; n: number; last: number }

/** Tới lượt hiện hộp thoại chưa. since: lúc giao diện stunt bắt đầu hiện trong phiên này (ms giờ game). */
export function popupDue(log: PopupLog | null, now: number, day: string, since: number): boolean {
  if (now - since < POPUP_FIRST_DELAY) return false;
  if (!log || log.day !== day) return true;
  return log.n < POPUP_PER_DAY && now - log.last >= POPUP_GAP;
}

export function notePopup(log: PopupLog | null, now: number, day: string): PopupLog {
  return log && log.day === day ? { day, n: log.n + 1, last: now } : { day, n: 1, last: now };
}

/** Nút "Cập nhật": chương 15 đã mở (qua hết chương 14, tới ngày mở) thì vào bản đồ chương 15, không thì màn Sự kiện. */
export function updateTarget(state: PlayerState, now: number, content = defaultContent()): 'campaign' | 'events' {
  return chapterStatus(state, STUNT_CHAPTER, content, now)?.unlocked ? 'campaign' : 'events';
}

/** Chọn một câu theo khóa (xoay vòng ổn định theo số lần, không ngẫu nhiên để thử lại ra cùng câu). */
export const pick = <T>(list: readonly T[], k: number): T => list[((k % list.length) + list.length) % list.length]!;
