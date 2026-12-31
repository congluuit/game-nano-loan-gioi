// Cân bằng Đấu trường bản bot (arena.json) theo đội mẫu ngày N (scripts/campaign-lib.ts).
// Dùng chung cho test/arena.test.ts, scripts/arena.ts (in bảng) và scripts/arena-tune.ts (dò tiers.power, ranks.power).
// Đội tấn công là đội chiến dịch DEFAULT_LINEUP ở cấp, sao, trang bị của mẫu (sampleTeam), đánh ba bot của arenaOpponents với
// ArenaOfferBase dựng như core arenaBase (lực chiến teamPower, cấp, sao trung bình làm tròn), trận mode arena, maxTime 90 giây,
// luật arenaData.modifiers, hết giờ bên phòng thủ (bot) thắng. Mẫu không có bonus Lục nên lực chiến hơi thấp hơn người chơi thật,
// bot giải theo đúng lực chiến đó nên tỷ lệ không lệch.
// Vì sao Đấu trường có luật giảm thủ: sát thương nhân 1 - thủ / (thủ + 900) còn hồi máu tính theo công không bị thủ
// giảm. Thủ lớn dần theo cấp (ngày 7 khoảng 2.000, ngày 30 khoảng 5.000) nên chỉ 30% rồi 15% sát thương lọt qua, hồi máu bù kịp:
// không luật thì đội mẫu đánh chính nó hết giờ 100% từ ngày 7, bot có hồi máu từ ngày 14 hết giờ gần như mọi trận, bot không hồi
// máu thì cũng không hạ nổi ai của đội mẫu (có Lưu Bị) nên trận thua phần lớn là hết giờ (ngày 30 khoảng 40% số trận). Luật
// arenaData.modifiers giảm 80% thủ hai phe (sim kẹp thủ không âm khi chồng với chiêu giảm thủ): hết giờ còn vài phần trăm, hồi máu
// vẫn bù khoảng 45 đến 65% sát thương nhận vào (không luật 85 đến 90%) nên tướng hồi máu vẫn có ích, bot được mang một hồi máu.
// So luật khác: --luat (RULE_PRESETS). Giảm thủ sâu hơn thì các ngày khớp nhau hơn nhưng đường thắng theo lực chiến dốc hơn.
// Đường thắng theo lực chiến dốc (ngày 7: bot x0,95 thắng 92%, x1,15 thắng 25%) vì trận gần như tất định khi đội và bot cùng
// lực chiến, nên ba bậc cách nhau ít (0,98, 1,03, 1,1). Trận cấp thấp dứt khoát hơn: bot nhân thêm hệ số cấp (bot.levelPower).
// Điểm: bot đi theo điểm người chơi và lực chiến bot theo lực chiến người chơi, nên tỷ lệ thắng không tự giảm khi lên hạng. Để
// điểm dừng ở hạng hợp sức đội, lực chiến bot nhân thêm ranks[hạng].power (hạng cao gặp bot nhỉnh hơn). seasonWalk đi điểm kỳ
// vọng qua cả mùa (8 tuần x 5 vé) với tỷ lệ thắng đo ở từng hạng.
import { hashSeed, simulateBattle, teamPower } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { arenaData, arenaFightReward, arenaOpponents, arenaRankIndex, arenaSeasonEnd, content, items, MAX_STAGE, progression, shopById, stageNumber } from '../src';
import type { ArenaData, ArenaOfferBase, ArenaOpponent, Reward } from '../src';
import { DAY_SAMPLES, sampleTeam } from './campaign-lib';
import type { DaySample } from './campaign-lib';

/** Ngày mẫu đo (Đấu trường mở ở ải 75, giữa chương 3). */
export const DAYS: readonly number[] = [3, 7, 14, 30];
/** Số bộ đối thủ (hạt giống) mỗi (ngày, ô, hạng) khi đo. */
export const SEEDS = 24;
/** Tỷ lệ thắng mục tiêu theo ô (dễ, vừa, khó) ở hạng khởi điểm. */
export const TARGET_WIN: readonly number[] = [0.85, 0.6, 0.35];

export const sampleOf = (day: number): DaySample => DAY_SAMPLES.find(s => s.day === day)!;

/** Sao trung bình làm tròn như core arenaBase (sao khởi điểm khi mẫu không ghi). */
export function sampleStar(team: readonly UnitInput[]): number {
  return Math.max(1, Math.round(team.reduce((a, u) => a + (u.star ?? progression.starStart[content.heroes[u.heroId]!.rarity]), 0) / team.length));
}

/** Bộ đối thủ thứ seed của mẫu s ở điểm points. */
export function offerOf(s: DaySample, seed: number, points: number): ArenaOfferBase {
  const team = sampleTeam(s);
  return { seed: hashSeed('arena-mau', s.day, seed), power: teamPower(team, content), points, level: s.level, star: sampleStar(team) };
}

