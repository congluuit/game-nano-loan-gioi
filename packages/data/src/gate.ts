// Giữ Cổng Thiên Thư: chế độ thủ thành, 5 tướng của ta đứng trước Cổng ở mép dưới sân, quái
// vào từ mép trên theo 10 sóng. Số liệu ở gate.json, chữ ở text/gate.vi.json; logic (vé, lượt, điểm, thưởng, xem) ở @nxt/core
// reducers/gate.ts; luật trận (Cổng, sóng, quái ưu tiên đi tới Cổng) ở @nxt/sim battle/waves.ts.
// Quy ước:
//   - Ba độ khó (difficulties) mở khi tính năng gate mở và đã qua ải unlockStage. Mỗi lượt đánh tốn 1 vé ticket (gate_start).
//   - Sóng sinh tất định bằng gateWaves(độ khó, ải gốc, tuần): ải gốc là ải chiến dịch cao nhất đã qua lúc gate_start (core giữ
//     trong lượt), tuần là số tuần game từ epoch (đổi boss sóng giữa). Không dùng ctx.rng nên client, server và màn xem trước
//     cùng thấy một trận. Sóng i (từ 1) tới giây first + (i - 1) x interval, số quái nội suy từ size[0] tới size[1], quái lấy từ
//     pool; sóng có trong bosses thêm một boss (cờ boss của sim, cấp cộng level) kèm escorts quái. Cấp quái là cấp địch của ải
//     gốc (stageDef.enemyLevel) cộng levelAdd của độ khó cộng levelPerWave mỗi sóng; sao là sao địch của ải gốc cộng starAdd;
//     máu, công, thủ cộng gateBonus: bonus theo ải gốc (waves.curve) gộp nhân với bonus của độ khó (0,25 là +25%). Hạn giờ
//     trận là giây sóng cuối cộng tail.
//   - Máu Cổng (gateHpOf): gateHp của độ khó nhân waves.gateHpCurve theo ải gốc (nội suy như curve, làm tròn 100).
//     Hệ số bám công gốc của quái theo ải (quái thường cấp, sao địch của ải gốc, so với ải 60) để Cổng không mỏng dần theo
//     chương; curve và bonus độ khó dò lại sau khi đổi (gate:tune).
//   - Điểm (gateScore): perWave mỗi sóng đã dọn; thắng thêm win, gate nhân phần máu Cổng còn lại và timePerSecond mỗi giây còn
//     lại của trận; tất cả nhân scoreMult của độ khó, làm tròn. Thua ở sóng 7 vẫn có điểm của 6 sóng đã dọn. Máu Cổng chỉ tính
//     khi thắng nên điểm thua tăng đúng theo sóng (thua vì tướng ngã hết mà Cổng còn máu không hơn thua vì Cổng vỡ), và mọi
//     trận thắng hơn mọi trận thua khi win lớn hơn perWave.
//   - Thưởng theo điểm: bậc rewards cao nhất có score không quá điểm lần này. Kỷ lục theo độ khó lưu ở state.gate.
//     Bản Vẽ trong thưởng (gateReward) nâng theo ải gốc: bậc ghi trong rewards là bậc sàn, ải gốc mở bậc trang bị
//     cao hơn (maxTierAt của chương đang đánh, tức chương của ải gốc + 1, cùng mốc với Bản Vẽ ở cửa hàng Gạch Cổng) thì ra
//     Bản Vẽ bậc đó.
//   - Đội: khóa đội 'gate' (lineups.defenseGate của core); đội rỗng thì client dùng đội chiến dịch.
import { hashSeed, Rng } from '@nxt/sim';
import type { Bonus, UnitInput, Wave } from '@nxt/sim';
import { heroes } from './content';
import { equipment, maxTierAt } from './equipment';
import type { ItemId, Reward } from './items';
import { MAX_STAGE, stageChapterId, stageDef } from './stages';
import type { FeatureId } from './unlocks';
import gateJson from './gate.json';
import gateTextJson from './text/gate.vi.json';

export type GateDifficultyId = string;

export interface GateRewardTier {
  /** Điểm tối thiểu của bậc. Bậc đầu là 0. */
  score: number;
  reward: Reward;
}

