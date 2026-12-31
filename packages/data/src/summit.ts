// Giải Đỉnh Cao tuần. Số liệu ở summit.json (lý do số ở $comment); server (chốt người vào giải,
// chạy trận, nhánh đấu, dự đoán, thưởng) ở apps/api (DO SummitActor mỗi tuần); xu dự đoán mỗi ngày và lệnh
// summit_predict ở @nxt/core reducers/summit.ts. Mọi hàm dưới đây thuần, server và client dùng chung.
// Quy ước:
//   - Mỗi tuần một giải size người: những người chơi thật hạng cao nhất Đấu trường bậc thang lúc chốt, thiếu thì bot
//     ghế top bù. Hạt giống (seed) là chỉ số trong danh sách người vào giải xếp theo hạng Đấu trường, 0 là hạng cao nhất. Đội là đội
//     phòng thủ đã chụp lúc chốt.
//   - Lịch theo ngày game (economy.daily: 05:00 giờ Việt Nam đổi ngày). Khóa tuần là ngày game thứ Hai đầu tuần (YYYY-MM-DD), tuần
//     chạy từ thứ Hai tới hết Chủ Nhật. schedule ghi thứ trong tuần (0 Chủ Nhật) và giờ Việt Nam (không nhỏ hơn giờ đổi ngày, nên
//     giờ h của ngày game D là h giờ ngày lịch D):
//       lock      ngày chốt người, chốt lúc bắt đầu ngày game đó (05:00);
//       groups    ngày vòng bảng, groupHours là giờ ba lượt vòng tròn (bảng 4 người, mỗi lượt 2 trận);
//       knockout  ngày loại trực tiếp, knockoutHours là giờ vòng 32, vòng 16, tứ kết;
//       final     ngày bán kết (semiHour) và chung kết (finalHour), chung kết đánh finalBestOf trận.
//     Giai đoạn (SummitPhase của @nxt/core net-summit): idle tới lúc chốt; locked từ lúc chốt tới lượt bảng đầu; groups từ lượt bảng
//     đầu tới hết ngày vòng bảng; knockout trọn ngày loại trực tiếp; final từ đầu ngày chung kết tới giờ chung kết; done từ giờ
//     chung kết tới hết tuần (summitAt).
//   - Chia bảng kiểu rắn (summitGroups) để bảng đều sức; thiếu người thì ít bảng hơn sao cho số người vào loại trực tiếp vẫn là lũy
//     thừa của 2, loại trực tiếp bắt đầu ở vòng muộn hơn (giờ theo vòng, không dồn sớm). Bảng xếp theo trận thắng, rồi tổng số tướng
//     còn sống, rồi tổng thời gian các trận thắng (ít hơn đứng trên), cuối cùng hạt giống (summitStandings).
//   - Loại trực tiếp (summitKnockout): bảng xếp theo cặp (A, B), (C, D)...; nửa trên nhất bảng chẵn gặp nhì bảng lẻ kế bên, nửa dưới
//     nhất bảng lẻ gặp nhì bảng chẵn, nên nhất và nhì một bảng chỉ gặp lại ở chung kết. Vòng sau ghép thắng trận 2k với 2k + 1
//     (summitNextRound).
//   - Id trận tất định: vòng bảng `${bảng}${lượt}-${trận}` (A1-1, A1-2, A2-1...), loại trực tiếp `${vòng}-${số}` (top32-1, semi-2,
//     final-1). Trong một trận a luôn là hạt giống tốt hơn (số nhỏ). Seed sim summitSeed(tuần, id trận, ván, salt): salt là bí mật
//     server sinh lúc chốt, chỉ lộ cùng đầu vào trận sau khi đánh; không có salt thì ai cũng tự chạy sim đoán trước được kết quả.
//   - Trận (summitBattleInput): hai đội phòng thủ đã chụp, luật Đấu trường (mode arena, maxTime và modifiers của arena.json), hai
//     phe bật Hợp Kích. Hết giờ thì phe phải (phòng thủ) thắng, nên ván chẵn (0, 2...) a đứng phải, ván lẻ đổi bên (summitGameSides).
//   - Dự đoán: mỗi ngày game nhận predict.daily xu khi tính năng mở (trần predict.cap, summitDailyCoins); đặt min tới max xu vào một
//     bên của trận chưa đánh, nhận tới predictUntil (closeMinutes phút trước giờ trận); đúng thì nhận lại summitPayout qua thư, sai
//     thì mất. Xu đổi quà ở cửa hàng shop.
//   - Thưởng theo vòng xa nhất (summitReward): champion, final (thua chung kết), semi, quarter, top16, top32, group (bị loại ở bảng),
//     gửi thư khi giải xong; vô địch có khung chân dung (khung_vodich mở khung vo_dich ở profile.json) và tin Hệ Thống chat thế giới.
import type { BattleInput, BattleLog, UnitInput } from '@nxt/sim';
import { hashSeed } from '@nxt/sim';
import { arenaData } from './arena';
import type { ArenaData } from './arena';
import { economy } from './items';
import type { EconomyDef, ItemId, Reward } from './items';
import type { FeatureId } from './unlocks';
import summitJson from './summit.json';

