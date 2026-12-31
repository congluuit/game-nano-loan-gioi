// Lịch Bang chiến phía server. Giai đoạn theo ngày game (05:00 giờ Việt Nam) qua guildWarPhaseOf của
// @nxt/data; ở đây chỉ thêm mốc ms giai đoạn kế, thứ tự giai đoạn, ngày tính lượt và tên instance Durable Object.
//   - Tuần là ngày thứ Hai (YYYY-MM-DD). Giai đoạn đi một chiều register, battle, result, rest (PHASES). GuildWarHub giữ giai đoạn
//     đã chạy của từng tuần; bản dev nhảy tay (manual) thì giữ nguyên tới khi tuần sau tới.
//   - Ngày tính lượt (attackDay): ngày game cộng `#<bump>`; route dev nhảy lại 'battle' khi đang battle thì bump tăng, lượt mới.
//   - warId `<tuần>~<thế hệ>~<số cặp>`: thế hệ tăng khi bản dev quay tuần về register để ghép lại (không đụng DO cũ).
import { dayKey } from '@nxt/core';
import { economy, guildWarData, guildWarPhaseOf } from '@nxt/data';
import type { GuildWarData, GuildWarPhase } from '@nxt/data';
import { gameDayStart } from '../names';

export const PHASES: readonly GuildWarPhase[] = ['register', 'battle', 'result', 'rest'];
export const phaseIndex = (p: GuildWarPhase): number => PHASES.indexOf(p);
export const isPhase = (p: unknown): p is GuildWarPhase => typeof p === 'string' && (PHASES as readonly string[]).includes(p);

const DAY_MS = 86_400_000;

export const gwDay = (now: number): string => dayKey(now, economy.daily);

const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** Tuần, giai đoạn, mùa theo giờ thật. */
export function naturalPhase(now: number, d: GuildWarData = guildWarData): { week: string; phase: GuildWarPhase; season: number; day: string } {
  const day = gwDay(now);
  return { ...guildWarPhaseOf(day, d), day };
}

/** Mốc ms lúc giai đoạn (hay tuần) đổi lần kế tiếp sau now. */
export function nextPhaseAt(now: number, d: GuildWarData = guildWarData): number {
  const day = gwDay(now);
  const cur = guildWarPhaseOf(day, d);
  for (let i = 1; i <= 8; i++) {
    const x = addDays(day, i);
    const p = guildWarPhaseOf(x, d);
    if (p.phase !== cur.phase || p.week !== cur.week) return gameDayStart(x);
  }
  return gameDayStart(addDays(day, 1));
}

/** Mốc ms đầu ngày game kế tiếp (alarm đổi ngày: lượt mới, bang ảo đánh). */
export const nextDayAt = (now: number): number => gameDayStart(addDays(gwDay(now), 1));

/** Mùa của tuần week (YYYY-MM-DD thứ Hai). */
export const seasonOfWeek = (week: string, d: GuildWarData = guildWarData): number => guildWarPhaseOf(week, d).season;

export const attackDay = (now: number, bump: number): string => `${gwDay(now)}#${bump}`;

/** Tên GuildWarHub và GuildWarActor trước tiền tố cụm (`<cụm>/main`, `<cụm>/gw:<warId>`, Alpha giữ tên trần). */
export const HUB_NAME = 'main';
export const warName = (warId: string): string => `gw:${warId}`;
export const makeWarId = (week: string, gen: number, idx: number): string => `${week}~${gen}~${idx}`;
const WAR_ID_RE = /^\d{4}-\d{2}-\d{2}~\d{1,4}~\d{1,5}$/;
export const isWarId = (x: unknown): x is string => typeof x === 'string' && WAR_ID_RE.test(x);
