// Ải Vô Tận theo mùa. Số liệu ở endless.json, chữ ở text/endless.vi.json, luật ở @nxt/core reducers/endless.ts.
//   - Mùa n (từ 1) dài days ngày kể từ epoch, sang mùa thì leo lại từ tầng 1. Trước epoch là mùa 0, chế độ còn đóng.
//   - Tầng f sinh tất định theo (mùa, tầng) bằng bộ sinh tầng của Tháp (generateFloor ở tower.ts) với hồ địch, boss và nền của chương
//     chapters[(n - 1) % độ dài]. Lực mỗi tầng theo enemy nên mùa nào cũng khó như nhau. Không có luật đội hình.
//   - Thắng tầng nhận reward, tầng mốc cộng thêm milestones (bậc from cao nhất không quá tầng).
//   - Cứ idle.every tầng của mùa đang chạy, treo máy cộng idle.add cho các món trong idle.items, tối đa idle.cap.
//   - Đầu mùa được đi nhanh tới tầng (tầng cuối mùa trước trừ sweepBack), nhận đủ thưởng các tầng đó.
import { economy } from './items';
import type { Reward } from './items';
import { mergeReward } from './items';
import { CHAPTERS, MAX_STAGE } from './stages';
import type { ChapterDef } from './stages';
import { generateFloor, milestoneReward } from './tower';
import type { TowerEnemyCurve, TowerMilestone } from './tower';
import type { FeatureId } from './unlocks';
import type { TeamInput } from '@nxt/sim';
import endlessJson from './endless.json';
import textJson from './text/endless.vi.json';

export interface EndlessData {
  feature: FeatureId;
  /** Đầu mùa 1 (ISO, trùng mốc sang ngày của game). */
  epoch: string;
  days: number;
  maxTime: number;
  /** Vòng chương cho hồ địch, boss, nền. */
  chapters: number[];
  enemy: TowerEnemyCurve;
  reward: Reward;
  milestoneEvery: number;
  milestones: TowerMilestone[];
  idle: { every: number; add: number; cap: number; items: string[] };
  sweepBack: number;
}

export interface EndlessFloorDef {
  season: number;
  floor: number;
  team: TeamInput;
  reward: Reward;
  milestone: boolean;
  boss: boolean;
  bg: string;
  maxTime: number;
  enemyLevel: number;
  enemyStar: number;
  power: number;
}

export interface EndlessText {
  name: string;
  intro: string;
  climb: string[];
  milestone: string[];
}

export const endlessData = endlessJson as unknown as EndlessData;
export const endlessText = textJson as unknown as EndlessText;

const DAY_MS = 86_400_000;

/** Mùa tại now; 0 là chưa tới mùa 1. */
export function endlessSeasonAt(now: number, d: EndlessData = endlessData): number {
  const t = now - Date.parse(d.epoch);
  return t < 0 ? 0 : Math.floor(t / (d.days * DAY_MS)) + 1;
}

/** Mốc [start, end) ms của mùa n; mùa 0 là quãng days ngày ngay trước mùa 1. */
export function endlessSeasonRange(n: number, d: EndlessData = endlessData): { start: number; end: number } {
  const start = Date.parse(d.epoch) + (n - 1) * d.days * DAY_MS;
  return { start, end: start + d.days * DAY_MS };
}

/** Chương cho hồ địch và nền của mùa n. */
export function endlessChapter(season: number, d: EndlessData = endlessData): ChapterDef {
  const id = d.chapters[(Math.max(1, season) - 1) % d.chapters.length]!;
  return CHAPTERS.find(c => c.id === id)!;
}

/** Tầng floor của mùa season; tầng hay mùa không hợp lệ thì null. */
export function endlessFloor(season: number, floor: number, d: EndlessData = endlessData): EndlessFloorDef | null {
  if (!Number.isInteger(floor) || floor < 1 || !Number.isInteger(season) || season < 1) return null;
  const chapter = endlessChapter(season, d);
  const bosses = [...chapter.miniBosses.map(m => m.heroId), chapter.boss.heroId];
  const pool = { heroes: chapter.pool, monsters: chapter.monsters, bosses };
  const t = generateFloor(`vo_tan:${season}`, floor, d.enemy, pool, d.milestoneEvery, 1);
  const milestone = floor % d.milestoneEvery === 0;
  return {
    season, floor, team: t.team, milestone, boss: milestone, bg: chapter.bg, maxTime: d.maxTime,
    reward: mergeReward([...d.reward, ...milestoneReward(floor, d.milestoneEvery, d.milestones)]),
    enemyLevel: t.level, enemyStar: t.star, power: t.power
  };
}

/** Thưởng gộp các tầng from tới to (tính cả hai đầu). */
export function endlessRewardRange(from: number, to: number, d: EndlessData = endlessData): Reward {
  const all: Reward = [];
  for (let f = from; f <= to; f++) all.push(...d.reward, ...milestoneReward(f, d.milestoneEvery, d.milestones));
  return mergeReward(all);
}

/** Phần treo máy cộng thêm khi đã qua floor tầng trong mùa (0,02 là 2%). */
export function endlessIdleBonus(floor: number, d: EndlessData = endlessData): number {
  return Math.min(d.idle.cap, Math.floor(Math.max(0, floor) / d.idle.every) * d.idle.add);
}

/** Lỗi dữ liệu (rỗng là hợp lệ). */
export function validateEndless(itemIds: ReadonlySet<string>, d: EndlessData = endlessData): string[] {
  const errs: string[] = [];
  const epoch = Date.parse(d.epoch);
  const { utcOffsetHours, resetHour } = economy.daily;
  if (!Number.isFinite(epoch)) errs.push('epoch hỏng');
  else {
    const local = new Date(epoch + utcOffsetHours * 3_600_000);
    if (local.getUTCHours() !== resetHour || local.getUTCMinutes() !== 0 || local.getUTCDay() !== 1) errs.push('epoch phải là giờ sang ngày của một thứ Hai');
  }
  if (!(Number.isInteger(d.days) && d.days > 0 && d.days % 7 === 0)) errs.push('days phải là bội của 7');
  if (d.chapters.length === 0 || d.chapters.some(id => !CHAPTERS.some(c => c.id === id))) errs.push('chapters có chương lạ');
  if (d.enemy.points.length === 0 || d.enemy.points.some(p => p.stage < 1 || p.stage > MAX_STAGE || !(p.power > 0))) errs.push('enemy.points hỏng');
  if (!(d.enemy.powerGrowth > 0)) errs.push('enemy.powerGrowth phải dương');
  if (!(Number.isInteger(d.milestoneEvery) && d.milestoneEvery > 0)) errs.push('milestoneEvery phải nguyên dương');
  if (!(d.idle.every > 0 && d.idle.add > 0 && d.idle.cap >= d.idle.add && d.idle.cap <= 0.5)) errs.push('idle hỏng');
  if (!(Number.isInteger(d.sweepBack) && d.sweepBack >= 0)) errs.push('sweepBack phải nguyên không âm');
  for (const r of [...d.reward, ...d.milestones.flatMap(m => m.reward)]) {
    if (!itemIds.has(r.item) || !(Number.isInteger(r.qty) && r.qty > 0)) errs.push(`thưởng hỏng ${r.item}`);
  }
  for (const id of d.idle.items) if (!itemIds.has(id)) errs.push(`idle.items lạ ${id}`);
  return errs;
}