export type SummitStage = 'group' | 'top32' | 'top16' | 'quarter' | 'semi' | 'final' | 'champion';
/** Vòng loại trực tiếp theo thứ tự đánh. */
export type SummitKnockoutStage = 'top32' | 'top16' | 'quarter' | 'semi' | 'final';
/** Trùng SummitPhase của @nxt/core net-summit (data không phụ thuộc core). */
export type SummitPhaseId = 'idle' | 'locked' | 'groups' | 'knockout' | 'final' | 'done';

export const SUMMIT_KNOCKOUT: readonly SummitKnockoutStage[] = ['top32', 'top16', 'quarter', 'semi', 'final'];
/** Vòng xa nhất từ thấp tới cao (summitReward, so sánh vòng). */
export const SUMMIT_STAGES: readonly SummitStage[] = ['group', 'top32', 'top16', 'quarter', 'semi', 'final', 'champion'];

export interface SummitData {
  feature: FeatureId;
  size: number;
  groupSize: number;
  groupAdvance: number;
  schedule: {
    lock: number; groups: number; knockout: number; final: number;
    /** Giờ Việt Nam ba lượt vòng bảng (groupSize - 1 lượt), tăng dần. */
    groupHours: number[];
    /** Giờ Việt Nam vòng 32, vòng 16, tứ kết, tăng dần. */
    knockoutHours: number[];
    semiHour: number;
    finalHour: number;
  };
  finalBestOf: number;
  predict: { currency: ItemId; daily: number; cap: number; min: number; max: number; payout: number; closeMinutes: number };
  rewards: Record<SummitStage, Reward>;
  /** Id cửa hàng Dự Đoán (shops.json), bán bằng predict.currency. */
  shop: string;
}

export const summitData = summitJson as unknown as SummitData;

const DAY_MS = 86400000;
const HOUR_MS = 3600000;
const MIN_MS = 60000;

// Lịch

const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
/** Thứ trong tuần tính từ thứ Hai (thứ Hai 0, Chủ Nhật 6). */
const offOf = (dow: number) => (dow + 6) % 7;

/** Ngày game (YYYY-MM-DD) của mốc now, cùng cách dayKey của @nxt/core. */
function dayOf(now: number, daily: EconomyDef['daily']): string {
  return isoDay(now + (daily.utcOffsetHours - daily.resetHour) * HOUR_MS);
}

/** Mốc ms của giờ địa phương hour (không nhỏ hơn resetHour) trong ngày game day. */
function hourOf(day: string, hour: number, daily: EconomyDef['daily']): number {
  return dayMs(day) + (hour - daily.utcOffsetHours) * HOUR_MS;
}

/** Khóa tuần Giải Đỉnh Cao (YYYY-MM-DD ngày game thứ Hai đầu tuần) của mốc now. */
export function summitWeekOf(now: number, daily: EconomyDef['daily'] = economy.daily): string {
  const t = dayMs(dayOf(now, daily));
  return isoDay(t - offOf(new Date(t).getUTCDay()) * DAY_MS);
}

