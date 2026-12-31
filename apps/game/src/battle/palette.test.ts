import { describe, expect, it } from 'vitest';
import { contrast, PAL, TEXT } from './palette';
import { STATUS_COLOR } from './StatusIcons';

/** Khoảng cách màu CIE76 (Lab), đủ để soát hai màu có nhìn ra khác nhau không. */
function deltaE(a: number, b: number) {
  const lab = (c: number) => {
    const lin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    const r = lin((c >> 16) & 255), g = lin((c >> 8) & 255), bl = lin(c & 255);
    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * bl) / 0.95047);
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * bl);
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * bl) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)] as const;
  };
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

describe('palette trận', () => {
  it('chữ bay đọc được trên nền trận tối', () => {
    for (const [k, c] of Object.entries(TEXT)) expect(contrast(c, PAL.night), k).toBeGreaterThanOrEqual(4.5);
    for (const [k, c] of Object.entries(STATUS_COLOR)) expect(contrast(c, PAL.night), k).toBeGreaterThanOrEqual(4.5);
  });

  it('màu trạng thái khác nhau đủ để phân biệt', () => {
    const list = Object.entries(STATUS_COLOR);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        expect(deltaE(list[i]![1], list[j]![1]), `${list[i]![0]} và ${list[j]![0]}`).toBeGreaterThan(10);
      }
    }
  });
});