export interface ArenaFight { win: boolean; time: number; timeout: boolean; alive: number; foe: number }

/** Một trận như BattleScreen nhánh đấu trường. */
export function arenaFight(team: UnitInput[], opp: ArenaOpponent, seed: number, d: ArenaData = arenaData): ArenaFight {
  const log = simulateBattle({
    seed, mode: 'arena', maxTime: d.maxTime, ...(d.modifiers.length ? { modifiers: d.modifiers } : {}), left: { units: team }, right: { units: opp.team }
  }, content);
  const alive = (side: 0 | 1) => log.units.filter(u => u.side === side && !u.spawn && (log.finalHp[u.uid] ?? 0) > 0).length;
  return { win: log.winner === 0, time: log.duration, timeout: log.duration >= d.maxTime - 0.05, alive: alive(0), foe: alive(1) };
}

export interface TierStats {
  win: number;
  /** Phần trận hết giờ (mọi trận), phần trận thua là hết giờ. */
  timeout: number;
  loseTimeout: number;
  /** Thời lượng trung bình, người sống trung bình hai phe. */
  time: number;
  alive: number;
  foe: number;
  /** Lực chiến bot so với đội mẫu. */
  ratio: number;
}

/** Mẫu s đánh bot ô slot ở điểm points qua seeds bộ đối thủ. */
export function tierStats(s: DaySample, slot: number, points: number, seeds = SEEDS, d: ArenaData = arenaData): TierStats {
  const team = sampleTeam(s);
  const runs: ArenaFight[] = [];
  let ratio = 0;
  for (let i = 0; i < seeds; i++) {
    const base = offerOf(s, i, points);
    const opp = arenaOpponents(base, d)[slot]!;
    ratio += opp.power / base.power;
    runs.push(arenaFight(team, opp, hashSeed('arena-tran', s.day, slot, i), d));
  }
  const n = runs.length;
  const losses = runs.filter(r => !r.win);
  return {
    win: runs.filter(r => r.win).length / n,
    timeout: runs.filter(r => r.timeout).length / n,
    loseTimeout: losses.length ? losses.filter(r => r.timeout).length / losses.length : 0,
    time: runs.reduce((a, r) => a + r.time, 0) / n,
    alive: runs.reduce((a, r) => a + r.alive, 0) / n,
    foe: runs.reduce((a, r) => a + r.foe, 0) / n,
    ratio: ratio / n
  };
}

/** Điểm đại diện của hạng i (giữa hạng, hạng cuối thì trên mốc 150). */
export function rankPoints(i: number, d: ArenaData = arenaData): number {
  const lo = d.ranks[i]!.points;
  const hi = d.ranks[i + 1]?.points ?? lo + 300;
  return i === 0 ? d.startPoints : Math.round((lo + hi) / 2);
}

/** Tỷ lệ thắng theo [hạng][ô] của mẫu s. */
export function winGrid(s: DaySample, seeds = SEEDS, d: ArenaData = arenaData): TierStats[][] {
  return d.ranks.map((_, r) => d.tiers.map((_, slot) => tierStats(s, slot, rankPoints(r, d), seeds, d)));
}

export type Policy = 'vua' | 'loi';

export interface SeasonWalk {
  /** Điểm kỳ vọng cuối mùa, hạng cuối mùa. */
  points: number;
  rank: string;
  /** Số trận để lên hạng thứ hai (Bạc) từ startPoints; Infinity nếu không lên. */
  toSecond: number;
  /** Xu Danh Vọng, vàng kỳ vọng mỗi tuần từ trận (chưa gồm thưởng mùa). */
  coinsWeek: number;
  goldWeek: number;
  /** Phần trăm trận ở từng ô. */
  slotShare: number[];
}

const qtyOf = (r: Reward, item: string) => r.reduce((a, x) => a + (x.item === item ? x.qty : 0), 0);

/** Vé mỗi ngày. */
export const ticketsPerDay = (d: ArenaData = arenaData) => (items[d.ticket] as { daily?: number } | undefined)?.daily ?? 5;

/**
 * Đi điểm kỳ vọng một mùa: seasonWeeks x 7 ngày x vé mỗi ngày trận, mỗi trận chọn ô theo policy ('vua' luôn ô vừa, 'loi' ô có
 * điểm kỳ vọng cao nhất ở hạng hiện tại), điểm += p x win + (1 - p) x lose với p đo ở hạng hiện tại. grid là bảng thắng
 * [hạng][ô] cố định hoặc hàm theo ngày thứ mấy của mùa (người chơi lớn dần). stage là ải đã qua để tính vàng.
 */
