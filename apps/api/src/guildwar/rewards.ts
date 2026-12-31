// Thư thưởng tuần Bang chiến. Thưởng theo guildWarWeekReward của @nxt/data (thắng hay thua, cộng phần mỗi
// sao người đó góp; chỉ người đánh từ minAttacks lượt). Hòa tính như thua. mailId `gw:<tuần>` (core chống lặp theo mailId); bản dev ghép lại tuần (thế hệ gen > 0) thì `gw:<tuần>~<gen>`.
import { guildWarData, guildWarWeekReward } from '@nxt/data';
import type { GuildWarData, Reward } from '@nxt/data';
import type { SystemMail } from '../mail';
import type { Side, WarContrib, WarFinal } from './war-core';

export const MAIL_SOURCE = 'guildwar';

/** Thưởng tuần của một người; null là không đủ lượt. */
export function weekRewardOf(win: boolean, stars: number, attacks: number, d: GuildWarData = guildWarData): Reward | null {
  const r = guildWarWeekReward(win, stars, attacks, d);
  return r.length ? r : null;
}

const shortDay = (day: string): string => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** Thư cho mọi người có ô của bên real (bang ảo không nhận). */
export function weekMails(week: string, f: WarFinal, names: { a: string; b: string }, sides: readonly Side[], d: GuildWarData = guildWarData, gen = 0):
  { playerId: string; mailId: string; mail: SystemMail }[] {
  const out: { playerId: string; mailId: string; mail: SystemMail }[] = [];
  const mailId = gen > 0 ? `gw:${week}~${gen}` : `gw:${week}`;
  for (const c of f.contrib) {
    if (!sides.includes(c.side)) continue;
    const win = f.winner === c.side;
    const reward = weekRewardOf(win, c.stars, c.attacks, d);
    if (!reward) continue;
    out.push({ playerId: c.playerId, mailId, mail: { ...mailOf(week, f, names, c, win, reward), mailId } });
  }
  return out;
}

function mailOf(week: string, f: WarFinal, names: { a: string; b: string }, c: WarContrib, win: boolean, reward: Reward): SystemMail {
  const us = c.side;
  const them: Side = us === 'a' ? 'b' : 'a';
  const verdict = win ? 'thắng' : f.winner === '' ? 'hòa' : 'thua';
  return {
    mailId: `gw:${week}`, source: MAIL_SOURCE,
    title: `Bang chiến tuần ${shortDay(week)}: ${win ? 'Thắng' : f.winner === '' ? 'Hòa' : 'Thua'}`,
    body: `${names[us]} ${verdict} ${names[them]} với ${f[us].stars} sao so với ${f[them].stars} sao. Bạn đánh ${c.attacks} lượt, góp ${c.stars} sao. Phần thưởng tuần gửi kèm thư này.`,
    reward, expireDays: 7
  };
}
