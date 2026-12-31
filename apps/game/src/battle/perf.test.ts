// Bậc chất lượng Tự động (perf.ts): bậc bắt đầu theo máy và bậc đã lưu, bộ điều chỉnh có trễ hai ngưỡng không nhảy qua lại.
import { describe, expect, it } from 'vitest';
import { ADAPT_HOLD_MS, BOUNCE_MS, initialTier, MAX_LEVEL, newTierState, tierStep, UP_COOLDOWN_MS, UP_HOLD_MS } from './perf';
import type { TierState } from './perf';

/** Chạy bộ điều chỉnh ms mili giây với cùng một p95, bước 250 ms như startPerf; trả các lần đổi bậc. */
function run(s: TierState, p95: number, ms: number): Array<'up' | 'down'> {
  const out: Array<'up' | 'down'> = [];
  for (let t = 0; t < ms; t += 250) { const r = tierStep(s, p95, 250); if (r) out.push(r); }
  return out;
}

describe('initialTier', () => {
  it('có bậc đã lưu thì dùng bậc đó, kẹp trong khoảng hợp lệ', () => {
    expect(initialTier({ cores: 16, memory: 8, saved: 2 })).toBe(2);
    expect(initialTier({ cores: 2, memory: 1, saved: 0 })).toBe(0);
    expect(initialTier({ saved: 9 })).toBe(MAX_LEVEL);
    expect(initialTier({ saved: -3 })).toBe(0);
  });

  it('chưa lưu thì đoán theo RAM và số nhân', () => {
    expect(initialTier({ cores: 8, memory: 2 })).toBe(2);
    expect(initialTier({ cores: 8, memory: 4 })).toBe(1);
    expect(initialTier({ cores: 4 })).toBe(1);
    expect(initialTier({ cores: 8, memory: 8 })).toBe(0);
    // Safari không có deviceMemory, máy nhiều nhân vẫn bắt đầu bậc 0.
    expect(initialTier({ cores: 6 })).toBe(0);
    expect(initialTier({})).toBe(0);
    expect(initialTier({ saved: null, cores: 0, memory: 0 })).toBe(0);
  });
});

describe('tierStep', () => {
  it('giật liên tục 2 giây thì hạ một bậc, tới bậc cuối thì thôi', () => {
    const s = newTierState(0);
    expect(run(s, 30, ADAPT_HOLD_MS - 250)).toEqual([]);
    expect(run(s, 30, 250)).toEqual(['down']);
    run(s, 30, 60000);
    expect(s.level).toBe(MAX_LEVEL);
  });

  it('mượt đủ lâu thì nâng lại, nhưng phải qua thời gian chờ sau lần hạ', () => {
    const s = newTierState(0);
    run(s, 30, ADAPT_HOLD_MS);
    expect(s.level).toBe(1);
    // Mượt ngay sau khi hạ: chưa qua UP_COOLDOWN_MS thì chưa nâng dù đã đủ UP_HOLD_MS.
    const early = Math.max(UP_HOLD_MS, UP_COOLDOWN_MS) - 500;
    expect(run(s, 16.7, early)).toEqual([]);
    expect(run(s, 16.7, UP_HOLD_MS)).toEqual(['up']);
    expect(s.level).toBe(0);
  });

  it('vùng giữa hai ngưỡng không hạ cũng không nâng', () => {
    const s = newTierState(1);
    expect(run(s, 19, 120000)).toEqual([]);
    expect(s.level).toBe(1);
  });

  it('một khung giật lẻ ngắt chuỗi mượt, phải đếm lại từ đầu', () => {
    const s = newTierState(1);
    run(s, 16.7, UP_HOLD_MS - 1000);
    tierStep(s, 25, 250);
    expect(run(s, 16.7, UP_HOLD_MS - 1000)).toEqual([]);
    expect(run(s, 16.7, 1000)).toEqual(['up']);
  });

  it('vừa nâng đã giật lại thì khóa ở bậc thấp hơn, không nhảy qua lại', () => {
    const s = newTierState(1);
    expect(run(s, 16.7, UP_HOLD_MS)).toEqual(['up']);
    expect(s.level).toBe(0);
    // Giật trong BOUNCE_MS sau khi nâng: hạ về 1 và khóa bậc 1.
    expect(run(s, 30, ADAPT_HOLD_MS)).toEqual(['down']);
    expect(s.minLevel).toBe(1);
    // Mượt bao lâu cũng không nâng lại lên 0 trong phiên.
    expect(run(s, 16.7, 10 * 60000)).toEqual([]);
    expect(s.level).toBe(1);
    expect(BOUNCE_MS).toBeGreaterThan(ADAPT_HOLD_MS);
  });

  it('dao động p95 quanh ngưỡng mỗi giây không làm đổi bậc liên tục', () => {
    const s = newTierState(1);
    const changes: string[] = [];
    for (let i = 0; i < 600; i++) {
      const p95 = i % 8 < 4 ? 22 : 16;
      const r = tierStep(s, p95, 250);
      if (r) changes.push(r);
    }
    expect(changes.length).toBeLessThanOrEqual(1);
  });
});