export interface SummitSchedule {
  week: string;
  /** Đầu tuần (thứ Hai 05:00) và hết tuần (thứ Hai kế 05:00). */
  startAt: number;
  endAt: number;
  /** Chốt người vào giải. */
  lockAt: number;
  /** Giờ ba lượt vòng bảng. */
  groupAt: number[];
  /** Giờ từng vòng loại trực tiếp (chung kết: mọi ván cùng giờ, server đánh liền). */
  knockoutAt: Record<SummitKnockoutStage, number>;
  /** Đầu ngày loại trực tiếp và đầu ngày chung kết (ranh giai đoạn knockout, final). */
  knockoutDayAt: number;
  finalDayAt: number;
}

/** Lịch giờ của tuần week (khóa tuần thứ Hai). */
export function summitSchedule(week: string, d: SummitData = summitData, daily: EconomyDef['daily'] = economy.daily): SummitSchedule {
  const s = d.schedule;
  const mon = dayMs(week);
  const dayAt = (dow: number) => isoDay(mon + offOf(dow) * DAY_MS);
  const start = (day: string) => hourOf(day, daily.resetHour, daily);
  const gDay = dayAt(s.groups);
  const kDay = dayAt(s.knockout);
  const fDay = dayAt(s.final);
  return {
    week,
    startAt: start(week),
    endAt: start(isoDay(mon + 7 * DAY_MS)),
    lockAt: start(dayAt(s.lock)),
    groupAt: s.groupHours.map(h => hourOf(gDay, h, daily)),
    knockoutAt: {
      top32: hourOf(kDay, s.knockoutHours[0]!, daily),
      top16: hourOf(kDay, s.knockoutHours[1]!, daily),
      quarter: hourOf(kDay, s.knockoutHours[2]!, daily),
      semi: hourOf(fDay, s.semiHour, daily),
      final: hourOf(fDay, s.finalHour, daily)
    },
    knockoutDayAt: start(kDay),
    finalDayAt: start(fDay)
  };
}

/** Mốc bắt đầu từng giai đoạn trong tuần, theo thứ tự (idle bắt đầu đầu tuần). */
function phaseStarts(sc: SummitSchedule): Array<[SummitPhaseId, number]> {
  return [
    ['idle', sc.startAt], ['locked', sc.lockAt], ['groups', sc.groupAt[0]!], ['knockout', sc.knockoutDayAt],
    ['final', sc.finalDayAt], ['done', sc.knockoutAt.final]
  ];
}

/**
 * Giải Đỉnh Cao lúc now: tuần, giai đoạn, giai đoạn kế và mốc ms của nó (đồng hồ đếm ngược), lịch giờ của tuần. Sau done là idle
 * của tuần kế (nextAt là đầu tuần kế).
 */
export function summitAt(now: number, d: SummitData = summitData, daily: EconomyDef['daily'] = economy.daily): {
  week: string; phase: SummitPhaseId; next: SummitPhaseId; nextAt: number; schedule: SummitSchedule;
} {
  const week = summitWeekOf(now, daily);
  const schedule = summitSchedule(week, d, daily);
  const starts = phaseStarts(schedule);
  let i = 0;
  for (let k = 0; k < starts.length; k++) if (now >= starts[k]![1]) i = k;
  const [phase] = starts[i]!;
  if (i + 1 < starts.length) return { week, phase, next: starts[i + 1]![0], nextAt: starts[i + 1]![1], schedule };
  return { week, phase, next: 'idle', nextAt: schedule.endAt, schedule };
}

/** Mốc giai đoạn kế (đồng hồ đếm ngược). */
export function summitNextAt(now: number, d: SummitData = summitData, daily: EconomyDef['daily'] = economy.daily): number {
  return summitAt(now, d, daily).nextAt;
}

/** Nhận dự đoán tới lúc này cho trận chạy lúc at. */
export function summitPredictUntil(at: number, d: SummitData = summitData): number {
  return at - d.predict.closeMinutes * MIN_MS;
}

// Nhánh đấu

/**
 * Số bảng cho n người: size / groupSize khi đủ người; thiếu thì số bảng lớn nhất là lũy thừa của 2 mà mỗi bảng còn ít nhất
 * groupAdvance người (nên số người vào loại trực tiếp vẫn là lũy thừa của 2). Dưới groupAdvance người thì 0 (không có giải).
 */
