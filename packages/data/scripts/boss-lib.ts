// Cân bằng Săn Boss bản offline (bosses.json) theo đội mẫu ngày N (scripts/campaign-lib.ts).
// Dùng chung cho test/bosses.test.ts, scripts/boss.ts (in bảng) và scripts/boss-tune.ts (dò hpPerPower, bonus từng boss).
// Máu boss theo lực chiến của chính người chơi (bossMaxHp), cấp và sao theo ải gốc (ải cao nhất đã qua). Người chơi đúng đường
// cong là mẫu tham chiếu chương c (CHAPTER_REFS[c - 1], vừa qua trọn chương c) đánh boss ở ải gốc c x 30. "Vượt đường cong" là
// mẫu chương sau đánh ở cùng ải gốc (kẹt ải, đội lớn lên nhờ treo máy): máu boss vẫn theo lực chiến của mẫu đó nên chỉ hơn nhờ
// boss cấp thấp hơn đội (đánh đau hơn), không nhờ máu boss thấp.
// Lực chiến của mẫu tính như bossPower của core: tổng powerOf của 5 tướng đứng một mình có trang bị (mẫu không có bonus Lục).
// Một ngày là hai lượt (2 vé): lượt 1 vào trận đầy máu, lượt 2 vào với máu còn lại, mỗi lượt 60 giây, đội DEFAULT_LINEUP đứng
// như chiến dịch, boss ô 4 phe phải (bossBattle). Mục tiêu ở TARGETS.
// Săn Boss mở ở ải 105 (4-15, unlocks.json) nên bảng đo từ chương 4 (mẫu ngày 5) tới chương 10 (mẫu ngày 30).
import { hashSeed, powerOf, simulateBattle, unitStats } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { bossBattle, bossData, bossFightReward, bossMaxHpAt, bossMilestoneReward, bossMilestonesReached, content, shopById, stageNumber } from '../src';
import type { BossData, Reward } from '../src';
import { CHAPTER_REFS, sampleTeam } from './campaign-lib';
import type { DaySample } from './campaign-lib';

/** Số hạt giống mỗi (boss, chương, mẫu) khi đo; mỗi hạt giống là một ngày hai lượt. */
export const SEEDS = 4;
/** Chương đầu có Săn Boss (world_boss mở ở ải 105). */
export const FIRST_CHAPTER = 4;
/** Lượt mỗi ngày (ve_boss 2 mỗi ngày). */
export const FIGHTS_PER_DAY = 2;
/** Giây mà cả đội ngã trước đó tính là ngã sớm. */
export const EARLY_WIPE = 40;

export const refOf = (chapter: number): DaySample => CHAPTER_REFS[Math.min(CHAPTER_REFS.length, Math.max(1, chapter)) - 1]!;
export const refStage = (chapter: number) => stageNumber(chapter, 30);

/** Lực chiến của mẫu như bossPower: tổng powerOf của từng tướng đứng một mình (5 tướng, đủ powerTop). */
export function samplePower(team: readonly UnitInput[]): number {
  return team.map(u => powerOf(unitStats(u, [u], content))).sort((a, b) => b - a)
    .slice(0, bossData.powerTop).reduce((a, p) => a + p, 0);
}

export interface BossFight {
  /** Sát thương lượt này (BattleLog.score.bossDamage). */
  dealt: number;
  /** Phần máu tối đa bào được (0..1). */
  pct: number;
  time: number;
  killed: boolean;
  /** Cả đội ngã trước hết giờ (boss chưa gục). */
  wiped: boolean;
  /** Số tướng phe ta còn sống lúc hết trận (không tính đơn vị tạm). */
  alive: number;
}

/** Một lượt như BattleScreen nhánh boss: bossBattle ở ải gốc stage, vào trận với hp máu. */
export function bossFight(id: string, stage: number, team: UnitInput[], maxHp: number, hp: number, seed: number, d: BossData = bossData): BossFight {
  const bd = bossBattle(id, stage, maxHp, hp, d)!;
  const log = simulateBattle({
    seed, mode: 'boss', maxTime: bd.maxTime, modifiers: bd.modifiers, left: { units: team }, right: { units: [bd.unit] }
  }, content);
  const dealt = Math.min(bd.hp, log.score?.bossDamage ?? 0);
  const killed = dealt >= bd.hp;
  const alive = log.units.filter(u => u.side === 0 && (log.finalHp[u.uid] ?? 0) > 0).length;
  return { dealt, pct: dealt / maxHp, time: log.duration, killed, wiped: !killed && log.duration < bd.maxTime - 0.05, alive };
}

export interface BossDay { maxHp: number; fights: BossFight[]; total: number; killed: boolean }

/** Một ngày FIGHTS_PER_DAY lượt của mẫu s ở ải gốc stage (máu chốt theo lực chiến của mẫu, giữ qua các lượt). */
export function bossDay(id: string, stage: number, s: DaySample, seed: number, d: BossData = bossData): BossDay {
  const team = sampleTeam(s);
  const maxHp = bossMaxHpAt(samplePower(team), stage, d);
  const fights: BossFight[] = [];
  let damage = 0;
  for (let k = 0; k < FIGHTS_PER_DAY && damage < maxHp; k++) {
    const f = bossFight(id, stage, team, maxHp, maxHp - damage, hashSeed('boss_mau', id, stage, s.day, seed, k), d);
    fights.push(f);
    damage += f.dealt;
  }
  return { maxHp, fights, total: Math.min(1, damage / maxHp), killed: damage >= maxHp };
}