export interface GateDifficultyDef {
  id: GateDifficultyId;
  /** Ải chiến dịch phải qua (campaign.cleared) để mở độ khó, ngoài tính năng gate. */
  unlockStage: number;
  /** Máu Cổng trong trận (BattleInput.gate.hp, không nhân HP_SCALE). */
  gateHp: number;
  levelAdd: number;
  starAdd: number;
  /** Phần trăm máu, công, thủ cộng cho mọi quái. */
  bonus: number;
  scoreMult: number;
  /** Bậc thưởng theo điểm, score tăng dần, bậc đầu score 0. */
  rewards: GateRewardTier[];
}

export interface GateBossDef {
  /** Sóng có boss (từ 1). */
  wave: number;
  /** Boss xoay theo tuần game: heroes[tuần % số boss]. */
  heroes: string[];
  /** Cấp boss cộng thêm. */
  level: number;
  /** Số quái đi kèm boss trong sóng đó (thay cho số quái thường). */
  escorts: number;
}

export interface GateWaveDef {
  count: number;
  /** Giây sóng đầu tới. */
  first: number;
  /** Giây giữa hai sóng. */
  interval: number;
  /** Hạn giờ trận là giây sóng cuối cộng tail (như DEFENSE_TAIL của sim). */
  tail: number;
  /** Số quái sóng đầu và sóng cuối, nội suy tuyến tính, làm tròn. */
  size: [number, number];
  /** Cấp quái cộng thêm mỗi sóng sau sóng đầu. */
  levelPerWave: number;
  /**
   * Bonus chỉ số theo ải gốc (dò bằng gate:tune): điểm (ải, bonus) tăng dần theo ải, nội suy tuyến tính giữa hai điểm, ngoài
   * khoảng lấy điểm đầu hoặc cuối. Bù cho chỗ quái theo sóng (đông, cộng cấp mỗi sóng) khác đội 5 người của ải chiến dịch, để
   * độ khó Thường đều tay ở mọi chương. Gộp với bonus của độ khó bằng phép nhân (1 + a) x (1 + b) - 1.
   */
  curve: { stage: number; bonus: number }[];
  /**
   * Hệ số máu Cổng theo ải gốc: điểm (ải, mult) tăng dần, nội suy tuyến tính, kẹp hai đầu. Máu Cổng là gateHp của độ khó nhân
   * hệ số, làm tròn 100. Bám công gốc của quái thường theo ải (so với ải 60).
   */
  gateHpCurve: { stage: number; mult: number }[];
  /** Quái thường (id trong heroes/monsters.json). */
  pool: string[];
  bosses: GateBossDef[];
}

export interface GateScoreDef {
  perWave: number;
  /** Điểm khi Cổng còn đủ máu; nhân tỉ lệ máu còn lại. */
  gate: number;
  win: number;
  timePerSecond: number;
}

export interface GateData {
  feature: FeatureId;
  ticket: ItemId;
  currency: ItemId;
  /** Ngày bắt đầu đếm tuần game (xoay boss). */
  epoch: string;
  waves: GateWaveDef;
  score: GateScoreDef;
  difficulties: GateDifficultyDef[];
}

export const gateData = gateJson as unknown as GateData;

export function gateDifficulty(id: GateDifficultyId, d: GateData = gateData): GateDifficultyDef | undefined {
  return d.difficulties.find(x => x.id === id);
}

/** Số tuần game từ epoch tới ngày day (YYYY-MM-DD); ngày hỏng thì 0. */
export function gateWeek(day: string, d: GateData = gateData): number {
  const t = Date.parse(`${day}T00:00:00Z`);
  const e = Date.parse(`${d.epoch}T00:00:00Z`);
  if (Number.isNaN(t) || Number.isNaN(e)) return 0;
  return Math.max(0, Math.floor(Math.round((t - e) / 86400000) / 7));
}

/** Giây tới của sóng thứ i (từ 1). */
export function gateWaveAt(i: number, d: GateData = gateData): number {
  return d.waves.first + (i - 1) * d.waves.interval;
}