export function summitGroupCount(n: number, d: SummitData = summitData): number {
  const full = Math.floor(d.size / d.groupSize);
  const fit = Math.floor(Math.min(n, d.size) / d.groupAdvance);
  if (fit < 1) return 0;
  let g = 1;
  while (g * 2 <= Math.min(full, fit)) g *= 2;
  return g;
}

/** Id bảng thứ i: A, B, C... */
export function summitGroupId(i: number): string {
  return String.fromCharCode(65 + i);
}

/**
 * Chia n người (hạt giống 0 tới n - 1, 0 là hạng Đấu trường cao nhất; quá size thì bỏ phần thừa) vào bảng kiểu rắn để bảng đều
 * sức: hàng đầu A, B, C... hàng sau đi ngược. Trả mảng bảng, mỗi bảng là hạt giống xếp theo hàng (tốt nhất trước).
 */
export function summitGroups(n: number, d: SummitData = summitData): number[][] {
  const g = summitGroupCount(n, d);
  const groups: number[][] = Array.from({ length: g }, () => []);
  if (g === 0) return groups;
  const total = Math.min(n, d.size);
  for (let i = 0; i < total; i++) {
    const row = Math.floor(i / g);
    const col = row % 2 === 0 ? i % g : g - 1 - (i % g);
    groups[col]!.push(i);
  }
  return groups;
}

/** Trận khung (chưa đánh) của nhánh đấu, cùng hình SummitMatch của @nxt/core net-summit. */
export interface SummitMatchPlan {
  id: string;
  stage: SummitStage;
  a: number;
  b: number;
  at: number;
  winner: number | null;
  wins?: [number, number];
  predictUntil: number;
}

const plan = (id: string, stage: SummitStage, x: number, y: number, at: number, d: SummitData): SummitMatchPlan =>
  ({ id, stage, a: Math.min(x, y), b: Math.max(x, y), at, winner: null, predictUntil: summitPredictUntil(at, d) });

/** Vòng tròn bảng 4 người theo hàng (0 mạnh nhất): lượt 1 (0-3, 1-2), lượt 2 (0-2, 1-3), lượt 3 (0-1, 2-3); bảng thiếu bỏ cặp vắng. */
const ROUND_ROBIN: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [[[0, 3], [1, 2]], [[0, 2], [1, 3]], [[0, 1], [2, 3]]];

/** Mọi trận vòng bảng của tuần week (groups từ summitGroups), theo lượt rồi theo bảng. */
export function summitGroupMatches(
  week: string, groups: number[][], d: SummitData = summitData, daily: EconomyDef['daily'] = economy.daily
): SummitMatchPlan[] {
  const sc = summitSchedule(week, d, daily);
  const out: SummitMatchPlan[] = [];
  ROUND_ROBIN.forEach((pairs, r) => {
    groups.forEach((members, gi) => {
      pairs.forEach(([x, y], m) => {
        const a = members[x];
        const b = members[y];
        if (a === undefined || b === undefined) return;
        out.push(plan(`${summitGroupId(gi)}${r + 1}-${m + 1}`, 'group', a, b, sc.groupAt[r]!, d));
      });
    });
  });
  return out;
}

/** Kết quả một trận vòng bảng (hay một ván) cho xếp hạng bảng: còn sống là số tướng phe đó còn máu cuối trận, time giây. */
export interface SummitGameResult {
  a: number;
  b: number;
  winner: number;
  aliveA: number;
  aliveB: number;
  time: number;
}

export interface SummitStanding {
  seed: number;
  wins: number;
  losses: number;
  /** Tổng số tướng của mình còn sống cuối các trận. */
  alive: number;
  /** Tổng thời gian (giây) các trận thắng. */
  time: number;
}

/**
 * Xếp hạng một bảng: thắng nhiều hơn, rồi tổng tướng còn sống nhiều hơn, rồi tổng thời gian các trận thắng ít hơn, rồi hạt giống
 * nhỏ hơn. results chỉ tính trận có cả hai bên trong members.
 */