export interface BossStats {
  power: number;
  maxHp: number;
  /** Phần máu trung bình lượt đầu (đầy máu). */
  first: number;
  minFirst: number;
  maxFirst: number;
  /** Phần máu cộng dồn trung bình sau hai lượt. */
  total: number;
  kill: number;
  /** Tỷ lệ lượt (mọi lượt) cả đội ngã trước EARLY_WIPE giây. */
  early: number;
  /** Thời gian trung bình của lượt đầu. */
  time: number;
  /** Số tướng còn sống trung bình lúc hết lượt (mọi lượt). */
  alive: number;
  days: BossDay[];
}

export function bossStats(id: string, stage: number, s: DaySample, seeds = SEEDS, d: BossData = bossData): BossStats {
  const days: BossDay[] = [];
  for (let i = 0; i < seeds; i++) days.push(bossDay(id, stage, s, i, d));
  const firsts = days.map(x => x.fights[0]!.pct);
  const all = days.flatMap(x => x.fights);
  const n = days.length;
  return {
    power: samplePower(sampleTeam(s)), maxHp: days[0]!.maxHp,
    first: firsts.reduce((a, x) => a + x, 0) / n, minFirst: Math.min(...firsts), maxFirst: Math.max(...firsts),
    total: days.reduce((a, x) => a + x.total, 0) / n,
    kill: days.filter(x => x.killed).length / n,
    early: all.filter(f => f.wiped && f.time < EARLY_WIPE).length / all.length,
    time: days.reduce((a, x) => a + x.fights[0]!.time, 0) / n,
    alive: all.reduce((a, f) => a + f.alive, 0) / all.length,
    days
  };
}

/** Độ lệch mẫu so với chương của ải gốc: -1 mẫu chương trước, 0 đúng đường cong, 1 mẫu chương sau, 2 mẫu hai chương sau. */
export type Ahead = -1 | 0 | 1 | 2;
export const AHEADS: readonly Ahead[] = [-1, 0, 1, 2];

/** Bảng refPower của bosses.json: lực chiến (như bossPower) của mẫu tham chiếu chương c ở ải c x 30, c từ 1 tới 10. */
export function refPowerTable(): [number, number][] {
  return CHAPTER_REFS.map((s, i) => [refStage(i + 1), samplePower(sampleTeam(s))]);
}

/**
 * Mục tiêu (trung bình mọi boss, mọi chương có mẫu):
 *   - đúng đường cong: lượt đầu bào 15 đến 35% máu tối đa, hai lượt cộng dồn 30 đến 55% (qua mốc 30%, chạm mốc 50% khi may),
 *     gần như không gục boss; cả đội ngã trước giây 40 hiếm.
 *   - mẫu chương trước (yếu hơn một chương): hai lượt vẫn qua mốc 10 đến 20%.
 *   - mẫu chương sau (mạnh hơn khoảng một chương): hai lượt qua mốc 70%, đôi khi gục. Gục phần lớn số ngày là không với tới:
 *     sát thương của mẫu chương sau chỉ khoảng 1,3 lần mẫu đúng đường cong ở cùng ải gốc, gục cần gấp đôi, và stageWeight càng
 *     cao thì lực chiến lệch nhỏ đổi phần trăm bào càng mạnh (xem đầu scripts/boss-tune.ts).
 *   - mẫu hai chương sau (mạnh hơn một mốc ngày): gục trong ngày.
 * Mỗi boss: lượt đầu của mẫu đúng đường cong trong khoảng BOSS_SPREAD quanh trung bình chung.
 */
export const TARGETS: Readonly<Record<Ahead, { first?: [number, number]; total?: [number, number]; kill?: [number, number]; early?: number }>> = {
  [-1]: { total: [0.1, 0.45], kill: [0, 0], early: 0.25 },
  0: { first: [0.15, 0.35], total: [0.3, 0.55], kill: [0, 0.1], early: 0.15 },
  1: { total: [0.75, 1], early: 0.1 },
  2: { kill: [0.9, 1], early: 0.05 }
};
/** Lượt đầu của từng boss (mẫu đúng đường cong, trung bình các chương) lệch trung bình chung không quá chừng này (tỷ lệ). */
export const BOSS_SPREAD = 0.3;

export interface BossRow { boss: string; chapter: number; stage: number; ahead: Ahead; sample: DaySample; stats: BossStats }

