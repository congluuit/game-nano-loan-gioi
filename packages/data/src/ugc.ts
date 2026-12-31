// Ra Đề: số liệu ở ugc.json, chữ ở text/ugc.vi.json, luật ở @nxt/core features/ugc.ts.
import { MAX_ON_FIELD } from '@nxt/sim';
import type { Modifier } from '@nxt/sim';
import type { Reward } from './items';
import type { FeatureId } from './unlocks';
import ugcJson from './ugc.json';
import textJson from './text/ugc.vi.json';

export interface UgcData {
  feature: FeatureId;
  bg: string;
  postsPerDay: number;
  /** Số đề mở cùng lúc của một người. */
  maxOpen: number;
  defenseMin: number;
  basket: number;
  pick: number;
  maxTime: number;
  modifiers: Modifier[];
  solveRewardsPerDay: number;
  solveReward: Reward;
  rateMax: number;
  /** Đủ ngần này người khác nhau báo thì ẩn đề. */
  reportHide: number;
  pageSize: number;
  maxPage: number;
  weekly: {
    count: number;
    /** Một tác giả có tối đa ngần này đề mỗi tuần. */
    perOwner: number;
    minSolveRate: number;
    maxSolveRate: number;
    minPlayers: number;
    /** Số người chấm khác nhau được tính (không cùng tài khoản, máy, mạng với tác giả). */
    minRaters: number;
    maxAgeDays: number;
    /** Admin có ngần này giờ để loại đề trước khi tự công bố. */
    reviewHours: number;
    reward: Reward;
    mailDays: number;
  };
  titles: { a: string[]; b: string[] };
  reports: string[];
}

export type UgcTitle = readonly [string, string];

export const ugcData = ugcJson as unknown as UgcData;
export const ugcText = textJson;

/** Tên đề ghép từ hai cụm; id lạ (dữ liệu đời sau) thì bỏ vế đó. */
export function ugcTitleText(title: UgcTitle): string {
  const a = (ugcText.a as Record<string, string>)[title[0]] ?? '';
  const b = (ugcText.b as Record<string, string>)[title[1]] ?? '';
  return `${a} ${b}`.trim() || ugcText.name;
}

/** Lỗi dữ liệu Ra Đề; rỗng là đúng. */
export function validateUgc(itemIds: ReadonlySet<string>, d: UgcData = ugcData): string[] {
  const errs: string[] = [];
  const natural = (n: number) => Number.isInteger(n) && n > 0;
  const w = d.weekly;
  for (const [k, n] of Object.entries({
    postsPerDay: d.postsPerDay, maxOpen: d.maxOpen, defenseMin: d.defenseMin, basket: d.basket, pick: d.pick, maxTime: d.maxTime,
    solveRewardsPerDay: d.solveRewardsPerDay, rateMax: d.rateMax, reportHide: d.reportHide, pageSize: d.pageSize, maxPage: d.maxPage,
    'weekly.count': w.count, 'weekly.perOwner': w.perOwner, 'weekly.minPlayers': w.minPlayers, 'weekly.minRaters': w.minRaters,
    'weekly.maxAgeDays': w.maxAgeDays, 'weekly.reviewHours': w.reviewHours, 'weekly.mailDays': w.mailDays
  })) if (!natural(n)) errs.push(`${k} phải nguyên dương`);
  if (d.defenseMin > MAX_ON_FIELD || d.pick > MAX_ON_FIELD) errs.push('defenseMin, pick vượt số tướng trên sân');
  if (d.basket <= d.pick) errs.push('basket phải lớn hơn pick');
  if (!(w.minSolveRate >= 0 && w.minSolveRate < w.maxSolveRate && w.maxSolveRate <= 1)) errs.push('tỷ lệ giải của Đề Tuyển sai');
  if (w.minRaters < 2) errs.push('minRaters phải từ 2');
  for (const r of [...d.solveReward, ...w.reward]) {
    if (!itemIds.has(r.item)) errs.push(`vật phẩm lạ ${r.item}`);
    if (!natural(r.qty)) errs.push(`${r.item} số lượng sai`);
  }
  if (!d.solveReward.length || !w.reward.length) errs.push('thiếu thưởng');
  for (const side of ['a', 'b'] as const) {
    const ids = d.titles[side];
    const text = ugcText[side] as Record<string, string>;
    if (new Set(ids).size !== ids.length) errs.push(`titles.${side} trùng id`);
    for (const id of ids) if (!text[id]) errs.push(`titles.${side} ${id} thiếu chữ`);
    if (Object.keys(text).length !== ids.length) errs.push(`titles.${side} lệch số cụm với file chữ`);
  }
  for (const id of d.reports) if (!(ugcText.report as Record<string, string>)[id]) errs.push(`lý do báo ${id} thiếu chữ`);
  return errs;
}
