// Xóa tài khoản tới hạn (xóa mọi nhân vật). cron.ts gọi runAccountDeletions(now, accountCronDeps(env))
// mỗi lần chạy. Với mỗi hẹn trong account_deletions có deleteAt <= now (cũ trước, tối đa limit mỗi lần, còn lại để lần sau):
//   0. đọc lại dòng hẹn ngay trước khi xóa state (hủy phút chót thì bỏ qua);
//   1. Lấy mọi nhân vật của tài khoản (account/roles.ts accountRoles: dòng roles, luôn kèm nhân vật cũ roleId = userId);
//   2. với từng nhân vật: đọc state (peekState) lấy bang đang ở; có bang thì gọi leaveGuild (api-guild cấp, thiếu thì bỏ qua có log);
//      leaveGuild lỗi thì để lần sau, không xóa nửa chừng; rồi PlayerActor.wipe(): xóa mọi bảng SQLite và alarm của DO;
//   3. D1 trong một batch: session, account (Google, Apple, Zalo), guest_device, user, user_legal, roles (đếm lại role_count của
//      máy chủ), dòng hẹn; ghi account_deletion_log không có định danh. Batch kiểm lại dòng hẹn còn và đã tới hạn, nên người vừa
//      hủy không bị xóa (DO đã wipe ở bước 2 thì nhân vật đó thành trống, như trước đây).
//   4. push: thiết bị của tài khoản và lựa chọn của mọi nhân vật.
// Bước nào lỗi thì giữ dòng hẹn, lần chạy sau làm lại (wipe và xóa D1 đều làm lại vô hại).
// Log chỉ ghi số lượng, không ghi id người chơi.
import { removeAccount as removePushAccount } from '../push/store';
import type { PlayerState } from '@nxt/core';
import type { Env } from '../env';
import { dueDeletions, getDeletion, getProviders, getUser, purgeUser } from '../account/store';
import { accountRoles } from '../account/roles';

export const ACCOUNT_CRON_LIMIT = 200;

export interface AccountCronDeps {
  db: D1Database;
  player: (playerId: string) => { peekState(): Promise<PlayerState>; wipe(): Promise<void> };
  /** Rời bang trước khi xóa (api-guild). Thiếu thì bỏ qua, bang tự dọn thành viên không còn tồn tại. */
  leaveGuild?: (playerId: string, guildId: string) => Promise<unknown>;
  limit?: number;
  log: (msg: string) => void;
}

export interface AccountCronReport {
  due: number;
  deleted: number;
  /** Đã hủy ngay trước lúc xóa (batch không khớp). */
  cancelled: number;
  failed: number;
  /** Số nhân vật đã wipe (mọi máy chủ). */
  roles?: number;
}

export function accountCronDeps(env: Env, extra?: Pick<AccountCronDeps, 'leaveGuild'>): AccountCronDeps {
  return {
    db: env.DB,
    player: id => env.PLAYER.get(env.PLAYER.idFromName(id)),
    leaveGuild: extra?.leaveGuild,
    log: msg => console.log(msg)
  };
}

export async function runAccountDeletions(now: number, deps: AccountCronDeps): Promise<AccountCronReport> {
  const rep: AccountCronReport = { due: 0, deleted: 0, cancelled: 0, failed: 0, roles: 0 };
  const due = await dueDeletions(deps.db, now, deps.limit ?? ACCOUNT_CRON_LIMIT);
  rep.due = due.length;
  let noGuildFn = 0;
  for (const d of due) {
    try {
      // Đọc lại hẹn ngay trước khi đụng gì: người chơi hủy trong lúc cron đang chạy thì dừng ở đây.
      const still = await getDeletion(deps.db, d.userId);
      if (!still || still.deleteAt > now) { rep.cancelled++; continue; }
      const [user, providers, roles] = await Promise.all([getUser(deps.db, d.userId), getProviders(deps.db, d.userId), accountRoles(deps.db, d.userId)]);
      for (const role of roles) {
        const actor = deps.player(role.roleId);
        const guildId = (await actor.peekState()).guild?.id ?? '';
        if (guildId) {
          if (deps.leaveGuild) await deps.leaveGuild(role.roleId, guildId);
          else noGuildFn++;
        }
        await actor.wipe();
        rep.roles = (rep.roles ?? 0) + 1;
      }
      const ok = await purgeUser(deps.db, d, now, !user || providers.length === 0, providers.map(p => p.provider), roles.map(r => r.serverId));
      // Ghép: xóa thiết bị nhận push và lựa chọn thông báo. Biên lai purchases, pay_orders giữ lại để đối soát.
      if (ok) {
        try {
          await removePushAccount(deps.db, d.userId, roles.map(r => r.roleId));
        } catch (e) {
          deps.log(`account cron: dọn push lỗi, bỏ qua: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      if (ok) rep.deleted++;
      else rep.cancelled++;
    } catch (e) {
      rep.failed++;
      deps.log(`account cron: một tài khoản lỗi, để lần sau: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (noGuildFn) deps.log(`account cron: ${noGuildFn} nhân vật đang ở bang, chưa có leaveGuild`);
  deps.log(`account cron: tới hạn ${rep.due}, đã xóa ${rep.deleted} (${rep.roles} nhân vật), hủy phút chót ${rep.cancelled}, lỗi ${rep.failed}`);
  return rep;
}