export function seasonWalk(
  grid: TierStats[][] | ((day: number) => TierStats[][]), policy: Policy, stage: number, start = arenaData.startPoints, d: ArenaData = arenaData
): SeasonWalk {
  const per = ticketsPerDay(d);
  const fights = d.seasonWeeks * 7 * per;
  const gridAt = typeof grid === 'function' ? grid : () => grid;
  let points = start;
  let toSecond = Infinity;
  let coins = 0, gold = 0;
  const share = d.tiers.map(() => 0);
  const winR = arenaFightReward(true, stage, d), loseR = arenaFightReward(false, stage, d);
  for (let i = 0; i < fights; i++) {
    const r = arenaRankIndex(points, d);
    const g = gridAt(Math.floor(i / per))[r]!;
    const ev = d.tiers.map((t, slot) => g[slot]!.win * t.win + (1 - g[slot]!.win) * t.lose);
    const slot = policy === 'vua' ? 1 : ev.indexOf(Math.max(...ev));
    const p = g[slot]!.win;
    share[slot]!++;
    points = Math.max(0, points + ev[slot]!);
    coins += p * qtyOf(winR, d.currency) + (1 - p) * qtyOf(loseR, d.currency);
    gold += p * qtyOf(winR, 'vang') + (1 - p) * qtyOf(loseR, 'vang');
    if (toSecond === Infinity && arenaRankIndex(points, d) >= 1) toSecond = i + 1;
  }
  return {
    points: Math.round(points), rank: d.ranks[arenaRankIndex(points, d)]!.id, toSecond,
    coinsWeek: Math.round(coins / d.seasonWeeks), goldWeek: Math.round(gold / d.seasonWeeks), slotShare: share.map(x => x / fights)
  };
}

/** Xu Danh Vọng mỗi tuần tính cả thưởng mùa (chia đều seasonWeeks) theo điểm cuối mùa. */
export function weeklyCoins(w: SeasonWalk, d: ArenaData = arenaData): number {
  return Math.round(w.coinsWeek + qtyOf(arenaSeasonEnd(w.points, d).reward, d.currency) / d.seasonWeeks);
}

/** Giá mua sạch cửa hàng Danh Vọng một kỳ ở ải đã qua stage. */
export function shopBuyout(stage: number): number {
  const shop = shopById['danh_vong']!;
  return shop.pool.filter(g => (g.minStage ?? 0) <= stage).reduce((a, g) => a + g.price.qty * (g.limit || 1), 0);
}

/** Ải đã qua của mẫu (ải boss chương của mẫu). */
export const sampleStage = (s: DaySample) => stageNumber(s.chapter, 30);

export interface DayReport {
  day: number;
  power: number;
  /** Ba ô ở hạng khởi điểm. */
  start: TierStats[];
  grid: TierStats[][];
  vua: SeasonWalk;
  loi: SeasonWalk;
  buyout: number;
}

export function dayReport(day: number, seeds = SEEDS, d: ArenaData = arenaData): DayReport {
  const s = sampleOf(day);
  const grid = winGrid(s, seeds, d);
  const stage = sampleStage(s);
  return {
    day, power: Math.round(teamPower(sampleTeam(s), content)), start: grid[0]!, grid,
    vua: seasonWalk(grid, 'vua', stage, d.startPoints, d), loi: seasonWalk(grid, 'loi', stage, d.startPoints, d), buyout: shopBuyout(stage)
  };
}

export interface SeasonReport {
  /** Người mới: vào mùa ở ngày 3 của tài khoản, lớn dần theo DAYS (ngày 3 tới 59). Người lâu năm: ngày 30 suốt mùa. */
  fresh: { vua: SeasonWalk; loi: SeasonWalk };
  veteran: { vua: SeasonWalk; loi: SeasonWalk };
}

/** Bảng thắng của mẫu ở ngày tài khoản day (mẫu lớn nhất trong DAYS không quá day). */
export function gridOfDay(grids: ReadonlyMap<number, TierStats[][]>, day: number): TierStats[][] {
  let best = DAYS[0]!;
  for (const x of DAYS) if (x <= day && grids.has(x)) best = x;
  return grids.get(best)!;
}

