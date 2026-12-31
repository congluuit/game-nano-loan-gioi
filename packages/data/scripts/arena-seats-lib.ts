// Cân bằng Đấu trường bậc thang (arena.json khóa seats). Dùng chung cho
// test/arena-seats-balance.test.ts (ngưỡng) và scripts/arena-seats.ts (in bảng, dò scale của dayRef).
// Đội mẫu ngày N (SEAT_SAMPLES): ngày 3, 7, 14, 30 là DAY_SAMPLES (DEFAULT_LINEUP, chuẩn của mọi bộ dò chế độ, cũng là
// đội mẫu của Đấu trường bản điểm); ngày 21 nội suy giữa hai mẫu chương 8, 9 của CHAPTER_REFS; ngày 45, 60 lấy cấp, sao, đồ của
// hai mẫu mạnh STRONG_SAMPLES (elite-lib) và thay 1, 2 SSR bằng UR kém SSR một sao, thức tỉnh (Giáo Chủ Livestream thay Chu Du, trước đây là Lục Tốn; thêm Đát Kỷ thay
// Gia Cát Lượng), như người chơi có UR đầu ở tuần 3 tới 6 và lên sao chậm hơn SSR. So với người chơi ảo
// (virtual.json, core virtualState đo 8 seed: ngày 3, 7, 14, 30, 60 khoảng 53.500, 92.100, 140.300, 229.600, 344.400) và
// đường cong (47.000, 85.000, 125.000, 220.000) thì lực chiến đội mẫu lệch dưới 15%.
// Trận như BattleScreen nhánh Đấu trường: mode arena, maxTime, luật arenaData.modifiers, đội người chơi bật Hợp Kích (battleInputFor),
// bot không. Bot ghế ứng với ngày N dựng bằng seatBotTeam ở đúng ngày N với nhiều hạt giống (đội khác nhau cùng số đo), vì ghế thật
// chỉ có một bot mỗi ngày ở vùng top.
// Leo bậc thang (climb): một người chơi duy nhất trong bảng 1.000 bot, vào ở hạng size + 1 ngày startDay, mỗi ngày ticketsPerDay
// trận, đội lớn dần theo seatTeamAt(ngày). Mỗi trận làm mới miễn phí (seatTargets với hạt giống mới), chọn ô theo ClimbPolicy (mặc
// định đánh ô xa nhất, thua thì lùi một ô). Thắng thì đổi chỗ với người ở ghế đó (bot bị đẩy
// xuống chỗ cũ của người chơi, giữ đội ghế gốc). Thu nhập: thưởng lượt fight (thắng, thua), jump khi thắng ô xa nhất, thưởng ngày
// theo hạng lúc 21:00 (sau 5 trận của ngày), thưởng mùa theo dải cuối đợt chia seasonWeeks; kỷ lục theo seatBestReward.
import { hashSeed, Rng, simulateBattle, teamPower } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import {
  arenaData, content, DEFAULT_LINEUP, items, progression, seatBandIndex, seatBestReward, seatBot, seatBotTeam, seatDailyReward,
  seatSeasonReward, seatTargets
} from '../src';
import type { ArenaData, Reward } from '../src';
import { CHAPTER_REFS, DAY_SAMPLES, sampleTeam } from './campaign-lib';
import type { DaySample } from './campaign-lib';
import { STRONG_SAMPLES } from './elite-lib';

/** Ngày mẫu đo dayRef (curve của seats dùng các ngày này). */
export const SEAT_DAYS: readonly number[] = [3, 7, 14, 21, 30, 45, 60];

const dayOf = (day: number, xs: readonly DaySample[]) => xs.find(s => s.day === day)!;

/** Đội DEFAULT_LINEUP thay SSR bằng UR theo swap (id cũ -> id mới), UR sao star, thức tỉnh. */
function withUr(s: DaySample, swap: Record<string, string>, star: number): DaySample {
  const lineup = DEFAULT_LINEUP.map(u => (swap[u.heroId]
    ? { heroId: swap[u.heroId]!, cell: u.cell, star, awakened: true }
    : { heroId: u.heroId, cell: u.cell }));
  return { ...s, lineup };
}

const D45 = dayOf(45, STRONG_SAMPLES);
const D60 = dayOf(60, STRONG_SAMPLES);

