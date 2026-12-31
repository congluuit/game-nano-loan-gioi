// Thư và lệnh hệ thống mà GuildActor gửi sang PlayerActor.
//   syncCmd: guild_sync (tạo, vào, đổi chức, rời, bị đuổi, giải tán), kèm phí tạo bang khi tạo.
//   donateMail, refundMail: mảnh tướng tới người xin (mailId `gd:<opId>`), phần cho thừa trả lại người cho (`gdr:<opId>`).
//   bossKillMail: thưởng Boss Bang ngã cho mọi người đã đánh trong ngày (`gbk:<bang>:<ngày>`, guild.json boss.killReward).
// Chữ thư ở khối mail của packages/data/src/text/guild.vi.json (guildMailText), câu trong mã chỉ là dự phòng.
// Gửi bằng sendSystemMail của worldboss-mail.ts ('sent' | 'failed' | 'retry'); GuildActor giữ hàng chờ và gửi lại khi 'retry'.
import type { Command, GuildRole } from '@nxt/core';
import type { Reward } from '@nxt/data';
import { guildData, guildMailText, heroes } from '@nxt/data';
import type { SystemMailCmd } from './worldboss-mail';

export type GuildSyncCmd = Extract<Command, { kind: 'guild_sync' }>;
export type GuildSyncReason = NonNullable<GuildSyncCmd['reason']>;

export const GUILD_MAIL_SOURCE = 'guild';
const EXPIRE_DAYS = 14;

export function syncCmd(guild: { id: string; name: string; role: GuildRole } | null, reason: GuildSyncReason, cost?: Reward): GuildSyncCmd {
  return { kind: 'guild_sync', guild, reason, ...(cost && cost.length ? { cost: cost.map(r => ({ item: r.item, qty: r.qty })) } : {}) };
}

const heroName = (heroId: string): string => heroes[heroId]?.name ?? heroId;
const shard = (heroId: string, qty: number): Reward => [{ item: `manh_${heroId}`, qty }];

export function donateMail(opId: string, guildName: string, donor: string, heroId: string, qty: number): SystemMailCmd {
  return {
    kind: 'system_mail', mailId: `gd:${opId}`.slice(0, 80), source: GUILD_MAIL_SOURCE, expireDays: EXPIRE_DAYS,
    title: guildMailText('donate_title', 'Mảnh tướng từ bang'),
    body: guildMailText('donate_body', '{donor} ở bang {guild} tặng bạn {qty} mảnh {hero}.', { donor, guild: guildName, qty, hero: heroName(heroId) }),
    reward: shard(heroId, qty)
  };
}

export function refundMail(opId: string, heroId: string, qty: number): SystemMailCmd {
  return {
    kind: 'system_mail', mailId: `gdr:${opId}`.slice(0, 80), source: GUILD_MAIL_SOURCE, expireDays: EXPIRE_DAYS,
    title: guildMailText('refund_title', 'Trả lại mảnh tướng'),
    body: guildMailText('refund_body', 'Yêu cầu đã đủ mảnh hoặc không còn, {qty} mảnh {hero} được trả lại cho bạn.', { qty, hero: heroName(heroId) }),
    reward: shard(heroId, qty)
  };
}

export function bossKillMail(guildId: string, guildName: string, day: string, boss: string): SystemMailCmd {
  return {
    kind: 'system_mail', mailId: `gbk:${guildId}:${day}`, source: GUILD_MAIL_SOURCE, expireDays: EXPIRE_DAYS,
    title: guildMailText('boss_kill_title', 'Boss Bang đã ngã'),
    body: guildMailText('boss_kill_body', 'Bang {guild} đã hạ {boss} ngày {date}. Quà cho người đã ra tay.', {
      guild: guildName, boss: heroName(boss), date: `${day.slice(8, 10)}/${day.slice(5, 7)}`
    }),
    reward: guildData.boss.killReward.map(r => ({ item: r.item, qty: r.qty }))
  };
}
