// Gọi phòng Liên Hoan Bang từ chỗ khác. Worker thiếu binding GUILD_PARTY (test cũ) thì bỏ qua.
import type { Env } from './env';
import { guildPartyName } from './names';
import type { GuildPartyActor } from './objects/GuildPartyActor';

export function partyStub(env: Env, guildId: string): DurableObjectStub<GuildPartyActor> | null {
  const ns = env.GUILD_PARTY as Env['GUILD_PARTY'] | undefined;
  return ns && guildId ? ns.get(ns.idFromName(guildPartyName(guildId))) : null;
}

/** Xóa tài khoản: bỏ người này khỏi bàn tiệc và hàng chờ thư. Lỗi chỉ ghi log. */
export async function forgetPartyGuest(env: Env, guildId: string, playerId: string): Promise<void> {
  try {
    await partyStub(env, guildId)?.opsForget([playerId]);
  } catch (e) {
    console.error(`liên hoan bang: gỡ người chơi khỏi ${guildId} lỗi`, e);
  }
}
