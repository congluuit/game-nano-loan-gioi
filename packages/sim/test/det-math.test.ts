// Phép tính cùng bit giữa các engine: powDet thay Math.pow ở defK. Đo độ lệch so với Math.pow trên mọi cấp có thể gặp.
import { describe, expect, it } from 'vitest';
import { DEF_K, DEF_K_LEVEL, DEF_K_POW, powDet } from '../src';

describe('powDet', () => {
  it('mũ nguyên ra đúng phép nhân, mũ 0 ra 1', () => {
    expect(powDet(3, 0)).toBe(1);
    expect(powDet(3, 2)).toBe(9);
    expect(powDet(1.5, 3)).toBe(1.5 * 1.5 * 1.5);
    expect(powDet(4, 0.5)).toBe(2);
    expect(powDet(16, 0.25)).toBe(2);
  });

  it('K của defK ở cấp 141 tới 400 lệch Math.pow không quá 1e-12 tương đối', () => {
    let worst = 0;
    for (const r of [0.05, 0.085, 0.1]) {
      for (let lv = DEF_K_LEVEL + 1; lv <= 400; lv++) {
        const x = (1 + r * (lv - 1)) / (1 + r * (DEF_K_LEVEL - 1));
        const a = DEF_K * powDet(x, DEF_K_POW), b = DEF_K * Math.pow(x, DEF_K_POW);
        worst = Math.max(worst, Math.abs(a - b) / b);
      }
    }
    expect(worst).toBeLessThan(1e-12);
  });
});
