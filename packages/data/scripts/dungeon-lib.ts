// Cân bằng phó bản tài nguyên (dungeons.json): độ khó theo đội mẫu (scripts/campaign-lib.ts) và bảng tài nguyên
// một ngày theo đường cong Dùng chung cho test/dungeons.test.ts, scripts/dungeon-probe.ts, dungeon-tune.ts.
import { hashSeed, simulateBattle, teamPower } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { content, dungeonData, dungeonTeam, equipment, idleRate, items, stageChapterId, stageDef, STAGES_PER_CHAPTER } from '../src';
import type { DungeonData, DungeonDef, DungeonTierDef } from '../src';
import { CHAPTER_REFS, DAY_SAMPLES, milestoneStage, sampleTeam } from './campaign-lib';
import type { DaySample } from './campaign-lib';

/** Ngưỡng thắng của đội tham chiếu ở mọi bậc (test); dungeon-tune nhắm TUNE_TARGET cho dư một chút. */
export const WIN_MIN = 0.9;
export const TUNE_TARGET = 0.95;

/**
 * Đội tham chiếu của bậc mở ở ải stage: mẫu (CHAPTER_REFS) của chương đã qua hết trước ải stage, tức người chơi
 * yếu nhất có thể đứng ở ải đó (đội mẫu chương c thắng boss chương c khoảng 70%). Ải dưới 30 lấy mẫu chương 1.
 */
export function gateRef(stage: number): DaySample {
  const c = Math.max(1, Math.floor(stage / STAGES_PER_CHAPTER));
  return CHAPTER_REFS.find(r => r.chapter === c) ?? CHAPTER_REFS[0]!;
}

/** Tỷ lệ thắng của team ở bậc tier qua seeds hạt giống (trận maxTime giây như phó bản thật). */
export function dungeonWinRate(team: UnitInput[], id: string, tier: number, seeds: number, d: DungeonData = dungeonData): number {
  const right = dungeonTeam(id, tier, d);
  let wins = 0;
  for (let i = 0; i < seeds; i++) {
    const log = simulateBattle({ seed: hashSeed('pho_ban', id, tier, i), maxTime: d.maxTime, left: { units: team }, right }, content);
    if (log.winner === 0) wins++;
  }
  return wins / seeds;
}

/**
 * Lực địch phó bản tối đa bấy nhiêu lần stageCapPower(ải mở): người chơi vừa qua ải mở đã thắng đội địch chiến dịch lực
 * chừng đó, mà tướng pool chiến dịch còn có cơ chế (hồi máu, khống chế) Lính Quảng Cáo không có, nên bằng lực là dễ hơn.
 * Bậc 1 mỗi phó bản (mở ngay khi tính năng mở, người chơi có thể chưa lên cấp thêm) chặt hơn: FIRST_TIER_CAP.
 */
export const POWER_CAP = 1;
export const FIRST_TIER_CAP = 0.8;
export const powerCapOf = (tier: number) => (tier === 1 ? FIRST_TIER_CAP : POWER_CAP);

const prefixPower: number[] = [0];

/**
 * Lực địch ải thường mạnh nhất từ ải 1 tới ải stage (bỏ ải boss vì boss máu x3 làm lực chiến phình). Người chơi đã qua
 * ải stage thì đã thắng mọi đội đó. Lấy cực đại cộng dồn vì lực địch chiến dịch không tăng đều theo chương (pool có cơ chế
 * không thấy trong powerOf, chương 5 yếu hơn 4, chương 9 yếu hơn 8), nhờ vậy trần tăng đơn điệu theo ải.
 */
export function stageCapPower(stage: number): number {
  for (let n = prefixPower.length; n <= stage; n++) {
    const s = stageDef(n);
    prefixPower[n] = Math.max(prefixPower[n - 1]!, s.boss ? 0 : teamPower(s.team.units, content));
  }
  return prefixPower[stage]!;
}

/** Lực chiến đội địch của bậc và trần stageCapPower của ải mở bậc đó. */
export function tierPower(id: string, tier: number, d: DungeonData = dungeonData) {
  const t = d.dungeons.find(x => x.id === id)!.tiers[tier - 1]!;
  return { dungeon: teamPower(dungeonTeam(id, tier, d).units, content), stage: stageCapPower(t.stage) };
}

export interface TierRow { id: string; tier: number; def: DungeonTierDef; ref: DaySample; win: number; power: number; stagePower: number }