export function bossTable(seeds = SEEDS, d: BossData = bossData, opts: { only?: readonly string[]; aheads?: readonly Ahead[]; chapters?: readonly number[] } = {}): BossRow[] {
  const rows: BossRow[] = [];
  const chapters = opts.chapters ?? [4, 5, 6, 7, 8, 9, 10];
  for (const boss of d.rotation) {
    if (opts.only && !opts.only.includes(boss)) continue;
    for (const c of chapters) {
      for (const ahead of opts.aheads ?? AHEADS) {
        if (c + ahead > 10 || c + ahead < 1) continue;
        const stage = refStage(c);
        const sample = refOf(c + ahead);
        rows.push({ boss, chapter: c, stage, ahead, sample, stats: bossStats(boss, stage, sample, seeds, d) });
      }
    }
  }
  return rows;
}

export interface BossSummary { key: string; n: number; first: number; total: number; kill: number; early: number; time: number; alive: number }

export function summarizeBy(rows: readonly BossRow[], key: (r: BossRow) => string): BossSummary[] {
  const keys = [...new Set(rows.map(key))];
  return keys.map(k => {
    const rs = rows.filter(r => key(r) === k);
    const avg = (f: (s: BossStats) => number) => rs.reduce((a, r) => a + f(r.stats), 0) / rs.length;
    return { key: k, n: rs.length, first: avg(s => s.first), total: avg(s => s.total), kill: avg(s => s.kill), early: avg(s => s.early), time: avg(s => s.time), alive: avg(s => s.alive) };
  });
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const AHEAD_TEXT: Record<Ahead, string> = { [-1]: 'mẫu chương trước', 0: 'đúng đường cong', 1: 'mẫu chương sau', 2: 'mẫu hai chương sau' };

export const formatRow = (r: BossRow) => {
  const s = r.stats;
  return `${r.boss.padEnd(20)} chương ${String(r.chapter).padStart(2)} (ải ${r.stage}) ${AHEAD_TEXT[r.ahead].padEnd(18)} ngày ${String(r.sample.day).padStart(2)}: ` +
    `lực ${s.power}, máu ${s.maxHp}; lượt đầu ${pct(s.first).padStart(4)} (${pct(s.minFirst)} đến ${pct(s.maxFirst)}), ` +
    `hai lượt ${pct(s.total).padStart(4)}, gục ${pct(s.kill).padStart(4)}, ngã sớm ${pct(s.early)}, còn sống ${s.alive.toFixed(1)}`;
};

// Thu nhập

/** Giá mua sạch cửa hàng Vảy Boss một kỳ ở ải đã qua stage (món có minStage cao hơn chưa bày). */
export function shopBuyout(stage: number): number {
  const shop = shopById['vay_boss']!;
  return shop.pool.filter(g => (g.minStage ?? 0) <= stage).reduce((a, g) => a + g.price.qty * (g.limit || 1), 0);
}

const qtyOf = (r: Reward, item: string) => r.reduce((a, x) => a + (x.item === item ? x.qty : 0), 0);

export interface DayIncome { xu: number; gold: number; kc: number; linh: number }

/** Thưởng một ngày của d (hai lượt và mọi mốc đạt) ở ải gốc stage. */
export function dayIncome(day: BossDay, stage: number, d: BossData = bossData): DayIncome {
  const parts: Reward = [];
  for (const f of day.fights) parts.push(...bossFightReward(f.dealt, day.maxHp, stage, d));
  const damage = Math.round(day.total * day.maxHp);
  for (const i of bossMilestonesReached(damage, day.maxHp, d)) parts.push(...bossMilestoneReward(i, stage, d));
  return { xu: qtyOf(parts, d.currency), gold: qtyOf(parts, 'vang'), kc: qtyOf(parts, 'kimcuong'), linh: qtyOf(parts, 'linh_thucthinh') };
}

export interface IncomeRow { chapter: number; day: number; stage: number; perDay: DayIncome; perWeek: number; line: string }

/** Thu nhập của người chơi đúng đường cong theo chương: trung bình mọi boss trong tuần, mọi hạt giống. */
export function incomeTable(seeds = SEEDS, d: BossData = bossData, rows?: readonly BossRow[]): IncomeRow[] {
  const out: IncomeRow[] = [];
  for (let c = FIRST_CHAPTER; c <= 10; c++) {
    const stage = refStage(c);
    const s = refOf(c);
    const days: BossDay[] = [];
    for (const boss of d.rotation) {
      const row = rows?.find(r => r.boss === boss && r.chapter === c && r.ahead === 0);
      days.push(...(row ? row.stats.days : bossStats(boss, stage, s, seeds, d).days));
    }
    const inc = days.map(x => dayIncome(x, stage, d));
    const avg = (f: (x: DayIncome) => number) => inc.reduce((a, x) => a + f(x), 0) / inc.length;
    const perDay = { xu: avg(x => x.xu), gold: avg(x => x.gold), kc: avg(x => x.kc), linh: avg(x => x.linh) };
    const perWeek = perDay.xu * 7;
    out.push({
      chapter: c, day: s.day, stage, perDay, perWeek,
      line: `chương ${c} (ngày ${s.day}, ải ${stage}): mỗi ngày ${Math.round(perDay.xu)} Vảy, ${Math.round(perDay.gold)} vàng, ` +
        `${Math.round(perDay.kc)} kim cương, ${perDay.linh.toFixed(2)} Linh Thức Tỉnh; ${Math.round(perWeek)} Vảy mỗi tuần`
    });
  }
  return out;
}
