// Bang chiến. Số liệu ở guildwar.json (lý do số ở $comment); server (ghi danh, ghép cặp, bản đồ,
// sao, nhật ký, thư thưởng tuần) ở apps/api (DO GuildWarHub và GuildWarActor); trận qua start_battle
// { mode: 'guild_war' } của @nxt/core (reducers/guildwar.ts).
// Quy ước:
//   - Lịch theo ngày game (economy.daily: 05:00 giờ Việt Nam đổi ngày như mọi nơi). schedule ghi thứ trong tuần (0 Chủ Nhật, 1 thứ
//     Hai, ...) của từng giai đoạn: register ghi danh (bang có từ minMembers thành viên; bang trưởng hay phó bang bấm), battle
//     đánh, result công bố và trao thưởng, rest nghỉ. Giai đoạn đổi đúng lúc đổi ngày game (guildWarNextAt). Khóa tuần là ngày
//     game thứ Hai đầu tuần (YYYY-MM-DD). Ghép cặp chạy lúc giai đoạn register kết thúc, theo tổng lực chiến đội phòng thủ của
//     topPower người mạnh nhất; số bang lẻ thì bang thừa gặp bang ảo do server sinh.
//   - Mùa seasonWeeks tuần tính từ epoch (thứ Hai, trùng mốc mùa nội dung season.json); tuần trước epoch tính là mùa 1. Bảng xếp
//     hạng bang theo điểm mùa: cộng guildWarPoints(win, stars) mỗi tuần.
//   - Bản đồ: mỗi bang một thành gates cổng, mỗi thành viên lúc ghép cặp giữ một ô phòng thủ (đội phòng thủ Đấu trường đã chụp).
//     Mỗi thành viên attacksPerDay lượt tấn công mỗi ngày đánh (server đếm, core không giữ). Sao của một lượt theo số tướng phe
//     ta còn sống khi thắng (stars: dòng đầu có alive không lớn hơn số còn sống, bảng xếp alive giảm dần); thua 0 sao. Ô giữ số
//     sao cao nhất từng bị lấy. Bang nhiều sao hơn thắng; bằng sao thì tổng thời gian các trận lấy sao ít hơn thắng.
//   - Thưởng lượt (guildWarAttackReward): perStar nhân số sao tăng thêm của ô (sao lượt này trừ prevStars); lượt không thêm sao
//     (thua, hay ô đã có bằng hoặc hơn) nhận lose. Thưởng tuần (guildWarWeekReward, server gửi thư lúc công bố): win hay lose
//     cộng perStar nhân số sao người đó đóng góp cả tuần, chỉ người đánh từ minAttacks lượt.
//   - Tiền currency chỉ có từ Bang chiến, đổi ở cửa hàng shop (shops.json).
//   - Tên bang ảo: guildWarPhantomNames (text/guildwar.vi.json phantom_names).
import { economy, mergeReward } from './items';
import type { EconomyDef, ItemId, Reward } from './items';
import type { FeatureId } from './unlocks';
import guildWarJson from './guildwar.json';
import guildWarText from './text/guildwar.vi.json';

export type GuildWarPhase = 'register' | 'battle' | 'result' | 'rest';

export interface GuildWarData {
  feature: FeatureId;
  currency: ItemId;
  /** Thứ Hai bắt đầu mùa 1 (YYYY-MM-DD, ngày game). */
  epoch: string;
  seasonWeeks: number;
  schedule: Record<GuildWarPhase, number[]>;
  minMembers: number;
  topPower: number;
  gates: number;
  attacksPerDay: number;
  /** Bảng sao theo số tướng còn sống, xếp alive giảm dần. */
  stars: { alive: number; stars: number }[];
  /** Tuần cuối mùa đánh ba đội: sao khi thắng 2 không và thắng 2 một (thua 0 sao). */
  multi: { sweep: number; close: number };
  attackReward: { perStar: Reward; lose: Reward };
  weekReward: { win: Reward; lose: Reward; perStar: Reward; minAttacks: number };
  /** Điểm mùa của bang mỗi tuần: win hay lose cộng perStar mỗi sao bang lấy được. */
  points: { win: number; lose: number; perStar: number };
  /** Id cửa hàng Bang Chiến (shops.json), bán bằng currency. */
  shop: string;
}

export const guildWarData = guildWarJson as unknown as GuildWarData;

/**
 * Tên bang ảo (bang server dựng khi số bang lẻ, soi gương bang thừa): giọng hài như tên bang gợi ý, dài như tên bang thật (2 đến
 * 14 ký tự). Chữ ở text/guildwar.vi.json phantom_names; server chọn tất định theo warId (apps/api guildwar/snapshot.ts).
 */
export const guildWarPhantomNames: readonly string[] = (guildWarText as { phantom_names?: string[] }).phantom_names ?? [];

const DAY_MS = 86400000;
const HOUR_MS = 3600000;