export function summitStandings(members: number[], results: SummitGameResult[]): SummitStanding[] {
  const row = new Map<number, SummitStanding>(members.map(seed => [seed, { seed, wins: 0, losses: 0, alive: 0, time: 0 }]));
  for (const r of results) {
    const a = row.get(r.a);
    const b = row.get(r.b);
    if (!a || !b || (r.winner !== r.a && r.winner !== r.b)) continue;
    const [w, l] = r.winner === r.a ? [a, b] : [b, a];
    w.wins++;
    l.losses++;
    w.time = Math.round((w.time + r.time) * 100) / 100;
    a.alive += Math.max(0, r.aliveA);
    b.alive += Math.max(0, r.aliveB);
  }
  return [...row.values()].sort((x, y) => y.wins - x.wins || y.alive - x.alive || x.time - y.time || x.seed - y.seed);
}

/** Vòng loại trực tiếp đầu tiên cho số người vào loại trực tiếp k (32 là top32, 2 là final). */
export function summitKnockoutStageOf(k: number): SummitKnockoutStage {
  const i = SUMMIT_KNOCKOUT.length - Math.round(Math.log2(Math.max(2, k)));
  return SUMMIT_KNOCKOUT[Math.max(0, Math.min(SUMMIT_KNOCKOUT.length - 1, i))]!;
}

/**
 * Vòng loại trực tiếp đầu tiên từ bảng đã xếp (standings: mỗi bảng là hạt giống theo thứ hạng, theo thứ tự bảng A, B...). Một bảng:
 * nhất gặp nhì ở chung kết. Nhiều bảng (số chẵn): nửa trên nhất bảng 2i gặp nhì bảng 2i + 1, nửa dưới nhất bảng 2i + 1 gặp nhì
 * bảng 2i. Giờ theo vòng (summitSchedule), số thứ tự trận từ 1.
 */
export function summitKnockout(
  standings: number[][], week: string, d: SummitData = summitData, daily: EconomyDef['daily'] = economy.daily
): SummitMatchPlan[] {
  const g = standings.length;
  if (g === 0) return [];
  const stage = summitKnockoutStageOf(g * d.groupAdvance);
  const at = summitSchedule(week, d, daily).knockoutAt[stage];
  const pairs: Array<[number, number]> = [];
  if (g === 1) pairs.push([standings[0]![0]!, standings[0]![1]!]);
  else {
    for (let i = 0; i + 1 < g; i += 2) pairs.push([standings[i]![0]!, standings[i + 1]![1]!]);
    for (let i = 0; i + 1 < g; i += 2) pairs.push([standings[i + 1]![0]!, standings[i]![1]!]);
  }
  return pairs.map(([x, y], k) => plan(`${stage}-${k + 1}`, stage, x, y, at, d));
}

/**
 * Vòng kế từ một vòng loại trực tiếp đã đánh xong (round xếp theo số trận, mọi winner khác null): thắng trận 2k gặp thắng trận
 * 2k + 1. round là chung kết hay chưa xong thì trả rỗng.
 */
export function summitNextRound(
  round: SummitMatchPlan[], week: string, d: SummitData = summitData, daily: EconomyDef['daily'] = economy.daily
): SummitMatchPlan[] {
  if (round.length < 2 || round.some(m => m.winner === null)) return [];
  const i = SUMMIT_KNOCKOUT.indexOf(round[0]!.stage as SummitKnockoutStage);
  if (i < 0 || i + 1 >= SUMMIT_KNOCKOUT.length) return [];
  const stage = SUMMIT_KNOCKOUT[i + 1]!;
  const at = summitSchedule(week, d, daily).knockoutAt[stage];
  const out: SummitMatchPlan[] = [];
  for (let k = 0; k + 1 < round.length; k += 2) out.push(plan(`${stage}-${k / 2 + 1}`, stage, round[k]!.winner!, round[k + 1]!.winner!, at, d));
  return out;
}

/** Số ván trận đánh (chung kết finalBestOf, còn lại 1) và số ván thắng cần. */
export function summitGamesOf(stage: SummitStage, d: SummitData = summitData): { bestOf: number; need: number } {
  const bestOf = stage === 'final' ? Math.max(1, d.finalBestOf) : 1;
  return { bestOf, need: Math.floor(bestOf / 2) + 1 };
}

/** Seed sim tất định của ván game trận matchId tuần week; salt là bí mật server chốt lúc vào giải (xem đầu file). */
export function summitSeed(week: string, matchId: string, game: number, salt: string): number {
  return hashSeed('summit', week, matchId, game, salt);
}

