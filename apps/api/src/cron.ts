// Việc định kỳ. wrangler.toml [triggers] crons chạy scheduled theo giờ UTC:
// 05:00 giờ Việt Nam là 22:00 UTC hôm trước. Logic ở cron/run.ts (chốt bảng boss ngày, Boss thế giới, gate tuần, arena mùa;
// dọn phiên auth; ghi live:events), ở đây chỉ dựng phụ thuộc từ Env.
// Chốt bảng, Boss thế giới, Giải Đỉnh Cao, Bang chiến chạy cho từng cụm đang mở (servers/world-objects.ts activeWorlds:
// world_id khác nhau của máy chủ open, full, hidden, maintenance; sổ lỗi thì chỉ cụm Alpha).
import { defaultContent, VIRTUAL_CRON } from '@nxt/core';
import type { Env } from './env';
import { boardPeriod } from './names';
import { runCron } from './cron/run';
import type { CronDeps } from './cron/run';
import { settleBoard } from './objects/board-settle';
import { settleWorldBoss } from './objects/worldboss-ops';
import { pumpMailJobs } from './admin/mail-jobs';
import { accountCronDeps, runAccountDeletions } from './cron/account';
import { purgeExpired } from './auth/oauth/store';
import { guildName } from './names';
import { forgetPartyGuest } from './guild-party';
import { activeWorlds } from './servers/world-objects';
import { refreshContent } from './content-live';

/** Lịch soát biên lai kẹt (wrangler.toml [triggers] mọi môi trường). */
export const PURCHASE_WATCH_CRON = '15,45 * * * *';

/**
 * Lịch riêng của tin toàn server (boss mới, sự kiện, mùa, lễ), 08:00 giờ Việt Nam là 01:00 UTC. Cron 05:00 nằm
 * trong giờ yên lặng (22 đến 8 giờ) nên không gửi tin toàn server nữa; cron này chỉ gửi tin, không chạy lại việc ngày.
 */
export const PUSH_CRON = '0 1 * * *';

/** Xóa phiên và mã xác minh hết hạn (better-auth lưu ngày dạng chuỗi ISO trên D1, so chuỗi được). */
export async function purgeAuth(db: D1Database, now: number): Promise<number> {
  const iso = new Date(now).toISOString();
  const [s, v] = await db.batch([
    db.prepare('delete from "session" where "expiresAt" < ?1').bind(iso),
    db.prepare('delete from "verification" where "expiresAt" < ?1').bind(iso)
  ]);
  return (s?.meta.changes ?? 0) + (v?.meta.changes ?? 0);
}

export function cronDeps(env: Env, worlds: readonly string[] = ['']): CronDeps {
  return {
    content: defaultContent(),
    kv: env.CONTENT,
    period: boardPeriod,
    worlds,
    // Chốt bảng theo hạng (objects/board-settle.ts) và Boss thế giới của ngày (objects/worldboss-ops.ts); cả hai gọi lại không gửi trùng.
    settleBoard: (board, period, worldId) => settleBoard(env, board, period, Date.now(), worldId),
    settleWorldBoss: (day, worldId) => settleWorldBoss(env, day, Date.now(), worldId),
    purgeAuth: now => purgeAuth(env.DB, now),
    // Chốt Đua Top của lượt sự kiện đã hết (events/board.ts, tự bỏ lượt đã chốt). Hàm không ném nên bảng lỗi ném ở đây
    // để báo cáo cron ghi failed.
    settleEvents: async now => {
      const { settleEventBoards } = await import('./events/board');
      const rep = await settleEventBoards(env, now, { worlds });
      if (rep.failed.length > 0) throw new Error(`${rep.failed.length} bảng lỗi: ${rep.failed.slice(0, 3).join(', ')}`);
      return rep;
    },
    log: msg => console.log(msg)
  };
}