const times = (r: Reward, n: number): Reward => r.map(x => ({ item: x.item, qty: x.qty * n }));

/** Số sao của một trận thắng còn alive tướng sống (thua là 0). */
export function guildWarStars(win: boolean, alive: number, d: GuildWarData = guildWarData): number {
  if (!win) return 0;
  return d.stars.find(s => alive >= s.alive)?.stars ?? 0;
}

/** Tuần week là vòng cuối mùa, cặp đấu dựng trong tuần đó đánh ba đội thắng 2. */
export const guildWarMultiWeek = (week: string, d: GuildWarData = guildWarData): boolean => guildWarWeekOfSeason(week, d) === d.seasonWeeks;

/** Số sao của một lượt ba đội có kết quả từng trận results. */
export function guildWarMultiStars(results: readonly boolean[], d: GuildWarData = guildWarData): number {
  const wins = results.filter(Boolean).length;
  return wins < 2 ? 0 : results.length === wins ? d.multi.sweep : d.multi.close;
}

/** Số sao tối đa một ô (dòng đầu bảng sao). */
export function guildWarMaxStars(d: GuildWarData = guildWarData): number {
  return Math.max(0, ...d.stars.map(s => s.stars));
}

/**
 * Thưởng một lượt tấn công: gained là số sao tăng thêm của ô (stars - prevStars, không âm). gained dương thì perStar x gained,
 * không thì lose (thua hay ô đã có bằng hoặc hơn số sao lượt này).
 */
export function guildWarAttackReward(stars: number, prevStars: number, d: GuildWarData = guildWarData): { gained: number; reward: Reward } {
  const gained = Math.max(0, Math.floor(stars) - Math.max(0, Math.floor(prevStars)));
  return { gained, reward: gained > 0 ? times(d.attackReward.perStar, gained) : times(d.attackReward.lose, 1) };
}

/**
 * Thưởng tuần (thư lúc công bố): win hay lose cộng perStar x myStars (sao người đó đóng góp, tức tổng gained cả tuần). Người đánh
 * ít hơn minAttacks lượt không nhận gì (rỗng).
 */
export function guildWarWeekReward(win: boolean, myStars: number, myAttacks: number, d: GuildWarData = guildWarData): Reward {
  const w = d.weekReward;
  if (!(myAttacks >= w.minAttacks)) return [];
  const stars = Math.max(0, Math.floor(myStars));
  return mergeReward([...(win ? w.win : w.lose), ...times(w.perStar, stars)]);
}

/** Điểm mùa một tuần của bang (bảng xếp hạng): thắng hay thua cộng perStar x số sao bang lấy được. */
export function guildWarPoints(win: boolean, stars: number, d: GuildWarData = guildWarData): number {
  return (win ? d.points.win : d.points.lose) + d.points.perStar * Math.max(0, Math.floor(stars));
}

const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Ngày game (YYYY-MM-DD) của mốc now, cùng cách dayKey của @nxt/core (lùi resetHour giờ theo múi utcOffsetHours). */
export function guildWarDayOf(now: number, daily: EconomyDef['daily'] = economy.daily): string {
  return isoDay(now + (daily.utcOffsetHours - daily.resetHour) * HOUR_MS);
}

/** Mốc ms bắt đầu ngày game day (05:00 giờ Việt Nam với cấu hình mặc định). */
export function guildWarDayStart(day: string, daily: EconomyDef['daily'] = economy.daily): number {
  return dayMs(day) - (daily.utcOffsetHours - daily.resetHour) * HOUR_MS;
}

/** Giai đoạn của thứ dow (0 Chủ Nhật); thứ không có trong schedule là rest. */
function phaseOfDow(dow: number, d: GuildWarData): GuildWarPhase {
  return (Object.keys(d.schedule) as GuildWarPhase[]).find(p => d.schedule[p].includes(dow)) ?? 'rest';
}

/**
 * Khóa tuần (YYYY-MM-DD của thứ Hai đầu tuần), giai đoạn và số mùa theo ngày game day (YYYY-MM-DD). day sai dạng thì coi như
 * epoch (thứ Hai, register, mùa 1).
 */
export function guildWarPhaseOf(day: string, d: GuildWarData = guildWarData): { week: string; phase: GuildWarPhase; season: number } {
  let t = dayMs(day);
  if (Number.isNaN(t)) t = dayMs(d.epoch);
  const dow = new Date(t).getUTCDay();
  const mondayMs = t - ((dow + 6) % 7) * DAY_MS;
  const weeks = Math.floor((mondayMs - dayMs(d.epoch)) / (7 * DAY_MS));
  return { week: isoDay(mondayMs), phase: phaseOfDow(dow, d), season: Math.max(1, Math.floor(weeks / d.seasonWeeks) + 1) };
}