/** Bên trái, bên phải của ván game (0 trước): ván chẵn a (hạt giống tốt hơn) đứng phải (phòng thủ, hết giờ thắng), ván lẻ đổi bên. */
export function summitGameSides(match: { a: number; b: number }, game: number): { left: number; right: number } {
  return game % 2 === 0 ? { left: match.b, right: match.a } : { left: match.a, right: match.b };
}

/** BattleInput một ván: hai đội phòng thủ đã chụp, luật Đấu trường (mode arena, maxTime, modifiers), hai phe bật Hợp Kích. */
export function summitBattleInput(left: UnitInput[], right: UnitInput[], seed: number, ad: ArenaData = arenaData): BattleInput {
  return {
    seed,
    left: { units: left, combo: true },
    right: { units: right, combo: true },
    mode: 'arena',
    maxTime: ad.maxTime,
    ...(ad.modifiers?.length ? { modifiers: ad.modifiers } : {})
  };
}

/**
 * BattleInput ván game của trận match: teamOf(hạt giống) trả đội đã chụp. Trả kèm hạt giống hai bên để đọc kết quả bằng
 * summitGameResult.
 */
export function summitGameInput(
  week: string, salt: string, match: { id: string; a: number; b: number }, game: number,
  teamOf: (seed: number) => UnitInput[], ad: ArenaData = arenaData
): { input: BattleInput; left: number; right: number } {
  const { left, right } = summitGameSides(match, game);
  return { input: summitBattleInput(teamOf(left), teamOf(right), summitSeed(week, match.id, game, salt), ad), left, right };
}

/** Kết quả một ván từ log sim: người thắng theo hạt giống, số tướng còn sống mỗi bên (không tính đơn vị sinh giữa trận), thời gian. */
export function summitGameResult(
  match: { a: number; b: number }, game: number, log: Pick<BattleLog, 'winner' | 'units' | 'finalHp' | 'duration'>
): SummitGameResult {
  const { left, right } = summitGameSides(match, game);
  const alive = (side: 0 | 1) => log.units.filter(u => u.side === side && !u.spawn && (log.finalHp[u.uid] ?? 0) > 0).length;
  const bySeed = { [left]: alive(0), [right]: alive(1) } as Record<number, number>;
  return {
    a: match.a, b: match.b, winner: log.winner === 0 ? left : right,
    aliveA: bySeed[match.a] ?? 0, aliveB: bySeed[match.b] ?? 0, time: Math.round(log.duration * 100) / 100
  };
}

/** Vòng xa nhất của một hạt giống khi giải xong: thua ở vòng nào thì vòng đó; vô địch là champion; không vào loại trực tiếp là group. */
export function summitReached(seed: number, matches: Array<{ stage: SummitStage; a: number; b: number; winner: number | null }>): SummitStage {
  let best: SummitStage = 'group';
  for (const m of matches) {
    if (m.stage === 'group' || (m.a !== seed && m.b !== seed)) continue;
    const st: SummitStage = m.stage === 'final' && m.winner === seed ? 'champion' : m.stage;
    if (SUMMIT_STAGES.indexOf(st) > SUMMIT_STAGES.indexOf(best)) best = st;
  }
  return best;
}

// Thưởng, xu dự đoán

/** Thưởng theo vòng xa nhất (thư khi giải xong). */
export function summitReward(stage: SummitStage, d: SummitData = summitData): Reward {
  return (d.rewards[stage] ?? []).map(x => ({ item: x.item, qty: x.qty }));
}

/** Xu dự đoán trả lại (qua thư) cho amount xu đã đặt: đúng amount x payout, sai 0. */
export function summitPayout(amount: number, correct: boolean, d: SummitData = summitData): number {
  return correct ? Math.max(0, Math.floor(amount)) * d.predict.payout : 0;
}

/** Xu phát hôm nay khi đang có have xu: predict.daily nhưng không vượt trần predict.cap (đang ở hay quá trần thì 0). */
export function summitDailyCoins(have: number, d: SummitData = summitData): number {
  return Math.max(0, Math.min(d.predict.daily, d.predict.cap - Math.max(0, have)));
}