/** Nội suy tuyến tính trên các điểm (ải, giá trị) tăng dần theo ải, kẹp hai đầu; rỗng là fallback. */
function lerpStage(points: readonly { stage: number; v: number }[], stage: number, fallback: number): number {
  if (!points.length) return fallback;
  if (stage <= points[0]!.stage) return points[0]!.v;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    if (stage <= b.stage) return a.v + ((b.v - a.v) * (stage - a.stage)) / (b.stage - a.stage);
  }
  return points[points.length - 1]!.v;
}

/** Bonus theo ải gốc của waves.curve (nội suy tuyến tính, kẹp hai đầu). */
export function gateCurveBonus(stage: number, d: GateData = gateData): number {
  return lerpStage(d.waves.curve.map(p => ({ stage: p.stage, v: p.bonus })), stage, 0);
}

/** Máu Cổng của độ khó diff ở ải gốc stage: gateHp nhân waves.gateHpCurve, làm tròn 100. */
export function gateHpOf(diff: GateDifficultyDef, stage: number, d: GateData = gateData): number {
  const mult = lerpStage((d.waves.gateHpCurve ?? []).map(p => ({ stage: p.stage, v: p.mult })), clampStage(stage), 1);
  return Math.max(100, Math.round((diff.gateHp * mult) / 100) * 100);
}

/** Bonus máu, công, thủ của quái: bonus theo ải gốc gộp nhân với bonus độ khó, làm tròn 4 chữ số. */
export function gateBonus(diff: GateDifficultyDef, stage: number, d: GateData = gateData): number {
  return Math.round(((1 + gateCurveBonus(clampStage(stage), d)) * (1 + diff.bonus) - 1) * 1e4) / 1e4;
}

/** Ải gốc hợp lệ để sinh quái: kẹp vào 1 đến MAX_STAGE. */
const clampStage = (stage: number) => Math.min(MAX_STAGE, Math.max(1, Math.floor(stage) || 1));

/** Cộng pct vào máu, công, thủ. */
function statBonus(pct: number): Bonus[] {
  return pct ? [{ stat: 'hp', value: pct }, { stat: 'atk', value: pct }, { stat: 'def', value: pct }] : [];
}

/** 10 sóng của độ khó diff với ải gốc stage ở tuần week. Tất định. */
export function gateWaves(diff: GateDifficultyDef, stage: number, week: number, d: GateData = gateData): Wave[] {
  const sd = stageDef(clampStage(stage));
  const w = d.waves;
  const bonus = statBonus(gateBonus(diff, stage, d));
  const out: Wave[] = [];
  for (let i = 1; i <= w.count; i++) {
    const rng = new Rng(hashSeed('cong', diff.id, clampStage(stage), week, i));
    const level = sd.enemyLevel + diff.levelAdd + (i - 1) * w.levelPerWave;
    const star = sd.enemyStar + diff.starAdd;
    const boss = w.bosses.find(b => b.wave === i);
    const t = w.count > 1 ? (i - 1) / (w.count - 1) : 0;
    const n = boss ? boss.escorts : Math.round(w.size[0] + (w.size[1] - w.size[0]) * t);
    // Ô 0..8 (hàng 0 là hàng sát Cổng nhất khi vào sân; sim đặt theo cột cell % 3 và hàng cell / 3).
    const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    const units: UnitInput[] = [];
    if (boss) {
      const id = boss.heroes[week % boss.heroes.length]!;
      units.push({ heroId: id, cell: 1, level: level + boss.level, star, boss: true, ...(bonus.length ? { bonus } : {}) });
      cells.splice(cells.indexOf(1), 1);
    }
    for (let k = 0; k < n && cells.length > 0; k++) {
      const cell = cells.splice(rng.int(cells.length), 1)[0]!;
      units.push({ heroId: rng.pick(w.pool), cell, level, star, ...(bonus.length ? { bonus } : {}) });
    }
    out.push({ at: gateWaveAt(i, d), units });
  }
  return out;
}

