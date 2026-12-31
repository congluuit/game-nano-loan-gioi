// Tiện ích quanh DO WorldBoss: ngày game theo giờ server, stub của instance theo ngày, chốt ngày
// cho cron. Route, hook, cron đều gọi qua đây để cùng một cách đặt tên instance.
//   worldBossDay(now): ngày game lúc now (dayKey của core, mốc 05:00 giờ Việt Nam theo economy.daily).
//   worldBossStub(env, day, worldId): stub DO `<cụm>/wb:<ngày>` (Alpha `wb:<ngày>`).
//   settleWorldBoss(env, day, at?, worldId): chốt bảng sát thương ngày day của cụm và gửi thư thưởng hạng (alarm của DO, theo lô).
//     Cron 05:00 gọi cho ngày vừa hết của từng cụm đang mở. Ngày chưa hết thì trả ok false; gọi lại sau khi đã chốt thì already.
import { dayKey } from '@nxt/core';
import { economy } from '@nxt/data';
import type { Env } from '../env';
import { parseWorldName, worldBossName, worldName } from '../names';
import type { WorldBossSettle } from './WorldBoss';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export function worldBossDay(now: number): string {
  return dayKey(now, economy.daily);
}

/** Lúc bắt đầu ngày game day (mili giây): 05:00 giờ Việt Nam với cấu hình mặc định. */
export function dayStartsAt(day: string): number {
  return Date.parse(`${day}T00:00:00Z`) - (economy.daily.utcOffsetHours - economy.daily.resetHour) * HOUR_MS;
}

/** Lúc đổi boss (bắt đầu ngày game kế tiếp). */
export function dayEndsAt(day: string): number {
  return dayStartsAt(day) + DAY_MS;
}

/** Ngày game liền trước day. */
export function prevDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);
}

/** Ngày game từ tên instance `[<cụm>/]wb:<ngày>` (bỏ tiền tố cụm trước khi đọc); tên sai thì ném lỗi. */
export function dayOfName(full: string | undefined): string {
  const name = full === undefined ? undefined : parseWorldName(full).name;
  const day = name?.startsWith('wb:') ? name.slice(3) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`WorldBoss phải mở bằng idFromName(worldName(cụm, worldBossName(ngày))), nhận ${String(full)}`);
  return day;
}

/** Boss thế giới ngày day của cụm worldId (Alpha là ''). */
export function worldBossStub(env: Env, day: string, worldId: string) {
  return env.WORLD_BOSS.get(env.WORLD_BOSS.idFromName(worldName(worldId, worldBossName(day))));
}

export async function settleWorldBoss(env: Env, day: string, at: number = Date.now(), worldId = ''): Promise<WorldBossSettle> {
  return worldBossStub(env, day, worldId).settle(at);
}