export function validateSummit(
  d: SummitData, itemIds: ReadonlySet<string>, features: ReadonlySet<string>, shops?: ReadonlySet<string>
): string[] {
  const errs: string[] = [];
  if (!features.has(d.feature)) errs.push(`tính năng ${d.feature} không có trong unlocks.json`);
  if (!itemIds.has(d.predict.currency)) errs.push(`xu ${d.predict.currency} không có`);
  if (shops && !shops.has(d.shop)) errs.push(`shop ${d.shop} không có trong shops.json`);
  if (!(Number.isInteger(d.size) && Number.isInteger(d.groupSize) && d.groupSize >= 2 && d.size % d.groupSize === 0)) {
    errs.push('size phải chia hết cho groupSize');
  }
  if (d.groupSize !== 4) errs.push('groupSize phải là 4 (vòng tròn ba lượt)');
  if (d.groupAdvance !== 2) errs.push('groupAdvance phải là 2 (nhất gặp nhì bảng khác)');
  if ((d.size / d.groupSize) * d.groupAdvance !== 32) errs.push('số người vào loại trực tiếp phải là 32 (vòng 32 tới chung kết)');
  const s = d.schedule;
  const dow = (x: number) => Number.isInteger(x) && x >= 0 && x <= 6;
  if (![s.lock, s.groups, s.knockout, s.final].every(dow)) errs.push('schedule: thứ phải trong 0 đến 6');
  else if (!(offOf(s.lock) <= offOf(s.groups) && offOf(s.groups) < offOf(s.knockout) && offOf(s.knockout) < offOf(s.final))) {
    errs.push('schedule: thứ tự ngày phải là chốt, bảng, loại trực tiếp, chung kết trong một tuần từ thứ Hai');
  }
  const hourOk = (h: number) => Number.isInteger(h) && h > economy.daily.resetHour && h <= 23;
  const rising = (hs: number[]) => hs.every((h, i) => hourOk(h) && (i === 0 || h > hs[i - 1]!));
  if (!(s.groupHours.length === d.groupSize - 1 && rising(s.groupHours))) errs.push('schedule.groupHours: cần groupSize - 1 giờ tăng dần sau giờ đổi ngày');
  if (!(s.knockoutHours.length === 3 && rising(s.knockoutHours))) errs.push('schedule.knockoutHours: cần 3 giờ tăng dần sau giờ đổi ngày');
  if (!(hourOk(s.semiHour) && hourOk(s.finalHour) && s.finalHour > s.semiHour)) errs.push('schedule: semiHour, finalHour phải sau giờ đổi ngày, chung kết sau bán kết');
  if (!(Number.isInteger(d.finalBestOf) && d.finalBestOf >= 1 && d.finalBestOf % 2 === 1)) errs.push('finalBestOf phải là số lẻ dương');
  const p = d.predict;
  if (!(p.min >= 1 && p.max >= p.min && p.payout > 1 && p.daily >= p.min && p.cap >= p.daily && p.closeMinutes >= 0)) errs.push('predict không hợp lệ');
  if (![p.min, p.max, p.daily, p.cap, p.payout, p.closeMinutes].every(Number.isInteger)) errs.push('predict: số phải nguyên');
  const gaps = [...s.groupHours, ...s.knockoutHours, s.semiHour, s.finalHour];
  if (gaps.some(h => h * 60 - p.closeMinutes < economy.daily.resetHour * 60)) errs.push('predict.closeMinutes: hết nhận dự đoán trước giờ đổi ngày');
  for (const st of SUMMIT_STAGES) {
    const r = d.rewards[st];
    if (!r || r.length === 0) { errs.push(`rewards.${st} thiếu`); continue; }
    for (const x of r) {
      if (!itemIds.has(x.item)) errs.push(`rewards.${st}: ${x.item} không có`);
      if (!(Number.isInteger(x.qty) && x.qty > 0)) errs.push(`rewards.${st}: qty phải nguyên dương`);
    }
  }
  const gems = (st: SummitStage) => (d.rewards[st] ?? []).filter(x => x.item === 'kimcuong').reduce((a, x) => a + x.qty, 0);
  for (let i = 1; i < SUMMIT_STAGES.length; i++) {
    if (!(gems(SUMMIT_STAGES[i]!) > gems(SUMMIT_STAGES[i - 1]!))) errs.push(`rewards.${SUMMIT_STAGES[i]}: kim cương phải hơn vòng dưới`);
  }
  return errs;
}