/** Đội mẫu ngày N của Đấu trường bậc thang (xem đầu file), xếp ngày tăng dần. */
export const SEAT_SAMPLES: readonly DaySample[] = [
  dayOf(3, DAY_SAMPLES),
  dayOf(7, DAY_SAMPLES),
  dayOf(14, DAY_SAMPLES),
  { ...dayOf(19, CHAPTER_REFS), day: 21, level: 85, gear: { tier: 4, rarity: 'epic', plus: 9 }, note: 'nội suy chương 8, 9: cấp 85, SSR 6 sao, SR 5 sao, SSR thức tỉnh, đồ bậc 4 Sử Thi +9' },
  dayOf(30, DAY_SAMPLES),
  { ...withUr(D45, { chu_du: 'giao_chu_livestream' }, D45.star.SSR! - 1), note: `${D45.note}, Giáo Chủ Livestream UR ${D45.star.SSR! - 1} sao thay Chu Du` },
  {
    ...withUr(D60, { chu_du: 'giao_chu_livestream', gia_cat_luong: 'dat_ky' }, D60.star.SSR! - 1),
    note: `${D60.note}, Giáo Chủ Livestream và Đát Kỷ UR ${D60.star.SSR! - 1} sao thay Chu Du và Gia Cát Lượng`
  }
];

export const seatSampleOf = (day: number): DaySample => SEAT_SAMPLES.find(s => s.day === day)!;

const scaleOf = (day: number, d: ArenaData) => d.seats.dayRef.find(r => r.day === day)?.scale ?? 1;

/**
 * Đội mẫu ở ngày bất kỳ (người đúng đường cong giữa hai mốc): đội của mẫu kề gần hơn (cấp, sao, đồ, đội hình) cộng bonus máu, công,
 * thủ như nhau để sức đánh nội suy tuyến tính theo ngày giữa hai mốc như bot: lực chiến x scale của mẫu gần bằng nội suy của lực
 * chiến x scale hai mốc (scale đọc từ dayRef của d). Ngoài hai đầu thì kẹp.
 */
export function seatTeamAt(day: number, d: ArenaData = arenaData): UnitInput[] {
  const xs = SEAT_SAMPLES;
  if (day <= xs[0]!.day) return sampleTeam(xs[0]!);
  if (day >= xs[xs.length - 1]!.day) return sampleTeam(xs[xs.length - 1]!);
  const i = xs.findIndex(s => s.day >= day);
  const a = xs[i - 1]!, b = xs[i]!;
  if (b.day === day) return sampleTeam(b);
  const t = (day - a.day) / (b.day - a.day);
  const near = t < 0.5 ? a : b;
  const pa = teamPower(sampleTeam(a), content) * scaleOf(a.day, d);
  const pb = teamPower(sampleTeam(b), content) * scaleOf(b.day, d);
  const target = (pa + (pb - pa) * t) / scaleOf(near.day, d);
  const at = (x: number) => sampleTeam({ ...near, extra: [...(near.extra ?? []), { stat: 'hp', value: x }, { stat: 'atk', value: x }, { stat: 'def', value: x }] });
  const p0 = teamPower(sampleTeam(near), content);
  const p1 = teamPower(at(0.1), content);
  const x = p1 > p0 ? (0.1 * (target - p0)) / (p1 - p0) : 0;
  return at(Math.round(x * 1e4) / 1e4);
}

/** Sao trung bình của đội (sao khởi điểm khi không ghi), một chữ số thập phân. */
export function avgStar(team: readonly UnitInput[]): number {
  const s = team.reduce((a, u) => a + (u.star ?? progression.starStart[content.heroes[u.heroId]!.rarity]), 0) / team.length;
  return Math.round(s * 10) / 10;
}

export interface DayRefRow { day: number; power: number; level: number; star: number; ur?: boolean }

/** Số đo đội mẫu ngày day: lực chiến teamPower làm tròn trăm, cấp, sao trung bình làm tròn, có UR không. */
export function measureDayRef(day: number): DayRefRow {
  const team = sampleTeam(seatSampleOf(day));
  const ur = team.some(u => content.heroes[u.heroId]!.rarity === 'UR');
  return {
    day, power: Math.round(teamPower(team, content) / 100) * 100, level: Math.max(...team.map(u => u.level ?? 1)),
    star: Math.round(avgStar(team)), ...(ur ? { ur: true } : {})
  };
}

/** Một trận Đấu trường như BattleScreen: đội người chơi bật Hợp Kích, bot không. */
export function seatFight(team: UnitInput[], foe: UnitInput[], seed: number, d: ArenaData = arenaData): boolean {
  const log = simulateBattle({
    seed, mode: 'arena', maxTime: d.maxTime, ...(d.modifiers.length ? { modifiers: d.modifiers } : {}),
    left: { units: team, combo: true }, right: { units: foe }
  }, content);
  return log.winner === 0;
}

