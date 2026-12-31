// Việc chung của route Bang chiến và lịch người ảo: bối cảnh người chơi (bang, chức vụ, số thành viên,
// mở tính năng), dựng GuildWarStatus từ GuildWarHub và GuildWarActor (matching: bang đã ghi danh đang chờ ghép, theo HubView.matching),
// ghi danh với cùng luật cho người thật và người ảo.
// Mỗi cụm một GuildWarHub (`<cụm>/main`) và các cặp `<cụm>/gw:<warId>` (id cặp trùng giữa các cụm nên tên phải có cụm).
// worldId mặc định '' (Alpha) chỉ để code ngoài vùng api-world (virtual/guildwar.ts) chưa truyền cụm vẫn biên dịch.
import { defaultContent, isUnlocked } from '@nxt/core';
import type { GuildRole, GuildWarStatus, PlayerState } from '@nxt/core';
import { guildWarData } from '@nxt/data';
import type { Env } from '../env';
import { guildName, worldName } from '../names';
import { registerLock } from './hub-core';
import { HUB_NAME, warName } from './schedule';

export const hubOf = (env: Env, worldId = '') => env.GUILD_WAR_HUB.get(env.GUILD_WAR_HUB.idFromName(worldName(worldId, HUB_NAME)));
export const warOf = (env: Env, warId: string, worldId = '') => env.GUILD_WAR.get(env.GUILD_WAR.idFromName(worldName(worldId, warName(warId))));

export interface WarPlayer {
  playerId: string;
  state: PlayerState;
  /** Bang đang ở theo GuildActor (rỗng là không ở bang nào). */
  guildId: string;
  role: GuildRole | '';
  guildName: string;
  badge: string;
  members: number;
  unlocked: boolean;
}

export async function warPlayer(env: Env, playerId: string, state?: PlayerState): Promise<WarPlayer> {
  const s = state ?? (await env.PLAYER.get(env.PLAYER.idFromName(playerId)).peekState());
  let gid = s.guild?.id ?? '';
  if (!gid) {
    const row = await env.DB.prepare('SELECT guild_id FROM guild_players WHERE player_id = ?1').bind(playerId).first<{ guild_id: string }>();
    gid = row?.guild_id ?? '';
  }
  const content = defaultContent();
  const base: WarPlayer = { playerId, state: s, guildId: '', role: '', guildName: '', badge: '', members: 0, unlocked: isUnlocked(guildWarData.feature, s, content) };
  if (!gid) return base;
  const member = await env.GUILD.get(env.GUILD.idFromName(guildName(gid))).memberOf(playerId);
  if (!member) return base;
  const g = await env.DB.prepare("SELECT name, badge, member_count FROM guilds WHERE id = ?1 AND status = 'active'").bind(gid)
    .first<{ name: string; badge: string; member_count: number }>();
  return { ...base, guildId: gid, role: member.role, guildName: g?.name ?? '', badge: g?.badge ?? '', members: g?.member_count ?? 0 };
}

export async function warStatus(env: Env, p: WarPlayer, worldId = ''): Promise<GuildWarStatus> {
  const v = await hubOf(env, worldId).view(p.guildId);
  const lock = registerLock({ phase: v.phase, registered: v.registered, inGuild: !!p.guildId, role: p.role, members: p.members, unlocked: p.unlocked });
  const out: GuildWarStatus = {
    week: v.week, season: v.season, phase: v.phase, nextAt: v.nextAt, registered: v.registered, matching: !!p.guildId && v.matching,
    canRegister: !lock, registerLock: lock, match: null, attacksLeft: 0
  };
  if (v.warId && p.guildId) {
    const w = await warOf(env, v.warId, worldId).status(p.guildId, p.playerId);
    if (w) {
      out.match = { warId: w.warId, us: w.us, them: w.them };
      out.attacksLeft = w.attacksLeft;
      if (w.result) out.result = w.result;
    }
  }
  return out;
}

export type RegisterResult = { ok: true } | { ok: false; status: 400 | 403 | 404 | 409; error: string };

/** Ghi danh bang của người p (cùng luật cho người thật và người ảo). */
export async function registerFor(env: Env, p: WarPlayer, worldId = ''): Promise<RegisterResult> {
  const hub = hubOf(env, worldId);
  const v = await hub.view(p.guildId);
  const lock = registerLock({ phase: v.phase, registered: v.registered, inGuild: !!p.guildId, role: p.role, members: p.members, unlocked: p.unlocked });
  if (lock) return { ok: false, status: !p.guildId ? 404 : lock.includes('bang trưởng') ? 403 : 409, error: lock };
  return hub.register(p.guildId, p.guildName, p.badge, p.playerId);
}