export async function scheduled(controller: ScheduledController, env: Env, _ctx: ExecutionContext): Promise<void> {
  const now = Math.max(Date.now(), controller.scheduledTime);
  // Nội dung theo KV: việc định kỳ dùng bản KV hiện hành.
  await refreshContent(env);
  // Cron 10 phút của người chơi ảo (chỉ dev, staging) chỉ chạy lịch người ảo, không chạy việc ngày.
  if (controller.cron === VIRTUAL_CRON) {
    await step('người chơi ảo', async () => (await import('./virtual/tick')).runVirtualTick(env, now));
    return;
  }
  // Cron nửa giờ chỉ soát biên lai pending kẹt (purchases/watch.ts), không chạy việc ngày.
  if (controller.cron === PUSH_CRON) {
    await step('thông báo toàn server (boss mới, sự kiện)', async () => (await import('./push/broadcast')).runPushBroadcast(env, now));
    return;
  }
  if (controller.cron === PURCHASE_WATCH_CRON) {
    await step('soát biên lai kẹt', async () => (await import('./purchases/watch')).watchStuckPurchases(env, now));
    return;
  }
  let worlds: string[] = [''];
  try {
    worlds = await activeWorlds(env);
  } catch (e) {
    console.error(`cron: đọc sổ máy chủ lỗi, chỉ chạy cụm Alpha: ${e instanceof Error ? e.message : String(e)}`);
  }
  await runCron(now, cronDeps(env, worlds));
  // Ghép: mỗi việc bọc riêng để việc này lỗi không chặn việc kia.
  await step('thư hàng loạt', () => pumpMailJobs(env));
  await step('xóa tài khoản tới hạn', () => runAccountDeletions(now, accountCronDeps(env, {
    leaveGuild: async (playerId, guildId) => {
      const res = await env.GUILD.get(env.GUILD.idFromName(guildName(guildId))).leave(playerId);
      await forgetPartyGuest(env, guildId, playerId);
      return res;
    }
  })));
  await step('dọn state và ticket OAuth', () => purgeExpired(env.DB, now));
  await step('dọn đội qua ải cũ', async () => (await import('./stage-teams')).purgeStageTeams(env.DB, now));
  await step('dọn ảnh chụp Giải Cân Não', async () => (await import('./duel')).purgeDuelGhosts(env.DB, now));
  await step('dọn sạp Chợ Phiên', async () => (await import('./market/store')).purgeMarketStalls(env.DB, now, worlds));
  await step('dọn điểm Tiện Nghi', async () => (await import('./dorm/store')).purgeDormPoints(env.DB, now));
  await step('dọn dấu nhập mã giới thiệu', async () => (await import('./referral/store')).purgeReferralSource(env.DB, now));
  // Chọn, công bố Đề Tuyển và trả thưởng tác giả theo cụm.
  for (const w of worlds) await step(`Đề Tuyển${w ? ` cụm ${w}` : ''}`, async () => (await import('./ugc/weekly')).runUgcWeekly(env, now, w));
  await step('dọn đề cũ', async () => (await import('./ugc/store')).purgeUgc(env.DB, now));
  await step('dọn lỗi client cũ', async () => (await import('./errors/store')).purgeClientErrors(env.DB, now));
  // Đánh thức Giải Đỉnh Cao của tuần (tự chốt người, đặt alarm các vòng) kể cả khi chưa ai mở màn giải. Mỗi cụm.
  for (const w of worlds) {
    await step(`Giải Đỉnh Cao tuần${w ? ` cụm ${w}` : ''}`, async () => {
      const { hasSummit, summitOf } = await import('./summit/ops');
      if (!hasSummit(env)) return 'không có binding';
      const { weekAt } = await import('./summit/schedule');
      const week = weekAt(now);
      return summitOf(env, week, w).touch(week);
    });
  }
  // Đánh thức GuildWarHub của từng cụm (hub tự đẩy vòng tuần bằng alarm sau lần chạm đầu, cụm mới chưa ai mở màn Bang
  // chiến thì cron chạm hộ).
  for (const w of worlds) {
    await step(`Bang chiến${w ? ` cụm ${w}` : ''}`, async () => {
      if (!(env as { GUILD_WAR_HUB?: unknown }).GUILD_WAR_HUB) return 'không có binding';
      const { hubOf } = await import('./guildwar/ops');
      return (await hubOf(env, w).view('')).phase;
    });
  }
}

async function step(name: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    const r = await fn();
    console.log(`cron: ${name} xong`, r ?? '');
  } catch (e) {
    console.error(`cron: ${name} lỗi: ${e instanceof Error ? e.message : String(e)}`);
  }
}