/**
 * Tỷ lệ thắng của đội team trước n bot ngày botDay (mỗi bot một hạt giống dựng đội, một trận). weekStart là đầu tuần game của hồ
 * tướng bot (botHeroReady): không ghi là hồ không có tướng hẹn giờ nào (như trước Mùa 2 con-lai).
 */
export function winVsDay(team: UnitInput[], botDay: number, n: number, d: ArenaData = arenaData, tag = 0, weekStart?: number): number {
  let w = 0;
  for (let i = 0; i < n; i++) {
    const foe = seatBotTeam(new Rng(hashSeed('arena-seat-do', botDay, tag, i)), botDay, 1, d, weekStart);
    if (seatFight(team, foe, hashSeed('arena-seat-tran', botDay, tag, i), d)) w++;
  }
  return w / n;
}

/** Bản sao d với scale của dòng dayRef ngày day đổi thành scale. */
export function withScale(d: ArenaData, day: number, scale: number): ArenaData {
  return { ...d, seats: { ...d.seats, dayRef: d.seats.dayRef.map(r => (r.day === day ? { ...r, scale } : r)) } };
}

/** Nhóm hạt giống chuẩn khi đo tỷ lệ thắng cùng ngày (test và --tune dùng chung): mỗi nhóm n đội bot khác nhau. */
export const WIN_TAGS: readonly number[] = [10, 11, 12, 13, 14, 15];

/** Tỷ lệ thắng của đội mẫu ngày day trước bot cùng ngày, trung bình các nhóm tags, mỗi nhóm n bot. */
export function sameDayWin(day: number, n: number, d: ArenaData = arenaData, tags: readonly number[] = WIN_TAGS, weekStart?: number): number {
  const team = sampleTeam(seatSampleOf(day));
  return tags.reduce((a, tag) => a + winVsDay(team, day, n, d, tag, weekStart), 0) / tags.length;
}

/** Dò scale của dòng dayRef ngày day để đội mẫu cùng ngày thắng target (sameDayWin, chia đôi trong [lo, hi], steps bước). */
export function tuneScale(day: number, n: number, target = 0.5, lo = 0.6, hi = 1.6, steps = 9, d: ArenaData = arenaData): { scale: number; win: number } {
  let best = { scale: 1, win: -1 };
  for (let k = 0; k < steps; k++) {
    const mid = Math.round(((lo + hi) / 2) * 1000) / 1000;
    const win = sameDayWin(day, n, withScale(d, day, mid));
    if (best.win < 0 || Math.abs(win - target) < Math.abs(best.win - target)) best = { scale: mid, win };
    if (win > target) lo = mid; else hi = mid;
  }
  return best;
}

const qtyOf = (r: Reward, item: string) => r.reduce((a, x) => a + (x.item === item ? x.qty : 0), 0);

/** Vé mỗi ngày. */
export const ticketsPerDay = (d: ArenaData = arenaData) => (items[d.ticket] as { daily?: number } | undefined)?.daily ?? 5;

/**
 * Cách chọn ô: 'learn' (mặc định) như người chơi rút kinh nghiệm, đầu ngày và sau mỗi trận thắng đánh ô xa nhất, thua thì trận sau lùi
 * một ô; số k là đánh ô xa nhất có lực chiến không quá k x lực mình, không có thì ô gần nhất.
 */
export type ClimbPolicy = 'learn' | number;

export interface ClimbDay {
  /** Ngày chơi (tuổi tài khoản), hạng sau trận cuối của ngày, kỷ lục. */
  day: number;
  rank: number;
  best: number;
  wins: number;
  jumps: number;
  /**
   * Danh Vọng trong ngày: từ trận (gồm jump), thưởng ngày, phần thưởng mùa của ngày (thưởng mùa theo dải của hạng cuối ngày chia
   * seasonWeeks x 7); kim cương: thưởng ngày, kỷ lục.
   */
  fightCoins: number;
  dailyCoins: number;
  seasonCoins: number;
  dailyGems: number;
  bestGems: number;
}

export interface Climb { days: ClimbDay[] }

/**
 * Một người chơi leo từ ngoài bảng (xem đầu file) từ ngày chơi startDay trong days ngày. policy là cách chọn ô (ClimbPolicy), seed
 * đổi hạt giống bộ đối thủ và trận.
 */
