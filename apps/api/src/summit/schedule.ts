// Lịch Giải Đỉnh Cao phía server. Giờ, giai đoạn, nhánh đấu là hàm thuần của @nxt/data summit.ts
// (summitAt, summitSchedule, summitWeekOf); ở đây chỉ thêm khóa tuần, tên instance Durable Object, kiểm id trận và giai đoạn.
//   - Tuần là ngày game thứ Hai (YYYY-MM-DD). Instance `<cụm>/summit:<tuần>` (Alpha giữ `summit:<tuần>`).
//   - Id trận theo data: vòng bảng `<bảng><lượt>-<trận>` (A1-1), loại trực tiếp `<vòng>-<số>` (top32-1, final-1). Id chỉ duy nhất
//     trong một tuần; route xem lại nhận ?week= cho tuần cũ, hook dự đoán luôn dùng tuần hiện tại (tuần cũ không còn trận mở).
import type { SummitPhase } from '@nxt/core';
import { SUMMIT_KNOCKOUT, summitWeekOf } from '@nxt/data';

export const PHASES: readonly SummitPhase[] = ['idle', 'locked', 'groups', 'knockout', 'final', 'done'];
export const isPhase = (p: unknown): p is SummitPhase => typeof p === 'string' && (PHASES as readonly string[]).includes(p);
export const phaseIndex = (p: SummitPhase): number => PHASES.indexOf(p);

const DAY_MS = 86_400_000;

export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

export const weekAt = (now: number): string => summitWeekOf(now);

export const ACTOR_PREFIX = 'summit:';
export const actorName = (week: string): string => `${ACTOR_PREFIX}${week}`;

const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Chuỗi là một ngày thứ Hai hợp lệ. */
export const isWeek = (x: unknown): x is string => typeof x === 'string' && WEEK_RE.test(x) && !Number.isNaN(Date.parse(`${x}T00:00:00Z`)) &&
  new Date(`${x}T00:00:00Z`).getUTCDay() === 1 && addDays(x, 0) === x;

const MATCH_RE = new RegExp(`^(?:[A-P][1-9]-[1-9]|(?:${SUMMIT_KNOCKOUT.join('|')})-\\d{1,2})$`);
export const isMatchId = (x: unknown): x is string => typeof x === 'string' && MATCH_RE.test(x);
