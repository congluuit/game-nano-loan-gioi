// Thư của boss thế giới: dựng lệnh system_mail cho thư ngã boss (mailId `wb:<ngày>`) và thư
// thưởng hạng ngày (`wbr:<ngày>`), gửi tới PlayerActor.system. Chữ và thưởng ở @nxt/data online/worldboss.
// sendSystemMail trả 'sent' (đã gửi, hoặc đã có từ trước vì system_mail chống lặp theo mailId), 'failed' (core từ chối, gửi lại
// cũng vậy), 'retry' (lỗi mạng hay DO bận, gửi lại sau). Khi api-leaderboard có tiện ích gửi thư hàng loạt chung thì đổi sang đó.
import type { Command } from '@nxt/core';
import { economy, heroes, onlineWorldBoss, worldBossRankReward, worldBossText } from '@nxt/data';
import type { WorldBossMailText } from '@nxt/data';
import type { Env } from '../env';

export type SystemMailCmd = Extract<Command, { kind: 'system_mail' }>;
export type MailSend = 'sent' | 'failed' | 'retry';

const bossName = (boss: string): string => heroes[boss]?.name ?? boss;

/** Giờ:phút theo giờ địa phương của game (economy.daily.utcOffsetHours). */
function clock(at: number): string {
  const d = new Date(at + economy.daily.utcOffsetHours * 3_600_000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** Ngày dạng dd/mm cho chữ thư. */
const shortDay = (day: string): string => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

function mailCmd(mailId: string, t: WorldBossMailText, vars: Record<string, string | number>, reward: SystemMailCmd['reward']): SystemMailCmd {
  return {
    kind: 'system_mail', mailId, source: t.source, title: worldBossText(t.title, vars), body: worldBossText(t.body, vars),
    reward: reward.map(r => ({ item: r.item, qty: r.qty })), expireDays: t.expireDays
  };
}

export function killMailCmd(day: string, boss: string, killedAt: number): SystemMailCmd {
  const d = onlineWorldBoss;
  return mailCmd(`wb:${day}`, d.killMail, { boss: bossName(boss), day: shortDay(day), time: clock(killedAt) }, d.killReward);
}

export function rankMailCmd(day: string, boss: string, rank: number): SystemMailCmd {
  const d = onlineWorldBoss;
  return mailCmd(`wbr:${day}`, d.rankMail, { boss: bossName(boss), day: shortDay(day), rank }, worldBossRankReward(rank, d));
}

export async function sendSystemMail(env: Env, playerId: string, cmd: SystemMailCmd): Promise<MailSend> {
  try {
    const res = await env.PLAYER.get(env.PLAYER.idFromName(playerId)).system(cmd);
    if (res.ok) return 'sent';
    console.error(`system_mail ${cmd.mailId} cho ${playerId}: ${res.error}`);
    return 'failed';
  } catch (e) {
    console.error(`system_mail ${cmd.mailId} cho ${playerId}: lỗi gửi`, e);
    return 'retry';
  }
}
