// Mốc lực chiến và chữ Lực chiến sống: mốc tăng dần theo nhịp 1, 5, 10; mỗi mốc có câu; chữ không có
// gạch dài, emoji, ký hiệu trang trí.
import { describe, expect, it } from 'vitest';
import { POWER_MILESTONES, powerMilestoneLine, powerMilestonesCrossed, powerText } from '../src';

const BAD = /[–—]|--|\p{Extended_Pictographic}|[←-⇿•■-◿☀-➿⬀-⯿]|\.\.\.|…/u;

function strings(x: unknown, out: string[] = []): string[] {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) for (const v of x) strings(v, out);
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (k !== '$comment') strings(v, out);
  return out;
}

describe('mốc lực chiến', () => {
  it('bắt đầu 10 nghìn, tăng dần theo nhịp 1, 5, 10', () => {
    expect(POWER_MILESTONES.slice(0, 5)).toEqual([10_000, 50_000, 100_000, 500_000, 1_000_000]);
    for (let i = 1; i < POWER_MILESTONES.length; i++) expect(POWER_MILESTONES[i]!).toBeGreaterThan(POWER_MILESTONES[i - 1]!);
  });

  it('chỉ đếm mốc nằm trong (from, to], giảm thì không có mốc', () => {
    expect(powerMilestonesCrossed(9_000, 10_000)).toEqual([10_000]);
    expect(powerMilestonesCrossed(10_000, 49_999)).toEqual([]);
    expect(powerMilestonesCrossed(40_000, 120_000)).toEqual([50_000, 100_000]);
    expect(powerMilestonesCrossed(120_000, 40_000)).toEqual([]);
  });

  it('mốc nào cũng có câu, không còn chỗ trống mẫu', () => {
    for (const m of POWER_MILESTONES) {
      const line = powerMilestoneLine(m);
      expect(line.trim().length, String(m)).toBeGreaterThan(0);
      expect(line, String(m)).not.toMatch(/\{n\}/);
    }
  });

  it('chữ không có gạch dài, emoji, ba chấm', () => {
    for (const s of strings(powerText)) expect(s).not.toMatch(BAD);
  });
});