/** Mọi bậc của mọi phó bản kèm tỷ lệ thắng của đội tham chiếu và lực chiến so với ải mở. */
export function tierTable(seeds: number, d: DungeonData = dungeonData): TierRow[] {
  const rows: TierRow[] = [];
  for (const g of d.dungeons) {
    g.tiers.forEach((t, i) => {
      const ref = gateRef(t.stage);
      const p = tierPower(g.id, i + 1, d);
      rows.push({ id: g.id, tier: i + 1, def: t, ref, win: dungeonWinRate(sampleTeam(ref), g.id, i + 1, seeds, d), power: p.dungeon, stagePower: p.stage });
    });
  }
  return rows;
}

/** Các bậc đội mẫu ngày N (DAY_SAMPLES) đã mở được: ải mở không vượt ải mốc của mẫu. */
export function openTiersAtDay(s: DaySample, d: DungeonData = dungeonData): { g: DungeonDef; tier: number }[] {
  const out: { g: DungeonDef; tier: number }[] = [];
  for (const g of d.dungeons) g.tiers.forEach((t, i) => { if (t.stage <= milestoneStage(s)) out.push({ g, tier: i + 1 }); });
  return out;
}

export { DAY_SAMPLES };

// Tài nguyên theo ngày

/** Ải cao nhất theo ngày, cùng mốc với bảng kinh nghiệm treo máy (test/idle.test.ts): nội suy tuyến tính giữa các mốc. */
const DAY_STAGE: [number, number][] = [[0, 0], [1, 30], [3, 90], [7, 150], [14, 210], [30, 300]];

export function stageAtDay(day: number): number {
  for (let i = 1; i < DAY_STAGE.length; i++) {
    const [d0, s0] = DAY_STAGE[i - 1]!;
    const [d1, s1] = DAY_STAGE[i]!;
    if (day <= d1) return Math.round(s0 + ((s1 - s0) * (day - d0)) / (d1 - d0));
  }
  return DAY_STAGE[DAY_STAGE.length - 1]![1];
}

/** Treo máy mỗi phút ở ải stage (idle.json). */
export const idleAt = (stage: number) => idleRate(stage, stageChapterId(stage), STAGES_PER_CHAPTER);

/** Bậc cao nhất mở được khi đã qua ải stage (giả định đã thắng mọi bậc trước, vì đội mẫu thắng chắc). 0 là chưa mở. */
export function topTierAt(g: DungeonDef, stage: number): number {
  let top = 0;
  g.tiers.forEach((t, i) => { if (t.stage <= stage) top = i + 1; });
  return top;
}

/** Vé mỗi ngày: 2 vé phát cộng 2 vé mua (items.json daily, buyGem). */
export function runsPerDay(g: DungeonDef): { free: number; bought: number } {
  const t = items[g.ticket];
  return { free: t?.daily ?? 2, bought: t?.buyGem?.length ?? 2 };
}

/** Thưởng kỳ vọng một lượt của bậc: reward cộng drops nhân chance, trang bị đếm theo món. */
export function expectedReward(t: DungeonTierDef): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of t.reward) out[r.item] = (out[r.item] ?? 0) + r.qty;
  for (const r of t.drops ?? []) out[r.item] = (out[r.item] ?? 0) + r.qty * r.chance;
  if (t.equips) out[`trang_bi_t${t.equips.tier}`] = (out[`trang_bi_t${t.equips.tier}`] ?? 0) + t.equips.count;
  return out;
}

export interface DayResourceRow {
  day: number;
  stage: number;
  /** Bậc cao nhất của mỗi phó bản (0 là chưa mở). */
  tiers: Record<string, number>;
  /** Tổng một ngày (2 vé phát cộng 2 vé mua mỗi phó bản), theo item. */
  total: Record<string, number>;
  /** Phần chỉ vé phát. */
  free: Record<string, number>;
  /** Treo máy 24 giờ ở cùng ải (để so: vàng, kinh nghiệm, Đá Đột Phá, Đá Cường Hóa). */
  idle: Record<IdleKey, number>;
  /** Cộng dồn từ ngày 0 tới hết ngày này (bước nửa ngày như test/idle.test.ts): phó bản chỉ vé phát, cả vé mua, treo máy. */
  cumFree: Record<string, number>;
  cumTotal: Record<string, number>;
  cumIdle: Record<IdleKey, number>;
}

type IdleKey = 'vang' | 'kinhnghiem' | 'da_dotpha' | 'da_cuonghoa';

