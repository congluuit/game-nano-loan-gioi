// Dữ liệu Tuyển Dụng Nội Bộ và Đi Làm Lại.
import { describe, expect, it } from 'vitest';
import { comebackData, items, normReferralCode, profileData, referralData, validateComeback, validateReferral } from '../src';
import type { ComebackData, ReferralData } from '../src';
import comebackText from '../src/text/comeback.vi.json';
import referralText from '../src/text/referral.vi.json';

const ids = Object.keys(items);
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe('referral.json', () => {
  it('hợp lệ', () => expect(validateReferral(referralData, ids)).toEqual([]));
  it('bắt vật phẩm lạ, mốc ải lùi, mốc số người quá trần', () => {
    const d: ReferralData = clone(referralData);
    d.welcome[0]!.item = 'khong_co';
    d.steps[1]!.stage = 10;
    d.totals[3]!.count = 11;
    const e = validateReferral(d, ids).join('\n');
    expect(e).toMatch(/khong_co/);
    expect(e).toMatch(/stage phải tăng dần/);
    expect(e).toMatch(/maxCounted/);
  });
  it('mốc 10 người mở khung tuyen_dung', () => {
    const frame = profileData.frames.find(f => f.id === 'tuyen_dung');
    const last = referralData.totals[referralData.totals.length - 1]!;
    expect(last.count).toBe(10);
    expect(last.reward.some(r => r.item === frame?.unlock.item)).toBe(true);
  });
  it('mã: viết hoa, bỏ gạch, từ chối ký tự dễ nhầm', () => {
    expect(normReferralCode(' ab2-c3d ')).toBe('AB2C3D');
    expect(normReferralCode('AB2C3')).toBe('');
    expect(normReferralCode('AB0C3D')).toBe('');
    expect(normReferralCode(12)).toBe('');
  });
});

describe('comeback.json', () => {
  it('hợp lệ', () => expect(validateComeback(comebackData, ids)).toEqual([]));
  it('bắt đợt ngắn hơn chuỗi, việc trùng', () => {
    const d: ComebackData = clone(comebackData);
    d.chain.windowDays = 3;
    d.chain.tasks[1]!.id = d.chain.tasks[0]!.id;
    const e = validateComeback(d, ids).join('\n');
    expect(e).toMatch(/windowDays/);
    expect(e).toMatch(/trùng/);
  });
  it('mỗi việc có chữ', () => {
    for (const t of comebackData.chain.tasks) expect((comebackText.task as Record<string, string>)[t.id]).toBeTruthy();
  });
});

it('chữ không có gạch dài, ba chấm, từ kỹ thuật', () => {
  const all = JSON.stringify([comebackText, referralText]);
  expect(all).not.toMatch(/[—–…]|--|\.\.\./);
  expect(all).not.toMatch(/\b(pity|reset|server|bot)\b|\btrần\b/i);
});
