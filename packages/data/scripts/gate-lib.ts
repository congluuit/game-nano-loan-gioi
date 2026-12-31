// Cân bằng Giữ Cổng Thiên Thư (gate.json) theo đội mẫu ngày N (scripts/campaign-lib.ts).
// Dùng chung cho test/gate.test.ts, scripts/gate.ts (in bảng) và scripts/gate-tune.ts (dò bonus từng độ khó).
// Quái sinh theo ải gốc (ải cao nhất đã qua lúc gate_start), nên độ khó là tương đối: người chơi đúng đường cong (mẫu tham chiếu
// của chương c, CHAPTER_REFS[c - 1], người vừa qua trọn chương c) luôn đánh quái của ải c x 30. "Cần đội ngày sau" nghĩa là đội
// mạnh hơn đường cong ở cùng ải gốc: mẫu của chương c + 1 đánh quái của ải c x 30 (người kẹt ải, đội lớn lên nhờ treo máy).
// Mục tiêu (TARGETS, đo trên mọi chương từ chương mở độ khó tới chương 10, gộp 2 tuần boss và SEEDS hạt giống):
//   - Thường: mẫu tham chiếu thắng trọn 10 sóng hầu hết các lượt.
//   - Khó: mẫu tham chiếu thường thua (dọn được quá nửa số sóng), mẫu chương sau thắng được.
//   - Ác Mộng: mẫu tham chiếu chỉ dọn được vài sóng, mẫu chương sau vẫn thua phần lớn, mẫu hai chương sau mới có cửa.
// Đội: đội chiến dịch DEFAULT_LINEUP ở cấp, sao, trang bị của mẫu (sampleTeam), đứng y như chiến dịch (đỡ đòn hàng trước).
// Số đơn vị cùng lúc trên sân (peak, không tính Cổng) đếm theo từng bước sim; mục tiêu chạy mượt 18 đơn vị.
import { Battle, hashSeed } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { content, gateBattle, gateData, gateDifficulty, gateRewardOf, gateScore, stageNumber } from '../src';
import type { GateData, GateDifficultyDef, GateDifficultyId } from '../src';
import { CHAPTER_REFS, sampleTeam } from './campaign-lib';
import type { DaySample } from './campaign-lib';

/** Số hạt giống mỗi (chương, tuần) khi đo. */
export const SEEDS = 4;
/** Hai tuần game liền nhau để gặp đủ hai boss sóng 5. */
export const WEEKS: readonly number[] = [0, 1];
/** Trần đơn vị cùng lúc trên sân (tướng ta, quái, đơn vị tạm; không tính Cổng). */
export const PEAK_CAP = 18;

/** Mẫu tham chiếu của chương c (người vừa qua trọn chương c); chương ngoài bảng thì mẫu cuối. */
export const refOf = (chapter: number): DaySample => CHAPTER_REFS[Math.min(CHAPTER_REFS.length, Math.max(1, chapter)) - 1]!;

/** Chương mở độ khó: unlockStage là ải cuối chương trước (60 là hết chương 2, độ khó mở khi đang ở chương 3). */
export const openChapter = (diff: GateDifficultyDef) => Math.max(1, Math.round(diff.unlockStage / 30));

/** Ải gốc của mẫu tham chiếu chương c: ải boss chương c. */
export const refStage = (chapter: number) => stageNumber(chapter, 30);

export interface GateFight {
  win: boolean;
  waves: number;
  gateHp: number;
  gateMaxHp: number;
  time: number;
  maxTime: number;
  score: number;
  /** Bậc thưởng (chỉ số trong rewards). */
  tier: number;
  /** Số đơn vị sống cùng lúc nhiều nhất (không tính Cổng). */
  peak: number;
}

/** Một trận Cổng như BattleScreen (đội, sóng, Cổng, hạn giờ của gateBattle); chạy từng bước để đếm đơn vị trên sân. */
export function gateFight(id: GateDifficultyId, stage: number, week: number, team: UnitInput[], seed: number, d: GateData = gateData): GateFight {
  const bd = gateBattle(id, stage, week, d)!;
  const b = new Battle({
    seed: hashSeed('cong_mau', id, stage, week, seed), left: { units: team }, right: { units: [] },
    mode: 'defense', waves: bd.waves, gate: bd.gate, maxTime: bd.maxTime
  }, content);
  let peak = 0;
  while (!b.done) {
    b.step();
    let n = 0;
    for (const u of b.units) if (u.alive && !u.gate) n++;
    if (n > peak) peak = n;
  }
  const log = b.result();
  const sc = log.score!;
  const o = {
    waves: sc.wavesCleared ?? 0, gateHp: sc.gateHp ?? 0, gateMaxHp: sc.gateMaxHp ?? bd.gate.hp, time: log.duration,
    maxTime: bd.maxTime, win: log.winner === 0
  };
  const diff = bd.difficulty;
  const score = gateScore(diff, o, d);
  const tier = diff.rewards.indexOf(gateRewardOf(diff, score));
  return { ...o, score, tier, peak };
}

export interface GateStats {
  win: number;
  /** Sóng dọn trung bình, ít nhất, nhiều nhất. */
  waves: number;
  minWaves: number;
  maxWaves: number;
  /** Phần máu Cổng còn trung bình ở trận thắng. */
  gatePct: number;
  score: number;
  /** Bậc thưởng trung bình. */
  tier: number;
  peak: number;
  runs: GateFight[];
}

