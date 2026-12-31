// game-time.ts thay năm bản chép tay của core (dayKey, weekKey, dayStart ở events, weekly, events-chain, live, msIntoGameDay ở
// shops) và mốc 21:00 cứng UTC+7 của Đấu trường. Bản cũ chép nguyên văn dưới đây để so từng mốc trên dải thời gian dài.
import { describe, expect, it } from 'vitest';
import { arenaData, economy, gameDayKey, gameDayStart, gameWeekKey, msIntoGameDay, seatDayKey, seatNextDailyAt } from '../src';
import type { GameDaily } from '../src';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

// Bản cũ (trước)
function oldDayKey(nowMs: number, daily: GameDaily): string {
  const shifted = nowMs + (daily.utcOffsetHours - daily.resetHour) * HOUR_MS;
  const d = new Date(shifted);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function oldWeekKey(now: number, daily: GameDaily): string {
  const day = oldDayKey(now, daily);
  const d = new Date(`${day}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}
function oldDayStart(day: string, daily: GameDaily): number {
  const { utcOffsetHours, resetHour } = daily;
  return Date.parse(`${day}T00:00:00Z`) - (utcOffsetHours - resetHour) * HOUR_MS;
}
function oldMsIntoGameDay(now: number, daily: GameDaily): number {
  const { utcOffsetHours, resetHour } = daily;
  const x = (now + (utcOffsetHours - resetHour) * HOUR_MS) % DAY_MS;
  return x < 0 ? x + DAY_MS : x;
}
function oldSeatDayKey(now: number): string {
  const VN = 7 * 3600000;
  const shifted = now + VN - arenaData.seats.dailyHour * 3600000;
  return new Date(shifted).toISOString().slice(0, 10);
}
function oldSeatNextDailyAt(now: number): number {
  const key = oldSeatDayKey(now);
  return Date.parse(`${key}T00:00:00Z`) + DAY_MS + arenaData.seats.dailyHour * 3600000 - 7 * 3600000;
}

/** Mốc thử: 2024 tới 2032, bước lẻ 97 phút 13 giây cộng các mốc sát giờ reset và nửa đêm. */
function stamps(): number[] {
  const out: number[] = [];
  const from = Date.UTC(2024, 0, 1), to = Date.UTC(2032, 0, 1);
  for (let t = from; t < to; t += 97 * 60_000 + 13_000) out.push(t);
  for (let d = Date.UTC(2026, 0, 1); d < Date.UTC(2027, 0, 1); d += DAY_MS) {
    for (const h of [-7, -2, 0, 5, 14, 21, 22]) for (const e of [-1, 0, 1]) out.push(d + h * HOUR_MS + e);
  }
  return out;
}

describe('gameTime khớp bản chép tay cũ', () => {
  const configs: GameDaily[] = [economy.daily, { resetHour: 0, utcOffsetHours: 0 }, { resetHour: 4, utcOffsetHours: -5 }, { resetHour: 23, utcOffsetHours: 9 }];
  const all = stamps();

  it('gameDayKey, gameWeekKey, msIntoGameDay, gameDayStart cho cùng kết quả trên mọi mốc thử', () => {
    const bad: string[] = [];
    for (const daily of configs) {
      for (const t of all) {
        const day = oldDayKey(t, daily);
        if (gameDayKey(t, daily) !== day || gameWeekKey(t, daily) !== oldWeekKey(t, daily)
          || msIntoGameDay(t, daily) !== oldMsIntoGameDay(t, daily) || gameDayStart(day, daily) !== oldDayStart(day, daily)) {
          bad.push(`${JSON.stringify(daily)} ${t}`);
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect(Number.isNaN(gameDayStart('hong', economy.daily))).toBe(true);
  });

  it('Đấu trường: seatDayKey, seatNextDailyAt theo economy.daily cho cùng kết quả với bản cứng UTC+7', () => {
    expect(economy.daily.utcOffsetHours).toBe(7);
    const bad = all.filter(t => seatDayKey(t) !== oldSeatDayKey(t) || seatNextDailyAt(t) !== oldSeatNextDailyAt(t));
    expect(bad.slice(0, 5)).toEqual([]);
  });
});