function dailyAt(stage: number, d: DungeonData) {
  const tiers: Record<string, number> = {};
  const total: Record<string, number> = {};
  const free: Record<string, number> = {};
  for (const g of d.dungeons) {
    const top = topTierAt(g, stage);
    tiers[g.id] = top;
    if (!top) continue;
    const runs = runsPerDay(g);
    for (const [k, v] of Object.entries(expectedReward(g.tiers[top - 1]!))) {
      total[k] = (total[k] ?? 0) + v * (runs.free + runs.bought);
      free[k] = (free[k] ?? 0) + v * runs.free;
    }
  }
  const r = idleAt(stage);
  const minutes = 24 * 60;
  const idle: Record<IdleKey, number> = { vang: r.gold * minutes, kinhnghiem: r.exp * minutes, da_dotpha: r.breakStones * minutes, da_cuonghoa: r.stones * minutes };
  return { tiers, total, free, idle };
}

const addHalf = (acc: Record<string, number>, day: Record<string, number>) => {
  for (const [k, v] of Object.entries(day)) acc[k] = (acc[k] ?? 0) + v / 2;
};

/** Bảng tài nguyên phó bản một ngày ở các ngày days (ải theo stageAtDay, càn quét bậc cao nhất đã mở), kèm cộng dồn. */
export function dayResources(days: readonly number[], d: DungeonData = dungeonData): DayResourceRow[] {
  const last = Math.max(...days);
  const cumFree: Record<string, number> = {}, cumTotal: Record<string, number> = {};
  const cumIdle: Record<IdleKey, number> = { vang: 0, kinhnghiem: 0, da_dotpha: 0, da_cuonghoa: 0 };
  const rows: DayResourceRow[] = [];
  for (let half = 1; half <= last * 2; half++) {
    const day = half / 2;
    const stage = stageAtDay(day);
    const x = dailyAt(stage, d);
    addHalf(cumFree, x.free);
    addHalf(cumTotal, x.total);
    addHalf(cumIdle, x.idle);
    if (days.includes(day)) rows.push({ day, stage, ...x, cumFree: { ...cumFree }, cumTotal: { ...cumTotal }, cumIdle: { ...cumIdle } });
  }
  return rows;
}

/** Bậc trang bị cao nhất mở ở chương của ải stage (equipment/tiers.json). */
export function equipTierAt(stage: number): number {
  const ch = stageChapterId(stage);
  let tier = 1;
  for (const t of equipment.tiers) if (t.chapter <= ch) tier = Math.max(tier, t.tier);
  return tier;
}

// Kế hoạch thưởng (scripts/dungeon-tune.ts --rewards ghi vào dungeons.json)

/**
 * Thưởng một lượt tính bằng giờ treo máy ở ải mở bậc (idle.json):
 *   Kho Bạc: GOLD_HOURS giờ vàng ("vài giờ"). 4 lượt một ngày cộng khoảng nửa vàng treo máy 24 giờ.
 *   Lò Luyện: EXP_HOURS giờ kinh nghiệm (treo máy là nguồn chính đã đủ đường cong cấp, xem test/idle.test.ts; Lò Luyện
 *     bổ sung cho tướng ngoài đội 5 và người chơi chăm) cộng Đá Đột Phá theo BREAK_STONES (treo máy chỉ 0,008 đến 0,012
 *     mỗi phút, Lò Luyện lấp chỗ "cấp 20 chờ đá" ngày 2 và "cấp 80 chờ đá" ngày 21 của bảng treo máy).
 *   Lò Rèn: ENHANCE_HOURS giờ Đá Cường Hóa (chương 1, 2 treo máy chưa có đá thì lấy ENHANCE_MIN), một món trang bị và
 *     Bản Vẽ bậc trang bị cao nhất mở ở chương của ải mở bậc, chance Bản Vẽ tăng trong cùng bậc trang bị.
 * Mỗi số tăng ít nhất MIN_STEP lần so với bậc trước (thưởng tăng đơn điệu dù treo máy đi ngang trong chương cuối).
 */
export const GOLD_HOURS = 3;
export const EXP_HOURS = 3;
export const ENHANCE_HOURS = 5;
export const ENHANCE_MIN = 10;
export const BREAK_STONES = [4, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6];
export const BLUEPRINT_CHANCE = { start: 0.4, step: 0.15, max: 0.8 };
const MIN_STEP = 1.05;

/** Làm tròn 2 chữ số có nghĩa (từ 100 trở lên), nhỏ hơn thì làm tròn số nguyên. */
export function nice(n: number): number {
  if (n < 100) return Math.max(1, Math.round(n));
  const p = 10 ** (Math.floor(Math.log10(n)) - 1);
  return Math.round(n / p) * p;
}

/** Tăng ít nhất MIN_STEP lần so với prev rồi làm tròn (làm tròn lên nếu rơi về bằng prev). */
function above(raw: number, prev: number): number {
  let v = nice(Math.max(raw, prev * MIN_STEP));
  if (v <= prev) v = nice(prev * MIN_STEP * 1.05);
  return v <= prev ? prev + 1 : v;
}