export function seasonReport(grids: ReadonlyMap<number, TierStats[][]>, d: ArenaData = arenaData): SeasonReport {
  const first = DAYS[0]!;
  const stage = sampleStage(sampleOf(14));
  const fresh = (p: Policy) => seasonWalk(day => gridOfDay(grids, first + day), p, stage, d.startPoints, d);
  const vet = grids.get(30)!;
  const stage30 = sampleStage(sampleOf(30));
  return {
    fresh: { vua: fresh('vua'), loi: fresh('loi') },
    veteran: { vua: seasonWalk(vet, 'vua', stage30, d.startPoints, d), loi: seasonWalk(vet, 'loi', stage30, d.startPoints, d) }
  };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function formatSeason(r: SeasonReport, d: ArenaData = arenaData): string {
  const walk = (name: string, w: SeasonWalk) => `  ${name}: ${w.points} điểm (${w.rank}), lên hạng 2 sau ${w.toSecond} trận, ô ${w.slotShare.map(pct).join('/')}, ` +
    `Danh Vọng ${w.coinsWeek} mỗi tuần (${weeklyCoins(w, d)} tính cả thưởng mùa)`;
  return ['mùa 8 tuần, 5 vé mỗi ngày:',
    walk('người mới (ngày 3 tới 59), luôn ô vừa', r.fresh.vua), walk('người mới, chọn ô lời nhất', r.fresh.loi),
    walk('người lâu năm (ngày 30), luôn ô vừa', r.veteran.vua), walk('người lâu năm, chọn ô lời nhất', r.veteran.loi),
    `  cửa hàng Danh Vọng mua sạch ${shopBuyout(MAX_STAGE)}, bằng ${(shopBuyout(MAX_STAGE) / weeklyCoins(r.fresh.vua, d)).toFixed(2)} tuần thu nhập ` +
    `người mới, ${(shopBuyout(MAX_STAGE) / weeklyCoins(r.veteran.vua, d)).toFixed(2)} tuần người lâu năm (luôn ô vừa)`].join('\n');
}

export function formatDay(r: DayReport, d: ArenaData = arenaData): string {
  const lines: string[] = [];
  lines.push(`ngày ${r.day} (lực ${r.power}):`);
  for (const [slot, t] of r.start.entries()) {
    lines.push(`  ô ${slot} (x${t.ratio.toFixed(2)}): thắng ${pct(t.win).padStart(4)}, hết giờ ${pct(t.timeout).padStart(4)} (thua vì hết giờ ${pct(t.loseTimeout)}), ` +
      `trận ${t.time.toFixed(0)} giây, còn sống ${t.alive.toFixed(1)} : ${t.foe.toFixed(1)}`);
  }
  lines.push(`  thắng theo hạng (dễ / vừa / khó): ${r.grid.map((g, i) => `${d.ranks[i]!.id} ${g.map(t => pct(t.win)).join('/')}`).join(', ')}`);
  const walk = (name: string, w: SeasonWalk) => `  mùa ${name}: ${w.points} điểm (${w.rank}), lên hạng 2 sau ${w.toSecond} trận, ` +
    `ô ${w.slotShare.map(pct).join('/')}, Danh Vọng ${w.coinsWeek} mỗi tuần (${weeklyCoins(w, d)} tính cả thưởng mùa), vàng ${w.goldWeek} mỗi tuần`;
  lines.push(walk('luôn ô vừa', r.vua));
  lines.push(walk('chọn ô lời nhất', r.loi));
  lines.push(`  cửa hàng Danh Vọng mua sạch ${r.buyout}, bằng ${(r.buyout / weeklyCoins(r.vua, d)).toFixed(2)} tuần thu nhập (ô vừa)`);
  return lines.join('\n');
}

/** Luật thử để so (arena và arena:tune nhận --luat <tên>): giảm thủ hai phe (cần sim kẹp thủ không âm), cấm hồi máu. */
export const RULE_PRESETS: Readonly<Record<string, ArenaData['modifiers']>> = {
  none: [],
  def50: [{ kind: 'stat', side: 0, stat: 'def', value: -0.50 }, { kind: 'stat', side: 1, stat: 'def', value: -0.50 }],
  def60: [{ kind: 'stat', side: 0, stat: 'def', value: -0.60 }, { kind: 'stat', side: 1, stat: 'def', value: -0.60 }],
  def70: [{ kind: 'stat', side: 0, stat: 'def', value: -0.70 }, { kind: 'stat', side: 1, stat: 'def', value: -0.70 }],
  def80: [{ kind: 'stat', side: 0, stat: 'def', value: -0.80 }, { kind: 'stat', side: 1, stat: 'def', value: -0.80 }],
  def90: [{ kind: 'stat', side: 0, stat: 'def', value: -0.90 }, { kind: 'stat', side: 1, stat: 'def', value: -0.90 }],
  def100: [{ kind: 'stat', side: 0, stat: 'def', value: -1 }, { kind: 'stat', side: 1, stat: 'def', value: -1 }],
  noheal: [{ kind: 'noHeal' }]
};

/** Bản sao arenaData với luật rule (không ghi thì giữ nguyên). */
export function withRule(rule: string | undefined, d: ArenaData = arenaData): ArenaData {
  if (!rule) return d;
  const m = RULE_PRESETS[rule];
  if (!m) throw new Error(`không có luật ${rule}; có ${Object.keys(RULE_PRESETS).join(', ')}`);
  return { ...d, modifiers: m };
}

/** Lấy giá trị của cờ --name trong args (và bỏ khỏi args). */
export function takeFlag(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
}
