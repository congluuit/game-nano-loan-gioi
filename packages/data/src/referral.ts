// Tuyển Dụng Nội Bộ. Số liệu ở referral.json, luật ở packages/core/src/features/referral.ts, quan hệ người mời ở D1
// (apps/api/src/referral). Mốc 5 mảnh SSR tự chọn dùng manh_ssr (Mảnh Vạn Năng SSR): thay được mảnh của tướng SSR bất kỳ.
import dataJson from './referral.json';
import type { Reward } from './items';
import type { FeatureId } from './unlocks';

export interface ReferralStep {
  id: string;
  /** Đúng một trong hai: đã qua ải stage, hoặc đã nạp lần đầu. */
  stage?: number;
  topup?: boolean;
  reward: Reward;
}

export interface ReferralTotal { count: number; reward: Reward }

export interface ReferralData {
  feature: FeatureId;
  bindDays: number;
  codePerDay: number;
  sameSourceHours: number;
  hashKeepDays: number;
  freeBorrowDays: number;
  maxCounted: number;
  listMax: number;
  welcome: Reward;
  extra: Reward;
  steps: ReferralStep[];
  totalStage: number;
  totals: ReferralTotal[];
}

export const referralData = dataJson as unknown as ReferralData;

/** Mã mời: 6 ký tự, bộ chữ bỏ 0, 1, I, O. */
export const REFERRAL_CODE_LEN = 6;
export const REFERRAL_CODE_ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** Mã người chơi gõ: viết hoa, bỏ khoảng trắng và gạch; sai dạng thì trả chuỗi rỗng. */
export function normReferralCode(x: unknown): string {
  if (typeof x !== 'string' || x.length > 40) return '';
  const s = x.toUpperCase().replace(/[\s-]/g, '');
  return s.length === REFERRAL_CODE_LEN && [...s].every(c => REFERRAL_CODE_ABC.includes(c)) ? s : '';
}

const posInt = (n: unknown): boolean => Number.isInteger(n) && (n as number) > 0;

export function validateReferral(d: ReferralData, itemIds: readonly string[]): string[] {
  const errs: string[] = [];
  const reward = (r: Reward, where: string) => {
    if (!Array.isArray(r) || r.length === 0) { errs.push(`${where}: thưởng rỗng`); return; }
    for (const x of r) {
      if (!itemIds.includes(x.item)) errs.push(`${where}: không có vật phẩm ${x.item}`);
      if (!posInt(x.qty)) errs.push(`${where}: số lượng ${x.item} phải nguyên dương`);
    }
  };
  for (const k of ['bindDays', 'codePerDay', 'sameSourceHours', 'hashKeepDays', 'freeBorrowDays', 'maxCounted', 'listMax', 'totalStage'] as const) {
    if (!posInt(d[k])) errs.push(`${k} phải nguyên dương`);
  }
  if (d.listMax < d.maxCounted) errs.push('listMax phải từ maxCounted');
  if (d.hashKeepDays * 24 < d.sameSourceHours) errs.push('hashKeepDays phải đủ dài để soát sameSourceHours');
  reward(d.welcome, 'welcome');
  reward(d.extra, 'extra');
  const ids = new Set<string>();
  let last = 0;
  for (const s of d.steps) {
    if (!s.id || ids.has(s.id)) errs.push(`steps: id ${s.id} rỗng hay trùng`);
    ids.add(s.id);
    if ((s.stage !== undefined) === !!s.topup) errs.push(`steps ${s.id}: cần đúng một trong stage, topup`);
    if (s.stage !== undefined) {
      if (!posInt(s.stage) || s.stage <= last) errs.push(`steps ${s.id}: stage phải tăng dần`);
      last = s.stage;
    }
    reward(s.reward, `steps ${s.id}`);
  }
  if (!d.steps.some(s => s.stage === d.totalStage)) errs.push('totalStage phải là một mốc ải của steps');
  let n = 0;
  for (const t of d.totals) {
    if (!posInt(t.count) || t.count <= n || t.count > d.maxCounted) errs.push(`totals ${t.count}: phải tăng dần và không quá maxCounted`);
    n = t.count;
    reward(t.reward, `totals ${t.count}`);
  }
  return errs;
}
