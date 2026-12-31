// Liên Hoan Bang: lịch, mức mâm cỗ, chia quỹ lì xì. Luật phòng tiệc ở core party-room.ts, câu đố và đáp án
// ở packages/data/server (client không import được).
import { economy } from './items';
import { gameDayStart, gameWeekKey } from './game-time';
import type { Reward } from './items';
import json from './guild_party.json';
import textJson from './text/guild_party.vi.json';

export type PartyKind = 'hero' | 'shadow' | 'skill' | 'idiom';
export const PARTY_KINDS: readonly PartyKind[] = ['hero', 'shadow', 'skill', 'idiom'];

export interface PartyTier { id: string; points: number; reward: Reward }
export interface GuildPartyData {
  /** weekday theo Date.getUTCDay (0 là Chủ Nhật); lastStartMinutes: quá ngần này phút mà chưa đủ người thì thôi. */
  schedule: { weekday: number; hour: number; minute: number; minutes: number; lobbyMinutes: number; lastStartMinutes: number };
  minPlayers: number;
  questions: number;
  mix: Record<PartyKind, number>;
  seconds: { gather: number; question: number; reveal: number; feast: number; lixi: number };
  point: number;
  tiers: PartyTier[];
  fast: Reward[];
  fund: { item: string; perHead: number; min: number };
  absent: Reward;
  mailDays: number;
  virtual: { right: number; max: number };
}

export const guildPartyData = json as unknown as GuildPartyData;
export const guildPartyText = textJson as unknown as { ui: Record<string, string>; mail: Record<'title' | 'body' | 'absent_title' | 'absent_body', string>; [k: string]: unknown };

export interface PartyTimes {
  /** Tuần game (thứ Hai) của buổi tiệc. */
  week: string;
  openAt: number;
  startAt: number;
  lastStart: number;
  endAt: number;
}

const MIN = 60_000;

/** Buổi tiệc đang tới hoặc đang diễn ra tại now; qua giờ kết thúc thì trả buổi tuần sau. */
export function partyTimes(now: number, d: GuildPartyData = guildPartyData): PartyTimes {
  const s = d.schedule;
  const at = (t: number): PartyTimes => {
    const week = gameWeekKey(t, economy.daily);
    const day = gameDayStart(week, economy.daily) + ((s.weekday + 6) % 7) * 1440 * MIN;
    const startAt = day + ((s.hour - economy.daily.resetHour) * 60 + s.minute) * MIN;
    return { week, openAt: startAt - s.lobbyMinutes * MIN, startAt, lastStart: startAt + s.lastStartMinutes * MIN, endAt: startAt + s.minutes * MIN };
  };
  const cur = at(now);
  return now < cur.endAt ? cur : at(now + 7 * 1440 * MIN);
}

/** Số mức mâm cỗ đã mở với số điểm này. */
export function partyTier(score: number, d: GuildPartyData = guildPartyData): number {
  return d.tiers.filter(t => score >= t.points).length;
}

export function partyFund(heads: number, d: GuildPartyData = guildPartyData): number {
  return heads * d.fund.perHead;
}

/** Chia total cho n người, mỗi người ít nhất min, nhiều nhất khoảng hai lần mức trung bình còn lại; tổng đúng bằng total. */
export function splitFund(total: number, n: number, min: number, rng: () => number): number[] {
  if (n <= 0) return [];
  const out: number[] = [];
  let left = total;
  for (let i = n; i > 1; i--) {
    const top = Math.max(min, Math.min(Math.floor((left / i) * 2) - min, left - min * (i - 1)));
    const x = min + Math.floor(rng() * (top - min + 1));
    out.push(x);
    left -= x;
  }
  out.push(left);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export function validateGuildParty(itemIds: ReadonlySet<string>, d: GuildPartyData = guildPartyData): string[] {
  const errs: string[] = [];
  const reward = (where: string, r: Reward) => {
    if (!r.length) errs.push(`${where}: thiếu thưởng`);
    for (const x of r) if (!itemIds.has(x.item) || !Number.isInteger(x.qty) || x.qty <= 0) errs.push(`${where}: thưởng ${x.item} sai`);
  };
  const s = d.schedule;
  if (s.weekday < 0 || s.weekday > 6 || s.hour < economy.daily.resetHour || s.hour > 23) errs.push('schedule: ngày giờ sai');
  const run = d.seconds.gather + d.questions * (d.seconds.question + d.seconds.reveal) + d.seconds.feast + d.seconds.lixi;
  if (s.lastStartMinutes * 60 + run > s.minutes * 60) errs.push('schedule: bắt đầu trễ nhất thì tiệc quá giờ');
  if (PARTY_KINDS.reduce((n, k) => n + (d.mix[k] ?? 0), 0) !== d.questions) errs.push('mix: tổng khác số câu');
  d.tiers.forEach((t, i) => {
    reward(`mâm ${t.id}`, t.reward);
    if (t.points <= (d.tiers[i - 1]?.points ?? 0)) errs.push(`mâm ${t.id}: điểm phải tăng dần`);
  });
  if ((d.tiers.at(-1)?.points ?? 0) > d.minPlayers * d.questions * d.point) errs.push('tiers: bang đủ người tối thiểu không với tới mâm cuối');
  d.fast.forEach((r, i) => reward(`nhanh ${i + 1}`, r));
  reward('vắng mặt', d.absent);
  if (!itemIds.has(d.fund.item) || d.fund.min < 1 || d.fund.perHead < d.fund.min) errs.push('fund: số sai');
  return errs;
}