/** Gộp số liệu của mẫu s đánh độ khó id ở ải gốc stage qua WEEKS x seeds trận. */
export function gateStats(id: GateDifficultyId, stage: number, s: DaySample, seeds = SEEDS, d: GateData = gateData): GateStats {
  const team = sampleTeam(s);
  const runs: GateFight[] = [];
  for (const w of WEEKS) for (let i = 0; i < seeds; i++) runs.push(gateFight(id, stage, w, team, i, d));
  const n = runs.length;
  const wins = runs.filter(r => r.win);
  return {
    win: wins.length / n,
    waves: runs.reduce((a, r) => a + r.waves, 0) / n,
    minWaves: Math.min(...runs.map(r => r.waves)),
    maxWaves: Math.max(...runs.map(r => r.waves)),
    gatePct: wins.length ? wins.reduce((a, r) => a + r.gateHp / r.gateMaxHp, 0) / wins.length : 0,
    score: runs.reduce((a, r) => a + r.score, 0) / n,
    tier: runs.reduce((a, r) => a + r.tier, 0) / n,
    peak: Math.max(...runs.map(r => r.peak)),
    runs
  };
}

/** Độ lệch mẫu so với chương của ải gốc: 0 mẫu tham chiếu, 1 mẫu chương sau, 2 mẫu hai chương sau. */
export type Ahead = 0 | 1 | 2;

/**
 * Mục tiêu theo độ khó và độ lệch mẫu: tỷ lệ thắng trong [min, max], sóng dọn trung bình ít nhất waves.
 * Đo ở mọi chương c từ chương mở tới 10; mẫu lệch k là refOf(c + k) (chương 10 không có mẫu sau thì bỏ).
 */
export const TARGETS: Readonly<Record<string, Partial<Record<Ahead, { min: number; max: number; waves?: number }>>>> = {
  normal: { 0: { min: 0.75, max: 1 } },
  hard: { 0: { min: 0, max: 0.35, waves: 5 }, 1: { min: 0.5, max: 1 } },
  nightmare: { 0: { min: 0, max: 0.1 }, 1: { min: 0, max: 0.4 }, 2: { min: 0.15, max: 1 } }
};

export interface GateRow {
  diff: GateDifficultyId;
  chapter: number;
  stage: number;
  ahead: Ahead;
  sample: DaySample;
  stats: GateStats;
}

/** Bảng dò: mỗi độ khó, mỗi chương từ chương mở tới 10, mẫu lệch 0, 1, 2 (chỉ những lệch có mục tiêu). */
export function gateTable(seeds = SEEDS, d: GateData = gateData, only?: readonly GateDifficultyId[]): GateRow[] {
  const rows: GateRow[] = [];
  for (const diff of d.difficulties) {
    if (only && !only.includes(diff.id)) continue;
    const t = TARGETS[diff.id] ?? {};
    for (let c = openChapter(diff); c <= 10; c++) {
      for (const ahead of [0, 1, 2] as Ahead[]) {
        if (!t[ahead] || c + ahead > 10) continue;
        const stage = refStage(c);
        rows.push({ diff: diff.id, chapter: c, stage, ahead, sample: refOf(c + ahead), stats: gateStats(diff.id, stage, refOf(c + ahead), seeds, d) });
      }
    }
  }
  return rows;
}

/** Trung bình theo (độ khó, lệch) của bảng. */
export function summarize(rows: readonly GateRow[]): { diff: string; ahead: Ahead; win: number; waves: number; minWin: number; maxWin: number; peak: number }[] {
  const keys = [...new Set(rows.map(r => `${r.diff}|${r.ahead}`))];
  return keys.map(k => {
    const [diff, a] = k.split('|') as [string, string];
    const rs = rows.filter(r => r.diff === diff && r.ahead === Number(a));
    return {
      diff, ahead: Number(a) as Ahead,
      win: rs.reduce((x, r) => x + r.stats.win, 0) / rs.length,
      waves: rs.reduce((x, r) => x + r.stats.waves, 0) / rs.length,
      minWin: Math.min(...rs.map(r => r.stats.win)),
      maxWin: Math.max(...rs.map(r => r.stats.win)),
      peak: Math.max(...rs.map(r => r.stats.peak))
    };
  });
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const AHEAD_TEXT = ['mẫu đúng chương', 'mẫu chương sau', 'mẫu hai chương sau'];

export const formatRow = (r: GateRow) => {
  const s = r.stats;
  return `${r.diff.padEnd(9)} chương ${String(r.chapter).padStart(2)} (ải ${r.stage}) ${AHEAD_TEXT[r.ahead]!.padEnd(18)} ngày ${String(r.sample.day).padStart(2)}: ` +
    `thắng ${pct(s.win).padStart(4)}, sóng ${s.waves.toFixed(1)} (${s.minWaves} đến ${s.maxWaves}), Cổng còn ${pct(s.gatePct).padStart(4)}, ` +
    `điểm ${Math.round(s.score)}, bậc ${s.tier.toFixed(1)}, đỉnh ${s.peak} đơn vị`;
};

/** Gạch Cổng trung bình một lượt theo bảng (bậc thưởng của từng trận). */
export function xuPerRun(id: GateDifficultyId, runs: readonly GateFight[], d: GateData = gateData): number {
  const diff = gateDifficulty(id, d)!;
  const xu = (t: number) => diff.rewards[t]!.reward.find(r => r.item === d.currency)?.qty ?? 0;
  return runs.reduce((a, r) => a + xu(r.tier), 0) / runs.length;
}