/** Một trận Giữ Cổng đầy đủ để dựng BattleInput (thiếu phe ta và seed). */
export interface GateBattleDef {
  difficulty: GateDifficultyDef;
  stage: number;
  week: number;
  waves: Wave[];
  gate: { hp: number };
  /** Hạn giờ trận (BattleInput.maxTime): giây sóng cuối cộng waves.tail. */
  maxTime: number;
  /** Nền trận: nền chương của ải gốc. */
  bg: string;
  /** Có boss ở sóng nào đó (HUD). */
  boss: boolean;
}

export function gateBattle(id: GateDifficultyId, stage: number, week: number, d: GateData = gateData): GateBattleDef | null {
  const diff = gateDifficulty(id, d);
  if (!diff) return null;
  return {
    difficulty: diff, stage: clampStage(stage), week, waves: gateWaves(diff, stage, week, d), gate: { hp: gateHpOf(diff, stage, d) },
    maxTime: gateWaveAt(d.waves.count, d) + d.waves.tail,
    bg: stageDef(clampStage(stage)).chapter.bg, boss: d.waves.bosses.length > 0
  };
}

/** Kết quả một lượt dùng tính điểm: sóng đã dọn, máu Cổng còn, giây trận lúc hết, thắng, hạn giờ của trận. */
export interface GateOutcome { waves: number; gateHp: number; gateMaxHp: number; time: number; maxTime: number; win: boolean }

/** Điểm một lượt (xem đầu file). */
export function gateScore(diff: GateDifficultyDef, o: GateOutcome, d: GateData = gateData): number {
  const s = d.score;
  const pct = o.gateMaxHp > 0 ? Math.min(1, Math.max(0, o.gateHp / o.gateMaxHp)) : 0;
  const waves = Math.min(d.waves.count, Math.max(0, Math.floor(o.waves)));
  let raw = waves * s.perWave;
  if (o.win) raw += s.win + pct * s.gate + Math.max(0, o.maxTime - o.time) * s.timePerSecond;
  return Math.round(raw * diff.scoreMult);
}

/** Bậc thưởng của điểm score (Bản Vẽ ghi theo bậc sàn; thưởng thật theo ải gốc ở gateReward). */
export function gateRewardOf(diff: GateDifficultyDef, score: number): GateRewardTier {
  let pick = diff.rewards[0]!;
  for (const t of diff.rewards) if (score >= t.score) pick = t;
  return pick;
}

const BLUEPRINT = /^ban_ve_t(\d+)$/;

/** Bậc Bản Vẽ ở ải gốc stage: bậc trang bị mở ở chương đang đánh (chương của ải gốc + 1). */
export function gateBlueprintTier(stage: number): number {
  return maxTierAt(stageChapterId(clampStage(stage) + 1), equipment);
}

/** Thưởng của bậc tier ở ải gốc stage: Bản Vẽ ban_ve_t<n> nâng lên bậc gateBlueprintTier(stage) nếu cao hơn n. */
export function gateTierReward(tier: GateRewardTier, stage: number): Reward {
  const want = gateBlueprintTier(stage);
  return tier.reward.map(r => {
    const m = BLUEPRINT.exec(r.item);
    return m && want > Number(m[1]) ? { item: `ban_ve_t${want}`, qty: r.qty } : { item: r.item, qty: r.qty };
  });
}

/** Thưởng một lượt điểm score ở ải gốc stage (bậc gateRewardOf, Bản Vẽ theo ải). */
export function gateReward(diff: GateDifficultyDef, score: number, stage: number): Reward {
  return gateTierReward(gateRewardOf(diff, score), stage);
}

// Chữ

export interface GateText {
  name: string;
  tagline: string;
  /** Tên và câu ngắn của độ khó theo id. */
  difficulties: Record<string, { name: string; desc: string }>;
  /** Lời khuyên xếp trận chung của chế độ (màn Giữ Cổng). */
  tips: string[];
  /** Câu hết trận theo kết quả. */
  win: string[];
  lose: string[];
  /** Câu khi Cổng vỡ. */
  broken: string[];
  /** Toast khi hết vé. */
  noTicket: string;
  /** Câu báo khi sóng tới: sóng thường, sóng có boss, sóng cuối. */
  waves: { normal: string[]; boss: string[]; final: string[] };
  /** Câu quái hay boss nói khi vào sóng, khóa là id quái. */
  enter: Record<string, string[]>;
  /** Câu khi lập kỷ lục mới. */
  record: string[];
}

