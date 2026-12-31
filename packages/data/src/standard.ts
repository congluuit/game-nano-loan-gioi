// Mức chuẩn cho chế độ mọi người cùng chỉ số (67): số ở standard.json, dựng đội ở packages/core/src/normalize.ts.
import type { Bonus, Role } from '@nxt/sim';
import dataJson from './standard.json';

export interface StandardData {
  level: number;
  star: number;
  maxStar: number;
  awakened: boolean;
  gear: Record<Role, Bonus[]>;
  adjust: Record<string, number>;
}

export const standardData = dataJson as unknown as StandardData;

const ROLES: readonly Role[] = ['tank', 'warrior', 'assassin', 'mage', 'support', 'healer', 'control'];

export function validateStandard(d: StandardData, heroIds: readonly string[]): string[] {
  const errs: string[] = [];
  if (!(Number.isInteger(d.level) && d.level > 0)) errs.push('level phải nguyên dương');
  if (!(Number.isInteger(d.star) && d.star > 0 && d.maxStar >= d.star)) errs.push('star phải nguyên dương và không quá maxStar');
  for (const r of ROLES) if (!d.gear[r]?.length || d.gear[r].some(b => !(b.value > 0))) errs.push(`gear.${r} thiếu hay sai`);
  for (const [id, v] of Object.entries(d.adjust)) {
    if (!heroIds.includes(id)) errs.push(`adjust: không có tướng ${id}`);
    if (!(Math.abs(v) <= 0.8)) errs.push(`adjust.${id} phải trong khoảng -0.8 đến 0.8`);
  }
  return errs;
}