export function climb(startDay: number, days: number, seed = 1, policy: ClimbPolicy = 'learn', d: ArenaData = arenaData): Climb {
  const s = d.seats;
  const per = ticketsPerDay(d);
  const occ = new Map<number, number>();
  const seatAt = (r: number) => occ.get(r) ?? r;
  const botCache = new Map<number, ReturnType<typeof seatBot>>();
  const botOf = (seat: number) => {
    let b = botCache.get(seat);
    if (!b) botCache.set(seat, (b = seatBot(seat, s.openDay, d)));
    return b;
  };
  const win = d.fight.win, lose = d.fight.lose;
  let rank = s.size + 1;
  let best = 0;
  const out: ClimbDay[] = [];
  for (let i = 0; i < days; i++) {
    const day = startDay + i;
    const team = seatTeamAt(day, d);
    const power = teamPower(team, content);
    let reach = s.picks - 1;
    const row: ClimbDay = { day, rank, best, wins: 0, jumps: 0, fightCoins: 0, dailyCoins: 0, seasonCoins: 0, dailyGems: 0, bestGems: 0 };
    for (let k = 0; k < per; k++) {
      const targets = seatTargets(rank, hashSeed('arena-seat-leo', seed, day, k), d);
      if (!targets.length) {
        row.fightCoins += qtyOf(lose, d.currency);
        continue;
      }
      const foes = targets.map(r => botOf(seatAt(r)));
      let slot = 0;
      if (policy === 'learn') slot = Math.min(reach, foes.length - 1);
      else for (let j = foes.length - 1; j >= 0; j--) if (foes[j]!.power <= power * policy) { slot = j; break; }
      const target = targets[slot]!;
      const won = seatFight(team, foes[slot]!.team, hashSeed('arena-seat-leo-tran', seed, day, k), d);
      if (won) {
        row.wins++;
        row.fightCoins += qtyOf(win, d.currency);
        if (slot === targets.length - 1 && targets.length === s.picks) {
          row.jumps++;
          row.fightCoins += qtyOf(s.jump, d.currency);
        }
        const bot = seatAt(target);
        if (rank <= s.size) occ.set(rank, bot);
        occ.set(target, -1);
        rank = target;
        reach = s.picks - 1;
        const newBest = best > 0 ? Math.min(best, rank) : rank;
        row.bestGems += qtyOf(seatBestReward(best, newBest, d), 'kimcuong');
        best = newBest;
      } else {
        row.fightCoins += qtyOf(lose, d.currency);
        reach = Math.max(0, slot - 1);
      }
    }
    const daily = seatDailyReward(rank, d);
    row.dailyCoins = qtyOf(daily, d.currency);
    row.dailyGems = qtyOf(daily, 'kimcuong');
    row.seasonCoins = qtyOf(seatSeasonReward(rank, d).reward, d.currency) / (d.seasonWeeks * 7);
    row.rank = rank;
    row.best = best;
    out.push(row);
  }
  return { days: out };
}

/** Danh Vọng từng tuần (7 ngày một nhóm, tuần thiếu ngày bỏ) của đợt leo, gồm phần thưởng mùa. */
export function weeklyCoins(c: Climb): number[] {
  const out: number[] = [];
  for (let w = 0; (w + 1) * 7 <= c.days.length; w++) {
    const xs = c.days.slice(w * 7, w * 7 + 7);
    out.push(Math.round(xs.reduce((a, x) => a + x.fightCoins + x.dailyCoins + x.seasonCoins, 0)));
  }
  return out;
}

/** Danh Vọng mỗi tuần của người đứng yên ở hạng rank (thắng tỷ lệ win, jumpShare phần trận thắng là ô xa nhất). */
export function steadyWeek(rank: number, win: number, jumpShare: number, d: ArenaData = arenaData): number {
  const per = ticketsPerDay(d) * 7;
  const fight = per * (win * (qtyOf(d.fight.win, d.currency) + jumpShare * qtyOf(d.seats.jump, d.currency)) + (1 - win) * qtyOf(d.fight.lose, d.currency));
  return Math.round(fight + 7 * qtyOf(seatDailyReward(rank, d), d.currency) + qtyOf(seatSeasonReward(rank, d).reward, d.currency) / d.seasonWeeks);
}

/** Kim cương kỷ lục khi đi từ ngoài bảng lên hạng 1. */
export const bestGemsToTop = (d: ArenaData = arenaData) => qtyOf(seatBestReward(0, 1, d), 'kimcuong');

export const bandOf = (rank: number, d: ArenaData = arenaData) => d.seats.bands[seatBandIndex(rank, d)]!.id;