const gateText = gateTextJson as unknown as GateText;

export function gateTextOf(): GateText {
  return gateText;
}

// Kiểm dữ liệu

export function validateGate(d: GateData, itemIds: ReadonlySet<string>, features: ReadonlySet<string>): string[] {
  const errs: string[] = [];
  if (!features.has(d.feature)) errs.push(`tính năng ${d.feature} không có trong unlocks.json`);
  if (!itemIds.has(d.ticket)) errs.push(`vé ${d.ticket} không có`);
  if (!itemIds.has(d.currency)) errs.push(`tiền ${d.currency} không có`);
  const w = d.waves;
  if (!(w.count >= 1)) errs.push('waves.count phải từ 1');
  if (!(w.first >= 0 && w.interval > 0 && w.tail > 0)) errs.push('waves.first, interval, tail không hợp lệ');
  if (!(w.size[0] >= 1 && w.size[1] >= w.size[0] && w.size[1] <= 8)) errs.push('waves.size phải trong 1..8 và tăng dần');
  for (const id of w.pool) if (!heroes[id]) errs.push(`quái ${id} không có`);
  if (!w.gateHpCurve?.length) errs.push('waves.gateHpCurve rỗng');
  for (let i = 0; i < (w.gateHpCurve ?? []).length; i++) {
    const p = w.gateHpCurve[i]!;
    if (!(p.mult > 0)) errs.push(`gateHpCurve ải ${p.stage}: mult phải dương`);
    if (i > 0 && !(p.stage > w.gateHpCurve[i - 1]!.stage && p.mult >= w.gateHpCurve[i - 1]!.mult)) errs.push(`gateHpCurve ải ${p.stage}: ải và mult phải tăng dần`);
  }
  for (let i = 0; i < w.curve.length; i++) {
    const p = w.curve[i]!;
    if (!(p.bonus > -0.9)) errs.push(`curve ải ${p.stage}: bonus phải lớn hơn -0,9`);
    if (i > 0 && !(p.stage > w.curve[i - 1]!.stage)) errs.push(`curve ải ${p.stage}: ải phải tăng dần`);
  }
  for (const b of w.bosses) {
    if (!(b.wave >= 1 && b.wave <= w.count)) errs.push(`boss ở sóng ${b.wave} ngoài khoảng`);
    if (!(b.escorts >= 0 && b.escorts <= 8)) errs.push(`boss sóng ${b.wave}: escorts ngoài 0..8`);
    for (const id of b.heroes) if (!heroes[id]) errs.push(`boss ${id} không có`);
  }
  const ids = new Set<string>();
  for (const x of d.difficulties) {
    if (ids.has(x.id)) errs.push(`độ khó ${x.id} trùng`);
    ids.add(x.id);
    if (!(x.unlockStage >= 0 && x.unlockStage <= MAX_STAGE)) errs.push(`${x.id}: unlockStage ngoài khoảng`);
    if (!(x.gateHp > 0)) errs.push(`${x.id}: gateHp phải dương`);
    if (!(x.scoreMult > 0)) errs.push(`${x.id}: scoreMult phải dương`);
    if (!(x.bonus > -1)) errs.push(`${x.id}: bonus phải lớn hơn -1`);
    if (x.rewards.length === 0 || x.rewards[0]!.score !== 0) errs.push(`${x.id}: bậc thưởng đầu phải có score 0`);
    for (let i = 1; i < x.rewards.length; i++) {
      if (!(x.rewards[i]!.score > x.rewards[i - 1]!.score)) errs.push(`${x.id}: bậc thưởng ${i} không tăng`);
    }
    for (const t of x.rewards) for (const r of t.reward) {
      if (!itemIds.has(r.item)) errs.push(`${x.id}: thưởng ${r.item} không có`);
      if (!(Number.isInteger(r.qty) && r.qty > 0)) errs.push(`${x.id}: số lượng ${r.item} không hợp lệ`);
    }
  }
  if (Number.isNaN(Date.parse(`${d.epoch}T00:00:00Z`))) errs.push('epoch hỏng');
  return errs;
}