/** Thứ tự tuần trong mùa (1 tới seasonWeeks) của khóa tuần week; tuần trước epoch là 1. */
export function guildWarWeekOfSeason(week: string, d: GuildWarData = guildWarData): number {
  const weeks = Math.floor((dayMs(week) - dayMs(d.epoch)) / (7 * DAY_MS));
  return weeks < 0 ? 1 : (weeks % d.seasonWeeks) + 1;
}

/** Mốc ms giai đoạn kế bắt đầu (lúc đổi ngày game đầu tiên sang giai đoạn khác giai đoạn lúc now), cho đồng hồ đếm ngược. */
export function guildWarNextAt(now: number, d: GuildWarData = guildWarData, daily: EconomyDef['daily'] = economy.daily): number {
  return guildWarAt(now, d, daily).nextAt;
}

/** Bang chiến lúc now: ngày game, tuần, giai đoạn, mùa, giai đoạn kế và mốc ms của nó. */
export function guildWarAt(now: number, d: GuildWarData = guildWarData, daily: EconomyDef['daily'] = economy.daily): {
  day: string; week: string; phase: GuildWarPhase; season: number; next: GuildWarPhase; nextAt: number;
} {
  const day = guildWarDayOf(now, daily);
  const cur = guildWarPhaseOf(day, d);
  const t = dayMs(day);
  for (let k = 1; k <= 7; k++) {
    const nextDay = isoDay(t + k * DAY_MS);
    const p = phaseOfDow(new Date(t + k * DAY_MS).getUTCDay(), d);
    if (p !== cur.phase) return { day, ...cur, next: p, nextAt: guildWarDayStart(nextDay, daily) };
  }
  // Cả tuần một giai đoạn (dữ liệu hỏng): giai đoạn kế là cùng giai đoạn ngày mai.
  return { day, ...cur, next: cur.phase, nextAt: guildWarDayStart(isoDay(t + DAY_MS), daily) };
}

export function validateGuildWar(
  d: GuildWarData, itemIds: ReadonlySet<string>, features: ReadonlySet<string>, shops?: ReadonlySet<string>
): string[] {
  const errs: string[] = [];
  if (!features.has(d.feature)) errs.push(`tính năng ${d.feature} không có trong unlocks.json`);
  if (!itemIds.has(d.currency)) errs.push(`tiền ${d.currency} không có`);
  if (shops && !shops.has(d.shop)) errs.push(`shop ${d.shop} không có trong shops.json`);
  const days = Object.values(d.schedule).flat().sort();
  if (days.join() !== '0,1,2,3,4,5,6') errs.push('schedule phải phủ đúng 7 ngày, không trùng');
  if (!(d.schedule.battle.length > 0 && d.schedule.register.length > 0)) errs.push('schedule cần ít nhất một ngày register và battle');
  if (!(d.minMembers >= 1 && d.topPower >= 1 && d.gates >= 1 && d.attacksPerDay >= 1 && d.seasonWeeks >= 1)) errs.push('số không hợp lệ');
  const e = Date.parse(`${d.epoch}T00:00:00Z`);
  if (Number.isNaN(e) || new Date(e).getUTCDay() !== 1) errs.push(`epoch ${d.epoch} phải là thứ Hai`);
  if (d.stars.length === 0) errs.push('bảng sao rỗng');
  for (let i = 0; i < d.stars.length; i++) {
    const s = d.stars[i]!;
    if (!(Number.isInteger(s.alive) && s.alive >= 1 && Number.isInteger(s.stars) && s.stars >= 1)) errs.push(`sao dòng ${i + 1} không hợp lệ`);
    const prev = d.stars[i - 1];
    if (prev && !(prev.alive > s.alive && prev.stars > s.stars)) errs.push(`sao dòng ${i + 1} phải giảm dần theo alive và stars`);
  }
  const top = guildWarMaxStars(d);
  if (!(Number.isInteger(d.multi.close) && Number.isInteger(d.multi.sweep) && d.multi.close >= 1 && d.multi.sweep > d.multi.close && d.multi.sweep <= top)) errs.push('multi: sweep phải hơn close, từ 1 tới số sao tối đa');
  const rewards: [string, Reward][] = [
    ['attackReward.perStar', d.attackReward.perStar], ['attackReward.lose', d.attackReward.lose],
    ['weekReward.win', d.weekReward.win], ['weekReward.lose', d.weekReward.lose], ['weekReward.perStar', d.weekReward.perStar]
  ];
  for (const [at, r] of rewards) {
    for (const x of r) {
      if (!itemIds.has(x.item)) errs.push(`${at}: ${x.item} không có`);
      if (!(Number.isInteger(x.qty) && x.qty > 0)) errs.push(`${at}: qty phải nguyên dương`);
    }
  }
  if (!(Number.isInteger(d.weekReward.minAttacks) && d.weekReward.minAttacks >= 0)) errs.push('weekReward.minAttacks không hợp lệ');
  const p = d.points;
  if (!(p && p.win > p.lose && p.lose >= 0 && p.perStar >= 0)) errs.push('points: win phải hơn lose, không âm');
  return errs;
}
