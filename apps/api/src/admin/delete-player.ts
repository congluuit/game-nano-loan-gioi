// Admin xóa ngay một tài khoản (dọn tài khoản test sau khi deploy). Cùng các bước với xóa tới hạn của cron/account.ts nhưng không
// chờ hẹn: rời bang, xóa sạch Durable Object PlayerActor, xóa D1 (phiên, liên kết đăng nhập, thiết bị khách, user, hẹn xóa, khóa,
// thiết bị nhận push) rồi ghi account_deletion_log không có định danh. Biên lai purchases, pay_orders giữ lại để đối soát như cron.
// Người chơi dev_<x> (bản dev, không có dòng user) chỉ xóa state.
// Rời bang lỗi (trưởng bang còn thành viên, bang đã giải tán) thì bỏ qua: bang tự dọn thành viên không còn tồn tại.
import type { Env } from '../env';
import { getProviders, getUser } from '../account/store';
import { removePlayer as removePushPlayer } from '../push/store';
import { guildName } from '../names';
import { forgetPartyGuest } from '../guild-party';
import { forgetBan } from './bans';

export interface AdminDeleteResult {
  /** Có dòng user trong D1 (người chơi dev_<x> thì false). */
  hadUser: boolean;
  wasGuest: boolean;
  providers: string[];
  /** Bang người chơi đang ở lúc xóa; '' là không ở bang. */
  guild: string;
  /** Lỗi khi rời bang (đã bỏ qua); '' là rời được hoặc không ở bang. */
  guildError: string;
}

export async function adminDeletePlayer(env: Env, id: string, now = Date.now()): Promise<AdminDeleteResult> {
  const [user, providers] = await Promise.all([getUser(env.DB, id), getProviders(env.DB, id)]);
  const actor = env.PLAYER.get(env.PLAYER.idFromName(id));
  let guild = '';
  try {
    guild = (await actor.peekState()).guild?.id ?? '';
  } catch (e) {
    console.error('admin xóa: peekState lỗi, vẫn xóa', e);
  }
  let guildError = '';
  if (guild) {
    try {
      const op = await env.GUILD.get(env.GUILD.idFromName(guildName(guild))).leave(id);
      if (!op.ok) guildError = op.error;
    } catch (e) {
      guildError = e instanceof Error ? e.message : String(e);
    }
  }
  if (guild) await forgetPartyGuest(env, guild, id);
  await actor.wipe();
  // Như cron: khách là không có liên kết đăng nhập nào (khách đã liên kết Google vẫn giữ cờ isGuest).
  const wasGuest = !user || providers.length === 0;
  const names = providers.map(p => p.provider);
  if (user) {
    await env.DB.batch([
      env.DB.prepare('insert into "account_deletion_log" ("requestedAt", "deletedAt", "wasGuest", "providers") values (?1, ?1, ?2, ?3)')
        .bind(now, wasGuest ? 1 : 0, names.join(',')),
      env.DB.prepare('delete from "session" where "userId" = ?1').bind(id),
      env.DB.prepare('delete from "account" where "userId" = ?1').bind(id),
      env.DB.prepare('delete from "guest_device" where "userId" = ?1').bind(id),
      env.DB.prepare('delete from "account_deletions" where "userId" = ?1').bind(id),
      env.DB.prepare('delete from "user" where "id" = ?1').bind(id)
    ]);
  }
  await env.DB.prepare('DELETE FROM player_bans WHERE player_id = ?').bind(id).run();
  forgetBan(id);
  try {
    await removePushPlayer(env.DB, id);
  } catch (e) {
    console.error('admin xóa: dọn push lỗi, bỏ qua', e);
  }
  return { hadUser: !!user, wasGuest, providers: names, guild, guildError };
}