export interface TierRewardPlan { reward: DungeonTierDef['reward']; drops?: DungeonTierDef['drops']; equips?: DungeonTierDef['equips'] }

/** Thưởng mọi bậc theo quy tắc trên, khóa theo id phó bản. Phó bản lạ giữ nguyên thưởng đang có. */
export function rewardPlan(d: DungeonData = dungeonData): Record<string, TierRewardPlan[]> {
  const out: Record<string, TierRewardPlan[]> = {};
  for (const g of d.dungeons) {
    let gold = 0, exp = 0, stones = 0, bpTier = 0, bpChance = 0;
    out[g.id] = g.tiers.map((t, i) => {
      const r = idleAt(t.stage);
      if (g.id === 'kho_bac') {
        gold = above(r.gold * 60 * GOLD_HOURS, gold);
        return { reward: [{ item: 'vang', qty: gold }] };
      }
      if (g.id === 'lo_luyen') {
        exp = above(r.exp * 60 * EXP_HOURS, exp);
        return { reward: [{ item: 'kinhnghiem', qty: exp }, { item: 'da_dotpha', qty: BREAK_STONES[i] ?? BREAK_STONES[BREAK_STONES.length - 1]! }] };
      }
      if (g.id === 'lo_ren') {
        stones = above(Math.max(ENHANCE_MIN, r.stones * 60 * ENHANCE_HOURS), stones);
        const tier = equipTierAt(t.stage);
        bpChance = tier === bpTier ? Math.min(BLUEPRINT_CHANCE.max, bpChance + BLUEPRINT_CHANCE.step) : BLUEPRINT_CHANCE.start;
        bpTier = tier;
        return {
          reward: [{ item: 'da_cuonghoa', qty: stones }],
          drops: [{ item: `ban_ve_t${tier}`, qty: 1, chance: Math.round(bpChance * 100) / 100 }],
          equips: { count: i === g.tiers.length - 1 ? 2 : 1, tier }
        };
      }
      return { reward: t.reward, drops: t.drops, equips: t.equips };
    });
  }
  return out;
}

const fmt = (n: number) => Math.round(n).toLocaleString('vi-VN');

/**
 * Bảng tài nguyên một ngày cho dayResources: mỗi ô "phó bản 4 vé (chỉ 2 vé phát) / treo máy 24 giờ", cộng một dòng cộng dồn
 * tới ngày đó. Bản Vẽ và trang bị là kỳ vọng (chance nhân số lượng).
 */
export function formatDayTable(rows: readonly DayResourceRow[]): string[] {
  const cell = (r: Record<string, number>, f: Record<string, number>, idle: number | undefined, k: string) =>
    `${fmt(r[k] ?? 0)} (${fmt(f[k] ?? 0)})${idle === undefined ? '' : ` / ${fmt(idle)}`}`;
  const lines = ['ngày  ải   bậc KB,LL,LR  vàng                                kinh nghiệm                         Đá Đột Phá        Đá Cường Hóa          Bản Vẽ, trang bị'];
  for (const r of rows) {
    const bp = Object.keys(r.total).filter(k => k.startsWith('ban_ve_') || k.startsWith('trang_bi_')).map(k => `${k} ${r.total[k]!.toFixed(1)}`).join(', ');
    lines.push(
      `${String(r.day).padEnd(5)} ${String(r.stage).padEnd(4)} ${Object.values(r.tiers).join(',').padEnd(12)}  ` +
      cell(r.total, r.free, r.idle.vang, 'vang').padEnd(36) + cell(r.total, r.free, r.idle.kinhnghiem, 'kinhnghiem').padEnd(36) +
      cell(r.total, r.free, r.idle.da_dotpha, 'da_dotpha').padEnd(18) + cell(r.total, r.free, r.idle.da_cuonghoa, 'da_cuonghoa').padEnd(22) + bp
    );
    lines.push(
      `  cộng dồn tới ngày ${r.day}:`.padEnd(25) + cell(r.cumTotal, r.cumFree, r.cumIdle.vang, 'vang').padEnd(36) +
      cell(r.cumTotal, r.cumFree, r.cumIdle.kinhnghiem, 'kinhnghiem').padEnd(36) + cell(r.cumTotal, r.cumFree, r.cumIdle.da_dotpha, 'da_dotpha').padEnd(18) +
      cell(r.cumTotal, r.cumFree, r.cumIdle.da_cuonghoa, 'da_cuonghoa')
    );
  }
  return lines;
}
